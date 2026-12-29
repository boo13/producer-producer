// A dated employer selection is only useful while it answers the current search.
async page => {
    const origin = 'http://localhost:8080';
    page.setDefaultTimeout(5200);
    const errors = [];
    const assert = (ok, message) => { if (!ok) throw Error(message); };
    const checked = Date.parse('2026-12-28T23:17:49Z');
    const salaryEnd = Date.parse('2026-12-30T21:01:45Z');
    const employerCheck = Date.parse('2026-12-29T04:57:09Z');
    const localEnd = Date.parse('2026-12-30T22:17:49Z');
    const job = {
        id: 1, title: 'Producer', company_name: 'Studio', source: 'greenhouse',
        city: 'New York', state: 'NY', country: 'US', is_remote: false, filter_status: 'pass',
        salary_min: 90000, salary_max: 110000, salary_raw: '$90,000 - $110,000',
        first_seen: '2026-12-28T10:00:00Z', score: 90, is_active: true, url: 'https://example.invalid/1',
        description: 'Write and produce news stories for a weekly program.',
    };
    const jobs = [job, ...['Video Producer', 'Broadcast News Producer'].map((title, i) => ({
        ...job, title, id: i + 2, city: 'Atlanta', state: 'GA', filter_status: 'exception',
        url: 'https://example.invalid/' + (i + 2),
    }))];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(time => {
        window.at = time;
        Date.now = () => window.at;
    }, checked);
    await page.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.origin === origin) return route.continue();
        if (u.hostname === 'fonts.googleapis.com') return route.abort();
        if (u.pathname === '/v1/opportunities/producer-pay') return route.fulfill({status: 404, json: {detail: 'Not Found'}});
        if (!u.pathname.endsWith('/opportunities/feed') && !u.pathname.endsWith('/health')) return route.abort();
        const result = u.pathname.endsWith('/health') ? { status: 'ok' } :
            u.searchParams.get('window') ? [] : jobs.filter(j => j.filter_status === (u.searchParams.get('filter_status') || 'pass'));
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify(result) });
    });
    const at = async (time, event = 'visibilitychange') => page.evaluate(([now, name]) => {
        window.at = now;
        (name === 'pageshow' ? window : document).dispatchEvent(new Event(name));
    }, [time, event]);
    const link = page.locator('.pp-selection:visible');
    const search = q => '/?locations=extended&q=' + encodeURIComponent(q);
    for (const width of [320, 390, 768, 1440]) {
        const mobile = width < 768;
        await page.setViewportSize({ width, height: 780 });
        await page.goto(origin + '/');
        await page.locator('.pp-card-wrap:visible').waitFor();
        assert(!await link.count(), 'Selections in the default feed');
        if (mobile) await page.locator('#show-filters').click();
        const category = page.locator('[data-category="producer"]:visible');
        await category.click();
        const group = page.locator('.producer-searches:visible');
        await group.waitFor();
        const destinations = await link.evaluateAll(links => links.map(x => x.getAttribute('href')));
        assert(destinations.join() === '/jobs/under-100k/,/jobs/local-producers/', 'Incorrect shortcuts ' + width);
        assert(await link.evaluateAll(links => links.every(x => x.getBoundingClientRect().height >= 44 &&
            x.getBoundingClientRect().right <= innerWidth)), 'Small or overflowing shortcuts');
        for (const a of await link.all()) {
            await a.focus();
            assert(await a.evaluate(el => el === document.activeElement), 'Inaccessible shortcut');
        }
        await at(employerCheck);
        const direct = page.locator('.pp-selection[href="/jobs/producer-openings/"]:visible');
        assert(await link.count() === 3 && await direct.isVisible() &&
            await direct.evaluate(el => el.getBoundingClientRect().height >= 44 && el.getBoundingClientRect().right <= innerWidth),
        'Employer link is missing or clipped');
        await at(salaryEnd);
        assert(await link.count() === 3, 'Salary search was tied to a dated edition');
        await at(localEnd, 'pageshow');
        assert(await link.count() === 2 && await direct.isVisible(), 'Inconsistent edition dates');
        await at(employerCheck + 48 * 3600000);
        assert(await link.count() === 1 && await link.textContent() === 'Under $100k', 'Old picks stayed active');
        await at(checked);
        await link.last().click();
        await page.locator('#edition article:visible').first().waitFor();
        assert(await page.locator('#edition article:visible').count() === 8, 'Wrong local destination');
        await page.goBack();
        for (const query of ['producer under $100k', 'producer jobs under $100,000', 'producers below 100k']) {
            await page.goto(origin + search(query));
            await link.waitFor();
            assert(await link.count() === 1 && await link.getAttribute('href') === '/jobs/under-100k/',
                'Incorrect empty state for ' + query);
        }
        await at(salaryEnd - 1);
        assert(await link.count() === 1, 'Hidden early');
        await at(salaryEnd);
        assert(await link.count() === 1, 'Live salary link disappeared');
        await at(checked);
        await link.click();
        await page.locator('#edition article:visible').first().waitFor();
        assert(await page.locator('#edition article:visible').count() === 10, 'Wrong salary destination');
        for (const url of [
            search('podcast producer under $100k'), search('producer under $100k in Los Angeles'),
            search('producer under $100k remote'), search('producer under $90k'), search('producer under $112k'),
            search('producer under $100k') + '&min_score=95', search('producer under $100k') + '&category=video',
            search('producer under $100k') + '&older=1', search('producer under $100k') + '&sort=pay',
            search('producer up to $100k'), search('producer $100k or less'),
            '/?locations=remote&q=producer+under+%24100k', '/?q=producer+under+%24100k',
        ]) {
            await page.goto(origin + url);
            await page.locator('.pp-card-wrap:visible, .empty-state:visible, .m-empty:visible').first().waitFor();
            assert(!await link.count(), 'Unrelated selection ' + url);
        }
        await page.goto(origin + search('producer under $100k'));
        await link.waitFor();
        await page.locator('[data-status="saved"]:visible').click();
        await page.locator('[data-status="saved"][aria-pressed="true"]:visible').waitFor();
        assert(!await link.count(), 'An employer selection appeared in saved history');
        for (const [query, path, size] of [
            ['video producer', 'video-journalism', 4],
            ['broadcast news producer', 'producer-schedules', 3],
        ]) {
            await at(checked + 3600000);
            await page.goto(origin + search(query));
            await link.waitFor();
            const share = page.locator('.pp-search-link:visible');
            assert(await share.getAttribute('href') === origin + '/?q=' + query.replaceAll(' ', '+') +
                '&locations=extended', 'The comparison replaced the shared search');
            assert(await link.getAttribute('href') === '/jobs/' + path + '/', 'Wrong comparison for ' + query);
            const box = await link.boundingBox();
            const shareBox = await share.boundingBox();
            assert(box.height >= 44 && box.x + box.width <= width && shareBox.x + shareBox.width <= width &&
                box.x + box.width <= shareBox.x && Math.abs(shareBox.y - box.y) <= 1, 'Crowded links ' + width);
            await link.click();
            await page.locator('#edition article:visible').first().waitFor();
            assert(await page.locator('#edition article:visible').count() === size, 'Wrong comparison size');
            const start = Date.parse(await page.locator('#edition').getAttribute('data-checked'));
            const end = start + 48 * 3600000;
            await page.goBack();
            await link.waitFor();
            await at(start - 1);
            assert(!await link.count(), 'Comparison appeared before its check');
            await at(end - 1);
            assert(await link.count() === 1, 'Comparison expired early');
            await at(end);
            assert(!await link.count() && await share.count() === 1, 'Expired comparison or missing share');
        }
        await at(checked + 3600000);
        await page.goto(origin + search('video journalism'));
        await link.waitFor();
        assert(await link.getAttribute('href') === '/jobs/video-journalism/', 'Missing empty search recovery');
        for (const url of [
            search('video producer') + '&min_score=80', search('news producer') + '&older=1',
            search('news producer') + '&sort=pay', search('video producer') + '&category=news',
            search('video producer in Atlanta'), search('video producer $100k'), search('social video producer'),
            '/?q=video+producer', '/?q=video+producer&locations=remote',
        ]) {
            await page.goto(origin + url);
            await page.locator('.pp-card-wrap:visible, .empty-state:visible, .m-empty:visible').first().waitFor();
            assert(!await link.count(), 'Unexpected comparison for ' + url);
        }
    }
    assert(!errors.length, errors.join(' / '));
    return 'Relevant and expired employer selections, keyboard focus, mobile and desktop navigation';
}
