// Run with playwright-cli run-code --filename tests/pay-and-dates.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const now = Date.now();
    const ago = days => new Date(now - 86400000 * days).toISOString();
    const base = {
        title: 'Video Producer', company_name: 'Studio', source: 'workday', score: 75,
        city: 'Burbank', state: 'CA', country: 'US', location_raw: 'Burbank, California, United States',
        first_seen: ago(2), posted_date: ago(2), is_active: true, filter_status: 'pass',
        salary_min: 191300, salary_max: 256500, salary_raw: '$191,300 - $256,500',
    };
    const hiring = 'The hiring range for this position in Anaheim, CA is $191,300 - $256,500 per year.';
    const weekly = 'The hiring range for this position in Bristol, CT is $78,640 to $108,130 per year ' +
        'based on a 40 hour work week. The amount of hours scheduled per week may vary based on business needs.';
    const editor = {
        title: 'Video Editor', company_name: 'Disney', department: 'ESPN', city: 'Bristol', state: 'CT',
        location_raw: 'Bristol, Connecticut, United States of America', description: weekly,
        salary_min: 78640, salary_max: 108130, salary_raw: '$78,640 - $108,130',
    };
    const jobs = [
        { company_name: 'Disney', description: hiring, posted_date: ago(50), source_updated_at: ago(6) },
        { description: hiring.replace('Anaheim', 'Burbank'), first_seen: ago(3), posted_date: ago(3) },
        { salary_min: 165000, salary_max: 190000, salary_raw: '$165,000 - $190,000',
            description: 'Compensation: $165,000 - $190,000 Annual Base. This position is eligible for commission.' },
        { description: 'The compensation range will vary based on location.', is_remote: true },
        { description: 'The final offer may vary based on location.', salary_min: 65000,
            salary_max: 80000, salary_raw: '$65,000 - $80,000', city: 'Sacramento', state: 'CA', location_raw: 'Sacramento, CA' },
        { description: 'This is a remote role.', is_remote: true, pay_scope: 'Local range applies' },
        { description: 'Work on a contract basis.', salary_raw: '$40 to $60 per hour',
            salary_min: 83200, salary_max: 124800 },
        { description: 'Book guests.', salary_min: null, salary_max: null, salary_raw: null },
        editor,
        { ...editor, description: weekly.replace('40 hour work week', '40 hour work week elsewhere') },
        { ...editor, description: weekly.replace('78,640', '87,640') },
    ].map((job, i) => ({ ...base, id: i + 1, url: 'https://example.com/jobs/' + (i + 1), ...job }));
    await page.addInitScript(() => {
        window.sent = [];
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
        Object.defineProperty(navigator, 'share', { configurable: true, value: data => window.sent.push(data) });
    });
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json((url.searchParams.get('filter_status') || 'pass') === 'pass' ? jobs : []);
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });

    for (const width of [1260, 390]) {
        const mobile = width < 600;
        const root = mobile ? '#m-feed' : '#company-list';
        const filter = mobile ? '#m-filters' : '#desktop-browse';
        const card = id => page.locator(root + ' [data-opportunity-id="' + id + '"]');
        const date = id => card(id).locator('.pp-co-tag:visible');
        await page.setViewportSize({ width, height: 890 });
        await page.goto(origin + '/');
        await card(1).waitFor();
        const pay = id => card(id).locator('.pp-data-sal').textContent();
        check(await pay(1) === '$191.3k–$256.5k/yr · Anaheim range', 'Other office quoted as local pay');
        check(await pay(2) === '$191.3k–$256.5k/yr', 'Matching office received an unnecessary qualifier');
        check(await pay(3) === '$165k–$190k/yr · Commission eligible', 'Base and commission were conflated');
        check((await pay(4)).endsWith('Varies by location'), 'The compensation range varies by location');
        check(await pay(5) === '$65k–$80k', 'An ordinary variable offer was treated as a scoped range');
        check(await pay(9) === '$78,640–$108,130/yr · 40 hr/week basis', 'Lost the weekly pay basis');
        check(!(await pay(10)).includes('basis') && !(await pay(11)).includes('basis'), 'Guessed the weekly basis');
        check((await date(1).textContent()).startsWith('Updated '), 'Default date lost the recent employer update');
        const sort = page.locator(filter + ' .listing-sort');
        const selectSort = async value => {
            if (mobile) await page.locator('#show-filters').click();
            await sort.selectOption(value);
            if (mobile) await page.locator('#m-filter-dialog .settings-done').click();
        };
        await selectSort('posted');
        await date(1).filter({ hasText: 'Posted ' }).waitFor();
        check(await date(1).count() === 1, 'Posted sort showed multiple dates');
        await selectSort('newest');
        await date(1).filter({ hasText: 'Added ' }).waitFor();
        check((await date(2).textContent()).startsWith('Added '), 'Same-day discovery used the wrong label');
        await card(2).locator('.pp-card-toggle').click();
        check(await date(2).count() === 1 && (await date(2).textContent()).startsWith('Posted '),
            'Same-day discovery duplicated the date in details');
        await selectSort('pay');
        await page.waitForFunction(selector =>
            document.querySelector(selector + ' .pp-card-wrap')?.dataset.opportunityId === '2', root);
        const ids = await page.locator(root + ' .pp-card-wrap').evaluateAll(cards => cards.map(c => c.dataset.opportunityId));
        check(ids.join() === '2,3,9,10,11,5,1,4,6,7,8', 'Unconfirmed or nonannual pay outranked known annual rates: ' + ids);
        await card(1).locator('.pp-card-toggle').click();
        const dates = await date(1).allTextContents();
        check(dates.length === 3 && dates[0].startsWith('Posted ') && dates[1].startsWith('Updated ') && dates[2].startsWith('Added '),
            'Original posting chronology was lost');
        await card(1).locator('.pp-job-link').click();
        const share = await page.evaluate(() => window.sent.at(-1));
        check(share.url === origin + '/?job=1' && share.text.endsWith('Burbank, CA · $191.3k–$256.5k/yr · Anaheim range'),
            'Share lost the other city or leaked a filter');
        await page.goto(origin + '/?job=1');
        await card(1).locator('.pp-data-sal').waitFor();
        check((await pay(1)).endsWith('Anaheim range'), 'Shared card dropped the pay qualifier');
        await page.goto(origin + '/?job=9');
        await card(9).locator('.pp-work').waitFor();
        check((await card(9).locator('.pp-work').innerText()).includes('Weekly hours may vary'), 'Hours looked guaranteed');
        await card(9).locator('.pp-job-link').click();
        const weeklyShare = await page.evaluate(() => window.sent.at(-1));
        check(weeklyShare.text.includes('40 hr/week basis'), 'Shared pay lost its weekly basis');
    }
    check(!errors.length, errors.join('\n'));
}
