// Run with playwright-cli run-code --filename tests/posted-pay-filter.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    const check = (ok, reason) => { if (!ok) throw Error(reason); };
    page.setDefaultTimeout(5500);
    page.on('pageerror', error => errors.push(error.message));
    const jobs = [
        { salary_min: 120000, salary_max: 150000 },
        { salary_raw: '$80 per hour' },
        { salary_raw: '$650 to $750 per day' },
        { salary_raw: 'Competitive salary' },
        { title: 'Video Editor', salary_raw: '$60 - $90 USD' },
        { title: 'Reporter', salary_raw: 'To be provided by Human Resources' },
        { salary_min: 130000, salary_max: 170000, city: 'Los Angeles', state: 'CA', filter_status: 'exception' },
        { salary_raw: '$300 - $400 per day', first_seen: new Date(Date.now() - 40 * 86400000).toISOString() },
        { salary_raw: '$77 - $15 per hour' },
    ].map((fields, i) => ({
        id: i + 1, title: 'Producer', company_name: 'Studio ' + (i + 1), source: 'workday',
        description: 'Produce stories for a weekly news program.', city: 'New York', state: 'NY', country: 'US',
        first_seen: new Date().toISOString(), score: 96 - i, filter_status: 'pass', is_active: true,
        url: 'https://example.invalid/jobs/' + (i + 1), ...fields,
    }));
    await page.addInitScript(() => {
        window.shares = [];
        Object.defineProperty(navigator, 'share', { value: async value => window.shares.push(value) });
        Object.defineProperty(navigator, 'canShare', { value: () => true });
    });
    let reads = 0;
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') {
            reads++;
            const older = url.searchParams.get('window') === 'older';
            const mode = url.searchParams.get('filter_status') || 'pass';
            return json(jobs.filter(job => older ? job.id === 8 : job.filter_status === mode && job.id !== 8));
        }
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    const toggle = page.locator('.rail-options .listing-pay');
    const pill = page.locator('.m-filter-views .listing-pay');
    const share = page.locator('.pp-search-link:visible');
    const controls = page.locator('#show-filters');
    const ids = mobile => page.locator((mobile ? '#m-feed' : '#company-list') + ' .pp-card-wrap').evaluateAll(cards =>
        cards.map(card => Number(card.dataset.opportunityId)).sort((a, b) => a - b).join());
    const param = key => new URL(page.url()).searchParams.get(key);
    const visit = async (url, width, firstId) => {
        await page.setViewportSize({ width, height: width < 768 ? 625 : 840 });
        await page.goto(url);
        await page.locator((width < 768 ? '#m-feed' : '#company-list') + ' [data-opportunity-id="' + firstId + '"]').waitFor();
    };
    const find = async q => {
        const input = page.locator('.listing-search:visible');
        await input.fill(q);
        await input.press('Enter');
        await page.waitForFunction(query => (new URLSearchParams(location.search).get('q') || '') === query, q);
    };
    await visit(origin + '/', 1440, 6);
    check(await toggle.isHidden() && !await share.count(), 'Extra controls on first visit');
    await page.click('.rail-options summary');
    check(await toggle.getAttribute('aria-pressed') === 'false', 'Filter enabled without a request');
    const initial = reads;
    await toggle.press('Space');
    check(await ids(false) === '1,2,3,5', 'Missing rate, or kept misleading compensation');
    check(param('pay') === 'listed' && !param('q') && await toggle.getAttribute('aria-pressed') === 'true',
        'Pay filter changed query or lost pressed state');
    check(new URL(await share.getAttribute('href')).search === '?pay=listed', 'Pay filter missing from local link');
    await find('producer $120k');
    check(await ids(false) === '1' && await page.locator('.pp-pay-filter:visible').innerText() === 'From $120k/yr',
        'Explicit annual threshold no longer applies');
    await toggle.click();
    check(await ids(false) === '1' && !param('pay') && param('q') === 'producer $120k', 'Toggling overwrote typed criteria');
    check(reads === initial, 'Local filter fetched jobs');
    await visit(origin + '/?locations=extended&category=producer&older=1&sort=pay&min_score=70', 1440, 8);
    await share.waitFor();
    const before = reads;
    if (!await toggle.isVisible()) await page.click('.rail-options summary');
    await toggle.click();
    check(await ids(false) === '1,2,3,7,8', 'Missed a matching post in another feed window or relaxed the category');
    await share.click();
    const sent = await page.evaluate(() => window.shares.at(-1));
    const params = new URL(sent.url).searchParams;
    check(sent.text.includes('Pay listed') && params.get('min_score') === '70' && params.get('older') === '1' &&
        params.get('category') === 'producer' && params.get('sort') === 'pay' && params.get('pay') === 'listed' &&
        params.get('locations') === 'extended', 'Incomplete shared criteria');
    check(before === reads, 'Extra requests for broader results');
    await visit(sent.url, 320, 8);
    await share.waitFor();
    check(await ids(true) === '1,2,3,7,8', 'Shared search changed between screens');
    check(await controls.textContent() === 'Filters · 6', 'Mobile count omitted a filter');
    await controls.click();
    check(await pill.getAttribute('aria-pressed') === 'true' && await pill.isVisible(), 'No mobile pressed state');
    check(await page.evaluate(() => document.querySelector('#m-filter-dialog').scrollWidth <=
        document.querySelector('#m-filter-dialog').clientWidth && document.documentElement.scrollWidth <= innerWidth),
        'Filter dialog overflows phone');
    await page.click('#m-filter-dialog .settings-done');
    const mobileReads = reads;
    await page.getByRole('button', { name: 'Remove filter: Pay listed' }).click();
    check(!param('pay') && param('category') === 'producer' && param('older') === '1' && param('locations') === 'extended' &&
        await ids(true) === '1,2,3,4,7,8,9', 'Removing pay lost other filters');
    await controls.click();
    await pill.click();
    await page.click('#m-filter-dialog .settings-done');
    check(await ids(true) === '1,2,3,7,8' && reads === mobileReads, 'Mobile filter lost a job or fetched more jobs');
    await find('reporter');
    check(!await ids(true) && !await share.count(), 'A reporter without a listed amount got through');
    await page.getByRole('button', { name: 'Remove filter: Pay listed' }).click();
    check(await ids(true) === '' && param('q') === 'reporter', 'Clearing only pay also cleared role or search');
    await controls.click();
    await page.click('#m-filter-dialog .listing-reset');
    await page.click('#m-filter-dialog .settings-done');
    check(!param('pay') && !param('q') && !param('category') && await controls.textContent() === 'Filters',
        'Reset failed to remove mobile criteria');
    await page.setViewportSize({ width: 390, height: 785 });
    await page.goto(origin + '/?locations=extended&pay=listed&q=reporter');
    await page.locator('#m-feed .pp-search-without-pay').waitFor();
    check(await page.locator('#m-feed .pp-search-without-pay').innerText() === 'Show 1 job without listed pay',
        'No precise recovery when only the pay filter excludes results');
    const recovery = reads;
    await page.click('#m-feed .pp-search-without-pay');
    check(await ids(true) === '6' && reads === recovery && param('locations') === 'extended' &&
        !param('pay') && param('q') === 'reporter', 'Removing one filter changed other criteria');
    await visit(origin + '/?pay=listed&q=producer+with+pay', 390, 1);
    await share.waitFor();
    check(!(await page.locator('.pp-active-filter:visible').count()) &&
        await page.locator('.pp-pay-filter:visible').innerText() === 'Pay listed', 'Repeated a typed pay request in the feed');
    await visit(origin + '/?pay=listed', 390, 1);
    await share.waitFor();
    await page.click('#m-status-tabs [data-status="saved"]');
    await controls.click();
    check(await pill.isDisabled(), 'Pay filter should only apply to public feed');
    await page.click('#m-filter-dialog .settings-done');
    await page.click('#m-status-tabs [data-status="all"]');
    check(await ids(true) === '1,2,3,5' && param('pay') === 'listed', 'Filter lost on returning to the board');
    await visit(origin + '/?pay=listed&job=4', 1440, 4);
    check(!param('pay') && !await share.count() && await ids(false) === '4', 'Shared job inherited a board pay requirement');
    await visit(origin + '/?pay=anything', 1440, 6);
    check(!param('pay') && await ids(false) === '1,2,3,4,5,6,9', 'Unknown filter restricted listings');
    check(!errors.length, errors.join('\n'));
    return 'Pay filter, shared amounts, disclosure, mobile criteria and direct links passed.';
}
