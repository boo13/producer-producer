// Run with playwright-cli run-code --filename tests/job-requirements.browser.js
async page => {
    page.setDefaultTimeout(6000);
    const root = 'http://localhost:8080';
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const base = {
        title: 'Video Producer', company_name: 'Studio', city: 'New York', state: 'NY',
        country: 'US', source: 'workday', score: 75, first_seen: new Date().toISOString(),
        is_active: true, filter_status: 'pass', salary_min: 76600, salary_max: 102700,
        salary_raw: '$76,600 - $102,700', employer_verified_at: new Date().toISOString(),
    };
    const shifts = [
        'You will be offered the following shift:',
        'Saturday - 6:30 PM, ET - 3:00 AM, ET',
        'Sunday - 6:30 PM, ET - 5:00 AM, ET',
        'Monday - 10:00 PM, ET - 5:00 AM, ET',
        'Tuesday - 10:00 PM, ET - 5:00 AM, ET',
        'Wednesday - 10:00 PM, ET - 5:00 AM, E T',
    ].join('\n');
    const jobs = [
        { description: 'Produce video interviews.\nFor consideration, resumes must be submitted in PDF format with a cover letter, salary requirements, and a link to a portfolio of work.\nApplicants must have the right to work in the U.S. without immigration sponsorship.' },
        { description: 'Pitch original stories and book guests.\nPlease note: Applications without a portfolio that clearly demonstrates these specific skills will not be considered.' },
        { description: 'A CURRENT PORTFOLIO OF WORK IS REQUIRED FOR EACH APPLICANT. *Please include your password if you have one.\nThe role may include occasional work at a Studio office or attendance at offsites, as agreed to with your manager.',
            is_remote: true, city: null, state: null, location_raw: 'United States' },
        { description: 'Application Instructions Please list all professional experience and explain any gaps in employment history.\n' +
            'All of your application materials, which may include PDF files of work samples and/or links to audio, video, photography or graphics, must be uploaded to the field labeled Resume/Cover Letter/Work Samples to be considered for the position.\n' +
            'Interested candidates should upload a résumé and cover letter to our jobs portal. The cover letter should be addressed to the Managing Editor. Applications will be reviewed on a rolling basis until the position is filled.' },
        { description: shifts + '\nFlexibility to work daytime, overnight, and weekend shifts' },
        { description: 'Willingness and ability to work in person at 30 Rock five nights a week\nRequired On-Site: This position is required to be performed full-time from a company-designated worksite.' },
        { description: 'This is a temporary project hire with no guarantee of permanent placement.\n' +
            'The hiring range for this position in New York, NY is $76,600 to $102,700 per year.\n' +
            'Ability to travel domestically and internationally\nValid passport\nMinimum three years of professional experience casting performers.' },
        { description: 'This role compensates at $53 to $63 per hour for this long term, benefited contract engagement.\n' +
            'Standard schedule averages 40 hours per week.', salary_min: null, salary_max: null, salary_raw: '$53 - $63 USD per hour' },
        { description: 'Manage scheduling for the film team.\nProduce weekly features for the network.\nMust be skilled in Premiere',
            ai_summary: 'SKILLED in Premiere and After Effects required',
            sentence_classifications: [{ tier: 'highlight', text: 'After Effects required' }] },
        { description: 'Our portfolio of brands includes live sports. Our team manages sponsorship agreements. A portfolio is optional.\n' +
            'This is not a temporary project hire. Remote staff may attend events. The show airs at 9 pm.' },
        { description: shifts.replace('Wednesday - 10:00 PM, ET - 5:00 AM, E T', 'Wednesday - 10:00 PM, PT - 5:00 AM, PT') },
        { description: 'This is a temporary (3-month) in-office position based in New York and includes regular attendance in the office four days each week.' },
        { description: 'This is a hybrid role based in New York, NY.\nDue to the nature of video production, the position may require more than four days per week in the office, as well as occasional weekend work.' },
        { description: 'Important Note: Submission of a professional portfolio or wok samples required for consideration.\n' +
            '10 or more years of relevant experience in video, multimedia production, or a closely related field.\n' +
            '5+ years of experience leading, coaching, and developing creative teams and complex, high-visibility projects, with a track record of excellence.' },
        { description: 'Candidates must be willing to work flexible hours and frequently travel domestically and internationally as needed.' },
        { description: 'Minimum 40 Hours per week\nThis job is located in New York City and requires in-office presence Tuesday through Thursday, with additional in-person expectations for productions in the city and beyond.' },
        { description: 'This is a temporary, part-time position for a 6-month assignment.' },
        { description: 'Collaborate with agencies and manage contract negotiations. The benefits package includes temporary disability cover.\n' +
            'Broadcast hours for the show:\nMonday - 10:00 PM, ET - 5:00 AM, ET\nTuesday - 10:00 PM, ET - 5:00 AM, ET' },
        { description: 'The role may include occasional work at an office or attendance at offsites, as agreed to with your manager.',
            is_remote: true, city: null, state: null, location_raw: 'United States' },
        { description: 'Regular, on-site attendance at the workplace a minimum of 3 days per week is an essential function of the position.' },
        { description: 'This position requires you to work in-office and on-site as needed.' },
        { description: 'Regular on-site attendance at the workplace may be required at a minimum of 3 days per week.' },
        { description: 'While the position is Remote Eligible, you must live in a state where the company has a registered entity.',
            is_remote: true, city: null, state: null, location_raw: 'United States' },
        { description: 'This role is based out of our Washington, D.C. office, but the employee may choose to work on a remote basis from a location that NPR approves.',
            is_remote: true, city: null, state: null, location_raw: 'Remote' },
        { description: 'We are open to a Senior Video Editor working out of our LA office for the News and Enterprise role only.',
            title: 'Senior Video Editor', location_raw: 'Los Angeles, CA; New York, NY', city: 'Los Angeles', state: 'CA' },
    ].map((job, index) => ({ ...base, ...job, id: index + 1, url: 'https://example.com/jobs/' + (index + 1) }));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const path = url.pathname.replace(/^\/v1/, '');
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json(jobs);
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    const card = id => page.locator('[data-opportunity-id="' + id + '"]');
    const text = (id, field) => card(id).locator('.pp-' + field).textContent();
    const read = async (id, field, expected) => {
        const result = await text(id, field);
        for (const phrase of expected) check(result.includes(phrase), 'Job ' + id + ' missing ' + phrase + ' in ' + result);
    };
    const open = id => card(id).locator('.pp-card-toggle').click();
    const week = 'Sat 6:30 pm–3 am · Sun 6:30 pm–5 am · Mon–Wed 10 pm–5 am ET';
    await page.setViewportSize({ width: 1170, height: 800 });
    await page.goto(root + '/');
    await card(1).waitFor();
    await read(5, 'work-summary', [week]);
    await read(6, 'work-summary', ['5 nights/week at 30 Rock']);
    await read(7, 'work-summary', ['Temporary project']);
    await read(7, 'data-sal', ['$76.6k–$102.7k/yr']);
    await read(8, 'work-summary', ['Contract', 'Average 40 hours/week']);
    await read(8, 'data-sal', ['$53 - $63 USD per hour']);
    await read(12, 'work-summary', ['3 months', '4 days/week in office']);
    await read(13, 'work-summary', ['May exceed 4 office days/week']);
    await read(16, 'work-summary', ['At least 40 hours/week', 'Tue–Thu in office']);
    for (const id of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 15, 16, 19]) await open(id);
    await read(1, 'apply-tip', ['PDF format', 'cover letter', 'salary requirements', 'link to a portfolio', 'without immigration sponsorship']);
    await read(2, 'apply-tip', ['portfolio', 'will not be considered']);
    await read(3, 'apply-tip', ['Current portfolio required', 'portfolio password if applicable']);
    await read(3, 'work', ['may include', 'as agreed to with your manager']);
    await read(4, 'apply-tip', ['any samples', 'Resume/Cover Letter/Work Samples', 'gaps in employment', 'Managing Editor', 'rolling basis']);
    await read(5, 'work', [week]);
    await read(6, 'work', ['Full-time on-site', 'five nights a week']);
    await read(7, 'work', ['no guarantee of permanent placement', 'domestically and internationally']);
    await read(7, 'bullets', ['three years', 'Valid passport']);
    await read(9, 'bullets', ['Premiere', 'Produce weekly features']);
    check(!(await text(9, 'card-body')).includes('After Effects'), 'A stale qualification appeared');
    check(await card(10).locator('.pp-apply-tip, .pp-work-summary').count() === 0, 'An optional material or unrelated policy became a condition');
    check(await card(11).locator('.pp-work-summary').count() === 0, 'A conflicting schedule became a single shift');
    await read(12, 'work', ['3 months', '4 days/week in office']);
    check(!(await text(12, 'work')).includes('New York'), 'A familiar city was repeated');
    await read(14, 'apply-tip', ['portfolio or work samples']);
    await read(14, 'bullets', ['10+ years', '5+ years']);
    await read(15, 'work', ['flexible hours', 'frequently travel domestically and internationally']);
    await read(16, 'work', ['additional in-person expectations', 'At least 40 hours/week']);
    await read(19, 'work', ['an office', 'as agreed to with your manager']);
    for (const [id, place] of [[23, 'Remote · Eligible US states'], [24, 'Remote · Approved US locations'],
        [25, 'Also Los Angeles, CA (News and Enterprise only)']]) {
        check(await text(id, 'data-loc') === place, 'Missing location restriction for ' + id);
    }
    const search = page.locator('#desktop-browse .listing-search');
    for (const [query, ids] of [['temporary', [7, 17]], ['contract', [8]], ['full-time', [6]], ['on-site', [6, 12, 20, 21]], ['evening', [5]]]) {
        await search.fill(query);
        await search.press('Enter');
        await card(ids[0]).waitFor();
        const shown = await page.locator('#company-list [data-opportunity-id]').evaluateAll(rows => rows.map(row => Number(row.dataset.opportunityId)));
        check(ids.every(id => shown.includes(id)) && !shown.includes(10) && !shown.includes(18), query + ' misclassified ' + shown);
        if (query === 'on-site') check(!shown.includes(22), 'A possible office requirement became mandatory');
    }
    await page.setViewportSize({ width: 320, height: 702 });
    for (const [id, field, phrases] of [[1, 'apply-tip', ['PDF format', 'without immigration sponsorship']],
        [2, 'apply-tip', ['portfolio', 'will not be considered']], [5, 'work', [week]],
        [7, 'bullets', ['Valid passport']], [12, 'work', ['New York', 'four days each week']]]) {
        await page.goto(root + '/?job=' + id);
        await card(id).locator('.pp-action-link').waitFor();
        await read(id, field, phrases);
        await card(id).locator('.pp-read-btn').click();
        const full = page.locator('dialog[open] .pp-' + (field === 'bullets' ? 'qualification' : field));
        await full.waitFor();
        const contents = await full.textContent();
        check(phrases.every(phrase => contents.includes(phrase)), 'Mobile details lost an instruction for ' + id);
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Mobile content overflowed');
    }
    for (const [id, place] of [[23, 'Remote · Eligible US states'], [24, 'Remote · Approved US locations'],
        [25, 'Los Angeles, CA (News and Enterprise only) · New York, NY']]) {
        await page.goto(root + '/?job=' + id);
        await card(id).locator('.pp-action-link').waitFor();
        check(await text(id, 'data-loc') === place, 'Shared job lost an office restriction for ' + id);
        await card(id).locator('.pp-read-btn').click();
        check((await page.locator('dialog[open] .m-overlay-meta').textContent()).includes(place), 'Mobile details lost ' + place);
    }
    check(errors.length === 0, errors.join(' / '));
}
