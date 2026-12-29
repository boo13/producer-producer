// Keep focus, reading position, office labels and job numbers when more pages arrive.
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    const check = (pass, msg) => { if (!pass) throw Error(msg); };
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(7000);
    const job = (id, extra = {}) => ({
        id, title: 'Producer ' + id, company_name: 'Station ' + id,
        description: 'Book guests and make the daily show. Host studio interviews. Write, produce and edit packages for air. ' +
            'Find local stories and report them from the field. Edit video for our daily broadcast.',
        source: 'greenhouse', city: 'New York', state: 'NY', country: 'US',
        location_raw: 'New York, NY', filter_status: 'pass', is_active: true,
        first_seen: new Date(Date.now() - 12 * 3600000).toISOString(), score: 55 + id,
        url: 'https://example.invalid/jobs/' + id, ...extra,
    });
    const reference = key => ({
        title: 'News Producer', company_name: 'Newsroom', source: 'workday', external_id: key,
        url: 'https://nexstar.wd5.myworkdayjobs.com/nexstar/job/New-York/Producer_' + key,
    });
    const initial = Array.from({ length: 16 }, (_, i) => job(i + 1));
    // A second office and two identically titled requisitions arrive late.
    const news = key => reference('REQ-' + key);
    Object.assign(initial[4], news(45903), { title: 'City Producer' });
    Object.assign(initial[5], news(45906));
    const regional = [job(17, {
        ...news(45905), title: 'City Producer', filter_status: 'exception',
        city: 'Austin', state: 'TX', location_raw: 'Austin, TX',
    })];
    const older = [job(18, {
        ...news(45904), first_seen: new Date(Date.now() - 28 * 86400000).toISOString(),
    })];
    const gate = () => {
        let release;
        const pending = new Promise(resolve => { release = resolve; });
        return { pending, release };
    };
    let reads = [], next, last;
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = data => route.fulfill({ json: data });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (!url.pathname.endsWith('/opportunities/feed')) return route.abort();
        const where = url.searchParams.get('window') || url.searchParams.get('filter_status') || 'pass';
        reads.push(where);
        if (where === 'older') {
            await last.pending;
            return json(older);
        }
        if (where === 'exception') {
            await next.pending;
            return json(regional);
        }
        return json(initial);
    });
    const traces = [];
    for (const [width, id, reverse] of [[390, 8, false], [1440, 8, true], [320, 5, true], [1100, 6, false]]) {
        const mobile = width < 768, rootList = mobile ? '#m-feed' : '#company-list';
        next = gate();
        last = gate();
        reads = [];
        await page.setViewportSize({ width, height: 820 });
        await page.goto(root + '/?locations=extended&older=1&sort=score');
        const host = page.locator(rootList);
        const card = key => host.locator('[data-opportunity-id="' + key + '"]');
        const open = card(id), toggle = open.locator('.pp-card-toggle');
        await toggle.waitFor();
        await toggle.click();
        const control = id === 6 ? open.locator('.pp-action-save') : toggle;
        await control.focus();
        const full = open.locator('details.pp-full-description');
        if (!mobile) await full.evaluate(el => { el.open = true; });
        await card(7).locator('.pp-card-toggle').evaluate(node => node.click());
        const measure = async () => control.evaluate(el => ({
            top: Math.round(el.getBoundingClientRect().top), focused: el === document.activeElement,
            expanded: el.closest('.pp-card-wrap').querySelector('.pp-card-toggle').getAttribute('aria-expanded'),
            full: el.closest('.pp-card-wrap').querySelector('details.pp-full-description')?.open || false,
        }));
        await control.evaluate(wrap => wrap.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const first = await measure();
        check(first.top > 120 && first.top < 690 && first.focused && (mobile || first.full), 'Test failed to open a visible posting');
        if (id === 5) check(!(await toggle.getAttribute('aria-label')).includes('New York'), 'Unnecessary local office');
        if (id === 6) check(!await open.locator('.pp-role-reference').count(), 'Unneeded role number');
        const moved = async () => {
            await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
            const current = await measure();
            const second = await card(7).locator('.pp-card-toggle').getAttribute('aria-expanded');
            return { ...current, moved: current.top - first.top, second };
        };
        (reverse ? last : next).release();
        await card(reverse ? 18 : 17).waitFor({ state: 'attached' });
        const arrived = await moved();
        (reverse ? next : last).release();
        await card(reverse ? 17 : 18).waitFor({ state: 'attached' });
        const finished = await moved();
        check(reads.length === 3 && new Set(reads).size === 3, 'Unexpected feed requests ' + reads);
        traces.push({ width, id, first, arrived, finished, reads });
        for (const trace of [arrived, finished]) {
            check(trace.expanded === 'true' && trace.second === 'true' && trace.focused && trace.full === first.full,
                'Lost controls, posting or description at ' + width + ' ' + JSON.stringify(trace));
            check(Math.abs(trace.moved) <= 2, 'Reading position changed ' + width + ' ' + JSON.stringify(traces));
        }
        const order = await host.locator('.pp-card-wrap').evaluateAll(w => w.map(c => Number(c.dataset.opportunityId)));
        check(order.join() === Array.from({ length: 18 }, (_, i) => 18 - i).join(), 'Bad order or duplicated rows ' + width + ' ' + order.join());
        if (mobile) check(await host.locator('.pp-search-link').evaluate(a => a.closest('#m-feed').firstElementChild.contains(a)),
            'Share control should remain before results');
        if (id === 5) {
            const label = await toggle.getAttribute('aria-label');
            check(label.includes('New York') && await card(17).locator('.pp-card-toggle').getAttribute('aria-label').then(label => label.includes('Austin')),
                'Two offices for the same job could not be distinguished');
        }
        if (id === 6) {
            check(await open.locator('.pp-role-reference').count() === 1, 'Missing role reference');
        }
    }
    // Readers can also scroll past closed postings without moving keyboard focus.
    for (const width of [390, 1440]) {
        const mobile = width < 768;
        next = gate();
        last = gate();
        reads = [];
        await page.setViewportSize({ width, height: 820 });
        await page.goto(root + '/?locations=extended&sort=score');
        const item = page.locator((mobile ? '#m-feed' : '#company-list') + ' [data-opportunity-id="8"]');
        await item.waitFor();
        const top = () => item.evaluate(el => el.getBoundingClientRect().top);
        await item.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const before = await top();
        next.release();
        await page.locator('[data-opportunity-id="17"]').waitFor({ state: 'attached' });
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const after = await top();
        check(Math.abs(after - before) <= 2 && reads.length === 2,
            'Lost the row while scrolling at ' + width + ' (' + before + ' to ' + after + ')');
    }
    // Turning off older posts should leave the job a person opened afterwards intact.
    next = gate();
    last = gate();
    reads = [];
    await page.setViewportSize({ width: 1440, height: 820 });
    await page.goto(root + '/?older=1');
    const row = page.locator('#company-list .pp-card-toggle').first();
    await row.waitFor();
    await page.locator('.rail-options .listing-updates').click();
    await row.click();
    await row.evaluate(el => { window.currentToggle = el; });
    last.release();
    await page.waitForFunction(() => document.querySelector('.rail-options .listing-updates').getAttribute('aria-busy') === 'false');
    check(await row.evaluate(el => el === window.currentToggle && el.getAttribute('aria-expanded') === 'true') &&
        !await page.locator('[data-opportunity-id="18"]').count() && reads.length === 2,
        'Response for an old filter replaced the current job');
    check(!errors.length, errors.join(' | '));
    return { widths: traces.map(entry => entry.width), errors };
}
