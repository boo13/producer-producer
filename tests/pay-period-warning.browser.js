// playwright-cli run-code --filename tests/pay-period-warning.browser.js
// Only the local static site is allowed to load. No real listings, account, or routes outside the fixture.
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    const check = (ok, message) => { if (!ok) throw Error(message); };
    page.setDefaultTimeout(7500);
    page.on('pageerror', error => errors.push(error.message));
    const conflict = 'Pay period unclear';
    const cases = [
        { salary_raw: '$237,000 – $260,000/hour', pay_scope: conflict },
        { salary_raw: '$40–$60/hour' },
        { salary_min: 120000, salary_max: 140000, salary_raw: '$120,000 - $140,000' },
        {},
        { salary_raw: '$35.50 - $44.80 per hour', pay_scope: 'Varies by location' },
        { salary_raw: '$237,000 - $260,000', pay_scope: conflict },
        { salary_raw: '$750 per day' },
        { salary_raw: '$1,500–$2,000 per week' },
    ].map((fields, i) => ({
        id: i + 1, title: 'News Producer', company_name: 'Studio ' + (i + 1), source: 'workday',
        description: 'Plan the daily bulletin and produce live reports from the studio.',
        city: 'New York', state: 'NY', country: 'US', is_remote: false,
        first_seen: new Date().toISOString(), score: 90 - i, filter_status: 'pass', is_active: true,
        url: 'https://example.invalid/jobs/' + (i + 1), ...fields,
    }));
    let reads = 0;
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = value => route.fulfill({ contentType: 'application/json', body: JSON.stringify(value) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) {
            reads++;
            const status = url.searchParams.get('filter_status') || 'pass';
            return json(status === 'pass' && !url.searchParams.get('window') ? cases : []);
        }
        return route.abort();
    });
    const share = page.locator('.pp-search-link:visible');
    const ids = mobile => page.locator((mobile ? '#m-feed' : '#company-list') + ' .pp-card-wrap').evaluateAll(cards =>
        cards.map(card => Number(card.dataset.opportunityId)).sort((a, b) => a - b).join());
    const paths = [
        ['producer with pay', '1,2,3,5,6,7,8'],
        ['producer hourly pay', '2,5'],
        ['producer salary listed', '3'],
        ['producer daily pay', '7'],
        ['producer weekly pay', '8'],
        ['producer $100k', '3'],
        ['producer $25/hour', '2'],
    ];
    for (const width of [320, 1280]) {
        const mobile = width < 768;
        const board = mobile ? '#m-feed' : '#company-list';
        const input = page.locator((mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search');
        const checkCards = async (expected, reason) => {
            await page.locator(board + ' [data-opportunity-id="' + expected.split(',')[0] + '"]').first().waitFor();
            check(await ids(mobile) === expected, reason + ' / ' + width + ' px — received ' + await ids(mobile));
        };
        await page.setViewportSize({ width, height: 850 });
        await page.goto(origin + '/?locations=extended');
        await checkCards('1,2,3,4,5,6,7,8', 'Initial unfiltered board');
        await share.waitFor();
        const before = reads;
        for (const [query, result] of paths) {
            await input.fill(query);
            await input.press('Enter');
            await page.waitForFunction(q => new URLSearchParams(location.search).get('q') === q, query);
            await checkCards(result, query);
            if (query === 'producer with pay') {
                for (const id of [1, 6]) {
                    const cell = page.locator(board + ' [data-opportunity-id="' + id + '"] .pp-data-sal').first();
                    check(await cell.isVisible() && (await cell.innerText()).includes(conflict), 'Missing period warning');
                }
            }
            check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Unexpected scroll');
        }
        check(reads === before, 'Filtering generated a new feed read');
        await input.fill('producer hourly pay');
        await input.press('Enter');
        await checkCards('2,5', 'Named pay after repeated filtering');
        const shared = new URL(await share.getAttribute('href'), origin);
        check(shared.searchParams.get('q') === 'producer hourly pay', 'Wrong query in shared URL');
        check(!shared.href.includes('237') && !shared.href.includes('unclear'), 'Posting details in shared search');
        await page.setViewportSize({ width: mobile ? 1280 : 320, height: 850 });
        await page.goto(origin + shared.pathname + shared.search);
        await page.locator((mobile ? '#company-list' : '#m-feed') + ' [data-opportunity-id="2"]').first().waitFor();
        check(await ids(!mobile) === '2,5', 'Shared hourly filter included a disputed job');
    }
    check(errors.length === 0, errors.join('\n'));
    return { cases: cases.length, widths: [320, 1280], searchesPerWidth: paths.length, reads };
}
