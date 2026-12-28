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
    const preview = (id, url) => `<!doctype html><meta property="og:site_name" content="Producer-Producer">
        <meta property="og:url" content="${url}">
        <meta property="og:title" content="Producer ${id} at Studio &amp; Co">
        <meta property="og:description" content="New York, NY">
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
    for (const variant of ['gone', 'failed', 'wrong-id', 'wrong-domain', 'other-error']) {
        mode = variant;
        await page.goto(path + '?case=' + variant + '#jobs=56303,54870,56340');
        await ready();
        check((await links()).join() === '/?job=56303,/?job=56340', 'Bad preview hid a good job');
        if (variant === 'gone') {
            check((await rows.nth(1).innerText()).includes('no longer available'), 'Unavailable job led to a retry');
        } else {
            mode = 'normal';
            requests.length = 0;
            await rows.nth(1).getByRole('button', { name: 'Retry job 54870' }).click();
            await rows.nth(1).locator('a').waitFor();
            check(requests.join() === '54870', 'Retry reloaded unrelated jobs');
        }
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
    await ready();
    check((await links()).length === 5, 'Back did not restore all five');
    check(active === 0, "Preview reads did not settle");
    check(!errors.length && !unexpected.length, JSON.stringify({ errors, unexpected }));
    return 'One-link shortlist, privacy, two official domains, partial failure, retry, Back and four widths';
}
