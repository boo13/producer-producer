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
        ['Washington', 'DC', { location_raw: 'Washington, District of Columbia, United States of America; Burbank, California, United States of America' }],
        ['New York', 'NY', { location_raw: 'Arlington, VA; New York, NY; Sacramento, CA' }],
        ['Burbank', 'CA', { description: 'Produce a show about Arlington and Sacramento.' }],
        ['Springfield', 'IL'],
        ['Boston', 'MA', { location_raw: 'Boston, MA; Springfield, Massachusetts' }],
        ['Stamford', 'NY'],
        ['Stamford', 'CT'],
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
        ['producer in Burbank', '13,15'], ['producer in Burbank, CA', '13,15'],
        ['producer in Burbank, California', '13,15'], ['producer in Burbank, DC', ''],
        ['producer in Arlington', '14'], ['producer in Arlington, VA', '14'], ['producer in Arlington, NY', ''],
        ['producer in Arlington, California', ''], ['producer in Sacramento', '14'],
        ['producer in Sacramento, CA', '14'], ['producer in Sacramento, Virginia', ''],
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
        await choose('Springfield');
        check(await place(16).isVisible() && (await place(17).innerText()).includes('Springfield'),
            'An alternate office in a different state was overlooked');
        await choose('Springfield, IL');
        check(await place(16).isHidden() && (await place(17).innerText()).includes('Springfield'),
            'The exact office hid another state');
        await choose('Stamford');
        check(await place(18).isVisible() && await place(19).isVisible(), 'Alias guessed a state');
        await choose('Stamford, Connecticut');
        check(await place(18).isVisible() && await place(19).isHidden(), 'Explicit state confused two offices');
        await choose('Los Angeles');
        check(await place(2).isHidden() && await place(3).isVisible(), 'LA preference hid a Louisiana office');
        check(await place(8).textContent() === 'Also Universal City, CA', 'The actual NBC office disappeared');
        check(!new URL(page.url()).searchParams.has('city'), 'Private location was added to the URL');
        check(!new URL(page.url()).searchParams.has('q'), 'Saving a city started a public search');
        await page.goto(root + '/?category=producer');
        await cards.first().waitFor();
        const openCity = async () => {
            if (mobile) await page.click('#show-filters');
            await page.click(mobile ? '#m-filters .city-settings' : '.listings-rail .city-settings');
        };
        await openCity();
        const find = page.locator('#city-search');
        check(await find.isVisible() && await page.inputValue('#work-city') === 'Los Angeles', 'Missing city shortcut');
        check(!new URL(page.url()).searchParams.has('q'), 'Opening settings shared a city');
        await page.fill('#work-city', '');
        check(await find.isHidden(), 'Empty city could be searched');
        await page.fill('#work-city', 'Burbank, CA');
        await find.click();
        await place(13).waitFor();
        const search = new URL(page.url()).searchParams;
        check(search.get('q') === 'Burbank, CA' && search.get('category') === 'producer' &&
            search.get('locations') === 'extended' && !search.has('city'), 'Wrong city search');
        check(await ids() === '13,15' && await page.inputValue(input) === 'Burbank, CA', 'Missing alternate office');
        check(await page.evaluate(() => localStorage.getItem('pp_guest_city')) === 'Los Angeles', 'Search changed a preference');
        check(await page.evaluate(() => document.activeElement.matches('.listing-search') && !document.querySelector('dialog[open]')),
            'City shortcut left a dialog open or lost focus');
        await openCity();
        check(await find.isHidden(), 'Shortcut would replace an existing query');
        await page.click('#city-dialog .settings-close');
        if (mobile) await page.click('#m-filter-dialog .settings-done');
        await page.evaluate(() => localStorage.removeItem('pp_guest_city'));
    }
    check(!errors.length, errors.join(' / '));
    return { checks: queries.length * 2, errors };
}
