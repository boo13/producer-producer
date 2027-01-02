// Verify the actual browser tool registry and the mobile fallback without account access.
// Fake employers, a frozen calendar, and an isolated API. No sign-in or writes to a server.
async page => {
    const origin = 'http://localhost:8080';
    const check = (ok, detail) => { if (!ok) throw Error(detail); };
    const errors = [], reads = [];
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(8000);
    const fixed = Date.parse('2027-01-01T14:30:00Z');
    const titles = ['Development Producer', 'Field Producer', 'Marketing Producer', 'Podcast Producer',
        'Associate Podcast Producer', 'Senior Producer', 'Line Producer', 'Executive Producer', 'Marketing Producer'];
    const jobs = titles.map((title, i) => ({
        id: i + 1, company_name: 'Studio ' + i, title, score: 97 - i, source: 'greenhouse',
        url: 'https://employer.invalid/job/' + (i + 1), is_active: true, filter_status: i ? 'pass' : 'exception',
        city: i ? 'New York' : 'Boston', state: i ? 'NY' : 'MA', country: 'US',
        location_raw: i === 6 ? 'Remote (NY)' : i ? 'Brooklyn, NY' : 'Boston, MA', is_remote: i === 6,
        description_cleaned: i === 5 ? 'Produce and edit our weekly podcast.' : 'Book guests and edit interviews.',
        media_category: [3, 4, 5].includes(i) ? 'podcast' : 'video',
        first_seen: new Date(fixed - (10 - i) * 69000).toISOString(),
        ...(i === 1 ? { closing_date: '2027-01-15' } : {}),
        ...(i === 2 ? { closing_date: '2027-01-02' } : {}),
        ...(i === 4 ? { closing_at: '2027-01-03T04:59:00Z' } : {}),
        ...(i === 6 ? { closing_date: '2027-02-31' } : {}),
        ...(i === 7 ? { closing_date: '2027-01-16' } : {}),
        ...(i === 8 ? { closing_date: '2026-12-31', is_active: false } : {}),
    }));

    await page.addInitScript(n => { Date.now = () => n; }, fixed);
    await page.context().route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin === origin) {
            return route.continue();
        }
        if (url.pathname.endsWith('/health')) return route.fulfill({json: {status: 'healthy'}});
        if (request.method() !== 'GET' || !url.pathname.endsWith('/opportunities/feed')) return route.abort();
        if (request.headers().authorization || url.search.includes('order=')) throw Error('Account or order data entered a request');
        reads.push(url.search);
        const src = url.searchParams.has('window') ? [] :
            url.searchParams.get('filter_status') === 'exception' ? jobs.slice(0, 1) : jobs.slice(1);
        const at = Number(url.searchParams.get('offset') || 0);
        const limit = Number(url.searchParams.get('limit') || 100);
        return route.fulfill({json: src.slice(at, at + limit)});
    });
    const ids = () => page.locator('.pp-card-wrap').evaluateAll(nodes => nodes.map(n => Number(n.dataset.opportunityId)));

    const key = 'pp_guest_reader_order';
    const saved = () => page.evaluate(k => localStorage.getItem(k), key);
    const go = path => page.goto(origin + path);
    const editor = page.locator('#reader-dialog');

    const focus = page.locator('#order-focus');

    const sort = page.locator('#desktop-browse .listing-sort');
    const checkMembers = (before, after, note) =>
        check([...before].sort().join() === [...after].sort().join() && after.length === new Set(after).size, note);

    await page.setViewportSize({ width: 1180, height: 770 });
    await go('/?category=producer&locations=extended&private=only-on-this-device');
    await page.locator('#desktop-browse .listing-sort option[value=reader]:enabled').waitFor({ state: 'attached' });
    const before = await ids();
    check(before.length === 8 && !before.includes(9), 'Broken expired-job fixture ' + before);

    // Browsers without native introspection must still support the portable
    // workflow. To run both paths enable WebMCP and WebMCPTesting in Chromium.
    const real = await page.evaluate(async () => {
        const context = document.modelContext;
        if (!context?.getTools) return false;
        const tools = await context.getTools();
        if (tools.length !== 5) throw Error("Expected 5 native site tools. Found "+tools.length)
        return true;
    });
    const invoke = async (name, input={}) => page.evaluate(async ({name,input})=>{
        const context = document.modelContext, registry=await context.getTools();
        const tool = registry.find(t=>t.name===name)
        if(!tool) throw Error(name+' is unavailable.')
        const out=await context.executeTool(tool, input);
        return typeof out==='string'?JSON.parse(out):out;
    },{name,input});
    if (!real) {
        await go('/#view=podcast.pay.compact.no-dates.reasons.later-marketing');
        await editor.waitFor();
        const jobs = await ids();
        check(await focus.inputValue() === 'podcast' && !await saved(), 'Link should only preview');
        await page.locator('#order-apply').click();
        check((await ids())[0] === 4 && !await saved(), 'Layout link did not stay temporary');
        checkMembers(jobs, await ids(), 'Shared view removed a job');
        check(await page.locator('.view-compact').count() === jobs.length, 'Layout failed');
        await page.reload();
        check(!await editor.isVisible() && !await saved(), 'Temporary view survived a restart');
        await page.setViewportSize({ width: 375, height: 812 });
        await page.goto(origin + '/views/#phone');
        const prompt = await page.locator('#instructions').inputValue();
        check(prompt.includes('podcast.pay.compact.reasons.later-marketing') && !prompt.includes('only-on-this-device'), 'Unsafe prompt');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal scroll in the phone guide');
        await page.locator('.guide .example').click();
        await editor.waitFor();
        await page.locator('#order-apply:enabled').waitFor();
        const phoneJobs = await ids();
        check(!await saved() && !await page.evaluate(() => location.hash), 'Opening the example persisted a view');
        const studio = page.locator('#view-studio');
        await studio.locator('summary').click();
        const shortcut = async text => {
            await page.locator('#view-input').fill(text);
            await page.locator('#view-command button').click();
        };
        await shortcut('Podcast first, remote jobs only');
        check(await page.locator('#view-error').isVisible() && await page.locator('#view-pay').isChecked(),
            'Unsupported filter was silently dropped or replaced the open draft');
        await shortcut('Video first, remote jobs first, compact, hide dates');
        check(await focus.inputValue() === 'video' && await page.locator('#view-remote').isChecked() &&
            !await page.locator('#view-pay').isChecked(), 'A shortcut did not replace the preview');
        await page.locator('#view-file > summary').click();
        await page.locator('#view-name').fill('Morning board');
        await page.locator('#view-file-button').click();
        check((await page.locator('#view-status').textContent()).includes('Saved'), 'Named view did not save');
        await page.locator('#order-apply').click();
        check(!await saved(), 'Named view became a remembered preference');
        const card = page.locator('.pp-card-wrap').first();
        const title = card.locator('.pp-card-toggle');
        const date = card.locator('.pp-view-date').first();
        check(!await date.isVisible(), 'Posting date should be in details');
        await title.click();
        check(await date.isVisible(), 'Posting date was lost when expanded');
        await title.click();
        const bar = page.locator('#order-phone');
        await bar.locator('button').first().click();
        await studio.locator('summary').click();
        await page.locator('#view-library').selectOption({ label: 'Morning board' });
        check(await focus.inputValue() === 'video' && await page.locator('#view-remote').isChecked(), 'Local library lost the settings');
        await editor.locator('.settings-close').click();
        await bar.locator('button').last().click();
        check((await ids()).join() === phoneJobs.join(), 'Manual Undo failed');
        check(!errors.length, errors.join(' / '));
        return { path: 'phone / portable view', toolsTested: false, kept: jobs.length, errors };
    }
    const state = () => invoke('get_producer_view');
    const propose = v => invoke('preview_producer_view', v);
    const apply = preview => invoke('apply_producer_view',{ preview });
    const discard = preview => invoke('discard_producer_preview',{ preview });
    const undo = () => invoke('undo_producer_view');
    const init = await state();
    check(init.ok && init.total===before.length && !init.canUndo && !init.pending,'Initial scope '+JSON.stringify(init));
    const selectedCard = page.locator('.pp-card-wrap[data-opportunity-id="4"]');
    const titleButton = selectedCard.locator('.pp-card-toggle');
    await titleButton.focus();
    await page.keyboard.press('Enter');
    check(await titleButton.getAttribute('aria-expanded') === 'true', 'Keyboard details failed before choosing any priorities');
    await selectedCard.locator('.view-similar').click();
    check(await focus.inputValue() === 'podcast' && !(await state()).ok, 'Manual job example must match and remain human-owned');
    await page.keyboard.press('Escape');
    check(await selectedCard.locator('.view-similar').evaluate(e => document.activeElement === e), 'Closing the preview lost the job');
    await titleButton.click();
    check(await titleButton.getAttribute('aria-expanded') === 'false', 'Job did not close after a preview');

    // A partially initialized or signed-in account must block the registry too.
    await page.evaluate(() => { window.api.token = 'placeholder-for-account-transition'; });
    check(!(await state()).ok && !(await propose({pay: true})).ok, 'Account transition exposed a guest tool');
    await page.evaluate(() => { window.api.token = null; });
    const cold = await page.evaluate(()=>JSON.stringify(localStorage));
    const stableReads = reads.length;
    const one = await propose({focus:'podcast',pay:true,compact:true,reasons:true});
    check(one.ok && !one.applied && one.total===before.length && one.moved>0 && (await ids()).join()===before.join(),'Preview changed the board '+JSON.stringify(one));
    check(await editor.isVisible() && !await page.locator('#order-remember').isChecked(),'Missing local preview');
    check(!JSON.stringify(one).includes('Studio')&&!one.link.includes('only-on-this-device'),'Unexpected data in tool response');
    const two=await propose({hideDates:true,later:'marketing'});
    check(two.ok && two.priorities.includes('podcast') && two.priorities.includes('compact') && two.priorities.includes('later-marketing'),'Follow-up lost prior choices '+JSON.stringify(two));
    check(!(await apply(one.preview)).ok && !(await discard(one.preview)).ok,'Superseded preview still usable');
    check((await apply(two.preview)).ok,'Apply refused');
    const next = await ids();
    check(next[0]===4 && next.at(-1)===3,'Grouping incorrect '+next);
    checkMembers(before, next, 'Membership changed');
    const applied=await state();
    check(applied.canUndo && applied.active.hideDates && !applied.pending,'No Undo');
    check((await page.locator('.view-compact').count())===before.length && (await page.locator('.view-reason').count())>=2,'Layout or reasons missing');
    const same = await propose({ focus: 'podcast' });
    check(same.ok && same.moved === 0 && (await apply(same.preview)).ok, 'Repeated priority reported a move');
    const selected=await page.locator('.pp-card-wrap').first().getAttribute('oai-annotation-metadata');
    check(selected===JSON.stringify({like:1}),'Annotation metadata should be just a position '+selected);
    check((await undo()).ok && (await ids()).join()===before.join(),'Undo failed');
    check(!(await undo()).ok&&!(await apply(two.preview)).ok,'Replayed failed receipt');
    check(await page.locator('.view-compact,.view-no-dates,.view-reason').count()===0,'Layout not restored');
    const remote = await propose({ remote:true, reasons:true });
    check(remote.ok && remote.summary.includes('1 marked remote') && (await apply(remote.preview)).ok, 'Remote preview failed');
    check((await ids())[0] === 7 && (await ids()).length === before.length, 'Remote priority changed membership or missed the listing');
    check((await undo()).ok && (await ids()).join() === before.join(), 'Could not restore the original order after remote priority');
    const like=await propose({like:before.indexOf(4)+1,mode:'replace'});
    check(like.ok && like.priorities==='podcast','Job topic was not grounded '+JSON.stringify(like));
    check((await discard(like.preview)).ok && !(await apply(like.preview)).ok,'Cancel or subsequent replay failed');
    await sort.selectOption('newest');
    const newest = await ids();
    const byExample = await propose({like:newest.indexOf(4)+1,mode:'replace',compact:true});
    check(byExample.ok && byExample.priorities.includes('podcast'), 'Pointed job changed with a different sort');
    check((await apply(byExample.preview)).ok && (await undo()).ok && await sort.inputValue()==='newest' &&
        (await ids()).join()===newest.join(), 'Tool lost the prior sort');
    await sort.selectOption('recommended');
    const hand=await propose({focus:'editor',compact:true});
    check(hand.ok && await focus.inputValue()==='editor','Direct role unavailable');
    await focus.selectOption('podcast');
    check(!(await propose({recent:true})).ok && !(await apply(hand.preview)).ok && !(await discard(hand.preview)).ok, 'Agent overwrote a human draft');
    await page.keyboard.press('Escape');
    const savedDraft=await propose({pay:true});
    await page.locator('#order-remember').check();
    check(!(await apply(savedDraft.preview)).ok && !await saved(),'Agent persisted a choice');
    await page.keyboard.press('Escape');
    await sort.selectOption('reader');
    check(!(await propose({pay:true})).ok,'Agent took over a manual draft');
    await page.keyboard.press('Escape');
    check((await page.evaluate(()=>JSON.stringify(localStorage)))===cold && reads.length===stableReads,'Tool made a network read or saved a preference');
    const authDraft = await propose({ recent:true });
    await page.evaluate(() => { window.api.token = 'placeholder-for-account-transition'; });
    check(!(await apply(authDraft.preview)).ok, 'Account change allowed committing a stale preview');
    await page.evaluate(() => { window.api.token = null; });
    await page.keyboard.press('Escape');
    const previewBody = await propose({recent:true,compact:true});
    await page.evaluate(()=>dispatchEvent(new Event('resize')));
    await page.waitForTimeout(240);
    await page.keyboard.press('Escape');
    check(!(await apply(previewBody.preview)).ok,'Closed preview remained active');
    await go('/#view=podcast.pay.compact.no-dates.reasons.later-marketing');
    await editor.waitFor();
    check(!await page.locator('#order-remember').isChecked() && !(await state()).ok,'An incoming link could be applied by a tool');
    await page.locator('#order-apply').click();
    check((await ids())[0]===4 && !await saved(),'Preview did not stay local');
    check(!(await undo()).ok,'Undo reached a human decision');
    check(!errors.length,errors.join(' | '));
    return {real, actions:5, total:before.length, moved:one.moved, undo:(await ids()).length, errors};

}
