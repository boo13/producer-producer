// A confirmed withdrawal must reach the feed, pre-existing shares and private history.
async browserPage => {
    const base = 'http://localhost:8080';
    const host = 'https://producer-producer.com';
    const errors = [];
    const assert = (condition, message) => { if (!condition) throw Error(message); };
    const nfl = {
        id: 55480, external_id: '5503765008', title: 'Cinematographer', company_name: 'National Football League',
        source: 'greenhouse', source_company: 'nflcareers', url: 'https://job-boards.greenhouse.io/nflcareers/jobs/5503765008',
        filter_status: 'pass', is_active: true, first_seen: '2026-12-19T15:39:41Z',
        source_updated_at: '2026-12-18T22:08:37Z', posted_date: '2026-12-18T22:08:37Z',
        city: 'Mount Laurel', state: 'NJ', country: 'US', is_remote: false, salary_min: 100000, salary_max: 150000,
        score: 85, description: 'Work with production teams on lighting and camera setups.',
    };
    const ae = {
        id: 50610, external_id: 'R0010949', title: 'Supervising Producer, Social & Original Video',
        company_name: 'A+E Networks', source: 'workday',
        source_company: 'https://aenetworks.wd1.myworkdayjobs.com/wday/cxs/aenetworks/AE-Careers',
        url: 'https://aenetworks.wd1.myworkdayjobs.com/AE-Careers/job/New-York/Supervising-Producer--Social---Original-Video_R0010949-3',
        filter_status: 'pass', is_active: true, first_seen: '2026-10-23T15:35:14.166882Z',
        employer_verified_at: '2026-12-27T17:18:43.704461Z', posted_date: '2026-10-22T00:00:00Z',
        city: 'New York', state: 'NY', country: 'US', is_remote: false,
        salary_min: 100000, salary_max: 117000, score: 55.0,
        description: 'Lead social video projects with a newsroom team. Work in the office three times per week.',
    };
    const disney = {
        id: 56218, external_id: '10167306', title: 'Casting Director', company_name: 'Disney',
        source: 'workday', url: 'https://join.disneycareers.com/global/en/job/10167306/Casting-Director-Project-Hire',
        filter_status: 'pass', is_active: true, first_seen: '2026-12-26T12:28:23.153884Z',
        posted_date: '2026-12-15T17:59:09Z', city: 'Los Angeles', state: 'CA', country: 'US',
        description: 'Work with other casting teams on this project.',
    };
    const remoteProduction = {
        ...disney, id: 56235, external_id: '10166212', title: 'Remote Production Support',
        url: 'https://join.disneycareers.com/global/en/job/10166212/Remote-Production-Support',
        posted_date: '2026-12-03T13:30:59Z', city: 'Bristol', state: 'CT',
        description: 'Assist live sports and studio production crews.',
    };
    // Keep the simulated renewal strictly after all four employer checks.
    const renewed = '2027-01-02';
    for (const closed of [nfl, ae, disney, remoteProduction]) {
        const page = await browserPage.context().newPage();
        const open = { ...nfl, id: 50860, title: 'Associate, Post-Production Audio Mixer', external_id: '5445002008',
            url: 'https://job-boards.greenhouse.io/nflcareers/jobs/5445002008', first_seen: new Date().toISOString() };
        const other = { ...open, id: 32910, title: closed.title, company_name: 'Studio',
            url: 'https://example.invalid/jobs/32910' };
        let current = closed, include = true, posted = '', networkError = false, detailGate;
        const records = () => [current, open, other];
        page.setDefaultTimeout(5500);
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(ids => {
            const seed = new URL(location.href).searchParams.get('seed');
            if (!seed) return;
            localStorage.clear();
            localStorage.setItem('pp_guest_savedIds', JSON.stringify(ids));
            if (seed === 'signed') {
                localStorage.setItem('pp_auth_token', 'fake-token');
                localStorage.setItem('pp_user_data', JSON.stringify({ id: 'tester', email: 'test@example.invalid' }));
            }
        }, records().map(item => item.id));
        await page.route('**/*', async route => {
            const url = new URL(route.request().url());
            if (url.origin === host) return route.fulfill({ response: await route.fetch({ url: base + url.pathname + url.search }) });
            if (url.hostname === 'fonts.googleapis.com') return route.abort();
            const respond = (data, status = 200) => route.fulfill({ status, contentType: 'application/json',
                headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(data) });
            if (route.request().method() === 'OPTIONS') return respond({});
            const path = url.pathname.replace(/^\/v1\//, '/');
            if (path === '/health') return respond({ status: 'ok' });
            if (path === '/opportunities/feed') {
                if (url.searchParams.get('window') || url.searchParams.get('filter_status') === 'exception') return respond([]);
                return respond(include ? records() : [open, other]);
            }
            if (path === '/users/me/config') return respond({ user_id: 'tester' });
            if (path === '/users/me/opportunities/statuses') return respond({ [closed.id]: 'todo', 50860: 'todo', 32910: 'todo' });
            if (path === '/users/me/opportunities') {
                return respond(records().map(job => ({ id: job.id + 1, opportunity: job, status: 'todo', score: 83 })));
            }
            const id = Number(path.split('/').pop());
            const job = records().find(item => item.id === id);
            if (path === '/opportunities/' + closed.id && detailGate) await detailGate;
            if (path === '/opportunities/' + closed.id && networkError) return respond({}, 503);
            if (path.startsWith('/opportunities/')) return respond(job || {}, job ? 200 : 404);
            if (url.hostname === 'api2.producer-producer.com' && path.startsWith('/jobs/') && job) {
                const tag = (key, text) => '<meta property="og:' + key + '" content="' + text + '">';
                const body = tag('url', url.href) + tag('site_name', 'Producer-Producer') +
                    tag('title', job.title + ' at ' + job.company_name) + (id === closed.id && posted
                        ? '<meta name="producer-producer:posted-date" content="' + posted + '">' : '');
                return route.fulfill({ status: 200, contentType: 'text/html',
                    headers: { 'access-control-allow-origin': host }, body });
            }
            return respond({}, 404);
        });
        const card = id => page.locator('.pp-card-wrap[data-opportunity-id="' + id + '"]:visible');
        const history = async seed => {
            await page.goto(host + '/?seed=' + seed);
            await card(open.id).waitFor();
            assert(await card(closed.id).count() === 0, 'Closed role returned in public browse');
            assert(await card(other.id).count() === 1, 'Different role with the same title removed');
            await page.locator('[data-status="saved"]:visible').click();
            const item = card(closed.id);
            await item.waitFor();
            await item.locator('.pp-card-toggle').click();
            await item.locator('.pp-closed-note').waitFor();
            assert(await item.locator('.pp-job-link, a[href^="https://job-boards"], a[href^="https://aenetworks"], .pp-action-apply').count() === 0,
                'Closed history entry can be sent or used to apply');
            await page.locator('.pp-share-saved:visible').click();
            await page.locator('#share-choices input').first().waitFor();
            const choices = await page.locator('#share-choices label').allTextContents();
            assert(choices.length === 2 && !choices.some(text => text.includes(closed.title + ' at ' + closed.company_name)),
                'Closed job leaked into the picker');
        };
        for (const width of [320, 1440]) {
            await page.setViewportSize({ width, height: 840 });
            include = true;
            await history('guest');
            include = false;
            await history('guest');
            include = true;
            await history('signed');
            await page.goto(host + '/?job=' + closed.id);
            await page.getByText('This job is no longer available.', { exact: true }).first().waitFor({ state: 'attached' });
            assert(await card(closed.id).count() === 0, 'Shared job link reactivated a withdrawn role');
            const recovery = page.locator('.pp-browse-all:visible');
            await page.getByText('← Browse all locations', { exact: true }).waitFor();
            await recovery.click();
            await card(open.id).waitFor();
            assert(new URL(page.url()).searchParams.get('locations') === 'extended' &&
                !new URL(page.url()).searchParams.has('job'), 'A withdrawn link sent readers to the local feed');
            await page.goBack();
            await page.getByText('← Browse all locations', { exact: true }).waitFor();
            await page.goForward();
            await card(open.id).waitFor();
            await page.goto(host + '/?job=invalid');
            await page.getByText('This job link is invalid.', { exact: true }).first().waitFor({ state: 'attached' });
            assert((await recovery.innerText()).includes('Browse all jobs'), 'An invalid link changed the browse scope');
            networkError = true;
            await page.goto(host + '/?job=' + closed.id + '&test=error');
            await page.locator('.listing-retry:visible').waitFor();
            assert((await page.locator('.listing-retry:visible').evaluate(b => b.parentNode.innerText)).includes('Could not load this job.'), 'Missing error notice');
            assert((await recovery.innerText()).includes('Browse all jobs'), 'A failed request was treated as a withdrawal');
            networkError = false;
            await page.goto(host + '/jobs/shortlist/#jobs=' + closed.id + ',50860');
            await page.locator('#jobs a').first().waitFor();
            await page.locator('#jobs [data-unavailable]').waitFor();
            assert(await page.locator('#jobs a').count() === 1 && await page.locator('#jobs a').getAttribute('href') === '/?job=50860',
                'Wrong job in the public shortlist');
            assert((await page.locator('#jobs').innerText()).includes('This job is no longer available.'), 'No closure notice');
        }
        for (const fields of [
            { source_updated_at: renewed + 'T06:00:00Z' }, { employer_verified_at: renewed + 'T06:00:00Z' },
            { url: 'https://example.invalid/jobs/alternate' }, { external_id: 'other-requisition' },
            { posted_date: renewed + 'T00:00:00Z' },
        ]) {
            current = { ...closed, ...fields };
            await page.goto(host + '/?job=' + closed.id);
            await card(closed.id).waitFor();
            await page.goto(host + '/jobs/shortlist/#jobs=' + closed.id + ',50860');
            await page.locator('#jobs a').nth(1).waitFor();
        }
        // A feed edit without a new employer signal cannot reopen a closed job.
        current = { ...closed, updated_at: renewed + 'T15:00:00Z', score: 100 };
        posted = '2026-12-20';
        // Force the other, live listing to arrive first. Its link proves
        // nothing about the separate employer check on the withdrawn job.
        let release;
        detailGate = new Promise(resolve => { release = resolve; });
        try {
            await page.reload();
            await page.locator('#jobs a[href="/?job=50860"]').waitFor();
            assert(!await page.locator('#jobs a[href="/?job=' + closed.id + '"]').count(), 'Unverified job became clickable');
        } finally {
            release();
            detailGate = null;
        }
        const result = page.locator('#jobs [data-unavailable]');
        await result.waitFor();
        assert((await result.innerText()).includes('This job is no longer available.') && await page.locator('#jobs a').count() === 1,
            'An old preview or reranking cleared the closure');
        current = closed;
        networkError = true;
        await page.reload();
        await page.locator('#jobs a').first().waitFor();
        await page.getByRole('button', { name: 'Retry job ' + closed.id }).waitFor();
        assert(!(await page.locator('#jobs').innerText()).includes('This job is no longer available.'),
            'A temporary detail failure was shown as a withdrawal');
        networkError = false;
        posted = renewed;
        await page.reload();
        await page.locator('#jobs a').nth(1).waitFor();
        assert(errors.length === 0, errors.join(' / '));
        await page.close();
    }
    return 'Withdrawn posting, signed and guest history, public shortlists and newer employer evidence';
}
