// Prompt text can begin on the same line as the instruction or on the next one.
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    const check = (condition, reason) => { if (!condition) throw new Error(reason); };
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(6000);
    const base = {
        title: 'Senior Producer', company_name: 'Newsroom', city: 'New York', state: 'NY',
        location_raw: 'New York, NY', source: 'greenhouse', filter_status: 'pass', is_active: true,
        first_seen: new Date().toISOString(), score: 85,
    };
    const schedule = 'The standard work schedule for this opportunity is Monday through Friday from 2 pm ET - 10pm ET.';
    const prompt = 'What matters most in the evening report? Drawing on a specific example, describe how you chose the lead story. ' +
        'What did you prioritize, and which trade-offs shaped your decision?';
    const deadline = 'Application Deadline: Sunday, January 3rd at 11:59pm ET.';
    const letter = 'Materials to Submit: Please submit a cover letter in addition to your resume. ' +
        'Within your cover letter, please respond to the following prompt: ‘' + prompt + '’';
    const portfolio = 'Strong portfolio showcasing social-first creative work';
    const jobs = [
        { description: 'Book interviews for the newsroom.\n' + schedule + '\nOn-site: This is an on-site role based in New York, NY.\n' +
            'Materials to Submit: Please submit a cover letter in addition to your resume. ' +
            'Within your cover letter, please respond to the following prompt: ‘' + prompt + '’\nWhat you will do next is unrelated.' },
        { description: 'Produce the weekly stream.\nPlease submit a cover letter answering the following prompt:\n' +
            prompt + '\nResponsibilities: Edit interviews and post videos.' },
        { description: 'Interview producers for the evening news.\nThe standard work schedule for this opportunity is ' +
            'Monday through Friday from 2 pm to 10 pm ET or another shift.\nThis is a hybrid role based in New York, NY or Washington, DC.' },
        { description: 'Plan the show.\nPlease submit a cover letter answering the following prompt:\nHow would you change the rundown?\n' +
            'About our newsroom.\nDescribe your role in our organization.' },
        { description: 'Plan the evening newscast.\nThis is a hybrid role based in New York, NY.\n' +
            'Prepare interviews for the evening producer.\nPlease submit a cover letter answering the following prompt: “What is the lead?”\n' +
            'What you will do: Lead the morning meeting.' },
        { description: 'To apply, please submit a cover letter outlining your skills and experience. ' +
            'Include links to three videos that demonstrate your ability to pitch, develop, script, and edit original video stories. ' +
            'At least one video example should prominently feature your on-camera work.' },
        { description: 'Portfolio or demo reel of relevant work is strongly encouraged. ' +
            'Candidates should include a link when submitting their application, if available.\n' +
            'Flexibility to work a schedule that includes regular weekend shifts.\nNo relocation assistance will be provided.' },
        { description: 'Portfolio or demo reel of relevant work is strongly encouraged. ' +
            'A reel is a plus. Relocation assistance may be provided. Occasional weekend shifts may be possible.' },
        { description: 'A portfolio or case studies demonstrating strategic creative leadership, brand building, and campaign impact is required.\n' +
            'Must pass comprehensive CBS News Digital writing test.' },
        { description: 'Candidates should be prepared to provide a reel or examples of work that demonstrate both field producing and shooting ability.\n' +
            'Available for early mornings, nights, overnights, weekends, holidays.' },
        { description: 'The show airs early mornings, nights, overnights, weekends, holidays.\n' +
            'No relocation assistance will be provided for guests.\nA writing test is optional. A portfolio is a plus.' },
        { title: 'Video Producer', description: 'Produce a daily technology show.\nEdit recorded interviews.\n' +
            '3+ years’ experience in podcast or video production, with significant experience in news, politics, or policy.\n' +
            'The ideal candidate is a strong video editor; experience with audio editing is a strong plus.\n' +
            'Please note your skillset in your application.' },
        { title: 'Social Producer', description: 'Produce social videos for a weekly broadcast.\n' +
            'Please note your skillset in your application.\nExperience editing video is not required.' },
        { title: 'Associate Director', description: 'Coordinate live camera feeds.\nPrepare the broadcast rundown.\n' +
            'Required Qualifications:\nValid Driver’s License.\nPreferred Qualifications:\n' +
            'A minimum of five years of production experience or network equivalent.' },
        { title: 'Senior Producer', description: 'Book guests for the evening show.\nCoordinate graphic elements.\n' +
            '5+ years of television production experience, preferably in a senior producer, line producer, or similar role, ' +
            'or an equivalent combination of skills and demonstrated experience.' },
        { title: 'Social Media Producer', description: 'The Senior Social Media Producer will produce, write, and edit social media content ' +
            'and copy for a weekly show across Instagram and YouTube.\nThe Senior Social Media Producer will film with talent, ' +
            'screen show footage and select clips for social media.\nPlease request a reasonable accommodation if needed.\n' +
            'A minimum of 6-10 years of TV news experience.' },
        { title: 'Digital Producer', description: 'Produce the morning news.\nEdit interviews for a broadcast.\n' +
            'Required Qualifications:\nMinimum 2 years of television production experience.\n' +
            'Preferred Qualifications:\nA college degree is preferred.\nA valid passport is a plus.' },
        { description: 'Produce the evening newscast.\n' + deadline + '\n' + letter },
        { description: 'Plan the evening news.\n' + deadline + '\n' + letter, closing_at: '2027-01-04T04:59:00Z' },
        { description: 'Produce short videos.\n' + portfolio + '\nEdit footage for social.' },
        { description: 'Produce long-form videos.\nProven portfolio showcasing dynamic sports cinematography and storytelling.' },
        { description: 'Produce a show.\n' + portfolio + ' is optional.' },
        { description: 'Produce a show.\nOur brands offer a portfolio of social video and audio content.' },
    ].map((row, i) => ({ ...base, ...row, id: i + 1, url: 'https://example.invalid/jobs/' + (i + 1) }));
    await page.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.origin === root) return route.continue();
        const path = u.pathname.replace(/^\/v1/, '');
        const json = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json(jobs);
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        return id ? json(jobs[Number(id) - 1]) : route.abort();
    });
    for (const width of [320, 390, 768, 1440]) {
        const scope = width < 768 ? '#m-feed' : '#company-list';
        const card = id => page.locator(scope + ' [data-opportunity-id="' + id + '"]');
        const read = async (id, sel) => (await card(id).locator(sel).allTextContents()).join(' ').replace(/\s+/g, ' ');
        await page.setViewportSize({ width, height: 860 });
        await page.goto(root + '/');
        await card(1).locator('.pp-card-toggle').waitFor();
        for (const { id } of jobs) await card(id).locator('.pp-card-toggle').click();
        const summary = await read(1, '.pp-work-summary');
        check(summary.includes('Mon–Fri 2 pm–10 pm ET') && summary.includes('On-site'), 'Missing days or office mode');
        check(!(await read(1, '.pp-work')).includes('New York, NY'), 'Repeated office in the schedule');
        for (const id of [1, 2]) {
            const instructions = await read(id, '.pp-apply-tip');
            check(['What matters most', 'specific example', 'trade-offs shaped your decision?'].every(part => instructions.includes(part)),
                'Truncated cover-letter prompt ' + id + ' ' + instructions);
            check(!/What you will do|Responsibilities:/.test(instructions), 'Unrelated text followed the prompt');
        }
        check((await read(1, '.pp-apply-tip')).includes('résumé and cover letter.'), 'Submission materials missing');
        check(!(await read(3, '.pp-work-summary')).includes('2 pm'), 'An alternative shift appeared fixed');
        check((await read(3, '.pp-work')).includes('Washington, DC'), 'The other office disappeared');
        check(!(await read(4, '.pp-apply-tip')).includes('Describe your role'), 'Continued into a separate section');
        check(!(await read(5, '.pp-apply-tip')).includes('morning meeting'), 'Continued after a closed quote');
        const samples = await read(6, '.pp-apply-tip');
        check(samples.includes('three videos') && samples.includes('on-camera work'), 'Incomplete work sample request');
        const demo = await read(7, '.pp-apply-tip');
        check(demo.includes('strongly encouraged') && demo.includes('if available') && !demo.includes('required'),
            'An optional reel became mandatory');
        const weekends = await read(7, '.pp-work');
        check(weekends.includes('regular weekend shifts') && weekends.includes('No relocation assistance'),
            'Missing availability or relocation rule');
        check(!(await read(8, '.pp-apply-tip')).includes('Include a link'), 'Invented submission method');
        check(!/regular weekend shifts|No relocation assistance/.test(await read(8, '.pp-work')),
            'A possibility became a condition');
        const required = await read(9, '.pp-apply-tip');
        check(required.includes('case studies') && required.includes('required') && required.includes('writing test'),
            'Required portfolio or test missing');
        check((await read(10, '.pp-apply-tip')).includes('field producing and shooting'), 'Missing field reel');
        check((await read(10, '.pp-work')).includes('overnights'), 'Missing overnight availability');
        check(!/overnights|No relocation assistance/.test(await read(11, '.pp-work')), 'Show hours or guest rules became requirements');
        check(!/writing test|portfolio/.test(await read(11, '.pp-apply-tip')), 'An optional qualification became mandatory');
        const video = await read(12, '.pp-apply-tip');
        check(video.includes('Describe your video editing skills and any audio editing experience'), 'Missed the application prompt');
        check((await read(12, '.pp-bullets')).includes('3+ years’ experience in podcast or video production'), 'Missing experience');
        check(!(await read(13, '.pp-apply-tip')).includes('audio editing'), 'Invented an editing requirement');
        const preferred = await read(14, '.pp-bullets');
        check(preferred.includes('Preferred: A minimum of five years') && preferred.includes('Valid Driver’s License'),
            'Preference or separate license lost ' + preferred);
        const equivalent = await read(15, '.pp-bullets');
        check(equivalent.includes('preferably in a senior producer') && equivalent.includes('equivalent combination of skills'),
            'Misleading experience threshold ' + equivalent);
        const role = await read(16, '.pp-bullets');
        check(role.includes('weekly show') && role.includes('film with talent') && role.includes('6-10 years') &&
            !role.includes('accommodation'), 'Generic text displaced the actual role ' + role);
        const requiredYears = await read(17, '.pp-bullets');
        check(requiredYears.includes('Minimum 2 years') && !requiredYears.includes('Preferred: Minimum'),
            'Required experience became preferred');
        for (const id of [12, 13, 14, 15, 16, 17]) {
            check(await card(id).locator('.pp-bullets li').count() <= 3, 'More than three highlights');
        }
        for (const id of [18, 19]) {
            const instructions = await read(id, '.pp-apply-tip');
            check(['résumé and cover letter', 'What matters most', 'specific example', 'trade-offs shaped your decision?']
                .every(part => instructions.includes(part)), 'Deadline crowded out the writing prompt ' + id);
            check(instructions.includes(deadline) === (id === 18), 'Lost or repeated the deadline ' + id);
        }
        check((await read(19, '.pp-card')).includes('11:59 PM ET'), 'Lost the separate closing time');
        for (const [id, example] of [[20, portfolio], [21, 'dynamic sports cinematography and storytelling']]) {
            const instructions = await read(id, '.pp-apply-tip');
            check(instructions.includes(example) && !/upload|submit|required/i.test(instructions), 'Wrong portfolio guidance ' + id);
        }
        for (const id of [22, 23]) {
            check(!(await read(id, '.pp-apply-tip')).includes('portfolio'), 'A preference or brand description became a requirement');
        }
        const applied = card(1).locator('.pp-action-apply');
        const posting = card(1).locator('.pp-action-link');
        check(await applied.textContent() === 'Mark applied' && await applied.getAttribute('aria-pressed') === 'false',
            'Unmarked job looked applied');
        check(await posting.textContent() === 'View posting ↗' && await posting.getAttribute('href') === jobs[0].url,
            'Lost the original employer link');
        check((await posting.getAttribute('aria-label')).includes('new tab'), 'Missing new-tab label');
        check(await card(1).locator('.pp-actions').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Clipped actions');
        await applied.click();
        check(await applied.textContent() === 'Unmark applied' && await applied.getAttribute('aria-pressed') === 'true',
            'Could not undo application status');
        await applied.click();
        check(await applied.textContent() === 'Mark applied', 'Status was not cleared');
    }
    check(!errors.length, errors.join(', '));
    return 'Shifts, application prompts, alternate offices and job actions at four widths';
}
