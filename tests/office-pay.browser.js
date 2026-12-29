// Bind both employer ranges to the right office on the card, in a search and in a public copy.
async page => {
    const origin = 'http://localhost:8080', errors = [];
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    page.on('pageerror', error => errors.push(error.message));
    const bands = [
        { city: 'Washington', state: 'DC', salary_min: 80700, salary_max: 108100 },
        { city: 'New York', state: 'NY', salary_min: 84500, salary_max: 113300 },
    ];
    const paired = {
        id: 71, title: 'Multiplatform Producer', company_name: 'Studio', source: 'workday', score: 91,
        city: 'New York', state: 'NY', country: 'US', location_raw: 'Washington, District of Columbia, United States of America; New York, New York, United States of America',
        filter_status: 'pass', is_active: true, is_remote: false, first_seen: new Date().toISOString(),
        salary_min: 84500, salary_max: 113300, salary_raw: '$84,500 - $113,300', pay_scope: 'New York, NY range',
        office_pay: bands, description: 'Produce documentary shorts and report on wildlife.',
        url: 'https://example.invalid/jobs/71',
    };
    const jobs = [paired, ...[
        undefined, bands.slice(1), [bands[0], bands[0]], [bands[0], { ...bands[1], salary_min: 81000 }],
        [{ ...bands[0], city: 'Portland' }, bands[1]], [{ ...bands[0], salary_min: 119000 }, bands[1]],
    ].map((office_pay, i) => ({ ...paired, id: 75 + i, company_name: 'Studio ' + i,
        title: 'Photographer ' + i, office_pay, url: 'https://example.invalid/jobs/' + (75 + i) }))];
    await page.addInitScript(() => {
        window.sent = [];
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: data => window.sent.push(data) });
    });
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json((url.searchParams.get('filter_status') || 'pass') === 'pass' ? jobs : []);
        if (path === '/opportunities/71') return json(paired);
        return route.abort();
    });
    const ny = 'New York, NY $84.5k–$113.3k/yr', dc = 'Washington, DC $80.7k–$108.1k/yr';
    let searches = 0;
    for (const width of [1360, 320]) {
        const mobile = width < 600;
        const root = mobile ? '#m-feed' : '#company-list';
        const input = page.locator((mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search');
        const card = page.locator(root + ' [data-opportunity-id="71"]');
        const details = card.locator('.pp-data-grid');
        await page.setViewportSize({ width, height: 800 });
        await page.goto(origin + '/');
        await page.evaluate(() => localStorage.setItem('pp_guest_city', 'New York, NY'));
        await page.goto(origin + '/?locations=extended');
        await card.waitFor();
        const lines = details.locator('.pp-office-quotes > span');
        check((await lines.allTextContents()).join('|') === ny + '|' + dc, 'Mixed quotes ' + await details.innerText());
        check(await lines.first().locator('.visually-hidden').count() === 1, 'Familiar office repeated');
        check(await details.locator(':scope > .pp-data-loc').count() === 0, 'Offices repeated below quotes');
        check(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Overflow ' + width);
        check(await page.locator(root + ' .pp-office-quotes').count() === 1, 'Used invalid quotes');
        await card.locator('.pp-card-toggle').click();
        await card.locator('.pp-job-link').click();
        const copied = await page.evaluate(() => window.sent.at(-1));
        check([ny, dc].every(s => copied.text.includes(s)) && !/also|preferred/i.test(copied.text), 'Incomplete public pay');
        check((copied.text.match(/New York/g) || []).length === 1, 'Office repeated in text');
        await page.goto(origin + '/?job=71');
        await lines.first().waitFor();
        check(!await lines.locator('.visually-hidden').count(), 'Familiar office disappeared from public details');
        check((await lines.allTextContents()).join('|') === ny + '|' + dc, 'Public ranges changed');
        await page.goto(origin + '/?locations=extended');
        await card.waitFor();
        for (const [query, eligible] of [
            ['producer $82k in NYC', true], ['producer $82k in DC', false],
            ['producer $82k', true], ['producer up to $110k in DC', true],
            ['producer up to $110k in NYC', false], ['producer above $84,500 in NYC', false],
            ['producer $80,700 in Washington DC', true], ['producer $80,701 in DC', false],
            ['producer $40/hr in NYC', false], ['producer $113,300 or less in NYC', true],
        ]) {
            await input.fill(query);
            await input.press('Enter');
            await page.waitForFunction(q => new URLSearchParams(location.search).get('q') === q, query);
            check(Boolean(await card.count()) === eligible, 'Wrong market ' + query + ' at ' + width);
            searches++;
        }
        await page.evaluate(() => localStorage.setItem('pp_guest_city', 'Washington, DC'));
        await page.goto(origin + '/?locations=extended');
        await card.waitFor();
        check((await lines.first().textContent()) === dc && await lines.first().locator('.visually-hidden').count(),
            'Old location preference survived');
        await input.fill('producer $82k');
        await input.press('Enter');
        await page.waitForFunction(() => new URLSearchParams(location.search).get('q') === 'producer $82k');
        check(!await card.count(), 'New York quote leaked into Washington results');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Page overflow');
    }
    check(!errors.length, errors.join(' / '));
    return { widths: 2, searches, invalid: jobs.length - 1, errors };
}
