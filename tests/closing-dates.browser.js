// Run with playwright-cli run-code --filename tests/closing-dates.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    const base = {
        title: 'Senior Producer', company_name: 'Studio', city: 'New York', state: 'NY',
        source: 'greenhouse', score: 80, location_raw: 'New York, NY',
        is_active: true, filter_status: 'pass', posted_date: '2026-12-10T21:32:38Z',
        // These cases advance through July to test deadline formatting independently
        // of search expiry. The API explicitly marks all except job 18 as current.
        in_current_feed: true,
        first_seen: '2026-12-11T04:01:28Z', description: 'Book guests and edit interviews.',
    };
    const stated = 'Application Deadline: Sunday, January 3rd at 11:59pm ET.';
    const jobs = [
        { closing_date: '2027-01-01', source: 'successfactors' },
        { closing_at: '2027-01-04T04:59:00Z', description: 'Produce interviews for the newsroom. ' +
            'Application Deadline: Sunday, January 3rd at 11:59pm ET. Please submit a cover letter.' },
        { closing_date: '2027-02-31' },
        { closing_at: '2027-07-03T16:00:00Z' },
        { closing_date: '2026-11-30', is_active: false },
        { closing_at: 'not a date' },
        { description: stated + ' Please submit a cover letter.' },
        { description: stated.replace('3rd', '17th'), posted_date: '2026-12-22T22:37:24Z' },
        { description: stated.replace('Sunday', 'Friday') },
        { description: stated.replace('3rd', '3th') },
        { description: stated.replace('ET', 'PT') },
        { description: stated, posted_date: null },
        { description: stated, posted_date: '2026-08-01T12:00:00Z' },
        { description: stated + ' Apply by the following week.' },
        { description: stated, closing_at: 'invalid' },
        { description: stated, closing_date: '2027-01-01' },
        { description: stated.replace('January 3rd', 'February 31st') },
        { in_current_feed: false, score: null, title: 'Archived Producer' },
        { closing_at: '2026-12-28T11:59:59Z' },
        { closing_date: '2026-12-27' },
        { closing_date: '2026-12-28' },
        { description: 'The application window is 30 days from the date job is posted, unless the number of applicants requires it to close sooner or later.' },
        { description: 'Applications remain open for 30 days.' },
        { description: 'Application Deadline: Saturday, July 3rd at 12:00pm ET.', posted_date: '2027-06-26T12:00:00Z' },
        { description: 'Application Deadline: Sunday, January 3rd at 12:00am ET.' },
    ].map((job, i) => ({ ...base, id: i + 1, url: 'https://example.com/jobs/' + (i + 1), ...job }));
    await page.addInitScript(() => {
        window.sent = [];
        window.now = window.localStorage.getItem('time') || '2026-12-28T12:00:00Z';
        Date.now = () => Date.parse(window.now);
        Object.defineProperty(navigator, 'share', { configurable: true, value: data => window.sent.push(data) });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    });
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json(jobs.filter(job => job.is_active));
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    for (const width of [320, 390, 768, 1260]) {
        const mobile = width < 768;
        const root = mobile ? '#m-feed' : '#company-list';
        const card = id => page.locator(root + ' [data-opportunity-id="' + id + '"]');
        const label = id => card(id).locator('.pp-closing');
        await page.setViewportSize({ width, height: 800 });
        await page.goto(origin + '/?sort=posted');
        await label(1).waitFor();
        check(await card(19).count() === 0 && await card(20).count() === 0, 'Expired jobs remained in results');
        check(await card(21).count() === 1, 'A closing day was cut short');
        check(await label(1).textContent() === 'Closes Jan 1', 'Date-only deadline shifted its day');
        check(await label(2).textContent() === 'Closes Jan 3', 'Eastern deadline shifted to the UTC date');
        check(await label(3).count() === 0 && await label(6).count() === 0, 'Invalid deadline became a date');
        check(await label(4).textContent() === 'Closes Jul 3, 2027 at 12:00 PM ET', 'Summer time or year missing');
        await card(1).locator('.pp-card-toggle').click();
        check(await label(1).textContent() === 'Closes Jan 1, 2027', 'A time was invented for the closing day');
        await card(2).locator('.pp-card-toggle').click();
        const exact = 'Closes Jan 3, 2027 at 11:59 PM ET';
        check(await label(2).textContent() === exact, 'Employer cutoff missing from the expanded card');
        check(await label(7).textContent() === exact, 'Missing source deadline across the new year');
        check(await label(8).textContent() === 'Closes Jan 17, 2027 at 11:59 PM ET', 'Wrong second cutoff');
        for (const id of [9, 10, 11, 12, 13, 14, 15, 17]) {
            check(await label(id).count() === 0, 'An unsupported cutoff appeared on ' + id);
        }
        check(await label(16).textContent() === 'Closes Jan 1', 'The source overrode a structured date');
        for (const id of [22, 23]) {
            check(await label(id).count() === 0, 'A general window became a specific closing date');
            await card(id).locator('.pp-card-toggle').click();
            const tip = await card(id).locator('.pp-apply-tip').allTextContents();
            check(tip.join(' ').includes('It may close earlier or later.') === (id === 22), 'Wrong flexible window');
            await card(id).locator('.pp-card-toggle').click();
        }
        await card(7).locator('.pp-card-toggle').click();
        const instructions = await card(7).locator('.pp-apply-tip').innerText();
        check(instructions.includes('cover letter') && !instructions.includes('Application Deadline'), 'Missing materials or repeated cutoff');
        await card(7).locator('.pp-job-link').click();
        const statedShare = await page.evaluate(() => window.sent.at(-1));
        check(statedShare.url === origin + '/?job=7' && statedShare.text.endsWith(exact), 'Source cutoff lost in sharing');
        if (mobile) {
            await card(7).locator('.pp-read-btn').click();
            check((await page.locator('.m-overlay-meta').innerText()).includes(exact), 'Source cutoff lost on mobile');
            await page.locator('.m-overlay-back').click();
        }
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Source deadline overflow');
        await page.goto(statedShare.url);
        await label(7).waitFor();
        check(await label(7).textContent() === exact, 'Recipient did not see the source cutoff');
        await page.goto(origin + '/');
        await label(2).waitFor();
        await card(2).locator('.pp-card-toggle').click();
        check((await card(2).locator('.pp-apply-tip').innerText()).includes('cover letter'), 'Submission materials lost');
        check(!(await card(2).locator('.pp-apply-tip').innerText()).includes('Application Deadline'), 'Duplicated deadline');
        await card(2).locator('.pp-job-link').click();
        const shared = await page.evaluate(() => window.sent.at(-1));
        check(shared.url === origin + '/?job=2' && shared.text.endsWith(exact), 'Sharing dropped the deadline');
        if (mobile) {
            await card(2).locator('.pp-read-btn').click();
            check((await page.locator('.m-overlay-meta').innerText()).includes(exact), 'Full mobile posting lost the cutoff');
            await page.locator('.m-overlay-back').click();
        }
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Deadline caused horizontal scroll');
        await page.goto(shared.url);
        await label(2).waitFor();
        check(await label(2).textContent() === exact, 'Recipient did not see the precise cutoff');
        // A tab that was open before the cutoff must still respect the deadline.
        for (const [id, cutoff] of [[2, '2027-01-04T04:59:00Z'], [21, '2026-12-29T00:00:00Z']]) {
            if (id === 21) {
                await page.goto(origin + '/?job=21');
                await label(id).waitFor();
            }
            const row = card(id);
            const share = row.locator('.pp-job-link');
            const apply = row.locator('.pp-action-link');
            await share.waitFor();
            await apply.waitFor();
            const count = await page.evaluate(() => window.sent.length);
            await page.evaluate(value => { window.now = value; }, cutoff);
            await share.click();
            check(await page.evaluate(() => window.sent.length) === count, 'An expired job was sent');
            for (const link of [share, apply]) {
                if (link === apply) await link.click();
                check(await link.getAttribute('href') === null && await link.getAttribute('aria-disabled') === 'true',
                    'An expired link remained active at ' + width);
                check(await link.innerText() === 'Deadline passed', 'Missing link status');
            }
            check(await page.locator('#job-link-status').textContent() === 'The application deadline has passed.',
                'Missing announcement for the expired action');
        }
        await page.goto(origin + '/?job=18');
        await card(18).waitFor();
        check((await card(18).innerText()).includes('Outside the current feed'), 'Missing availability notice');
        check(await card(18).locator('.pp-job-link').count() === 0, 'Reshared an out-of-feed posting');
        check(await card(18).locator('.pp-action-link').getAttribute('href') === jobs[17].url, 'Lost employer link');
        if (mobile) {
            await card(18).locator('.pp-read-btn').click();
            check((await page.locator('.m-overlay-body').innerText()).includes('Outside the current feed'), 'Lost mobile notice');
            await page.locator('.m-overlay-back').click();
        }
        for (const id of [19, 20]) {
            await page.goto(origin + '/?job=' + id);
            await page.getByText('This job is no longer available.', { exact: true }).first().waitFor();
            check(await page.locator(root + ' .pp-action-link, ' + root + ' .pp-job-link').count() === 0, 'Expired action ' + id);
        }
        // A saved posting can pass its deadline while the device is offline.
        await page.evaluate(() => localStorage.setItem('pp_guest_savedIds', '[19,20,21]'));
        await page.goto(origin + '/');
        await page.locator('[data-status="saved"]:visible').click();
        for (const id of [19, 20]) {
            await card(id).waitFor();
            const flag = card(id).locator('.pp-card-status');
            check(await flag.isVisible() && await flag.textContent() === 'Deadline passed', 'Missing saved deadline ' + id);
            await card(id).locator('.pp-card-toggle').click();
            check(await card(id).locator('.pp-action-link, .pp-job-link').count() === 0, 'Expired saved action ' + id);
        }
        await card(21).waitFor();
        check(await card(21).locator('.pp-card-status').textContent() === 'Saved', 'Open saved posting marked closed');
        check(await page.locator('.pp-share-saved').count() === 0, 'Expired posts enabled sharing');
        await page.evaluate(() => localStorage.removeItem('pp_guest_savedIds'));
        await page.goto(origin + '/?job=5');
        await page.locator(root + ' .pp-browse-all').waitFor();
        await page.getByText('This job is no longer available.', { exact: true }).first().waitFor();
        check(await page.locator(root + ' .pp-action-link, ' + root + ' .pp-job-link').count() === 0, 'Closed role offered an action');
    }
    for (const [when, id, open] of [
        ['2026-12-28T23:59:59Z', 21, true], ['2026-12-29T00:00:00Z', 21, false],
        ['2027-01-04T04:58:59Z', 2, true], ['2027-01-04T04:59:00Z', 2, false],
        ['2027-01-04T04:59:00Z', 7, true],
    ]) {
        await page.evaluate(value => { window.localStorage.setItem('time', value); }, when);
        await page.goto(origin + '/?job=' + id);
        const label = open ? page.locator('#company-list .pp-action-link') :
            page.getByText('This job is no longer available.', { exact: true }).first();
        await label.waitFor();
        check(await page.locator('#company-list .pp-action-link').count() === Number(open), 'Wrong cutoff ' + when);
    }
    check(!errors.length, errors.join('\n'));
    await page.evaluate(() => window.localStorage.removeItem('time'));
    for (const [id, now, status] of [
        [7, '2027-01-04T04:59:59Z', 'Closes Jan 3, 2027 at 11:59 PM ET'],
        [7, '2027-01-04T05:00:00Z', 'Deadline was Jan 3, 2027 at 11:59 PM ET'],
        [8, '2027-01-18T05:00:00Z', 'Deadline was Jan 17, 2027 at 11:59 PM ET'],
        [24, '2027-07-03T16:00:59Z', 'Closes Jul 3, 2027 at 12:00 PM ET'],
        [24, '2027-07-03T16:01:00Z', 'Deadline was Jul 3, 2027 at 12:00 PM ET'],
        [25, '2027-01-03T05:01:00Z', 'Deadline was Jan 3, 2027 at 12:00 AM ET'],
    ]) {
        await page.evaluate(value => { localStorage.setItem('time', value); }, now);
        await page.goto(origin + '/?job=' + id);
        const row = page.locator('#company-list [data-opportunity-id="' + id + '"]');
        await row.locator('.pp-action-link').waitFor();
        check(await row.locator('.pp-closing').textContent() === status, 'Wrong source deadline for ' + now);
        await row.locator('.pp-job-link').click();
        check((await page.evaluate(() => window.sent.at(-1).text)).endsWith(status), 'Wrong date in shared message');
    }
    return 'Closing dates, exact ET deadlines, application materials, expired links and sharing at four widths';
}
