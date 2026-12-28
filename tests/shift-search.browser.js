// Production work in the job itself should outrank a publisher's list of brands.
async page => {
    const root = 'http://localhost:8080';
    const check = (ok, label) => { if (!ok) throw Error(label); };
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    const day = 'Our standard work schedule is Monday through Friday from 9 am ET - 5 pm ET.';
    const rows = [
        ['Producer', day],
        ['Producer, Newscast Evenings', 'The standard work schedule for this opportunity is Monday through Friday from 2 pm ET - 10 pm ET.'],
        ['Producer', day + '\nWeekend availability is required.'],
        ['Producer', 'Schedule: weekdays only.'],
        ['Producer', 'Support the morning shows Monday through Friday.'],
        ['Producer', 'This show airs weekdays only.'],
        ['Producer', 'Must work nights and weekends.'],
        ['Producer', day + '\nMust be able to work any shift, any day of the week.'],
        ['Producer', day + '\nOn-call weekends may be required.'],
        ['Producer', 'No weekends or nights.'],
        ['Producer', 'The shift for this position will start out on a Wed-Sun schedule before moving to weekdays after a period of time.'],
        ['Producer', 'The typical schedule includes Saturday and Sunday 10 a.m. to 8 p.m., as well as three flexible weekday shifts adding up to 40 hours weekly.'],
        ['Producer', 'Experienced in conducting remote interviews.'],
        ['Producer', 'Conduct interviews for a new podcast.'],
        ['Producer', day + '\nMust be willing to work nights as needed.'],
        ['Producer', day + '\nSome Saturdays and Sundays will be required.'],
        ['Weekend Producer', day],
        ['Editor', 'Work in a newsroom, including weekends.'],
        ['Producer', 'The news program airs on weekends.'],
    ];
    const jobs = rows.map(([title, description], index) => ({
        title, description, is_remote: index === 13, company_name: 'Studio', id: index + 1, first_seen: new Date().toISOString(),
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
        ['producer without weekends', '1,2,4,10,15'],
        ['no weekends producer', '1,2,4,10,15'], ['producer without working weekends', '1,2,4,10,15'],
        ['weekday producer', '1,2,4,10,15'], ['weekdays only producer', '1,2,4,10,15'],
        ['producer M-F', '1,2,4,10,15'], ['producer with weekends off', '1,2,4,10,15'],
        ['no weekends or nights', '1,10'], ['producer without weekends or overnights', '1,2'],
        ['weekend producer', '3,7,9,11,12,16,17'], ['night producer', '7,15'],
        ['work from home producer', '14'], ['producer WFH', '14'], ['producer work remotely', '14'],
        ['remote interviews', '13'], ['remote interview', '13'], ['producer remote interviews', '13'], ['remote interview', '13'], ['producer remote interviews', '13'], ['producer no weekends or nights NYC', '1,10'],
        ['producer no weekends or nights remote', ''],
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
            if (!expected) {
                check((await page.locator(feed).innerText()).includes('A job needs a stated schedule to match.'),
                    ('Missing explanation for an empty schedule search ' + query + ' ' + await page.locator(feed).innerText()));
            }
            checks++;
        }
        await page.goto(root + '/?q=producer+without+weekends&locations=extended');
        await cards.first().waitFor();
        check(await ids() === '1,2,4,10,15', 'A shared search omitted the schedule constraint');
        checks++;
    }
    check(!errors.length, errors.join(' / '));
    return { checks, errors };
}
