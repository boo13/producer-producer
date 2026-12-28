// Two shared jobs opened by the same guest must not erase one another.
async page => {
    const origin = 'http://localhost:8080';
    const errors = [], extra = [];
    const check = (ok, msg) => { if (!ok) throw Error(msg); };
    const jobs = [
        [56303, 'Executive Producer', 'Netflix'], [54870, 'Senior Producer', 'NPR'],
        [56340, 'Film Producer', 'Patagonia'],
    ].map(([id, title, company_name]) => ({
        id, title, company_name, source: 'greenhouse', is_active: true, filter_status: 'pass',
        city: 'New York', state: 'NY', country: 'US', score: 80, first_seen: new Date().toISOString(),
        location_raw: 'New York, NY', description: 'Produce interviews, edit stories and book guests.',
        url: 'https://example.com/jobs/' + id,
    }));
    const pages = [page, await page.context().newPage(), await page.context().newPage()];
    const [a,b,board] = pages;
    const empty = {saved:[],applied:[],passed:[]};
    const read = tab => tab.evaluate(() => Object.fromEntries(['saved','applied','passed'].map(key => [
        key, JSON.parse(localStorage.getItem('pp_guest_' + key + 'Ids') || '[]').sort(),
    ])));
    const verify = async (tab, expected) => {
        const actual = await read(tab);
        check(JSON.stringify(actual) === JSON.stringify({...empty,...expected}), 'Lost changes ' + JSON.stringify(actual));
    };
    const mode = (tab, key) => tab.locator('[data-status="' + key + '"]:visible');
    const card = (tab, id) => tab.locator('.pp-card-wrap[data-opportunity-id="' + id + '"]:visible');
    const button = (tab,id, action) => card(tab,id).locator('.pp-action-' + action);
    const show = async (tab,id) => {
        await tab.goto(origin + '/?job=' + id);
        await button(tab,id,'save').waitFor();
    };
    const undo = tab => tab.locator('#undo-toast-btn');
    const saved = tab => tab.locator('.pp-share-saved:visible');
    for (const tab of pages) {
        tab.setDefaultTimeout(6200);
        tab.on('pageerror', err => errors.push(err.message));
        await tab.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin === origin) return route.continue();
            const json = body => route.fulfill({contentType:'application/json', body:JSON.stringify(body)});
            if (url.pathname.endsWith('/health')) return json({status:'ok'});
            if (url.pathname.endsWith('/opportunities/feed')) return json(url.searchParams.get('filter_status') === 'exception' ? [] : jobs);
            const id = Number(url.pathname.split('/').pop());
            if (jobs.some(job => job.id === id)) return json(jobs.find(job => job.id === id));
            if (url.hostname !== 'fonts.googleapis.com' && url.hostname !== 'fonts.gstatic.com') extra.push(url.href);
            return route.abort();
        });
    }
    const results = [];
    for (const width of [320, 1280]) {
        for (const tab of pages) await tab.setViewportSize({width, height: 800});
        await board.goto(origin + '/');
        await card(board,56303).waitFor();
        await board.evaluate(() => ['saved','applied','passed'].forEach(key => localStorage.removeItem('pp_guest_' + key + 'Ids')));
        await board.reload();
        await card(board,56303).waitFor();
        await mode(board,'saved').click();
        await show(a,56303);
        await show(b,54870);
        await button(a,56303,'save').click();
        await card(board,56303).waitFor();
        await button(b,54870,'save').click();
        await verify(board,{saved:[54870,56303]});
        await saved(board).waitFor();
        await card(board,54870).waitFor();
        await board.reload();
        await mode(board,'saved').click();
        await saved(board).waitFor();
        await saved(board).click();
        const dialog = board.locator('#share-jobs');
        await dialog.waitFor();
        check(await dialog.locator('input[type="checkbox"]').count() === 2, 'Picker did not contain both jobs');
        await board.keyboard.press('Escape');
        await button(b,54870,'apply').click();
        await card(board,54870).waitFor({state:'hidden'});
        await undo(a).click();
        await verify(board,{applied:[54870]});
        await mode(board,'applied').click();
        await card(board,54870).waitFor();
        await button(a,56303,'save').click();
        await button(b,54870,'pass').click();
        await verify(board,{saved:[56303],passed:[54870]});
        await undo(b).click();
        await verify(board,{saved:[56303],applied:[54870]});
        await show(b,56303);
        await button(b,56303,'apply').click();
        await undo(a).waitFor({state:'hidden'});
        await verify(board,{applied:[54870,56303]});
        await undo(b).click();
        await verify(board,{saved:[56303],applied:[54870]});
        await mode(board,'saved').click();
        await card(board,56303).waitFor();
        await show(b,56340);
        await button(b,56340,'save').click();
        await saved(board).waitFor();
        await verify(board,{saved:[56303,56340],applied:[54870]});
        await saved(board).click();
        const inputs = dialog.locator('input[type="checkbox"]');
        await inputs.nth(0).check();
        await inputs.nth(1).check();
        await button(b,56340,'save').click();
        await board.waitForFunction(() => !document.querySelector('[data-opportunity-id="56340"]'));
        await dialog.locator('#share-submit').click();
        check((await dialog.locator('#share-count').innerText()).includes('Refresh your list'), 'Shared a removed job');
        await board.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
        const focus = async () => board.evaluate(() => document.activeElement?.dataset.status ||
            document.activeElement?.className || document.activeElement?.tagName);
        await board.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const picker = await focus();
        check(picker === 'saved', 'No keyboard focus after the shortlist shrank: ' + picker);
        await button(b,56340,'save').click();
        await saved(board).waitFor();
        await saved(board).click();
        await show(a,54870);
        await button(a,54870,'save').click();
        await board.waitForFunction(() => document.querySelectorAll('.pp-card-wrap').length === 3);
        await board.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
        await board.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        check((await focus()).includes('pp-share-saved'), 'Lost replacement share launcher: ' + await focus());
        if (width === 320) {
            await card(board,56340).locator('.pp-card-toggle').click();
            await card(board,56340).locator('.pp-read-btn').click();
            const applied = board.locator('.m-overlay-applied');
            await applied.waitFor();
            await button(b,56340,'apply').click();
            await card(board,56340).waitFor({state:'hidden'});
            await board.waitForFunction(() => document.querySelector('.m-overlay-applied')?.getAttribute('aria-pressed') === 'true');
            await board.locator('.m-overlay-back').click();
            await board.waitForFunction(() => document.activeElement?.classList.contains('pp-card-toggle'));
            check(await card(board,56303).isVisible(), 'The saved list was lost after reading a job');
            await verify(board,{saved:[54870,56303],applied:[56340]});
        }
        check(await board.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Page overflow');
        results.push(width);
    }
    await board.evaluate(() => ['saved','applied','passed'].forEach(key => localStorage.removeItem('pp_guest_' + key + 'Ids')));
    // Recover one damaged list without overwriting unrelated valid actions.
    await board.evaluate(() => {
        localStorage.setItem('pp_guest_savedIds', '{');
        localStorage.setItem('pp_guest_appliedIds', '[54870]');
    });
    await show(a,56303);
    await button(a,56303,'save').click();
    await verify(board,{saved:[56303],applied:[54870]});
    await show(a,56340);
    await a.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key, value) {
            if (key.startsWith('pp_guest_')) throw new DOMException('Quota exceeded', 'QuotaExceededError');
            return original.call(this, key, value);
        };
    });
    await button(a,56340,'save').click();
    check((await a.locator('#undo-toast-text').innerText()).includes('in this tab only'), 'Storage rejection looked permanent');
    await verify(board,{saved:[56303],applied:[54870]});
    await undo(a).click();
    check(await button(a,56340,'save').getAttribute('aria-pressed') === 'false', 'In-memory Undo failed');
    await a.reload();
    await button(a,56340,'save').waitFor();
    check(await button(a,56340,'save').getAttribute('aria-pressed') === 'false', 'A failed write survived reload');
    await button(a,56340,'save').click();
    check((await a.locator('#undo-toast-text').innerText()).includes('on this device'), 'Storage still reported blocked');
    await verify(board,{saved:[56303,56340],applied:[54870]});
    await b.close();
    await board.close();
    check(!errors.length && !extra.length, JSON.stringify({errors, extra}));
    return {results, errors, extra};
}
