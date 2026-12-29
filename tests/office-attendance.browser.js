// A familiar city can disappear from the feed. Required attendance must stay visible.
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const required = 'This role is based in New York City and will require attendance in our New York office.';
    const jobs = [
        { description: required, expected: 'Office attendance required' },
        { description: 'This job is based in New York and will require attendance in the New York City office.',
            expected: 'Office attendance required' },
        { description: 'Studio adheres to an onsite work model.', expected: 'On-site' },
        { description: 'In-office position.', expected: 'On-site' },
        { description: required + ' This role is fully remote.', is_remote: true },
        { description: 'A partner adheres to an onsite work model.' },
        { description: 'This role is based in New York City and will require attendance in our Boston office.' },
        { description: required + ' Attendance is optional.' },
        { description: required, location_raw: 'New York, NY; Washington, DC' },
        { description: required + ' This role requires three days a week in the office.', expected: '3 days/week in office',
            detail: 'three days a week in the office' },
        { description: 'This position is based in Los Angeles and will require attendance in our Los Angeles office.',
            city: 'Los Angeles', state: 'CA', location_raw: 'Los Angeles, CA', expected: 'Office attendance required' },
        { description: 'In-office position. Remote candidates may also be considered.' },
    ].map((job, i) => ({
        id: i + 1, title: 'Producer ' + (i + 1), company_name: 'Studio', url: 'https://example.invalid/' + (i + 1),
        city: 'New York', state: 'NY', location_raw: 'New York, NY', country: 'US', is_remote: false,
        score: 85, source: 'workday', filter_status: 'pass', is_active: true,
        first_seen: new Date().toISOString(), ...job,
    }));
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
        window.sent = [];
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: data => window.sent.push(data) });
    });
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        if (url.pathname.endsWith('/health')) return route.fulfill({ json: { status: 'ok' } });
        if (url.pathname.endsWith('/opportunities/feed')) {
            const status = url.searchParams.get('filter_status') || 'pass';
            return route.fulfill({ json: jobs.filter(job => job.filter_status === status) });
        }
        const id = url.pathname.match(/\/opportunities\/(\d+)$/)?.[1];
        if (id) return route.fulfill({ json: jobs[Number(id) - 1] });
        return route.abort();
    });
    const shares = new Map();
    let checks = 0;
    for (const width of [320, 390, 768, 1440]) {
        const home = width === 320 || width === 768 ? 'New York, NY' : 'Los Angeles, CA';
        const root = width < 768 ? '#m-feed' : '#company-list';
        await page.setViewportSize({ width, height: 800 });
        await page.goto(origin + '/');
        await page.evaluate(city => localStorage.setItem('pp_guest_city', city), home);
        await page.reload();
        const card = id => page.locator(root + ' [data-opportunity-id="' + id + '"]');
        await card(1).waitFor();
        for (const job of jobs) {
            const row = card(job.id);
            const summary = (await row.locator('.pp-work-summary:visible').allInnerTexts()).join(' ');
            if (job.id === 12) {
                check(summary.includes('Remote considered'), 'Lost remote option ' + summary);
                continue;
            }
            check(job.expected ? summary.includes(job.expected) : !/Office attendance required|On-site/.test(summary),
                width + ' #' + job.id + ' wrong summary ' + summary);
            if (!job.expected) continue;
            const location = job.city + ', ' + job.state;
            const places = (await row.locator('.pp-data-loc:visible').allInnerTexts()).join(' ');
            check(places.includes(location) === (home !== location), 'Incorrect office suppression ' + width + ' #' + job.id + ' ' + places);
            await row.locator('.pp-card-toggle').click();
            const notes = (await row.locator('.pp-work:visible').allInnerTexts()).join(' ');
            const detail = job.detail || job.expected;
            check(notes.includes(detail) && notes.split(detail).length === 2, 'Lost or repeated requirement ' + notes);
            check(!await row.locator('.pp-work-summary:visible').count(), 'Repeated workplace in expanded card');
            await row.locator('.pp-job-link').click();
            const data = await page.evaluate(() => window.sent.at(-1));
            check(data.text.includes(location) && data.text.includes(job.expected), 'Incomplete share ' + data.text);
            check(!shares.has(job.id) || shares.get(job.id) === data.text, 'A preference changed the shared wording');
            shares.set(job.id, data.text);
            checks++;
            await row.locator('.pp-card-toggle').click();
        }
        await page.goto(origin + '/?job=1');
        await card(1).waitFor();
        check((await card(1).locator('.pp-data-loc').innerText()).includes('New York, NY'), 'Hidden recipient location');
        check((await card(1).locator('.pp-work').innerText()).includes('Office attendance required'), 'Missing recipient requirement');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width);
    }
    check(!errors.length, errors.join(' / '));
    return { checks, widths: 4, controls: jobs.length, errors };
}
