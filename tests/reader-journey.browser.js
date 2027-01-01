// Release checks for sharing a rule between two browsers with different boards.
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
        location_raw: i ? 'Brooklyn, NY' : 'Boston, MA', is_remote: false,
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
    const clipboard = [], shared = [];
    let mode = 'normal';
    await page.exposeFunction('captureRule', v => clipboard.push(v));
    await page.exposeFunction('captureSystem', v => shared.push(v));
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: address => captureRule(address) } });
        Object.defineProperty(navigator, 'share', { value: data => captureSystem(data) });
    });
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
        if (mode === 'incomplete' && url.searchParams.get('filter_status') === 'exception') {
            return route.fulfill({ status: 503, json: {detail: 'Unavailable'} });
        }
        const src = url.searchParams.has('window') ? [] :
            url.searchParams.get('filter_status') === 'exception' ? jobs.slice(0, 1) : jobs.slice(1);
        const at = Number(url.searchParams.get('offset') || 0);
        const limit = Number(url.searchParams.get('limit') || 100);
        return route.fulfill({json: src.slice(at, at + limit)});
    });
    const ids = () => page.locator('.pp-card-wrap').evaluateAll(nodes => nodes.map(n => Number(n.dataset.opportunityId)));


    const rule = '3.podcast.work.titles.soon.marketing';
    const base = 'https://producer-producer.com/#order=';
    const key = 'pp_guest_reader_order';
    const saved = () => page.evaluate(k => localStorage.getItem(k), key);
    const go = path => page.goto(origin + path);
    const editor = page.locator('#reader-dialog');
    const phone = page.locator('#order-phone');
    const focus = page.locator('#order-focus');
    const tune = page.locator('#order-tune');
    const sort = page.locator('#desktop-browse .listing-sort');
    const changeHash = text => page.evaluate(hash => { location.hash = hash; }, text);
    const checkMembers = (before, after, note) =>
        check([...before].sort().join() === [...after].sort().join() && after.length === new Set(after).size, note);

    await page.setViewportSize({ width: 1180, height: 770 });
    await go('/?category=producer&locations=extended&private=only-on-this-device');
    await page.locator('#desktop-browse .listing-sort option[value=reader]:enabled').waitFor({ state: 'attached' });
    const before = await ids();
    check(before.length === 8 && !before.includes(9), 'Broken expired-job fixture ' + before);
    const stableReads = reads.length;
    // Start somewhere other than Recommended. A preview must show the order
    // that actually lands, with truthful original positions and exact Undo.
    await sort.selectOption('newest');
    const newest = await ids();
    check(before.join() !== newest.join(), 'Newest must exercise a different tie order');
    await sort.selectOption('reader');
    await editor.waitFor();
    await page.locator('#order-changes > summary').click();
    await page.locator('#order-list li').first().waitFor();
    const proposal = await page.locator('#order-list li span').allTextContents();
    const previewIds = proposal.map(value => Number(value.match(/Studio (\d+)/)[1]) + 1);
    check(proposal.every((text, i) => {
        const from = newest.indexOf(previewIds[i]);
        return text.includes(i === from ? 'Kept position' : 'From ' + (from + 1) + ' ·');
    }), 'Preview described the wrong starting positions');
    await page.locator('#order-apply').click();
    check((await ids()).join() === previewIds.join(), 'The applied order differed from the preview');
    await page.locator('#order-wide button').last().click();
    check((await ids()).join() === newest.join() && await sort.inputValue() === 'newest', 'Undo lost Newest');
    await sort.selectOption('recommended');
    check((await ids()).join() === before.join() && reads.length === stableReads, 'A local order changed the board');
    await sort.selectOption('reader');
    await editor.waitFor();
    await tune.locator('summary').click();
    await page.locator('#order-titles').check();
    await page.locator('#order-soon').check();
    await page.locator('#order-later').selectOption('marketing');
    await page.locator('#order-remember').check();
    const info = await page.locator('#order-count').textContent();
    check(info.includes('3 first') && info.includes('3 closing soon'), 'Deadline or topic evidence: ' + info);
    await page.locator('#order-changes > summary').click();
    await page.locator('#order-list li').first().waitFor();
    const reasons = await page.locator('#order-list li').allTextContents();
    check(reasons.some(text => text.includes('Produce and edit our weekly podcast')), 'Missing quoted duty ' + JSON.stringify(reasons.find(t=>t.includes('Studio 5'))));
    check(reasons.filter(text => text.includes('Closes ')).length === 3, 'Unverified, distant or expired close date used');
    await page.locator('#order-send > summary').click();
    await page.locator('#order-copy').click();
    await page.locator('#order-native').click();
    check(clipboard.length === 1 && clipboard[0] === base + rule && JSON.stringify(shared) === JSON.stringify([{url: base + rule}]),
        'The only shared data should be a supported, versioned rule');
    check(!await saved() && (await ids()).join() === before.join(), 'The draft became a preference');
    await page.locator('#order-apply').click();
    const applied = await ids();
    checkMembers(before, applied, 'Preference changed membership');
    check(applied.slice(0, 3).join() === '5,4,6' && applied.at(-1) === 3, 'Topics, groups or dates ignored ' + applied);
    check((await saved()) === rule, 'Opt-in save missing');
    check(!page.url().includes('order=') && reads.length === stableReads, 'Changing the order made an extra request');
    await page.reload();
    await page.locator('#order-wide').waitFor();
    check((await ids()).join() === applied.join(), 'Explicitly saved order lost on reload');
    const query = page.locator('#desktop-browse .listing-search');
    await query.fill('Podcast Producer');
    await page.waitForFunction(() => document.querySelector('#order-wide').hidden);
    check(await sort.inputValue() !== 'reader' && await saved() === rule, 'Search did not take precedence');
    await query.fill('');
    await page.locator('#order-wide').waitFor();
    await page.locator('#order-wide button').last().click();
    check(!(await saved()) && (await ids()).join() === before.join(), 'Reset did not remove the saved order');

    // Leave a local draft open while a producer chooses a different default in
    // another tab. Apply and Undo must not write over that other tab's choice.
    const peer = await page.context().newPage();
    try {
        const video = '3.video.work.keep.any.none';
        const remember = page.locator('#order-remember');
        const action = page.locator('#order-wide button').last();
        await sort.selectOption('reader');
        await editor.waitFor();
        check(!await remember.isChecked(), 'New preview was already saved');
        await peer.addInitScript(ms => { Date.now = () => ms; }, fixed);
        await peer.setViewportSize({ width: 1180, height: 770 });
        await peer.goto(origin + '/#order=' + video);
        await peer.locator('#reader-dialog').waitFor();
        await peer.locator('#order-remember').check();
        await peer.locator('#order-apply').click();
        check(await saved() === video, 'Second tab did not save');
        await page.locator('#order-apply').click();
        check(await saved() === video && (await ids())[0] === 4, 'Unsaved preview erased another tab’s choice');
        await action.click();
        check(await saved() === video && (await ids()).join() === before.join(), 'Undo changed the saved choice');

        await go('/#order=' + rule);
        await editor.waitFor();
        await page.locator('#order-apply').click();
        await page.locator('#order-wide button').first().click();
        check(!await remember.isChecked(), 'A borrowed order turned into a saved preference');
        await focus.selectOption('news');
        await page.locator('#order-apply').click();
        check(await saved() === video, 'Editing a borrowed order erased the local default');
        await action.click();
        await action.click();
        check(await saved() === video, 'Reset of a temporary order erased the saved default');

        await page.reload();
        await page.locator('#order-wide button').first().click();
        check(await remember.isChecked() && await focus.inputValue() === 'video', 'Saved order did not survive reload');
        await focus.selectOption('podcast');
        await peer.reload();
        await peer.locator('#order-wide button').last().click();
        check(!await saved(), 'Second tab could not clear its own preference');
        await page.locator('#order-apply').click();
        check(!await saved() && await page.locator('#order-notice').isVisible(), 'A stale draft revived a forgotten order');
        await action.click();
        check(!await saved(), 'Undo restored a stale preference');
        await action.click();
        check(!await saved() && !await action.isVisible(), 'Stale order could not be reset locally');
    } finally {
        await peer.close();
    }

    await page.setViewportSize({ width: 320, height: 568 });
    await go('/#order=' + rule);
    await editor.waitFor();
    const local = await ids();
    check(local.length < before.length && !local.includes(1), 'Recipient should keep their own city ' + local);
    check(!await saved() && !await page.locator('#order-remember').isChecked(), 'A link remembered itself');
    check(!(new URL(page.url()).hash) && !(await phone.isVisible()), 'A preview should not remain in history or apply');
    check(await page.locator('#reader-title').textContent() === 'Shared order', 'Missing receipt context');
    await page.evaluate(() => document.fonts.ready);
    check(await editor.evaluate(d => {
        const button = document.getElementById('order-apply').getBoundingClientRect();
        const box = d.getBoundingClientRect();
        return d.scrollWidth === d.clientWidth && box.left >= 0 && box.right <= innerWidth &&
            button.top >= box.top && button.bottom <= box.bottom;
    }), '320px recipient must see the apply button');
    await page.keyboard.press('Escape');
    check((await ids()).join() === local.join() && !await saved(), 'Closing a link changed the list');
    await changeHash('order=' + rule);
    await editor.waitFor();
    await focus.selectOption('news');
    await page.locator('#order-later').selectOption('assistant');
    await page.locator('#order-send summary').click();
    await page.locator('#order-copy').click();
    check(clipboard[1] === base + '3.news.work.titles.soon.assistant', 'Edited link leaked recipient state');
    await page.locator('#order-apply').click();
    await phone.waitFor();
    checkMembers(local, await ids(), 'Adoption added or removed a result');
    await phone.locator('button').last().click();
    check((await ids()).join() === local.join() && !(await saved()), 'Undo must restore the recipient’s own board');

    for (const code of [rule + '.unknown', '3.podcast.work.keep.any.none?city=private', "javascript:alert(1)"]) {
        await changeHash('order=' + code);
        await page.locator('#order-notice').waitFor();
        check(!await editor.isVisible() && !(await saved()) && !(new URL(page.url()).hash), 'Invalid order accepted');
        await page.locator('#order-dismiss').click();
    }
    await page.setViewportSize({ width: 1280, height: 730 });
    await go('/?category=producer&locations=extended#order=v2.podcast.work');
    await editor.waitFor();
    check(await focus.inputValue() === 'podcast' && !(await saved()), 'Earlier preview code was lost');
    await page.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function(k, v) {
            if (k === 'pp_guest_reader_order') throw new DOMException('Blocked', 'QuotaExceededError');
            original.call(this, k, v);
        };
    });
    await page.locator('#order-remember').check();
    await page.locator('#order-apply').click();
    await page.locator('#order-notice').waitFor();
    check(!(await saved()) && (await ids())[0] === 4, 'A blocked save prevented local use');
    await page.locator('#order-wide button').last().click();
    check((await ids()).join() === before.join(), 'Undo with blocked storage');
    // A guest link must be inert if an account transition has started.
    // Only change the local fake's in-memory state. Don't perform a login.
    await page.evaluate(() => { window.api.token = 'placeholder-for-account-transition'; });
    await changeHash('order=' + rule);
    await page.locator('#order-notice').waitFor();
    check(!await editor.isVisible() && !await saved() && (await ids()).join() === before.join() &&
        !await sort.locator('option[value="reader"]').count(), 'A partial session enabled guest ordering');
    await page.evaluate(() => { window.api.token = null; });
    await page.locator('#order-dismiss').click();

    mode = 'incomplete';
    await go('/?category=producer&locations=extended&test=failure#order=' + rule);
    await page.waitForFunction(() => !document.getElementById('order-notice').hidden ||
        document.getElementById('reader-dialog').open, undefined, { timeout: 12000 });
    check(await page.locator('#order-notice').isVisible(), 'No feedback for the incomplete board');
    check(!(await editor.isVisible()) && !(await saved()), 'Partial feed showed a preview');
    check((await sort.locator('option[value="reader"]').count()) === 0 ||
        await sort.locator('option[value="reader"]').isDisabled(), 'An incomplete feed can still be reordered');
    check(!errors.length, errors.join(','));
    return { positions: [before, applied], local, covered: info, failures: errors, private: clipboard.length };
}
