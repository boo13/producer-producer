// Full first page, compact records, and connection failures on public reads only.
async page => {
    const origin = 'http://localhost:8080';
    const hosts = ['api2.producer-producer.com', 'producer-producer-api.fly.dev', 'api.producer-producer.com'];
    const requests = [];
    const errors = [];
    const check = (value, reason) => { if (!value) throw new Error(reason); };
    const record = (id, status = 'pass') => ({
        id, company_name: 'Studio', title: 'Senior Producer ' + id, city: 'New York', state: 'NY',
        first_seen: new Date().toISOString(), filter_status: status, is_active: true, score: 80,
        description_cleaned: 'Book guests and produce the weekly show. Edit interviews for the video team.',
        description: 'Full employer posting', url: 'https://example.invalid/jobs/' + id,
    });
    const jobs = Array.from({ length: 101 }, (_, i) => record(i + 1));
    jobs[100].description_cleaned = '';
    jobs[100].description = 'Plan the evening broadcast with the newsroom.';
    let scenario = 'healthy';
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6500);
    await page.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === origin) return route.continue();
        const host = hosts.indexOf(url.hostname);
        if (host < 0) return route.abort();
        const path = url.pathname.replace(/^\/v1/, '');
        const params = url.searchParams;
        const json = (body, status = 200) => route.fulfill({
            status, contentType: 'application/json', body: JSON.stringify(body),
            headers: { 'access-control-allow-origin': '*' },
        });
        requests.push({ host, path, compact: params.get('compact'), offset: params.get('offset'),
            window: params.get('window'), filter: params.get('filter_status'), method: request.method() });
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/auth/magic-link') return json({ detail: 'Network unavailable' }, 503);
        if (host === 0 && params.get('filter_status') === 'exception') {
            if (scenario === 'later-gateway') return json({ detail: 'Unavailable' }, 503);
            if (scenario === 'later-maintenance') return route.fulfill({ status: 200, contentType: 'text/html', body: 'Maintenance' });
            if (scenario === 'later-limited') return json({ detail: 'Try later' }, 429);
            if (scenario === 'later-all-failed') return json({ detail: 'Unavailable' }, 503);
        }
        if (scenario === 'later-all-failed' && params.get('filter_status') === 'exception') return json({}, 504);
        if (scenario === 'interrupted' && params.get('offset') === '100') return route.abort('internetdisconnected');
        if (scenario === 'offline' || (scenario === 'primary' && host !== 0)) return route.abort('internetdisconnected');
        if (scenario === 'blocked') {
            if (host === 0) return json({ detail: 'Unavailable' }, 503);
            if (host === 1) return route.abort('blockedbyclient');
        }
        if (scenario === 'gateway' && host === 0) return json({ detail: 'Unavailable' }, 502);
        if (scenario === 'limited') return json({ detail: 'Try later' }, 429);
        if (scenario === 'broken' || (scenario === 'maintenance' && host === 0)) return route.fulfill({ status: 200, contentType: 'text/html', body: '<html>Maintenance</html>' });
        if (path === '/opportunities/101') {
            if (scenario === 'wrong-id' && host === 0) return json(jobs[0]);
            if (scenario === 'partial' && host === 0) return json({ id: 101 });
            if (scenario === 'empty-404' && host === 0) return json({}, 404);
            return json(jobs[100]);
        }
        if (path === '/opportunities/102') return json({ detail: 'Closed' }, 404);
        if (path !== '/opportunities/feed') return route.abort();
        const batch = params.get('window') === 'older' ? [record(103)] :
            params.get('filter_status') === 'exception' ? [record(102, 'exception')] :
            jobs.slice(Number(params.get('offset') || 0), Number(params.get('offset') || 0) + 100);
        return json(batch.map(job => params.get('compact') && job.description_cleaned ? { ...job, description: null } : job));
    });
    const go = async (query = '') => {
        requests.length = 0;
        await page.goto(origin + '/' + query, { waitUntil: 'domcontentloaded' });
    };
    const cards = page.locator('#company-list .pp-card-wrap');
    const show = async count => {
        try {
            await page.waitForFunction(n => document.querySelectorAll('#company-list .pp-card-wrap').length === n, count);
        } catch {
            throw new Error(scenario + ' expected ' + count + ' got ' + await cards.count() +
                ' hosts ' + requests.map(r => r.host + r.path).join(' ') + ' errors ' + errors.join(';'));
        }
    };
    const contacted = () => requests.map(r => r.host).join();
    await page.setViewportSize({ width: 1260, height: 850 });
    await go('?locations=extended&older=1');
    await show(103);
    check(requests.length === 4 && requests.every(r => r.path === '/opportunities/feed' && r.compact === 'true'),
        'Unexpected public feed or extra health request');
    check(requests.some(r => r.offset === '100') && requests.some(r => r.window === 'older') &&
        requests.some(r => r.filter === 'exception'), 'Missing a result window or next page');
    check((await cards.count()) === 103, 'Missing listings in expanded feed');
    for (const [id, text] of [[1, 'Book guests'], [101, 'Plan the evening broadcast']]) {
        const card = page.locator('#company-list [data-opportunity-id="' + id + '"]');
        await card.locator('.pp-card-toggle').click();
        check((await card.textContent()).includes(text), 'Lost employer text for ' + id);
    }
    // A healthy primary page does not guarantee the same host can serve an expansion.
    for (const failure of ['later-gateway', 'later-maintenance']) {
        scenario = failure;
        await go('?api=prod&locations=extended');
        await show(102);
        check(contacted() === '0,0,0,1', 'Did not recover the additional page after ' + failure);
        check(requests[3].filter === 'exception' && requests[3].compact === 'true', 'Retried the wrong page');
        check(await page.locator('#error-banner').isHidden(), 'An error survived recovery');
    }
    scenario = 'later-limited';
    await go('?api=prod&locations=extended');
    await page.locator('#error-banner .listing-retry').waitFor();
    check(contacted() === '0,0,0' && (await cards.count()) === 101, 'Retried a rate-limited regional lookup');

    scenario = 'later-all-failed';
    await go('?api=prod&locations=extended');
    await page.locator('#error-banner .listing-retry').waitFor();
    check(contacted() === '0,0,0,1,2' && (await cards.count()) === 101, 'Lost usable jobs after a later outage');
    scenario = 'primary';
    requests.length = 0;
    await page.locator('#error-banner .listing-retry').click();
    await show(102);
    check(contacted() === '0' && requests[0].filter === 'exception', 'Resent successful pages or missed the restored host');

    scenario = 'blocked';
    await go();
    await show(101);
    check(contacted() === '0,1,2,2', 'Wrong host order for a blocked fallback');
    check(await page.evaluate(() => window.api.getNetworkDiagnostics().activeBaseUrl) === 'https://' + hosts[2],
        'Did not remember the working host');
    scenario = 'gateway';
    await go('?job=101');
    await show(1);
    check(contacted() === '0,1' && requests.every(r => r.path === '/opportunities/101' && r.compact === null),
        'Direct link probed the API or lost the full record');
    for (const failure of ['wrong-id', 'partial', 'empty-404']) {
        scenario = failure;
        await go('?job=101');
        await show(1);
        check(contacted() === '0,1', 'Did not recover from ' + failure);
    }
    scenario = 'healthy';
    await go('?job=102');
    await page.locator('#company-list .empty-state').filter({ hasText: 'This job is no longer on the board.' }).waitFor();
    check(contacted() === '0', 'Retried a closed listing');
    await page.evaluate(async () => { try { await window.api.requestMagicLink('test@example.invalid'); } catch {} });
    check(requests.filter(r => r.method === 'POST').length === 1, 'Repeated a rejected write');
    scenario = 'maintenance';
    await go();
    await show(101);
    check(contacted() === '0,1,1', 'Did not recover from a maintenance page');
    await go('?job=101');
    await show(1);
    check(contacted() === '0,1', 'Mistook a maintenance page for a closed link');
    scenario = 'limited';
    await go();
    await page.locator('#error-banner .listing-retry').waitFor();
    check(contacted() === '0', 'Retried a rate-limited request');
    scenario = 'broken';
    await go();
    await page.locator('#error-banner .listing-retry').waitFor();
    check((await cards.count()) === 0, 'Invalid data appeared as a job');
    scenario = 'healthy';
    requests.length = 0;
    await page.locator('#error-banner .listing-retry').click();
    await show(101);
    check(contacted() === '0,0', 'Retry did not start from the primary server');

    // A successful first page has already selected a server. Lose the
    // connection midway through the feed, then restore only the primary.
    // Use the production host list without localhost development fallbacks.
    scenario = 'interrupted';
    await go('?api=prod');
    const retry = page.locator('#error-banner .listing-retry');
    await retry.waitFor();
    check(contacted() === '0,0,1,2', 'Wrong host order after a connection drop');
    scenario = 'primary';
    requests.length = 0;
    await retry.click();
    await show(101);
    check(contacted() === '0,0', 'Stuck on a fallback after the second page failed');

    // A shared job can load before the same outage affects the browse view.
    await go('?api=prod&job=101');
    await show(1);
    scenario = 'offline';
    await page.locator('#company-list .pp-browse-all').click();
    await retry.waitFor();
    check(contacted() === '0,0,1,2', 'Unexpected requests after leaving a shared job');
    scenario = 'primary';
    requests.length = 0;
    await retry.click();
    await show(101);
    check(contacted() === '0,0', 'Could not recover the board after opening a shared job');
    await page.goBack();
    await show(1);
    check(await cards.getAttribute('data-opportunity-id') === '101', 'Back lost the original job');
    // A signed-out board can prefer api2 without changing the configurable
    // client or the order of authenticated health checks. Intercept all calls.
    scenario = 'healthy';
    requests.length = 0;
    const audit = await page.evaluate(async () => {
        const Client = window.api.constructor;
        const pinned = new Client();
        pinned.baseUrls = [pinned.baseUrls[1], pinned.baseUrls[0]];
        pinned.baseUrl = pinned.baseUrls[0];
        await pinned.getOpportunityFeed();
        const account = new Client();
        account.token = 'synthetic-guest-routing-test';
        await account.getOpportunityFeed();
        return [pinned.baseUrl, account.baseUrl];
    });
    check(audit[0] === 'https://' + hosts[1] && audit[1] === 'https://' + hosts[2],
        'Guest priority affected a custom base or a signed-in account');
    check(contacted() === '1,2,2' && requests[1].path === '/health',
        'A public read probed health or the signed-in request skipped it');
    check(!errors.length, errors.join(', '));
    return { checks: 'Compact pages, regional jobs, older posts, blocked hosts, direct links, rate limits and recovery after a connection drop' };
}
