// Run with playwright-cli run-code --filename tests/browse-results.browser.js
async (page) => {
    const day = 86400000;
    const ago = days => new Date(Date.now() - days * day).toISOString();
    const base = {
        company_name: 'Studio One', department: 'Production Department', city: 'New York', state: 'NY', first_seen: ago(2),
        url: 'https://example.com/jobs/123', is_active: true, filter_status: 'pass', description: 'Produce interviews for the daily show.',
    };
    const jobs = [
        { ...base, id: 1, title: 'Field Producer, Dateline', score: 74.87, posted_date: '2025-12-20T23:59:00',
            source_updated_at: '2025-12-24T23:59:00', match_reasons: ['The title points to video work.', '<b>Editorial work</b>'],
            salary_min: 93500, salary_max: 137500, description: [
                '&lt;p&gt;Our mission is to make award-winning shows for all audiences.&lt;/p&gt;',
                '&lt;p&gt;Book guests and shoot interviews in the field using a Sony camera.&lt;/p&gt;',
                '&lt;p&gt;Produce an original documentary series for national broadcast.&lt;/p&gt;',
                '&lt;p&gt;Edit video for the nightly broadcast.&lt;/p&gt;',
                '&lt;p&gt;This position requires regular attendance in the office four days each week.&lt;/p&gt;',
                '&lt;p&gt;Travel frequently and work flexible hours, including nights and weekends.&lt;/p&gt;',
                '&lt;p&gt;Must have a valid driver’s license.&lt;/p&gt;',
                '&lt;p&gt;Please submit a resume, cover letter and six work samples.&lt;/p&gt;',
            ].join('') },
        { ...base, id: 2, title: 'Video Editor', score: 62, salary_raw: '$16.50 per hour',
            description: 'Ability to work nights, weekends, and holidays. Edit recorded video. A valid driver’s license preferred. ' +
                '5+ years of editing experience preferred. 10+ years of experience is a plus. 18 years of age or older.',
            salary_min: 34320, first_seen: ago(1), city: 'Trenton', state: 'NJ', is_remote: true },
        { ...base, id: 3, title: 'Crash Producer, TODAY', department: 'Washington Desk - NWASHD', score: 92, first_seen: ago(18),
            location_raw: 'Washington DC or New York',
            source_updated_at: '2025-12-25', match_reasons: ['The title points to production work.'],
            salary_max: 155000, posted_date: '2025-12-25',
            description: 'The employee will be required to be in the office at one of our Washington, D.C.; or New York City, NY locations at least three days a week. ' +
                'Actual salaries will vary based on factors including but not limited to geographic location and market data. ' +
                'Our Washington office is open to the News role only. ' +
                'The employee must also reside in the New York City or Washington metro areas. ' +
                'Work Sunday through Thursday, 12:00 p.m. to 9:00 p.m. ET. ' +
                'This is a short term position with an estimated duration of 6 months or less. ' +
                'Qualifications & Experience… Minimum of 5 years of production experience in a newsroom. ' +
                'Produce breaking news. '.repeat(350) },
        { ...base, id: 4, title: 'Social Producer', score: 50, salary_min: 95000, url: 'javascript:void(0)',
            location_raw: 'Culver City, California, United States; New York, New York, United States; Washington, District of Columbia, United States',
            description: 'Our mission is to create award-winning shows for the next generation of viewers. ' +
                'Benefits vary by full-time or part-time schedule. Remote and hybrid working options are not offered. ' +
                'Application deadline is Friday from 1pm to 4pm. Manage temporary staff with 6 months of experience. ' +
                'This is not an onsite position. The firm oversees a portfolio of brands. ' +
                'We have a preference for candidates who will work in New York City, with a secondary preference for Washington, DC. ' +
                'Our company has 50+ years of production experience. 10 years in business.' },
        { ...base, id: 5, title: 'Senior Story Editor, 60 Minutes', score: null, salary_raw: '$105,000 CAD',
            description: null, company_name: 'CBS', city: 'New York', state: 'NEW YORK' },
        { ...base, id: 6, title: 'Podcast Producer', score: 87, media_category: 'podcast',
            location_raw: 'Portland, OR', city: 'Portland', state: 'OR',
            url: 'http://boards.greenhouse.io/studio/jobs/6',
            description: 'Record remote interviews and cut narrative audio segments for the weekly podcast. Film social-first clips for the show. Work with the video editor on each episode. ' +
                'This is a part-time position. The studio adheres to an onsite work model. ' +
                '3+ years of audio production experience. Must have a strong portfolio of digital work.' },
    ];
    const remoteJob = { ...base, id: 7, title: 'Senior Editor, Local Reporting', score: 88,
        description: 'Candidates should be deeply rooted in the Twin Cities or Phoenix. Video experience is a plus.',
        posted_date: '2025-01-14', source_updated_at: '2025-12-19',
        match_reasons: ['The employer updated this older posting recently.'],
        city: null, state: null, location_raw: 'Remote', country: 'US', is_remote: true, filter_status: 'exception' };
    const earlier = [
        { ...base, id: 11, title: 'Senior Producer, Metro', filter_status: 'pass', score: 82, first_seen: ago(44),
            posted_date: ago(44), source_updated_at: ago(4), salary_raw: '$62.61 - $93.41 USD', salary_max: 194293,
            location_raw: 'New York, NY · Hybrid',
            description: 'The hourly rate of base pay for this role is: $62.61 - $93.41 USD. Up to three days a week in the office.' },
        { ...base, id: 12, title: 'Remote Editor, Newsletters', filter_status: 'exception', score: 68, first_seen: ago(52),
            salary_max: 120000, salary_raw: '$120,000 USD Annual',
            description: 'Location: Remote in approved states. This is a temporary (~12M) position. ' +
                'Candidates must live in Bentonville. Occasional travel may be required.',
            city: 'Ventura', state: 'CA', country: 'US', location_raw: 'Ventura, CA, US', is_remote: true,
            posted_date: ago(52), source_updated_at: ago(6) },
    ];
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const errors = [];
    let feedRequests = 0;
    let moreRequests = 0;
    let olderRequests = 0;
    let failOlder = false;
    let failExtras = false;
    let failBase = false;
    let emptyOlder = false;
    let recoverHistory = false;
    let resumeBase;
    let historyRequests = 0;
    let statsRequests = 0;
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(5000);
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'localhost') return route.continue();
        const path = url.pathname.replace(/^\/v1/, '');
        const json = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
        if (path === '/health') return json({ status: 'healthy' });
        if (/^\/opportunities\/\d+$/.test(path)) {
            historyRequests++;
            const id = Number(path.split('/').pop());
            if (id === 11) return json(earlier[0]);
            if (id === 13) return json({ ...base, id, title: 'Excluded role', filter_status: 'fail' });
            if (id === 14) return json({
                ...base, id, title: 'Video Producer', source: 'workday', company_name: 'Warner Bros Discovery',
                department: 'CNN', posted_date: '2026-02-10T00:01:00Z', first_seen: '2026-02-10T23:59:00Z',
                description: 'Hybrid position.\nProduce original videos for the evening newscast.\n' +
                    'This role may also qualify for annual incentives and comprehensive benefits.\n' +
                    'Willingness to work evenings and weekends as the news demands.',
            });
            if (id === 15) return json({
                ...base, id, title: 'Digital Editor - As Needed', source: 'workday', company_name: 'Disney',
                department: 'ESPN', salary_raw: '$40.00 to $50.00 per hour', posted_date: ago(7), first_seen: ago(3),
                description: 'Fully on-site position.\nPart-time position.\n' +
                    'This position is with our television station.\nEdit breaking news for the mobile app.\n' +
                    'Must be willing to work mornings, evenings, and weekends.\n' +
                    'An As-Needed employee is hired to work on a daily basis with no requirement for a regular schedule.\n' +
                    'Minimum of 2 years of experience in digital news and multiplatform production.',
            });
            if (id === 7) return json(remoteJob);
            if (id === 8) return json({ ...base, id, title: 'Closed editor role', is_active: false });
            if (id === 9) return route.fulfill({ status: 404, body: 'Opportunity not found' });
            if (id === 10 && recoverHistory) return json({ ...base, id, title: 'Recovered listing' });
            const listing = jobs.find(job => job.id === id);
            if (listing) return json(listing);
            return route.fulfill({ status: 503, body: 'Please try again' });
        }
        if (path === '/stats') {
            statsRequests++;
            return json({ active_opportunities: 54731, active_companies: 240, opportunities_added_24h: 44 });
        }
        if (path === '/opportunities/feed') {
            if (url.searchParams.get('window') === 'older') {
                olderRequests++;
                check(url.searchParams.get('filter_status') === 'eligible', 'Update search included unqualified jobs');
                if (failOlder) return route.fulfill({ status: 503, body: 'Please try again' });
                return json(emptyOlder ? [] : earlier);
            }
            if (url.searchParams.get('filter_status') === 'exception') {
                moreRequests++;
                if (failExtras) return route.fulfill({ status: 503, body: 'Please try again' });
                return json([remoteJob]);
            }
            feedRequests++;
            if (failBase) {
                // Keep the first host pending until the loading UI is checked.
                // The remaining hosts should also fail, without blocking Retry.
                if (!resumeBase) await new Promise(resolve => { resumeBase = resolve; });
                return route.fulfill({ status: 503, body: 'Please try again' });
            }
            return json(jobs);
        }
        return route.abort();
    });

    const ids = selector => page.locator(selector + ' .pp-card-wrap').evaluateAll(cards =>
        cards.map(card => Number(card.dataset.opportunityId)));
    const card = id => page.locator('[data-opportunity-id="' + id + '"]');
    const urlParam = key => page.evaluate(key => new URL(location.href).searchParams.get(key), key);
    await page.setViewportSize({ width: 1200, height: 880 });
    await page.goto('http://localhost:8080/');
    await page.waitForSelector('.pp-card-wrap');
    check((await ids('#company-list')).join() === '1,2,3,4,5,6', 'Default feed omitted matches or lost the API order');
    check(await page.textContent('#summary-total') === '6', 'Summary counted jobs outside the visible results');
    check(await page.textContent('#summary-companies') === '2', 'Summary did not count unique employers');
    check(await page.textContent('#summary-new') === '5', 'Pay count does not match the results');
    check(await page.textContent('#summary-7d') === '5', 'Recent job count is incorrect');
    check(await page.locator('#summary-total').isHidden(), 'Summary occupied the initial view');
    await page.click('#browse-overview summary');
    await page.click('.company-shortcut:text-is("CBS")');
    check((await ids('#company-list')).join() === '5', 'Company shortcut did not search the displayed feed');
    check(await page.textContent('#summary-total') === '1', 'Summary did not follow employer search');
    check((await page.textContent('#results-caption')).includes('1 of 6 jobs'), 'Incorrect filtered result count');
    await page.click('#desktop-browse .listing-reset');
    await page.setViewportSize({width: 1366, height: 768});
    await page.evaluate(() => window.scrollTo(0, 0));
    check((await card(1).locator('.pp-card-toggle').boundingBox()).y < 730, 'No job titles on the first desktop screen');
    await page.setViewportSize({width: 1200, height: 880});
    check(await page.textContent('#score-value') === 'All', 'Default score must show all jobs');
    check(await card(1).locator('.pp-data-sal').textContent() === '$93.5k–$137.5k', 'Salary precision lost');
    check(await card(2).locator('.pp-data-sal').textContent() === '$16.50 per hour', 'Hourly pay was annualized');
    check(await card(2).locator('.pp-data-loc').textContent() === 'Trenton, NJ · Remote', 'Remote indicator lost');
    check(await card(3).locator('.pp-data-sal').textContent() === 'Up to $155k', 'Upper bound mislabeled');
    check(await card(4).locator('.pp-data-sal').textContent() === 'From $95k', 'Lower bound mislabeled');
    check(await card(5).locator('.pp-data-sal').textContent() === '$105,000 CAD', 'Currency lost');
    check(!(await card(5).locator('.pp-data-loc').count()), 'Local city repeated');
    check(await card(5).locator('.pp-card-toggle').getAttribute('aria-description') === 'New York, NY',
        'The familiar city was lost for screen readers');
    check(await card(3).locator('.pp-data-loc').textContent() === 'Also Washington, DC', 'Alternate office hidden');
    check(await card(3).locator('.pp-card-toggle').getAttribute('aria-description') === 'Washington, DC · New York, NY',
        'The alternate office description lost a city');
    check(await card(4).locator('.pp-data-loc').textContent() === 'Also Culver City, CA · Washington, DC', 'Multiple cities lost');
    check(await card(6).locator('.pp-data-loc').textContent() === 'Portland, OR', 'Oregon abbreviation split');
    check(await card(5).locator('.pp-score').isHidden(), 'Missing score appeared as a number');
    check(await card(1).locator('.pp-score').isHidden(), 'Default view showed an unlabelled score');
    check(await card(5).locator('.pp-data-loc').isHidden(), 'A local location crowded the card');
    check(await card(1).locator('.pp-work-summary').textContent() === '4 days/week in office', 'Office days missing');
    check(await card(3).locator('.pp-work-summary').textContent() === 'Up to 6 months · Sun–Thu 12 pm–9 pm ET · 3+ days/week in office',
        'Contract limit, Sunday shift, time zone or attendance lost');
    check(!(await card(4).locator('.pp-work-summary').count()), 'Application hours or experience treated as a shift');
    check(await card(1).locator('.pp-data-loc').isHidden(), 'The office requirement repeated the city');
    check(await card(2).locator('.pp-data-loc').isVisible(), 'Remote eligibility hidden');
    await card(2).locator('.pp-card-toggle').click();
    check((await card(2).locator('.pp-work').textContent()).includes('nights, weekends, and holidays'), 'Weekend requirements missing');
    check(!(await card(2).locator('.pp-bullets li').allTextContents()).join(' ').includes('license'), 'Preferred license promoted to requirement');
    check(!(await card(2).locator('.pp-bullets li').allTextContents()).join(' ').includes('years'), 'Preference or age treated as required experience');
    await card(2).locator('.pp-card-toggle').click();
    check(await card(3).locator('.pp-data-loc').isVisible(), 'A second office was hidden');
    await card(3).locator('.pp-card-toggle').click();
    const workplace = await card(3).locator('.pp-work').textContent();
    check(workplace.includes('Washington office') && !workplace.includes('Actual salaries'),
        'Salary boilerplate replaced the restriction on the second office');
    check(workplace.includes('Must live in') && workplace.includes('In the office at least three days a week.'),
        'Residence or attendance requirement lost');
    check(await card(3).locator('.pp-department').textContent() === 'Department · Washington Desk',
        'Internal department code displayed');
    await card(3).locator('.pp-card-toggle').click();
    check(await card(6).locator('.pp-data-loc').isVisible(), 'A different city was hidden');
    await card(5).locator('.pp-card-toggle').click();
    check(await card(5).locator('.pp-data-loc').isHidden(), 'Familiar city returned in the details');
    await card(5).locator('.pp-card-toggle').click();
    await page.click('.listings-rail .city-settings');
    check(!(await page.textContent('.city-help')).includes('Open a job'), 'City settings promised a repeated location');
    await page.fill('#work-city', 'Portland, OR');
    await page.click('#city-form [type=submit]');
    check(await card(6).locator('.pp-data-loc').isHidden(), 'City preference did not simplify the card');
    check(await card(3).locator('.pp-data-loc').textContent() === 'Washington, DC · New York, NY',
        'An office outside the preferred city was hidden');
    check(await card(3).locator('.pp-card-toggle').getAttribute('aria-description') === null,
        'Visible offices also appeared in an accessible description');
    check(await card(6).locator('.pp-work-summary').textContent() === 'On-site', 'Familiar city hid the on-site requirement');
    await card(6).locator('.pp-card-toggle').click();
    check((await card(6).locator('.pp-work').textContent()).includes('onsite work model'), 'Missing employer work policy');
    check((await card(6).locator('.pp-bullets').textContent()).includes('strong portfolio'), 'Required portfolio lost to years of experience');
    await card(6).locator('.pp-card-toggle').click();
    check(await card(5).locator('.pp-data-loc').isVisible(), 'Another city was hidden');
    check(await card(1).locator('.pp-work-summary').textContent() === '4 days/week in office',
        'Showing the city hid office attendance');
    check(await card(2).locator('.pp-data-loc').isVisible(), 'Remote option disappeared');
    check((await ids('#company-list')).length === 6, 'City preference excluded jobs');
    check(!await urlParam('city'), 'A private display preference leaked into the URL');
    await page.reload();
    await card(6).waitFor();
    check(await card(6).locator('.pp-data-loc').isHidden(), 'City preference did not persist');
    await page.click('.listings-rail .city-settings');
    await page.fill('#work-city', 'New York, NY');
    await page.keyboard.press('Escape');
    check(await card(6).locator('.pp-data-loc').isHidden(), 'Closing the city dialog changed the preference');
    await page.click('.listings-rail .city-settings');
    await page.click('#city-form .city-clear');
    check(await card(5).locator('.pp-data-loc').isHidden(), 'Default NYC location did not return');
    check(await card(6).locator('.pp-data-loc').isVisible(), 'Other city still hidden after reset');
    const requestsBeforeFilters = feedRequests;
    check((await card(1).textContent()).includes('Posted Dec 20, 2025'), 'Employer posting date missing');
    check((await card(1).textContent()).includes('Updated Dec 24, 2025'), 'Employer update missing');
    check(!(await card(3).textContent()).includes('Updated'), 'Same-day update duplicated the posting date');
    check((await card(2).textContent()).includes('Added'), 'Discovery date mislabeled');
    check(!(await card(3).textContent()).includes('EXPIRES'), 'Unsupported expiration claim');
    await card(1).locator('.pp-card-toggle').focus();
    await page.keyboard.press('Enter');
    check(await card(1).locator('.pp-card-toggle').getAttribute('aria-expanded') === 'true', 'Keyboard expand failed');
    check(await card(1).locator('.pp-work-summary').isHidden(), 'Short schedule repeated the expanded one');
    check(await card(1).locator('.pp-data-loc').isHidden(), 'Local city returned on keyboard expansion');
    const summary = await card(1).locator('.pp-bullets').textContent();
    check(await card(1).locator('.pp-description').isHidden(), 'Full description duplicated the first view');
    await card(1).locator('.pp-full-description summary').click();
    check(await card(1).locator('.pp-description').isVisible(), 'Full description could not be opened');
    check(!summary.includes('<p>') && !(await card(1).locator('.pp-description').textContent()).includes('</p>'),
        'Escaped provider HTML was displayed as job text');
    check(summary.includes('Book guests') && summary.includes('documentary') && !summary.includes('Our mission'),
        'Role highlights omitted work or used boilerplate');
    check((await card(1).locator('.pp-work').textContent()).includes('four days each week'), 'Office requirement missing');
    check((await card(1).locator('.pp-work').textContent()).includes('Travel frequently'), 'Travel omitted alongside office days');
    check(summary.includes('valid driver’s license') && await card(1).locator('.pp-bullets li').count() === 3,
        'Required license missing or too many highlights');
    check((await card(1).locator('.pp-apply-tip').textContent()).includes('six work samples'), 'Application requirements missing');
    // Check the selected words. WebKit can report "auto" on a paragraph
    // even when the expanded card allows the text to be selected.
    const paragraph = card(1).locator('.pp-description .listing-description').first();
    await paragraph.dblclick({ position: { x: 10, y: 12 } });
    check(await paragraph.evaluate(el => {
        const selection = window.getSelection();
        return el.contains(selection.anchorNode) && selection.toString().trim().length > 1;
    }), 'Description text could not be selected');
    await page.evaluate(() => window.getSelection().removeAllRanges());
    check(await card(1).locator('.pp-action-link').getAttribute('href') === jobs[0].url, 'Original link missing');
    await card(1).locator('.pp-match summary').click();
    check(await card(1).locator('.pp-match li').count() === 2, 'Missing explanations');
    check(!(await card(1).locator('.pp-match b').count()), 'Employer text rendered as markup');
    await card(1).locator('.pp-card-toggle').focus();
    await page.keyboard.press('Space');
    check(await card(1).locator('.pp-card-toggle').getAttribute('aria-expanded') === 'false', 'Keyboard collapse failed');
    await card(4).locator('.pp-card-toggle').click();
    check(!(await card(4).locator('.pp-action-link').count()), 'Unsafe original URL became a link');
    check(!(await card(4).locator('.pp-bullets').count()), 'Generic employer introduction displayed as role summary');
    check((await card(4).locator('.pp-work').textContent()).includes('secondary preference for Washington'),
        'The preferred office disappeared when the city was hidden');
    check(!(await card(4).locator('.pp-match').count()), 'Invented an explanation for a job without evidence');
    await card(6).locator('.pp-card-toggle').click();
    check(await card(6).locator('.pp-action-link').getAttribute('href') === 'https://boards.greenhouse.io/studio/jobs/6',
        'Known Greenhouse link did not use HTTPS');

    const search = async value => {
        const input = '#desktop-browse .listing-search';
        await page.fill(input, value);
        await page.press(input, 'Enter');
        return (await ids('#company-list')).join();
    };
    check(await search('remote') === '2', 'Remote interviews counted as remote jobs');
    check((await search('remote interviews')).split(',')[0] === '6', 'Specific job skill was lost');
    check(await search('remote editor') === '2' && await search('remote producer') === '',
        'An interview or colleague was mistaken for a remote role');
    check(await search('remote part-time') === '' && await search('remote hourly') === '2' && await search('remote in NYC') === '',
        'A remote work requirement was dropped when combined with pay, hours or a city');
    check(await search('temporary') === '3' && await search('temp producer') === '3',
        'A short-term position was missed or managing temporary staff counted as temporary work');
    check(await search('video editors') === '2,1', 'Expected the title and direct editing work without the collaborator');
    check((await card(1).locator('.pp-search-excerpt').textContent()).includes('Edit video'), 'Direct editing duty was hidden');
    check(!(await card(2).locator('.pp-search-excerpt').count()), 'Redundant excerpt for the exact role title');
    check((await search('work with the video editor')).split(',').includes('6'), 'A specific collaboration search lost the role');
    check(await search('NYC Sony') === '1', 'City alias did not combine with a skill');
    check(await search('part time') === '6', 'Benefits or department boilerplate matched part-time work');
    check(await search('part-time') === '6', 'Hyphenated part-time search changed the results');
    check(await search('full-time') === '', 'General benefits language matched full-time work');
    check(await search('hybrid') === '', 'A role denying hybrid work matched a hybrid search');
    check(await search('on-site') === '6', 'On-site search ignored an employer policy or included a denial');
    check(await search('NYC') === await search('New York'), 'City aliases return different jobs');
    check(await search('hourly') === '2', 'Pay period missing from search');
    await page.click('#desktop-browse .listing-reset');
    check(!(await page.locator('.pp-search-excerpt').count()), 'Search excerpts persisted on the default feed');

    await page.click('#category-chips [data-category="news"]');
    check((await ids('#company-list')).join() === '1,3,5', 'News missed a named show');
    await page.click('#category-chips [data-category="video"]');
    check((await ids('#company-list')).join() === '1,2,6', 'Video missed camera work or a multi-format role ' + (await ids('#company-list')).join());
    await page.click('#category-chips [data-category="social"]');
    check((await ids('#company-list')).join() === '4,6', 'Social missed social-first duties');
    await page.click('#category-chips [data-category="producer"]');
    check((await ids('#company-list')).join() === '1,3,4,6', 'Producer filter failed');
    await page.fill('#desktop-browse .listing-search', 'Sony Studio');
    await page.waitForFunction(() => document.querySelectorAll('#company-list .pp-card-wrap').length === 1);
    check((await ids('#company-list'))[0] === 1 && await urlParam('q') === 'Sony Studio', 'Search missed employer or skills');
    await page.fill('#desktop-browse .listing-search', 'no matches');
    await page.waitForSelector('.empty-state');
    await page.click('#desktop-browse .listing-reset');
    check(await urlParam('q') === null && await urlParam('category') === null, 'Reset left filters in URL');
    await page.selectOption('#desktop-browse .listing-sort', 'posted');
    check((await ids('#company-list')).slice(0, 2).join() === '3,1', 'Employer date sorting failed');
    await page.selectOption('#desktop-browse .listing-sort', 'pay');
    check((await ids('#company-list')).slice(0, 3).join() === '3,1,4', 'Annual pay sorting included nonannual amounts');
    await page.selectOption('#desktop-browse .listing-sort', 'score');
    check(await card(1).locator('.pp-score').isVisible(), 'Score ordering lacked visible scores');
    check((await ids('#company-list')).join() === '3,6,1,2,4,5', 'Score sorting failed');
    await page.click('.rail-options summary');
    await page.focus('#min-score');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    check(!(await ids('#company-list')).length, 'Score threshold did not apply');
    check(!(await page.locator('.pp-search-everywhere').count()), 'Widening locations suggested for a score-only restriction');
    await page.click('#desktop-browse .listing-reset');
    check(feedRequests === requestsBeforeFilters, 'Local filters made a repeat API request');
    check(moreRequests === 0, 'Additional locations loaded without a user request');
    await page.click('#category-chips [data-category="news"]');
    check(await search('local reporting') === '', 'Local search included another location');
    await page.click('.pp-search-everywhere');
    await card(7).waitFor();
    check((await ids('#company-list')).join() === '7', 'Expanding a search did not reveal the matching job');
    check(await urlParam('q') === 'local reporting' && await urlParam('category') === 'news',
        'Expanding a search cleared the query or category');
    check(await page.locator('#listing-location').inputValue() === 'extended', 'Location filter did not update');
    check(!(await search('video editor')).split(',').includes('7'), 'Video experience treated as an editing responsibility');
    await page.click('#desktop-browse .listing-reset');
    await page.focus('#listing-location');
    await page.keyboard.press('End');
    await card(7).waitFor();
    check(await page.evaluate(() => document.activeElement.classList.contains('location-select')),
        'Location selection lost keyboard focus');
    check(await urlParam('locations') === 'extended', 'Additional locations were not preserved in the URL');
    check((await card(7).textContent()).includes('Remote'), 'Remote match was not identified');
    check(await card(7).locator('.pp-data-loc').textContent() === 'Remote (US)', 'US remote restriction missing');
    await page.selectOption('#listing-location', 'remote');
    check((await ids('#company-list')).join() === '2,7', 'Remote search included a mention of remote interviews');
    await card(7).locator('.pp-card-toggle').click();
    check((await card(7).locator('.pp-work').textContent()).includes('Twin Cities or Phoenix'), 'Remote restriction missing');
    check(await urlParam('locations') === 'remote', 'Remote selection was not shareable');
    await page.click('#category-chips [data-category="news"]');
    check((await ids('#company-list')).join() === '7', 'News missed the remote reporting role');
    await page.click('#category-chips [data-category="all"]');
    await page.selectOption('#listing-location', 'local');
    check((await ids('#company-list')).length === 6, 'NYC area did not restore the default feed');
    await page.selectOption('#listing-location', 'extended');
    check(moreRequests === 1, 'Previously loaded matches were fetched again');
    check(olderRequests === 0, 'Older posts were fetched without a user request');
    await page.click('.rail-options .listing-updates');
    await card(11).waitFor();
    check((await ids('#company-list')).join() === '1,2,3,4,5,6,7,11,12', 'Older posts did not follow the regular feed');
    check(await urlParam('older') === '1', 'Earlier posts preference is missing from the URL');
    check((await card(11).textContent()).includes('Updated'), 'Older job lacks its employer update date');
    check(await card(12).locator('.pp-data-loc').textContent() === 'Remote · Approved US states', 'HQ shown as the remote location');
    check(await card(12).locator('.pp-work-summary').textContent() === 'About 12 months', 'Approximate term missing');
    check(await card(12).locator('.pp-data-sal').textContent() === 'Up to $120k/yr', 'Annual rate mistaken for contract pay');
    await card(12).locator('.pp-card-toggle').click();
    check((await card(12).locator('.pp-work').textContent()).includes('Occasional travel'), 'Remote travel requirement lost');
    check(await card(12).locator('.pp-work-summary').isVisible(), 'Duration hidden without a replacement');
    await page.selectOption('#listing-location', 'local');
    check((await ids('#company-list')).join() === '1,2,3,4,5,6,11', 'Local filter admitted an older exception');
    check(await card(11).locator('.pp-data-loc').isHidden(), 'Hybrid location repeated the default city');
    check(await card(11).locator('.pp-work-summary').textContent() === 'Hybrid', 'Flexible days turned into a requirement');
    await page.selectOption('#listing-location', 'remote');
    check((await ids('#company-list')).join() === '2,7,12', 'Remote filter ignored the earlier results');
    await page.click('.rail-options .listing-updates');
    check((await ids('#company-list')).join() === '2,7', 'Turning off older posts hid recent jobs');
    await page.click('.rail-options .listing-updates');
    check(olderRequests === 1, 'Earlier results were fetched twice');
    await page.click('#desktop-browse .listing-reset');
    check(await urlParam('locations') === null, 'Reset did not restore the location scope');
    check(await urlParam('older') === null, 'Reset kept earlier posts');
    await page.setViewportSize({ width: 390, height: 820 });
    await page.waitForSelector('#m-feed .pp-card-wrap');
    await page.click('#show-filters');
    await page.waitForSelector('#m-filter-dialog[open]');
    await page.click('#m-filters .city-settings');
    await page.fill('#work-city', 'Portland, OR');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#city-dialog[open]', { state: 'hidden' });
    check(await card(6).locator('.pp-data-loc').isHidden(), 'City change did not apply on mobile');
    check(await page.locator('#m-filter-dialog').isVisible(), 'City settings dismissed other filters');
    await page.click('#m-filters .city-settings');
    await page.click('#city-form .city-clear');
    await page.selectOption('.m-location-select', 'extended');
    check((await ids('#m-feed')).length === 7, 'Additional locations missing on mobile');
    await page.selectOption('.m-location-select', 'remote');
    check((await ids('#m-feed')).join() === '2,7', 'Remote filter failed on mobile');
    await page.click('#m-filter-dialog .settings-done');
    await page.fill('#mobile-browse .listing-search', 'Sony Studio');
    await page.press('#mobile-browse .listing-search', 'Enter');
    await page.click('.pp-search-everywhere');
    check((await ids('#m-feed')).join() === '1', 'Mobile search lost matching local job');
    check(await urlParam('q') === 'Sony Studio' && await urlParam('locations') === 'extended', 'Mobile search lost filters');
    check(moreRequests === 1, 'Expanding a mobile search did not reuse cached jobs');
    await page.fill('#mobile-browse .listing-search', '');
    await page.press('#mobile-browse .listing-search', 'Enter');
    await page.click('#show-filters');
    await page.selectOption('.m-location-select', 'remote');
    await page.click('.m-filter-views .listing-updates');
    check((await ids('#m-feed')).join() === '2,7,12', 'Earlier remote results were missing on mobile');
    check(await page.locator('.m-filter-views .listing-updates').getAttribute('aria-pressed') === 'true',
        'Earlier results toggle did not announce the current state');
    await page.click('.m-filter-views .listing-updates');
    await page.selectOption('.m-location-select', 'local');
    await page.selectOption('#m-min-score', '75');
    check(await card(1).locator('.pp-score').isVisible(), 'Score threshold lacked visible scores');
    check((await ids('#m-feed')).join() === '1,3,6', 'Mobile threshold did not match the rounded score');
    check(await urlParam('min_score') === '75', 'Mobile score filter missing from the URL');
    await page.selectOption('#m-min-score', '0');
    await page.click('#m-filter-dialog .settings-done');
    await card(3).locator('.pp-card-toggle').click();
    await card(3).locator('.pp-read-btn').click();
    await page.waitForSelector('dialog[open]');
    const link = await page.locator('.m-overlay-apply').boundingBox();
    check(link && link.y < 460, 'Original posting link was buried below the description');
    check((await page.textContent('dialog[open] .pp-work')).includes('three days a week'), 'Mobile schedule missing');
    check((await page.textContent('dialog[open] .pp-work')).includes('News role only'), 'Office restriction missing');
    const alternate = await page.textContent('dialog[open] .m-overlay-meta');
    check(alternate.includes('Also Washington, DC') && !alternate.includes('New York, NY'),
        'Full posting should show only the alternate office');
    check(await page.locator('dialog[open]').getAttribute('aria-description') === 'Washington, DC · New York, NY',
        'Full posting did not describe the full location to screen readers');
    check(!(await page.locator('.m-overlay-bar-title').count()), 'Full posting repeated its label');
    // Preserve the old location contrast (#655d51 on #f0e9d8 was 5.36:1)
    // across both device appearances, without locking the board to one hue.
    for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme });
        const contrast = await page.locator('dialog[open] .m-overlay-meta').evaluate(el => {
            const luminance = rgb => {
                const [r, g, b] = rgb.match(/\d+/g).map(n => Number(n) / 255)
                    .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
                return .2126 * r + .7152 * g + .0722 * b;
            };
            const ink = luminance(getComputedStyle(el).color);
            const paper = luminance(getComputedStyle(el.closest('dialog')).backgroundColor);
            return (Math.max(ink, paper) + .05) / (Math.min(ink, paper) + .05);
        });
        check(contrast >= 5.35, 'Mobile location contrast regressed in ' + colorScheme + ': ' + contrast);
    }
    await page.emulateMedia({ colorScheme: null });
    check(!(await page.locator('dialog[open] .pp-bullets').count()), 'Full posting duplicated the preview');
    check(await page.textContent('dialog[open] .pp-qualification p') === 'Minimum of 5 years of production experience in a newsroom.',
        'Full posting omitted the experience requirement or repeated the section heading');
    await page.click('dialog[open] .pp-match summary');
    check(await page.textContent('dialog[open] .pp-match li') === jobs[2].match_reasons[0], 'Mobile explanation missing');
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog[open]', { state: 'hidden' });
    check(await page.evaluate(() => document.activeElement.classList.contains('pp-read-btn')), 'Focus not restored after Escape');
    await card(3).locator('.pp-action-save').click();
    await page.waitForSelector('#undo-toast-btn');
    check(await page.textContent('#m-status-tabs [data-status=saved]') === 'Saved 1', 'Guest save did not appear');
    await page.click('#undo-toast-btn');
    check(await page.textContent('#m-status-tabs [data-status=saved]') === 'Saved', 'Mobile undo did not restore status');
    await card(3).locator('.pp-card-toggle').click();
    await card(3).locator('.pp-action-pass').click();
    check(!(await ids('#m-feed')).includes(3), 'Pass did not remove job');
    await page.click('#undo-toast-btn');
    check((await ids('#m-feed')).includes(3), 'Pass could not be undone');
    check(await page.evaluate(() => document.activeElement.closest('.pp-card-wrap')?.dataset.opportunityId === '3'),
        'Undo did not restore keyboard focus');
    await page.setViewportSize({width: 320, height: 360});
    await page.click('#m-sign-in-btn');
    await page.waitForSelector('#auth-dialog[open]');
    for (let i = 0; i < 8; i++) {
        await page.keyboard.press('Tab');
        check(await page.evaluate(() => document.activeElement.closest('#auth-dialog') !== null),
            'Keyboard focus escaped sign-in');
    }
    check(await page.evaluate(() => {
        const panel = document.querySelector('.auth-dialog-panel');
        return panel.clientWidth <= innerWidth && panel.scrollWidth <= panel.clientWidth &&
            panel.clientHeight <= innerHeight;
    }), 'Sign-in panel overflowed a small screen');
    await page.keyboard.press('Escape');
    check(await page.evaluate(() => document.activeElement.id === 'm-sign-in-btn'), 'Escape lost sign-in focus');
    for (const width of [320, 390, 768, 1200]) {
        await page.setViewportSize({ width, height: 820 });
        await page.waitForSelector((width < 768 ? '#m-feed' : '#company-list') + ' .pp-card-wrap');
        const overflow = await page.evaluate(() => [...document.querySelectorAll(
            '.mobile-app, .m-filters, .m-filter-views > *, .m-callsheet-row, .browse-controls, .pp-card, .pp-data-grid, .listings-content-area'
        )].filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el => el.className));
        check(!overflow.length, 'Horizontal overflow at ' + width + 'px in ' + overflow.join(', '));
    }
    await page.goto('http://localhost:8080/?locations=remote');
    await card(7).waitFor();
    check((await ids('#company-list')).join() === '2,7', 'Direct remote URL did not restore its filter');
    check(await page.locator('#listing-location').inputValue() === 'remote', 'Remote filter control did not restore');
    await card(7).locator('.pp-card-toggle').click();
    await card(7).locator('.pp-action-save').click();
    await page.click('#status-filter-group [data-status="saved"]');
    check((await ids('#company-list')).join() === '7', 'Guest saved job from another location disappeared');
    await page.click('#sign-in-btn');
    check(await page.locator('#auth-dialog .guest-history-note').isVisible(), 'Guest history was not explained before sign-in');
    await page.keyboard.press('Escape');
    await page.click('#show-alerts');
    check(await page.locator('#digest .guest-history-note').isVisible(), 'Guest history was not explained before subscription');
    await page.keyboard.press('Escape');
    check(await page.locator('#listing-location').isDisabled(), 'Location filter was active for saved jobs');
    failExtras = true;
    await page.goto('http://localhost:8080/?locations=remote');
    await page.waitForSelector('#error-banner:not(.is-hidden)');
    check((await ids('#company-list')).join() === '2', 'Failure showed jobs that were not remote');
    check(await urlParam('locations') === 'remote', 'Missing results silently changed location');
    const requestsBeforeRetry = feedRequests;
    failExtras = false;
    await page.click('#error-banner .listing-retry');
    await card(7).waitFor();
    check(feedRequests === requestsBeforeRetry, 'Retry fetched the already loaded jobs again');
    check(await page.locator('#error-banner').isHidden(), 'Successful retry kept a failure message');
    await page.selectOption('#listing-location', 'local');
    check((await ids('#company-list')).length === 6, 'Could not restore the default after a failed request');
    await page.evaluate(() => {
        localStorage.setItem('pp_guest_appliedIds', JSON.stringify([8, 9]));
    });
    await page.goto('http://localhost:8080/');
    await page.waitForSelector('#company-list .pp-card-wrap');
    check(historyRequests === 0, 'Guest history made requests before the user opened it');
    await page.click('#status-filter-group [data-status="saved"]');
    await card(7).waitFor();
    check((await ids('#company-list')).join() === '7', 'Guest saved remote job disappeared after reload');
    check(historyRequests === 1, 'The same saved job was fetched more than once');
    await page.click('#status-filter-group [data-status="applied"]');
    await card(9).waitFor();
    check((await ids('#company-list')).sort().join() === '8,9', 'Guest application history was incomplete');
    check((await card(8).textContent()).includes('Closed'), 'Closed job was not identified');
    await card(9).locator('.pp-card-toggle').click();
    check(!(await card(9).locator('.pp-action-link').count()), 'Missing listing had an application link');
    await card(9).locator('.pp-action-pass').click();
    check(await page.evaluate(() => !JSON.parse(localStorage.getItem('pp_guest_passedIds')).includes(9)),
        'Removing a missing job added it to Passed');
    check((await ids('#company-list')).join() === '8', 'Unavailable listing could not be removed');
    await page.click('#status-filter-group [data-status="saved"]');
    check(historyRequests === 3, 'Returning to saved history was not cached');
    await page.evaluate(() => localStorage.setItem('pp_guest_appliedIds', JSON.stringify([10])));
    await page.goto('http://localhost:8080/');
    await page.waitForSelector('#company-list .pp-card-wrap');
    await page.click('#status-filter-group [data-status="applied"]');
    await page.waitForSelector('#error-banner:not(.is-hidden)');
    check((await page.textContent('.empty-state')).includes('could not load'), 'Temporary failure looked like empty history');
    check(await page.evaluate(() => localStorage.getItem('pp_guest_appliedIds')) === '[10]', 'Failed lookup removed a saved action');
    recoverHistory = true;
    await page.click('#error-banner .listing-retry');
    await card(10).waitFor();
    check(await page.locator('#error-banner').isHidden(), 'History retry did not clear the error');
    await card(10).locator('.pp-card-toggle').click();
    await card(10).locator('.pp-action-apply').click();
    check(await page.evaluate(() => localStorage.getItem('pp_guest_appliedIds')) === '[]', 'Unmark applied was lost');
    await page.click('#status-filter-group [data-status="all"]');
    check((await ids('#company-list')).length === 6, 'Guest history leaked into the public feed');
    await page.goto('http://localhost:8080/?older=1&category=producer');
    await card(11).waitFor();
    check(await card(11).locator('.pp-data-sal').textContent() === '$62.61 - $93.41 USD per hour',
        'Hourly pay heading was lost on an older job');
    check((await ids('#company-list')).join() === '1,3,4,6,11', 'Shared earlier search did not restore its filters');
    await card(11).locator('.pp-card-toggle').click();
    await card(11).locator('.pp-action-save').click();
    await page.goto('http://localhost:8080/');
    await card(1).waitFor();
    await page.click('#status-filter-group [data-status="saved"]');
    await card(11).waitFor();
    check(await page.locator('.rail-options .listing-updates').isDisabled(), 'Saved jobs were subject to the date filter');
    await page.click('#status-filter-group [data-status="all"]');
    failOlder = true;
    await page.click('.rail-options summary');
    await page.click('.rail-options .listing-updates');
    await page.waitForSelector('#error-banner:not(.is-hidden)');
    check((await ids('#company-list')).length === 6, 'A failed earlier request removed existing results');
    check(!(await page.textContent('#results-caption')).includes('No older updates'), 'A failed fetch looked like an empty result');
    failOlder = false;
    await page.click('#error-banner .listing-retry');
    await card(11).waitFor();
    check((await ids('#company-list')).length === 7, 'An earlier request could not be retried');
    await page.click('#status-filter-group [data-status="saved"]');
    await card(11).locator('.pp-card-toggle').click();
    await card(11).locator('.pp-action-save').click();
    check(await card(11).isHidden(), 'Unsave kept the job in the saved list');
    await page.click('#undo-toast-btn');
    await card(11).waitFor();
    await page.click('#status-filter-group [data-status="all"]');
    await card(1).locator('.pp-card-toggle').click();
    await card(1).locator('.pp-action-pass').click();
    await page.reload();
    await card(2).waitFor();
    check(await card(1).isHidden(), 'Passed job came back on reload');
    await page.click('#status-filter-group [data-status="passed"]');
    await card(1).locator('.pp-card-toggle').click();
    check(await card(1).locator('.pp-action-pass').textContent() === 'Restore', 'No way to recover a passed job');
    await card(1).locator('.pp-action-pass').click();
    await page.click('#status-filter-group [data-status="all"]');
    await card(1).waitFor();
    await page.setViewportSize({ width: 320, height: 640 });
    failBase = true;
    await page.goto('http://localhost:8080/');
    await page.waitForSelector('#m-feed .skeleton-list[aria-hidden="true"]');
    check(await page.locator('#m-feed .m-empty').count() === 0, 'Loading looked like an empty feed');
    check(await page.locator('#m-brief [role="status"]').isVisible() &&
        await page.textContent('#m-results-caption') === 'Loading…', 'The loading status disappeared');
    while (!resumeBase) await new Promise(resolve => setTimeout(resolve, 10));
    resumeBase();
    await page.waitForSelector('#m-error .listing-retry');
    check((await page.textContent('#m-feed')).includes('could not load'), 'Failed feed looked like a real empty result');
    failBase = false;
    await page.click('#m-error .listing-retry');
    await card(1).waitFor();
    emptyOlder = true;
    await page.click('#show-filters');
    await page.click('.m-filter-views .listing-updates');
    await page.waitForSelector('.m-filter-views .listing-updates[aria-busy="false"]');
    check(await page.textContent('#m-results-caption') === '6 jobs', 'Empty older feed hid the number of jobs');
    await page.selectOption('#m-min-score', '90');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#m-filter-dialog[open]', { state: 'hidden' });
    await page.fill('#mobile-browse .listing-search', 'field producer');
    await page.waitForSelector('#m-feed .m-empty-title');
    check((await page.textContent('#m-feed')).includes('1 job matching'), 'Score-only exclusion did not explain how to see the job');
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText: async url => { window.copiedJob = url; } },
        });
    });
    await page.goto('http://localhost:8080/?q=Sony&category=producer#private');
    await card(1).locator('.pp-card-toggle').click();
    check(await card(1).locator('.pp-job-link').getAttribute('aria-label') ===
        'Copy job link for Field Producer, Dateline at Studio One · New York, NY · 4 days/week in office · $93.5k–$137.5k',
        'Copy control does not identify the role');
    await card(1).locator('.pp-job-link').click();
    check(await page.textContent('#job-link-status') === 'Job link copied for Field Producer, Dateline',
        'The copied link was not announced');
    const shared = await page.evaluate(() => window.copiedJob);
    check(shared === 'http://localhost:8080/?job=1', 'Copied link included other filters or account information');
    const lookups = historyRequests;
    const feedBeforeShare = feedRequests;
    await page.goto(shared);
    await card(1).locator('.pp-action-link').waitFor();
    check((await ids('#m-feed')).join() === '1', 'Shared job did not open by itself');
    check(await card(1).locator('.pp-data-loc').textContent() === 'New York, NY', 'Shared job omitted the location');
    check(historyRequests === lookups + 1 && feedRequests === feedBeforeShare, 'A shared job downloaded the entire feed');
    await page.click('#m-feed .pp-browse-all');
    await page.waitForFunction(() => document.querySelectorAll('#m-feed .pp-card-wrap').length === 6);
    check((await ids('#m-feed')).length === 6 && !await urlParam('job'), 'Browse all kept the job filter');
    await page.setViewportSize({ width: 1180, height: 860 });
    await page.goto('http://localhost:8080/?job=7');
    await card(7).locator('.pp-action-link').waitFor();
    check((await ids('#company-list')).join() === '7', 'Direct link to an additional job failed');
    check(historyRequests === lookups + 2, 'Direct link made redundant detail requests');
    check(await page.locator('#desktop-browse').isHidden(), 'A shared role displayed the board filters');
    await page.locator('#company-list .pp-browse-all').click();
    check(await page.locator('#desktop-browse .listing-search').evaluate(el => el === document.activeElement),
        'Browse all did not focus the desktop search');
    await page.fill('#desktop-browse .listing-search', 'producer');
    await page.press('#desktop-browse .listing-search', 'Enter');
    await page.waitForFunction(() => document.querySelectorAll('#company-list .pp-card-wrap').length > 1);
    check(!await urlParam('job') && (await ids('#company-list')).length > 1, 'New search was trapped in one job');
    for (const job of [8, 9, 13]) {
        await page.goto('http://localhost:8080/?job=' + job);
        const message = job === 9 ? 'no longer on the board' : 'no longer available';
        await page.waitForFunction(text => document.querySelector('.empty-state')?.textContent.includes(text), message);
        check(!(await page.locator('.pp-action-link').count()), 'Closed or excluded link appeared as an active job');
    }
    await page.goto('http://localhost:8080/?job=1234');
    await page.waitForSelector('#error-banner .listing-retry');
    check((await page.textContent('.empty-state')).includes('could not load'), 'Unavailable API looked like a closed job');
    await page.goto('http://localhost:8080/?job=14');
    await card(14).locator('.pp-work').waitFor();
    check(await card(14).locator('.pp-co-name').textContent() === 'CNN', 'The newsroom was hidden by the parent company');
    check(!(await card(14).locator('.pp-co-row').textContent()).includes('Added'), 'The same date was listed twice');
    check((await card(14).locator('.pp-work').textContent()).includes('evenings and weekends'), 'Weekend schedule missing');
    check(!(await card(14).locator('.pp-bullets').textContent()).includes('incentive'), 'Benefits replaced a duty');
    await page.goto('http://localhost:8080/?job=15');
    await card(15).locator('.pp-work').waitFor();
    check(await card(15).locator('.pp-co-name').textContent() === 'ESPN', 'Business unit missing');
    check((await card(15).locator('.pp-co-row').textContent()).includes('Added'), 'A distinct discovery date was hidden');
    const schedule = await card(15).locator('.pp-work').textContent();
    check(schedule.includes('On-site · Part-time') && schedule.includes('no regular schedule') && schedule.includes('weekends'),
        'Part-time details missing');
    const highlights = await card(15).locator('.pp-bullets').textContent();
    check(highlights.includes('2 years of experience') && !highlights.includes('television station'),
        'Required experience lost to company boilerplate');
    await card(15).locator('.pp-full-description summary').click();
    const body = await card(15).locator('.pp-description').textContent();
    check(body.includes('breaking news') && !body.includes('Fully on-site position.') && !body.includes('Part-time position.'),
        'The posting dropped duties or repeated schedule headers');
    await page.goto('http://localhost:8080/?job=-1');
    await page.locator('.empty-state').filter({ hasText: 'invalid' }).waitFor();
    check(await urlParam('job') === 'invalid', 'Invalid job ID was not normalized');
    await page.click('#company-list .pp-browse-all');
    await card(1).waitFor();
    check(!await urlParam('job'), 'Invalid job ID stayed in the link after returning to the board');

    // A second feed isolates names that overlap with cities, production tasks and shifts.
    jobs.splice(0, jobs.length,
        { ...base, id: 21, company_name: 'The New York Post', title: 'Video Producer',
            city: 'New York City', state: null, location_raw: 'New York City, United States',
            description: 'The shift starts on a Wed-Sun schedule before moving to weekdays. Edit video for the daily show.' },
        { ...base, id: 22, company_name: 'The New York Times', title: 'Producer, Audio/Video',
            description: 'This is a Sunday-Thursday role and requires some evening work. Work with a video editor.' },
        { ...base, id: 23, company_name: 'CBS', title: 'Senior Video Editor', location_raw: 'New York, NY · Hybrid',
            description: 'Edit for the CBS News Washington bureau. Ability to work nights and weekends.' },
        { ...base, id: 24, company_name: 'CBS', title: 'Production Manager, CBS Media Ventures',
            description: 'Post clips for the weekend news. We work with producers. No weekend work is required. ' +
                'Manage freelance crews, lead contract negotiations and hire temporary staff. ' +
                'This is not a full-time role. This is a non-hybrid position. ' +
                'Cover the Los Angeles Olympics and coordinate with the San Francisco bureau. ' +
                'Salaries or hourly rates depend on location. Positions in the studio span full-time and part-time roles.',
            salary_raw: '$100,000 per year' },
        { ...base, id: 25, company_name: 'Studio Two', title: 'Video Editor', city: 'Los Angeles', state: 'CA',
            description: 'Roll out our New York City coverage. Work on the occasional post production assignment.' },
        { ...base, id: 26, company_name: 'The Washington Post', title: 'Producer', city: 'Washington', state: 'DC',
            location_raw: 'Washington, DC or New York', salary_raw: '$45/hour',
            description: 'Manage the desk. The show airs at night. Work on post production for the evening broadcast.' },
        { ...base, id: 27, title: 'Audio Engineer', city: 'San Francisco', state: 'CA',
            description: 'This is a freelance position. The pay range for candidates in NY and DC is different. ' +
                'Applicants must work in-office five days a week.' },
        { ...base, id: 28, title: 'Sound Designer',
            description: 'New hires must be commutable to one of our current office locations in New York City or Los Angeles. ' +
                'This is a fixed-term contract role.' });
    await page.goto('http://localhost:8080/');
    await card(21).waitFor();
    check(await search('NY Post') === '21' && await search('The New York Post producer') === '21',
        'An employer name matched a city and a publishing task');
    check(await search('New York Times') === '22' && await search('Washington Post') === '26',
        'A publisher matched a job in the same city');
    check(await search('CBS News') === '23', 'A different division matched the newsroom');
    check(await search('producer') === '21,22,26', 'A colleague was mistaken for the advertised role');
    check(await search('New York City video editors') === '23,21', 'Location displaced the exact title or matched a market');
    check(await search('NYC video editor') === '23,21', 'Location aliases changed the ranking');
    check(await search('producer in New York City') === '21,22,26', 'A second office was ignored');
    check(await search('New York, NY producer') === '21,22,26' && await search('NYC, NY producers') === '21,22,26',
        'A state abbreviation changed the role search');
    check(await search('New York, New York video editor') === '23,21', 'The city changed the ranking of editing work');
    check(await search('Washington, D.C.') === '26' && await search('DC') === '26',
        'A pay region matched a city search or a second office was missed');
    check(await search('Washington') === '26', 'A newsroom bureau was mistaken for a workplace');
    check(await search('San Francisco, CA') === '27' && await search('SF') === '27',
        'A newsroom bureau was treated as the job location');
    check(await search('Los Angeles') === '25,28' && await search('LA') === '25,28',
        'An event became a workplace or an explicit commute option was lost');
    check(await card(28).locator('.pp-data-loc').textContent() === 'Los Angeles option', 'Commute option was hidden');
    await card(28).locator('.pp-card-toggle').click();
    check(await card(28).locator('.pp-data-loc').isHidden() &&
        (await card(28).locator('.pp-work').textContent()).includes('Los Angeles'), 'Commute option repeated or disappeared');
    check(await search('on-site') === '27', 'A mandatory five-day office schedule was missed');
    check(await search('full-time') === '' && await search('hybrid') === '23', 'An explicit denial matched a work condition');
    check(await search('Los Angeles, CA video editor') === '25', 'City and role did not combine');
    check(await search('freelance') === '27' && await search('freelance SF audio engineer') === '27',
        'A colleague was mistaken for a freelance opening');
    check(await search('contract') === '28' && await search('fixed term') === '28' &&
        await search('temporary LA') === '28', 'The employment terms were not matched to this role');
    check(await search('weekend producer') === '21,22' && await search('weekends producer') === '21,22',
        'A shift range was missed or an unrelated mention of a weekend matched');
    check(await search('evening producer') === '22', 'A broadcast time was mistaken for working hours');
    check(await search('night editor') === '23', 'Night shifts were missed');
    check(await search('hourly producer') === '26' && await search('hourly') === '26',
        'A general compensation policy matched an hourly search');
    check(await search('post production') === '25,26', 'A production task was mistaken for an employer');
    const remoteUS = { ...base, country: 'US', city: null, state: null, is_remote: true, location_raw: 'US - United States' };
    jobs.splice(0, jobs.length,
        { ...remoteUS, id: 31, title: 'Producer', salary_min: 91300, salary_max: 150000,
            pay_scope: 'For CA, CO, NJ, NY & WA',
            description: 'This role can be remote in the US or hybrid in Culver City, LA.' },
        { ...remoteUS, id: 32, title: 'Senior Producer', salary_min: 115000, salary_max: 130000,
            pay_scope: 'Local range applies',
            description: 'Join the team based in the U.S. remotely or from our Culver City hub.' },
        { ...base, id: 33, title: 'Morning Editor',
            description: 'The standard work schedule for this opportunity is Sunday through Thursday from 10am ET - 7pm ET.' },
        { ...base, id: 34, title: 'Video Producer',
            description: 'The shift for this position will start out on a Wed-Sun schedule before moving to weekdays after a period of time. ' +
                'This is a hybrid position. Cover remote broadcasts.' },
        { ...base, id: 35, title: 'Camera Operator',
            description: 'This role requires onsite presence at an office or stadium, and remote and/or hybrid working options are not offered.' },
        { ...base, id: 36, title: 'Senior Editor', location_raw: 'Los Angeles, CA; New York, NY',
            description: 'These are in-office positions based in New York and include regular attendance in the office four days each week. ' +
                'We are open to an editor working out of our LA office for the News role only.' });
    await page.goto('http://localhost:8080/');
    await card(31).waitFor();
    check(await card(31).locator('.pp-data-loc').textContent() === 'Remote (US)', 'Full country label repeated');
    check(await card(31).locator('.pp-data-sal').textContent() === '$91.3k–$150k · For CA, CO, NJ, NY & WA',
        'State-specific pay looked nationwide');
    check(await card(31).locator('.pp-work-summary').textContent() === 'Hybrid in Culver City', 'Hybrid alternative missing');
    check(await card(32).locator('.pp-work-summary').textContent() === 'Culver City hub available', 'Office choice treated as hybrid');
    check(await card(33).locator('.pp-work-summary').textContent() === 'Sun–Thu 10 am–7 pm ET', 'Repeated time zone lost');
    check(await card(34).locator('.pp-work-summary').textContent() === 'Wed–Sun, then weekdays', 'Temporary shift looked permanent');
    check(await card(36).locator('.pp-work-summary').textContent() === '4 days/week in New York office',
        'An office-specific schedule appeared to apply to both cities');
    check(await search('hybrid') === '31,34' && await search('on-site') === '35',
        'A denial of remote work hid the actual office requirement');
    check(await search('remote hybrid') === '31', 'A remote broadcast was confused with remote work');
    check(await search('Culver City') === '31,32', 'The alternate office was not searchable');
    check(await search('Culver City, CA') === '31,32', 'A state abbreviation lost remote office options');
    await page.click('.listings-rail .city-settings');
    await page.fill('#work-city', 'Culver City, CA');
    await page.click('#city-form [type=submit]');
    check(await card(31).locator('.pp-work-summary').textContent() === 'Hybrid option', 'A familiar alternative city repeated');
    check(await card(32).locator('.pp-data-loc').textContent() === 'Remote (US)', 'A familiar city hid remote eligibility');
    check(await card(32).locator('.pp-data-sal').textContent() === '$115k–$130k · Local range applies',
        'A familiar workplace hid a local salary qualification');
    await page.goto('http://localhost:8080/?job=32');
    await card(32).locator('.pp-work').waitFor();
    check((await card(32).locator('.pp-data-sal').textContent()).includes('Local range applies'), 'Shared pay lost its scope');
    check((await card(32).locator('.pp-work').textContent()).includes('Culver City hub'), 'A shared job lost its office option');

    jobs.splice(0, jobs.length,
        { ...base, id: 37, title: 'Executive Editor', city: 'San Francisco', state: 'CA',
            description: 'Candidates should be based on the West Coast – the time zone of almost our entire team. ' +
                'If you are within commuting distance of our San Francisco office, there is an in-office expectation of at least three days a week.' },
        { ...base, id: 38, title: 'Producer', description: 'Employees collaborate in office 3 times per week. ' +
            'New hires must be commutable to one of our current office locations in New York City, Los Angeles, Chicago, and Stamford, CT.' },
        { ...base, id: 39, title: 'Story Editor', description: 'We also have offices in Stamford and Chicago. ' +
            'If you join the bureau, you work in the office five days a week. Please submit a cover letter answering the following prompt:\n' +
            'What makes a reader return? Drawing on specific examples, explain what you changed. How would you apply that insight here?\n' +
            'About us: We publish the daily paper.' },
        { ...base, id: 40, title: 'News Editor', description: 'Application deadline: January 17 at 11:59 pm ET. ' +
            'Please submit a cover letter in addition to your resume. In your cover letter, explain your best editing skill. ' +
            'Also, give an example of working across teams. The newsroom covers politics.' },
        { ...base, id: 41, title: 'Data Editor', description: 'Please submit a cover letter about three stories. ' +
            'For each, please link to the work and describe your contributions in one to three paragraphs. ' +
            'Your cover letter should not exceed four pages in total. Responsibilities:\n- Edit reports.' },
        { ...base, id: 42, title: 'Video Journalist', description: 'Your portfolio and work samples should show good judgment. ' +
            'Please speak to your expertise in your cover letter:\n- General news\n- Investigations\n- Enterprise\n' +
            'Applications without links to video portfolios/work samples will not be considered.' });
    await page.goto('http://localhost:8080/');
    await card(37).waitFor();
    check(await card(37).locator('.pp-work-summary').textContent() === '3+ days/week if local',
        'A conditional attendance policy became mandatory for every applicant');
    check(await card(39).locator('.pp-work-summary').count() === 0, 'An uncertain condition became a fixed schedule');
    check(await search('on-site') === '', 'A conditional schedule became an on-site role');
    check(await search('Chicago, IL') === '38' && await search('Stamford, CT producer') === '38',
        'A company address became a work location or another commute option was missed');
    check(await search('LA producer') === '38', 'The original alternate office was lost');
    await page.click('.listings-rail .city-settings');
    await page.fill('#work-city', 'Los Angeles, CA');
    await page.click('#city-form [type=submit]');
    check(await card(38).locator('.pp-data-loc').textContent() === 'Also New York, NY',
        'An alternate office appeared to be the only option, or the chosen city was repeated');
    await search('');
    check(await card(38).locator('.pp-data-loc').textContent() === 'Also New York, NY',
        'An alternate office lost its context outside a search');
    for (const id of [37, 38, 39, 40, 41, 42]) await card(id).locator('.pp-card-toggle').click();
    const regionalPolicy = await card(37).locator('.pp-work').textContent();
    check(regionalPolicy.includes('based on the West Coast') && regionalPolicy.includes('within commuting distance'),
        'A geographic restriction disappeared from the expanded card');
    check((await card(38).locator('.pp-work').textContent()).includes('Los Angeles, Chicago, and Stamford'),
        'The full commute rule was lost');
    const instructions = async id => card(id).locator('.pp-apply-tip').textContent();
    const prompt = await instructions(39);
    check(prompt.includes('What makes a reader return?') && prompt.includes('Drawing on specific examples') &&
        prompt.includes('How would you apply') && !prompt.includes('About us'), 'The letter prompt was incomplete or overran its section');
    const deadline = await instructions(40);
    check(deadline.includes('January 17') && deadline.includes('best editing skill') && deadline.includes('across teams') &&
        !deadline.includes('newsroom covers politics'), 'A deadline or application instruction was lost');
    const sample = await instructions(41);
    check(sample.includes('one to three paragraphs') && sample.includes('four pages') && !sample.includes('Responsibilities'),
        'The sample requirements or page limit were lost');
    const topics = await instructions(42);
    check(['General news', 'Investigations', 'Enterprise', 'will not be considered'].every(word => topics.includes(word)) &&
        !topics.includes('good judgment'), 'The requested specialties or explicit portfolio rule were lost');
    await page.goto('http://localhost:8080/?job=38');
    await card(38).locator('.pp-work').waitFor();
    check(await card(38).locator('.pp-data-loc').textContent() === 'New York, NY' &&
        (await card(38).locator('.pp-work').textContent()).includes('Los Angeles'), 'A shared link depended on the sender’s city');

    jobs.splice(0, jobs.length,
        { ...remoteUS, id: 43, title: 'Executive Producer', state: 'OR',
            location_raw: 'Remote, OR,US, US; Los Angeles, CA,US, US',
            description: 'Los Angeles metro area preferred\nRemote OK with regular travel to LA' },
        { ...remoteUS, id: 44, title: 'Remote Associate Director', city: 'Worker Location', state: 'RI',
            location_raw: 'Remote Worker Location, Rhode Island, United States of America' },
        { ...base, id: 45, title: 'Managing Editor', city: 'Norwalk', state: null, is_remote: false,
            location_raw: 'Norwalk, CT, United States',
            description: 'Onsite: This full-time role is based in Norwalk, Connecticut and is not eligible for remote candidates.' },
        { ...base, id: 46, title: 'Data Editor',
            description: 'This position is full-time. This role follows a hybrid work schedule. ' +
                'Edit the daily newsletter. Plan options include medical and dental coverage. ' +
                'Develop story ideas for the weekly show. This role is also eligible for various benefits.' },
        { ...base, id: 47, title: 'Creative Director', city: 'Los Gatos', state: 'CA',
            location_raw: 'Los Gatos, CA,US, US; Los Angeles, CA,US, US' },
        { ...remoteUS, id: 48, title: 'Video Producer', state: 'OR', location_raw: 'Remote, OR,US, US' },
        { ...base, id: 49, title: 'Supervising Producer', is_remote: false, city: 'Los Angeles', state: 'CA',
            description: 'WORK OPTION: In Office _________________\nAbility to travel up to 20% of the time.' },
        { ...base, id: 50, title: 'Senior Editor',
            description: 'This position is full-time and could include some nights, weekend and holiday work.' },
        { ...base, id: 51, title: 'Producer', salary_raw: '$190,000 - $240,000', pay_scope: 'Includes commission',
            description: 'Travel up to 20% is optional. Work option: In office or remote.' },
        { ...remoteUS, id: 52, title: 'Game Director', country: 'Canada', city: 'Toronto',
            location_raw: 'Toronto, Canada; Montreal, Canada', salary_raw: '$210,000 - $390,000',
            pay_scope: 'Currency not stated',
            description: 'This is a remote position based in Toronto or Montreal. Candidates must be willing to travel for work.' },
        { ...base, id: 53, title: 'Supervising Producer', city: 'Los Angeles', state: 'CA',
            description: 'This is a hybrid role based in Los Angeles, CA. The position may require more than four days per week in the office, as well as occasional weekend work.' },
        { ...base, id: 54, title: 'Temporary Video Producer', salary_raw: '$92.86 - $92.86 USD',
            description: 'Base Salary Range: $92.86—$92.86 USD' },
        { ...base, id: 55, title: 'Temporary Producer', salary_raw: '$55 - $65 USD',
            description: 'Base Salary Range: $55—$65 USD' },
        { ...base, id: 56, title: 'Temporary Editor', salary_raw: '$40 - $50 USD',
            description: 'The hourly range is $40–$50 USD.' });
    await page.goto('http://localhost:8080/');
    await card(43).waitFor();
    check(await card(43).locator('.pp-data-loc').textContent() === 'Remote (OR) · Los Angeles, CA' &&
        await card(43).locator('.pp-work-summary').textContent() === 'Regular travel to LA',
        'Remote state, alternate office or travel requirement lost');
    check(await card(44).locator('.pp-data-loc').textContent() === 'Remote (RI)' &&
        await card(48).locator('.pp-data-loc').textContent() === 'Remote (OR)', 'A state-specific remote role lost its state');
    check(await card(45).locator('.pp-data-loc').textContent() === 'Norwalk, CT' &&
        await card(45).locator('.pp-work-summary').textContent() === 'On-site', 'Office location or requirement missing');
    check(await card(47).locator('.pp-data-loc').textContent() === 'Also Los Gatos, CA', 'Repeated country or familiar office');
    check(await card(49).locator('.pp-work-summary').textContent() === 'On-site · Travel up to 20%' &&
        !(await card(49).locator('.pp-data-loc').count()), 'Office and travel details were lost or the home city was repeated');
    check((await card(51).locator('.pp-data-sal').textContent()).includes('Includes commission') &&
        !(await card(51).locator('.pp-work-summary').count()), 'The pay qualification or optional work arrangement was misstated');
    check(await card(52).locator('.pp-data-loc').textContent() === 'Remote · Toronto or Montreal' &&
        (await card(52).locator('.pp-data-sal').textContent()).includes('Currency not stated'), 'Remote restrictions or currency missing');
    check(await card(54).locator('.pp-data-sal').textContent() === '$92.86 USD · Pay period not stated' &&
        await card(55).locator('.pp-data-sal').textContent() === '$55–$65 USD · Pay period not stated',
        'An unspecified rate was annualized, repeated or assigned a made-up pay period');
    check(await card(56).locator('.pp-data-sal').textContent() === '$40 - $50 USD per hour' &&
        await search('hourly') === '56', 'The employer’s hourly rate or hourly search was lost');
    await search('');
    await card(49).locator('.pp-card-toggle').click();
    check((await card(49).locator('.pp-work').textContent()).includes('up to 20%') &&
        !(await card(49).locator('.pp-work').textContent()).includes('___'), 'Travel requirement or office label was garbled');
    await card(50).locator('.pp-card-toggle').click();
    check((await card(50).locator('.pp-work').textContent()).includes('Nights, weekends and holidays possible.'),
        'The possibility of weekend work was lost or presented as certain');
    await card(53).locator('.pp-card-toggle').click();
    const hybrid = await card(53).locator('.pp-work').textContent();
    check(hybrid.includes('Hybrid') && hybrid.includes('more than four days') && !hybrid.includes('Los Angeles, CA'),
        'The familiar city was repeated or the office schedule was lost');
    check(await search('remote LA') === '43' && await search('on-site') === '45,49' &&
        await search('full-time') === '45,46,50' && await search('remote Montreal') === '52' &&
        await search('hybrid') === '46,53', 'Workplace and employment searches diverged');
    await card(46).locator('.pp-card-toggle').click();
    const duties = await card(46).locator('.pp-bullets').textContent();
    check(duties.includes('daily newsletter') && duties.includes('story ideas') && !/medical|benefits/i.test(duties),
        'Benefits crowded out editorial work');
    await page.goto('http://localhost:8080/?job=43');
    await card(43).locator('.pp-work').waitFor();
    const travel = await card(43).locator('.pp-work').textContent();
    check(travel.includes('Los Angeles metro area preferred') && travel.includes('regular travel to LA'),
        'The shared role lost its travel conditions');
    check((await card(43).locator('.pp-job-link').getAttribute('aria-label'))
        .includes('Remote (OR) · Los Angeles, CA · Regular travel to LA'),
        'The share description lost its regular travel requirement');
    check(statsRequests === 0, 'Summary made an unnecessary stats request');
    check(!errors.length, 'Browser errors ' + errors.join(', '));
    return { jobs: jobs.length, feedRequests, moreRequests, olderRequests, errors };
}
