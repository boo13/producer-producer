// playwright-cli run-code --filename tests/applicant-samples.browser.js --raw
async page => {
    const root = 'http://localhost:8080';
    page.setDefaultTimeout(5500);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const context = 'Edit short documentaries and supervise field recording teams.\nBook interviews and collect rights clearances.\n';
    const items = [
        ["Basic Qualifications:\nStrong reel of edit work.","apply-tip","Strong reel of edit work.","upload|must|submit|required"],
        ["Basic Qualifications:\nStrong reel of of edit work.","apply-tip","Strong reel of edit work.","upload|must|submit|required"],
        ["Preferred Qualifications:\nStrong reel of edit work.","apply-tip","","."],
        ["Basic Qualifications:\nStrong reel of edit work.\nOr a written case study.","apply-tip","","."],
        ["Basic Qualifications:\nStrong reel of edit work.\nIf asked at interview.","apply-tip","","."],
        ["Basic Qualifications:\nStrong reel of edit work.\nPlease send a password if applicable.","apply-tip","","."],
        ["Basic Qualifications:\nStrong portfolio of graphics.","apply-tip","Strong portfolio of graphics.","upload|must|submit|required"],
        ["Basic Qualifications:\nStrong portfolio of media brands.","apply-tip","","."],
        ["Experience reporting accountability journalism, with a strong portfolio.","apply-tip","Experience reporting accountability journalism, with a strong portfolio.","upload|must|submit|required"],
        ["You manage a portfolio of news brands.","apply-tip","","."],
        ["A current portfolio of work is required for each applicant. *Please include your password if you have one.\nBasic Qualifications:\nStrong reel of edit work.","apply-tip","Current portfolio required. Include the portfolio password if applicable.","edit work"],
        ["Portfolio or demo reel of relevant work is strongly encouraged.\nCandidates should include a link when submitting their application, if available.\nBasic Qualifications:\nStrong reel of edit work.","apply-tip","Portfolio or demo reel strongly encouraged. Include a link if available.","required|must|edit work"],
        ["Portfolio: A portfolio or case studies demonstrating strategic visual design is required.\nBasic Qualifications:\nStrong reel of edit work.","apply-tip","A portfolio or case studies demonstrating strategic visual design are required.","edit work"],
        ["Writing sample required.\nBasic Qualifications:\nStrong reel of edit work.","apply-tip","Writing sample required.","edit work"],
        ["Basic Qualifications:\nDesign portfolio featuring original digital product design work.","apply-tip","Design portfolio featuring original digital product design work.","upload|must|submit|required"],
        ["Basic Qualifications:\nDesign portfolio featuring original digital product design work or references.","apply-tip","","."],
        ["","apply-tip","","."],
        ["Basic Qualifications:\nStrong reel of edit work.\n· This is voluntary.","apply-tip","","."],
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
    for (const id of [1, 3, 4, 11, 12, 13, 14, 15, 17]) {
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
    return { suite: 'applicant-samples', desktop: jobs.length, mobile: [1, 3, 4, 11, 12, 13, 14, 15, 17].length, corrected: true };
}
