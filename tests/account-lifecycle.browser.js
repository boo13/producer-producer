// Run with: playwright-cli run-code --filename tests/account-lifecycle.browser.js
async (page) => {
    const users = new Map();
    const pending = new Map();
    const actions = new Map();
    let failStatusRead = false;
    let failConfigRead = false;
    let feedRequests = 0;
    const preferenceChanges = [];
    const jobs = [
        {
            id: 1,
            title: 'Senior Producer',
            company_name: 'Newsroom One',
            score: 95,
            url: 'https://example.com/jobs/1',
            description: 'Lead daily video production and editorial planning.',
            location_raw: 'New York, NY; Washington, DC',
            city: 'New York',
            state: 'NY',
            first_seen: new Date().toISOString(),
        },
        {
            id: 2,
            title: 'Podcast Producer',
            company_name: 'Audio House',
            score: 90,
            url: 'https://example.com/jobs/2',
            description: 'Produce narrative audio series and manage recordings.',
            city: 'Brooklyn',
            state: 'NY',
            first_seen: new Date().toISOString(),
        },
        {
            id: 3,
            title: 'Video Producer',
            company_name: 'Studio Three',
            score: 85,
            url: 'https://example.com/jobs/3',
            description: 'Create original video projects from pitch through delivery.',
            city: 'Remote',
            first_seen: new Date().toISOString(),
        },
    ];

    const requireUser = (request) => {
        const header = request.headers().authorization || '';
        const email = header.replace(/^Bearer /, '').replace(/-token$/, '');
        if (!email) throw new Error(`Missing auth for ${request.url()}`);
        return users.get(email);
    };

    const getUser = (email) => {
        if (!users.has(email)) {
            users.set(email, {
                id: `user-${users.size + 1}`,
                email,
                name: email.split('@')[0],
                config: null,
            });
            actions.set(email, new Map());
        }
        return users.get(email);
    };

    await page.route('**/*', async (route) => {
        const request = route.request();
        const requestUrl = request.url();
        const parsed = requestUrl.match(/^https?:\/\/([^/]+)(\/[^?]*)?(?:\?(.*))?$/);
        const hostname = parsed?.[1] || '';
        const path = parsed?.[2] || '/';
        const query = parsed?.[3] || '';
        const queryParam = (name) => {
            const match = query.match(new RegExp(`(?:^|&)${name}=([^&]*)`));
            return match ? decodeURIComponent(match[1]) : null;
        };
        if (!['producer-producer-api.fly.dev', 'api.producer-producer.com', 'api2.producer-producer.com'].includes(hostname)) {
            return route.continue();
        }

        const json = (body, status = 200) => route.fulfill({
            status,
            contentType: 'application/json',
            body: JSON.stringify(body),
        });

        if (path === '/health') return json({ status: 'ok' });
        if (path === '/stats') {
            return json({
                active_opportunities: 3,
                active_companies: 3,
                opportunities_added_24h: 3,
                opportunities_added_7d: 3,
            });
        }
        if (path === '/opportunities/feed') {
            feedRequests++;
            const offset = Number(queryParam('offset') || 0);
            const limit = Number(queryParam('limit') || 50);
            return json(jobs.slice(offset, offset + limit));
        }

        if (path === '/opportunities/1') return json({ ...jobs[0], filter_status: 'pass', is_active: true });
        if (path === '/auth/magic-link' && request.method() === 'POST') {
            const body = request.postDataJSON();
            pending.set(body.email, Boolean(body.digest_opt_in));
            return json({});
        }
        if (path === '/auth/verify-code' && request.method() === 'POST') {
            const body = request.postDataJSON();
            const user = getUser(body.email);
            if (pending.get(body.email)) {
                user.config = {
                    id: users.size,
                    user_id: user.id,
                    version: 1,
                    digest_threshold: 60,
                    digest_enabled: true,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                    unsubscribe_token: `unsubscribe-${body.email}`,
                };
            }
            return json({
                access_token: `${body.email}-token`,
                token_type: 'bearer',
                user: {
                    id: user.id,
                    email: user.email,
                    name: user.name,
                    created_at: new Date().toISOString(),
                },
            });
        }
        if (path === '/auth/logout' && request.method() === 'POST') return json({ message: 'ok' });
        if (path === '/auth/me') {
            const user = requireUser(request);
            return json({ id: user.id, email: user.email, name: user.name, created_at: new Date().toISOString() });
        }

        if (path === '/users/me/config' && request.method() === 'GET') {
            const user = requireUser(request);
            if (failConfigRead) return json({ detail: 'Temporarily unavailable' }, 503);
            if (!user.config) {
                user.config = {
                    id: users.size,
                    user_id: user.id,
                    version: 1,
                    digest_threshold: 60,
                    digest_enabled: false,
                    locations: user.email === 'desktop@example.com' ?
                        ['New York, NY', 'Brooklyn, NY; NYC', 'Remote (US)', 'NY'] : null,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                };
            }
            return json(user.config);
        }
        if (path === '/users/me/config' && request.method() === 'PUT') {
            const user = requireUser(request);
            const body = request.postDataJSON();
            if (body.version !== user.config.version) return json({ detail: 'Changed elsewhere' }, 409);
            preferenceChanges.push(body);
            user.config = {
                ...user.config,
                ...body,
                version: user.config.version + 1,
                updated_at: new Date().toISOString(),
                unsubscribe_token: user.config.unsubscribe_token || `unsubscribe-${user.email}`,
            };
            return json(user.config);
        }
        if (path === '/users/me/opportunities/statuses' && request.method() === 'GET') {
            if (failStatusRead) return json({ detail: 'Try again' }, 503);
            const user = requireUser(request);
            return json(Object.fromEntries(actions.get(user.email)));
        }
        if (path === '/users/me/opportunities' && request.method() === 'GET') {
            const user = requireUser(request);
            const statusFilter = queryParam('status_filter');
            const records = [...actions.get(user.email).entries()]
                .filter(([, status]) => !statusFilter || status === statusFilter)
                .map(([id, status], index) => ({
                    id: index + 1,
                    opportunity_id: id,
                    status,
                    score: jobs.find((job) => job.id === id).score,
                    opportunity: jobs.find((job) => job.id === id),
                }));
            const offset = Number(queryParam('offset') || 0);
            const limit = Number(queryParam('limit') || 50);
            return json(records.slice(offset, offset + limit));
        }
        if (/^\/users\/me\/opportunities\/\d+$/.test(path) && request.method() === 'DELETE') {
            const user = requireUser(request);
            const id = Number(path.split('/').pop());
            actions.get(user.email).delete(id);
            return route.fulfill({ status: 204 });
        }
        if (/^\/users\/me\/opportunities\/\d+$/.test(path) && request.method() === 'PUT') {
            const user = requireUser(request);
            const id = Number(path.split('/').pop());
            const body = request.postDataJSON();
            actions.get(user.email).set(id, body.status);
            return json({
                id,
                opportunity_id: id,
                status: body.status,
                score: body.score,
                opportunity: jobs.find((job) => job.id === id),
            });
        }
        if (path === '/users/digest/unsubscribe' && request.method() === 'POST') {
            const token = queryParam('token');
            if (token === 'unconfirmed') return json({});
            if (token === 'temporary') return json({ detail: 'unavailable' }, 503);
            const user = [...users.values()].find(
                (candidate) => candidate.config?.unsubscribe_token === token,
            );
            if (!user) return json({ detail: 'invalid' }, 404);
            user.config.digest_enabled = false;
            user.config.version += 1;
            return json({ digest_enabled: false });
        }

        return json({ detail: `Unhandled ${request.method()} ${path}` }, 500);
    });

    const expectText = async (selector, text) => {
        await page.waitForFunction(
            ({ selector, text }) => document.querySelector(selector)?.textContent?.includes(text),
            { selector, text },
        );
    };

    const signIn = async (email, mobile = false) => {
        await page.click(mobile ? '#m-sign-in-btn' : '#sign-in-btn');
        await page.fill('#auth-email', email);
        await page.click('#auth-form button[type="submit"]');
        await page.fill('#auth-otp-input', '123456');
        await page.click('#auth-otp-submit');
        await page.waitForFunction(() => localStorage.getItem('pp_auth_token'));
    };

    await page.goto('http://localhost:8080/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expectText('.summary-stats', 'Jobs shown');
    await expectText('.summary-stats', 'Pay listed');
    await expectText('.summary-stats', 'Added in 7 days');
    await signIn('desktop@example.com');
    await expectText('#digest-preferences-copy', 'Email alerts are off');
    const firstLocation = page.locator('#company-list [data-opportunity-id="1"] .pp-data-loc');
    const secondLocation = page.locator('#company-list [data-opportunity-id="2"] .pp-data-loc');
    await expectText('.listings-rail .city-settings', 'My cities · 2');
    await expectText('#company-list [data-opportunity-id="1"] .pp-data-loc', 'Also Washington, DC');
    if (await secondLocation.count()) throw new Error('Second saved city was repeated');
    await page.click('.listings-rail .city-settings');
    await expectText('#account-cities', 'From your profile · New York, NY · Brooklyn, NY');
    await expectText('#city-title', 'My cities');
    await page.fill('#work-city', 'Washington, DC');
    await page.click('#city-form [type=submit]');
    if (await firstLocation.count()) throw new Error('A familiar office was repeated');
    const firstButton = page.locator('#company-list [data-opportunity-id="1"] .pp-card-toggle');
    if (await firstButton.getAttribute('aria-description') !== 'New York, NY · Washington, DC') {
        throw new Error('Both familiar cities must remain accessible');
    }
    await page.click('.listings-rail .city-settings');
    await page.fill('#work-city', 'Seattle, WA');
    await page.click('#city-form [type=submit]');
    await expectText('.listings-rail .city-settings', 'My cities · 3');
    if (await firstLocation.innerText() !== 'Also Washington, DC' || await secondLocation.count()) {
        throw new Error('A device preference displaced the saved cities');
    }
    if (page.url().includes('Seattle') || page.url().includes('Brooklyn')) throw new Error('Private location in URL');
    await page.click('.listings-rail .city-settings');
    await page.click('#city-form .city-clear');
    await expectText('.listings-rail .city-settings', 'My cities · 2');
    if (await secondLocation.count()) throw new Error('Clearing the device also cleared saved cities');
    await page.click('.listings-rail .city-settings');
    await page.fill('#work-city', 'Seattle, WA');
    await page.click('#city-form [type=submit]');

    await page.click('[data-opportunity-id="1"] .pp-card');
    await page.click('[data-opportunity-id="1"] .pp-action-save');
    await page.click('#undo-toast-btn');
    await page.click('#status-chips [data-status="saved"]');
    await expectText('#company-list', 'No saved jobs yet');
    if (actions.get('desktop@example.com').size) throw new Error('Undo did not clear the saved job');
    await page.click('#status-chips [data-status="all"]');

    await page.click('[data-opportunity-id="1"] .pp-card');
    await page.click('[data-opportunity-id="1"] .pp-action-save');
    await page.click('[data-opportunity-id="1"] .pp-action-apply');
    if (await page.isVisible('[data-opportunity-id="1"] .pp-action-save.is-active')) {
        throw new Error('Save and Applied must be mutually exclusive');
    }
    await page.click('#undo-toast-btn');
    await page.click('[data-opportunity-id="2"] .pp-card');
    await page.click('[data-opportunity-id="2"] .pp-action-apply');
    await page.click('[data-opportunity-id="3"] .pp-card');
    await page.click('[data-opportunity-id="3"] .pp-action-pass');
    await page.waitForFunction(() => document.querySelectorAll('#company-list .pp-card-wrap').length === 2);

    await page.click('#status-chips [data-status="saved"]');
    await page.waitForFunction(() => document.querySelectorAll('#company-list .pp-card-wrap').length === 1);
    await expectText('#company-list', 'Senior Producer');
    await page.click('#status-chips [data-status="applied"]');
    await page.waitForFunction(() => document.querySelectorAll('#company-list .pp-card-wrap').length === 1);
    await expectText('#company-list', 'Podcast Producer');

    await page.reload();
    await expectText('#user-greeting', 'desktop@example.com');
    await expectText('.listings-rail .city-settings', 'My cities · 3');
    await page.click('#status-chips [data-status="saved"]');
    await expectText('#company-list', 'Senior Producer');
    await page.click('#status-chips [data-status="passed"]');
    await expectText('#company-list', 'Video Producer');
    await page.click('[data-opportunity-id="3"] .pp-card-toggle');
    await page.click('[data-opportunity-id="3"] .pp-action-pass');
    await expectText('#company-list', 'No passed jobs yet');
    await page.click('#status-chips [data-status="all"]');
    await expectText('#company-list', 'Video Producer');
    if (actions.get('desktop@example.com').has(3)) throw new Error('Restore did not remove the passed status');
    await page.click('[data-opportunity-id="3"] .pp-card-toggle');
    await page.click('[data-opportunity-id="3"] .pp-action-pass');
    await page.click('#status-chips [data-status="saved"]');
    await expectText('#company-list', 'Senior Producer');
    await page.click('#sign-out-btn');
    await page.waitForFunction(() => !localStorage.getItem('pp_auth_token'));
    await page.waitForSelector('#sign-in-btn:not(.is-hidden)');

    await page.reload();
    await signIn('other-account@example.com');
    await expectText('.listings-rail .city-settings', 'Set my city');
    if (await page.locator('#account-cities').textContent()) throw new Error('Previous user cities survived sign-out');
    await page.click('#status-chips [data-status="saved"]');
    await expectText('#company-list', 'No saved jobs yet');
    if (actions.get('other-account@example.com').size) throw new Error('Cross-account action replay');
    await page.click('#sign-out-btn');
    await page.waitForSelector('#sign-in-btn:not(.is-hidden)');

    await page.click('#show-alerts');
    await page.fill('#newsletter-email', 'dismiss@example.com');
    await page.click('#newsletter-form button[type="submit"]');
    await page.fill('#otp-input', '123');
    await page.keyboard.press('Enter');
    await expectText('#otp-status', 'all 6 digits');
    if (users.has('dismiss@example.com')) throw new Error('An incomplete code reached the API');
    await page.keyboard.press('Escape');
    await page.click('#show-alerts');
    if (await page.isVisible('#otp-input') || await page.inputValue('#newsletter-email')) {
        throw new Error('The subscription form retained a dismissed email or code');
    }
    await page.fill('#newsletter-email', 'subscriber@example.com');
    await page.click('#newsletter-form button[type="submit"]');
    await page.fill('#otp-input', '123456');
    await page.click('#otp-submit');
    await page.waitForFunction(() => document.querySelector('#digest-score').value === '60');
    const subscriber = users.get('subscriber@example.com');
    if (!subscriber.config?.digest_enabled) throw new Error('Newsletter verification did not opt in');
    await expectText('#digest-preferences-copy', 'Waiting for the next daily check');
    subscriber.config.last_digest_at = new Date().toISOString();
    subscriber.config.last_digest_status = 'accepted';
    subscriber.config.last_digest_jobs = 1;
    await page.reload();
    await expectText('#digest-preferences-copy', 'Email provider accepted 1 listing');
    subscriber.config.last_digest_status = 'no_matches';
    subscriber.config.last_digest_jobs = 0;
    await page.reload();
    await expectText('#digest-preferences-copy', 'No new listings met your score');
    subscriber.config.last_digest_status = 'failed';
    await page.reload();
    await expectText('#digest-preferences-copy', 'Email could not be sent');

    await page.goto(`http://localhost:8080/unsubscribe/?token=${subscriber.config.unsubscribe_token}`);
    await page.click('#unsubscribe-btn');
    await expectText('#unsubscribe-status', 'Unsubscribed successfully');
    if (subscriber.config.digest_enabled) throw new Error('Unsubscribe did not disable digest');
    if (await page.isVisible('#unsubscribe-btn')) throw new Error('Already unsubscribed');
    for (const suffix of ['', '?token=invalid', '?token=unconfirmed', '?token=temporary']) {
        await page.goto('http://localhost:8080/unsubscribe/' + suffix);
        if (suffix) await page.click('#unsubscribe-btn');
        if (!suffix || suffix === '?token=invalid') {
            await expectText('#preferences-title', 'invalid');
            if (await page.isVisible('#unsubscribe-btn')) throw new Error('Invalid link can still submit');
            if (await page.getAttribute('#preferences-home', 'href') !== '/#digest') throw new Error('Missing recovery link');
        } else {
            await expectText('#unsubscribe-status', 'couldn’t confirm');
            if (!await page.isEnabled('#unsubscribe-btn')) throw new Error('Temporary failure cannot retry');
        }
    }

    await page.goto('http://localhost:8080/');
    await page.evaluate(() => localStorage.clear());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await signIn('mobile@example.com', true);
    await expectText('#m-digest-btn', 'Digest off');
    const mobileSubscriber = users.get('mobile@example.com');
    const originalVersion = mobileSubscriber.config.version;
    await page.click('#m-digest-btn');
    await page.waitForSelector('#digest[open]');
    await expectText('#digest-preferences-toggle', 'Subscribe');
    await page.selectOption('#digest-score', '75');
    if (mobileSubscriber.config.version !== originalVersion) throw new Error('Opening alerts changed the subscription');
    if (await page.isVisible('#digest-score-save')) throw new Error('An unsubscribed user could save a score as consent');
    await page.click('#digest-preferences-toggle');
    await expectText('#m-digest-btn', 'Digest on');
    if (mobileSubscriber.config.digest_threshold !== 75) throw new Error('The chosen score was not applied on subscription');
    await expectText('#digest-preferences-copy', 'Waiting for the next daily check');
    await page.selectOption('#digest-score', '90');
    await page.waitForSelector('#digest-score-save');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#digest[open]', { state: 'hidden' });
    await page.setViewportSize({ width: 320, height: 360 });
    const fits = await page.evaluate(() => {
        const header = document.querySelector('.m-header');
        return header.scrollWidth <= header.clientWidth;
    });
    if (!fits) throw new Error('Digest control overflowed the mobile header');
    await page.click('#m-digest-btn');
    await expectText('#digest-preferences-toggle', 'Unsubscribe');
    if (!mobileSubscriber.config.digest_enabled) throw new Error('Opening alerts unsubscribed a user');
    if (await page.inputValue('#digest-score') !== '75') throw new Error('Closing alerts saved an unconfirmed edit');
    await page.selectOption('#digest-score', '0');
    await page.click('#digest-score-save');
    await expectText('#digest-preferences-status', 'Minimum score saved');
    if (mobileSubscriber.config.digest_threshold !== 0 || !mobileSubscriber.config.digest_enabled) {
        throw new Error('Saving all scores changed consent or lost the zero threshold');
    }
    if ('digest_enabled' in preferenceChanges.at(-1)) throw new Error('Score update included a consent change');
    mobileSubscriber.config.version++;
    mobileSubscriber.config.digest_threshold = 72.5;
    await page.selectOption('#digest-score', '80');
    failConfigRead = true;
    await page.click('#digest-score-save');
    await expectText('#digest-preferences-status', 'settings changed elsewhere');
    await expectText('#digest-preferences-toggle', 'Retry');
    const requestsBeforeRetry = preferenceChanges.length;
    failConfigRead = false;
    await page.click('#digest-preferences-toggle');
    await page.waitForFunction(() => document.querySelector('#digest-score').value === '72.5');
    if (requestsBeforeRetry !== preferenceChanges.length) throw new Error('Retry changed the subscription');
    await page.selectOption('#digest-score', '90');
    await page.click('#digest-preferences-toggle');
    await expectText('#m-digest-btn', 'Digest off');
    if (mobileSubscriber.config.digest_threshold !== 72.5) throw new Error('Unsubscribe saved an unconfirmed threshold');
    await page.click('#digest .settings-close');
    await page.setViewportSize({ width: 390, height: 844 });

    const saveCard = page.locator('[data-opportunity-id="1"] .pp-card');
    const saveBox = await saveCard.boundingBox();
    await page.mouse.move(saveBox.x + saveBox.width / 2, saveBox.y + saveBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(saveBox.x + saveBox.width / 2 + 130, saveBox.y + saveBox.height / 2);
    await page.mouse.up();
    await page.waitForTimeout(700);

    const passCard = page.locator('[data-opportunity-id="2"] .pp-card');
    const passBox = await passCard.boundingBox();
    await page.mouse.move(passBox.x + passBox.width / 2, passBox.y + passBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(passBox.x + passBox.width / 2 - 130, passBox.y + passBox.height / 2);
    await page.mouse.up();
    await page.waitForTimeout(700);

    await page.click('[data-opportunity-id="3"] .pp-card');
    await page.click('[data-opportunity-id="3"] .pp-read-btn');
    await page.waitForSelector('.m-overlay.is-visible');
    await page.click('.m-overlay-applied');
    await page.waitForFunction(() => document.querySelector('.m-overlay-applied')?.textContent?.includes('Applied'));
    await page.click('.m-overlay-back');
    await page.waitForTimeout(600);

    const mobileActions = actions.get('mobile@example.com');
    if (mobileActions.get(1) !== 'todo') throw new Error('Mobile save did not persist');
    if (mobileActions.get(2) !== 'ignored') throw new Error('Mobile pass did not persist');
    if (mobileActions.get(3) !== 'applied') throw new Error('Mobile applied did not persist');

    failStatusRead = true;
    await page.reload();
    await page.waitForSelector('#m-error .listing-retry');
    await page.waitForSelector('#m-feed .pp-card-wrap');
    const priorRequests = feedRequests;
    failStatusRead = false;
    await page.click('#m-error .listing-retry');
    await page.waitForSelector('#m-error', { state: 'hidden' });
    if (feedRequests !== priorRequests) throw new Error('Status retry reloaded the public feed');
    await expectText('#m-status-tabs [data-status=passed]', 'Passed 1');
    await expectText('#m-status-tabs [data-status=saved]', 'Saved 1');
    await expectText('#m-status-tabs [data-status=applied]', 'Applied 1');
    await page.click('[data-mobile-status="true"][data-status="saved"]');
    await expectText('#m-feed', 'Senior Producer');
    await page.click('[data-mobile-status="true"][data-status="applied"]');
    await expectText('#m-feed', 'Video Producer');
    await page.click('[data-opportunity-id="3"] .pp-card-toggle');
    await page.click('[data-opportunity-id="3"] .pp-read-btn');
    await page.click('.m-overlay-applied');
    await page.click('.m-overlay-back');
    await expectText('#m-feed', 'No applied jobs yet');
    await page.click('[data-mobile-status="true"][data-status="passed"]');
    await expectText('#m-feed', 'Podcast Producer');
    await page.click('[data-opportunity-id="2"] .pp-card-toggle');
    await page.click('[data-opportunity-id="2"] .pp-action-pass');
    await page.click('[data-mobile-status="true"][data-status="all"]');
    await expectText('#m-feed', 'Podcast Producer');
    await page.reload();
    await expectText('#m-status-tabs [data-status=applied]', 'Applied');
    await expectText('#m-feed', 'Podcast Producer');
    if (mobileActions.has(2) || mobileActions.has(3)) throw new Error('Mobile clears did not persist');
    await page.click('[data-opportunity-id="2"] .pp-card-toggle');
    await page.click('[data-opportunity-id="2"] .pp-action-pass');
    await page.click('[data-opportunity-id="3"] .pp-card-toggle');
    await page.click('[data-opportunity-id="3"] .pp-action-apply');
    await page.click('[data-mobile-status="true"][data-status="applied"]');
    await expectText('#m-feed', 'Video Producer');
    await page.click('#m-account-btn');
    await page.waitForFunction(() => !localStorage.getItem('pp_auth_token'));
    await page.waitForSelector('#m-sign-in-btn:not(.is-hidden)');

    await page.goto('http://localhost:8080/#digest');
    await page.waitForSelector('#auth-digest-opt-in');
    if (await page.isChecked('#auth-digest-opt-in')) throw new Error('Email opt-in must start unchecked');
    await page.check('#auth-digest-opt-in');
    await page.fill('#auth-email', 'mobile-subscriber@example.com');
    await page.click('#auth-form button[type="submit"]');
    await page.fill('#auth-otp-input', '123456');
    await page.click('#auth-otp-submit');
    await expectText('#m-digest-btn', 'Digest on');
    await page.waitForFunction(() => !location.hash);
    await page.waitForSelector('#digest[open]');
    await expectText('#digest-preferences-copy', 'Waiting for the next daily check');
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForSelector('#digest[open]');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !location.hash);
    if (!users.get('mobile-subscriber@example.com').config.digest_enabled) throw new Error('An alert link changed consent');
    await page.click('#m-account-btn');
    await page.waitForFunction(() => !localStorage.getItem('pp_auth_token'));
    await page.waitForSelector('#m-sign-in-btn:not(.is-hidden)');

    for (const width of [320, 767, 768, 1280]) {
        const mobile = width < 768;
        const url = 'http://localhost:8080/?job=1';
        const email = `settings-${width}@example.com`;
        await page.setViewportSize({ width, height: 720 });
        await page.goto(url);
        await page.locator((mobile ? '#m-feed' : '#company-list') + ' .pp-card-wrap').waitFor();
        await page.click(mobile ? '#m-digest-btn' : '#show-alerts');
        await page.waitForSelector('#digest[open] #newsletter-email');
        await expectText('#newsletter-form', 'NYC area');
        await expectText('#newsletter-form', '60+');
        await page.keyboard.press('Escape');
        await page.goto(url + '#digest');
        await page.waitForSelector('#auth-dialog[open] #auth-email');
        if (await page.isChecked('#auth-digest-opt-in')) throw new Error('Settings silently opted in');
        await page.click('#auth-dialog-close');
        await page.waitForFunction(() => !location.hash);
        if (page.url() !== url) throw new Error('Dismissal lost the job link');
        await page.goto(url + '#digest');
        await page.fill('#auth-email', email);
        await page.click('#auth-form button[type="submit"]');
        await page.fill('#auth-otp-input', '123456');
        await page.keyboard.press('Enter');
        await page.waitForSelector('#digest[open] #digest-preferences-toggle:not([disabled])');
        await expectText('#digest-preferences-toggle', 'Subscribe');
        if (page.url() !== url || pending.get(email) || users.get(email).config?.digest_enabled) {
            throw new Error('Settings changed the shared link or consent');
        }
        if (await page.inputValue('#auth-otp-input')) throw new Error('Code persisted after sign-in');
        await page.click('#digest .settings-close');
        await page.click(mobile ? '#m-account-btn' : '#sign-out-btn');
        await page.waitForFunction(() => !localStorage.getItem('pp_auth_token'));
        if (page.url() !== url) throw new Error('Sign-out lost the job link');
    }
    await page.setViewportSize({ width: 390, height: 844 });
    const paginationUser = getUser('pagination@example.com');
    for (const status of ['todo', 'applied']) {
        for (let index = 1; index <= 125; index += 1) {
            const job = {
                ...jobs[0],
                id: jobs.length + 1,
                title: `${status} Producer ${index}`,
            };
            jobs.push(job);
            actions.get(paginationUser.email).set(job.id, status);
        }
    }
    await page.evaluate(() => localStorage.clear());
    await page.setViewportSize({ width: 1180, height: 900 });
    await page.goto('http://localhost:8080/');
    await signIn(paginationUser.email);
    await page.click('#status-chips [data-status="saved"]');
    await page.waitForFunction(
        () => document.querySelectorAll('#company-list .pp-card-wrap').length === 125,
        null,
        { timeout: 5000 },
    );
    await expectText('#company-list', 'todo Producer 125');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('[data-mobile-status="true"][data-status="applied"]');
    await page.waitForFunction(
        () => document.querySelectorAll('#m-feed .pp-card-wrap').length === 125,
        null,
        { timeout: 5000 },
    );
    await expectText('#m-feed', 'applied Producer 125');

    const errors = await page.evaluate(() => window.__browserErrors || []);
    return {
        desktopActions: Object.fromEntries(actions.get('desktop@example.com')),
        mobileActions: Object.fromEntries(mobileActions),
        subscriberDigestEnabled: subscriber.config.digest_enabled,
        consoleErrors: errors,
    };
}
