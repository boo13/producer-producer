// Check the archive and a new verified import with the same literal quote.
async page => {
    const origin = 'http://localhost:8080';
    const errors = [], assert = (ok, message) => { if (!ok) throw Error(message); };
    page.on('pageerror', error => errors.push(error.message));
    const exact = '$155,943.19 - $233,914.78';
    const rounded = '$155,943 - $233,915';
    const body = 'Produce original documentaries.\n\nSalary:\n\nNew York Pay Range: ' + exact + '\n\nBenefits apply.';
    const example = {
        company_name: 'Films', source: 'workday', city: 'New York', state: 'NY', country: 'US',
        location_raw: 'New York, New York, US', is_remote: false, title: 'Creative Producer',
        filter_status: 'pass', is_active: true, first_seen: new Date().toISOString(),
        salary_min: 155943, salary_max: 233915, salary_raw: rounded, score: 94, description_cleaned: body,
    };
    const samples = [
        {}, { salary_raw: exact, description_cleaned: '' },
        { description_cleaned: body.replace('New York', 'Boston') }, { location_raw: 'Boston, MA, US' },
        { location_raw: 'New York, NY; Los Angeles, CA' }, { is_remote: true }, { source: 'greenhouse' },
        { country: 'CA' }, { salary_min: 155942 }, { salary_max: 233916 },
        { description_cleaned: body.replace('Salary:', 'Prior salary:') },
        { description_cleaned: body + '\nAdditional fee $350.' },
        { description_cleaned: body + '\nCanadian dollars.' },
        { description_cleaned: body.replace('914.78', '914.7') },
        { description_cleaned: body.replace('914.78', '914.45') },
        { description_cleaned: body.replace('914.78', '914.78 per hour') },
        { description_cleaned: body.replace('943.19', '94,3.19') },
        { salary_raw: rounded + ' CAD' }, { salary_raw: rounded + ' per day' },
        { pay_scope: 'New York range' }, { description_cleaned: null },
    ];
    const jobs = samples.map((s,i) => ({
        ...example, id: 601 + i, url: 'https://example.invalid/posting/' + i,
        title: i < 2 ? 'Producer ' + String(i) : 'Creative writer ' + String(i), ...s,
    }));
    await page.addInitScript(() => {
        window.sent = [];
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: data => window.sent.push(data) });
    });
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) return json((url.searchParams.get('filter_status') || 'pass') === 'pass' ? jobs : []);
        if (url.pathname.endsWith('/opportunities/601')) return json(jobs[0]);
        return route.abort();
    });
    const queries = [
        ['over $155,943', true], ['under $233,915', true], ['at least $155,943.19', true],
        ['up to $233,914.78', true], ['over $155,943.19', false], ['under $233,914.78', false],
        ['at least $155,943.20', false], ['up to $233,914.77', false],
    ];
    for (const width of [320, 1360]) {
        await page.setViewportSize({ width, height: 820 });
        const mobile = width < 600;
        const root = mobile ? '#m-feed' : '#company-list';
        const card = n => page.locator(root + ' [data-opportunity-id="' + n + '"]');
        const search = page.locator((mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search');
        await page.goto(origin + '/?locations=extended');
        await card(601).waitFor();
        for (const job of jobs) {
            const value = await card(job.id).locator('.pp-data-sal').innerText();
            assert(job.id <= 602 ? value === exact : !value.includes('.19'), 'Unexpected quote ' + job.id + ' ' + value);
        }
        assert(await card(601).evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Overflow ' + width);
        await card(601).locator('.pp-card-toggle').click();
        await card(601).locator('.pp-job-link').click();
        assert((await page.evaluate(() => window.sent.at(-1).text)).includes(exact), 'Rounded shared text');
        await page.goto(origin + '/?job=601');
        await card(601).locator('.pp-data-sal').waitFor();
        assert(await card(601).locator('.pp-data-sal').innerText() === exact, 'Public link lost cents');
        await page.goto(origin + '/?locations=extended');
        await card(601).waitFor();
        for (const [predicate, ok] of queries) {
            const query = 'producer ' + predicate;
            await search.fill(query);
            await search.press('Enter');
            await page.waitForFunction(q => new URLSearchParams(location.search).get('q') === q, query);
            assert(Boolean(await card(601).count()) === ok && Boolean(await card(602).count()) === ok,
                'Archived and new quotes disagree at ' + query);
        }
    }
    assert(!errors.length, errors.join(' / '));
    return { widths: 2, searches: queries.length * 2, invalid: jobs.length - 2, errors };
}
