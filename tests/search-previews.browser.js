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
        ['sports-producers', 'q=sports+producer&locations=extended', 'Sports producer jobs'],
        ['broadcast-producers', 'q=broadcast+news+producer&locations=extended', 'Broadcast news producer jobs'],
        ['radio-producers', 'q=radio+producer&locations=extended', 'Radio producer jobs'],
        ['podcast-producers', 'q=podcast+producer&locations=extended', 'Podcast producer jobs'],
        ['video-producers', 'q=video+producer&locations=extended', 'Video producer jobs'],
        ['shoot-and-edit', 'q=producer+who+can+shoot+and+edit&locations=extended&older=1', 'Producers who shoot and edit'],
        ['line-producing', 'q=producer+who+can+line+produce&locations=extended&older=1', 'Line producing jobs'],
        ['event-producers', 'q=live+events+producer&locations=extended', 'Live event producer jobs'],
        ['senior-producers', 'q=senior+producer&locations=extended', 'Senior producer jobs'],
        ['executive-producers', 'q=executive+producer&locations=extended', 'Executive producer jobs'],
        ['union-producers', 'q=union+producer&locations=extended', 'Union producer jobs'],
        ['fixed-term-producers', 'q=fixed+term+producer&locations=extended', 'Fixed-term producer jobs'],
        ['temporary-producers', 'q=temporary+producer&locations=extended', 'Temporary producer jobs'],
        ['producers-120k', 'q=producer+%24120k&locations=extended', 'Producer jobs starting at $120,000 a year'],
    ];
    const jobs = ['News Producer', 'Podcast Producer', 'Video Editor', 'Social Media Producer', 'Remote Producer',
        'Podcast Editor', 'Producer', 'Sports Producer', 'Broadcast News Producer', 'Radio Producer',
        'Video Producer', 'Live Events Producer', 'Senior Producer', 'Executive Producer'].map((title, i) => ({
        id: i + 1, title, company_name: 'Newsroom', source: 'greenhouse', first_seen: new Date().toISOString(),
        city: i < 4 ? 'New York' : 'Atlanta', state: i < 4 ? 'NY' : 'GA', is_remote: i === 4 || i === 5,
        filter_status: i < 4 ? 'pass' : 'exception', score: 90 - i, is_active: true,
        description: 'Work with a team of editors.', url: 'https://example.invalid/jobs/' + (i + 1),
    }));
    const errors = [];
    jobs[6].description = 'Union Status: Union role';
    jobs[6].salary_min = 120000;
    jobs[6].salary_max = 145000;
    jobs[6].salary_raw = '$120,000 – $145,000 per year';
    jobs[7].description = 'This is a non-staff, fixed term position without benefits based in Atlanta, GA.';
    jobs[10].description = 'Shoot and edit videos in-studio and in the field.';
    jobs[8].description = 'Line produce newscasts and manage timing in the control room.';
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(7000);
    let blockScript = false;
    const requests = [];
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
            requests.push(status);
            return json(url.searchParams.get('window') === 'older' ? [] : jobs.filter(j => j.filter_status === status));
        }
        return route.abort();
    });
    await page.addInitScript(() => {
        window.copied = [];
        window.sent = [];
        const native = window.innerWidth === 320 ? async data => window.sent.push(data) : undefined;
        Object.defineProperty(navigator, 'share', { configurable: true, value: native });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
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
        const mobile = width < 768;
        const controls = page.locator((mobile ? '#m-filters' : '.listings-rail') + ' .producer-searches');
        const category = page.locator((mobile ? '#m-filters' : '#category-chips') + ' [data-category="producer"]');
        requests.length = 0;
        await page.goto(published + '/');
        await page.locator(feed + ' .pp-card-wrap').first().waitFor();
        if (mobile) await page.locator('#show-filters').click();
        check(!await controls.isVisible() && requests.join() === 'pass', 'Default board made extra calls');
        const browse = page.locator('.category-label a:visible');
        check(await browse.count() === 1 && await browse.getAttribute('href') === '/jobs/', 'Missing directory');
        await browse.click();
        await page.waitForURL(published + '/jobs/');
        const shortcuts = await page.locator('nav:not(#comparisons) a').evaluateAll(links => links.map(a => a.pathname).sort());
        check(shortcuts.join() === routes.map(([slug]) => '/jobs/' + slug + '/').sort().join(), 'Directory differs from searches');
        check(requests.join() === 'pass', 'Directory fetched listings');
        requests.length = 0;
        await page.goto(published + '/');
        await page.locator(feed + ' .pp-card-wrap').first().waitFor();
        if (mobile) await page.locator('#show-filters').click();
        for (const [i, slug] of ['broadcast-producers', 'video-producers', 'fixed-term-producers', 'producers-120k'].entries()) {
            if (i) {
                if (mobile) await page.locator('#show-filters').click();
                await page.locator('.listing-reset:visible').click();
            }
            await category.click();
            await controls.waitFor();
            check((await controls.innerText()).includes('Across all locations'), 'Missing shortcut scope');
            const button = controls.locator('button').nth(i);
            if (i === 0) {
                await button.focus();
                await page.keyboard.press('Enter');
            } else await button.click();
            const target = routes.find(r => r[0] === slug)[2];
            const expected = published + '/jobs/' + slug + '/';
            await page.locator('.pp-search-link[href="' + expected + '"]:visible').waitFor();
            const ids = await readBoard();
            check(!await controls.isVisible() && new URL(page.url()).searchParams.get('locations') === 'extended',
                'Shortcut did not open the correct scope for ' + target);
            check(ids.split(',').includes(['9', '11', '8', '7'][i]), 'Missing regional job for ' + slug);
            check(!mobile || !await page.locator('#m-filter-dialog').isVisible(), 'Dialog remained open');
            check(requests.join() === 'pass,exception', 'Unexpected additional requests for ' + slug);
            checks++;
        }
        for (const [slug, query, title] of routes) {
            const preview = published + '/jobs/' + slug + '/';
            const target = published + '/?' + query;
            await page.goto(target + '&private=1#private');
            const original = await readBoard();
            check(await share.getAttribute('href') === preview, 'Share target ' + slug);
            await share.click();
            if (width === 320) {
                const sent = await page.evaluate(() => window.sent[0]);
                check(sent.url === preview && sent.title === title + ' · Producer-Producer', 'Shared preview ' + slug);
                check(!sent.text.includes('private'), 'Private filters shared on ' + slug);
            } else {
                check(await page.evaluate(() => window.copied[0]) === preview, 'Copied URL ' + slug);
            }
            blockScript = true;
            const response = await page.goto(preview);
            check(response.status() === 200 && await page.title() === title + ' · Producer-Producer', 'Title ' + slug);
            const props = await page.evaluate(async () => {
                const value = name => document.querySelector('meta[property="og:' + name + '"]')?.content;
                const cover = new Image();
                cover.src = value('image');
                await cover.decode();
                return { title: value('title'), description: value('description'), image: value('image'), url: value('url'),
                    alt: value('image:alt'), twitter: document.querySelector('meta[name="twitter:image"]').content,
                    size: [cover.naturalWidth, cover.naturalHeight].join('x'),
                    canonical: document.querySelector('link[rel="canonical"]').href, link: document.querySelector('a.legal-link').href };
            });
            const release = ['podcast-producers', 'temporary-producers'].includes(slug) ? '20261229-directory' :
                ['shoot-and-edit', 'line-producing'].includes(slug) ? '20261229-duties' : '20261228-roles';
            check(props.title === await page.title() && props.description && props.url === preview && props.canonical === preview &&
                props.image === published + '/assets/search-previews/' + slug + '.png?v=' + release &&
                props.twitter === props.image && props.alt.includes(title) && props.size === '1200x630' &&
                props.link === target, 'Preview ' + slug);
            blockScript = false;
            await page.goto(preview + '?private=1#private', { waitUntil: 'commit' });
            await page.waitForURL(target);
            check(await readBoard() === original, 'Different results ' + slug);
            const label = page.locator('#mobile-browse .pp-search-label');
            const compact = { 'shoot-and-edit': 'Shoot and edit', 'line-producing': 'Line produce',
                'broadcast-producers': 'Broadcast news' }[slug];
            if (mobile && compact) {
                const input = page.locator('#mobile-browse .listing-search');
                const full = new URL(target).searchParams.get('q');
                check(await label.innerText() === compact && await label.evaluate(el =>
                    el.scrollWidth <= el.clientWidth + 1 && el.getAttribute('aria-hidden') === 'true'), 'Clipped search ' + slug);
                check(await input.inputValue() === full, 'Lost the original query');
                if (slug === 'line-producing') {
                    await page.emulateMedia({ forcedColors: 'active' });
                    check(!await label.isVisible() && await input.evaluate(el =>
                        getComputedStyle(el).color !== 'rgba(0, 0, 0, 0)'), 'Overlapping high-contrast search');
                    await page.emulateMedia({ forcedColors: 'none' });
                }
                await input.click();
                check(!await label.isVisible() && await input.evaluate(el =>
                    getComputedStyle(el).color !== 'rgba(0, 0, 0, 0)'), 'Hidden query when typing');
                await input.press('Enter');
                check(await readBoard() === original && await share.getAttribute('href') === preview, 'Editing changed the link');
                await input.fill('producer');
                await input.press('Enter');
                check(!await label.isVisible() && await input.inputValue() === 'producer', 'Previous query survived');
            } else {
                check(!await label.isVisible(), 'Unexpected abbreviated query ' + slug);
            }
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
    // The phone hides the filter panel. A shared search should expose its
    // active criteria and let the recipient remove just one at a time.
    await page.setViewportSize({ width: 320, height: 568 });
    const actions = page.locator('#m-feed .pp-active-filter');
    const share = page.locator('#m-feed .pp-search-link');
    await page.goto(published + '/?category=producer&locations=extended');
    await share.waitFor();
    check(await actions.count() === 1 && await actions.innerText() === 'Producer ×', 'Hidden category');
    const buttonBounds = await actions.boundingBox();
    const linkBounds = await share.boundingBox();
    check(buttonBounds.height >= 44 && buttonBounds.y === linkBounds.y &&
        buttonBounds.x + buttonBounds.width <= linkBounds.x, 'Overlapping controls');
    await actions.focus();
    await page.keyboard.press('Enter');
    check(await page.evaluate(() => document.activeElement.id) === 'show-filters', 'Lost focus');
    check(await actions.count() === 0 && await share.getAttribute('href') === published + '/jobs/all-locations/',
        'Clearing category changed the scope');
    check(await page.locator('#m-feed .pp-card-wrap').count() === jobs.length, 'Did not restore all jobs');
    await page.goto(published + '/?category=producer&locations=remote&min_score=100');
    await actions.nth(1).waitFor();
    check(await share.count() === 0 && await actions.count() === 2, 'Cannot recover an empty search');
    await actions.nth(1).click();
    check(await share.getAttribute('href') === published + '/jobs/remote-producers/', 'Lost remote filter');
    await page.goto(published + '/?category=producer&q=news&locations=extended&min_score=70&older=1');
    await share.waitFor();
    check(await actions.count() === 3, 'Missing advanced filters');
    await actions.nth(2).click();
    await actions.nth(1).click();
    const params = new URL(page.url()).searchParams;
    check(params.get('locations') === 'extended' && params.get('q') === 'news' && params.get('category') === 'producer' &&
        !params.has('min_score') && !params.has('older'), 'Clearing advanced filters changed another setting');
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.locator('#company-list .pp-card-wrap').first().waitFor();
    check(await actions.count() === 0, 'Redundant controls on desktop');
    checks += 7;
    check(!errors.length, errors.join('; '));
    return { checks, errors };
}
