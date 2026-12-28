// Exercise the same work requirements in a personal feed, on a public link and in a share.
async page => {
    const local = 'http://localhost:8080';
    const origin = 'https://producer-producer.com';
    const preview = 'https://api2.producer-producer.com/jobs/';
    const jobs = [
        { source: 'successfactors', title: 'Line Producer',
            description: 'Must be available to work all shifts — early morning, dayside, nights, weekends and holidays.\n' +
                'This position is based in New York and requires working in-person at the CBS Broadcast Center.' },
        { source: 'greenhouse', title: 'Deputy Editor of Live Journalism', location_raw: 'Washington DC or New York',
            description: 'This position is based out of Washington, DC (preference) or New York, NY.' },
        { source: 'workday', city: 'Washington', state: 'DC', title: 'Digital Programming Director',
            location_raw: 'Washington, District of Columbia, United States of America; Burbank, California, United States of America',
            description: 'The role is hybrid, based out of either our newsroom in Washington DC or Los Angeles and reporting into the VP, Digital Programming. ' +
                'The anticipated weekly work schedule is five days, 2 – 10pm ET.' },
        { source: 'greenhouse', city: 'Washington', state: 'DC', title: 'Producer, International Operations',
            location_raw: 'Washington, District of Columbia, United States',
            description: '- Travels on international assignments to support and/or coordinate and/or train reporting teams\n' +
                '- SAG-AFTRA Hybrid Permitted: This is a hybrid permitted role. ' +
                'The employee will be required to be in the office at the Washington, D.C. location at least 2-3 days a week. ' +
                'The employee must also reside in Washington, D.C. / Maryland / Virginia.' },
        { source: 'workday', title: 'Senior Producer, Events', location_raw: 'New York, NY; Washington, DC',
            description: 'Produce live events.\nRemote candidates may also be considered.' },
        { source: 'smartrecruiters', city: 'Universal City', state: 'CA', title: 'Reporter/Producer',
            location_raw: 'Universal City, CALIFORNIA, us',
            description: 'Required On-Site: This position is required to be performed full-time from an NBCUniversal-designated worksite in Los Angeles, CA.' },
        { source: 'greenhouse', city: null, state: null, is_remote: true, location_raw: 'US - United States',
            title: 'Senior Producer', description: 'Lead game development for mobile games.\n' +
                'The team is based in the U.S. remotely or from our Culver City hub.' },
        { source: 'greenhouse', city: null, state: null, is_remote: true, location_raw: 'US - United States',
            title: 'Producer', description: 'Manage game systems for mobile games.\n' +
                'This role can be remote in the US or hybrid in Culver City, LA.' },
        { source: 'greenhouse', title: 'Assistant Editor, Data Journalism', location_raw: 'New York, NY; Washington, DC',
            description: 'We have a preference for candidates who will work in New York City, with a secondary preference for Washington, DC. ' +
                'This is an in-office position and includes regular attendance in the office four days a week.' },
        { source: 'greenhouse', title: 'Senior Editor and Vice President, Audience and Marketing',
            city: 'New York City', state: null, location_raw: 'New York City, United States',
            description: 'Candidates located in or willing to relocate to the New York metro area are preferred, with an expectation for in-office work at least two days a week. ' +
                'Monthly travel will be required for candidates based outside of New York.' },
    ].map((row, i) => ({
        id: i + 1, url: 'https://example.com/jobs/' + (i + 1), company_name: 'Studio ' + (i + 1),
        city: 'New York', state: 'NY', location_raw: 'New York, NY', country: 'US', is_remote: false,
        score: 80, filter_status: 'pass', is_active: true, posted_date: '2026-12-12T00:00:00Z',
        first_seen: '2026-12-13T00:00:00Z', ...row,
    }));
    const cases = [
        [['CBS Broadcast Center', 'all shifts'], ['New York, NY', 'In person at the CBS Broadcast Center']],
        [['Washington, DC preferred.'], ['New York, NY', 'Washington, DC (preferred)']],
        [['Los Angeles newsroom option', '2 pm–10 pm ET'], ['Burbank, CA', 'Washington, DC', 'Los Angeles newsroom option']],
        [['Must live in', 'In the office at least 2-3 days a week.', 'International travel'], ['Washington, DC']],
        [['Remote candidates may also be considered.'], ['New York, NY', 'Washington, DC', 'Remote candidates may also be considered']],
        [['Full-time on-site in Los Angeles, CA.'], ['Universal City, CA', 'Full-time on-site in Los Angeles, CA']],
        [['Culver City hub available.'], ['Remote (US)', 'Culver City hub available', 'Game development']],
        [['Hybrid in Culver City.'], ['Remote (US)', 'Hybrid in Culver City', 'Game development']],
        [['secondary preference for Washington, DC'], ['New York, NY (preferred)', 'Washington, DC', '4 days/week in office']],
        [['Monthly travel will be required'], ['New York City preferred', 'Monthly travel required if based outside New York']],
    ];
    const errors = [];
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
        window.sent = [];
        Object.defineProperty(navigator, 'share', { configurable: true, value: async data => window.sent.push(data) });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    });
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) {
            const response = await route.fetch({ url: local + url.pathname + url.search, maxRedirects: 0 });
            return route.fulfill({ response });
        }
        const json = body => route.fulfill({
            contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body),
        });
        if (route.request().method() === 'OPTIONS') return json({});
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json(jobs);
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    const sent = new Map();
    for (const width of [320, 390, 768, 1260]) {
        const mobile = width < 768;
        const nearNY = width === 320 || width === 768;
        const root = mobile ? '#m-feed' : '#company-list';
        await page.setViewportSize({ width, height: 800 });
        await page.goto(origin + '/');
        await page.evaluate(city => localStorage.setItem('pp_guest_city', city), nearNY ? 'New York, NY' : 'Culver City, CA');
        await page.reload();
        for (const direct of [false, true]) {
            for (const job of jobs) {
                const id = job.id;
                if (direct) await page.goto(origin + '/?job=' + id);
                const item = page.locator(root + ' .pp-card-wrap[data-opportunity-id="' + id + '"]');
                const opener = item.locator('.pp-card-toggle');
                await opener.waitFor();
                if (await opener.getAttribute('aria-expanded') !== 'true') await opener.click();
                const work = (await item.locator('.pp-work').allInnerTexts()).join(' ');
                let [notes, shares] = cases[id - 1];
                if (!direct && !nearNY && (id === 7 || id === 8)) notes = [id === 7 ? 'Office option.' : 'Hybrid option.'];
                if (direct && [2, 9, 10].includes(id)) {
                    const place = await item.locator('.pp-data-loc').innerText();
                    check(place.includes('preferred'), 'Missing preferred city ' + id);
                    check(!/preferred|preference|monthly travel/i.test(work), 'Repeated location advice ' + id);
                    if (id === 10) {
                        check(place.includes('Monthly travel required if based outside New York'), 'Missing travel condition');
                        check(work.includes('At least 2 office days a week expected'), 'Missing office requirement');
                    }
                    notes = [];
                }
                check(notes.every(note => work.includes(note)), width + ' job ' + id + ' workplace ' + work);
                if (id === 1) {
                    const text = await item.innerText();
                    check(text.includes('New York, NY') === (direct || !nearNY), 'Home city leaked or missing');
                    if (!direct) check((await item.locator('.pp-data-grid').textContent()).includes('In person at the CBS Broadcast Center'), 'Missing studio');
                }
                if (id === 4) check(!work.includes('The employee will be required'), 'Verbose schedule');
                const link = item.locator('.pp-job-link');
                check(await link.getAttribute('href') === preview + id, 'Incorrect preview link');
                check(await item.locator('.pp-action-link').getAttribute('href') === job.url, 'Incorrect employer link');
                await link.click();
                const data = await page.evaluate(() => window.sent.at(-1));
                check(data.url === preview + id && shares.every(note => data.text.includes(note)), 'Incomplete share ' + id + ' ' + data.text);
                if (sent.has(id)) check(sent.get(id) === data.text, 'Personal preference changed a share ' + id);
                sent.set(id, data.text);
                if (mobile) {
                    await item.locator('.pp-read-btn').click();
                    const body = page.locator('.m-overlay-body');
                    check((await body.locator('.pp-work').allInnerTexts()).join(' ') === work, 'Workplace lost in full text');
                    check(await body.locator('.m-overlay-apply').getAttribute('href') === job.url, 'Wrong mobile application link');
                    check(await body.evaluate(n => n.scrollWidth <= n.clientWidth + 1), 'Overflow in full text');
                    await page.locator('.m-overlay-back').click();
                }
                check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Page overflow');
            }
        }
    }
    check(!errors.length, JSON.stringify(errors));
    return 'Workplace details and consistent shares for ten jobs at four widths';
}
