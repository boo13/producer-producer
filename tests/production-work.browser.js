// Keep a title search distinct from a search for work in the posting.
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const rows = [
        ['Senior Line Producer', 'Line produce from the control room and manage the rundown.'],
        ['News Producer', 'Line produce editorial news content and stack elements in the rundown.'],
        ['Senior Producer', 'The ideal candidate has a strong background in audio news journalism, line producing and broadcast leadership.'],
        ['Content Producer', 'Line produce newscasts as needed, ensuring proper timing and coordination.'],
        ['Video Producer', 'Shoot and edit videos in-studio and in the field.'],
        ['Producer/Photographer', 'Creative scripting, shooting and non-linear editing experience is a must.'],
        ['Producer', 'Must be able to shoot and edit.'],
        ['Producer', 'We need someone who can shoot and edit the segment.'],
        ['Editor', 'Line produce the broadcast. Shoot and edit interviews.'],
        ['Producer', 'Mentor and develop show staff including Line Producers and Writers.'],
        ['Producer', 'You will collaborate with freelancers who line produce the program.'],
        ['Producer', 'Line producing is preferred.'],
        ['Producer', 'You need not line produce anything.'],
        ['Producer', 'The line producing team will manage the show.'],
        ['Producer', 'You supervise a team experienced in line producing.'],
        ['Producer', 'You will work with a colleague who can shoot and edit.'],
        ['Producer', 'Oversee the team responsible for shooting and editing commercials.'],
        ['Producer', 'You are not expected to shoot and edit videos.'],
        ['Producer', 'You will hire an editor who can shoot and edit videos.'],
        ['Producer', 'Shoot and edit scripts for video.'],
        ['Producer', 'Shooting and non-linear editing experience is a plus.'],
        ['Producer', 'Shoot interviews. Other employees edit the footage.'],
        ['Producer', 'You will be in the studio with someone who can shoot and edit the segment.'],
        ['Producer', 'You will work with an editor. You must line produce the program.'],
    ];
    const jobs = rows.map(([title, description], i) => ({
        id: i + 1, company_name: 'Studio', source: 'greenhouse', title, description,
        is_active: true, is_remote: false, filter_status: i === 5 ? 'exception' : 'pass',
        city: i === 5 ? 'Philadelphia' : 'New York', state: i === 5 ? 'PA' : 'NY', country: 'US',
        first_seen: new Date().toISOString(), score: 80, url: 'https://example.invalid/' + (i + 1),
    }));
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (!url.pathname.endsWith('/opportunities/feed')) return route.abort();
        const status = url.searchParams.get('filter_status') || 'pass';
        return json(url.searchParams.get('window') ? [] : jobs.filter(job => job.filter_status === status));
    });
    const cases = [
        ['producer who can line produce', '1,2,3,4,24'], ['producer who line produces', '1,2,3,4,24'],
        ['line producing producer', '1,2,3,4,24'], ['senior producer who can line produce', '1,3'],
        ['line producer', '1'], ['producer who can shoot and edit', '5,6,7,8'],
        ['producer who can shoot and edit in Philadelphia', '6'], ['producer who can shoot and edit in NYC', '5,7,8'],
        ['video producer who can shoot and edit', '5'], ['producer who can shoot and edit remote', ''],
        ['producer who can shoot video and then edit', '5,6,7,8'], ['producer who can shoot and edit footage', '5,6,7,8'],
        ['producer who can film and edit', '5,6,7,8'], ['producer who can shoot and edit podcasts', ''],
    ];
    let checks = 0;
    for (const width of [320, 390, 768, 1360]) {
        const mobile = width < 768;
        const feed = mobile ? '#m-feed' : '#company-list';
        const input = page.locator((mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search');
        const cards = page.locator(feed + ' .pp-card-wrap');
        const ids = () => cards.evaluateAll(nodes => nodes.map(n => Number(n.dataset.opportunityId)).sort((a, b) => a - b).join());
        await page.setViewportSize({ width, height: 850 });
        await page.goto(root + '/?locations=extended');
        await page.locator('.pp-search-link:visible').waitFor();
        for (const [query, wanted] of cases) {
            await input.fill(query);
            await input.press('Enter');
            const actual = await ids();
            check(actual === wanted, width + ' ' + query + ' got ' + actual);
            checks++;
        }
        for (const [query, wanted, excerpt] of [
            ['producer who can shoot and edit', '5,6,7,8', 'non-linear editing'],
            ['producer who can line produce', '1,2,3,4,24', 'Line produce editorial news content'],
        ]) {
            await input.fill(query);
            await input.press('Enter');
            const href = await page.locator('.pp-search-link:visible').getAttribute('href');
            await page.goto(href);
            await page.locator('.pp-search-link:visible').waitFor();
            check(await ids() === wanted, 'Shared search lost ' + query);
            check((await cards.locator('.pp-search-excerpt').allTextContents()).some(t => t.includes(excerpt)), 'Missing evidence ' + query);
            check(await page.evaluate(() => document.body.scrollWidth <= innerWidth), 'Overflow ' + width);
            checks++;
        }
    }
    check(!errors.length, errors.join(' / '));
    return { checks, errors };
}
