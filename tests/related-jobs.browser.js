// A shared role can lead to one public search. A private city must stay local.
async page => {
    const origin = 'http://localhost:8080';
    const site = 'https://producer-producer.com';
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const roles = [
        ['Film Producer, Fixed-Term', true, 'fixed-term-producers', 'Fixed-term producers'],
        ['Executive Producer, Games', true, 'remote-producers', 'Remote producers'],
        ['Senior Producer, Newscast Evenings', false, 'senior-producers', 'Senior producers'],
        ['Executive Producer, Digital', false, 'executive-producers', 'Executive producers'],
        ['Art Director', true], ['Producer', false], ['Producer', true, null, null, false],
    ];
    const jobs = roles.map(([title, is_remote, , , active], i) => ({
        title, id: i + 1, is_remote, is_active: active !== false, filter_status: 'pass', source: 'greenhouse',
        company_name: 'Studio', description: 'Produce and edit interviews for a new series.',
        city: 'New York', state: 'NY', country: 'US', location_raw: 'New York, NY', score: 80,
        posted_date: new Date().toISOString(), first_seen: new Date().toISOString(),
        url: 'https://example.invalid/jobs/' + (i + 1),
    }));
    const past = new Date(Date.now() - 30 * 86400000).toISOString();
    const confirmed = new Date().toISOString();
    const archive = [
        // These are listed in public results, including the recently
        // republished role in the recent window. Keep the evidence that
        // makes them eligible even on an older version of the detail API.
        { ...jobs[1], id: 8, first_seen: past, posted_date: past, employer_verified_at: confirmed },
        { ...jobs[3], id: 9, first_seen: past, posted_date: past, employer_verified_at: confirmed },
        { ...jobs[3], id: 10, first_seen: past, employer_verified_at: confirmed },
        { ...jobs[1], id: 11, first_seen: past, posted_date: new Date(Date.now() - 86400000).toISOString(), source_updated_at: new Date().toISOString() },
    ];
    const calls = [], errors = [], extra = [];
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
        localStorage.setItem('pp_guest_city', 'Private City');
        window.copied = [];
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: url => window.copied.push(url) } });
    });
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === site) {
            const response = await route.fetch({ url: origin + url.pathname + url.search, maxRedirects: 0 });
            return route.fulfill({ response });
        }
        if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') return route.abort();
        const path = url.pathname.replace(/^\/v1/, '');
        const json = data => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': site },
            body: JSON.stringify(data) });
        calls.push(path);
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') {
            if (url.searchParams.get('filter_status') === 'exception') return json([]);
            if (url.searchParams.get('window') === 'older') return json([archive[0], archive[1], archive[3]]);
            return json([...jobs.filter(job => job.is_active), archive[2]]);
        }
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) return json([...jobs, ...archive][Number(id) - 1]);
        extra.push(url.href);
        return route.abort();
    });
    for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 700 });
        const root = width < 768 ? '#m-feed' : '#company-list';
        const browse = page.locator(root + ' .pp-browse-all');
        const link = page.locator(root + ' .pp-related-jobs');
        for (const [i, [, , slug, label]] of roles.entries()) {
            calls.length = 0;
            const shared = site + '/?job=' + (i+1) + '&private=1#secret';
            await page.goto(shared);
            await browse.waitFor();
            if (!slug) {
                check(await link.count() === 0, 'Unexpected search link ' + i);
                continue;
            }
            const title = page.locator(root + ' .pp-card-toggle');
            await title.waitFor();
            check(calls.join() === '/opportunities/' + (i+1), 'Extra first-page reads ' + calls);
            check(await link.innerText() === label && await link.getAttribute('href') === '/jobs/' + slug + '/', 'Wrong path');
            check(await link.evaluate(n => n.getBoundingClientRect().height >= 44 && document.documentElement.scrollWidth <= innerWidth),
                'Clipped search link');
            await page.keyboard.press('Tab');
            check(await page.locator(root + ' .pp-action-save').evaluate(n => n === document.activeElement), 'Save no longer next');
            await page.keyboard.press('Shift+Tab');
            await page.keyboard.press('Shift+Tab');
            check(await link.evaluate(n => n === document.activeElement), 'Lost keyboard focus');
            if (width !== 320 && width !== 1280) continue;
            await page.keyboard.press('Enter');
            const copy = page.locator('.pp-search-link:visible');
            await copy.waitFor();
            check(await copy.getAttribute('href') === site + '/jobs/' + slug + '/', 'Privacy or preview mismatch');
            check(await page.locator(root + ' .pp-card-wrap').count() > 0, 'No roles in the public search');
            await copy.click();
            check(await page.evaluate(() => window.copied[0]) === site + '/jobs/' + slug + '/', 'Copied a private link');
            await page.goBack();
            await browse.waitFor();
            check(page.url() === shared && await link.isVisible(), 'Back lost the original job');
            check(await page.evaluate(() => localStorage.getItem('pp_guest_city')) === 'Private City', 'Changed preference');
        }
        for (const [id, path] of [
            [8, '/?category=producer&locations=remote&older=1'],
            [9, '/?q=executive+producer&locations=extended&older=1'],
            [10, '/jobs/executive-producers/'],
            [11, '/?category=producer&locations=remote&older=1'],
        ]) {
            await page.goto(site + '/?job=' + id + '&private=1#secret');
            await link.waitFor();
            check(await link.evaluate(a => a.href) === site + path, 'Wrong window for ' + id);
            if (width !== 320 && width !== 1280) continue;
            await link.click();
            await page.locator(root + ' [data-opportunity-id="' + id + '"]').waitFor();
            const copy = page.locator('.pp-search-link:visible');
            check(await copy.getAttribute('href') === site + path, 'Wrong public search for ' + id);
        }
    }
    check(!errors.length && !extra.length, JSON.stringify({ errors, extra }));
    return 'One matching public search per role, no additional requests, private preferences and Back at four widths';
}
