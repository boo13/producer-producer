// Public ATS checks must distinguish the right repost, a sibling and an
// unverified link. Exercise the same IDs through a share, a guest save and a signed-in list.
async browserPage => {
    const base = 'http://localhost:8080';
    const host = 'https://producer-producer.com';
    const errors = [];
    const assert = (condition, message) => { if (!condition) throw Error(message); };
    const fixtures = [
        {
            "id": 56554,
            "external_id": "R-98735",
            "title": "Sr Digital Producer, Global Jordan Digital Creative Production",
            "company_name": "Nike",
            "source": "workday",
            "source_company": "https://nike.wd1.myworkdayjobs.com/wday/cxs/nike/nke",
            "url": "https://careers.nike.com/sr-digital-producer-global-jordan-digital-creative-production/job/R-98735",
            "filter_status": "exception",
            "first_seen": "2026-12-26T14:19:57.471886Z",
            "posted_date": "2026-12-18T16:12:40.461306Z",
            "is_active": true,
            "city": "Beaverton",
            "state": "OR",
            "country": "US",
            "is_remote": false
        },
        {
            "id": 55505,
            "external_id": "744000167959129",
            "title": "Producer, TODAY",
            "company_name": "NBCUniversal",
            "source": "smartrecruiters",
            "source_company": "NBCUniversal3",
            "url": "https://jobs.smartrecruiters.com/NBCUniversal3/744000167959129-producer-today?oga=true",
            "filter_status": "exception",
            "first_seen": "2026-12-19T15:39:46.607697Z",
            "posted_date": "2026-12-18T20:22:47.692000Z",
            "is_active": true,
            "city": "Universal City",
            "state": "CA",
            "country": "US",
            "is_remote": false
        },
        {
            "id": 56796,
            "external_id": "744000169543909",
            "title": "Producer, TODAY (Nightside)",
            "company_name": "NBCUniversal",
            "source": "smartrecruiters",
            "source_company": "NBCUniversal3",
            "url": "https://jobs.smartrecruiters.com/NBCUniversal3/744000169543909-producer-today-nightside-?oga=true",
            "filter_status": "exception",
            "first_seen": "2027-01-01T13:31:49.064629Z",
            "posted_date": "2026-12-31T19:45:42.630000Z",
            "is_active": true,
            "city": "Universal City",
            "state": "CA",
            "country": "US",
            "is_remote": false
        },
        {
            "id": 56797,
            "external_id": "744000169543470",
            "title": "Producer, TODAY (Dayside)",
            "company_name": "NBCUniversal",
            "source": "smartrecruiters",
            "source_company": "NBCUniversal3",
            "url": "https://jobs.smartrecruiters.com/NBCUniversal3/744000169543470-producer-today-dayside-?oga=true",
            "filter_status": "exception",
            "first_seen": "2027-01-01T13:31:49.064629Z",
            "posted_date": "2026-12-31T19:43:28.283000Z",
            "is_active": true,
            "city": "Universal City",
            "state": "CA",
            "country": "US",
            "is_remote": false
        }
    ];
    const [missing, old, reissue, sibling] = fixtures.map(row => ({
        ...row, description: 'Plan an interview, edit a news segment and direct a field crew.',
    }));
    // Do not let these fixture dates outlive the exercise.
    const clock = Date.parse('2027-01-01T14:03:00Z');
    for (const width of [320, 390, 1180]) {
        const page = await browserPage.context().newPage();
        await page.setViewportSize({ width, height: 780 });
        const jobs = [missing, old, reissue, sibling];
        page.setDefaultTimeout(5400);
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(({ clock, ids }) => {
            Date.now = () => clock;
            const seed = new URL(location.href).searchParams.get('seed');
            if (!seed) return;
            localStorage.clear();
            localStorage.setItem('pp_guest_savedIds', JSON.stringify(ids));
            if (seed === 'signed') {
                localStorage.setItem('pp_auth_token', 'fake-token');
                localStorage.setItem('pp_user_data', JSON.stringify({ id: 'tester', email: 'test@example.invalid' }));
            }
        }, { clock, ids: [missing.id, old.id] });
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
                return respond(jobs);
            }
            if (path === '/users/me/config') return respond({ user_id: 'tester' });
            if (path === '/users/me/opportunities/statuses') return respond({ [old.id]: 'todo', [missing.id]: 'todo' });
            if (path === '/users/me/opportunities') {
                return respond([old, missing].map(job => ({ id: job.id + 1, opportunity: job, status: 'todo', score: 83 })));
            }
            const id = Number(path.split('/').pop());
            const job = jobs.find(item => item.id === id);
            if (path.startsWith('/opportunities/')) return respond(job || {}, job ? 200 : 404);
            if (url.hostname === 'api2.producer-producer.com' && path.startsWith('/jobs/') && job) {
                const tag = (key, text) => '<meta property="og:' + key + '" content="' + text + '">';
                const body = tag('url', url.href) + tag('site_name', 'Producer-Producer') +
                    tag('title', job.title + ' at ' + job.company_name);
                return route.fulfill({ status: 200, contentType: 'text/html',
                    headers: { 'access-control-allow-origin': host }, body });
            }
            return respond({}, 404);
        });
        const feed = page.locator('.pp-card-wrap:visible');
        const card = id => page.locator('.pp-card-wrap[data-opportunity-id="' + id + '"]:visible');
        const replacement = page.locator('.pp-current-posting:visible');
        const baseQuery = '/?category=producer&locations=extended';
        for (const seed of ['guest', 'signed']) {
            await page.goto(host + baseQuery + '&seed=' + seed);
            await card(sibling.id).waitFor();
            await card(reissue.id).waitFor();
            assert(!await card(old.id).count() && !await card(missing.id).count(), 'The dead link and old identity stay off the main feed');
            assert(await feed.count() === 2, 'Keep both current shifts');
            await page.locator('[data-status="saved"]:visible').click();
            for (const job of [missing, old]) {
                const item = card(job.id);
                await item.waitFor();
                await item.locator('.pp-card-toggle').click();
                await item.locator('.pp-closed-note').waitFor();
                assert(!await item.locator('a[href^="https:"], .pp-job-link, .pp-action-apply').count(), 'Old employer target must be disabled');
                const label = await item.innerText();
                if (job === old) {
                    const fresh = item.locator('.pp-current-posting');
                    assert(await fresh.getAttribute('href') === '/?job=' + reissue.id, 'Correct replacement ID, never the sibling');
                    assert((await fresh.innerText()).includes('Nightside') && !label.includes('Dayside'), 'Night role named');
                } else {
                    assert(!await item.locator('.pp-current-posting').count(), 'Do not invent a substitute for a 404');
                    assert(!/has closed|has been filled/i.test(label), 'A broken link is not proof of a closure');
                }
            }
        }
        await page.goto(host + '/?seed=guest&job=' + old.id);
        await replacement.waitFor();
        assert(await replacement.getAttribute('href') === '/?job=' + reissue.id, 'A shared link can recover its current employer edition');
        await replacement.click();
        await card(reissue.id).waitFor();
        assert(await card(reissue.id).locator('a[href^="https://jobs.smartrecruiters.com/"]').count(), 'Current employer link');
        await page.goto(host + '/?job=' + missing.id);
        await page.getByText('The employer’s application link is unavailable.', { exact: true }).first().waitFor({state:'attached'});
        assert(!await replacement.count(), 'The old redirect does not leak between roles');
        for (const [tag, patch] of [
            ['exact', {}], ['new score', { score: 100, last_updated: '2027-01-02T00:00:00Z' }],
            ['changed publication', { posted_date: '2026-12-21T01:10:00Z' }],
            ['newer source', { source_updated_at:'2027-01-01T13:55:01Z' }],
            ['verified', { employer_verified_at:'2027-01-01T13:56:12Z' }],
            ['new URL', { url: 'https://careers.example.invalid/job/384' }],
            ['new job', { id: 789234 }], ['other employer', { source_company:'different' }],
            ['other role', { external_id:'123' }], ['other title', { title:'Different producer job'}],
            ['fresh posting', { posted_date: '2027-01-01T13:59:00Z' }],
        ]) {
            const result = await page.evaluate(([jobs, patch]) => jobs.map(job =>
                window.ppAvailability.applicationUpdate({ ...job, ...patch }, x => Date.parse(x))?.status || ''),
                [[old, missing], patch]);
            assert(JSON.stringify(result) === JSON.stringify(Object.keys(patch).length === 0 || tag === 'new score' ?
                ['reissued','unreachable'] : ['','']), 'Exact identity / reopening ' + tag + ' ' + result);
        }
        await page.goto(host + '/jobs/shortlist/#jobs=' + [old.id, reissue.id, missing.id, sibling.id].join(','));
        const rows = page.locator('#jobs li');
        await rows.nth(0).filter({hasText: /Reposted as/}).waitFor();
        await rows.nth(2).filter({hasText: /Link unavailable/}).waitFor();
        await rows.nth(1).locator('a').waitFor();
        await rows.nth(3).locator('a').waitFor();
        const targets = await rows.evaluateAll(items => items.map(item => item.querySelector('a')?.getAttribute('href') || null));
        assert(JSON.stringify(targets) === JSON.stringify([null, '/?job=' + reissue.id, null, '/?job=' + sibling.id]),
            'Shortlist preserves both independently actionable shifts. ' + JSON.stringify(targets));
        await page.goto(host + '/jobs/shortlist/#jobs=' + [old.id, missing.id].join(','));
        const recovery = rows.first().getByRole('link', { name: /Reposted.*Nightside/ });
        await recovery.waitFor();
        assert(await recovery.getAttribute('href') === '/?job=' + reissue.id, 'A shortlist can reach the new shift');
        for (const job of [old, missing]) job.employer_verified_at = '2027-01-01T13:55:01Z';
        await page.goto(host + baseQuery);
        await card(missing.id).waitFor();
        assert(await card(old.id).count() === 1, 'Employer update restores the link');
        for (const job of [old, missing]) delete job.employer_verified_at;
        await page.close();
    }
    assert(errors.length === 0, errors.join(' / '));
    return 'Verified redirects, history, sharing and restored employer targets at three widths.';
}
