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
        ['Producer', 'Write and edit scripts, headlines and show intros.'],
        ['Producer', 'Edit video and audio for our daily program.'],
        ['Producer', 'Edit scripts and produce or mix audio.'],
        ['Producer', 'Write edit scripts for other editors.'],
        ['Producer', 'Book talent for a weekly interview series.'],
        ['Producer', 'Work with the talent booking manager.'],
        ['Producer', 'Operate DSLR and full-frame camera systems on location.'],
        ['Producer', 'Appear on camera and direct a camera operator.'],
        ['Producer', 'Coach reporters on how to edit video clips.'],
        ['Producer', 'Oversee a team of editors who edit video content.'],
        ['Producer', 'Proficiency in editing software is a plus.'],
        ['Presenter', 'Produce live cut-ins, special segments and guest interviews.'],
        ['Senior Producer', 'Write and edit video copy as needed.'],
        ['Producer', 'Review and copy edit news scripts before publication.'],
        ['Producer', 'Edit original and repurposed video content.'],
        ['Producer', 'We need a shooter to film our guests.'],
        ['Producer', 'Work with production teams who are responsible for editing video.'],
        ['Producer', 'Create, edit, and produce material for digital channels.'],
        ['Producer', 'Produce segments for the weekend show.'],
        ['Producer', 'Preferred experience editing video clips.'],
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
        ['producer who edits', '3,19,21,22,23,33,34,35,38'],
        ['producer who edits video', '3,22,35'], ['producer who edits videos', '3,22,35'],
        ['producer who cuts video', '3,22,35'], ['producer who edits audio', '22'],
        ['producer who edits video and audio', '22'], ['producer who edits scripts', '21,23,34'],
        ['producer who writes', '4,21,24,33'], ['producer who writes scripts', '21,24'],
        ['producer that shoots', '1,2,3,4,16'], ['producer who shoots and edits', '3'],
        ['producer who can shoot', '1,2,3,4,16'], ['producer who can shoot and edit', '3'],
        ['producer/shooter/editor', '3'], ['shoot and edit producer', '3'],
        ['producer who can edit audio', '22'], ['producer who can write scripts', '21,24'],
        ['producer who can shoot video and edit it', '3'], ['producer who can shoot & edit', '3'],
        ['producer who can film and edit', '3'], ['producer who can edit and shoot footage', '3'],
        ['producer that shoots and edits video', '3'], ['producer who edits audio New York', '22'],
        ['producer with camera experience', '27'], ['producer who books talent', '25'],
        ['book talent', '25'], ['producer booking talent', '25'], ['produce segments', '32,39'],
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
        await page.goto(root + '/?q=producer+who+edits+audio&locations=extended');
        await cards.first().waitFor();
        check(await ids() === '22', 'A shared search lost the type of editing');
        checks++;
    }
    check(!errors.length, errors.join(' / '));
    return { checks, errors };
}
