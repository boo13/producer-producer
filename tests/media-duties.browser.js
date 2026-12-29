// Look for duties anywhere in the posting, but keep the reason on the card short.
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const lead = 'Coordinate our daily editorial calendar with the newsroom. '.repeat(9);
    const tail = 'Plan story assignments with our correspondents. '.repeat(8);
    const cases = [
        ['Video Producer', 'Coordinate assignments for the newsroom.'],
        ['Producer', lead + 'Produce vertical video stories for social. ' + tail],
        ['Producer', lead.replaceAll('.', '') + 'Shoot and edit videos for the evening show. ' + tail],
        ['Producer', 'Work with a camera operator who will shoot and edit video interviews.'],
        ['Producer', 'The company produces original video.'],
        ['Producer', 'You will not edit video.'],
        ['Producer', 'Onboarding includes a guide to video editing software.'],
        ['Producer', 'Produce video scripts. You will edit video scripts.'],
        ['Producer', 'Produce daily reports. Experience with video editing preferred.'],
        ['Producer', 'The producer will edit video on deadline.'],
        ['Producer', 'Partner with an editor who edits video.'],
        ['Producer', 'You will oversee a team of video producers.'],
        ['Producer', 'You will edit audio on deadline.'],
        ['Producer', lead + 'Record audio for the daily podcast. ' + tail],
        ['Producer', 'Audio editing proficiency required.'],
        ['Producer', 'Audio editing is a strong plus.'],
        ['Producer', 'Supervise audio editing.'],
        ['Producer', 'Operate professional cameras, lighting, sound equipment.'],
        ['Producer', 'Exercise sound news judgment.'],
        ['Producer', 'Does this sound like you?'],
        ['Producer', 'Sound editorial judgment is important.'],
        ['Producer', 'Edit sound effects for broadcast.'],
        ['Producer', 'The sound editing department handles this.'],
        ['Producer', 'Review feedback on story edits for video.'],
        ['Video Editor', 'Plan the weekly coverage calendar.'],
        ['Audio Editor', 'Oversee weekend production.'],
        ['Sound Editor', 'Make the evening broadcast.'],
        ['Producer', 'Hands-on experience editing short videos.'],
        ['Producer', 'Act as liaison to the video production team with administrative tasks.'],
        ['Producer', 'Our client will create videos for the newsroom.'],
        ['Producer', 'Produce a podcast. Edit video and audio.'],
        ['Producer', 'Write scripts for videos.'],
        ['News Producer', 'The ideal candidate is an experienced video editor.'],
        ['News Producer', 'You will work with a video editor on deadline.'],
        ['Producer', 'Serve as a senior video editor for the late broadcast.'],
        ['Producer', 'We are looking for someone to hire video editors.'],
        ['Producer', 'We are looking for an editor who will manage video editors.'],
        ['Producer', 'You will report to a senior video editor.'],
        ['Producer', 'Drive the development and production of YouTube content across the brand. Work with video editors.'],
        ['Producer', 'Work with video editors. Our company produces YouTube content.'],
    ];
    const jobs = cases.map(([title, description], index) => ({
        id: index + 1, company_name: 'Studio ' + (index + 1), url: 'https://example.invalid/' + (index + 1),
        title, description, city: 'New York', state: 'NY', country: 'US', location_raw: 'New York, NY',
        is_remote: false, source: 'workday', first_seen: new Date().toISOString(),
        score: 98 - index, is_active: true, filter_status: 'pass', salary_min: 90000, salary_max: 120000,
    }));
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    let feedRequests = 0;
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        if (url.pathname.endsWith('/health')) return route.fulfill({ json: { status: 'ok' } });
        if (url.pathname.endsWith('/opportunities/feed')) {
            feedRequests++;
            return route.fulfill({ json: jobs.filter(job => job.filter_status === (url.searchParams.get('filter_status') || 'pass')) });
        }
        return route.abort();
    });
    let checks = 0;
    for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 840 });
        await page.goto(root + '/');
        const input = page.locator((width < 600 ? '#mobile-browse' : '#desktop-browse') + ' .listing-search');
        const cards = page.locator((width < 768 ? '#m-feed' : '#company-list') + ' .pp-card-wrap');
        const card = id => cards.and(page.locator('[data-opportunity-id="' + id + '"]'));
        const ids = () => cards.evaluateAll(items => items.map(el => Number(el.dataset.opportunityId)));
        await cards.first().waitFor();
        const initialRequests = feedRequests;
        let share;
        for (const [query, expected, excerpt, text] of [
            ['video producer', [1, 2, 3, 10, 28, 31, 32, 39], 2, 'Produce vertical video stories for social'],
            ['video editor', [3, 10, 25, 28, 31, 33, 35], 3, 'Shoot and edit videos for the evening show'],
            ['audio producer', [13, 14, 15, 16, 17, 31], 14, 'Record audio for the daily podcast'],
            ['audio editor', [13, 15, 16, 26, 31], 15, 'Audio editing proficiency required'],
            ['sound producer', [18, 22], 18, 'sound equipment'],
            ['sound editor', [22, 27], 22, 'Edit sound effects for broadcast'],
        ]) {
            await input.fill(query);
            await input.press('Enter');
            await page.waitForFunction(q => new URLSearchParams(location.search).get('q') === q, query);
            const result = await ids();
            check(result.slice().sort((a, b) => a - b).join() === expected.join(), width + ' ' + query + ': ' + result);
            const quote = await card(excerpt).locator('.pp-search-excerpt').innerText();
            check(quote.includes(text) && quote.length <= 180, 'Wrong search detail ' + quote);
            check(await cards.evaluateAll(rows => rows.every(row => row.scrollWidth <= row.clientWidth + 1)), 'Card overflow ' + width);
            if (query === 'video editor') {
                check(result[0] === 25 && result.indexOf(3) < result.indexOf(28), 'Editing rank changed');
                share = page.url();
            }
            if (query === 'audio editor') check(result.at(-1) === 16, 'Bonus skill ranked above a duty');
            checks++;
        }
        check(feedRequests === initialRequests, 'Searching called the job service again');
        await page.goto(share);
        await card(3).waitFor();
        check((await ids()).slice().sort((a, b) => a - b).join() === '3,10,25,28,31,33,35', 'Shared query changed matches');
        check((await card(3).locator('.pp-search-excerpt').innerText()).includes('Shoot and edit videos'), 'Lost shared evidence');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Page overflow');
    }
    check(!errors.length, errors.join(' / '));
    return { checks, fixtures: jobs.length, errors };
}
