// Run with playwright-cli run-code --filename tests/share-links.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const published = 'https://producer-producer.com';
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const job = {
        id: 15, title: 'Video Producer', company_name: 'Warner Bros Discovery', department: 'CNN',
        source: 'workday', city: 'New York', state: 'NY', first_seen: new Date().toISOString(),
        url: 'https://example.com/jobs/15', is_active: true, filter_status: 'pass',
        description: 'Produce video interviews for the evening broadcast.', score: 84,
        match_reasons: ['The title points to video work.'],
    };
    const other = { ...job, id: 20, title: 'Audio Producer', department: 'Audio', url: 'https://example.com/jobs/20' };
    const errors = [];
    let feedFailed = false;
    let feeds = 0;
    let details = 0;
    let retryAvailable = false;
    let slowResponse;
    let account;
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        // Exercise the published origin against this same local checkout.
        if (url.origin === published) {
            const response = await route.fetch({ url: origin + url.pathname + url.search, maxRedirects: 0 });
            return route.fulfill({ response });
        }
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (account && path === '/users/me/config') {
            account.profileReads++;
            await account.config;
            return json({ user_id: 1, locations: ['Washington, DC'] });
        }
        if (account && path === '/users/me/opportunities/statuses') {
            account.statusReads++;
            await account.status;
            return json({ 15: 'todo' });
        }
        if (account && path === '/users/me/opportunities/15' && route.request().method() === 'PUT') {
            account.action = route.request().postDataJSON().status;
            return json({});
        }
        if (path === '/opportunities/feed') {
            feeds++;
            return feedFailed ? json({ detail: 'Unavailable' }, 503) : json([job, other]);
        }
        if (path === '/opportunities/15') {
            details++;
            return json(job);
        }
        if (path === '/opportunities/21') return json({ ...job, id: 21, is_active: false });
        if (path === '/opportunities/22') return json({ ...job, id: 22, filter_status: 'fail' });
        if (path === '/opportunities/23') return json({ detail: 'Opportunity not found' }, 404);
        if (path === '/opportunities/31') return json({ id: 31 });
        if (path === '/opportunities/32') return json({}, 404);
        if (path === '/opportunities/33') return route.fulfill({ status: 404, body: '' });
        if (path === '/opportunities/34') return json({ ...job, id: 34, url: '' });
        if (path === '/opportunities/24') return json({}, 503);
        if (path === '/opportunities/25') return json(job);
        if (path === '/opportunities/26') {
            if (!retryAvailable) return json({}, 503);
            await new Promise(resolve => { slowResponse = resolve; });
            return json({ ...job, id: 26 });
        }
        if (path === '/opportunities/27') {
            await new Promise(resolve => { slowResponse = resolve; });
            return json({}, 503);
        }
        const dates = {
            posted_date: '2023-02-01', source_updated_at: '2023-02-07T15:00:00Z',
            employer_verified_at: '2023-02-09T16:00:00Z',
        };
        if (path === '/opportunities/28') return json({ ...job, id: 28, ...dates, first_seen: '2023-02-08', score: 0 });
        if (path === '/opportunities/29') {
            return json({ ...job, id: 29, ...dates, first_seen: dates.posted_date,
                employer_verified_at: '2023-02-07T18:00:00Z', score: null });
        }
        if (path === '/opportunities/30') {
            return json({ ...job, id: 30, ...dates, first_seen: dates.posted_date,
                employer_verified_at: '2099-02-10', match_reasons: [] });
        }
        return route.abort();
    });
    await page.addInitScript(() => {
        window.shared = [];
        window.copied = [];
        const set = (name, value) => Object.defineProperty(navigator, name, { configurable: true, value });
        if (location.search.includes('noShareApis')) {
            set('clipboard', undefined);
            set('share', undefined);
            return;
        }
        set('canShare', () => window.shareMode !== 'unsupported');
        set('share', async data => {
            window.shared.push(data);
            if (window.shareMode === 'cancel') throw new DOMException('Canceled', 'AbortError');
            if (window.shareMode === 'blocked') throw new DOMException('Unavailable', 'NotAllowedError');
        });
        set('clipboard', { writeText: async value => {
            if (window.blockCopy) throw new Error('No clipboard access');
            window.copied.push(value);
        } });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + '/?q=video&min_score=70#private');
    const search = page.locator('.pp-search-link');
    const searchUrl = origin + '/?min_score=70&q=video';
    check(await search.getAttribute('href') === searchUrl, 'Search link included unrelated URL state');
    check((await search.boundingBox()).height >= 44, 'The mobile search share control was too small');
    await search.click();
    const selection = await page.evaluate(() => window.shared.pop());
    check(selection.title === 'NYC area jobs · Producer-Producer', 'Share sheet lost the search location');
    check(selection.url === searchUrl && selection.text.includes('video') && selection.text.includes('70+'),
        'Shared search lost the filters');
    check(await page.evaluate(() => !window.copied.length), 'Sharing a search also copied it');
    await page.evaluate(() => { window.shareMode = 'cancel'; });
    await search.click();
    check(await page.evaluate(() => !window.copied.length && window.shared.pop().url.endsWith('q=video')),
        'Canceling the search share copied the link');
    await page.evaluate(() => { window.shareMode = 'native'; });
    const card = page.locator('#m-feed [data-opportunity-id="15"]');
    await card.locator('.pp-card-toggle').click();
    const action = card.locator('.pp-job-link');
    const link = origin + '/?job=15';
    check(await action.getAttribute('aria-label') === 'Share job for Video Producer at CNN · New York, NY', 'Missing role-specific share label');
    await action.click();
    const data = await page.evaluate(() => window.shared[0]);
    check(data.title === 'Video Producer at CNN · Producer-Producer', 'Share sheet lost the title and employer');
    check(data.text === 'Video Producer at CNN · New York, NY' && data.url === link, 'Share sheet lost the role or included unrelated filters');
    check(await page.evaluate(() => window.copied.length === 0), 'A successful native share also copied the link');
    await page.evaluate(() => { window.shareMode = 'cancel'; });
    await action.focus();
    await page.keyboard.press('Space');
    check(await page.evaluate(() => window.shared.length === 2 && window.copied.length === 0),
        'Closing the share sheet copied the link or keyboard access failed');
    await page.evaluate(() => { window.shareMode = 'blocked'; });
    await action.click();
    check(await page.evaluate(() => window.copied.join()) === link, 'Blocked sharing did not fall back to copying the link');
    check(await page.textContent('#job-link-status') === 'Job link copied for Video Producer', 'Fallback confirmation missing');

    // A declined share capability should preserve the ordinary copy control.
    await page.goto(origin + '/');
    await page.locator('#m-feed [data-opportunity-id="20"]').waitFor();
    check(await search.count() === 0, 'The unfiltered board showed a search action');
    await page.evaluate(() => { window.shareMode = 'unsupported'; });
    await card.locator('.pp-card-toggle').click();
    check(await action.textContent() === 'Copy job link', 'Unsupported share sheet was advertised');
    await page.evaluate(() => { window.blockCopy = true; });
    await action.click();
    check(await action.textContent() === 'Open job link' && await action.getAttribute('role') === null,
        'A browser without clipboard access lost its ordinary job link');
    const previousFeeds = feeds;
    await action.click();
    await card.locator('.pp-action-link').waitFor();
    check(page.url() === link && await page.title() === 'Video Producer at CNN · Producer-Producer', 'Shared page title or URL is wrong');
    check(details === 1 && feeds === previousFeeds, 'The direct link requested more than the shared job');
    const ranking = card.locator('.pp-match');
    check(await ranking.locator('summary').textContent() === 'How this job is ranked' &&
        await ranking.locator('.pp-score-note').isHidden(), 'A public score appeared as a personal match');
    check(await card.locator('.pp-read-btn + .pp-match').count() === 1, 'Ranking interrupted the job description');
    await ranking.locator('summary').click();
    check(await ranking.locator('.pp-score-note').innerText() === 'Board score 84/100' &&
        await ranking.locator('li').innerText() === job.match_reasons[0], 'Shared job lost the public explanation');
    await card.locator('.pp-read-btn').click();
    const overlay = page.locator('#m-overlay[open]');
    check(await overlay.locator('.m-overlay-text + .pp-match summary').innerText() === 'How this job is ranked',
        'A public score interrupted the full posting on mobile');
    await overlay.locator('.m-overlay-back').click();
    check((await card.locator('.pp-co-tag').allTextContents()).join().startsWith('Added '), 'Missing posting date lost discovery');
    const boardTitle = await page.evaluate(() => document.querySelector('meta[property="og:title"]').content);
    await page.click('#m-feed .pp-browse-all');
    await page.locator('#m-feed [data-opportunity-id="20"]').waitFor();
    check(await page.title() === boardTitle, 'Leaving a shared job kept the old tab title');
    check(await page.locator('#m-feed .pp-card-wrap').count() === 2, 'Browse all failed after sharing');
    check(feeds === previousFeeds + 1, 'Browsing did not load exactly one feed');
    await page.goBack();
    await card.locator('.pp-action-link').waitFor();
    check(page.url() === link && feeds === previousFeeds + 1, 'Back did not restore just the shared job');
    await page.goForward();
    await page.locator('#m-feed [data-opportunity-id="20"]').waitFor();
    check(!page.url().includes('job='), 'Forward did not restore the board');

    // The direct route must still work when the list is down. Browsing all retries the list.
    feedFailed = true;
    await page.goto(link);
    await card.locator('.pp-action-link').waitFor();
    check(details === 3 && await page.locator('#m-feed .pp-card-wrap').count() === 1, 'Direct lookup failed');
    check(await card.locator('.pp-data-loc').textContent() === 'New York, NY', 'The recipient lost the job location');
    check(await page.locator('#mobile-browse').isHidden() && await page.locator('.m-callsheet-row').isHidden(),
        'A shared job showed search or status tabs');
    check(await page.locator('#m-error').isHidden(), 'Feed errors overshadowed a working job link');
    feedFailed = false;
    await page.click('#m-feed .pp-browse-all');
    await page.locator('#m-feed [data-opportunity-id="20"]').waitFor();
    check(await page.title() === boardTitle, 'The direct fallback left a stale tab title');
    check(await page.locator('#mobile-browse .listing-search').evaluate(el => el === document.activeElement),
        'Browse all did not focus search on mobile');
    await page.setViewportSize({ width: 1024, height: 540 });
    await page.goto(link);
    const browse = page.locator('#company-list .pp-browse-all');
    await browse.waitFor();
    check(await browse.evaluate(button => {
        const rect = button.getBoundingClientRect();
        return rect.top >= document.querySelector('.header').getBoundingClientRect().bottom &&
            document.elementFromPoint(rect.left + 12, rect.top + rect.height / 2) === button;
    }), 'The sticky header covered Browse all jobs');
    await browse.click();
    await page.locator('#company-list [data-opportunity-id="20"]').waitFor();
    check(await page.locator('#company-list .pp-card-wrap').count() === 2, 'The desktop return action was blocked');
    await page.setViewportSize({ width: 1360, height: 844 });
    await page.goto(link);
    await page.locator('#company-list .pp-action-link').waitFor();
    check(await page.evaluate(() => document.querySelector('.pp-card-toggle').getBoundingClientRect().top >=
        document.querySelector('.header').getBoundingClientRect().bottom), 'The header cut through the job title');
    check(await page.locator('#desktop-browse').isHidden() && await page.locator('#status-filter-group').isHidden(),
        'Desktop filters obscured the shared role');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + '/?job=26');
    await page.locator('#m-error .listing-retry').waitFor();
    const beforeRetry = feeds;
    retryAvailable = true;
    await page.click('#m-error .listing-retry');
    await page.locator('#m-feed .m-empty-title').filter({ hasText: 'Loading job' }).waitFor();
    check(await page.locator('#m-error').isHidden(), 'A stale error remained visible during retry');
    slowResponse();
    await page.locator('#m-feed [data-opportunity-id="26"] .pp-action-link').waitFor();
    check(feeds === beforeRetry, 'Retry downloaded the full board');
    slowResponse = undefined;
    await page.goto(origin + '/?job=27');
    await page.locator('#m-feed .pp-browse-all').waitFor();
    await page.locator('#m-feed .pp-browse-all').click();
    await page.locator('#mobile-browse .listing-search').fill('audio');
    await page.keyboard.press('Enter');
    await page.locator('#m-feed [data-opportunity-id="20"]').waitFor();
    slowResponse();
    await page.waitForResponse(response => response.url().endsWith('/opportunities/27'));
    check(await page.locator('#m-error').isHidden(), 'The abandoned job showed an error on the board');
    await page.setViewportSize({ width: 1024, height: 540 });
    const beforeInvalid = feeds;
    for (const invalid of ['abc', '0', '-1', '999999999999999999999999']) {
        await page.goto(origin + '/?job=' + invalid);
        await page.locator('.empty-state').filter({ hasText: 'invalid' }).waitFor();
        check(feeds === beforeInvalid && await page.locator('.pp-action-link').count() === 0,
            'A malformed link silently opened the board');
    }
    feedFailed = true;
    for (const id of [21, 22, 23]) {
        await page.goto(origin + '/?job=' + id);
        await page.locator('.empty-state').filter({ hasText: id === 23 ? 'no longer on the board' : 'no longer available' }).waitFor();
        check(await page.locator('.pp-action-link').count() === 0, 'An unavailable role became actionable');
    }
    for (const id of [24, 25, 31, 32, 33, 34]) {
        await page.goto(origin + '/?job=' + id);
        await page.locator('#error-banner .listing-retry').waitFor();
        check((await page.textContent('.empty-state')).includes('could not load'), 'A bad response looked like a closed job');
        check(await page.locator('.pp-action-link').count() === 0, 'A failed or mismatched response became actionable');
    }
    // Simulate two slow account responses after a recipient has already tabbed to Save.
    for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        account = { profileReads: 0, statusReads: 0 };
        account.config = new Promise(resolve => { account.releaseConfig = resolve; });
        account.status = new Promise(resolve => { account.releaseStatus = resolve; });
        await page.evaluate(() => {
            localStorage.setItem('pp_auth_token', 'mock-local-test');
            localStorage.setItem('pp_user_data', JSON.stringify({ id: 1, email: 'signed-in@example.invalid' }));
        });
        await page.goto(link);
        const save = page.locator('.pp-action-save');
        await save.waitFor();
        await page.waitForFunction(() => document.activeElement.matches('.pp-card-toggle'));
        await page.keyboard.press('Tab');
        const focused = () => save.evaluate(el => document.activeElement === el);
        check(await focused(), 'Save was not the next keyboard action at ' + width);
        const configLoaded = () => page.waitForFunction(() =>
            document.querySelector('#account-cities')?.textContent.includes('Washington'));
        const saved = () => page.waitForFunction(() =>
            document.querySelector('.pp-action-save')?.getAttribute('aria-pressed') === 'true');
        if (width === 320 || width === 768) {
            account.releaseConfig();
            await configLoaded();
            account.releaseStatus();
            await saved();
        } else {
            account.releaseStatus();
            await saved();
            account.releaseConfig();
            await configLoaded();
        }
        check(await focused(), 'An account response took focus from Save at ' + width);
        check(account.profileReads === 1 && account.statusReads === 1,
            'Shared job requested the same account twice at ' + width);
        check(await page.locator('.pp-match summary').innerText() === 'How this job is ranked',
            'A personalized score or label replaced the public explanation');
        check(await save.innerText() === 'Unsave', 'The saved state was not restored');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.querySelector('.pp-action-apply')?.getAttribute('aria-pressed') === 'true');
        check(await page.locator('.pp-data-loc').textContent() === 'New York, NY', 'A personal city changed the shared role');
    }
    await page.evaluate(() => {
        localStorage.removeItem('pp_auth_token');
        localStorage.removeItem('pp_user_data');
    });
    // Personal lists and device preferences must stay out of public links.
    feedFailed = false;
    await page.evaluate(() => {
        localStorage.setItem('pp_guest_city', 'Washington, DC');
        localStorage.setItem('pp_guest_savedIds', '[15]');
        localStorage.setItem('pp_guest_passedIds', '[20]');
    });
    const filters = '/?q=producer&category=producer&locations=extended&sort=score&older=1&min_score=70';
    await page.goto(origin + filters + '&source=test#private');
    await search.waitFor();
    const address = new URL(await search.getAttribute('href'));
    check(address.origin === origin && !address.hash && address.searchParams.size === 6 &&
        [...new URL(origin + filters).searchParams].every(([key, value]) => address.searchParams.get(key) === value),
        'The search link lost filters or included private state');
    await page.evaluate(() => { window.shareMode = 'blocked'; });
    await search.focus();
    await page.keyboard.press('Space');
    check(await page.evaluate(() => window.copied[0]) === address.href, 'Blocked sharing did not copy the search');
    await page.click('#status-filter-group [data-status="saved"]');
    check(await search.count() === 0, 'A private list appeared shareable');
    await page.evaluate(() => localStorage.clear());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(address.href);
    await search.waitFor();
    check(await page.locator('#m-feed .pp-card-wrap').count() === 2, 'Recipient inherited the sender’s passed jobs');
    // An explicit share must use the public job preview even when the sender
    // has a different API configured. Ordinary local links still use ?job=.
    await page.goto(published + '/?job=15&api=local&source=private#private');
    const publicAction = page.locator('#m-feed .pp-job-link');
    await publicAction.waitFor();
    const publishedURL = 'https://api2.producer-producer.com/jobs/15';
    check(await publicAction.getAttribute('href') === publishedURL, 'Wrong published job preview URL');
    await publicAction.click();
    const publicShare = await page.evaluate(() => window.shared[0]);
    check(publicShare.url === publishedURL && publicShare.title === 'Video Producer at CNN · Producer-Producer',
        'The public link lost its role or carried the sender’s state');
    await page.evaluate(() => { window.shareMode = 'blocked'; });
    await publicAction.click();
    check(await page.evaluate(() => window.copied[0]) === publishedURL, 'Clipboard lost the public preview');
    const manual = page.locator('.pp-manual-share');
    for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 820 });
        await page.goto(published + '/?job=15&api=local&source=private&width=' + width);
        const button = page.locator('.pp-job-link');
        await button.waitFor();
        await page.evaluate(() => { window.blockCopy = true; window.shareMode = 'cancel'; });
        await button.click();
        check(!await manual.count() && await page.evaluate(() => !window.copied.length && window.shared.length === 1),
            'Canceled sharing exposed a link at ' + width);
        await page.evaluate(() => { window.shareMode = 'blocked'; });
        await button.click();
        await manual.waitFor();
        check(await manual.inputValue() === publishedURL && await manual.evaluate(field =>
            field.readOnly && document.activeElement === field && field.selectionStart === 0 &&
            field.selectionEnd === field.value.length && field.clientHeight >= 42 &&
            field.getBoundingClientRect().right <= innerWidth && document.documentElement.scrollWidth <= innerWidth),
        'Could not manually copy the public preview at ' + width);
        check(await page.locator('.pp-action-link').isVisible() && await button.textContent() === 'Hide job link',
            'Manual sharing displaced the employer or close action');
        await page.keyboard.press('Escape');
        check(!await manual.count() && await button.evaluate(el => document.activeElement === el),
            'Escape did not return focus to the share action');
        await page.keyboard.press('Space');
        await manual.waitFor();
        await button.click();
        check(!await manual.count() && page.url().includes('?job=15&api=local'), 'Manual sharing navigated away');
    }
    await page.goto(published + '/?job=15&noShareApis');
    await page.locator('.pp-job-link').click();
    check(await manual.inputValue() === publishedURL && await manual.count() === 1, 'Missing share APIs lost the public link');
    await page.goto(published + '/?category=producer&noShareApis=1#private');
    await page.locator('.pp-search-link:visible').click();
    check(await manual.inputValue() === published + '/jobs/nyc-producers/' && await manual.count() === 1,
        'Missing share APIs lost the search preview or included private state');
    await page.keyboard.press('Escape');
    check(!await manual.count(), 'Search copy field did not close');
    for (const id of [28, 29, 30]) {
        await page.goto(origin + '/?job=' + id);
        const shared = page.locator('#company-list [data-opportunity-id="' + id + '"]');
        await shared.locator('.pp-action-link').waitFor();
        const dates = await shared.locator('.pp-co-tag:visible').allTextContents();
        check(dates.join('|') === 'Posted Feb 1, 2023|Updated Feb 7, 2023' + (id === 28 ? '|Checked Feb 9, 2023' : ''),
            'Wrong dates on a shared job ' + dates);
        if (id === 28) {
            await shared.locator('.pp-match summary').click();
            check(await shared.locator('.pp-score-note').innerText() === 'Board score 0/100 · Added Feb 8, 2023',
                'Zero score or separate discovery date was dropped');
        } else if (id === 29) {
            check(!await shared.locator('.pp-score-note').count(), 'Invented a score for an unscored job');
        } else {
            check(!await shared.locator('.pp-match').count() && await shared.locator('.pp-score-note').innerText() === 'Board score 84/100',
                'Invented reasons or lost a public score');
        }
    }
    console.log(JSON.stringify({ checks: 'Public ranking, dates, share, clipboard and keyboard fallback from 320 to 1440 px' }));
    check(errors.length === 0, errors.join(' / '));
}
