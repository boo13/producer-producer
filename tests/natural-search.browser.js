// Run with playwright-cli run-code --filename tests/natural-search.browser.js
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    const check = (ok, message) => { if (!ok) throw Error(message); };
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    const jobs = [
        ['Producer', 'Book guests and produce interviews.', 'New York', 'NY'],
        ['Podcast Producer', 'Book talent for a daily podcast.', 'New York', 'NY'],
        ['Audio Editor', 'Edit podcast episodes.', 'New York', 'NY'],
        ['Producer', 'Work with a producer who books guests.', 'New York', 'NY'],
        ['Producer', 'Produce weekly films.', 'New York', 'NY', true],
        ['Producer', 'Book guests and produce stories.', 'Charlotte', 'NC'],
        ['Producer', 'Produce daily news.', 'Portland', 'ME'],
        ['Producer', 'Produce daily news.', 'Portland', 'OR'],
        ['Producer', 'Produce a weekly show.', 'Los Angeles', 'CA'],
        ['Producer', 'Book guests and produce stories.', 'Atlanta', 'GA', true],
        ['Audio Editor', 'Edit a daily podcast and record remote interviews.', 'Austin', 'TX', true],
        ['Producer', 'Shoot remote interviews on location.', 'New York', 'NY'],
    ].map(([title, description, city, state, remote], index) => ({
        title, description, city, state, country: 'US', source: 'workday', is_remote: Boolean(remote),
        id: index + 1, company_name: 'Studio ' + (index + 1), url: 'https://example.invalid/job/' + (index + 1),
        location_raw: city + ', ' + state + (remote ? '; Remote (' + state + ')' : ''),
        first_seen: new Date().toISOString(), score: 90 - index, is_active: true,
        filter_status: state === 'NY' ? 'pass' : 'exception',
        salary_min: [1, 6, 10].includes(index + 1) ? 130000 : 110000, salary_max: 150000,
    }));
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        if (!url.pathname.endsWith('/opportunities/feed')) return route.abort();
        const scope = url.searchParams.get('filter_status') || 'pass';
        return route.fulfill({ json: jobs.filter(job => job.filter_status === scope) });
    });
    let checks = 0;
    for (const width of [320, 390, 768, 1440]) {
        const mobile = width < 600;
        await page.setViewportSize({ width, height: 840 });
        await page.goto(root + '/');
        const feed = mobile ? '#m-feed' : '#company-list';
        const input = page.locator((mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search');
        const cards = page.locator(feed + ' .pp-card-wrap');
        const ids = () => cards.evaluateAll(items => items.map(node => Number(node.dataset.opportunityId)).sort((a, b) => a - b).join());
        const expect = async (expected, q) => {
            const actual = await ids();
            check(actual === expected, width + ' ' + q + ' expected ' + expected + ' got ' + actual);
            checks++;
        };
        const search = async (q, expected) => {
            await input.fill(q);
            await input.press('Enter');
            await page.waitForFunction(query => new URLSearchParams(location.search).get('q') === query, q);
            await expect(expected, q);
        };
        await cards.first().waitFor();
        await search('I’m a producer who books talent', '2');
        await search('I want to work on podcasts', '2,3');
        await search('I want to produce podcasts', '2');
        await search('I want to work on podcasts remotely', '');
        await search('remote producer in NYC', '5');
        await search('producer in NYC and remote', '5');
        await search('producer who shoots remote interviews', '12');
        const query = 'I’m looking for a producer job in NYC or remote';
        await search(query, '1,2,4,5,12');
        const extra = page.locator('.pp-search-everywhere:visible');
        check(await extra.innerText() === 'Add remote jobs', 'Wrong expansion action');
        await extra.click();
        await page.waitForFunction(() => new URLSearchParams(location.search).get('locations') === 'extended');
        await cards.filter({ hasText: 'Studio 10' }).waitFor();
        await expect('1,2,4,5,10,12', 'Remote and New York');
        const link = new URL(page.url());
        check(link.searchParams.get('q') === query, 'Lost the original phrase');
        await page.goto(link.href);
        await cards.filter({ hasText: 'Studio 10' }).waitFor();
        await expect('1,2,4,5,10,12', 'Reload');
        await search('producer in Charlotte or remote', '5,6,10');
        await search('remote or Charlotte producer', '5,6,10');
        await search('remote or Charlotte NC producer', '5,6,10');
        await search('producer in Charlotte NC or remote $120k', '6,10');
        await search('producer in Portland, Oregon or remote', '5,8,10');
        await search('producer in Portland, Maine or remote', '5,7,10');
        await search('remote or LA producer', '5,9,10');
        await search('producer in New York City or remote $120k', '1,10');
        await search('remote producer in NYC', '5');
        await search('I want to work on podcasts remotely', '11');
        await search('I want to produce podcasts remotely', '');
        await search('remote interviews', '11,12');
        await search('producer who can film remote interviews', '12');
        await search('editor who shoots remote interviews', '');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow');
    }
    check(!errors.length, errors.join('\n'));
    return { checks, errors };
}
