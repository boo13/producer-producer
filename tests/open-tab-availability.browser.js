// Open tabs use the same listing windows as the API. No poll or refresh is needed.
async page => {
    const local = 'http://localhost:8080';
    const origin = 'https://producer-producer.com';
    const start = Date.parse('2026-12-29T00:00:00Z');
    const day = 86400000;
    const iso = offset => new Date(start + offset * day).toISOString();
    const jobs = [
        {id: 1, first_seen: iso(-20), posted_date: iso(-20)},
        {id: 2, first_seen: iso(-25), posted_date: iso(-20), employer_verified_at: iso(0)},
        {id: 3, first_seen: iso(-20), posted_date: iso(-20), source_updated_at: iso(-1)},
        {id: 4, first_seen: iso(-1), posted_date: iso(-1)},
        {id: 5, first_seen: iso(-5), posted_date: iso(-20), filter_status: 'exception', filter_tier: 'regional'},
        {id: 6, first_seen: iso(-35), posted_date: iso(-119), employer_verified_at: iso(0)},
    ].map(job => ({
        title: 'Producer ' + job.id, company_name: 'Studio', description: 'Produce live news.',
        source: 'greenhouse', filter_status: 'pass', score: 83, is_active: true,
        city: 'New York', state: 'NY', url: 'https://example.invalid/jobs/' + job.id,
        ...job,
    }));
    const errors = [], reads = [];
    const check = (condition, message) => { if (!condition) throw Error(message); };
    page.setDefaultTimeout(4500);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
        window.time = Date.parse('2026-12-29T00:00:00Z');
        Date.now = () => window.time;
        window.sent = [];
        Object.defineProperty(navigator, 'share', {configurable: true, value: undefined});
        Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText: async value => {
            if (window.denied) throw new Error('Access denied');
            window.sent.push(value);
        }}});
        if (location.origin !== 'null') localStorage.setItem('pp_guest_savedIds', JSON.stringify([1,2,3,4,5,6]));
    });
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) {
            const response = await route.fetch({url: local + url.pathname + url.search, maxRedirects: 0});
            return route.fulfill({response});
        }
        const path = url.pathname.replace(/^\/v1/, '');
        const json = value => route.fulfill({contentType: 'application/json', body: JSON.stringify(value)});
        if (path === '/health') return json({status: 'ok'});
        if (path === '/opportunities/feed') {
            const status = url.searchParams.get('filter_status') || 'pass';
            const key = url.searchParams.get('window') || status;
            reads.push(key);
            if (key === 'older') return json(jobs.filter(j => j.id === 6));
            return json(jobs.filter(j => j.id !== 6 && j.filter_status === status));
        }
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) {
            reads.push(id);
            return json({...jobs[Number(id) - 1], in_current_feed: true});
        }
        return route.abort();
    });
    const setTime = offset => page.evaluate(value => { window.time = value; }, start + offset);
    const count = () => page.evaluate(() => window.sent.length);
    const widths = [320, 390, 768, 1440];
    for (const width of widths) {
        const mobile = width < 768;
        await page.setViewportSize({width, height: 800});
        const feed = page.locator(mobile ? '#m-feed' : '#company-list');
        const card = id => feed.locator('[data-opportunity-id="' + id + '"]');
        const ids = () => feed.locator('[data-opportunity-id]').evaluateAll(cards =>
            cards.map(card => Number(card.dataset.opportunityId)).sort().join());
        const status = key => page.locator('[data-status="' + key + '"]:visible').click();
        const toggleOlder = async () => {
            if (mobile) await page.locator('#show-filters').click();
            await page.locator('.listing-updates:visible').click();
            if (mobile) await page.keyboard.press('Escape');
        };
        reads.length = 0;
        await page.goto(origin + '/?locations=extended&older=1');
        await card(6).waitFor();
        check(await ids() === '1,2,3,4,5,6' && reads.length === 3, 'Wrong initial results ' + width);
        await toggleOlder();
        check(await ids() === '1,2,3,4,5', 'Wrong recent jobs');
        await card(1).locator('.pp-card-toggle').click();
        const share = card(1).locator('.pp-job-link');
        await page.evaluate(() => { window.denied = true; });
        await setTime(day);
        await share.click();
        const manual = card(1).locator('.pp-manual-share');
        await manual.waitFor();
        check(await manual.inputValue() === 'https://api2.producer-producer.com/jobs/1', 'Missing manual share');
        await setTime(day + 1);
        await share.click();
        check(!await manual.count() && !await share.getAttribute('href') && await share.getAttribute('aria-disabled') === 'true',
            'Old URL stayed available');
        check(await count() === 0 && await card(1).locator('.pp-action-link').getAttribute('href') === jobs[0].url,
            'Stale share or missing employer link');
        await toggleOlder();
        check(await ids() === '2,3,4', 'Wrong older results ' + await ids());
        await toggleOlder();
        check(await ids() === '4', 'Older jobs still shown as recent');
        await status('saved');
        check(await ids() === '1,2,3,4,5,6', 'History lost jobs');
        await card(5).locator('.pp-card-toggle').click();
        check(await card(5).locator('.pp-action-link').getAttribute('href') === jobs[4].url &&
            !await card(5).locator('.pp-job-link').count() && (await card(5).innerText()).includes('Outside the current feed'),
            'Saved employer link or notice missing');
        await page.evaluate(() => { window.denied = false; });
        await page.locator('.pp-share-saved:visible').click();
        const choices = page.locator('#share-choices input');
        check(await choices.count() === 3, 'Stale shortlist candidates');
        for (let i = 0; i < 3; i++) await choices.nth(i).check();
        await setTime(2 * day + 1);
        await page.locator('#share-submit').click();
        check(!await count() && (await page.locator('#share-count').textContent()).includes('Refresh'), 'An old shortlist leaked');
        await page.keyboard.press('Escape');
        await status('all');
        await toggleOlder();
        check(await ids() === '3,4' && reads.length === 3, 'Unnecessary read or incorrect results ' + reads);
        await page.goto(origin + '/?job=5');
        const action = card(5).locator('.pp-action-link');
        await action.waitFor();
        await setTime(day + 1);
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        check(await count() === 0 && await action.getAttribute('href') === jobs[4].url && reads.length === 4 &&
            !await card(5).locator('.pp-job-link').getAttribute('href') && await card(5).locator('.pp-card-body').isVisible(),
            'Direct listing changed employer or attempted to share an expired job');
        check((await page.locator('#job-link-status').textContent()).includes('Outside the current feed'), 'Missing status');
        reads.length = 0;
        await page.goto(origin + '/?locations=extended&older=1');
        await card(6).waitFor();
        await card(4).locator('.pp-card-toggle').focus();
        await setTime(day + 1);
        await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
        check(await ids() === '2,3,4' && reads.length === 3, 'Restored tab displayed stale results');
        check(await card(4).locator('.pp-card-toggle').evaluate(el => el === document.activeElement), 'Lost focus');
        await setTime(2 * day + 1);
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        check(await ids() === '3,4' && reads.length === 3, 'Background tab made an extra request or kept an expired job');
    }
    check(!errors.length, errors.join(' / '));
    return {widths, errors, checks: 'Stale links, manual copy, older posts, saved jobs and open shortlists'};
}
