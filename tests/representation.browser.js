// An appointment can have confirmed union coverage, no coverage, or unclear terms.
async page => {
    const origin = 'http://localhost:8080';
    const check = (ok, msg) => { if (!ok) throw Error(msg); };
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(6500);
    const agency = [
        'This role compensates at $53 to $63 per hour for this long term, benefited contract engagement.',
        'Standard schedule averages 40 hours per week.',
        'The individual selected for this role will be an employee of that third-party agency and not the NFL.',
        'All compensation, benefits, and other terms and conditions of employment are handled by the agency.',
        'The assignment to provide services to the NFL will be limited in duration but may be extended for an additional period by agreement between the NFL and the agency.',
    ];
    const jobs = [
        ['Union Status: Union role', 'Union role'],
        ['Union Status: Non-Union role', 'Non-union role'],
        ['This is a Guild position.', 'Guild position'],
        ['This position is represented by the NewsGuild of NY.', 'Represented by NewsGuild of New York'],
        ['This is a union-represented role covered under the terms of a collective bargaining agreement with (select one): SAG-AFTRA.', 'Union-represented'],
        ['This role is a part of the Vox Media Union, represented by the Writers Guild of America, East.', 'Represented by Writers Guild of America, East'],
        ['Work with union crews on live shows.'],
        ['Benefits may vary according to union status.'],
        ['Union Status: Union role.\nUnion Status: Non-Union role.'],
        ['This is a non-staff, fixed term position without benefits based in Fort Lauderdale, FL.'],
        ['PLEASE NOTE: This is a short term position with an estimated duration of 6 months or less, unless otherwise amended or terminated as deliverables within this project are completed.'],
        [agency.join('\n')],
        [agency.slice(0, 3).join('\n')],
    ].map(([description, label], index) => ({
        id: index + 1, title: index >= 11 ? 'Audio Mixer' : 'Producer', company_name: 'Studio',
        description, label, source: 'greenhouse', city: 'New York', state: 'NY', location_raw: 'New York, NY',
        first_seen: new Date().toISOString(), score: 88 - index, is_active: true, filter_status: 'pass',
        url: 'https://example.invalid/jobs/' + (index + 1),
    }));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) return json(jobs);
        const id = url.pathname.match(/\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    for (const width of [320, 1280]) {
        const mobile = width < 768;
        await page.setViewportSize({ width, height: 800 });
        const root = mobile ? '#m-feed' : '#company-list';
        const input = (mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search';
        const card = id => page.locator(root + ' [data-opportunity-id="' + id + '"]');
        const search = async (query, expected) => {
            await page.fill(input, query);
            await page.locator(input).press('Enter');
            const ids = await page.locator(root + ' .pp-card-wrap').evaluateAll(nodes => nodes.map(n => n.dataset.opportunityId));
            check(ids.join() === expected, query + ' returned ' + ids);
        };
        await page.goto(origin + '/');
        await card(1).waitFor();
        check(await page.locator(root + ' .pp-data-terms:visible').count() === 0, 'Collapsed card clutter');
        for (const job of jobs) {
            const row = card(job.id);
            if (job.id === 11) check((await row.innerText()).includes('Up to 6 months (estimated)'), 'Missing estimate on summary');
            await row.locator('.pp-card-toggle').click();
            const tags = await row.locator('.pp-data-terms:visible').allInnerTexts();
            check(tags.join() === (job.label || ''), 'Incorrect representation ' + job.id + ' ' + tags);
            const text = await row.innerText();
            if (job.id === 12) check(text.includes('Agency contract with benefits. Limited term, possible extension.'), 'Incomplete agency terms');
            if (job.id === 13) check(!text.includes('possible extension'), 'Unconfirmed extension');
            await row.locator('.pp-card-toggle').click();
        }
        await search('union producer', '1,3,4,5,6');
        await search('non-union producer', '2');
        await search('union crews', '7');
        await search('fixed term producer', '10');
        await page.goto(origin + '/?job=5');
        await card(5).locator('.pp-data-terms').waitFor();
        check(await card(5).locator('.pp-data-terms').innerText() === 'Union-represented', 'Unconfirmed affiliation');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow');
    }
    check(!errors.length, errors.join(', '));
    return 'Confirmed, excluded and uncertain union status, fixed terms and agency work';
}
