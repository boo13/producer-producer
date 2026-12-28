// Run with playwright-cli run-code --filename tests/readable-postings.browser.js
async page => {
    page.setDefaultTimeout(6000);
    const root = 'http://localhost:8080';
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const paragraphs = [
        'How to Apply\nSend your résumé and a link to your work.\nResponsibilities\nProduce a weekly show.\n' +
            'Qualifications:\nThree years in a newsroom.\nSalary Range: $110,000–$145,000.',
        'The show airs at 8 a.m. ET. Responsibilities will include: Edit interviews. ' +
            'Qualifications of the ideal candidate: Strong writing skills. ' +
            'Please review the Salary Range: $110,000–$145,000. ' +
            'The team produces a new show each week. '.repeat(40).trim(),
        'You Will manage a team. Qualifications for the role include editing. ' +
            'Copy our Job Description: details for your notes. ' +
            'The newsroom works across audio and video. '.repeat(40).trim(),
        '<h2>Responsibilities</h2><p>Produce audio &amp; video.</p>' +
            '<script>window.ppProbe=1</script><img src="broken" onerror="window.ppProbe=2">',
    ];
    const expected = [
        ['How to Apply', 'Responsibilities', 'Qualifications:'],
        ['Responsibilities will include:', 'Qualifications of the ideal candidate:'],
        [],
        ['Responsibilities'],
    ];
    const jobs = paragraphs.map((description, i) => ({
        id: i + 1, title: 'Video Producer ' + (i + 1), company_name: 'Newsroom',
        source: 'greenhouse', city: 'New York', state: 'NY', country: 'US',
        url: 'https://example.com/jobs/' + (i + 1), first_seen: new Date().toISOString(),
        employer_verified_at: new Date().toISOString(), is_active: true, filter_status: 'pass',
        score: 75, description, description_cleaned: description,
    }));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const path = url.pathname.replace(/^\/v1/, '');
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json(jobs);
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) return json(jobs[Number(id) - 1]);
        return route.abort();
    });
    for (const width of [320, 1360]) {
        await page.setViewportSize({ width, height: 800 });
        const mobile = width === 320;
        for (const [index, job] of jobs.entries()) {
            await page.goto(root + '/?job=' + job.id);
            const card = page.locator('[data-opportunity-id="' + job.id + '"]');
            await card.locator('.pp-action-link').waitFor();
            const read = card.locator(mobile ? '.pp-read-btn' : '.pp-full-description summary');
            if (mobile || await read.count()) await read.click();
            const body = mobile ? page.locator('dialog[open] .m-overlay-text') : card.locator('.pp-description');
            await body.waitFor();
            const result = await body.evaluate(el => {
                const range = document.createRange();
                range.selectNodeContents(el);
                const selection = window.getSelection();
                selection.removeAllRanges();
                selection.addRange(range);
                const copy = selection.toString();
                selection.removeAllRanges();
                return {
                    text: el.textContent, copy, overflow: el.scrollWidth > el.clientWidth,
                    headings: Array.from(el.querySelectorAll('[role=heading][aria-level="3"]'), h => h.textContent),
                    breaks: el.querySelectorAll('.pp-split').length,
                    unsafe: window.ppProbe || el.querySelector('script,img,[onerror]') !== null,
                };
            });
            const label = 'Job ' + job.id + ' at ' + width;
            check(result.copy === result.text && !result.overflow && !result.unsafe, label + ' lost readable text');
            check(JSON.stringify(result.headings) === JSON.stringify(expected[index]), label + ' headings ' + result.headings);
            if (index < 3) check(result.text === job.description, label + ' changed employer text');
            if (index === 1) check(result.breaks >= 2, label + ' lacked breaks in a long paragraph');
            if (index === 3) check(result.text.includes('Produce audio & video.') && !result.text.includes('ppProbe'), label + ' included unsafe content');
        }
    }
    check(!errors.length, errors.join(' / '));
    return 'Readable postings passed at both widths';
}
