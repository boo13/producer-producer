// A direct page can be older than the search window. Never suppress an
// employer application solely because the job left the public search.
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    const check = (ok, reason) => { if (!ok) throw Error(reason); };
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    const base = {
        title: 'Freelance Feature Producer - NBC Sports', company_name: 'NBCUniversal',
        source: 'smartrecruiters', source_company: 'NBCUniversal3', city: 'Stamford', state: 'CT',
        location_raw: 'Stamford, CT', is_active: true, filter_status: 'pass', salary_raw: '$400 - $500 per day',
        posted_date: '2026-12-07T15:57:46.557000Z', first_seen: '2026-12-08T00:14:22.701738Z',
        employer_verified_at: null, source_updated_at: null, score: 78,
        url: 'https://jobs.smartrecruiters.com/NBCUniversal3/744000165789789-freelance-feature-producer-nbc-sports?oga=true',
    };
    const now = '2026-12-29T00:14:22.702Z';
    const cases = [
        ['2026-12-29T00:14:22.701Z', {}, false], [now, {}, true],
        [now, { in_current_feed: true }, false], [now, { in_current_feed: false, first_seen: now }, true],
        [now, { employer_verified_at: '2026-12-27T00:14:22.702Z' }, false],
        [now, { employer_verified_at: '2026-12-27T00:14:22.701Z' }, true],
        [now, { employer_verified_at: '2026-12-30T00:14:22.702Z' }, true],
        [now, { source: 'greenhouse', source_updated_at: '2026-12-26T09:00:00Z' }, false],
        [now, { source: 'workday', source_updated_at: '2026-12-26T09:00:00Z' }, true],
        [now, { source: 'greenhouse', source_updated_at: base.posted_date }, true],
        [now, { source: 'greenhouse', source_updated_at: '2026-12-30T00:00:00Z' }, true],
        [now, { first_seen: null }, false], [now, { first_seen: 'invalid' }, false],
        [now, { source: 'greenhouse', posted_date: null, first_seen: '2026-12-03T13:01:49.421981Z',
            title: 'Video Journalist, Shows', company_name: 'The New York Times',
            url: 'https://job-boards.greenhouse.io/thenewyorktimes/jobs/4759802005' }, true],
        ['2026-12-28T23:59:59.999Z', { source: 'workday', first_seen: '2026-06-24T11:55:34.302890Z',
            posted_date: '2026-08-31T00:00:00Z', employer_verified_at: '2026-12-27T17:17:35.552135Z' }, false],
        ['2026-12-29T00:00:00.001Z', { source: 'workday', first_seen: '2026-06-24T11:55:34.302890Z',
            posted_date: '2026-08-31T00:00:00Z', employer_verified_at: '2026-12-27T17:17:35.552135Z' }, true],
    ];
    await page.addInitScript(() => {
        const instant = new URLSearchParams(location.search).get('instant');
        if (instant) Date.now = () => Date.parse(instant);
    });
    let reads = 0;
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        const id = Number(url.pathname.match(/\/opportunities\/(\d+)$/)?.[1]);
        if (id > 0 && id <= cases.length) {
            reads++;
            return json({ id, ...base, ...cases[id - 1][1] });
        }
        return route.abort();
    });
    for (const width of [320, 1440]) {
        const mobile = width < 768;
        const feed = mobile ? '#m-feed' : '#company-list';
        await page.setViewportSize({ width, height: 844 });
        for (let i = 0; i < cases.length; i++) {
            const [instant, values, outside] = cases[i];
            const id = i + 1;
            const prior = reads;
            await page.goto(root + '/?job=' + id + '&instant=' + encodeURIComponent(instant));
            const card = page.locator(feed + ' [data-opportunity-id="' + id + '"]');
            await card.waitFor();
            check(await card.getByText(/Outside the current feed/).count() === Number(outside),
                'Incorrect availability for ' + width + ' ' + id);
            check(await card.locator('.pp-job-link').count() === Number(!outside), 'Wrong preview status ' + id);
            check(await card.locator('.pp-action-link').getAttribute('href') === (values.url || base.url),
                'Lost the employer link ' + id);
            check(reads === prior + 1, 'Extra direct requests for ' + id);
            if (mobile && outside && [2, 14].includes(id)) {
                await card.locator('.pp-read-btn').click();
                check((await page.locator('.m-overlay-body').innerText()).includes('Outside the current feed'), 'Missing mobile detail');
                await page.locator('.m-overlay-back').click();
            }
        }
    }
    check(!errors.length, errors.join(' / '));
    return { checks: cases.length * 2, reads, errors };
}
