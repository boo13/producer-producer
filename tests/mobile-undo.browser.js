// Keep the undo action reachable without covering the following keyboard targets.
async page => {
    const origin = 'http://localhost:8080';
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const jobs = [1, 2, 3].map(id => ({
        id, title: id === 1 ? 'Film Producer, Fixed-Term' : 'Producer, Documentary Series ' + id,
        company_name: 'Studio ' + id, city: 'New York', state: 'NY', country: 'US',
        description: 'Produce original short films, arrange interviews and edit the program for broadcast.',
        score: 89 - id, first_seen: new Date().toISOString(), filter_status: 'pass', is_active: true,
        url: 'https://example.invalid/jobs/' + id,
    }));
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) return json(jobs);
        return route.abort();
    });
    const unobstructed = () => page.evaluate(() => {
        const active = document.activeElement;
        const box = active.getBoundingClientRect();
        const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return active === top || active.contains(top);
    });
    let targets = 0;
    for (const [width, height, size] of [[320, 568, 16], [390, 844, 16], [320, 568, 24], [320, 568, 32], [390, 844, 32]]) {
        await page.setViewportSize({ width, height });
        await page.goto(origin + '/?q=producer');
        await page.evaluate(size => { document.documentElement.style.fontSize = size + 'px'; }, size);
        const card = page.locator('#m-feed [data-opportunity-id="1"]');
        const title = card.locator('.pp-card-toggle');
        await title.waitFor();
        await title.focus();
        await page.keyboard.press('Enter');
        const save = card.locator('.pp-action-save');
        await save.waitFor();
        await page.keyboard.press('Tab');
        check(await save.evaluate(el => el === document.activeElement), 'Did not reach Save');
        await page.keyboard.press('Enter');
        const undo = page.locator('#undo-toast-btn');
        await undo.waitFor();
        const view = await page.evaluate(() => {
            const feed = document.querySelector('#m-feed').getBoundingClientRect();
            const toast = document.getElementById('undo-toast').getBoundingClientRect();
            const tabs = [...document.querySelectorAll('#m-status-tabs button')];
            return { height: feed.height, below: toast.top - feed.bottom,
                rows: new Set(tabs.map(el => el.offsetTop)).size,
                overflow: document.documentElement.scrollWidth > innerWidth,
                text: document.getElementById('undo-toast-text').textContent };
        });
        check(!view.overflow && view.below >= 0 && view.height >= 115, 'Undo blocked the feed ' + JSON.stringify(view));
        check(view.text.includes('Saved on this device') && view.text.includes(jobs[0].title), 'Lost the status announcement');
        check(size > 16 || view.rows === 1, 'Tabs wrapped at normal text size');
        check(await unobstructed(), 'Save covered after selection');
        for (const action of ['.pp-action-apply', '.pp-action-pass', '.pp-action-link', '.pp-job-link']) {
            await page.keyboard.press('Tab');
            check(await page.evaluate(sel => document.activeElement.matches(sel), action) && await unobstructed(),
                'Covered action ' + action + ' at ' + width + ' / ' + size);
            targets++;
        }
        await undo.click();
        check(await title.evaluate(el => document.activeElement === el) && await unobstructed(), 'Restored job was offscreen');
        check(await page.locator('#m-feed').evaluate(el => !el.style.marginBottom), 'Undo left a gap in the feed');
        check(await page.locator('#m-status-tabs [data-status="saved"]').innerText() === 'Saved', 'Saved count did not reset');
    }
    check(!errors.length, errors.join(' / '));
    return { targets, errors };
}
