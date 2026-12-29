// A producer’s title, hands-on assignment, and close collaborators are separate evidence.
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const rows = [
        ['Coordinating Producer','Lead the show.'],
        ['Coordinating News Producer','Manage the daily forecast.'],
        ['Producer','We are hiring a coordinating producer for the afternoon broadcast.'],
        ['Producer','Coordinate testing and approvals, coordinating with hosts.'],
        ['News Producer','Work directly with the Executive Producer and Senior Producers.'],
        ['Producer','We are looking for a producer to support an executive news producer.'],
        ['Producer','We are seeking an executive news producer.'],
        ['Executive Producer, Games','Coordinate with the games team.'],
        ['Field Producer','Lead a location crew.'],
        ['Producer','Serve as a strong field producer and manage the crew.'],
        ['Producer','You will field-produce live reports.'],
        ['Producer','Field producing and shooting is part of your role.'],
        ['Producer','Previous work experience as a field producer is valued.'],
        ['Producer','Direct the field producing team.'],
        ['Producer','We are hiring a producer to assist a field producer.'],
        ['Producer','Work with freelancers who can field-produce stories.'],
        ['Producer','Field producing preferred.'],
        ['Producer','You do not need to field produce.'],
        ['Line Producer','Lead the broadcast.'],
        ['Producer','Line produce live newscasts as needed.'],
        ['Producer','Experience in line-production is required.'],
        ['Producer','Experience in line production is not required.'],
        ['Producer','Mentor staff including Line Producers.'],
        ['Producer','Oversee producers who line produce the show.'],
        ['Assistant Producer','Work closely with the producer.'],
        ['Associate Producer','Handle the schedule.'],
        ['Producer','We are hiring for a field producer role.'],
        ['Assistant to the Executive Producer','Manage the executive’s calendar.'],
        ['Executive Producer Assistant','Manage the executive’s calendar.'],
        ['Producer','Our company has experience in line production.'],
        ['Producer','You need not field produce.'],
        ['Producer','The camera team will field produce interviews.'],
        ['Producer','The role is to coordinate and supervise line producing staff.'],
        ['Producer','We are hiring an executive producer assistant.'],
        ['Producer','Our agency has experience in line production.'],
        ['Producer','We hire an editor with experience in line production.'],
        ['Producer','The field producing team will take the assignment.'],
        ['Assistant to the Field Producer','Provide administrative support.'],
        ['Producer','You will oversee a contractor who can field produce.']
    ];
    const jobs = rows.map(([title, description], i) => ({
        id: i + 1, company_name: 'Studio', source: 'greenhouse', title, description,
        is_active: true, is_remote: false, filter_status: 'pass',
        city: 'New York', state: 'NY', country: 'US',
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
        ['coordinating producer','1,2,3'],['coordinating producer jobs','1,2,3'],
        ['coordinating news producer','2'],['executive news producer','7'],
        ['executive producer','7,8'],['assistant producer','25'],['associate producer','26'],
        ['field producer','9,10,27'],
        ['producer who can field produce','9,10,11,12,27'],['field producing','9,10,11,12,27'],
        ['field producing producer','9,10,11,12,27'],['producer who field produces','9,10,11,12,27'],
        ['line producer','19'],['producer who can line produce','19,20,21'],['line producing jobs','19,20,21']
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
            ['producer who can field produce', '9,10,11,12,27', 'field-produce live reports'],
            ['producer who can line produce', '19,20,21', 'Experience in line-production'],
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
