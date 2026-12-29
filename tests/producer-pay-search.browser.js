// Verify pay bounds against public results, then open the shared query on another screen.
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const check = (ok, reason) => { if (!ok) throw Error(reason); };
    const roles = [
        { salary_min: 120000, salary_max: 135000, salary_raw: '$120,000 - $135,000' },
        { salary_min: 85000, salary_max: 145000, salary_raw: '$85,000 - $145,000' },
        { salary_min: 125000, salary_max: 160000, city: 'Burbank', state: 'CA' },
        { salary_min: 150000, salary_max: 180000, pay_scope: 'Varies by location' },
        { salary_min: 130000, salary_max: 155000, description: 'The hiring range for this position in Anaheim, CA is $130,000 - $155,000 per year.' },
        { salary_min: 130000, salary_max: 160000, salary_raw: 'CAD $130,000 - $160,000' },
        { salary_max: 140000 },
        { salary_raw: '$22 to $88 per hour', salary_min: 120000, salary_max: 180000 },
        { salary_raw: '$40.00 to $60.00 per hour' },
        { salary_raw: '$400 - $500 per day' },
        { salary_raw: '$105 - $105 USD' },
        { salary_min: 124980, salary_max: 145000, salary_raw: '$124,979.94 - $145,000 USD' },
        { salary_min: 125000, salary_max: 145000, title: 'Video Editor', is_remote: true },
        { salary_raw: '$53 - $63 USD per hour' },
        { salary_raw: '$1,000 - $1,200 per day' },
        { salary_min: 160000, salary_max: 120000 },
        { description: 'The show has a weekly audience of 100k subscribers.' },
    ].map((fields, i) => ({
        id: i + 1, title: 'Producer', company_name: 'Studio ' + (i + 1), source: 'workday',
        description: 'Produce stories for a weekly news program.', city: 'New York', state: 'NY', country: 'US',
        first_seen: new Date().toISOString(), score: 96 - i, filter_status: 'pass', is_active: true,
        url: 'https://example.invalid/jobs/' + (i + 1), ...fields,
    }));
    const examples = [
        { salary_raw: 'To be provided by Human Resources' },
        { salary_raw: '$16.50+ per hour' },
        { salary_raw: '$55 - $65 USD' },
        { description: 'Pay Type: Hourly' },
        { salary_min: 110000, salary_max: 130000, pay_scope: 'Varies by location' },
        { salary_min: 105000, salary_max: 120000, salary_raw: '$20–$25 per hour' },
        { salary_raw: '$0 - $0 per day' },
        { salary_raw: '$4,000 per week or $1,000 per day' },
        { salary_raw: '$125,000 - $100,000' },
        { salary_raw: '$80 – $90 USD', description: 'The hourly range listed below covers these markets.' },
        { salary_raw: '$800 per day' },
        { salary_raw: '$1,250–$1,500 per week' },
        { salary_raw: '$105,000 yearly' },
        { salary_raw: '$80,000 - $120,000', salary_min: 80000, salary_max: 100000 },
        { salary_raw: 'A $7,000 signing bonus and quarterly equity' },
        { salary_max: 135000 },
        { salary_raw: '$1,0,0 per hour' },
        { salary_raw: '$80,000.55 - $90,000.75', salary_min: 80001, salary_max: 90001 },
        { description: 'Benefits include health insurance. BASE PAY RANGE: To be provided by Human Resources.' },
        { description: 'Pay range: To be provided by HR for contractors only.' },
        { description: 'Salary range: Not to be provided by HR.' },
        { description: 'Salary range: To be provided by HR. Pay range: $45,000 to $70,000.' },
        { description: 'Compensation range: To be provided by HR.', salary_raw: '$25 per hour' },
        { description: 'Salary range: To be provided by HR. Pay Type: Hourly' },
    ].map((fields, i) => ({ ...roles[16], id: 101 + i, company_name: 'Local News ' + (i + 1),
        url: 'https://example.invalid/news/' + (i + 1), ...fields }));
    const cases = [
        // Disclosures keep scoped amounts and unknown periods visible. A
        // numeric threshold still needs comparable, applicable bounds.
        ['producer with pay', '1,2,3,4,5,6,7,8,9,10,11,12,14,15', 'Pay listed'],
        ['Pay listed only', '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15', 'Pay listed'],
        ['producer pay listed only', '1,2,3,4,5,6,7,8,9,10,11,12,14,15', 'Pay listed'],
        ['producer with pay only', '1,2,3,4,5,6,7,8,9,10,11,12,14,15', 'Pay listed'],
        ['producer with salary listed only', '1,2,3,4,5,7,12', 'Salary listed'],
        ['producer pay listed only in NYC', '1,2,4,5,6,7,8,9,10,11,12,14,15', 'Pay listed'],
        ['producer jobs with a listed salary', '1,2,3,4,5,7,12', 'Salary listed'],
        ['producer salary listed in New York', '1,2,4,5,7,12', 'Salary listed'],
        ['remote editor with pay', '13', 'Pay listed'],
        ['producer hourly pay', '8,9,14', 'Hourly pay'],
        ['producer jobs with pay listed in NYC', '1,2,4,5,6,7,8,9,10,11,12,14,15', 'Pay listed'],
        ['hourly rate', '8,9,14', 'Hourly pay'],
        ['producer daily pay', '10,15', 'Daily pay'],
        ['producer $120k', '1,3,12', 'From $120k/yr'],
        ['producer 120k', '1,3,12', 'From $120k/yr'],
        ['producer jobs that pay $120,000', '1,3,12', 'From $120k/yr'],
        ['producer over $120k', '3,12', 'Above $120k/yr'],
        ['producer >=$120k in NYC', '1,12', 'From $120k/yr'],
        ['producer $120k+ in Burbank, CA', '3', 'From $120k/yr'],
        ['producer $124,980', '3', 'From $124,980/yr'],
        ['producer $124,979.94 or more', '3,12', 'From $124,979.94/yr'],
        ['$120k a year', '1,3,12,13', 'From $120k/yr'],
        ['remote editor $125k+', '13', 'From $125k/yr'],
        ['producer $40/hr', '9,14', 'From $40/hr'],
        ['producer $40 an hour', '9,14', 'From $40/hr'],
        ['$22/hour', '8,9,14', 'From $22/hr'],
        ['above $40 per hour', '14', 'Above $40/hr'],
        ['producer $400 a day', '10,15', 'From $400/day'],
        ['$1,000/day', '15', 'From $1,000/day'],
        ['producer $1k/day', '15', 'From $1,000/day'],
        ['hourly $50', '14', 'From $50/hr'],
        ['producer day rate $400', '10,15', 'From $400/day'],
        ['producer day rate over $400', '15', 'Above $400/day'],
        ['producer $400 day rate in NYC', '10,15', 'From $400/day'],
        ['producer per-day rate of $1,000', '15', 'From $1,000/day'],
        ['producer jobs that pay 400 dollars a day', '10,15', 'From $400/day'],
        ['producer jobs paying at least 40 dollars an hour', '9,14', 'From $40/hr'],
        ['producer at least 53 US dollars per hour', '14', 'From $53/hr'],
        ['producer at least 53.01 dollars per hour', '', 'From $53.01/hr'],
        ['producer 120,000 dollars a year', '1,3,12', 'From $120k/yr'],
        ['producer hour rate $40', '9,14', 'From $40/hr'],
        ['producer $120k salary minimum', '1,3,12', 'From $120k/yr'],
        ['producer $500k', '', 'From $500k/yr'],
        ['producer under $120k', '', 'Under $120k/yr'],
        ['producer no more than $120k', '', 'Up to $120k/yr'],
        ['up to $120k', '', 'Up to $120k/yr'],
        ['producer $100k or less', '', 'Up to $100k/yr'],
        ['producer < $135,000', '', 'Under $135k/yr'],
        ['producer <=$135k', '1', 'Up to $135k/yr'],
        ['producer $145k max', '1,2,12', 'Up to $145k/yr'],
        ['producer $145k or lower', '1,2,12', 'Up to $145k/yr'],
        ['producer below $145k', '1', 'Under $145k/yr'],
        ['producer jobs paying under $160k a year', '1,2,12', 'Under $160k/yr'],
        ['producer up to $160k in Burbank, CA', '3', 'Up to $160k/yr'],
        ['producer ≤ $150k salary', '1,2,12', 'Up to $150k/yr'],
        ['remote editor at most $145k', '13', 'Up to $145k/yr'],
        ['producer day rate under $400', '', 'Under $400/day'],
        ['producer below 400 dollars per day', '', 'Under $400/day'],
        ['producer below $500 a day', '', 'Under $500/day'],
        ['producer up to $500/day', '10', 'Up to $500/day'],
        ['producer per-day rate of at most $1,200', '10,15', 'Up to $1,200/day'],
        ['producer under $63 an hour', '9', 'Under $63/hr'],
        ['producer $63 an hour or less', '9,14', 'Up to $63/hr'],
        ['producer hourly rate no higher than $88', '8,9,14', 'Up to $88/hr'],
        ['producer 50 dollars an hour or less', '', 'Up to $50/hr'],
    ];
    const other = ['producer salary below $120k+', 'producer under $120k and above',
        'producer minimum $120k or less', 'producer more than $120k or less', 'producer under $120k minimum',
        'producer under $100k followers', 'producer under $100k views', 'producer budget of $120k or less',
        'producer under $130k per episode', 'producer up to $120k CAD', 'producer $120k max per week',
        'producer under $150k - $160k', 'producer under $150k per month', 'producer less than $150k or lower',
        'producer $120k - $150k', '$120k per month', '$100k CAD', 'producer $120k budget',
        'producer 100k subscribers', 'producer $100k per project',
        'producer $500 day rate CAD',
        'producer day rate $400 per hour', 'producer 120k dollars per episode', 'producer 120k dollars per month',
        'producer bonus of 400 dollars a day', 'producer 40 dollars an hour EUR',
        'producer budget of $120k', 'hourly $120k a year'];
    let reads = 0, examplesOnly = false;
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) {
            reads++;
            return json((url.searchParams.get('filter_status') || 'pass') === 'pass' ? (examplesOnly ? examples : roles) : []);
        }
        return route.abort();
    });
    const active = () => page.locator('.pp-pay-filter:visible');
    const share = page.locator('.pp-search-link:visible');
    const ids = mobile => page.locator((mobile ? '#m-feed' : '#company-list') + ' .pp-card-wrap').evaluateAll(cards =>
        cards.map(card => Number(card.dataset.opportunityId)).sort((a, b) => a - b).join());
    const search = async (input, query) => {
        await input.fill(query);
        await input.press('Enter');
        await page.waitForFunction(q => new URLSearchParams(location.search).get('q') === q, query);
    };
    const examplesByUnit = [
        ['with pay', '102,103,105,106,110,111,112,113,116,118,123'],
        ['producer roles with salary listed', '105,113,116,118'],
        ['Pay listed only', '102,103,105,106,110,111,112,113,116,118,123'],
        ['producer hourly pay only', '102,106,110,123'],
        ['producer with hourly pay', '102,106,110,123'],
        ['producer hourly', '102,104,106,110,117,123,124'],
        ['producer hourly pay in NYC', '102,106,110,123'],
        ['producer posted salary', '105,113,116,118'],
        ['producer daily rates', '111'],
        ['producer weekly pay', '112'],
        ['producer over $16.49/hr', '102,106,110,123'],
        ['producer up to $79/hr', '106,123'],
    ];
    for (const width of [320, 1440]) {
        const mobile = width < 768;
        const input = page.locator((mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search');
        await page.setViewportSize({ width, height: 840 });
        await page.goto(origin + '/?locations=extended');
        await page.locator((mobile ? '#m-feed' : '#company-list') + ' [data-opportunity-id="1"]').waitFor();
        await share.waitFor();
        const before = reads;
        for (const [query, expected, label] of cases) {
            await search(input, query);
            const result = await ids(mobile);
            check(result === expected, query + ' returned ' + result + ' at ' + width);
            check(await active().count() === 1 && await active().innerText() === label, 'Wrong pay label for ' + query);
            check(await share.count() === (expected ? 1 : 0), 'Unexpected share control for ' + query);
            check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width);
        }
        for (const [query, expected] of [
            ['producer day rate', '10,15'], ['day rates', '10,15'], ['producer paid per day', '10,15'],
            ['producer paid by the hour', '8,9,14'],
        ]) {
            await search(input, query);
            check(await ids(mobile) === expected, 'Wrong units for ' + query);
            check(await active().count() === 0, 'Unexpected minimum for ' + query);
        }
        for (const query of other) {
            await search(input, query);
            check(await active().count() === 0, 'Incorrect minimum for ' + query);
        }
        check(reads === before, 'Filtering disclosure made an extra request');
        await search(input, 'producer with pay');
        const disclosure = new URL(await share.getAttribute('href'));
        check(disclosure.searchParams.get('q') === 'producer with pay', 'Missing shared pay disclosure request');
        await page.goto(disclosure.href);
        await active().waitFor();
        check(await ids(mobile) === '1,2,3,4,5,6,7,8,9,10,11,12,14,15' &&
            await active().innerText() === 'Pay listed', 'Changed disclosure on share');
        const resumed = reads;
        await search(input, 'producer up to $145k');
        const upper = new URL(await share.getAttribute('href'));
        check(upper.searchParams.get('q') === 'producer up to $145k' && upper.searchParams.get('locations') === 'extended',
            'Lost salary ceiling on share');
        check(reads === resumed, 'Searching pay fetched additional results');
        await page.goto(upper.href);
        await active().waitFor();
        check(await ids(mobile) === '1,2,12' && await active().innerText() === 'Up to $145k/yr', 'Upper limit changed on share');
        const received = reads;
        await search(input, 'producer $120k+');
        check(reads === received, 'Repeating a search fetched more results');
        const url = new URL(await share.getAttribute('href'));
        check(url.searchParams.get('q') === 'producer $120k+' && url.searchParams.get('locations') === 'extended', 'Lost share criteria');
        await page.setViewportSize({ width: mobile ? 1440 : 320, height: 840 });
        await page.goto(url.href);
        await active().waitFor();
        check(await ids(!mobile) === '1,3,12' && await active().innerText() === 'From $120k/yr', 'Shared results differ');
        examplesOnly = true;
        await page.goto(origin + '/?locations=extended');
        await page.locator((mobile ? '#company-list' : '#m-feed') + ' [data-opportunity-id="101"]').waitFor();
        const otherInput = page.locator((mobile ? '#desktop-browse' : '#mobile-browse') + ' .listing-search');
        const prior = reads;
        // The desktop overview only fills in on wide screens.
        if (mobile) await page.waitForFunction(() => document.getElementById('summary-new').textContent.trim() === '11');

        // An explicit next step belongs in the details. It is never a listed amount.
        const rate = id => page.locator((mobile ? '#company-list' : '#m-feed') +
            ' [data-opportunity-id="' + id + '"] .pp-data-sal').first().textContent();
        check(await rate(119) === 'HR to provide pay range', 'Lost the employer pay instruction');
        check(await rate(120) === 'Pay not listed' && await rate(121) === 'Pay not listed' &&
            await rate(122) === 'Pay not listed', 'Unclear language became a firm promise');
        check((await rate(123)).includes('$25') && await rate(124) === 'Hourly · Rate not listed',
            'Pay note replaced the original units');
        check(!await page.locator('.pp-data-sal:text("HR to provide pay range"):visible').count(),
            'Missing amount cluttered the compact card');
        for (const [query, expected] of examplesByUnit) {
            await search(otherInput, query);
            const actual = await ids(!mobile);
            check(actual === expected, query + ' included ' + actual);
        }
        for (const query of ['producer salary negotiation', 'producer with no salary listed', 'producer without pay',
            'producer with pay transparency only', 'producer with no pay listed only', 'producer pay only if bonus',
            'producer with pay transparency', 'producer annual bonus', 'producer salary listed under $20/hr annual']) {
            await search(otherInput, query);
            check(!await active().count(), 'Misread disclosure request for ' + query);
        }
        check(reads === prior, 'Pay period search reloaded the feed');
        examplesOnly = false;
    }
    check(!errors.length, errors.join(' / '));
    return { checks: (cases.length + other.length + 4) * 2, disclosures: examplesByUnit.length * 2, shares: 6, errors };
}
