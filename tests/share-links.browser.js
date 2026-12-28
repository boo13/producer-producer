// Run with playwright-cli run-code --filename tests/share-links.browser.js
async page => {
    const origin = 'http://localhost:8080';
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
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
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
        if (path === '/opportunities/23') return json({}, 404);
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
        return route.abort();
    });
    await page.addInitScript(() => {
        window.shared = [];
        window.copied = [];
        const set = (name, value) => Object.defineProperty(navigator, name, { configurable: true, value });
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
    const card = page.locator('#m-feed [data-opportunity-id="15"]');
    await card.locator('.pp-card-toggle').click();
    const action = card.locator('.pp-job-link');
    const link = origin + '/?job=15';
    check(await action.getAttribute('aria-label') === 'Share job for Video Producer', 'Missing role-specific share label');
    await action.click();
    const data = await page.evaluate(() => window.shared[0]);
    check(data.text === 'Video Producer at CNN' && data.url === link, 'Share sheet lost the role or included unrelated filters');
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
    check((await card.locator('.pp-match summary').textContent()).includes('84/100'), 'Shared job lost its public score');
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
    check(await page.locator('#m-error').isHidden(), 'Feed errors overshadowed a working job link');
    feedFailed = false;
    await page.click('#m-feed .pp-browse-all');
    await page.locator('#m-feed [data-opportunity-id="20"]').waitFor();
    check(await page.title() === boardTitle, 'The direct fallback left a stale tab title');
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
    check(await page.evaluate(() => document.querySelector('h1').getBoundingClientRect().top >=
        document.querySelector('.header').getBoundingClientRect().bottom), 'The header cut through the heading');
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
    for (const id of [21, 22, 23, 25]) {
        await page.goto(origin + '/?job=' + id);
        await page.locator('.empty-state').filter({ hasText: 'no longer available' }).waitFor();
        check(await page.locator('.pp-action-link').count() === 0, 'An unavailable role or mismatched ID became actionable');
    }
    await page.goto(origin + '/?job=24');
    await page.locator('#error-banner .listing-retry').waitFor();
    check((await page.textContent('.empty-state')).includes('could not load'), 'An API outage looked like a closed job');
    check(errors.length === 0, errors.join(' / '));
}
