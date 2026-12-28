// Match stated attendance, preserving the distinction between a minimum and a fixed week.
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const check = (ok, label) => { if (!ok) throw Error(label); };
    page.setDefaultTimeout(6000);
    const fixed = 'This role follows a hybrid work schedule, with four days per week in the office.';
    const minimum = 'Hybrid: This position currently has a hybrid schedule, which requires contributing from the office a minimum of four days per week.';
    const jobs = [
        { description: fixed, salary_min: 110000, salary_max: 130000 },
        { description: minimum, salary_min: 125000 },
        { description: 'This is an on-site position in New York City, five days per week.' },
        { description: 'This role will require three days per week of attendance in our New York office.' },
        { description: 'The employee will be required to be in the office at least three days a week.' },
        { description: 'On-site attendance is required a minimum of 2 days per week.' },
        { description: 'This is an in-office position and includes regular attendance in the office four days each week.',
            title: 'Editor', salary_min: 120000 },
        { description: minimum + '\nApplicants must be willing to work in Stamford, CT a minimum of 4 days/week, with potential for 5-days/week in Stamford.',
            salary_raw: '$400–$500 per day', city: 'Stamford', state: 'CT', location_raw: 'Stamford, CT' },
        { description: 'You must work in the office two days a week.', salary_min: 90000 },
        { description: 'This is a hybrid position with flexible work arrangements.' },
        { description: 'The position may require more than four days per week in the office.' },
        { description: 'Hybrid 3x a week- (New York, NY) In-office Expectations: This position is hybrid in-office, with the ability to work remotely for up to 2 days per week.' },
        { description: 'If you are within commuting distance of our San Francisco office, there is an in-office expectation of at least three days a week.' },
        { description: 'This role is based in New York and requires in-office presence Tuesday through Thursday, with additional in-person expectations for productions.' },
        { description: 'The employee will be required to be in the office at the Washington, D.C. location at least 2-3 days a week.' },
        { description: 'Employees collaborate in office 3 times per week.' },
        { description: 'The office is open five days per week.' },
        { description: 'The team broadcasts four days per week from our office.' },
        { description: 'The team works remotely four days a week, coming into the office on Fridays.' },
        { description: 'This role requires three days a week in the office with potential for a fourth.' },
        { description: 'On-site interviews run three days per week.' },
        { description: 'This is a hybrid role with the option of working from home two days a week and working in the office on the other days.' },
        { description: 'An in-office position typically requiring four days per week.' },
        { description: 'The position requires three days a week in the office for the first month.' },
        { description: 'You can work remotely one day per week.', is_remote: true },
    ].map((job, i) => ({
        title: 'Producer', company_name: 'Studio', city: 'New York', state: 'NY', country: 'US', location_raw: 'New York, NY',
        is_remote: false, id: i + 1, first_seen: new Date().toISOString(), score: 70, is_active: true,
        filter_status: 'pass', source: 'greenhouse', url: 'https://example.invalid/jobs/' + (i + 1), ...job,
    }));
    let reads = 0;
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) {
            reads++;
            return json(url.searchParams.has('filter_status') ? [] : jobs);
        }
        return route.abort();
    });
    const cases = [
        ['4 days in office', '1,7'], ['four office days/week', '1,7'], ['in-office four days a week', '1,7'],
        ['4 days/week in the office', '1,7'], ['4 days / week in office', '1,7'], ['exactly four days on-site', '1,7'], ['5 days onsite', '3'],
        ['two days in the office', '9'], ['3 days at the office', '4'], ['one office day', ''],
        ['4+ days in office', '1,2,3,7,8'], ['at least four office days', '1,2,3,7,8'],
        ['at least three days in office', '1,2,3,4,5,7,8'], ['minimum of two days onsite', '1,2,3,4,5,6,7,8,9'],
        ['up to 4 days in office', '1,4,7,9'], ['no more than three office days', '4,9'],
        ['in the office at most 2 days each week', '9'], ['producer with 4 office days', '1'],
        ['New York producer 4 days in the office', '1'], ['producer $100k 4 days in office', '1'],
        ['producer at least 4 days in office $120k', '2'], ['producer $400 a day at least 4 office days', '8'],
        ['Stamford producer at least 4 office days', '8'], ['hybrid producer 4 office days', '1'],
        ['remote producer 4 days in office', ''], ['2-3 days in office', ''], ['2 – 3 days in office', ''], ['not four office days', ''],
        ['4 days in office or 3 days in office', ''], ['no more than 4+ days in office', ''],
    ];
    const cards = mobile => page.locator((mobile ? '#m-feed' : '#company-list') + ' .pp-card-wrap');
    const ids = mobile => cards(mobile).evaluateAll(items => items.map(el => Number(el.dataset.opportunityId)).sort((a, b) => a - b).join());
    const share = page.locator('.pp-search-link:visible');
    let checks = 0;
    for (const width of [320, 1440]) {
        const mobile = width < 768;
        const input = page.locator((mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search');
        await page.setViewportSize({ width, height: 844 });
        await page.goto(root + '/?locations=extended');
        await cards(mobile).first().waitFor();
        await share.waitFor();
        const before = reads;
        for (const [query, expected] of cases) {
            await input.fill(query);
            await input.press('Enter');
            await page.waitForFunction(q => new URLSearchParams(location.search).get('q') === q, query);
            const actual = await ids(mobile);
            check(actual === expected, width + ' ' + query + ' got ' + actual);
            check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow on ' + query);
            const pay = page.locator('.pp-pay-filter:visible');
            if (query.includes('$')) {
                const label = query.includes('$400') ? 'From $400/day' : query.includes('$100k') ? 'From $100k/yr' : 'From $120k/yr';
                check(await pay.count() === 1 && await pay.innerText() === label, 'Missing pay label for ' + query);
            } else check(await pay.count() === 0, 'A day count became a pay filter on ' + query);
            if (query === 'one office day') {
                check((await page.locator(mobile ? '#m-feed' : '#company-list').innerText()).includes('stated office schedule'),
                    'Missing schedule explanation');
            }
            checks++;
        }
        const query = 'producer $400 a day at least 4 office days';
        await input.fill(query);
        await input.press('Enter');
        await page.waitForFunction(q => new URLSearchParams(location.search).get('q') === q, query);
        const url = new URL(await share.getAttribute('href'));
        check(url.searchParams.get('q') === query && url.searchParams.get('locations') === 'extended', 'Missing office constraint');
        check(reads === before, 'An office search fetched more jobs');
        await page.setViewportSize({ width: mobile ? 1440 : 320, height: 844 });
        await page.goto(url.href);
        await cards(!mobile).first().waitFor();
        check(await ids(!mobile) === '8', 'Shared results differ');
        check(await page.locator('.pp-pay-filter:visible').innerText() === 'From $400/day', 'Missing shared pay label');
        check((await cards(!mobile).first().innerText()).includes('Possibly 5'), 'Lost the optional fifth day');
        checks++;
    }
    check(!errors.length, errors.join(' / '));
    return { checks, shares: 2, errors };
}
