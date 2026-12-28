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
