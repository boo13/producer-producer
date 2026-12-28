// Exercise the schedule text alongside the employer link at the fold.
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    const check = (ok, text) => { if (!ok) throw Error(text); };
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(7000);
    const shifts = [
        ['Work a variety of shifts, including weekends and evenings.', /weekends and evenings/i],
        ['Must be willing to work overtime, nights, holidays, and weekends, often with short notice.', /overtime.*short notice/i],
        ['This role will at times include early morning and late night work.', /occasional early mornings and late nights/i],
        ['Flexibility to work extended hours.', /extended hours/i],
        ['Requirements & Skills: Bachelor’s degree in Journalism or an equivalent combination of education and work-related experience Flexible to work any shift Flexibility to absorb other duties as assigned in a very fast-paced setting.', /flexible to work any shift/i],
        ['Our reporters cover weekend sports and evening news. We produce a variety of shows for night audiences.', null],
        ['This position does not include overnight work. Experience covering evening broadcasts is a bonus.', null],
    ];
    const jobs = shifts.map(([sentence], i) => ({
        id: i + 1, title: 'Producer ' + (i + 1), description: 'Produce stories for a weekly news program.\nEdit scripts for the anchor.\n' + sentence,
        company_name: i === 4 ? 'Nexstar Media Group' : 'Studio ' + (i + 1), source: 'workday', city: 'New York', state: 'NY', country: 'US',
        first_seen: new Date().toISOString(), score: 90 - i, filter_status: 'pass', is_active: true,
        salary_min: 95000, salary_max: 125000, url: i === 4 ? 'https://nexstar.wd5.myworkdayjobs.com/nexstar/job/NY-New-York/News-Producer_REQ-1000' : 'https://example.invalid/jobs/' + (i + 1),
    }));
    let reads = 0;
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) {
            reads++;
            return json(jobs);
        }
        return route.abort();
    });
    let opened = 0;
    for (const [width, height] of [[320, 568], [390, 844], [768, 820], [1440, 900]]) {
        const mobile = width < 768;
        const feed = mobile ? '#m-feed' : '#company-list';
        const card = id => page.locator(feed + ' [data-opportunity-id="' + id + '"]');
        await page.setViewportSize({ width, height });
        await page.goto(root + '/');
        await card(1).waitFor();
        const before = reads;
        for (const [i, [, schedule]] of shifts.entries()) {
            const job = card(i + 1);
            const title = job.locator('.pp-card-toggle');
            await title.click();
            const text = (await job.locator('.pp-work, .pp-work-summary').allInnerTexts()).join(' ');
            check(schedule ? schedule.test(text) : !/nights|weekends|evenings/i.test(text), width + 'px, fixture ' + (i + 1) + ' ' + text);
            check(await job.locator('.pp-action-link').getAttribute('href') === jobs[i].url, 'Wrong employer link');
            await title.click();
        }
        const last = card(jobs.length - 2);
        const title = last.locator('.pp-card-toggle');
        // Position a collapsed card so its title is visible but the new controls would fall below the screen.
        await title.evaluate((button, mobile) => {
            const pane = mobile ? document.getElementById('m-feed') : window;
            const bottom = mobile ? pane.getBoundingClientRect().bottom : innerHeight;
            pane.scrollBy(0, button.getBoundingClientRect().bottom - bottom + 32);
        }, mobile);
        await title.click();
        const view = await last.evaluate((el, mobile) => {
            const pane = mobile ? document.getElementById('m-feed').getBoundingClientRect() : null;
            const top = pane?.top ?? document.querySelector('.header').getBoundingClientRect().bottom;
            const bottom = pane?.bottom ?? innerHeight;
            const button = el.querySelector('.pp-card-toggle');
            return { top, bottom, title: button.getBoundingClientRect().top,
                actions: el.querySelector('.pp-actions').getBoundingClientRect().bottom, focus: button === document.activeElement };
        }, mobile);
        check(view.title >= view.top && view.actions <= view.bottom + 1 && view.focus, 'Lost actions or focus at ' + width + ' ' + JSON.stringify(view));
        check(before === reads, 'Opening a job fetched more listings');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow at ' + width);
        opened++;
    }
    check(errors.length === 0, errors.join(' / '));
    return { checks: shifts.length * opened, opened, errors };
}
