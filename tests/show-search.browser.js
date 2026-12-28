// Confirm named show assignments and distinguish required credentials from preferences.
async page => {
    const root = 'http://localhost:8080';
    const check = (ok, label) => { if (!ok) throw Error(label); };
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    const rows = [
        ['Senior Social Media Producer', 'The Senior Social Media Producer will produce, write, and edit social media content and copy for 60 MINUTES across Instagram and TikTok.'],
        ['Video Editor, 60 Minutes', 'Edit interviews.'],
        ['Local News Producer', 'We reach millions each week with 60 Minutes, CBS Mornings, CBS News Streaming, and CBS Saturday Morning.'],
        ['WGA Line Producer', 'CBS News Streaming is seeking a New York-based WGA Line Producer to join our 24/7 news coverage team.\n5+ years of experience producing and writing copy for a national broadcast network\nFluency using ENPS is a must'],
        ['Field Producer, Dateline', 'Report and produce stories for the show.'],
        ['Senior Video Producer, Pivot', 'Produce a weekly podcast.'],
        ['Senior Entertainment Producer', 'Book interviews for the magazine.\nThis is a position covered under the Writers Guild of America, East, Collective Bargaining Agreement.'],
        ['Producer, B2B Digital Content', 'Produce weekly video segments.\nBachelor’s degree required\n10+ years of experience in social media, digital content, or a related role'],
        ['Remote Associate Director', 'Coordinate live broadcasts.\nRequired Qualifications:\nValid Driver’s License.\nPreferred Qualifications:\nA minimum of five years of production experience or network equivalent.'],
        ['Producer', 'Produce original documentaries.\nPreferred Qualifications:\nBachelor’s degree preferred.'],
        ['Senior Producer, Newscast Evenings', 'The Senior Editor plays a key leadership role in shaping Newscast’s weekday afternoon and evening coverage during All Things Considered hours.'],
        ['Supervising Producer', 'Produce high-volume celebrity and editorial video content, primarily for Esquire, while supporting additional Hearst Magazines titles.'],
        ['Temporary Video Producer', 'Our brands include Esquire and Elle. Produce videos for a client.'],
        ['Hybrid Senior/Line Producer', 'FOX News Media is looking for an experienced Hybrid Senior/Line Producer to help lead the editorial development and production of a weekly, one-on-one talk show featuring in-depth conversations.'],
        ['News Producer', 'Our network includes a weekly talk show and a morning newscast.'],
        ['Digital Content Producer, WABC', 'Manage breaking news coverage for abc7ny.com.'],
        ['Producer', 'New York Magazine is looking for a producer to make original videos.'],
        ['Video Producer', 'Work on a podcast for the New York Magazine audience.'],
        ['Producer, MLB Network', 'Lead the production of Kansas City Royals pre-game and post-game shows.'],
        ['Video Producer, Telemundo', 'Produce interviews in Spanish.'],
    ];
    const publishers = ['CBS', 'CBS', 'CBS', 'CBS', 'NBCUniversal', 'Vox Media', 'Hearst Magazines', 'NBCUniversal', 'ESPN', 'Studio', 'NPR', 'Hearst Magazines', 'Hearst Magazines', 'Fox Corporation', 'Fox Corporation', 'Disney', 'Vox Media', 'The Atlantic', 'MLB Network', 'NBCUniversal'];
    const jobs = rows.map(([title, description], index) => ({
        title, description, company_name: publishers[index], id: index + 1, first_seen: new Date().toISOString(),
        city: 'New York', state: 'NY', country: 'US', location_raw: 'New York, NY', score: 70,
        is_active: true, filter_status: 'pass', source: 'greenhouse', url: 'https://example.invalid/jobs/' + (index + 1),
    }));
    await page.addInitScript(() => {
        window.sent = [];
        Object.defineProperty(navigator, 'share', { configurable: true, value: async data => window.sent.push(data) });
    });
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) return json(url.searchParams.has('filter_status') ? [] : jobs);
        const id = url.pathname.match(/\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    const cases = [
        ['60 Minutes', '1,2'], ['producer on 60 Minutes', '1'],
        ['CBS News Streaming producer', '4'], ['NBC’s Dateline', '5'], ['Vox’s Pivot', '6'],
        ['producer on NPR’s All Things Considered', '11'], ['union producer', '7'],
        ['Esquire’s video producer', '12'], ['producer at Esquire', '12'], ['Hearst Esquire', '12'],
        ['weekly talk show', '14'], ['Fox weekly talk show producer', '14'], ['Fox hybrid producer', ''],
        ['ABC7 producer', '16'], ['New York Magazine producer', '17'], ['KC Royals producer', '19'],
        ['producer at Telemundo', '20'],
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
        for (const [id, summary] of [[1, '60 Minutes'], [4, 'CBS News Streaming'], [12, 'Esquire video'], [14, 'Weekly talk show']]) {
            const card = page.locator(feed + ' [data-opportunity-id="' + id + '"]');
            check((await card.locator('.pp-work-summary').allTextContents()).includes(summary), width + ' missing ' + summary);
            await card.locator('.pp-card-toggle').click();
            await card.locator('.pp-job-link').click();
            const message = await page.evaluate(() => window.sent.at(-1).text);
            check(message.split(summary).length === 2, 'Missing or repeated assignment ' + message);
            if (id === 4) check(message.includes('WGA Line Producer at CBS News Streaming'), 'Repeated employer ' + message);
            checks++;
        }
        check(!await page.locator(feed + ' [data-opportunity-id="13"] .pp-work-summary').count(), 'A brand portfolio is not a specific assignment.');
        for (const [id, label] of [[2, '60 Minutes'], [3, '60 Minutes'], [13, 'Esquire']]) {
            const card = page.locator(feed + ' [data-opportunity-id="' + id + '"]');
            await card.locator('.pp-card-toggle').click();
            await card.locator('.pp-job-link').click();
            const message = await page.evaluate(() => window.sent.at(-1).text);
            check(message.split(label).length === (id === 2 ? 2 : 1), 'Title or brand list duplicated ' + message);
            checks++;
        }
        for (const [query, expected] of cases) {
            await input.fill(query);
            await input.press('Enter');
            const actual = await ids();
            check(actual === expected, width + ' ' + query + ' got ' + actual);
            checks++;
        }
        for (const [id, required] of [
            [4, 'ENPS fluency required.'], [7, 'Represented by Writers Guild of America, East'],
            [8, 'Bachelor’s degree required.'], [9, 'Valid Driver’s License required. Preferred:'],
        ]) {
            await page.goto(root + '/?job=' + id);
            const card = page.locator(feed + ' [data-opportunity-id="' + id + '"]');
            await card.waitFor();
            if (!await card.locator('.pp-action-link').isVisible()) await card.locator('.pp-card-toggle').click();
            await card.locator('.pp-action-link').waitFor();
            const text = await card.innerText();
            check(text.includes(required), id + ' missing ' + required + ' ' + text.slice(0, 380));
            checks++;
        }
    }
    check(!errors.length, errors.join(' / '));
    return { checks, errors };
}
