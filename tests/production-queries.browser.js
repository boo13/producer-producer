// Local fixture only. No external APIs or employer descriptions are needed.
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(5500);
    const rows = [
        ['CBS', 'Senior Producer, CBS Mornings', 'Prepare the interview team for the morning broadcast.', 'Washington', 'DC'],
        ['CBS', 'Producer, Capitol Desk', 'The company distributes radio news and podcasts. Cover debates on the Hill.', 'Washington', 'DC'],
        ['CBS', 'Producer, Sports Podcasts', 'Research news and statistics for our baseball panel. We are a tech-forward organization.', 'Fort Lauderdale', 'FL'],
        ['NBCUniversal', 'Producer, TODAY', 'Produce segments before air. The shift runs overnight.'],
        ['NBCUniversal', 'Field Producer, Dateline', 'Travel and work nights when needed.'],
        ['Vox Media', 'Video Producer, Pivot', 'Cut video interviews for the podcast production team. Familiarity with tech content helps given the show’s subject matter.'],
        ['Vox Media', 'Executive Producer, Local Voices', 'Lead our politics podcast and publish a full-length video each week.'],
        ['Vox Media', 'Producer, Open Studio', 'Produce a weekly video podcast. Coordinate with executive assistants.'],
        ['Politico', 'Producer, Audio/Video', 'We are seeking a video producer/editor. Run the recording of a daily tech news podcast.'],
        ['The New York Times', 'Video Editor', 'Edit video material for each episode of the weekly podcast.'],
        ['Studio', 'Art Director', 'Approve illustrations. Excellent writing and editing skills. Supervise a video team.'],
        ['Studio', 'Lifestyle Show Producer', 'Pivot quickly when a guest cancels. Plan the stories on air today.'],
        ['MLB Network', 'Producer, Game Recap', 'Prepare the studio for baseball coverage.', 'Kansas City', 'MO'],
        ['Business Insider', 'Deputy Executive Producer, News & Vodcast', 'Lead the editorial team on the evening video series.'],
        ['Studio', 'Studio Producer', 'Prepare interview guests before the evening broadcast.', 'Seattle', 'WA'],
    ];
    const today = new Date().toISOString();
    const yesterday = new Date(Date.now() - 86400000).toISOString();
    const jobs = rows.map(([company_name, title, description, city = 'New York', state = 'NY'], i) => ({
        id: i + 1, company_name, title, description, description_cleaned: description,
        city, state, country: 'US', location_raw: city + ', ' + state, first_seen: [0, 6, 8].includes(i) ? today : yesterday,
        posted_date: i === 8 ? today : i === 6 ? undefined : yesterday,
        is_active: true, filter_status: state === 'NY' ? 'pass' : 'exception', score: 73,
        source: 'greenhouse', url: 'https://example.invalid/job/' + (i + 1),
    }));
    const cases = [
        ['CBS morning show producer in DC', '1'], ['producer at CBS Mornings in NYC', ''],
        ['producer at CBS Mornings', '1'], ['producer on Today Show', '4'],
        ['today show jobs', '4'], ['NBC TODAY', '4'], ['CBS morning show', '1'],
        ['producer jobs today', '1,7,9'], ['posted today', '9'], ['added today', '1,7,9'],
        ['podcast producer jobs today', '7,9'], ['producer posted today in NYC', '9'],
        ['today show jobs posted today', ''], ['producer added today in DC', '1'],
        ['producer at MLB in Kansas City', '13'], ['producer at MLB in New York', ''],
        ['Pivot producer', '6'], ['podcast EP at Vox', '7'],
        ['podcast producer at CBS', '3'], ['podcast producer at CBS in DC', ''],
        ['producer for news podcasts', '9,14'], ['tech podcast producer', '6,9'],
        ['tech podcast producer at Vox in NYC', '6'], ['daily tech podcast producer at POLITICO', '9'],
        ['video editing jobs', '6,9,10'], ['video editor for podcasts', '6,9,10'],
        ['night shift producer at NBC in NYC', '4,5'], ['overnight producer at NBC in NYC', '4'],
        ['podcast producer at Business Insider', '14'], ['video podcast producer at Vox', '6,7,8'],
        ['producer in Washington State', '15'], ['producer in WA', '15'],
        ['producer at CBS Mornings in Washington State', ''], ['producer at CBS Mornings in DC', '1'],
        ['video editing jobs at NYT in NY', '10'], ['video editor at New York Times in Washington DC', ''],
    ];
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') {
            const status = url.searchParams.get('filter_status') || 'pass';
            return json(jobs.filter(job => job.filter_status === status));
        }
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        return id ? json(jobs[Number(id) - 1]) : route.abort();
    });
    for (const width of [390, 1280]) {
        const mobile = width < 600;
        const feed = mobile ? '#m-feed' : '#company-list';
        const input = (mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search';
        const cards = page.locator(feed + ' .pp-card-wrap');
        await page.setViewportSize({ width, height: 820 });
        await page.goto(root + '/?locations=extended');
        await page.locator(feed + ' [data-opportunity-id="13"]').waitFor();
        for (const [query, expected] of cases) {
            await page.fill(input, query);
            await page.press(input, 'Enter');
            const actual = await cards.evaluateAll(els => els.map(el => Number(el.dataset.opportunityId)).sort((a,b) => a-b).join());
            if (actual !== expected) throw new Error(width + ' ' + query + ' expected ' + expected + ' got ' + actual);
        }
    }
    if (errors.length) throw new Error(errors.join('\n'));
    return { checks: cases.length * 2 };
}
