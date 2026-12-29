// Check narrow layouts and job-link announcements, including temporary service failures.
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(5000);
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const job = {
        id: 1, is_active: true, filter_status: 'pass', title: 'Senior Producer, Video', company_name: 'Studio',
        city: 'New York', state: 'NY', first_seen: new Date().toISOString(), score: 91, source: 'greenhouse',
        description: 'Edit interviews for the evening show.', url: 'https://example.invalid/jobs/1',
    };
    let blocked = false;
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = (data, status = 200) => route.fulfill({ contentType: 'application/json', status, body: JSON.stringify(data) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json([job]);
        if (path === '/opportunities/1') return json(job);
        if (path === '/opportunities/2') return json({ ...job, id: 2, is_active: false });
        if (path === '/opportunities/3') return json({ detail: 'Opportunity not found' }, blocked ? 503 : 404);
        if (path === '/users/me/config') return json({ user_id: 1, locations: ['New York, NY'] });
        if (path === '/users/me/opportunities/statuses') return json({});
        return route.abort();
    });
    const live = page.locator('#job-link-status');
    const widths = [];
    for (const width of [320, 390, 768, 1440]) {
        const selector = width < 768 ? '#m-feed' : '#company-list';
        await page.setViewportSize({ width, height: 800 });
        for (const id of [2, 3, 'invalid']) {
            await page.goto(root + '/?job=' + id);
            const text = id === 'invalid' ? 'This job link is invalid.' :
                id === 3 ? 'This job is no longer on the board.' : 'This job is no longer available.';
            await page.locator(selector).getByText(text).waitFor();
            check(await live.textContent() === text && await live.getAttribute('role') === 'status',
                'Missing accessible availability message for ' + id + ' at ' + width);
            check(await page.locator('.pp-action-link').count() === 0, 'Unverified employer link at ' + width);
        }
        blocked = true;
        await page.goto(root + '/?job=3&down=1');
        await page.locator('.listing-retry:visible').waitFor();
        check(await live.textContent() === '', 'An outage was announced as a closure');
        blocked = false;
        await page.goto(root + '/?job=1');
        await page.locator(selector + ' .pp-card-toggle').waitFor();
        check(await live.textContent() === '', 'Stale availability announcement');
        if (width >= 768) continue;
        for (const size of [1, 1.25, 1.5]) {
            const style = await page.addStyleTag({ content: 'html{font-size:' + size * 100 + '%} ' +
                '.m-wordmark {font-family:"DejaVu Serif",serif} .m-account-controls button {font-family:"DejaVu Sans Mono",monospace}' });
            const inspect = async () => page.evaluate(() => {
                const header = document.querySelector('.m-header');
                const wordmark = document.querySelector('.m-wordmark').getBoundingClientRect();
                const actions = document.querySelector('.m-account-controls').getBoundingClientRect();
                const body = document.querySelector('.mobile-app');
                const buttons = Array.from(header.querySelectorAll('button')).filter(el => el.offsetWidth > 0);
                return { header: header.offsetHeight, fits: wordmark.left >= 0 && wordmark.right <= innerWidth &&
                    actions.left >= 0 && actions.right <= innerWidth && buttons.every(el => el.getBoundingClientRect().right <= innerWidth) &&
                    (actions.left >= wordmark.right || actions.top >= wordmark.bottom),
                    total: body.scrollWidth, view: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth };
            });
            const loggedOut = await inspect();
            check(loggedOut.fits && !loggedOut.overflow, 'Header clipped for guest ' + JSON.stringify(loggedOut));
            await page.evaluate(() => {
                localStorage.setItem('pp_auth_token', 'test-only');
                localStorage.setItem('pp_user_data', JSON.stringify({ id: 1, email: 'producer@example.invalid' }));
                window.authFunctions.updateAuthUI();
            });
            const signedIn = await inspect();
            check(signedIn.fits && !signedIn.overflow, 'Header clipped for account ' + JSON.stringify(signedIn));
            await page.evaluate(() => { localStorage.clear(); window.authFunctions.updateAuthUI(); });
            await style.evaluate(el => el.remove());
            widths.push([width, size, loggedOut.header, signedIn.header]);
        }
    }
    // A narrow viewport still needs normal page scrolling outside the board.
    await page.setViewportSize({ width: 320, height: 570 });
    for (const href of ['about.html', 'privacy.html', 'terms.html', '404.html']) {
        await page.goto(root + '/' + href);
        check(await page.evaluate(() => document.body.scrollWidth <= innerWidth && getComputedStyle(document.body).overflowY !== 'hidden'),
            'The legal page clipped its content ' + href);
        check(await page.locator('.legal-section .legal-link').evaluateAll(links =>
            links.length && links.every(link => getComputedStyle(link).textDecorationLine.includes('underline'))),
            'Links blended into the body text ' + href);
        await page.keyboard.press('End');
        await page.waitForFunction(() => document.querySelector('main section:last-child').getBoundingClientRect().bottom <= innerHeight + 2);
    }
    check(errors.length === 0, errors.join(' / '));
    return { widths, announcements: 16, errors };
}
