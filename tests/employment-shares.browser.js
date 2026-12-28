// Employment terms should survive sharing without turning attendance into a job type.
async page => {
    const origin = 'https://producer-producer.com';
    const local = 'http://localhost:8080';
    const preview = 'https://api2.producer-producer.com/jobs/';
    const jobs = [
        ['Producer', 'Full-time position.\nThis role follows a hybrid work schedule, with four days per week in the office.',
            ['Full-time', '4 days/week in office']],
        ['Producer', 'Required On-Site: This position is required to be performed full-time from an NBCUniversal-designated worksite.',
            ['On-site']],
        ['Producer - Temp', 'Full-time position.\nOn-site position.\nMust be able to work nights, weekends and holidays.',
            ['Full-time', 'On-site']],
        ['Digital Producer - As Needed', 'Part-time position.\nAn As-Needed employee is hired to work on a daily basis with no requirement for a regular schedule.',
            ['Part-time', 'No regular schedule']],
        ['Associate Producer (Temp)', 'This is a non-staff, fixed term position without benefits based in New York, NY.',
            ['Fixed term', 'Non-staff', 'No benefits']],
        ['Casting Director', 'This is a temporary project hire with no guarantee of permanent placement.',
            ['Temporary project']],
        ['Audio Mixer', 'This role compensates at $53 to $63 per hour for this long term, benefited contract engagement.\n' +
            'Standard schedule averages 40 hours per week.', ['Contract', 'Average 40 hours/week']],
        ['News Producer', 'A part-time schedule is preferred. Applicants must be authorized to work in the US on a full-time basis.', []],
        ['Editor', 'This position is full-time and could include some nights, weekends, and holidays.', ['Full-time']],
        ['Producer', 'Full-time position.\nPart-time position.', []],
        ['Part time traffic producer', 'Part-time position.\nWork with the news desk.', []],
        ['Producer', 'Hybrid 3x a week- (New York, NY) In-office Expectations: This position is hybrid in-office, with the ability to work remotely for up to 2 days per week.',
            ['Hybrid']],
    ].map(([title, description, required], i) => ({
        id: i + 1, title, description, required, company_name: 'Studio ' + (i + 1), source: 'workday',
        url: 'https://example.com/jobs/' + (i + 1), city: 'New York', state: 'NY', country: 'US',
        location_raw: 'New York, NY', is_remote: false, is_active: true, filter_status: 'pass',
        posted_date: new Date().toISOString(), first_seen: new Date().toISOString(), score: 80,
        salary_raw: i === 6 ? '$53 - $63 USD per hour' : '$105,000 - $120,000',
    }));
    const errors = [];
    const check = (pass, why) => { if (!pass) throw Error(why); };
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.post = data; } });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    });
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) {
            return route.fulfill({ response: await route.fetch({ url: local + url.pathname + url.search, maxRedirects: 0 }) });
        }
        const json = body => route.fulfill({ contentType: 'application/json',
            headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
        if (route.request().method() === 'OPTIONS') return json({});
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json(jobs);
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    const messages = new Map();
    let opened = 0;
    for (const width of [320, 390, 780, 1280]) {
        const root = width < 768 ? '#m-feed' : '#company-list';
        await page.setViewportSize({ width, height: 800 });
        for (const job of jobs) {
            await page.goto(origin + '/?job=' + job.id);
            const item = page.locator(root + ' .pp-card-wrap[data-opportunity-id="' + job.id + '"]');
            const toggle = item.locator('.pp-card-toggle');
            await toggle.waitFor();
            check(await toggle.getAttribute('aria-expanded') === 'true', 'Unopened share ' + job.id);
            check(await item.locator('.pp-action-link').getAttribute('href') === job.url, 'Wrong posting');
            const share = item.locator('.pp-job-link');
            await share.click();
            const data = await page.evaluate(() => window.post);
            check(data?.url === preview + job.id && data.text.includes('New York, NY'), 'Missing link or office');
            const terms = data.text.split(' · ');
            check(job.required.every(t => terms.includes(t)), 'Missing term ' + job.id + ' ' + data.text);
            for (const label of ['Full-time', 'Part-time']) {
                check(terms.filter(x => x === label).length === Number(job.required.includes(label)), 'Unclear term ' + data.text);
                check((data.text.match(new RegExp(label.replace('-', '[- ]'), 'gi')) || []).length <= 1, 'Repeated term ' + data.text);
            }
            const visible = await item.innerText();
            if (job.required.includes('Full-time')) {
                check((visible.match(/Full-time/gi) || []).length === 1, 'Missing or repeated employment ' + visible);
            }
            if (job.id === 2) check(visible.includes('Full-time on-site'), 'Missing on-site requirement');
            if (messages.has(job.id)) check(messages.get(job.id) === data.text, 'Different message at width ' + width);
            messages.set(job.id, data.text);
            check(await item.evaluate(node => node.scrollWidth <= node.clientWidth + 1 &&
                document.documentElement.scrollWidth <= window.innerWidth + 1), 'Overflow ' + job.id + ' at ' + width);
            opened++;
        }
    }
    check(!errors.length, JSON.stringify(errors));
    return { opened, messages: messages.size, errors };
}
