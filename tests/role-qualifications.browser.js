// A complete qualification can include a substitute, a weaker preference or
// a second, narrower threshold. None of those should crowd the closed card.
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    const check = (ok, reason) => { if (!ok) throw Error(reason); };
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(8000);
    const lead = 'Produce breaking stories for the evening broadcast.\nEdit scripts and guide the control room team during live events.\n';
    const base = 'Required Qualifications:\n8+ years of experience producing daily news.\n';
    const positions = [
        [base + '5+ years of experience managing teams, with a record of developing staff and building trust.',
            [/8\+ years/, /5\+ years of experience managing teams, with a record/]],
        [base + 'Preferred Education:\nBachelor’s degree or equivalent professional experience.',
            [/8\+ years/, /Preferred: Bachelor’s degree or equivalent professional experience\./]],
        [base + 'Proficiency at editing using Adobe Premiere, Avid or Final Cut Pro.',
            [/8\+ years/, /editing using Adobe Premiere, Avid or Final Cut Pro\./]],
        ['Who you are\n7+ years of experience in multimedia production, including at least 2 years of experience leading live crews.',
            [/7\+ years.*at least 2 years of experience leading live crews/]],
        ['You Have: At least five years of experience working as an editor, or experience in finance with strong reporting skills.',
            [/At least five years.*or experience in finance with strong reporting skills/]],
        ['Set show timing with the crew Qualifications: Five to seven years of experience in broadcast or independent production.',
            [/Five to seven years of experience in broadcast or independent production\./]],
        [base + 'Required Education:\nHigh School Diploma or Equivalent',
            [/8\+ years/, /Required: High School Diploma or Equivalent\./]],
        [base + 'Preferred Qualifications:\nExpertise with Adobe Premiere.',
            [/8\+ years/], /Adobe Premiere/],
        [base + 'Bachelor’s degree or equivalent experience, unless waived for industry fellows.',
            [/8\+ years/], /Bachelor/],
        [base + 'Expertise in Adobe Premiere Pro.\nOr another professional video editor.',
            [/8\+ years/], /Adobe Premiere/],
        [base + 'High school diploma or equivalent.\nNot required for current employees.',
            [/8\+ years/], /diploma/i],
        [base + 'Qualifications:\nA bachelor’s degree or equivalent work experience is not necessary.',
            [/8\+ years/], /degree/i],
        [base + 'Basic Qualifications:\n2+ years of experience in editing, a plus.',
            [/8\+ years/], /2\+ years/],
        [base + 'Preferred Qualifications:\nBachelor’s degree or equivalent professional experience.\nRequired Qualifications:\n3+ years of experience directing weekly news coverage.',
            [/8\+ years/, /3\+ years of experience directing weekly/], /Bachelor/],
        [base + 'You must be 18 years or older.\n20 years in business producing trusted documentaries.',
            [/8\+ years/], /20 years|18 years/],
        [base + 'Bachelor’s degree or equivalent experience?\nExperience is not required.',
            [/8\+ years/], /Bachelor/],
        [base + 'Expertise with Adobe Premiere.\nThis is preferred but not required.',
            [/8\+ years/], /Adobe Premiere/],
        [base + 'Bachelor’s degree or equivalent work experience.\nOnly for senior applicants.',
            [/8\+ years/], /Bachelor/],
        [base + 'High School Diploma or Equivalent.\nAlternatives include a recognized technical certificate.',
            [/8\+ years/], /Diploma/],
        ['Basic Qualifications:\n15+ years of experience producing documentaries.\n5+ years of experience editing news video.',
            [/15\+ years/, /5\+ years of experience editing/]],
        [base + '8+ years of experience supervising sound mixers and directing field coverage.',
            [/8\+ years of experience producing/, /8\+ years of experience supervising/]],
        [base + '8+ years of experience producing daily news.',
            [/8\+ years/]],
        // Keep the preference and the substitute together, including when a
        // provider turns a list of qualifications into a single paragraph.
        [base + 'BA/BS in Journalism is preferred.\nEquivalent experience is acceptable.',
            [/8\+ years/, /BA\/BS in Journalism is preferred\.\s*Equivalent experience is acceptable\./]],
        [base + "Bachelor's degree in Marketing or Design. Will accept a suitable combination of education, experience and training.",
            [/8\+ years/, /Will accept a suitable combination of education, experience and training\./]],
        [base + 'Requirements: · Bachelor’s degree in Journalism or equivalent experience may substitute · Write clearly.',
            [/8\+ years/, /Bachelor’s degree in Journalism or equivalent experience may substitute/], /Write clearly/],
        [base + 'You Have: BS/BA in Journalism or equivalent work experience Fully Bilingual in English and Spanish',
            [/8\+ years/, /BS\/BA in Journalism or equivalent work experience/], /Fully Bilingual/],
        [base + 'Requirements & Skills Bachelor’s degree in Media or an equivalent combination of education and work-related experience Flexible to work all shifts',
            [/8\+ years/, /equivalent combination of education and work-related experience/], /Flexible to work/],
        [base + 'You Have: Newsroom experience A university degree -OR- relevant professional experience Our Benefits Health plan.',
            [/8\+ years/, /A university degree -OR- relevant professional experience/], /Our Benefits/],
        [base + 'BA/BS in political science preferred or equivalent in experience.',
            [/8\+ years/, /BA\/BS in political science preferred or equivalent in experience/]],
        [base + 'What You’ll Need: Live broadcast experience Four-year college degree, preferably in Radio or Media Production or the equivalent work experience Writing sample is required Location: LA',
            [/8\+ years/, /Four-year college degree, preferably in Radio or Media Production or the equivalent work experience/]],
        [base + 'BA/BS in Journalism is preferred.\nEquivalent experience is acceptable.\nOnly for internal candidates.',
            [/8\+ years/], /BA\/BS|acceptable/],
        [base + 'BA/BS in Journalism is preferred.\nEquivalent experience is not acceptable.',
            [/8\+ years/], /BA\/BS|acceptable/],
        [base + 'Requirements: · Bachelor’s degree in Communications or equivalent experience may substitute after review · Write clearly.',
            [/8\+ years/], /Bachelor/],
        [base + 'You Have: BS/BA in Journalism or equivalent work experience when approved by the managing editor',
            [/8\+ years/], /BS\/BA/],
    ];
    const jobs = positions.map(([body], i) => ({
        id: i + 1, title: 'News Producer', description: lead + body, company_name: 'Studio', source: 'workday',
        city: 'New York', state: 'NY', filter_status: 'pass', score: 85, is_active: true,
        first_seen: new Date().toISOString(), url: 'https://example.invalid/jobs/' + (i + 1),
    }));
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) return json(jobs);
        const id = url.pathname.match(/\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    const verify = (id, text) => {
        const [, wanted, absent] = positions[id - 1];
        check(wanted.every(pattern => pattern.test(text)) && !absent?.test(text), 'Incorrect qualifications for ' + id + ' ' + text);
        check((text.match(/8\+ years of experience producing daily news/g) || []).length <= 1, 'Duplicate requirement for ' + id);
    };
    for (const width of [320, 1360]) {
        await page.setViewportSize({ width, height: 780 });
        const feed = width < 768 ? '#m-feed' : '#company-list';
        const card = id => page.locator(feed + ' [data-opportunity-id="' + id + '"]');
        await page.goto(root + '/');
        for (const { id } of jobs) {
            const row = card(id);
            const toggle = row.locator('.pp-card-toggle');
            await toggle.waitFor();
            check(!await row.locator('.pp-bullets').isVisible(), 'Closed card already shows extra text');
            await toggle.click();
            const items = row.locator('.pp-bullets li');
            await items.first().waitFor();
            const text = await items.allInnerTexts();
            check(text.length <= 3, 'Too many bullets for ' + id);
            verify(id, text.join(' '));
            check(await items.evaluateAll(rows => rows.every(row => row.scrollWidth <= row.clientWidth + 1)),
                'Highlight overflows for ' + id);
            await toggle.click();
        }
        for (const id of [2, 3, 7, 14, positions.length - 11, positions.length - 9, positions.length - 4]) {
            await page.goto(root + '/?job=' + id);
            await card(id).locator('.pp-action-link').waitFor();
            verify(id, (await card(id).locator('.pp-bullets li').allInnerTexts()).join(' '));
            if (width < 768) {
                await card(id).locator('.pp-read-btn').click();
                const note = page.locator('dialog[open] .pp-qualification');
                await note.waitFor();
                // A primary line already in the opening is deliberately omitted from the note.
                const content = await note.innerText();
                const full = await page.locator('dialog[open] .m-overlay-text').innerText();
                const [, wanted, absent] = positions[id - 1];
                check(wanted.every(re => re.test(content) || re.test(full.slice(0, 240))) && !absent?.test(content),
                    'Missing mobile detail ' + id + ' ' + content);
                check(await note.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'Qualification clipped in reader');
            }
        }
    }
    check(!errors.length, errors.join(' / '));
    return { cards: 2 * positions.length, shares: 14, errors };
}
