// A job can leave search results before the employer closes applications.
async page => {
    const root = 'http://localhost:8080';
    const preview = 'https://api2.producer-producer.com/jobs/';
    const detail = 'https://api2.producer-producer.com/v1/opportunities/';
    const pageUrl = root + '/jobs/shortlist/';
    const job = {
        id: 54683, title: 'Freelance Feature Producer - NBC Sports', company_name: 'NBCUniversal',
        city: 'Stamford', state: 'CT', posted_date: '2026-12-07T15:57:46.557000Z',
        first_seen: '2026-12-08T00:14:22.701738Z', is_remote: false, is_active: true,
        filter_status: 'pass', closing_at: null, closing_date: null,
        url: 'https://jobs.smartrecruiters.com/NBCUniversal3/744000165789789-freelance-feature-producer-nbc-sports?oga=true',
    };
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const errors = [], reads = [], bad = [];
    let mode = '', inflight = 0, peak = 0, count = 0;
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => { Date.now = () => Date.parse('2026-12-29T00:14:23Z'); });
    await page.context().addCookies([{ name: 'private', value: 'test', url: detail, secure: true }]);
    await page.route('**/*', async route => {
        const req = route.request();
        const url = req.url();
        if (new URL(url).origin === root) return route.continue();
        if (['fonts.googleapis.com', 'fonts.gstatic.com'].includes(new URL(url).hostname)) return route.abort();
        if (!url.startsWith(preview) && !url.startsWith(detail)) {
            bad.push(url);
            return route.abort();
        }
        const headers = await req.allHeaders();
        if (headers.cookie || headers.authorization || headers.referer || req.method() !== 'GET') bad.push(url);
        const id = Number(url.split('/').at(-1));
        reads.push(url);
        inflight++;
        peak = Math.max(peak, inflight);
        try {
            const cors = { 'access-control-allow-origin': root };
            if (url.startsWith(preview)) {
                const outside = id !== 56332 && id !== 55398;
                const title = outside ? 'This job is outside the current feed.' : 'Producer ' + id;
                const summary = outside ? 'Check the listing for availability.' : 'New York, NY';
                const body = `<!doctype html><meta property="og:site_name" content="Producer-Producer">
                    <meta property="og:url" content="${url}"><meta property="og:title" content="${title}">
                    <meta property="og:description" content="${summary}">`;
                return route.fulfill({ contentType: 'text/html', headers: cors, body, status: id === 45 ? 404 : 200 });
            }
            const result = { ...job, id };
            if (mode === 'inactive') result.is_active = false;
            if (mode === 'ineligible') result.filter_status = 'fail';
            if (mode === 'wrong-id') result.id = 123;
            if (mode === 'expired') result.closing_at = '2026-12-29T00:14:23Z';
            if (mode === 'expired-utc') result.closing_at = '2026-12-29T00:14:23';
            if (id === 55480) {
                result.title = 'Cinematographer';
                result.company_name = 'National Football League';
                result.url = 'https://job-boards.greenhouse.io/nflcareers/jobs/5503765008';
                result.posted_date = '2026-12-18T00:00:00Z';
                if (mode === 'new-evidence') result.source_updated_at = '2026-12-28T21:00:00Z';
                if (mode === 'new-listing') result.url += '1';
            }
            if (mode === 'past-date') result.closing_date = '2026-12-28';
            if (mode === 'today') result.closing_date = '2026-12-29';
            if (mode === 'malformed') result.title = '';
            if (mode === 'bad-time') result.closing_at = 'not a date';
            if (mode === 'bad-day') result.closing_date = '2026-02-30';
            if (mode === 'no-url') result.url = '';
            if (mode === 'untrusted') result.title = '<img src="https://example.invalid/track"> Producer';
            if (mode === 'slow') await new Promise(resolve => setTimeout(resolve, 200));
            const status = mode === 'gone' ? 404 : mode === 'unavailable' ? 503 : 200;
            return route.fulfill({ headers: cors, status, contentType: 'application/json', body: JSON.stringify(result) });
        } finally {
            inflight--;
        }
    });
    const list = page.locator('#jobs li');
    const load = async (variant, ids = '56332,54683,55398') => {
        mode = variant;
        await page.goto(pageUrl + '?test=' + variant + ++count + '#jobs=' + ids);
        await page.locator('#notice').waitFor({ state: 'hidden' });
    };
    let checks = 0;
    for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 844 });
        const start = reads.length;
        await load('outside');
        const titles = await list.locator('a').allTextContents();
        check(titles.join('|') === 'Producer 56332|Freelance Feature Producer - NBC Sports at NBCUniversal|Producer 55398',
            'Wrong titles or order at ' + width + ' ' + titles);
        check(await list.nth(1).locator('a').getAttribute('href') === '/?job=54683', 'Unsafe direct link');
        check(await list.nth(1).locator('p').innerText() === 'Stamford, CT · Outside search results · Check availability',
            'Missing outside note');
        check(reads.length === start + 4 && reads.slice(start).filter(u => u.startsWith(detail)).join() === detail + job.id,
            'Unexpected public reads at ' + width + ' ' + reads.slice(start).join());
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width);
        checks++;
    }
    for (const variant of ['inactive', 'ineligible', 'gone', 'expired', 'expired-utc', 'past-date']) {
        await load(variant);
        check(await list.nth(1).getAttribute('data-unavailable') === '' && !await list.nth(1).locator('a').count(),
            'Reopened a withdrawn record ' + variant);
        checks++;
    }
    for (const variant of ['wrong-id', 'malformed', 'bad-time', 'bad-day', 'no-url', 'unavailable']) {
        await load(variant);
        const retry = list.nth(1).getByRole('button', { name: 'Retry job 54683' });
        check(await retry.count() === 1 && !await list.nth(1).locator('a').count(), 'Untrusted preview ' + variant);
        mode = 'today';
        await retry.click();
        await list.nth(1).locator('a').waitFor();
        checks++;
    }
    for (const variant of ['outside', 'new-evidence', 'new-listing']) {
        await load(variant, '56332,55480');
        check(await list.nth(1).locator('a').count() === (variant === 'outside' ? 0 : 1),
            'Incorrect withdrawal decision for ' + variant);
        checks++;
    }
    const before = reads.length;
    await load('withdrawn', '56332,45');
    check(reads.length === before + 2 && await list.nth(1).getAttribute('data-unavailable') === '', 'A 404 started a second request');
    await load('untrusted', '54683,55398');
    check(await list.first().locator('a').textContent() === '<img src="https://example.invalid/track"> Producer at NBCUniversal' &&
        !await list.locator('img').count(), 'Remote markup was interpreted');
    await load('multiple', '101,102,103,104,105');
    check(await list.locator('a').count() === 5 && peak <= 2, 'Broke the worker limit');
    mode = 'slow';
    await page.goto(pageUrl + '?test=delay#jobs=101,102');
    await page.waitForFunction(() => document.querySelectorAll('#jobs li').length === 2);
    await page.evaluate(() => { location.hash = '#jobs=56332,55398'; });
    await page.getByText('Producer 56332', { exact: true }).waitFor();
    await page.getByText('Producer 55398', { exact: true }).waitFor();
    check((await list.locator('a').allTextContents()).join() === 'Producer 56332,Producer 55398',
        'An obsolete result replaced the selection');
    check(!errors.length && !bad.length, errors.concat(bad).join(' / '));
    return { checks: checks + 4, peak, errors };
}
