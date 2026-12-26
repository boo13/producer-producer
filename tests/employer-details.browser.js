// Run with playwright-cli run-code --filename tests/employer-details.browser.js
async page => {
    const root = 'http://localhost:8080/';
    const errors = [];
    const stamp = new Date().toISOString();
    const base = {
        source: 'workday', source_company: 'employer', company_name: 'Studio', title: 'Producer',
        location_raw: 'Charlotte, NC, United States of America', country: 'US', city: 'Charlotte', state: 'NC',
        first_seen: stamp, posted_date: stamp, is_remote: true, is_active: true, score: 65,
        filter_status: 'exception', url: 'https://example.org/careers/producer',
    };
    const long = 'Collaborate with the newsroom and prepare traffic updates for broadcast. '.repeat(7);
    const office = { ...base, city: null, state: 'CA', location_raw: 'Remote - California, United States of America' };
    const jobs = [
        { ...base, id: 1, title: 'Part time traffic producer/anchor', company_name: 'Radio',
            description: long + 'Flexibility to work morning and evening or weekend different hours as the ' +
                'work schedule changes frequently and with short notice Knowledge of recording equipment ' +
                'Writing sample is required Location: Charlotte, NC Position Type: Regular Time Type: Part time ' +
                'Pay Type: Hourly Benefits: Insurance may be available.' },
        { ...office, id: 2, title: 'Senior Editor', salary_min: 105000, salary_max: 200000,
            description: 'Develop and edit features about Hollywood. Salary maximum: $200,000 ' +
                'This position is based in Los Angeles or New York City. ' +
                'Job offers are contingent upon reference checks and proof of vaccination.' },
        { ...office, id: 3, description: long +
                'Our offices are in Los Angeles or New York City. No writing sample is required Location: Remote. ' +
                'Health benefits apply to hourly employees. Pay Type: Salary.' },
        { ...base, id: 4, city: 'New York', state: 'NY', is_remote: false, filter_status: 'pass',
            location_raw: 'New York, NY', salary_raw: '$42.50 per hour',
            description: 'Produce original documentaries. Writing samples are optional.' },
    ];
    const check = (condition, message) => { if (!condition) throw Error(message); };
    page.setDefaultTimeout(6500);
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'localhost') return route.continue();
        let body;
        if (url.pathname.endsWith('/health')) body = { status: 'healthy' };
        else if (url.pathname.endsWith('/stats')) body = {};
        else if (url.pathname.endsWith('/opportunities/feed')) {
            const status = url.searchParams.get('filter_status') || 'pass';
            body = jobs.filter(job => job.filter_status === status);
        } else if (/\/opportunities\/\d+$/.test(url.pathname)) {
            body = jobs.find(job => job.id === Number(url.pathname.split('/').pop()));
        }
        if (!body) return route.abort();
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.addInitScript(() => localStorage.setItem('pp_guest_city', 'New York, NY'));
    const results = [];
    for (const width of [320, 1180]) {
        const mobile = width < 768;
        const feed = mobile ? '#m-feed' : '#company-list';
        const search = page.locator(mobile ? '#mobile-browse .listing-search' : '#desktop-browse .listing-search');
        const card = id => page.locator(feed + ' [data-opportunity-id="' + id + '"]');
        const visible = () => page.locator(feed + ' .pp-card-wrap').evaluateAll(cards =>
            cards.map(c => Number(c.dataset.opportunityId)).sort().join(','));
        await page.setViewportSize({ width, height: 844 });
        await page.goto(root + '?locations=extended');
        await page.waitForFunction(s => document.querySelectorAll(s + ' .pp-card-wrap').length === 4, feed);
        check(await card(1).locator('.pp-data-sal').innerText() === 'Hourly · Rate not listed', 'Missing hourly basis');
        check(await card(4).locator('.pp-data-sal').textContent() === '$42.50 per hour', 'Known rate changed');
        check(await card(2).locator('.pp-data-loc').innerText() === 'Los Angeles · Remote (CA)', 'Familiar office or regional tag');
        check(await card(2).locator('.pp-card-toggle').getAttribute('aria-description') ===
            'Los Angeles · New York, NY · Remote (CA)', 'Missing accessible offices');
        check(!await card(4).locator('.pp-data-loc').count(), 'Familiar office still visible');
        check(!await card(3).locator('.pp-apply-tip').count(), 'Optional application material');
        check(!await card(3).locator('.pp-data-sal:visible').count(), 'Benefits mistaken for an hourly role');
        await card(1).locator('.pp-card-toggle').click();
        check((await card(1).locator('.pp-apply-tip').innerText()).includes('Writing sample required.'), 'Sample lost');
        check((await card(1).locator('.pp-work').innerText()).includes('short notice'), 'Shift warning lost');
        await card(1).locator('.pp-card-toggle').click();
        await card(2).locator('.pp-card-toggle').click();
        const detail = await card(2).locator('.pp-card-body').innerText();
        check(detail.includes('Hollywood') && !detail.includes('vaccination'), 'Employer terms obscured duties');
        await card(2).locator('.pp-card-toggle').click();
        for (const [query, ids] of [
            ['hourly', '1,4'], ['weekend hourly', '1'], ['evening producer', '1'],
            ['New York editor', '2'], ['Los Angeles', '2'], ['New York', '2,4'], ['remote', '1,2,3'],
        ]) {
            await search.fill(query);
            await page.waitForFunction(([selector, text]) => new URL(location.href).searchParams.get('q') === text &&
                document.querySelectorAll(selector + ' .pp-card-wrap').length > 0, [feed, query]);
            check(await visible() === ids, query + ' for ' + width + ' returned ' + await visible());
        }
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow');
        await page.goto(root + '?job=2');
        await card(2).locator('.pp-data-loc').waitFor();
        check((await card(2).locator('.pp-data-loc').innerText()).includes('New York, NY'), 'Shared place is incomplete');
        results.push(width);
    }
    check(!errors.length, errors.join(', '));
    return { results, errors };
}
