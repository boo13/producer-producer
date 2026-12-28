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
    const cases = [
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
    let reads = 0;
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) {
            reads++;
            return json((url.searchParams.get('filter_status') || 'pass') === 'pass' ? roles : []);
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
            ['hourly rate', '8,9,14'], ['producer paid by the hour', '8,9,14'],
        ]) {
            await search(input, query);
            check(await ids(mobile) === expected, 'Wrong units for ' + query);
            check(await active().count() === 0, 'Unexpected minimum for ' + query);
        }
        for (const query of other) {
            await search(input, query);
            check(await active().count() === 0, 'Incorrect minimum for ' + query);
        }
        await search(input, 'producer up to $145k');
        const upper = new URL(await share.getAttribute('href'));
        check(upper.searchParams.get('q') === 'producer up to $145k' && upper.searchParams.get('locations') === 'extended',
            'Lost salary ceiling on share');
        check(reads === before, 'Searching pay fetched additional results');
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
    }
    check(!errors.length, errors.join(' / '));
    return { checks: (cases.length + other.length + 5) * 2, shares: 4, errors };
}
