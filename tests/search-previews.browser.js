// Check the social preview, its script-free link and the recipient's actual board.
async page => {
    const origin = 'http://localhost:8080';
    const published = 'https://producer-producer.com';
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const routes = [
        ['nyc-producers', 'category=producer', 'Producer jobs in the NYC area'],
        ['nyc-news', 'category=news', 'News jobs in the NYC area'],
        ['nyc-podcasts', 'category=podcast', 'Podcast jobs in the NYC area'],
        ['nyc-video', 'category=video', 'Video jobs in the NYC area'],
        ['nyc-social', 'category=social', 'Social media jobs in the NYC area'],
        ['remote', 'locations=remote', 'Remote media jobs'],
        ['producers', 'category=producer&locations=extended', 'Producer jobs across all locations'],
        ['remote-producers', 'category=producer&locations=remote', 'Remote producer jobs'],
        ['podcasts', 'category=podcast&locations=extended', 'Podcast jobs across all locations'],
        ['all-locations', 'locations=extended', 'Media jobs across all locations'],
    ];
    const jobs = ['News Producer', 'Podcast Producer', 'Video Editor', 'Social Media Producer', 'Remote Producer',
        'Podcast Editor', 'Producer'].map((title, i) => ({
        id: i + 1, title, company_name: 'Newsroom', source: 'greenhouse', first_seen: new Date().toISOString(),
        city: i < 4 ? 'New York' : 'Atlanta', state: i < 4 ? 'NY' : 'GA', is_remote: i === 4 || i === 5,
        filter_status: i < 4 ? 'pass' : 'exception', score: 90 - i, is_active: true,
        description: 'Work with a team of editors.', url: 'https://example.invalid/jobs/' + (i + 1),
    }));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(7000);
    let blockScript = false;
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === published) {
            const response = await route.fetch({ url: origin + url.pathname + url.search, maxRedirects: 0 });
            if (blockScript && url.pathname.startsWith('/jobs/')) {
                return route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': "script-src 'none'" } });
            }
            return route.fulfill({ response });
        }
        const json = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) {
            const status = url.searchParams.get('filter_status') || 'pass';
            return json(url.searchParams.get('window') === 'older' ? [] : jobs.filter(j => j.filter_status === status));
        }
        return route.abort();
    });
    await page.addInitScript(() => {
        window.copied = [];
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: url => window.copied.push(url) } });
    });
    let checks = 0;
    for (const width of [320, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        const feed = width < 768 ? '#m-feed' : '#company-list';
        const share = page.locator('.pp-search-link:visible');
        const readBoard = async () => {
            await share.waitFor();
            const ids = await page.locator(feed + ' .pp-card-wrap').evaluateAll(cards => cards.map(c => c.dataset.opportunityId));
            check(ids.length && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Board ' + page.url());
            return ids.join();
        };
        for (const [slug, query, title] of routes) {
            const preview = published + '/jobs/' + slug + '/';
            const target = published + '/?' + query;
            await page.goto(target + '&private=1#private');
            const original = await readBoard();
            check(await share.getAttribute('href') === preview, 'Share target ' + slug);
            await share.click();
            check(await page.evaluate(() => window.copied[0]) === preview, 'Copied URL ' + slug);
            blockScript = true;
            const response = await page.goto(preview);
            check(response.status() === 200 && await page.title() === title + ' · Producer-Producer', 'Title ' + slug);
            const props = await page.evaluate(() => {
                const value = name => document.querySelector('meta[property="og:' + name + '"]')?.content;
                return { title: value('title'), description: value('description'), image: value('image'), url: value('url'),
                    canonical: document.querySelector('link[rel="canonical"]').href, link: document.querySelector('a.legal-link').href };
            });
            check(props.title === await page.title() && props.description && props.url === preview && props.canonical === preview &&
                props.image.startsWith(published + '/assets/og-image.png') && props.link === target, 'Preview ' + slug);
            blockScript = false;
            await page.goto(preview + '?private=1#private', { waitUntil: 'commit' });
            await page.waitForURL(target);
            check(await readBoard() === original, 'Different results ' + slug);
            checks++;
        }
        for (const query of ['category=producer&q=news', 'min_score=55&category=producer',
            'category=producer&locations=extended&older=1', 'sort=posted&locations=remote', 'category=video&locations=extended']) {
            const target = published + '/?' + query;
            await page.goto(target + '&private=1#private');
            await readBoard();
            check(await share.getAttribute('href') === target, 'Lost a filter ' + query);
            checks++;
        }
    }
    check(!errors.length, errors.join('; '));
    return { checks, errors };
}
