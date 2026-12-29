// Run with playwright-cli run-code --filename tests/remote-requests.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    const check = (ok, message) => { if (!ok) throw Error(message); };
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(5900);
    const jobs = [
        ['Producer', 'Make a daily show.', 'New York', 'NY', true, 130000],
        ['Producer', 'Plan breaking coverage.', 'Denver', 'CO', true],
        ['Producer', 'This position is based in New York City. Remote candidates may also be considered.', 'New York', 'NY', false, 150000],
        ['Producer', 'Shoot remote interviews on location.', 'New York', 'NY', false, 145000],
        ['Producer', 'Remote OK with regular travel to LA.', 'Los Angeles', 'CA', true, 125000],
        ['Audio Editor', 'Record remote interviews.', 'Austin', 'TX', true, 95000],
        ['Producer', 'Our visits include remote broadcasts. Remote candidates may also be considered. This is not a remote role.', 'Atlanta', 'GA', false],
    ].map(([title, description, city, state, remote, salary_min], index) => ({
        title, description, city, state, country: 'US', source: 'workday', is_remote: remote,
        id: index + 1, company_name: 'Studio ' + (index + 1), url: 'https://example.invalid/role/' + (index + 1),
        location_raw: city + ', ' + state + (remote ? '; Remote (' + state + ')' : ''),
        first_seen: new Date().toISOString(), score: 90 - index, is_active: true,
        filter_status: state === 'NY' ? 'pass' : 'exception',
        salary_min, salary_max: salary_min && 165000,
    }));
    await page.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.origin === origin) return route.continue();
        if (!u.pathname.endsWith('/opportunities/feed')) return route.abort();
        const scope = u.searchParams.get('filter_status') || 'pass';
        return route.fulfill({ json: jobs.filter(job => job.filter_status === scope) });
    });
    let checks = 0;
    for (const width of [320, 390, 768, 1440]) {
        const mobile = width < 600;
        await page.setViewportSize({ width, height: 830 });
        const feed = page.locator(mobile ? '#m-feed' : '#company-list');
        const input = page.locator((mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search');
        const ids = () => feed.locator('.pp-card-wrap').evaluateAll(cards =>
            cards.map(item => Number(item.dataset.opportunityId)).sort().join());
        const match = async (q, expected) => {
            await input.fill(q);
            await input.press('Enter');
            await page.waitForFunction(value => new URLSearchParams(location.search).get('q') === value, q);
            const actual = await ids();
            check(actual === expected, width + ' ' + q + ' expected ' + expected + ' got ' + actual);
            checks++;
        };
        await page.goto(origin + '/');
        await feed.locator('.pp-card-wrap').first().waitFor();
        await match('producer who can work from home', '1,3');
        await match('remote only producer', '1');
        await match('producer with a remote option', '1,3');
        await match('producer who can film remote interviews', '4');
        await page.goto(origin + '/?locations=extended&q=producer+with+a+remote+option');
        await feed.locator('[data-opportunity-id="5"]').waitFor();
        check(await ids() === '1,2,3,5', 'Wrong extended scope at ' + width);
        const share = page.locator('.pp-search-link:visible');
        await match('can I work from home as a producer', '1,2,3,5');
        await match('remote friendly producer', '1,2,3,5');
        await match('producer roles with remote work', '1,2,3,5');
        await match('producer with remote option in NYC', '1,3');
        await match('remote only producer in New York', '1');
        await match('producer who can work remotely with pay', '1,3,5');
        await match('producer who can work remotely', '1,2,3,5');
        await match('remote jobs only', '1,2,5,6');
        await match('remote producer', '1,2,3,5');
        await match('work from home only producer', '1,2,5');
        await match('remote producer jobs only', '1,2,5');
        await match('producer remote only with pay', '1,5');
        await match('remote-only producer pay listed only', '1,5');
        await match('producer remote only from NYC', '1');
        await match('producer who can work remotely from NYC', '1,3');
        await match('producer in NYC or remote only', '1,2,3,4,5');
        await match('only remote producers in NYC', '1');
        await match('WFH only producer', '1,2,5');
        await match('I need to work remotely as a producer', '1,2,5');
        await match('producer must allow remote work', '1,2,5');
        await match('producer remote only $130k', '1');
        await match('producer who can shoot remote interviews', '4');
        await match('remote interviews', '4,6');
        await match('remote-only producer', '1,2,5');
        const url = new URL(await share.getAttribute('href'));
        check(url.searchParams.get('q') === 'remote-only producer' && url.searchParams.get('locations') === 'extended',
            'Share lost the exact arrangement ' + url.search);
        await page.goto(origin + '/' + url.search);
        await feed.locator('[data-opportunity-id="5"]').waitFor();
        check(await ids() === '1,2,5', 'Shared search lost the requirement');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow');
    }
    check(!errors.length, errors.join('\n'));
    return { checks, errors };
}
