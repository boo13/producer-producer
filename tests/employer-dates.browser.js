// Offline employer evidence is a display fallback. It cannot close a listing
// or introduce an application time. Use synthetic receipts independent of
// which openings are in the current published file.
async page => {
    const origin = 'http://localhost:8080';
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const errors = [];
    page.setDefaultTimeout(7000);
    page.on('pageerror', e => errors.push(e.message));
    const base = {
        title: 'Video Producer', company_name: 'Example Studio', city: 'Boston', state: 'MA',
        location_raw: 'Boston, MA', posted_date: '2026-12-15T00:00:00Z', first_seen: '2026-12-18T04:01:28Z',
        source: 'workday', source_company: 'studio', is_active: true, in_current_feed: true,
        score: 82, filter_status: 'pass', description: 'Edit live video and produce original programming.',
    };
    const stated = 'Application Deadline: Sunday, January 3rd at 11:59pm ET.';
    const checks = [
        [{}, 'Closes Jan 1'], [{ closing_date: '2027-01-07' }, 'Closes Jan 7'],
        [{ closing_at: '2027-01-04T04:59:00Z' }, 'Closes Jan 3'],
        [{ description: base.description + '\n' + stated }, 'Closes Jan 3, 2027 at 11:59 PM ET'],
        [{ url: 'https://example.invalid/other' }], [{ title: 'Digital Producer' }], [{ company_name: 'New Studio' }],
        [{ external_id: 'X' }], [{ source_company: 'studio2' }], [{ source: 'greenhouse' }],
        [{ source_updated_at: '2026-12-29T11:00:00Z' }], [{ employer_verified_at: '2026-12-30T11:00:00Z' }],
        [{ posted_date: '2026-12-28T00:00:00Z' }], [{ posted_date: null }], [{ closing_date: '2027-02-30' }],
        [{ employer_verified_at: '2026-12-29T09:00:00Z' }, 'Closes Jan 1'],
        [{ last_updated: '2026-12-30T14:00:00Z' }, 'Closes Jan 1'],
    ];
    const proofs = checks.map((_, i) => [i + 1, {
        day: '2027-01-01', checked: '2026-12-29T10:00:00Z', posted: '2026-12-15',
        title: base.title, employer: base.company_name, source: base.source, board: base.source_company,
        url: 'https://example.invalid/jobs/' + (i + 1), externalId: 'V-' + (i + 1),
    }]);
    const jobs = proofs.map(([id, p], i) => ({
        ...base, id, url: p.url, external_id: p.externalId, ...checks[i][0],
    }));
    await page.addInitScript(() => {
        Date.now = () => Date.parse(localStorage.getItem('fixture-day') || '2026-12-29T14:00:00Z');
    });
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) {
            if (url.pathname !== '/js/availability.js') return route.continue();
            const response = await route.fetch();
            const script = await response.text();
            const body = script.replace(/\/\/ generated dates start[\s\S]*?\/\/ generated dates end/,
                '// generated dates start\n' + proofs.map(row => JSON.stringify(row)).join(',\n') + '\n// generated dates end');
            check(body !== script, 'Missing generation boundaries');
            return route.fulfill({ response, body });
        }
        const reply = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        const path = url.pathname;
        if (path.endsWith('/health')) return reply({ status: 'ok' });
        if (path.endsWith('/opportunities/feed')) return reply(jobs);
        const id = path.match(/\/opportunities\/(\d+)$/)?.[1];
        if (id) return reply(jobs[Number(id) - 1]);
        return route.abort();
    });
    for (const width of [320, 390, 768, 1360]) {
        const container = width < 768 ? '#m-feed' : '#company-list';
        const job = id => page.locator(container + ' [data-opportunity-id="' + id + '"]');
        const cutoff = id => job(id).locator('.pp-closing');
        await page.setViewportSize({ width, height: 780 });
        await page.goto(origin + '/?sort=posted');
        await cutoff(1).waitFor();
        for (const [idx, [, expected]] of checks.entries()) {
            const id = idx + 1;
            await job(id).waitFor();
            if (expected) check(await cutoff(id).innerText() === expected, width + ' wrong cutoff ' + id + ' ' + await cutoff(id).innerText());
            else check(!await cutoff(id).count(), width + ' unexpected calendar label ' + id);
        }
        await job(1).locator('.pp-card-toggle').click();
        check(await cutoff(1).innerText() === 'Closes Jan 1, 2027', 'Date changed or time inferred');
        check(await job(1).evaluate(row => row.scrollWidth <= row.clientWidth + 1), 'Employer deadline overflows');
        await page.goto(origin + '/?job=1');
        await job(1).locator('.pp-action-link').waitFor();
        check(await cutoff(1).innerText() === 'Closes Jan 1, 2027', 'Shared date differs');
        if (width < 768) {
            await job(1).locator('.pp-read-btn').click();
            check((await page.locator('dialog[open] .m-overlay-meta').innerText()).includes('Closes Jan 1, 2027'),
                'Missing application date in phone reader');
        }
    }
    for (const [instant, expected] of [
        ['2026-12-29T09:59:00Z', false], ['2027-01-01T23:59:59Z', true], ['2027-01-02T00:00:00Z', false],
    ]) {
        await page.evaluate(value => localStorage.setItem('fixture-day', value), instant);
        await page.goto(origin + '/?job=1');
        const job = page.locator('[data-opportunity-id="1"]:visible').first();
        await job.locator('.pp-action-link').waitFor();
        check(Boolean(await job.locator('.pp-closing').count()) === expected, instant);
        check(!await job.locator('.pp-closed-note').count(), 'Display evidence withdrew a job');
    }
    check(!errors.length, errors.join(' '));
    return { deviceChecks: checks.length * 4, publicLinks: 7, errors };
}
