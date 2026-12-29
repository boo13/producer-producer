// playwright-cli run-code --filename tests/list-boundaries.browser.js --raw
async page => {
    const root = 'http://localhost:8080';
    page.setDefaultTimeout(5500);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const context = 'Edit short documentaries and supervise field recording teams.\nBook interviews and collect rights clearances.\n';
    const items = [
        ["YOU HAVE: BS/BA or MA in Communications, Journalism, related field or equivalent work experience Fully Bilingual (read and write English/Spanish) Minimum 2 years in local TV preferred.","bullets","BS/BA or MA in Communications, Journalism, related field or equivalent work experience","Time Type:|Comfortable to|Bilingual|Our Benefits|Understand brand"],
        ["Requirements & Skills Reporting Bachelor’s degree in Journalism, or a related field, or an equivalent combination of education and work-related experience Flexible to work any shift Flexibility to absorb other duties as assigned","bullets","Bachelor’s degree in Journalism, or a related field, or an equivalent combination of education and work-related experience","Time Type:|Comfortable to|Bilingual|Our Benefits|Understand brand"],
        ["Requirements: · Bachelor’s degree in Journalism, Communications, TV/film or equivalent experience may substitute · Understand brand building directives · Pitch new ideas","bullets","Bachelor’s degree in Journalism, Communications, TV/film or equivalent experience may substitute","Time Type:|Comfortable to|Bilingual|Our Benefits|Understand brand"],
        ["You Have: Current market knowledge A university degree -OR- relevant professional experience Our Benefits Comprehensive Healthcare Plans","bullets","A university degree -OR- relevant professional experience","Time Type:|Comfortable to|Bilingual|Our Benefits|Understand brand"],
        ["What You’ll Need: Editing and maintenance Four-year college degree, preferably in Radio or Media Production or the equivalent work experience Writing sample is required Location: Charlotte, NC","bullets","Four-year college degree, preferably in Radio or Media Production or the equivalent work experience","Time Type:|Comfortable to|Bilingual|Our Benefits|Understand brand"],
        ["You have a portfolio of polished work that demonstrates both creative range and ownership of execution You discuss visual treatments with editors.","apply-tip","A portfolio of polished work that demonstrates both creative range and ownership of execution.","upload|must|submit|required"],
        ["Minimum Qualifications and Job Requirements | All must be met to be considered.\nEducation: Relevant experience A portfolio demonstrating brand identities, product launches, and integrated marketing campaigns Detail-oriented, adaptable, and comfortable moving between multiple projects.","apply-tip","A portfolio demonstrating brand identities, product launches, and integrated marketing campaigns.","upload|must|submit|required"],
        ["YOU HAVE: BS/BA or MA in Communications, Journalism, related field or equivalent work experience\nFully Bilingual (read and write English/Spanish) Minimum 2 years in local TV preferred.","bullets","BS/BA or MA in Communications, Journalism, related field or equivalent work experience","Time Type:|Comfortable to|Bilingual|Our Benefits|Understand brand"],
        ["Requirements & Skills Reporting Bachelor’s degree in Journalism, or a related field, or an equivalent combination of education and work-related experience\nFlexible to work any shift Flexibility to absorb other duties as assigned","bullets","Bachelor’s degree in Journalism, or a related field, or an equivalent combination of education and work-related experience","Time Type:|Comfortable to|Bilingual|Our Benefits|Understand brand"],
        ["Requirements: · Bachelor’s degree in Journalism, Communications, TV/film or equivalent experience may substitute\n· Understand brand building directives · Pitch new ideas","bullets","Bachelor’s degree in Journalism, Communications, TV/film or equivalent experience may substitute","Time Type:|Comfortable to|Bilingual|Our Benefits|Understand brand"],
        ["You Have: Current market knowledge A university degree -OR- relevant professional experience\nOur Benefits Comprehensive Healthcare Plans","bullets","A university degree -OR- relevant professional experience","Time Type:|Comfortable to|Bilingual|Our Benefits|Understand brand"],
        ["What You’ll Need: Editing and maintenance Four-year college degree, preferably in Radio or Media Production or the equivalent work experience\nWriting sample is required Location: Charlotte, NC","bullets","Four-year college degree, preferably in Radio or Media Production or the equivalent work experience","integrated marketing"],
        ["You have a portfolio of polished work that demonstrates both creative range and ownership of execution\nYou discuss visual treatments with editors.","apply-tip","A portfolio of polished work that demonstrates both creative range and ownership of execution.","upload|must|submit|required"],
        ["Minimum Qualifications and Job Requirements | All must be met to be considered.\nEducation: Relevant experience A portfolio demonstrating brand identities, product launches, and integrated marketing campaigns\nDetail-oriented, adaptable, and comfortable moving between multiple projects.","apply-tip","A portfolio demonstrating brand identities, product launches, and integrated marketing campaigns.","upload|must|submit|required"],
        ["YOU HAVE: BS/BA or MA in Communications, Journalism, related field or equivalent work experience only for trainees Fully Bilingual (read and write English/Spanish) Minimum 2 years in local TV preferred.","bullets","","BS/BA|Bachelor|A university degree|Four-year college degree|BA/BS"],
        ["Requirements & Skills Reporting Bachelor’s degree in Journalism, or a related field, or an equivalent combination of education and work-related experience only for trainees Flexible to work any shift Flexibility to absorb other duties as assigned","bullets","","BS/BA|Bachelor|A university degree|Four-year college degree|BA/BS"],
        ["Requirements: · Bachelor’s degree in Journalism, Communications, TV/film or equivalent experience may substitute only for trainees · Understand brand building directives · Pitch new ideas","bullets","","BS/BA|Bachelor|A university degree|Four-year college degree|BA/BS"],
        ["You Have: Current market knowledge A university degree -OR- relevant professional experience only for trainees Our Benefits Comprehensive Healthcare Plans","bullets","","BS/BA|Bachelor|A university degree|Four-year college degree|BA/BS"],
        ["What You’ll Need: Editing and maintenance Four-year college degree, preferably in Radio or Media Production or the equivalent work experience only for trainees Writing sample is required Location: Charlotte, NC","bullets","","BS/BA|Bachelor|A university degree|Four-year college degree|BA/BS"],
        ["You have a portfolio of polished work that demonstrates both creative range and ownership of execution You can show a reel in its place.","apply-tip","","A portfolio of polished work|A portfolio demonstrating|Strong reel of edit work"],
        ["Minimum Qualifications and Job Requirements | All must be met to be considered.\nEducation: Relevant experience A portfolio demonstrating brand identities, product launches, and integrated marketing campaigns Or another form of evidence Detail-oriented, adaptable, and comfortable moving between multiple projects.","apply-tip","","A portfolio of polished work|A portfolio demonstrating|Strong reel of edit work"],
        ["Preferred Qualifications:\nYou have a portfolio of polished work that demonstrates both creative range and ownership of execution You write fluently.","apply-tip","","A portfolio of polished work|A portfolio demonstrating|Strong reel of edit work"],
        ["BA/BS in editing is preferred. Equivalent experience is acceptable.","bullets","BA/BS in editing is preferred. Equivalent experience is acceptable.","Required:"],
        ["BA/BS in editing is preferred. Equivalent experience is acceptable.\nExcept in this city.","bullets","","BS/BA|Bachelor|A university degree|Four-year college degree|BA/BS"],
        ["What You’ll Need: Editing Four-year college degree, preferably in Radio or Media Production or the equivalent work experience only for this role Writing sample is required Location: Charlotte, NC","bullets","","BS/BA|Bachelor|A university degree|Four-year college degree|BA/BS"],
        ["Requirements: Bachelor’s degree in Journalism or equivalent experience may substitute Other Information","bullets","","BS/BA|Bachelor|A university degree|Four-year college degree|BA/BS"],
        ["Basic Qualifications:\nStrong reel of edit work.\nPlease upload the reel with your application.","apply-tip","","A portfolio of polished work|A portfolio demonstrating|Strong reel of edit work"],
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
    for (const id of [1, 3, 4, 5, 6, 7, 8, 12, 14, 15, 19, 23, 24, 26]) {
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
    return { suite: 'list-boundaries', desktop: jobs.length, mobile: [1, 3, 4, 5, 6, 7, 8, 12, 14, 15, 19, 23, 24, 26].length, corrected: true };
}
