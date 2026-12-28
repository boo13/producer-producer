// Run with playwright-cli run-code --filename tests/specialties.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const check = (value, message) => { if (!value) throw new Error(message); };
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const work = 'Own and coordinate the day-to-day development of large game systems and features.';
    const publishing = 'Align vision and player experience across a key portfolio vertical within Netflix Games. ' +
        'You will guide and support titles from initial concept through production, launch, and live operations.';
    const examples = [
        ['Senior Producer', work, true],
        ['Producer', 'Contribute hands-on to prototype and game development.', true],
        ['Creative Director, Creative Publishing', publishing, true],
        ['Executive Producer (Games)', work, false],
        ['Producer, Pre/Post Game Shows', 'Produce a sports show before and after each game.', false],
        ['Video Producer', work + ' Shoot videos and create trailers.', false],
        ['Producer', 'Cover the game development team for a video about mobile games.', false],
        ['Producer', 'Coordinate game development teams and produce trailers for release.', false],
        ['Creative Director', 'Our studio produces sports broadcasts, games and films. Lead the sports team.', false],
        ['Producer', 'Experience in game development preferred. Work on mobile games in a previous role.', false],
        ['Producer', 'Produce a podcast about companies that develop mobile games.', false],
        ['Producer', 'Research and report on mobile games. Lead the newsroom.', false],
    ];
    const jobs = examples.map(([title, description], index) => ({
        id: index + 1, title, source: 'greenhouse', company_name: 'Studio',
        city: 'New York', state: 'NY', country: 'US', location_raw: 'New York, NY',
        description: index === 1 ? null : description, description_cleaned: index === 1 ? description : null,
        first_seen: new Date().toISOString(), is_active: true, filter_status: 'pass',
        score: index ? 72 : null, match_reasons: [],
        url: 'https://example.com/jobs/' + (index + 1),
    }));
    await page.addInitScript(() => {
        window.shared = [];
        Object.defineProperty(navigator, 'share', { configurable: true, value: async data => window.shared.push(data) });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    });
    await page.route('**/*', async route => {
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
    for (const width of [320, 1260]) {
        const feed = width < 768 ? '#m-feed' : '#company-list';
        const card = id => page.locator(feed + ' [data-opportunity-id="' + id + '"]');
        await page.setViewportSize({ width, height: 850 });
        await page.goto(origin + '/');
        await card(1).waitFor();
        for (const job of jobs) {
            const expected = examples[job.id - 1][2] ? 1 : 0;
            const label = card(job.id).locator('.pp-work-summary').filter({ hasText: /^Game development$/ });
            check(await label.count() === expected, 'Wrong specialty on ' + job.id + ' at ' + width);
            if (expected) check(await label.isVisible(), 'Specialty hidden on ' + job.id);
            await card(job.id).locator('.pp-card-toggle').click();
            const action = card(job.id).locator('.pp-job-link');
            const name = await action.getAttribute('aria-label');
            check(name.split('Game development').length === expected + 1, 'Incorrect share label on ' + job.id);
        }
        for (const id of [1, 2, 3, 4, 5]) {
            await page.goto(origin + '/?job=' + id);
            const action = card(id).locator('.pp-job-link');
            await action.click();
            const { text, url } = await page.evaluate(() => window.shared[0]);
            const expected = examples[id - 1][2] ? 1 : 0;
            check(text.split('Game development').length === expected + 1, 'Wrong shared message for ' + id);
            check(url === origin + '/?job=' + id, 'Wrong job shared');
            check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width);
        }
    }
    check(!errors.length, errors.join(' / '));
    return { roles: jobs.length, rolesShared: 5, widths: 2, errors };
}
