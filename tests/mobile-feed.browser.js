// Run with playwright-cli run-code --filename tests/mobile-feed.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const jobs = [1, 2, 3].map(id => ({
        id, title: 'Video Producer ' + id, company_name: 'Studio', city: 'New York', state: 'NY',
        first_seen: new Date().toISOString(), posted_date: '2025-12-31T23:00:00-05:00',
        score: 91 - id, url: 'https://example.com/jobs/' + id, is_active: true, filter_status: 'pass',
        description: 'Produce interviews for the evening broadcast.',
    }));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) return json(jobs);
        if (url.pathname.endsWith('/stats')) return json({});
        return route.abort();
    });
    const dev = await page.context().newCDPSession(page);
    await dev.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await page.setViewportSize({ width: 390, height: 844 });
    const feed = page.locator('#m-feed');
    const card = id => feed.locator('[data-opportunity-id="' + id + '"]');
    const toggle = id => card(id).locator('.pp-card-toggle');
    const swipe = async (el, delta, dy = 0) => {
        await el.scrollIntoViewIfNeeded();
        const box = await el.boundingBox();
        const x = box.x + box.width * (delta > 0 ? 0.2 : 0.8);
        const y = box.y + box.height / 2;
        const touch = (type, t) => dev.send('Input.dispatchTouchEvent', {
            type, touchPoints: t === null ? [] : [{ x: x + t * delta, y: y + t * dy, id: 1 }],
        });
        await touch('touchStart', 0);
        for (let i = 1; i <= 9; i++) await touch('touchMove', i / 9);
        await touch('touchEnd', null);
    };
    for (const motion of ['reduce', 'no-preference']) {
        await page.emulateMedia({ reducedMotion: motion });
        await page.goto(origin + '/');
        await card(1).waitFor();
        await page.evaluate(() => document.fonts.ready);
        check(await page.getByRole('main').count() === 1 &&
            await page.getByRole('heading', { level: 1 }).count() === 1, 'Mobile page landmarks missing');
        check(await feed.locator('.pp-actions').count() === 0, 'Hidden action controls were built for every job');
        check((await card(1).innerText()).includes('Posted Jan 1'), 'Posting date was not formatted in UTC');
        if (motion === 'reduce') {
            check(await card(1).evaluate(el => getComputedStyle(el).animationName) === 'none',
                'Reduced motion still animates the feed');
        } else {
            await page.evaluate(() => Promise.allSettled(document.getAnimations().map(a => a.finished)));
        }
        await swipe(toggle(1), 120);
        await card(1).getByText('Saved', { exact: true }).waitFor();
        check(await toggle(1).getAttribute('aria-expanded') === 'false', 'A swipe opened the job');
        check(await feed.locator('.pp-card-wrap').count() === 3, 'Saving unexpectedly removed the job');
        await toggle(1).click();
        const save = card(1).locator('.pp-action-save');
        check(await save.getAttribute('aria-pressed') === 'true', 'Opening did not reflect the saved state');
        await toggle(1).click();
        await toggle(1).click();
        check(await card(1).locator('.pp-actions').count() === 1, 'Reopening duplicated the actions');
        await swipe(card(1).locator('.pp-swipe-row'), -120);
        await card(1).waitFor({ state: 'hidden' });
        check(await page.textContent('#m-results-caption') === '2 jobs', 'Passing did not update the count');
        await page.click('#undo-toast-btn');
        await card(1).waitFor();
        check(await card(1).locator('.pp-card-status').innerText() === 'Saved', 'Undo lost the prior saved state');
        await toggle(1).click();
        await save.click();
        await page.click('#undo-toast-btn');
        await toggle(1).click();
        await save.click();
        await swipe(toggle(2), 22, 90);
        check(await toggle(2).getAttribute('aria-expanded') === 'false' &&
            await card(2).locator('.pp-card-status').isHidden(), 'Vertical scrolling activated a job');
        await page.waitForSelector('#m-feed .pp-card-wrap');
    }
    await page.setViewportSize({ width: 320, height: 568 });
    await page.click('#show-filters');
    const rows = await page.locator('.m-filter-categories button').evaluateAll(els =>
        els.map(el => [el.offsetTop, el.clientWidth >= el.scrollWidth]));
    check(new Set(rows.map(r => r[0])).size === 2 && rows.every(r => r[1]), 'Filters overflowed on a small phone');
    check(!errors.length, errors.join('\n'));
    return { touch: ['reduce', 'no-preference'], rows: rows.length, errors };
}
