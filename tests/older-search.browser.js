// Run with playwright-cli run-code --filename tests/older-search.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    page.setDefaultTimeout(6500);
    page.on('pageerror', error => errors.push(error.message));
    const base = {
        title: 'Producer', company_name: 'Studio', city: 'New York', state: 'NY', country: 'US',
        source: 'greenhouse', location_raw: 'New York, NY', description: 'Book guests and produce the daily show.',
        url: 'https://example.com/jobs/1', is_active: true, score: 80, filter_status: 'pass',
        first_seen: new Date().toISOString(),
    };
    const regional = [43920, 43916].map((number, i) => ({
        ...base, id: i + 2, company_name: 'Nexstar Media Group', city: 'Knoxville', state: 'TN', location_raw: 'Knoxville, TN',
        source: 'workday', external_id: 'REQ-' + number, title: 'Producer I, News', filter_status: 'exception',
        url: 'https://nexstar.wd5.myworkdayjobs.com/nexstar/job/TN-Knoxville/Producer-I--News_REQ-' + number,
    }));
    const older = {
        ...base, id: 4, title: 'Freelance Producer - Kansas City, Missouri', company_name: 'MLB Network',
        city: 'Kansas City', state: 'MO', location_raw: 'Kansas City, Missouri', salary_raw: '$1,000 - $1,200 per day',
        first_seen: new Date(Date.now() - 40 * 86400000).toISOString(), filter_status: 'exception',
        url: 'https://example.com/jobs/4',
    };
    let olderRequests = 0;
    const attempts = [];
    let unavailable = false, dropPrimary = false;
    await page.addInitScript(() => {
        window.shares = [];
        Object.defineProperty(navigator, 'share', { value: async value => window.shares.push(value) });
        Object.defineProperty(navigator, 'canShare', { value: () => true });
    });
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') {
            if (url.searchParams.get('window') === 'older') {
                olderRequests++;
                attempts.push(url.origin);
                if (unavailable || dropPrimary) {
                    dropPrimary = false;
                    return json({ detail: 'Unavailable' }, 503);
                }
                return json([older]);
            }
            return json(url.searchParams.get('filter_status') === 'exception' ? regional : [{ ...base, id: 1 }]);
        }
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) {
            const job = [{ ...base, id: 1 }, ...regional, older][Number(id) - 1];
            return job ? json(job) : json({ detail: 'Opportunity not found' }, 404);
        }
        return route.abort();
    });
    for (const width of [390, 1260]) {
        const mobile = width < 600;
        await page.setViewportSize({ width, height: 825 });
        const feed = mobile ? '#m-feed' : '#company-list';
        const input = (mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search';
        const card = id => page.locator(feed + ' [data-opportunity-id="' + id + '"]');
        const include = page.locator(feed + ' .pp-search-older');
        const query = 'producer in Kansas City';
        const before = olderRequests;
        // The local fixture server also listens on one development API origin.
        // Only the public host list models an outage on the published site.
        await page.goto(origin + '/?api=prod&category=producer&sort=pay&min_score=70&q=producer+in+Kansas+City');
        await page.locator(feed + ' .pp-search-everywhere').click();
        await include.waitFor();
        check(await include.textContent() === 'Include older posts', 'No clear action for an older role');
        check(olderRequests === before && !new URL(page.url()).searchParams.has('older'), 'Older requests started without a click');
        // A single 503 now recovers on another public host. Only a failure
        // across all hosts should require an explicit retry by the reader.
        // Signed-out pages use the second first-party host first. The
        // health-probe order on the client stays independent of these reads.
        const hosts = ['https://api2.producer-producer.com', 'https://producer-producer-api.fly.dev', 'https://api.producer-producer.com'];
        check(hosts.length === 3 && hosts.every(url => url.startsWith('https://')), 'Public fallback hosts missing');
        unavailable = mobile;
        dropPrimary = !mobile;
        await include.focus();
        await page.keyboard.press('Enter');
        if (mobile) {
            const retry = page.locator('#m-error .listing-retry');
            await retry.waitFor();
            check(!(await include.count()), 'Empty suggestion shown during failure');
            check(attempts.slice(before).join() === hosts.join(), 'Older retry order was ' + attempts.slice(before).join() + ' expected ' + hosts.join());
            unavailable = false;
            await retry.click();
        }
        await card(4).waitFor();
        const expected = mobile ? [...hosts, hosts[0]] : hosts.slice(0, 2);
        check(attempts.slice(before).join() === expected.join(), 'Older posts retry order: ' + attempts.slice(before));
        const params = new URL(page.url()).searchParams;
        check(params.get('older') === '1' && params.get('q') === query && params.get('sort') === 'pay' &&
            params.get('locations') === 'extended' && params.get('category') === 'producer' && params.get('min_score') === '70',
            'Search filters were lost');
        const share = page.locator('.pp-search-link');
        await share.click();
        const selection = await page.evaluate(() => window.shares[0]);
        const shared = new URL(selection.url);
        check(!shared.searchParams.has('api'), 'The test host override leaked into a public link');
        params.delete('api');
        check(shared.origin === origin && shared.pathname === '/' && shared.searchParams.size === params.size &&
            Array.from(params).every(([key, value]) => shared.searchParams.get(key) === value) &&
            selection.text.includes('Includes older posts'), 'Shared query lost older posts');
        await page.evaluate(() => localStorage.clear());
        await page.goto(selection.url);
        await card(4).waitFor();
        check(await page.locator(feed + ' .pp-card-wrap').count() === 1, 'Recipient had different results');
        await card(4).locator('.pp-card-toggle').click();
        await card(4).locator('.pp-job-link').click();
        const details = await page.evaluate(() => window.shares[0]);
        check(details.url === origin + '/?job=4' && details.text ===
            'Freelance Producer - Kansas City, Missouri at MLB Network · $1,000 - $1,200 per day', 'Duplicate city or wrong pay on share');
        await page.fill(input, 'producer in Miami');
        await page.press(input, 'Enter');
        check(!(await include.count()), 'Repeated suggestion after older posts were included');
        await page.goto(origin + '/?locations=extended&q=producer+in+Knoxville');
        await card(2).waitFor();
        for (const job of regional) {
            await card(job.id).locator('.pp-card-toggle').click();
            const link = card(job.id).locator('.pp-job-link');
            const label = job.title + ' at Nexstar Media Group · Knoxville, TN · ' + job.external_id;
            check(await link.getAttribute('aria-label') === 'Share job for ' + label, 'Indistinguishable job control');
            check((await card(job.id).locator('.pp-action-link').getAttribute('aria-label')).includes(label), 'Indistinguishable application link');
            await link.click();
            const data = await page.evaluate(() => window.shares.at(-1));
            check(data.text === label && data.url === origin + '/?job=' + job.id, 'Wrong requisition or job URL');
        }
        await page.goto(origin + '/?locations=extended&min_score=90&q=producer+in+Knoxville');
        await page.getByText('No jobs reach this score.', { exact: false }).first().waitFor();
        check(!(await include.count()), 'Older suggestion obscured a score restriction');
        await page.goto(origin + '/?job=5');
        await page.getByText('This job is no longer on the board.', { exact: false }).first().waitFor();
        check(!(await include.count()), 'Unavailable job offered an unrelated search');
    }
    check(!errors.length, errors.join(' / '));
    return { checks: 'Older posts, retries, public URL and distinct job context at two widths', errors };
}
