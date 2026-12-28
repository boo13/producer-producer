// Run with playwright-cli run-code --filename tests/producer-references.browser.js
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    const base = {
        source: 'workday', company_name: 'Nexstar Media Group', title: 'Producer I, News',
        city: 'New York', state: 'NY', location_raw: 'New York, NY', first_seen: new Date().toISOString(),
        score: 80, is_active: true, filter_status: 'pass',
        description: 'Produce the evening broadcast. Produces newscasts for broadcast across all platforms · ' +
            'Writes and orders news stories · Approves scripts Requirements & Skills: Writes a cover letter',
    };
    const local = id => ({
        external_id: id, url: 'https://nexstar.wd5.myworkdayjobs.com/nexstar/job/New-York/Producer_' + id,
    });
    const cnn = (id, location, description) => ({
        title: 'Producer, CNN VOD Streaming', company_name: 'Warner Bros Discovery', department: 'CNN',
        external_id: id, url: 'https://careers.wbd.com/global/en/job/' + id + '/Producer-CNN-VOD-Streaming',
        location_raw: location, salary_raw: '$77,000 - $143,000', description,
    });
    const cbs = {
        source: 'successfactors', source_company: 'paramount', company_name: 'CBS',
        url: 'https://careers.paramount.com/job/Producer/124/',
    };
    const jobs = [
        local('REQ-43916'), local('REQ-43920'),
        cnn('R000105829', 'New York, NY; Washington, DC', 'Ability to work l ong days, weekends and holidays as deadlines warrant.\nMust be skilled in Premiere'),
        cnn('R000105831', 'Washington, DC; New York, NY', 'Must be skilled in Premiere and After Effects'),
        { ...local('REQ-43921'), title: 'Digital Producer', url: local('REQ-43921').url + '-1' },
        { ...local('R765'), company_name: 'The Atlantic', title: 'Senior Producer' },
        { ...local('REQ-99999'), title: 'Producer I, News', url: 'https://example.invalid/job/Producer_REQ-99999' },
        { ...local('REQ-90000'), source: 'greenhouse', title: 'Video Producer' },
        { ...local('REQ-60000'), title: 'Senior Editor', url: local('REQ-61000').url },
        { company_name: 'Twitch', title: 'Head of Creative', source: 'greenhouse', description: 'Oversee the creative team.' },
        { company_name: 'Semafor', title: 'Washington Editor', source: 'greenhouse', description: 'The ideal candidate loves fast-twitch journalism.' },
        { ...cbs, title: 'Associate Producer, CBS Sports Podcasts', description: 'Handle content distribution across YouTube, Paramount+, podcast platforms.' },
        { ...cbs, title: 'Senior Social Media Producer', description: 'Paramount Streaming, a division of Paramount, offers live sports. Edit short videos.' },
        { ...cbs, title: 'Senior News Producer', description: 'Complimentary subscriptions to Paramount+ and other streaming services.' },
        { ...cbs, company_name: 'Paramount', title: 'Video Producer, The Free Press', description: 'Produce original videos.' },
        { company_name: 'Another Studio', title: 'Series Producer', description: 'Benefits include subscriptions to Paramount+ and streaming services.' },
        { source: 'greenhouse', company_name: 'The New York Times', title: 'Senior Video Editor',
            location_raw: 'Los Angeles, CA; New York, NY', description: 'We are open to a Senior Video Editor working out of our LA office for the News and Enterprise role only.' },
        { ...local('REQ-72001'), title: 'Producer, Radio', description: 'Requirements: Writes local news stories · Shoots and edits videos' },
    ].map((job, index) => ({
        ...base, url: 'https://example.org/jobs/' + (index + 1), ...job, id: index + 1,
    }));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json(jobs);
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        return id ? json(jobs[Number(id) - 1]) : route.abort();
    });
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    let checks = 0;
    for (const width of [320, 768, 1280]) {
        const mobile = width < 768;
        const feed = mobile ? '#m-feed' : '#company-list';
        const cards = page.locator(feed + ' .pp-card-wrap');
        const card = id => page.locator(feed + ' [data-opportunity-id="' + id + '"]');
        const input = (mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search';
        const search = async (query, expected) => {
            await page.fill(input, query);
            await page.press(input, 'Enter');
            const ids = await cards.evaluateAll(items => items.map(item => Number(item.dataset.opportunityId)));
            check(ids.sort((a, b) => a - b).join() === expected, width + ' ' + query + ' got ' + ids);
            checks++;
        };
        await page.setViewportSize({ width, height: 820 });
        await page.goto(root + '/');
        await page.evaluate(() => localStorage.removeItem('pp_guest_city'));
        await page.reload();
        await card(1).locator('.pp-card-toggle').waitFor();
        const localLabel = await card(1).locator('.pp-card-toggle').getAttribute('aria-label');
        check(localLabel.includes('Nexstar') && !localLabel.includes('New York'), 'Unnecessary home office ' + width + ' ' + localLabel);
        await page.evaluate(() => localStorage.setItem('pp_guest_city', 'Los Angeles, CA'));
        await page.reload();
        await cards.first().waitFor();
        for (const id of [1, 2, 3, 4]) {
            check(await card(id).locator('.pp-role-reference').innerText() === jobs[id - 1].external_id, 'Missing reference ' + id);
            const label = await card(id).locator('.pp-card-toggle').getAttribute('aria-label');
            check(label.startsWith(jobs[id - 1].title) && label.includes(jobs[id - 1].external_id), 'Ambiguous card ' + id);
            if (id <= 2) check(label.includes('Nexstar') && label.includes('New York'), 'Missing unfamiliar office ' + id);
        }
        for (const id of [5, 6, 7, 8, 9, 10]) {
            check(!await card(id).locator('.pp-role-reference').count(), 'Unexpected reference ' + id);
        }
        check((await card(17).locator('.pp-data-loc').innerText()).includes('News and Enterprise only'), 'Hidden office lost its condition');
        await card(1).locator('.pp-card-toggle').click();
        const duties = await card(1).locator('.pp-bullets').innerText();
        check(duties.includes('Approves scripts') && !duties.includes('cover letter'), 'Incorrect job duties');
        await card(18).locator('.pp-card-toggle').click();
        check(!await card(18).locator('.pp-bullets li').count(), 'Qualifications became duties');
        await search('CNN VOD', '3,4');
        await card(3).locator('.pp-card-toggle').click();
        check((await card(3).locator('.pp-work').innerText()).includes('work long days'), 'Split word in schedule');
        check((await card(3).locator('.pp-job-link').getAttribute('aria-label')).includes('R000105829'), 'Ambiguous shared job');
        check(await card(3).locator('.pp-action-link').getAttribute('href') === jobs[2].url, 'Wrong application');
        for (const [q, ids] of [
            ['req 43916', '1'], ['REQ43920', '2'], ['R000105831', '4'], ['REQ-43921', '5'], ['r765', '6'],
            ['REQ-99999', ''], ['REQ-90000', ''], ['REQ-60000', ''], ['Twitch', '10'],
            ['Paramount', '12,13,14,15'], ['Paramount Streaming', '13'], ['Paramount+', '12,13'],
            ['Paramount Plus', '12,13'], ['Paramount Sports', '12'], ['CBS Sports', '12'],
        ]) await search(q, ids);
        await page.goto(root + '/?job=2');
        check(await card(2).locator('.pp-role-reference').innerText() === 'REQ-43920', 'Shared role lacks its own reference');
        check(await card(2).locator('.pp-job-link').getAttribute('href') === root + '/?job=2', 'Shared URL changed');
    }
    check(!errors.length, errors.join(' / '));
    return { checks, errors };
}
