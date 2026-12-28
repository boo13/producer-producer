// Run with playwright-cli run-code --filename tests/location-search.browser.js
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    const nbc = {
        company_name: 'NBCUniversal', source: 'smartrecruiters', source_company: 'NBCUniversal3',
        url: 'https://jobs.smartrecruiters.com/NBCUniversal3/123-producer',
        description: 'Produce a morning show.\n- Willing and able to work in Los Angeles',
        location_raw: 'Universal City, CALIFORNIA, us',
    };
    const jobs = [
        ['New York', 'NY', { filter_status: 'pass', description: 'Cover protests in Baton Rouge and Los Angeles.' }],
        ['Los Angeles', 'CA'],
        ['Baton Rouge', 'LA', { location_raw: 'LA-Baton Rouge - 10000 Perkins Road, United States of America' }],
        ['Raleigh', 'NC', { location_raw: 'NC-Raleigh - 100 Example Street, United States of America' }],
        ['High Point', 'NC'],
        ['Portland', 'ME'],
        ['Portland', 'OR'],
        ['Universal City', 'CA', nbc],
        ['Universal City', 'CA', { ...nbc, company_name: 'Another employer', url: 'https://example.com/other' }],
        ['Universal City', 'CA', { ...nbc, description: 'Travel to Los Angeles for a conference.' }],
        ['Fort Worth', 'TX'],
        ['New York', 'NY', { filter_status: 'pass', location_raw: 'New York, NY; Fort Worth, TX' }],
    ].map(([city, state, changes], index) => ({
        id: index + 1, city, state, location_raw: city + ', ' + state, country: 'US',
        source: 'workday', company_name: 'Studio ' + (index + 1), title: 'Producer',
        description: 'Produce breaking stories and edit video packages.',
        url: 'https://example.com/jobs/' + (index + 1), first_seen: new Date().toISOString(),
        score: 75, is_active: true, filter_status: 'exception', is_remote: false, ...changes,
    }));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') {
            const scope = url.searchParams.get('filter_status') || 'pass';
            return json(jobs.filter(job => job.filter_status === scope));
        }
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    const queries = [
        ['producer in Baton Rouge, LA', '3'], ['producer in Baton Rouge', '3'],
        ['producer in Louisiana', '3'], ['producer in LA', '2,8'], ['producer in Los Angeles', '2,8'],
        ['producer at NBC in Los Angeles', '8'], ['producer in North Carolina', '4,5'], ['producer in NC', '4,5'],
        ['producer near High Point, NC', '5'], ['producer in Raleigh', '4'], ['producer in Raleigh, VA', ''],
        ['producer in Raleigh, North Carolina', '4'], ['producer in Portland, Oregon', '7'],
        ['producer in Portland, Maine', '6'], ['producer in Raleigh, Virginia', ''],
        ['producer in Portland', '6,7'], ['producer in Portland, OR', '7'], ['producer in Maine', '6'],
        ['producer in Texas', '12,11'], ['producer in Oregon', '7'], ['producer in Chicago', ''],
    ];
    for (const width of [390, 1260]) {
        const mobile = width < 600;
        await page.setViewportSize({ width, height: 830 });
        await page.goto(root + '/');
        const feed = mobile ? '#m-feed' : '#company-list';
        const input = (mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search';
        const cards = page.locator(feed + ' .pp-card-wrap');
        const place = id => page.locator(feed + ' [data-opportunity-id="' + id + '"] .pp-data-loc');
        const ids = () => cards.evaluateAll(items => items.map(el => Number(el.dataset.opportunityId)).join());
        await cards.first().waitFor();
        check(await ids() === '1,12', 'Regional roles leaked into local results');
        await page.fill(input, 'producer in Raleigh');
        await page.press(input, 'Enter');
        await page.click(feed + ' .pp-search-everywhere');
        await place(4).waitFor();
        check(await ids() === '4', 'Search did not widen to the regional role');
        for (const [query, expected] of queries) {
            await page.fill(input, query);
            await page.press(input, 'Enter');
            const actual = await ids();
            check(actual === expected, width + ' ' + query + ' expected ' + expected + ' got ' + actual);
        }
        await page.fill(input, '');
        await page.press(input, 'Enter');
        const choose = async city => {
            if (mobile) await page.click('#show-filters');
            await page.click(mobile ? '#m-filters .city-settings' : '.listings-rail .city-settings');
            await page.fill('#work-city', city);
            await page.click('#city-form [type=submit]');
            if (mobile) await page.click('#m-filter-dialog .settings-done');
        };
        await choose('Raleigh');
        check(await place(4).isHidden() && await place(5).isVisible(), 'City preference hid another office');
        await choose('Portland');
        check(await place(6).isVisible() && await place(7).isVisible(), 'Ambiguous city was hidden');
        await choose('Portland, ME');
        check(await place(6).isHidden() && await place(7).isVisible(), 'A state-qualified preference was ignored');
        await choose('Portland, Oregon');
        check(await place(7).isHidden() && await place(6).isVisible(), 'A full state name was ignored');
        await choose('Los Angeles');
        check(await place(2).isHidden() && await place(3).isVisible(), 'LA preference hid a Louisiana office');
        check(await place(8).textContent() === 'Also Universal City, CA', 'The actual NBC office disappeared');
        check(!new URL(page.url()).searchParams.has('city'), 'Private location was added to the URL');
        await page.evaluate(() => localStorage.removeItem('pp_guest_city'));
    }
    check(!errors.length, errors.join(' / '));
    return { checks: queries.length * 2, errors };
}
