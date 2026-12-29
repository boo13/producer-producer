// Run with playwright-cli run-code --filename tests/annual-pay-units.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    const check = (ok, msg) => { if (!ok) throw new Error(msg); };
    page.on('pageerror', error => errors.push(error.message));
    const sample = {
        title: 'Video Producer', company_name: 'Broadcast', source: 'workday', score: 85,
        city: 'Burbank', state: 'CA', location_raw: 'Burbank, CA', country: 'US',
        filter_status: 'pass', is_active: true, is_remote: false,
        first_seen: new Date(Date.now() - 172800000).toISOString(), posted_date: new Date(Date.now() - 172800000).toISOString(),
        salary_min: 105000, salary_max: 122000, salary_raw: '$105,000 – $122,000',
    };
    const displayed = '$105k–$122k';
    const cases = [
        ['Annual base pay range for this role is between: $105,000—$122,000 USD.', true],
        ['Hiring range: $105,000 to $122,000 per year.', true],
        ['In San Francisco - Annually $105,000—$122,000 USD.', true],
        ['The position may receive annual bonuses. Pay is $105,000–$122,000.', false],
        ['A production budget of $105,000–$122,000 per year.', false],
        ['Benefit: $105,000–$122,000 per year.', false],
        ['Salary range: $105,000–$122,000 monthly.', false],
        ['Annual salary range: $105,000–$122,000 per project.', false],
        ['Annual salary range: $105,000–$122,000 CAD.', false],
        ['Annual salary range: C$105,000–$122,000.', false],
        ['Annual salary range: $105,000–$120,000.', false],
        ['Annual salary range: $105,000–$122,000.45.', false],
        ['Annual salary range: $105,000–$122,000,000.', false],
        ['Annual salary range: $105,000–$122,000k.', false],
        ['Work with the daily news team.', true, { salary_raw: '105000 - 122000 USD (YEARLY)' }],
        ['Salary is $105,000–$122,000 annually.', false, { salary_raw: '$105,000 - $122,000 per month' }],
        ['Annual salary range: $105,000–$122,000.', false, { salary_raw: '$100,000 - $112,000 (YEARLY)' }],
        ['Annual pay: $105,000–$122,000.', true, { pay_scope: 'Local range applies' }],
        ['Annual pay range: $104,999.45–$122,000.27.', true, {
            salary_min: 104999, salary_raw: '$104,999.45 - $122,000.27 USD',
        }],
    ];
    const jobs = cases.map(([description, , change = {}], index) => ({
        ...sample, description, ...change, id: index + 1, url: 'https://example.com/jobs/' + index,
    }));
    await page.addInitScript(() => {
        window.sent = [];
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: data => window.sent.push(data) });
    });
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json((url.searchParams.get('filter_status') || 'pass') === 'pass' ? jobs : []);
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    for (const width of [1320, 320]) {
        const root = width < 600 ? '#m-feed' : '#company-list';
        const card = id => page.locator(root + ' [data-opportunity-id="' + id + '"]');
        await page.setViewportSize({ width, height: 840 });
        await page.goto(origin + '/');
        await card(1).waitFor();
        for (let i = 0; i < cases.length; i++) {
            const salary = card(i + 1).locator('.pp-data-sal');
            const text = await salary.textContent();
            check((text.match(/\/yr/g) || []).length === Number(cases[i][1]), [width, i + 1, text].join(' '));
            if (i === 0) check(text === displayed + '/yr', 'Annual range changed amount');
            if (i === 16 || i === 3) check(text === displayed, 'Invalid range or bonus changed salary');
            if (i === 17) check(text === displayed + '/yr · Local range applies', 'Local range lost');
            if (i === 18) check(text === '$104,999.45 - $122,000.27 USD/yr', 'Decimal quote lost');
            check(await card(i + 1).evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Overflow ' + (i + 1));
        }
        await card(1).locator('.pp-card-toggle').click();
        await card(1).locator('.pp-job-link').click();
        const sent = await page.evaluate(() => window.sent.at(-1));
        check(sent.text.includes(displayed + '/yr'), 'Copied text lost pay period');
        await page.goto(origin + '/?job=1');
        await card(1).locator('.pp-data-sal').waitFor();
        check(await card(1).locator('.pp-data-sal').textContent() === displayed + '/yr', 'Shared result lost period');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Shared page exceeds screen');
    }
    check(!errors.length, errors.join(' / '));
    return {widths: 2, payExamples: cases.length, errors};
}
