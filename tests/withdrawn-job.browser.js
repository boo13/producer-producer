// A confirmed withdrawal must reach the feed, pre-existing shares and private history.
async page => {
    const base = 'http://localhost:8080';
    const host = 'https://producer-producer.com';
    const errors = [];
    const assert = (condition, message) => { if (!condition) throw Error(message); };
    const closed = {
        id: 55480, external_id: '5503765008', title: 'Cinematographer', company_name: 'National Football League',
        source: 'greenhouse', source_company: 'nflcareers', url: 'https://job-boards.greenhouse.io/nflcareers/jobs/5503765008',
        filter_status: 'pass', is_active: true, first_seen: '2026-12-19T15:39:41Z',
        source_updated_at: '2026-12-18T22:08:37Z', posted_date: '2026-12-18T22:08:37Z',
        city: 'Mount Laurel', state: 'NJ', country: 'US', is_remote: false, salary_min: 100000, salary_max: 150000,
        score: 85, description: 'Work with production teams on lighting and camera setups.',
    };
    const open = { ...closed, id: 50860, title: 'Associate, Post-Production Audio Mixer', external_id: '5445002008',
        url: 'https://job-boards.greenhouse.io/nflcareers/jobs/5445002008', first_seen: new Date().toISOString() };
    const other = { ...open, id: 32910, title: 'Cinematographer', company_name: 'Studio',
        url: 'https://example.invalid/jobs/32910' };
    let current = closed, include = true, posted = '', networkError = false;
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
        const path = url.pathname;
        if (path === '/health') return respond({ status: 'ok' });
        if (path === '/opportunities/feed') {
            if (url.searchParams.get('window') || url.searchParams.get('filter_status') === 'exception') return respond([]);
            return respond(include ? records() : [open, other]);
        }
        if (path === '/users/me/config') return respond({ user_id: 'tester' });
        if (path === '/users/me/opportunities/statuses') return respond({ 55480: 'todo', 50860: 'todo', 32910: 'todo' });
        if (path === '/users/me/opportunities') {
            return respond(records().map(job => ({ id: job.id + 1, opportunity: job, status: 'todo', score: 83 })));
        }
        const id = Number(path.split('/').pop());
        const job = records().find(item => item.id === id);
        if (path === '/opportunities/55480' && networkError) return respond({}, 503);
        if (path.startsWith('/opportunities/')) return respond(job || {}, job ? 200 : 404);
        if (url.hostname === 'api2.producer-producer.com' && path.startsWith('/jobs/') && job) {
            const tag = (key, text) => '<meta property="og:' + key + '" content="' + text + '">';
            const body = tag('url', url.href) + tag('site_name', 'Producer-Producer') +
                tag('title', job.title + ' at ' + job.company_name) + (id === 55480 && posted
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
        assert(await card(other.id).count() === 1, 'Different cinematographer removed');
        await page.locator('[data-status="saved"]:visible').click();
        const item = card(closed.id);
        await item.waitFor();
        await item.locator('.pp-card-toggle').click();
        await item.locator('.pp-closed-note').waitFor();
        assert(await item.locator('.pp-job-link, a[href^="https://job-boards"], .pp-action-apply').count() === 0,
            'Closed history entry can be sent or used to apply');
        await page.locator('.pp-share-saved:visible').click();
        await page.locator('#share-choices input').first().waitFor();
        const choices = await page.locator('#share-choices label').allTextContents();
        assert(choices.length === 2 && !choices.some(text => text.includes('Cinematographer at National Football League')),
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
        await page.goto(host + '/?job=55480');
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
        await page.goto(host + '/?job=55480&test=error');
        await page.locator('.listing-retry:visible').waitFor();
        assert((await page.locator('.listing-retry:visible').evaluate(b => b.parentNode.innerText)).includes('Could not load this job.'), 'Missing error notice');
        assert((await recovery.innerText()).includes('Browse all jobs'), 'A failed request was treated as a withdrawal');
        networkError = false;
        await page.goto(host + '/jobs/shortlist/#jobs=55480,50860');
        await page.locator('#jobs a').first().waitFor();
        assert(await page.locator('#jobs a').count() === 1 && await page.locator('#jobs a').getAttribute('href') === '/?job=50860',
            'Wrong job in the public shortlist');
        assert((await page.locator('#jobs').innerText()).includes('This job is no longer available.'), 'No closure notice');
    }
    for (const fields of [
        { source_updated_at: '2026-12-29T00:00:00Z' }, { employer_verified_at: '2026-12-29T00:00:00Z' },
        { url: 'https://example.invalid/jobs/alternate' },
    ]) {
        current = { ...closed, ...fields };
        await page.goto(host + '/?job=55480');
        await card(closed.id).waitFor();
    }
    current = closed;
    posted = '2026-12-23';
    await page.goto(host + '/jobs/shortlist/#jobs=55480,50860');
    await page.locator('#jobs a').nth(1).waitFor();
    assert(errors.length === 0, errors.join(' / '));
    return 'Withdrawn posting, signed and guest history, public shortlists and newer employer evidence';
}
