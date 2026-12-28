// Retain the employer’s qualifiers and separate duties from section headings.
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    const check = (ok, reason) => { if (!ok) throw Error(reason); };
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(7000);
    const opening = 'Produce breaking stories.\nEdit the evening rundown.\n';
    const positions = [
        ['News Producer', opening + 'Requirements & Skills: Bachelor’s degree in Journalism or an equivalent combination of education and work-related experience Fluency in English Excellent communication skills, both oral and written Minimum two years’ experience in news operations (Depending on market size)',
            [/or an equivalent combination/i, /two years.*depending on market size/i]],
        ['Art Director', opening + 'Education: Bachelor’s degree, or equivalent education and experience Experience: 3–5 years as an Art Director and 5–10 years as a designer Specific Knowledge, Skills and Abilities: Layout.',
            [/equivalent education and experience/i, /3–5 years.*5–10 years/i]],
        ['Video Producer', opening + 'Basic requirements: Video Producer 5-7 years experience leading a video team and direct management or team leadership required Strong video editing skills.',
            [/5-7 years.*team leadership required/i]],
        ['Senior Producer', opening + 'Required Qualifications:\nExperience producing live sports for regional television networks.',
            [/experience producing live sports/i]],
        ['Senior Producer', opening + 'Required Qualifications:\nExperience producing live sports is a bonus.',
            [/produce breaking stories/i, /live sports is a bonus/i]],
        ['Video Producer', opening + 'Basic requirements: Video Producer 5-7 years experience in television is not required Strong editing skills.',
            [/edit the evening rundown/i], /5-7 years/i],
        ['News Producer', 'Our editors work on five daily stories.\nBelow are a few examples of the kinds of stories:\nAnalyze satellite images and flight data.\nGenerate ideas with the reporting team.\nWork across the desk to plan coverage.',
            [/analyze satellite images/i, /generate ideas/i], /examples of/i],
        ['Producer, Pre/Post Game Shows', 'Lead pre-game and post-game television programming.\nServe as the lead producer for live baseball pre-game and post-game shows.\nWrite the nightly rundown.',
            [/write the nightly rundown/i]],
        ['Executive Producer', 'This position is responsible for managing the day-to-day operations of the animation unit and audio team while ensuring the project meets its goals.\nYou will show-run the series and manage production.',
            [/animation unit and audio team/i, /show-run the series/i]],
    ];
    const jobs = positions.map(([title, description], i) => ({
        title, description, id: i + 1, company_name: 'Studio', source: 'workday', city: 'New York', state: 'NY',
        first_seen: new Date().toISOString(), score: 85, filter_status: 'pass', is_active: true,
        url: 'https://example.invalid/jobs/' + (i + 1),
    }));
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) return json(jobs);
        return route.abort();
    });
    for (const width of [320, 1360]) {
        const feed = width < 768 ? '#m-feed' : '#company-list';
        const card = id => page.locator(feed + ' [data-opportunity-id="' + id + '"]');
        await page.setViewportSize({ width, height: 800 });
        await page.goto(root + '/');
        for (const [i, [, , required, excluded]] of positions.entries()) {
            const subject = card(i + 1);
            await subject.locator('.pp-card-toggle').click();
            const notes = subject.locator('.pp-bullets li');
            const text = (await notes.allInnerTexts()).join(' ');
            check(await notes.count() <= 3 && required.every(re => re.test(text)) && !excluded?.test(text),
                width + 'px, fixture ' + (i + 1) + ' ' + text);
            check(await notes.evaluateAll(items => items.every(item => item.scrollWidth <= item.clientWidth + 1)),
                'Clipped detail ' + (i + 1));
            await subject.locator('.pp-card-toggle').click();
        }
        await page.goto(root + '/?q=live+sports+producer');
        const quote = card(8).locator('.pp-search-excerpt');
        check((await quote.innerText()).includes('live baseball pre-game and post-game shows'), 'Missing game assignment');
    }
    check(!errors.length, errors.join(' / '));
    return { checks: positions.length * 2 + 2, errors };
}
