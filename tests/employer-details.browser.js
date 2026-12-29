// Run with playwright-cli run-code --filename tests/employer-details.browser.js
async page => {
    const root = 'http://localhost:8080/';
    const errors = [];
    const stamp = new Date().toISOString();
    const base = {
        source: 'workday', source_company: 'employer', company_name: 'Studio', title: 'Producer',
        location_raw: 'Charlotte, NC, United States of America', country: 'US', city: 'Charlotte', state: 'NC',
        first_seen: stamp, posted_date: stamp, is_remote: true, is_active: true, score: 65,
        filter_status: 'exception', url: 'https://example.org/careers/producer',
    };
    const long = 'Collaborate with the newsroom and prepare traffic updates for broadcast. '.repeat(7);
    const office = { ...base, city: null, state: 'CA', location_raw: 'Remote - California, United States of America' };
    const jobs = [
        { ...base, id: 1, title: 'Part time traffic producer/anchor', company_name: 'Radio',
            description: long + 'Flexibility to work morning and evening or weekend different hours as the ' +
                'work schedule changes frequently and with short notice Knowledge of recording equipment ' +
                'Writing sample is required Location: Charlotte, NC Position Type: Regular Time Type: Part time ' +
                'Pay Type: Hourly Benefits: Insurance may be available.' },
        { ...office, id: 2, title: 'Senior Editor', salary_min: 105000, salary_max: 200000,
            description: 'Full-time position. Develop and edit features about Hollywood. ' +
                'This position will at times include night, early-morning, and weekend work. Salary maximum: $200,000 ' +
                'This position is based in Los Angeles or New York City. ' +
                'Job offers are contingent upon reference checks and proof of vaccination.' },
        { ...office, id: 3, description: long +
                'Our offices are in Los Angeles or New York City. No writing sample is required Location: Remote. ' +
                'Health benefits apply to hourly employees. Pay Type: Salary.' },
        { ...base, id: 4, city: 'New York', state: 'NY', is_remote: false, filter_status: 'pass',
            location_raw: 'New York, NY', salary_raw: '$42.50 per hour',
            description: 'Produce original documentaries. Writing samples are optional. ' +
                'This is a hybrid role for someone who enjoys both editing and reporting. ' +
                'The livestream runs from 2 – 10pm ET. This job is not eligible for remote candidates.' },
        { ...base, id: 5, is_remote: false, city: 'New York', state: 'NY', filter_status: 'pass',
            title: 'Senior Producer, Events', location_raw: 'New York, NY; Washington, DC',
            description: 'Produce a range of live events for a national audience. Remote candidates may also be considered.' },
        { ...base, id: 6, is_remote: false, city: 'Washington', state: 'DC',
            title: 'Director of Digital Programming', location_raw: 'Washington, DC; Burbank, CA',
            description: 'Direct the newsroom. The role is hybrid, based out of either our newsroom in ' +
                'Washington DC or Los Angeles and reporting to the director. ' +
                'The anticipated weekly work schedule is five days, 2 – 10pm ET.' },
        { ...base, id: 7, is_remote: false, city: 'Washington', state: 'DC',
            title: 'Print Editor', location_raw: 'Washington, DC',
            description: 'All of your application materials, including work samples, must be uploaded to the portal. ' +
                'This position is based in our Washington, D.C., newsroom and includes some night and/or weekend work as needed. ' +
                'Interested candidates should upload a résumé and a cover letter to our jobs portal. ' +
                'Applications will be reviewed on a rolling basis until the position is filled, but those received by Dec. 13 will be prioritized. ' +
                'The cover letter should be addressed to Managing Editor Pat Smith and Features Editor Lee Brown.' },
        { ...base, id: 8, is_remote: false, city: 'New York', state: 'NY', filter_status: 'pass',
            title: 'Booking Producer', location_raw: 'New York, NY',
            description: 'Book studio guests. Comfort working at the pace and early schedule of news programming.' },
    ];
    const check = (condition, message) => { if (!condition) throw Error(message); };
    page.setDefaultTimeout(6500);
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'localhost') return route.continue();
        let body;
        if (url.pathname.endsWith('/health')) body = { status: 'healthy' };
        else if (url.pathname.endsWith('/stats')) body = {};
        else if (url.pathname.endsWith('/opportunities/feed')) {
            const status = url.searchParams.get('filter_status') || 'pass';
            body = jobs.filter(job => job.filter_status === status);
        } else if (/\/opportunities\/\d+$/.test(url.pathname)) {
            body = jobs.find(job => job.id === Number(url.pathname.split('/').pop()));
        }
        if (!body) return route.abort();
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });
    await page.addInitScript(() => localStorage.setItem('pp_guest_city', 'New York, NY'));
    const results = [];
    for (const width of [320, 1180]) {
        const mobile = width < 768;
        const feed = mobile ? '#m-feed' : '#company-list';
        const search = page.locator(mobile ? '#mobile-browse .listing-search' : '#desktop-browse .listing-search');
        const card = id => page.locator(feed + ' [data-opportunity-id="' + id + '"]');
        const visible = () => page.locator(feed + ' .pp-card-wrap').evaluateAll(cards =>
            cards.map(c => Number(c.dataset.opportunityId)).sort().join(','));
        await page.setViewportSize({ width, height: 844 });
        await page.goto(root + '?locations=extended');
        await page.waitForFunction(([s, n]) => document.querySelectorAll(s + ' .pp-card-wrap').length === n, [feed, jobs.length]);
        check(await card(1).locator('.pp-data-sal').innerText() === 'Hourly · Rate not listed', 'Missing hourly basis');
        check(await card(4).locator('.pp-data-sal').textContent() === '$42.50 per hour', 'Known rate changed');
        check(await card(2).locator('.pp-data-loc').innerText() === 'Also Los Angeles · Remote (CA)', 'Familiar office or regional tag');
        check(await card(2).locator('.pp-card-toggle').getAttribute('aria-description') ===
            'Los Angeles · New York, NY · Remote (CA)', 'Missing accessible offices');
        check(!await card(4).locator('.pp-data-loc').count(), 'Familiar office still visible');
        check(!await card(3).locator('.pp-apply-tip').count(), 'Optional application material');
        check(!await card(3).locator('.pp-data-sal:visible').count(), 'Benefits mistaken for an hourly role');
        await card(1).locator('.pp-card-toggle').click();
        check((await card(1).locator('.pp-apply-tip').innerText()).includes('Writing sample required.'), 'Sample lost');
        check((await card(1).locator('.pp-work').innerText()).includes('short notice'), 'Shift warning lost');
        await card(1).locator('.pp-card-toggle').click();
        await card(2).locator('.pp-card-toggle').click();
        const detail = await card(2).locator('.pp-card-body').innerText();
        check(detail.includes('Hollywood') && !detail.includes('vaccination'), 'Employer terms obscured duties');
        check(detail.includes('Based in Los Angeles or New York City.') && detail.includes('early mornings'), 'Office or shift missing');
        await card(2).locator('.pp-card-toggle').click();
        check(await card(5).locator('.pp-work-summary').innerText() === 'Remote considered', 'Conditional remote claim');
        check((await card(6).locator('.pp-work-summary').innerText()).includes('2 pm–10 pm ET · Hybrid'), 'Missing shift or mode');
        check(await card(8).locator('.pp-work-summary').innerText() === 'Early schedule', 'Early schedule missing');
        await card(7).locator('.pp-card-toggle').click();
        const application = await card(7).locator('.pp-apply-tip').innerText();
        check(application.includes('résumé and cover letter') && application.includes('Pat Smith') &&
            application.includes('Lee Brown') && application.includes('rolling basis') &&
            !application.includes('deadline'), 'Cover letter or priority date lost');
        check((await card(7).locator('.pp-work').innerText()).includes('Nights or weekends as needed'), 'Missing night shift');
        await card(7).locator('.pp-card-toggle').click();
        for (const [query, ids] of [
            ['hourly', '1,4'], ['weekend hourly', '1'], ['evening producer', '1'],
            ['New York editor', '2'], ['Los Angeles', '2,6'], ['New York', '2,4,5,8'], ['remote', '1,2,3,5'],
            ['hybrid', '6'], ['evening hybrid Los Angeles', '6'], ['full time', '2'], ['night editor', '2,7'],
        ]) {
            await search.fill(query);
            await page.waitForFunction(([selector, text]) => new URL(location.href).searchParams.get('q') === text &&
                document.querySelectorAll(selector + ' .pp-card-wrap').length > 0, [feed, query]);
            check(await visible() === ids, query + ' for ' + width + ' returned ' + await visible());
        }
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow');
        await search.fill('');
        await page.waitForFunction(([s, n]) => document.querySelectorAll(s + ' .pp-card-wrap').length === n, [feed, jobs.length]);
        if (mobile) await page.click('#show-filters');
        await page.selectOption(mobile ? '.m-location-select' : '#listing-location', 'remote');
        await page.waitForFunction(s => document.querySelectorAll(s + ' .pp-card-wrap').length === 3, feed);
        check(await visible() === '1,2,3', 'Conditional remote role was marked fully remote');
        await page.goto(root + '?job=2');
        await card(2).locator('.pp-data-loc').waitFor();
        check((await card(2).locator('.pp-data-loc').innerText()).includes('New York, NY'), 'Shared place is incomplete');

        const original = jobs[1];
        jobs[1] = { ...original, city: 'New York', state: 'NY', filter_status: 'pass',
            location_raw: 'New York, NY; Los Angeles, CA; Remote (CA)' };
        const director = { ...jobs[3], company_name: 'Studio', title: 'Creative Director', salary_raw: '$120,000',
            description: 'Direct original video stories for our newsroom.' };
        jobs.push({ ...director, id: 9, url: 'https://example.org/jobs/9' },
            { ...director, id: 10, url: 'https://example.org/jobs/10', city: 'Los Angeles', state: 'CA',
                location_raw: 'Los Angeles, CA', filter_status: 'exception' });
        await page.goto(root + '?locations=extended');
        await page.waitForFunction(([s, n]) => document.querySelectorAll(s + ' .pp-card-wrap').length === n, [feed, jobs.length]);
        check(await card(2).locator('.pp-data-loc').innerText() === 'Also Los Angeles, CA · Remote (CA)',
            'An updated employer address lost its remote scope or repeated a familiar city');
        check(await card(2).locator('.pp-card-toggle').getAttribute('aria-description') ===
            'New York, NY · Los Angeles, CA · Remote (CA)', 'Updated address is incomplete for screen readers');
        const chooseCity = async city => {
            if (mobile) await page.click('#show-filters');
            await page.click(mobile ? '#m-filters .city-settings' : '.listings-rail .city-settings');
            await page.fill('#work-city', city);
            await page.click('#city-form [type=submit]');
            if (mobile) await page.click('#m-filter-dialog .settings-done');
        };
        await chooseCity('Remote, CA');
        check(await card(2).locator('.pp-data-loc').innerText() === 'New York, NY · Los Angeles, CA · Remote (CA)',
            'A typed remote preference hid the regional restriction');
        await chooseCity('Los Angeles, CA');
        check(await card(2).locator('.pp-data-loc').innerText() === 'Also New York, NY · Remote (CA)',
            'A familiar second office hid the first office or remote scope');
        await chooseCity('New York, NY');
        check(await card(9).locator('.pp-data-loc').innerText() === 'New York, NY' &&
            await card(10).locator('.pp-data-loc').innerText() === 'Los Angeles, CA',
            'Two separate applications lost their distinguishing office names');
        if (mobile) {
            await card(9).locator('.pp-card-toggle').click();
            await card(9).locator('.pp-read-btn').click();
            check((await page.locator('.m-overlay-meta').innerText()).includes('New York, NY'),
                'The mobile detail view lost the distinguishing city');
            await page.keyboard.press('Escape');
            await page.waitForSelector('#m-overlay[open]', { state: 'hidden' });
        }
        await search.fill('New York Creative Director');
        await page.waitForFunction(s => document.querySelectorAll(s + ' .pp-card-wrap').length === 1, feed);
        check(await visible() === '9' && !await card(9).locator('.pp-data-loc').count(),
            'A familiar office stayed visible for a single result');
        jobs.pop();
        jobs.pop();
        const start = jobs.length;
        const editor = { ...jobs[3], company_name: 'The Weekly', title: 'Senior Editor', salary_raw: '$115,000' };
        const duties = 'Work with colleagues across the newsroom on daily and enterprise stories. '.repeat(6);
        jobs.push(
            { ...editor, id: 11, url: 'https://example.org/jobs/11',
                description: 'Join the audience engagement team and edit stories for publication. ' +
                    duties + 'Qualifications of the ideal candidate include: 7+ years of editing experience Attention to detail' },
            { ...editor, id: 12, url: 'https://example.org/jobs/12', title: 'Senior Producer, Marketing',
                description: 'Produce video campaigns. Source external vendors, from editors to animators.' },
            { ...editor, id: 13, url: 'https://example.org/jobs/13', company_name: 'Studio',
                title: 'Hybrid Senior/Line Producer', description: 'Produce a weekly news show and write scripts.' },
            { ...editor, id: 14, url: 'https://example.org/jobs/14', company_name: 'Studio',
                title: 'Managing Editor', description: 'Direct the newsroom and edit articles for publication.\n' +
                    '8+ years in digital news, editorial operations and audience development.\n' +
                    '2+ years managing people, providing day-to-day direction and supporting professional development.' },
            { ...editor, id: 15, url: 'https://example.org/jobs/15', company_name: 'Studio',
                title: 'Senior Staff Editor', description: 'Edit videos to maximize audience engagement. ' +
                    duties + 'Qualifications of a successful candidate include: 5+ years of experience preferred.' },
            { ...editor, id: 16, url: 'https://example.org/jobs/16', company_name: 'Studio',
                title: 'Producer, Audio/Video', description: 'We are seeking a skilled video producer/editor for a daily show.' },
            { ...editor, id: 17, url: 'https://example.org/jobs/17', company_name: 'Studio',
                title: 'Senior Producer, Video News', description: 'Hybrid position. Produce news stories. In line with company policy.' },
        );
        await page.goto(root + '?locations=extended');
        await page.waitForFunction(([s, n]) => document.querySelectorAll(s + ' .pp-card-wrap').length === n, [feed, jobs.length]);
        for (const [query, ids] of [
            ['The Weekly senior editor', '11'], ['Senior editor audience engagement', '11,15'],
            ['senior editor engagement audience', ''], ['Studio Hybrid Senior/Line Producer', '13'],
            ['hybrid', '17,6'], ['Hybrid Senior/Line Producer', '13'], ['line producer', '13'],
            ['remote New York editor', ''], ['remote Los Angeles editor', '2'],
            ['managing editor editorial operations', '14'],
            ['producer and editor', '16'], ['editor producer', '16'], ['video editor', '15,16'],
        ]) {
            await search.fill(query);
            await page.waitForFunction(([s, q, count]) => new URL(location.href).searchParams.get('q') === q &&
                document.querySelectorAll(s + ' .pp-card-wrap').length === count, [feed, query, ids ? ids.split(',').length : 0]);
            check(await visible() === ids, query + ' returned ' + await visible());
            if (query === 'Senior editor audience engagement') {
                check(await page.locator(feed + ' .pp-card-wrap').first().getAttribute('data-opportunity-id') === '11',
                    'An incidental mention outranked the team name');
                check((await card(11).locator('.pp-search-excerpt').innerText()).includes('audience engagement team'),
                    'The reason for the match was missing');
            }
        }
        await search.fill('');
        await page.waitForFunction(([s, n]) => document.querySelectorAll(s + ' .pp-card-wrap').length === n, [feed, jobs.length]);
        for (const id of [11, 14, 15]) await card(id).locator('.pp-card-toggle').click();
        check((await card(11).locator('.pp-bullets').innerText()).includes('Ideally, 7+ years of editing experience'),
            'The employer’s preference was lost or stated as a requirement');
        const experience = await card(14).locator('.pp-bullets').innerText();
        check(experience.includes('8+ years in digital news') && experience.includes('2+ years managing people'),
            'Editorial or management experience disappeared');
        check(!(await card(15).locator('.pp-bullets').innerText()).includes('5+ years'),
            'Preferred experience was presented as required');
        jobs.length = start;
        jobs[1] = original;
        results.push(width);
    }
    check(!errors.length, errors.join(', '));
    return { results, errors };
}
