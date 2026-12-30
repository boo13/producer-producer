// Run via playwright-cli run-code in a separate temporary profile.
// An already running static checkout must be available only on local port 8080.
async page => {
    const origin = 'http://localhost:8080';
    const opens = Date.parse('2028-02-29T21:59:59.999Z');
    const cutoff = opens + 1;
    const rows = [
        { id: 35, closing_at: '2028-02-29T17:00:00-05:00' },
        { id: 48, closing_date: '2028-02-29' },
        { id: 60, closing_at: null, closing_date: null },
    ].map(item => ({
        title: 'Series Producer ' + item.id, company_name: 'Studio', description: 'Produce a daily show.',
        source: 'greenhouse', filter_status: 'pass', score: 82, is_active: true,
        first_seen: '2028-02-25T00:00:00Z', posted_date: '2028-02-20T13:00:00Z',
        city: 'New York', state: 'NY', url: 'https://studio.example.org/jobs/' + item.id, ...item,
    }));
    const reads = [], errors = [];
    const verify = (q, note) => { if (!q) throw Error(note); };
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.addInitScript(start => {
        window.testNow = start;
        Date.now = () => window.testNow;
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
            writeText: async () => { throw new Error('No clipboard'); },
        } });
        if (location.origin !== 'null') {
            localStorage.setItem('pp_guest_savedIds', JSON.stringify([35,48,60]));
        }
    }, opens);
    await page.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (request.method() !== 'GET' && request.method() !== 'OPTIONS') return route.abort();
        const body = json => route.fulfill({ json, headers: { 'access-control-allow-origin': origin } });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return body({ok: true});
        if (path === '/opportunities/feed') {
            reads.push('feed');
            return body(url.searchParams.get('filter_status') === 'exception' ? [] : rows);
        }
        if (path === '/opportunities/35') {
            reads.push('detail');
            return body({...rows[0], in_current_feed: true});
        }
        if (url.origin === origin && request.method() === 'GET' && !['xhr','fetch'].includes(request.resourceType())) {
            return route.continue();
        }
        return route.abort();
    });
    const resume = (instant, view = false) => page.evaluate(({instant,view}) => {
        window.testNow = instant;
        if (view) window.dispatchEvent(new Event('pageshow'));
        else document.dispatchEvent(new Event('visibilitychange'));
    }, {instant,view});
    const judged = [];
    for (const width of [320,390,768,1440]) {
        await page.setViewportSize({width, height:830});
        const compact = width < 768;
        const feed = page.locator(compact ? '#m-feed' : '#company-list');
        const row = id => feed.locator('.pp-card-wrap[data-opportunity-id="' + id + '"]');
        const ids = () => feed.locator('.pp-card-wrap').evaluateAll(nodes =>
            nodes.map(n => Number(n.dataset.opportunityId)).sort((a,b)=>a-b).join(','));
        const saved = () => page.locator('[data-status="saved"]:visible').click();
        const job = row(35), hold = row(48), action = job.locator('.pp-action-link');
        await page.goto(origin + '/');
        await job.waitFor();
        const loaded = reads.length;
        verify(await ids() === '35,48,60', 'Initial set');
        await resume(cutoff);
        await job.waitFor({state:'detached'});
        verify(await ids() === '48,60' && reads.length === loaded, 'Initial deadline failed');
        const midnight = Date.parse('2028-03-01T00:00:00Z');
        await resume(midnight-1,true);
        verify(await ids() === '48,60', 'Final day cut short');
        await resume(midnight,true);
        verify(await ids() === '60' && reads.length === loaded, 'Day close did not update');
        await page.goto(origin + '/?job=35');
        await action.waitFor();
        if (compact) await job.locator('.pp-read-btn').click();
        const apply = compact ? page.locator('#m-overlay .m-overlay-apply') : action;
        await apply.focus();
        const viewed = reads.length;
        await resume(cutoff,true);
        const state = job.locator('.pp-card-status');
        verify(await state.textContent() === 'Deadline passed' && await state.isVisible(), 'Closed badge');
        verify(await job.locator('.pp-closing, .pp-action-link, .pp-job-link, .pp-manual-share').count() === 0,
            'Expired call to action or date');
        verify(await job.locator('.pp-card-body').isVisible(), 'Lost text');
        if (compact) {
            const overlay = page.locator('#m-overlay');
            verify(await overlay.isVisible() && !(await overlay.locator('.m-overlay-apply').count()), 'Stale details');
            verify((await overlay.locator('.m-overlay-meta').textContent()).includes('Deadline passed'), 'Phone status');
            verify(await overlay.locator('.m-overlay-back').evaluate(el => el === document.activeElement), 'Phone focus');
            await overlay.locator('.m-overlay-back').click();
        } else {
            verify(await job.locator('.pp-card-toggle').evaluate(el => el === document.activeElement), 'Keyboard focus');
        }
        verify(viewed === reads.length, 'Reread a direct role');
        await page.goto(origin + '/');
        await job.waitFor();
        await saved();
        await page.locator('.pp-share-saved:visible').click();
        const boxes = page.locator('#share-choices input');
        verify(await boxes.count() === 3, 'Wrong starting choices');
        const first = page.locator('#share-choices label').filter({hasText:'Series Producer 35'}).locator('input');
        const second = page.locator('#share-choices label').filter({hasText:'Series Producer 48'}).locator('input');
        await first.check();
        await second.check();
        await first.focus();
        const atSelection = reads.length;
        await resume(cutoff);
        verify(!await first.isChecked() && await first.isDisabled() && await second.isChecked(), 'Replaced selected job');
        verify(await page.locator('#share-submit').isDisabled(), 'One choice can still share');
        verify((await page.locator('#share-count').textContent()).includes('1 selected'), 'Unclear selection count');
        verify(atSelection === reads.length && await page.locator('#share-jobs').isVisible(), 'Rebuilt open choices');
        await page.keyboard.press('Escape');
        await state.waitFor();
        verify(await state.textContent() === 'Deadline passed' && await hold.locator('.pp-card-status').textContent() === 'Saved',
            'Lost the other job');
        verify(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Width overflow');
        judged.push(width);
    }
    verify(errors.length === 0, errors.join(' / '));
    return {widths:judged, reads:reads.length, errors};
}
