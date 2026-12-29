// The list must load only the selected public previews, even in a signed-in browser.
async page => {
    const origin = 'http://localhost:8080';
    const site = 'https://producer-producer.com';
    const api = 'https://api2.producer-producer.com/jobs/';
    const old = 'https://api.producer-producer.com/jobs/';
    const path = site + '/jobs/shortlist/';
    const link = path + "#jobs=56303,54870,56340";
    const errors = [], requests = [], unexpected = [];
    const check = (ok, message) => { if (!ok) throw Error(message); };
    page.setDefaultTimeout(6000);
    await page.context().addCookies([{ name: 'private', value: 'test', url: api, secure: true }]);
    page.on('pageerror', error => errors.push(error.message));
    let mode = 'normal', active = 0, maximum = 0;
    const date = (id, mode) => {
        const values = { '56303': '2026-12-23', '54870': '2026-12-10' };
        if (mode === 'invalid-date') return '2026-02-31';
        if (mode === 'future-date') return '2099-01-01';
        if (mode === 'partial-date') return '2026-12';
        if (mode === 'time') return '2026-12-28T00:00:00Z';
        if (mode === 'old') return '';
        return values[id];
    };
    await page.addInitScript(() => { Date.now = () => Date.parse('2026-12-28T12:00:00Z'); });
    const preview = (id, url) => `<!doctype html><meta property="og:site_name" content="Producer-Producer">
        <meta property="og:url" content="${url}">
        <meta property="og:title" content="Producer ${id} at Studio &amp; Co">
        <meta property="og:description" content="New York, NY">
        ${date(id, mode) ? '<meta name="producer-producer:posted-date" content="' + date(id, mode) + '">' : ''}
        <script>window.remoteContent = true;</script><img src="https://example.invalid/image.png">`;
    await page.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin === site) {
            const response = await route.fetch({ url: origin + url.pathname + url.search, maxRedirects: 0 });
            return route.fulfill({ response });
        }
        if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') return route.abort();
        if (!req.url().startsWith(api) || !/^\/jobs\/\d+$/.test(url.pathname) || req.method() !== 'GET' || url.search) {
            unexpected.push(req.url());
            return route.abort();
        }
        const id = url.pathname.split('/').pop();
        const headers = await req.allHeaders();
        if (headers.authorization || headers.cookie || headers.referer) unexpected.push('Private headers');
        requests.push(id);
        active++;
        maximum = Math.max(maximum, active);
        const variant = mode;
        try {
            const body = preview(id, (id === '56303' ? old : api) + id);
            const response = { contentType: 'text/html', headers: { 'access-control-allow-origin': site } };
            if (variant === 'empty' || (variant === 'mixed' && id !== '54870')) {
                return route.fulfill({ ...response, body, status: 404 });
            }
            if (variant === 'mixed' && id === '54870') return route.fulfill({ ...response, body, status: 503 });
            if (variant === 'gone' && id === '54870') return route.fulfill({ ...response, body, status: 404 });
            if (variant === 'failed' && id === '54870') return route.fulfill({ ...response, body, status: 503 });
            if (variant === 'wrong-id' && id === '54870') return route.fulfill({ ...response, body: preview(id, old + '1') });
            if (variant === 'wrong-domain' && id === '54870') return route.fulfill({ ...response, body: preview(id, 'https://example.invalid/jobs/' + id) });
            if (variant === 'other-error' && id === '54870') return route.fulfill({ ...response, body: '<html>Missing</html>', status: 404 });
            await new Promise(resolve => setTimeout(resolve, variant === 'slow' ? 400 : id === '56303' ? 65 : 8));
            return route.fulfill({ ...response, body });
        } finally {
            active--;
        }
    });
    const rows = page.locator('#jobs li');
    const links = () => rows.locator('a').evaluateAll(nodes => nodes.map(n => n.getAttribute('href')));
    const ready = async () => {
        await page.locator('#jobs li').first().waitFor();
        await page.locator('#notice').waitFor({ state: 'hidden' });
    };
    for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 650 });
        requests.length = 0;
        await page.goto(width === 320 ? link : path + "?size=" + width + "#jobs=56303,54870,56340");
        await ready();
        check(requests.join() === '56303,54870,56340', 'Unexpected reads ' + requests);
        check((await links()).join() === '/?job=56303,/?job=54870,/?job=56340', 'Selection order lost');
        check((await rows.first().innerText()).includes('Studio & Co'), 'Preview title was not decoded');
        const details = await rows.allInnerTexts();
        check(details[0].includes('New York, NY · Posted Dec 23, 2026') &&
            details[1].includes('New York, NY · Posted Dec 10, 2026'), 'Missing publication date or day shifted');
        check(!details[2].includes('Posted'), 'Invented publication date for an undated job');
        check(!await page.evaluate(() => window.remoteContent), 'Content ran inside the shortlist');
        check(await page.getByRole('link', { name: 'Browse all jobs' }).getAttribute('href') === '/', 'No way back to board');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow ' + width);
        check(await rows.locator('a').evaluateAll(nodes => nodes.every(n => n.getBoundingClientRect().height >= 44)), 'Small link');
        await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Large text overflow');
    }
    for (const hash of ['#jobs=1', '#jobs=2,2', '#jobs=0,2', '#jobs=01,2', '#jobs=1,2,3,4,5,6',
        '#jobs=2147483648,3', '#jobs=1,2&city=LA', '#jobs=1,2%2C3', '#jobs=-1,3', '#private', '']) {
        requests.length = 0;
        await page.goto(path + '?round=' + encodeURIComponent(hash) + hash);
        await page.getByText('This shortlist link is incomplete or invalid.').waitFor();
        check(!requests.length && !await rows.count(), 'Malformed link loaded jobs ' + hash);
    }
    for (const variant of ['invalid-date', 'future-date', 'partial-date', 'time', 'old']) {
        mode = variant;
        await page.goto(path + '?case=' + variant + '#jobs=56303,54870,56340');
        await ready();
        check((await links()).length === 3 && !(await rows.allInnerTexts()).some(text => text.includes('Posted')),
            'A missing or invalid date changed the shortlist ' + variant);
    }
    for (const variant of ['gone', 'failed', 'wrong-id', 'wrong-domain', 'other-error']) {
        mode = variant;
        await page.goto(path + '?case=' + variant + '#jobs=56303,54870,56340');
        await ready();
        check((await links()).join() === '/?job=56303,/?job=56340', 'Bad preview hid a good job');
        if (variant === 'gone') {
            check((await rows.nth(1).innerText()).includes('no longer on the board'), 'Missing preview claimed a closure');
        } else {
            mode = 'normal';
            requests.length = 0;
            await rows.nth(1).getByRole('button', { name: 'Retry job 54870' }).click();
            await rows.nth(1).locator('a').waitFor();
            check(requests.join() === '54870', 'Retry reloaded unrelated jobs');
            check(await rows.nth(1).locator('a').evaluate(el => el === document.activeElement), 'Focus lost after retry');
        }
    }
    mode = 'failed';
    await page.goto(path + '?case=persistent#jobs=56303,54870,56340');
    await ready();
    requests.length = 0;
    const retry = rows.nth(1).getByRole('button', { name: 'Retry job 54870' });
    await retry.focus();
    await page.keyboard.press('Enter');
    const direct = rows.nth(1).getByRole('link', { name: /Open job directly/ });
    await direct.waitFor();
    check(requests.join() === '54870' && await direct.getAttribute('href') === '/?job=54870', 'Wrong direct fallback');
    check(await retry.evaluate(el => el === document.activeElement), 'Focus lost after failed retry');
    for (const width of [320, 1440]) {
        await page.setViewportSize({ width, height: 740 });
        mode = 'empty';
        requests.length = 0;
        await page.goto(path + '?closed=' + width + '#jobs=56303,54870,56340');
        const closed = page.getByText('These jobs are no longer listed here.', { exact: true });
        const browse = page.getByRole('link', { name: 'Browse all locations' });
        await closed.waitFor();
        check(await rows.count() === 0 && await browse.getAttribute('href') === '/?locations=extended', 'Dead end');
        check(requests.length === 3 && new Set(requests).size === 3, 'Extra preview requests on unavailable jobs');
        mode = 'mixed';
        await page.goto(path + '?mix=' + width + '#jobs=56303,54870,56340');
        await ready();
        check((await rows.nth(0).innerText()).startsWith('Job 1') &&
            (await rows.nth(2).innerText()).startsWith('Job 3'), 'Lost the positions in a mixed list');
        const retryLast = rows.nth(1).getByRole('button', { name: 'Retry job 54870' });
        await retryLast.focus();
        mode = 'empty';
        requests.length = 0;
        await page.keyboard.press('Enter');
        await closed.waitFor();
        check(requests.join() === '54870' && await browse.evaluate(a => document.activeElement === a), 'Lost focus or retried other jobs');
        mode = 'normal';
        await page.evaluate(() => { location.hash = '#jobs=56340,56303'; });
        await ready();
        check((await links()).join() === '/?job=56340,/?job=56303' && !await browse.count(), 'Recovery outlived hash change');
        check(await page.getByRole('link', { name: 'Browse all jobs' }).getAttribute('href') === '/', 'Wrong normal route');
    }
    check(maximum <= 2, "Too many simultaneous preview requests");
    mode = "slow";
    await page.goto(path + '?case=late#jobs=56303,54870,56340,56633,55693');
    await page.waitForFunction(() => document.querySelectorAll('#jobs li').length === 5);
    mode = 'normal';
    await page.evaluate(() => { location.hash = 'jobs=56340,56303'; });
    await ready();
    await page.waitForTimeout(450);
    check((await links()).join() === '/?job=56340,/?job=56303', 'Earlier selection overwrote a newer one');
    await page.goBack();
    // The previous two rows can remain visible through hash navigation,
    // with the notice already hidden. Wait for the restored selection.
    await page.locator('#jobs li a').nth(4).waitFor();
    await ready();
    check((await links()).length === 5, 'Back did not restore all five');
    check(active === 0, "Preview reads did not settle");
    check(!errors.length && !unexpected.length, JSON.stringify({ errors, unexpected }));
    return 'One-link shortlist, privacy, two official domains, validated UTC posting dates, partial failure, retry, Back and four widths';
}
