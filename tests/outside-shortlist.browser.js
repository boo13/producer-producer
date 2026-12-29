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
    // Reopening a shortlist is independent of the sender's location settings.
    // Don't lose a second office, erase remote restrictions, or collapse two jobs.
    const examples = [
        { location_raw: 'New York, NY; Washington, District of Columbia, US', title: 'News Producer at Beacon Media',
            place: 'New York, NY · Washington, DC', company_name: 'Beacon Media' },
        { location_raw: 'Remote, CA; New York, NY; New York, New York, United States',
            is_remote: true, city: '', state: 'CA', place: 'Remote (CA) · New York, NY' },
        { is_remote: true, location_raw: 'Remote', city: null, state: null,
            description: 'Location: Remote in Approved States', place: 'Remote · Approved US states' },
        { is_remote: true, location_raw: 'Remote', city: null, state: null,
            description: 'Older jobs were remote in approved states. New contracts have changed.', place: 'Remote (US)' },
        { is_remote: true, location_raw: 'Remote Worker Location, Missouri, United States of America',
            city: null, state: 'MO', place: 'Remote (MO)' },
        { location_raw: 'London, UK; Paris, France', country: 'GB', city: 'London', state: null,
            place: 'London, UK · Paris, France' },
        { location_raw: 'Remote, US', is_remote: true, city: '', state: '',
            description_cleaned: 'Candidates must live in a state where Example has a registered entity.',
            place: 'Remote · Eligible US states' },
        { source: 'workday', company_name: 'Warner Bros. Discovery', department: 'CNN',
            headline: 'News Producer at CNN', place: 'Stamford, CT' },
        { source: 'workday', title: 'ESPN News Producer', company_name: 'The Walt Disney Company', department: 'ESPN',
            headline: 'ESPN News Producer', place: 'Stamford, CT' },
        { source: 'workday', external_id: 'R136', url: 'https://example.wd5.myworkdayjobs.com/jobs/job/CT/Producer_R136-2',
            place: 'Stamford, CT' },
        { source: 'workday', external_id: 'R137', url: 'https://example.wd5.myworkdayjobs.com/jobs/job/CT/Producer_R137',
            place: 'Stamford, CT · R137' },
        { source: 'workday', external_id: 'R138', url: 'https://example.wd5.myworkdayjobs.com.example.com/jobs/job/CT/Producer_R138',
            place: 'Stamford, CT' },
        { source: 'workday', external_id: 'R138', url: 'https://example.wd5.myworkdayjobs.com/jobs/job/CT/Producer_R1381',
            place: 'Stamford, CT' },
        { source: 'workday', external_id: 'R139', url: 'https://foo@example.wd5.myworkdayjobs.com/jobs/job/CT/Producer_R139',
            place: 'Stamford, CT' },
        { source: 'workday', external_id: 'R140', url: 'http://example.wd5.myworkdayjobs.com/jobs/job/CT/Producer_R140',
            place: 'Stamford, CT' },
    ];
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
            if (mode === 'labels') {
                const { headline, place, ...fields } = examples[id - 7700];
                Object.assign(result, {
                    title: 'News Producer', company_name: 'Example', country: 'US',
                    location_raw: 'Stamford, CT', ...fields,
                });
            }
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
    for (const width of [320, 1360]) {
        await page.setViewportSize({ width, height: 800 });
        for (let i = 0; i < examples.length; i += 5) {
            const subset = examples.slice(i, i + 5);
            const ids = subset.map((_, delta) => 7700 + i + delta);
            const start = reads.length;
            await load('labels', ids.join(','));
            check(reads.length - start === ids.length * 2 && peak <= 2, 'Extra preview or detail request');
            const rows = await list.evaluateAll(items => items.map(row => ({
                title: row.querySelector('a')?.textContent,
                detail: row.querySelector('p')?.textContent,
                path: row.querySelector('a')?.getAttribute('href'),
            })));
            for (const [index, record] of subset.entries()) {
                const found = rows[index];
                const expected = record.headline || record.title || 'News Producer at Example';
                check(found.title === expected, 'Wrong public title ' + ids[index] + ' ' + found.title);
                check(found.detail === record.place + ' · Outside search results · Check availability',
                    'Missing shared location or employer reference ' + ids[index] + ' ' + found.detail);
                check(found.path === '/?job=' + ids[index], 'Changed public target');
                checks++;
            }
            check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow in shortlist');
        }
    }

    await load('labels', '7709,7710');
    const pair = await list.locator('p').allTextContents();
    check(pair.length === 2 && pair[0].includes(' · R136 · ') && pair[1].includes(' · R137 · '),
        'Same title and office need distinct requisitions');
    await load('labels', '7709,7701');
    check(!(await list.locator('p').first().innerText()).includes('R136'), 'Old list added clutter');
    checks += 2;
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
