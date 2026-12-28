// Match the work a producer will do, including the actual employer language.
async page => {
    const root = 'http://localhost:8080';
    const check = (ok, label) => { if (!ok) throw Error(label); };
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    const rows = [
        ['Shooter / Producer', 'Plan live programming.'],
        ['Field Producer', 'Serve as a highly skilled shooter in the field.'],
        ['Producer', 'Shoot and edit video interviews.'],
        ['Senior Producer', 'Write, shoot, and produce stories.'],
        ['Video Producer', 'Manage a camera crew during field shoots.'],
        ['Producer', 'Hire a videographer to shoot and edit video interviews.'],
        ['Producer', 'Experience shooting interviews preferred.'],
        ['Producer', 'You will not shoot and edit video interviews.'],
        ['Senior Booking Producer', 'Proactively pitch and book timely interview ideas and guests.'],
        ['Executive Producer', 'Help coordinate guest booking and logistics.'],
        ['Producer', 'Help book interview guests.'],
        ['Producer', 'Guest booking is not required.'],
        ['Editor', 'Book guests for this show.'],
        ['Producer', 'Manage guest invitations and book studios.'],
        ['Producer', 'Work in the control room during live broadcasts.'],
        ['Video Producer', 'Shoot video and produce short clips.'],
        ['Producer', 'We do not book guests for this show.'],
        ['Producer', 'Experience shooting interviews is a plus.'],
        ['Senior Producer', 'Guide teams during shoots, coordinate talent, and edit interviews.'],
        ['Producer', 'Hire a camera operator to shoot interviews.'],
    ];
    const jobs = rows.map(([title, description], index) => ({
        title, description, is_remote: false, company_name: 'Studio', id: index + 1, first_seen: new Date().toISOString(),
        city: 'New York', state: 'NY', country: 'US', location_raw: 'New York, NY', score: 70,
        is_active: true, filter_status: 'pass', source: 'greenhouse', url: 'https://example.invalid/jobs/' + (index + 1),
    }));
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) return json(url.searchParams.has('filter_status') ? [] : jobs);
        return route.abort();
    });
    const cases = [
        ['shooter producer', '1,2,3,4,16'], ['producer who shoots', '1,2,3,4,16'],
        ['field producer shooter', '2'], ['senior producer who shoots', '4'],
        ['video producer shooter', '16'], ['booking producer', '9'],
        ['book guests', '9,10,11,13'], ['producer book guests', '9,10,11'],
        ['producer who books guests', '9,10,11'], ['producer booking guests', '9,10,11'],
        ['guest booking producer', '9,10,11'], ['senior producer book guests', '9'],
        ['executive producer who books guests', '10'],
        ['producer control rooms', '15'], ['producer control room', '15'],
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
            if (query === 'producer book guests' || query === 'producer who shoots') {
                const evidence = await cards.locator('.pp-search-excerpt').allTextContents();
                const needed = query === 'producer book guests' ? 3 : 4;
                check(evidence.length === needed, 'Missing quoted duties in ' + query);
                check(evidence.every(line => /book|shoot/i.test(line)), 'Unrelated excerpt in ' + query);
            }
            checks++;
        }
        await page.goto(root + '/?q=producer+who+shoots&locations=extended');
        await cards.first().waitFor();
        check(await ids() === '1,2,3,4,16', 'A shared search lost the requested camera work');
        checks++;
    }
    check(!errors.length, errors.join(' / '));
    return { checks, errors };
}
