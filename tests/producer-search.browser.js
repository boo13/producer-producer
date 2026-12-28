// Run with playwright-cli run-code --filename tests/producer-search.browser.js
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    page.setDefaultTimeout(5500);
    page.on('pageerror', error => errors.push(error.message));
    const base = {
        source: 'greenhouse', city: 'New York', state: 'NY', country: 'US', location_raw: 'New York, NY',
        first_seen: new Date().toISOString(), is_active: true, filter_status: 'pass', score: 72,
    };
    const jobs = [
        ['Fox Corporation', 'Senior Producer', 'FOX News Audio is one of our brands. Produce live news segments.'],
        ['CBS', 'Executive Producer, CBS News', 'Lead the newsroom. Work with producers on interview bookings.'],
        ['Netflix', 'Video Game Producer', 'Coordinate the release of new titles.'],
        ['Studio', 'Producer, Vodcast', 'Book guests and produce a weekly vodcast.'],
        ['Studio', 'Video Producer', 'Shoot and edit video stories.'],
        ['Studio', 'Producer', 'Work with the video editor. Report to the executive producer.'],
        ['Studio', 'Audio Producer', 'Lead the sound design and mixing for a weekly podcast.'],
        ['Studio', 'Video Editor', 'Edit the daily show. Use social media feeds and other sources to research guests.'],
        ['Studio', 'Producer', 'Cut short-form video clips for social media.'],
        ['CBS', 'Producer, CBS Sports', 'Develop the coverage plan for match days.'],
        ['Studio', 'Field Producer', 'Shoot interviews for a documentary.', {
            city: 'Newark', state: 'NJ', location_raw: 'Newark, NJ',
        }],
        ['Studio', 'Production Coordinator', 'Work with the video editor and coordinate studio bookings.'],
        ['Studio', 'Software Engineer', 'Our company produces podcasts. Build software for the newsroom.'],
    ].map(([company_name, title, description, location], index) => ({
        ...base, ...location, id: index + 1, company_name, title, description, description_cleaned: description,
        url: 'https://example.com/jobs/' + (index + 1),
    }));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json(jobs);
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    let checks = 0;
    for (const width of [390, 1320]) {
        const mobile = width < 600;
        await page.setViewportSize({ width, height: 820 });
        await page.goto(root + '/');
        const feed = mobile ? '#m-feed' : '#company-list';
        const input = (mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search';
        const cards = page.locator(feed + ' .pp-card-wrap');
        await cards.first().waitFor();
        const search = async (query, expected) => {
            await page.fill(input, query);
            await page.press(input, 'Enter');
            const actual = await cards.evaluateAll(items => items.map(item => Number(item.dataset.opportunityId)));
            if (actual.join() !== expected) throw new Error(width + ' ' + query + ' expected ' + expected + ' got ' + actual);
            checks++;
        };
        await search('Producer at Fox', '1');
        await search('Producer at CBS News', '2');
        await search('EP', '2');
        await search('sr producer', '1');
        await search('producer in New Jersey', '11');
        await search('producer in NJ', '11');
        await search('video game producer', '3');
        await search('audio producer', '7');
        await search('video editor', '8,5,9');
        await search('work with the video editor', '6,12');
        await search('work with producers', '2');
        const category = async name => {
            const selector = (mobile ? '#m-filters' : '#category-chips') + ' [data-category="' + name + '"]';
            if (mobile) await page.click('#show-filters');
            await page.click(selector);
            if (mobile) await page.click('#m-filter-dialog .settings-done');
        };
        await category('podcast');
        await search('podcasts', '4,7');
        await category('social');
        await search('', '9');
        await category('video');
        await search('video game producer', '');
        await category('all');
        await search('', jobs.map(job => job.id).join());
    }
    if (errors.length) throw new Error(errors.join('\n'));
    return { checks, errors };
}
