// Production work in the job itself should outrank a publisher's list of brands.
async page => {
    const root = 'http://localhost:8080';
    const check = (ok, label) => { if (!ok) throw Error(label); };
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    const rows = [
        ['Senior Producer', 'The company operates CBS Sports, CNN, and TNT Sports. The streaming service combines live sports, entertainment and news.'],
        ['Creative Producer', 'Produce athlete profiles for the winter games.'],
        ['Producer, Pre/Post Game Shows', 'Lead pre-game and post-game television programming.'],
        ['Senior Producer, CBS Sports', 'Plan and oversee live sports television programming.'],
        ['Lead Producer, Games', 'Create mobile games with innovative visual storytelling.'],
        ['News Producer', 'The company distributes radio news and podcasts. Cover debates on the Hill.'],
        ['Senior Producer', 'Produce radio shows for a local audience.'],
        ['Radio Producer', 'Produce and edit a morning newscast.'],
        ['Senior Producer', 'Work with radio producers when needed. Partner with showrunners on marketing.'],
        ['Executive Producer', 'You will show-run the series and manage production.'],
        ['Senior Producer, CBS Mornings', 'Produce original news content, primarily for broadcast, including filming interviews.'],
        ['Executive Producer', 'Our studio produces podcasts, live events and newsletters. Plan an interview show.'],
        ['Producer, Events', 'Manage live events and book speakers. You will have experience producing live events.'],
        ['Producer, Overnights', 'You will be offered the following shift:\nSaturday - 6:30 PM, ET - 3:00 AM, ET\n' +
            'Sunday - 6:30 PM, ET - 5:00 AM, ET\nMonday - 10:00 PM, ET - 5:00 AM, ET\n' +
            'Tuesday - 10:00 PM, ET - 5:00 AM, ET\nWednesday - 10:00 PM, ET - 5:00 AM, ET\n' +
            'Flexibility to work daytime, overnight, and weekend shifts'],
        ['Producer, Daytime', 'Produce a weekday show.'],
        ['Associate Content Producer', '2 News is looking for an associate content producer. Develop local newscasts.'],
        ['Crew Producer', 'Produce short newscasts. Supervise and execute live shots.'],
        ['Producer', 'Plan the story lineup. Our network also operates sports, TV, radio, and music stations.'],
    ];
    const jobs = rows.map(([title, description], index) => ({
        title, description, company_name: 'Studio', id: index + 1, first_seen: new Date().toISOString(),
        city: 'New York', state: 'NY', country: 'US', location_raw: 'New York, NY', score: 70,
        is_active: true, filter_status: 'pass', source: 'greenhouse', url: 'https://example.invalid/jobs/' + (index + 1),
    }));
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) return json(jobs);
        return route.abort();
    });
    const cases = [
        ['sports producer', '2,3,4'], ['sports producers', '2,3,4'], ['live sports producer', '4'],
        ['sports broadcast producer', '3,4'], ['radio producer', '7,8'], ['showrunner', '10'], ['showrunners', '10'],
        ['live event producer', '13'], ['live events producer', '13'], ['daytime producer', '15'], ['overnight producer', '14'],
    ];
    let checks = 0;
    for (const width of [390, 1360]) {
        const feed = width < 768 ? '#m-feed' : '#company-list';
        const input = page.locator(width < 768 ? '#mobile-browse .listing-search' : '#desktop-browse .listing-search');
        const cards = page.locator(feed + ' .pp-card-wrap');
        const ids = () => cards.evaluateAll(items => items.map(el => Number(el.dataset.opportunityId)).sort((a, b) => a - b).join());
        await page.setViewportSize({ width, height: 844 });
        await page.goto(root + '/');
        await cards.first().waitFor();
        for (const [query, expected] of cases) {
            await input.fill(query);
            await input.press('Enter');
            const actual = await ids();
            check(actual === expected, width + ' ' + query + ' got ' + actual);
            checks++;
        }
        for (const [category, expected, excluded] of [['news', [16, 17], []], ['video', [3, 11, 17], [5]]]) {
            await page.goto(root + '/?category=' + category);
            await cards.first().waitFor();
            const jobs = (await ids()).split(',').map(Number);
            check(expected.every(id => jobs.includes(id)) && !excluded.some(id => jobs.includes(id)),
                width + ' ' + category + ' matched ' + jobs);
            checks++;
        }
        await page.goto(root + '/?q=broadcast+news+producer');
        await cards.first().waitFor();
        check((await ids()).split(',').includes('11'), 'Missed an explicit broadcast assignment');
        checks++;
    }
    check(!errors.length, errors.join(' / '));
    return { checks, errors };
}
