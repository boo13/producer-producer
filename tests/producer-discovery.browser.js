// Run with playwright-cli run-code --filename tests/producer-discovery.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6500);
    const check = (ok, info) => { if (!ok) throw Error(info); };
    const base = { company_name: 'Studio', source: 'workday', title: 'Producer', description: 'Produce a show.',
        is_active: true, is_remote: false, score: 75, filter_status: 'pass', city: 'New York', state: 'NY',
        country: 'US', first_seen: new Date().toISOString() };
    const jobs = [
        { id: 1, title: 'Video Editor', description: 'Edit remote interviews for our newsroom.' },
        { id: 2, company_name: 'NPR', title: 'Senior Producer, Newscast Evenings', city: 'Washington', state: 'DC' },
        { id: 3, company_name: 'Studio', title: 'News Producer', description: 'Remote candidates may also be considered.' },
        { id: 4, company_name: 'Netflix', title: 'Executive Producer (Games)', is_remote: true,
            city: 'Los Angeles', state: 'CA', filter_status: 'exception', description: 'Remote OK with regular travel to LA.' },
        { id: 5, company_name: 'Patagonia', title: 'Film Producer', is_remote: true, city: 'Ventura', state: 'CA',
            filter_status: 'exception', score: 68 },
        { id: 6, company_name: 'Studio', title: 'Producer', city: 'Knoxville', state: 'TN', filter_status: 'exception' },
        { id: 7, company_name: 'Warner Bros Discovery', department: 'CNN', title: 'News Producer' },
        { id: 8, company_name: 'The New York Post', title: 'Production Editor', description: 'Cover live TV.' },
        { id: 9, title: 'Digital Producer', is_remote: true, city: 'Austin', state: 'TX', filter_status: 'exception', score: 38 },
        { id: 10, title: 'Producer', city: 'Dallas', state: 'TX', is_remote: true, filter_status: 'exception' },
        { id: 11, title: 'Jobs Editor', description: 'Work on investigations covering the jobs market.' },
    ].map(job => ({ ...base, url: 'https://example.invalid/jobs/' + job.id, ...job }));
    const ago = days => new Date(Date.now() - days * 86400000).toISOString();
    const dates = [
        [1, 3, 12], [2, 8, 8], [3, 0.1, 0.2], [4, 6, 8], [5, 2, 3],
        [6, 8, 8], [7, 1, 1.5], [8, 7.1, 9], [9, 0.5, null], [10, 18, 18], [11, 7.5, 9],
    ];
    for (const [id, seen, posted] of dates) {
        jobs[id - 1].first_seen = ago(seen);
        if (posted) jobs[id - 1].posted_date = ago(posted);
    }
    const older = [10];
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') {
            const status = url.searchParams.get('filter_status') || 'pass';
            if (url.searchParams.get('window') === 'older') return json(jobs.filter(job => older.includes(job.id)));
            return json(jobs.filter(job => job.filter_status === status && !older.includes(job.id)));
        }
        if (path === '/opportunities/4') return json(jobs[3]);
        return route.abort();
    });
    await page.addInitScript(() => {
        window.copied = [];
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: value => {
            if (window.copyDenied) throw Error('Clipboard denied');
            window.copied.push(value);
        } } });
    });
    const cases = [
        ['jobs in Los Angeles', 'Los Angeles', '4'], ['Los Angeles jobs', 'Los Angeles', '4'],
        ['jobs in Washington DC', 'Washington DC', '2'], ['jobs at NPR', 'NPR', '2'],
        ['CNN jobs', 'CNN', '7'], ['jobs in Knoxville', 'Knoxville', '6'],
        ['remote jobs', 'remote', '3,4,5,9'], ['remote jobs in Los Angeles', 'remote in Los Angeles', '4'],
        ['jobs in California', 'California', '4,5'], ['New York Post jobs', 'New York Post', '8'],
    ];
    for (const width of [320, 390, 768, 1440]) {
        const mobile = width < 768;
        const feed = mobile ? '#m-feed' : '#company-list';
        const input = page.locator(mobile ? '#mobile-browse .listing-search' : '#desktop-browse .listing-search');
        const action = page.locator('.pp-search-remote:visible');
        const share = page.locator('.pp-search-link:visible');
        const ids = async () => page.locator(feed + ' .pp-card-wrap').evaluateAll(cards =>
            cards.map(card => Number(card.dataset.opportunityId)).sort((a, b) => a - b).join());
        const search = async value => {
            await input.fill(value);
            await input.press('Enter');
            await page.waitForFunction(q => new URLSearchParams(location.search).get('q') === q, value);
        };
        await page.setViewportSize({ width, height: 840 });
        await page.goto(origin + '/?locations=extended');
        await page.locator(feed + ' [data-opportunity-id="4"]').waitFor();
        if (width === 320 || width === 1440) {
            for (const [query, alias, expected] of cases) {
                await search(alias);
                const baseline = await ids();
                await search(query);
                check(await ids() === baseline && baseline === expected, query + ' matched ' + await ids() + ' at ' + width);
            }
        }
        await search('new jobs');
        const ordered = async () => page.locator(feed + ' .pp-card-wrap').evaluateAll(cards =>
            cards.map(card => Number(card.dataset.opportunityId)).join());
        check(await ordered() === '3,9,7,5,1,4', 'New jobs included a stale post or used the wrong date order');
        check((await page.locator(feed + ' [data-opportunity-id="1"] .pp-co-tag:visible').innerText()).startsWith('Added '),
            'A new discovery was labeled as a new publication');
        await search('recently posted jobs');
        check(await ordered() === '3,7,5', 'A missing or old employer date was treated as a new post');
        check((await page.locator(feed + ' [data-opportunity-id="5"] .pp-co-tag:visible').innerText()).startsWith('Posted '),
            'A recent post lost its publication date');
        await search('new jobs at CNN');
        check(await ids() === '7', 'A date search lost the employer');
        await search('new jobs in Los Angeles');
        check(await ids() === '4', 'A date search lost the location');
        await search('new jobs in Knoxville');
        check(!await ids(), 'Older posts leaked into a date search');
        await page.goto(origin + '/?job=4');
        await page.locator(feed + ' .pp-browse-all').click();
        await page.locator(feed + ' [data-opportunity-id="1"]').waitFor();
        await search('remote interviews');
        check(await ids() === '1' && !await action.count(), 'A skill became a remote job requirement');
        await search('jobs market');
        check(await ids() === '11' && !await action.count(), 'A literal phrase was erased');
        await search('remote producer');
        check(await ids() === '3' && await action.count() === 1, 'The local board did not offer a direct remote search');
        const bounds = await action.boundingBox();
        const shareBounds = await share.boundingBox();
        check(bounds.height >= 44 && shareBounds.height >= 44 && bounds.x + bounds.width <= shareBounds.x &&
            shareBounds.x + shareBounds.width <= width && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
            'Actions collided or overflowed at ' + width);
        await page.evaluate(() => { window.copyDenied = true; });
        await share.click();
        const manual = page.locator('.pp-manual-share');
        await manual.waitFor();
        check(await manual.inputValue() === origin + '/?q=remote+producer' && await manual.evaluate(field =>
            field.readOnly && document.activeElement === field && field.selectionStart === 0 &&
            field.selectionEnd === field.value.length && field.getBoundingClientRect().right <= innerWidth &&
            document.documentElement.scrollWidth <= innerWidth), 'Search could not be copied manually at ' + width);
        check(await action.isVisible(), 'Lost Remote only in the copy fallback');
        await page.keyboard.press('Escape');
        check(!await manual.count() && await share.evaluate(el => document.activeElement === el), 'Lost focus after copy');
        await share.click();
        await manual.waitFor();
        await page.evaluate(() => { window.copyDenied = false; });
        await action.focus();
        await page.keyboard.press('Enter');
        await page.locator(feed + ' [data-opportunity-id="4"]').waitFor();
        await share.waitFor();
        check(await ids() === '4,5,9' && !await action.count(), 'The office-only candidate was mixed into Remote only');
        check(!await manual.count(), 'An obsolete search was still available to copy');
        await share.click();
        const url = await page.evaluate(() => window.copied.at(-1));
        check(url === origin + '/?q=remote+producer&locations=remote', 'Lost remote scope on share');
        await page.goto(url);
        await share.waitFor();
        check(await ids() === '4,5,9', 'The recipient got a different set');
        await page.goto(origin + '/?category=producer&sort=pay&min_score=65&older=1&q=remote+producer');
        await action.waitFor();
        await action.click();
        await page.locator(feed + ' [data-opportunity-id="10"]').waitFor();
        await share.waitFor();
        const filters = new URL(await share.getAttribute('href')).searchParams;
        check(await ids() === '4,5,10' && filters.get('category') === 'producer' && filters.get('sort') === 'pay' &&
            filters.get('min_score') === '65' && filters.get('older') === '1' && filters.get('locations') === 'remote',
            'Remote only changed existing preferences');
        await page.goto(origin + '/?q=remote+producer+in+Los+Angeles');
        await action.waitFor();
        check(await action.innerText() === 'Remote only', 'An empty search missed the remote action');
        await action.click();
        await page.locator(feed + ' [data-opportunity-id="4"]').waitFor();
        check(await ids() === '4', 'The remote location restriction was lost');
    }
    check(!errors.length, errors.join(' / '));
    return { checks: 'Employment wording, employers, regions, dates, remote skills, shared roles and recipient filters at four widths' };
}
