// Run with playwright-cli run-code --filename tests/producer-terms.browser.js
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    page.setDefaultTimeout(6500);
    page.on('pageerror', error => errors.push(error.message));
    const nbc = {
        source: 'smartrecruiters', source_company: 'NBCUniversal3', company_name: 'NBCUniversal',
        city: 'Universal City', state: 'CA', location_raw: 'Universal City, CALIFORNIA, us',
        url: 'https://jobs.smartrecruiters.com/NBCUniversal3/123-producer',
    };
    const univision = {
        source: 'workday', company_name: 'TelevisaUnivision', city: 'Miami', state: 'FL', location_raw: 'Miami, FL',
        url: 'https://univision.wd1.myworkdayjobs.com/External/job/Miami/Producer',
    };
    const office = 'Must be willing to work from office in Miami Applicants must be currently authorized to work in the United States on a full-time basis';
    const desired = 'Digital Media. 2-4 years of experience with different types of broadcast & multimedia (video, audio and graphics) ' +
        'undefinedCandidate must have functional to advanced knowledge in the following tools. ' +
        'Desired Skills & Experience Proficient in written and oral Spanish and English. Experience in commercial production, marketing, or working with sales. ' +
        'Eligibility Requirements ' + office + ' Applicants must have a valid Driver’s license, proof of insurance, and a clean driving record.';
    const passport = "Valid driver's license with unrestricted ability to drive required\n" +
        'Must have a U.S. passport with unrestricted ability to travel domestically and internationally\n' +
        'Ability to travel with short notice both domestically and internationally';
    const schedule = 'The typical schedule includes Saturday and Sunday 10 a.m. to 8 p.m., as well as three flexible weekday shifts adding up to 40 hours weekly.';
    const jobs = [
        { salary_raw: 'Salary not listed' },
        { title: 'Freelance Producer', salary_raw: '$1,000 - $1,200 per day' },
        { salary_min: 90000, salary_max: 105000, salary_raw: '$90,000 - $105,000' },
        { salary_raw: '$60 - $80 USD per hour', salary_min: 124800, salary_max: 166400 },
        { salary_raw: '$55 - $65 USD' },
        { salary_min: 80000, salary_max: 120000, salary_raw: '$80,000 - $120,000' },
        { description: 'Pay Type: Hourly' },
        { title: 'Associate Producer (Temp)', company_name: 'CBS', description:
            'This is a non-staff, fixed term position without benefits based in Fort Lauderdale, FL.' },
        { ...univision, title: 'Assignment Editor and Producer-Temp', description:
            'Fluent in Spanish (read and write) ' + office + ' Ability to stand and walk.' },
        { ...univision, title: 'Multimedia Video Producer - Temp', description:
            'Desired Skills & Experience Proficient in written and oral Spanish and English. ' + office +
            ' Applicants must have a valid Driver’s license, proof of insurance, and a clean driving record.' },
        { ...nbc, description: 'Required On-Site: This position is required to be performed full-time from an NBCUniversal-designated worksite in Los Angeles, CA.\n' +
            'Fluency in Spanish and English, with exceptional written and verbal communication skills in both languages.' },
        { ...nbc, description: 'This job is a Sunday to Thursday schedule, 5pm-1am pacific time.\n- Willing and able to work in Los Angeles' },
        { ...nbc, description: 'Travel to Los Angeles for a conference.\nHybrid work is optional.\nSpanish is a plus.' },
        { company_name: 'CBS', description: passport },
        { company_name: 'NPR', description:
            'Maintains passport and visa collection.\nTravels on international assignments to support and/or coordinate and/or train reporting teams' },
        { description: schedule },
        { description: 'Work between 9 am and 6 pm, or a different shift.\nSupervise temporary staff.\nTravel is optional.' },
        { company_name: 'Nexstar Media Group', source: 'workday',
            url: 'https://nexstar.wd5.myworkdayjobs.com/nexstar/job/Knoxville/Producer',
            description: 'Valid driver’s license with a good driving record Flexibility to work any shift #LI-Onsite Nexstar Media Group, Inc. (NASDAQ: NXST)' },
        { ...univision, description: office + ' Ability to work remotely.', is_remote: true },
        { ...univision, company_name: 'Studio', url: 'https://example.com/jobs/20', description: office },
        { company_name: 'iHeartMedia', source: 'workday', is_remote: true, city: 'Charlotte', state: 'NC',
            location_raw: 'Charlotte, NC, United States of America',
            url: 'https://iheartmedia.wd5.myworkdayjobs.com/External_iHM/job/Charlotte/Producer', description: 'Pay Type: Hourly' },
        { is_remote: true, description: 'Applicants must be eligible to work in the U.S.\nAbility to travel, as needed, for staff meetings.' },
        { ...univision, title: 'Multimedia Video Producer - Temp', description: desired },
        { ...univision, title: 'Multimedia Video Producer - Temp', description: desired.replace('Desired Skills & Experience', 'Required Skills') },
    ].map((job, index) => ({
        id: index + 1, title: 'Producer', source: 'greenhouse', company_name: 'Studio',
        city: 'New York', state: 'NY', country: 'US', location_raw: 'New York, NY',
        description: 'Produce daily news segments and edit video packages.',
        first_seen: new Date().toISOString(), is_active: true, filter_status: 'pass', score: 75,
        url: 'https://example.com/jobs/' + (index + 1), ...job,
    }));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json((url.searchParams.get('filter_status') || 'pass') === 'pass' ? jobs : []);
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    for (const width of [390, 1260]) {
        const mobile = width < 600;
        await page.setViewportSize({ width, height: 850 });
        await page.goto(root + '/?sort=pay');
        const feed = mobile ? '#m-feed' : '#company-list';
        const input = (mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search';
        const cards = page.locator(feed + ' .pp-card-wrap');
        const card = id => page.locator(feed + ' [data-opportunity-id="' + id + '"]');
        const ids = () => cards.evaluateAll(items => items.map(el => Number(el.dataset.opportunityId)));
        const text = (id, selector) => card(id).locator(selector).allTextContents().then(rows => rows.join(' '));
        await cards.first().waitFor();
        const initial = await ids();
        check(initial.slice(0, 5).join() === '6,3,2,4,5', 'Pay sort: ' + initial.join());
        check((await text(2, '.pp-data-sal')).includes('per day'), 'Daily pay lost its unit');
        check((await text(4, '.pp-data-sal')).includes('per hour'), 'Hourly pay was annualized');
        check((await text(5, '.pp-data-sal')).includes('Pay period not stated'), 'A rate was guessed');
        check((await text(7, '.pp-data-sal')).includes('Rate not listed'), 'An hourly rate was invented');
        check((await text(8, '.pp-work-summary')) === 'Fixed term · No benefits', 'Terms missing');
        check((await text(12, '.pp-work-summary')).includes('Sun–Thu 5 pm–1 am PT'), 'Pacific time lost');
        check((await text(16, '.pp-work-summary')).includes('Sat–Sun 10 am–8 pm · 3 flexible weekdays · 40 hours/week'), 'Weekend shift lost');
        check(!(await text(17, '.pp-work-summary')), 'An alternative shift became a fixed shift');
        check((await text(21, '.pp-data-loc')).includes('Charlotte, NC · Remote'), 'A single city should not imply US-wide eligibility');
        for (const [query, expected] of [
            ['temporary producer', '8,9,10,23,24'], ['temp producer', '8,9,10,23,24'],
            ['producer in Los Angeles', '11,12'], ['producer in Los Angeles on-site', '11'],
            ['onsite producer', '9,10,11,18,23,24'], ['remote producer', '19,21,22'],
        ]) {
            await page.fill(input, query);
            await page.press(input, 'Enter');
            check((await ids()).sort((a,b) => a-b).join() === expected, width + ' ' + query + ' got ' + (await ids()).join());
        }
        await page.fill(input, '');
        await page.press(input, 'Enter');
        for (const [id, patterns] of [
            [8, [/non-staff/, /without benefits/]], [9, [/Spanish/, /authorized to work/]],
            [10, [/proof of insurance/, /clean driving record/]], [11, [/Full-time on-site in Los Angeles/, /Fluency in Spanish and English/]],
            [14, [/passport/, /driver’s license/, /international travel on short notice/]],
            [15, [/International travel to support reporting teams/]], [18, [/any shift/]], [22, [/eligible to work/]],
            [23, [/proof of insurance/, /authorized to work/]], [24, [/proof of insurance/]],
        ]) {
            await card(id).locator('.pp-card-toggle').click();
            const evidence = (await text(id, '.pp-work, .pp-apply-tip')).trim();
            for (const pattern of patterns) check(pattern.test(evidence), id + ' missing ' + pattern + ' in ' + evidence);
            if (id === 10) check(!/Spanish|English/.test(evidence), 'Optional language skill presented as required');
            if (id === 23 || id === 24) {
                const bullets = await text(id, '.pp-bullets');
                check(bullets.includes('2–4 years of broadcast and multimedia experience'), 'Lost the experience requirement');
                check(bullets.includes('Desired: written and spoken Spanish and English.') === (id === 23), 'Lost language context');
                check(!/Spanish|English/.test(evidence), 'Language preference appeared in application requirements');
            }
            if (id === 15) check(!/passport/i.test(evidence) && evidence.split('International travel').length === 2, 'Passport or travel duplication');
            if (id === 18) check((await text(id, '.pp-bullets')).includes('good driving record'), 'Missing driving requirement');
            if (id === 14) check(!(await text(id, '.pp-bullets')).includes('license'), 'License repeated in qualifications');
            if (id === 22) check(evidence.split('eligible to work').length === 2, 'Repeated work authorization');
            await card(id).locator('.pp-card-toggle').click();
        }
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Page overflow at ' + width);
    }
    check(!errors.length, errors.join(' / '));
    return { checks: 'Pay, temporary work, hours, job eligibility and travel at two widths', errors };
}
