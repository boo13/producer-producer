// Run with playwright-cli run-code --filename tests/employer-workplace.browser.js
// The public search markup says TELECOMMUTE while the employer detail says Hybrid Position.
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    const check = (ok, message) => { if (!ok) throw Error(message); };
    page.setDefaultTimeout(5400);
    page.on('pageerror', e => errors.push(e.message));
    const role = {
        id: 56633, external_id: 'Req39906', title: 'Part time traffic producer/anchor',
        source: 'workday', company_name: 'iHeartMedia', is_remote: true,
        source_company: 'https://iheartmedia.wd5.myworkdayjobs.com/wday/cxs/iheartmedia/External_iHM',
        url: 'https://iheartmedia.wd5.myworkdayjobs.com/External_iHM/job/Charlotte-NC/Part-time-traffic-producer-anchor_Req39906-3',
        city: 'Charlotte', state: 'NC', country: 'US', location_raw: 'Charlotte, NC, United States of America',
        posted_date: '2026-12-22T00:00:00Z', source_updated_at: null, employer_verified_at: null,
        first_seen: '2026-12-26T14:21:32Z', is_active: true, filter_status: 'exception',
        description: 'Produce breaking traffic reports, tell stories and work with the morning news team.',
        score: 88, match_reasons: ['The employer lists a remote work option.'],
    };
    const remote = { ...role, id: 66359, external_id: 'Other', filter_status: 'pass', company_name: 'Newsroom',
        title: 'Video Producer', source: 'greenhouse', source_company: 'studio', url: 'https://example.invalid/jobs/66359',
        location_raw: 'Remote, US', city: null, state: null };
    const checked = Date.parse('2026-12-29T15:38:18Z');
    const current = checked + 1000;
    let job = { ...role }, include = true;
    await page.addInitScript(when => {
        localStorage.clear();
        localStorage.setItem('pp_guest_city', 'Charlotte, NC');
        Date.now = () => when;
    }, current);
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const reply = (data, type = 'application/json') => route.fulfill({
            contentType: type, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
            body: typeof data === 'string' ? data : JSON.stringify(data),
        });
        if (route.request().method() === 'OPTIONS') return reply({});
        if (url.pathname.endsWith('/health')) return reply({status:'ok'});
        if (url.pathname.endsWith('/opportunities/feed')) {
            if (url.searchParams.has('window')) return reply([]);
            return reply(url.searchParams.get('filter_status') === 'exception' ? (include ? [job] : []) : [remote]);
        }
        const id = url.pathname.match(/\/opportunities\/(\d+)$/)?.[1];
        if (id) return reply(Number(id) === role.id ? job : remote);
        const share = url.pathname.match(/^\/jobs\/(\d+)$/)?.[1];
        if (share) {
            const target = Number(share) === role.id ? job : remote;
            return reply('<meta property="og:site_name" content="Producer-Producer">' +
                '<meta property="og:title" content="' + target.title + ' at ' + target.company_name + '">' +
                '<meta property="og:url" content="https://api2.producer-producer.com/jobs/' + share + '">' +
                '<meta property="og:description" content="Remote · Check location requirements">', 'text/html');
        }
        return route.abort();
    });
    for (const width of [375, 1320]) {
        await page.setViewportSize({width, height: 820});
        const root = width < 700 ? '#m-feed' : '#company-list';
        const card = id => page.locator(root + ' [data-opportunity-id="' + id + '"]');
        const target = card(role.id);
        const checkEmployer = async message => {
            await target.waitFor();
            const summary = (await target.locator('.pp-work-summary:visible').allInnerTexts()).join(' ');
            const visible = await target.innerText();
            check(/\bHybrid\b/i.test(summary || visible) && !/remote|88\/100/i.test(visible), message + ' ' + width + ' ' + visible.slice(0,230));
        };
        include = true;
        await page.goto(origin + '/?locations=extended&q=hybrid+producer');
        await checkEmployer('No confirmed hybrid match');
        check(!(await target.locator('.pp-data-loc:visible').allInnerTexts()).join(' ').includes('Charlotte'),
            'The local city was repeated on the card');
        check(!await card(remote.id).count(), 'The remote-only job appeared as hybrid');
        await page.goto(origin + '/?locations=extended&q=remote+producer');
        await card(remote.id).waitFor();
        check(!await target.count(), 'Stale work-from-home promise in search');
        await page.goto(origin + '/?locations=remote');
        await card(remote.id).waitFor();
        check(!await target.count(), 'Role still appears inside the remote-only filter');
        include = false;
        await page.goto(origin + '/?job=' + role.id);
        await checkEmployer('A direct job link kept the wrong status');
        check((await target.innerText()).includes('Charlotte, NC'), 'A shared card lost the city');
        await page.goto(origin + '/jobs/shortlist/#jobs=' + role.id + ',' + remote.id);
        await page.locator('#jobs a').nth(1).waitFor();
        const list = await page.locator('#jobs').innerText();
        check(list.includes('Charlotte, NC · Hybrid') && (list.match(/Remote/g) || []).length === 1,
            'Shared preview repeated stale search data ' + list);
        check((await page.locator('#jobs a').first().getAttribute('href')) === '/?job=' + role.id,
            'Rechecking a preview changed the link');
    }
    const checks = await page.evaluate(({ role, checked }) => {
        const proof = window.ppAvailability;
        const original = Date.now;
        const resolve = (patch, now = checked + 1000) => {
            Date.now = () => now;
            try { return proof.employerWorkplace({ ...role, ...patch }, Date.parse); }
            finally { Date.now = original; }
        };
        const cases = [
            { employer_verified_at: '2026-12-29T15:39:01Z' }, { source_updated_at: '2026-12-29T15:40:00Z' },
            { posted_date: '2026-12-23T00:00:00Z' }, { company_name: 'Other' }, { country: 'CA' },
            { title: 'New producer' }, { url: role.url + '/apply' }, { city: 'New York' }, { state: 'CA' },
            { source: 'other' }, { source_company: role.source_company + '2' }, { id: role.id + 1 },
            { external_id: 'NewReq' }, { is_remote: false }, { is_active: false }, { workplace_confirmed: true },
        ];
        return {
            identity: cases.filter(test => resolve(test)).length,
            clock: [checked - 1, checked, checked + 172800000 - 1, checked + 172800000].map(now => resolve({}, now)),
        };
    }, {role,checked});
    check(!checks.identity && checks.clock.join() === ',hybrid,hybrid,conflict', 'Proof escaped its term or identity');
    check(!errors.length, errors.join(' | '));
    return 'Hybrid evidence in location and text search, two screen widths, direct links, shared lists and expiration';
}
