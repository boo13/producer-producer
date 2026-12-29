// playwright-cli run-code --filename tests/shift-exceptions.browser.js --raw
async page => {
    const root = 'http://localhost:8080';
    page.setDefaultTimeout(5500);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const context = 'Edit short documentaries and supervise field recording teams.\nBook interviews and collect rights clearances.\n';
    const weekend = 'Flexibility to work outside traditional business hours, including nights, weekends, ' +
        'and during breaking news or severe weather events, as needed.\n';
    const travel = 'Ability to travel approximately once per quarter, participate in approximately one to two ' +
        'events per quarter, and occasionally work outside traditional business hours to support productions, ' +
        'events, platform developments, or creator needs.';
    const incident = 'Troubleshoots remote production problems as they appear.';
    const available = 'Available to do so at odd hours and in difficult circumstances.';
    const response = incident + '\n' + available;
    const willing = 'The leader in this role must be willing to work on weekends, holidays, and different shifts ' +
        'throughout the work week as necessary to ensure news operations are functioning as desired and staff has leadership support.';
    const desk = 'You will help set up coverage for these teams, including assigning, editing and coordinating with ' +
        'the News Director and providing additional support for stories that move or break at night, on weekends or holidays.';
    const soft = 'Preferred Qualifications:\n';
    const noTiming = 'once a quarter|events per quarter|odd hours|different shifts as needed|breaking stories can include holidays|meetings per month';
    const hide = description => [description, 'work', '', noTiming];
    const input = 'Ability to travel roughly twice per month, attend about 3 to 5 meetings per month, ' +
        'and sometimes work outside regular business hours.';
    const expected = 'Ability to travel about twice a month, attend about 3 to 5 meetings per month ' +
        'and sometimes work outside normal business hours.';
    const items = [
        [travel, 'work', 'Ability to travel about once a quarter, attend about one to two events per quarter and ' +
            'occasionally work outside normal business hours.', 'must travel'],
        [response, 'work', 'Availability to troubleshoot remote production problems at odd hours and in difficult circumstances.', ''],
        [weekend + soft + 'Strong news judgment.\nWorking Conditions:\n' + willing, 'work',
            'Must be willing to work holidays and different shifts as needed.', ''],
        [weekend + desk, 'work', 'Support for developing or breaking stories can include holidays.', 'must work holidays'],
        hide(soft + travel),
        hide(travel + '\nOnly for supervisors.'),
        hide(travel.replace('once per quarter', 'once per month')),
        hide(available),
        hide('Troubleshoots billing issues.\n' + available),
        hide(response + '\nExcept during holiday events.'),
        hide(weekend + willing + '\nIf approved by a manager.'),
        hide(weekend + soft + willing),
        hide(weekend + willing.replace('must be willing', 'may be willing')),
        hide(weekend + desk + '\nSubject to approval.'),
        hide(weekend + desk.replace('or holidays', 'only')),
        [willing, 'work', 'must be willing to work on weekends, holidays, and different shifts', 'different shifts as needed'],
        hide('Occasional availability.'),
        hide(''),
        [weekend + willing, 'work', 'Must be willing to work holidays and different shifts as needed.', ''],
        [input, 'work', expected, 'once a quarter|events per quarter|must travel'],
        hide(input.replace('3 to 5', '8 to 4')),
        hide(input + '\nEmployees may opt out.'),
        hide(weekend + desk.replace('providing', 'potentially providing')),
        [response.replace('production problems', 'broadcast issues'), 'work',
            'Availability to troubleshoot remote broadcast issues at odd hours and in difficult circumstances.', ''],
    ];
    const fixture = (description, index) => ({
        id: index + 1, title: 'Video Producer', company_name: 'Studio ' + (index + 1),
        city: 'New York', state: 'NY', country: 'US', source: 'workday',
        is_active: true, filter_status: 'pass', first_seen: new Date().toISOString(),
        score: 83, url: 'https://example.invalid/role/' + (index + 1),
        description: description ? context + description : undefined
    });
    const jobs = items.map(([body], i) => fixture(body, i));
    const revised = fixture('', 0);
    let revision = false;
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const path = url.pathname.replace(/^\/v1/, '');
        const reply = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        if (path === '/health') return reply({ status: 'ok' });
        const listed = revision ? [revised, ...jobs.slice(1)] : jobs;
        if (path === '/opportunities/feed') return reply(listed);
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id && listed[id - 1]) return reply(listed[id - 1]);
        return route.abort();
    });

    const card = id => page.locator('[data-opportunity-id="' + id + '"]');
    const open = id => card(id).locator('.pp-card-toggle').click();
    const read = async (row, name) => (await row.locator('.pp-' + name).allTextContents()).join(' ').replace(/\s+/g, ' ').trim();
    const verify = async (row, id, entry, mobile = false) => {
        const [, name, phrase, absent] = entry;
        const field = mobile && name === 'bullets' ? 'qualification' : name;
        const result = await read(row, field);
        if (phrase) {
            const count = result.split(phrase).length - 1;
            // The mobile view suppresses qualifications already printed at
            // the start of the source. Keep the whole preferred route there.
            if (mobile && field === 'qualification' && !result) {
                const opening = await row.locator('.m-overlay-text').textContent();
                check(opening.slice(0, 240).includes(phrase), id + ' missing qualification in source or details');
            } else check(count === 1, id + ' ' + field + ' expected once: ' + phrase + ' in ' + result.slice(0, 340));
        }
        if (absent) check(!new RegExp(absent, 'i').test(result), id + ' ' + field + ' promoted an unrelated or conditional item: ' + result.slice(0, 340));
        if (phrase) check(!(await read(row, 'work-summary')).includes(phrase), id + ' crowded the compact schedule');
    };
    await page.setViewportSize({ width: 1180, height: 844 });
    await page.goto(root + '/');
    await card(items.length).waitFor();
    for (const [index, entry] of items.entries()) {
        const id = index + 1;
        await open(id);
        await verify(card(id), id, entry);
    }
    await open(1);
    check(!(await card(1).innerText()).includes(items[0][2]), 'Detail leaked into the collapsed card');
    await open(1);
    await verify(card(1), 1, items[0]);

    await page.setViewportSize({ width: 375, height: 810 });
    for (const id of [1, 2, 3, 4, 5, 8, 10, 11, 12, 18]) {
        await page.goto(root + '/?job=' + id);
        await card(id).locator('.pp-action-link').waitFor();
        await card(id).locator('.pp-read-btn').click();
        const modal = page.locator('dialog[open]');
        await modal.waitFor();
        await verify(modal, id, items[id - 1], true);
        const body = await modal.locator('.m-overlay-text').textContent();
        if (items[id - 1][0]) check(body.includes('Book interviews'), id + ' source lost');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), id + ' horizontal overflow');
        await modal.locator('.m-overlay-back').click();
        await page.locator('dialog[open]').waitFor({ state: 'detached' });
    }
    // Reuse the same id after an employer correction. The previous
    // expanded note should disappear completely when its source is gone.
    revision = true;
    await page.setViewportSize({ width: 1180, height: 844 });
    await page.goto(root + '/?job=1');
    await card(1).locator('.pp-action-link').waitFor();
    check(!(await card(1).textContent()).includes(items[0][2]), 'Outdated evidence survived a feed correction');
    check(errors.length === 0, errors.join(' / '));
    return { suite: 'shift-exceptions', desktop: jobs.length, mobile: [1, 2, 3, 4, 5, 8, 10, 11, 12, 18].length, corrected: true };
}
