// Run with playwright-cli run-code --filename tests/first-visit.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    page.setDefaultTimeout(6000);
    page.on('pageerror', error => errors.push(error.message));
    const jobs = Array.from({ length: 78 }, (_, i) => ({
        id: i + 1, title: 'Video Producer', company_name: 'Studio', filter_status: 'pass',
        city: 'New York', state: 'NY', score: 80, is_active: true, first_seen: new Date().toISOString(),
        url: 'https://example.com/jobs/' + (i + 1), description: 'Book guests for a weekly news program.',
    }));
    await page.addInitScript(() => {
        Object.defineProperty(window, 'localStorage', {
            get() { throw new DOMException('Storage is disabled', 'SecurityError'); },
        });
    });
    const requests = [];
    let release;
    const waiting = new Promise(resolve => { release = resolve; });
    await page.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === origin) return route.continue();
        const json = body => route.fulfill({
            status: 200, contentType: 'application/json', body: JSON.stringify(body),
            headers: { 'access-control-allow-origin': '*' },
        });
        if (url.pathname === '/health') return json({ status: 'ok' });
        if (!url.pathname.startsWith('/opportunities/') && url.pathname !== '/auth/magic-link') {
            return route.abort();
        }
        requests.push({ path: url.pathname, method: request.method(), headers: request.headers() });
        if (url.pathname === '/auth/magic-link') return json({ success: true });
        if (url.pathname === '/opportunities/1') return json(jobs[0]);
        if (url.pathname === '/opportunities/feed') {
            await waiting;
            return json(jobs);
        }
        return route.abort();
    });
    await page.setViewportSize({ width: 768, height: 830 });
    await page.goto(origin + '/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.api && document.querySelector('#refresh-btn').disabled);
    const placeholders = page.locator('#skeleton-list .skeleton-item:visible');
    check(await placeholders.count() === 5, 'Blank list or duplicate placeholders while loading');
    check(await page.locator('#company-list .empty-state').count() === 0, 'A loading list showed an empty state');
    await page.setViewportSize({ width: 390, height: 820 });
    await page.locator('#m-feed .skeleton-item').first().waitFor();
    check(await page.locator('#skeleton-list').count() === 1, 'Duplicate loading IDs after a phone resize');
    await page.setViewportSize({ width: 768, height: 830 });
    await placeholders.first().waitFor();
    release();
    const cards = page.locator('#company-list .pp-card-wrap');
    await cards.first().waitFor();
    check(await cards.count() === 78 && await placeholders.count() === 0, 'Guest feed did not replace placeholders');
    check(await page.textContent('#results-caption') === '78 jobs · NYC area', 'Default location was unclear');
    check(await page.getAttribute('#desktop-browse .listing-search', 'placeholder') === 'Search jobs', 'Clipped search hint');
    await page.locator('#status-chips [data-status=passed]').focus();
    await page.keyboard.press('Tab');
    check(await page.evaluate(() => document.activeElement.id) === 'skip-to-filters', 'Keyboard shortcut inaccessible');
    await page.keyboard.press('Enter');
    check(await page.evaluate(() => document.activeElement.id) === 'listing-location', 'Skipped to wrong control');
    await page.locator('#status-chips [data-status=saved]').click();
    check(await page.locator('#skip-to-filters').isHidden(), 'Shortcut led to disabled filters');
    await page.locator('#status-chips [data-status=all]').click();
    await page.locator('#refresh-btn').click();
    await page.waitForFunction(() => !document.querySelector('#refresh-btn').disabled);
    check(await cards.count() === 78 && await placeholders.count() === 0, 'Reload left duplicate placeholders');
    await page.goto(origin + '/?job=1');
    await page.locator('#company-list [data-opportunity-id="1"]').waitFor();
    check(await page.locator('#skip-to-filters').isHidden(), 'Shortcut leaked onto a shared job');
    check(requests.some(r => r.path === '/opportunities/1') && requests.some(r => r.path === '/opportunities/feed'),
        'Missing direct or public feed request');
    check(requests.every(r => r.method === 'GET' && !r.headers['content-type'] && !r.headers.authorization),
        'Guest reads included headers that require a preflight');
    await page.evaluate(async () => {
        await window.api.requestMagicLink('test@example.com');
        window.api.token = 'test-token';
        await window.api.getOpportunity(1);
    });
    check(requests.at(-2).headers['content-type'] === 'application/json', 'JSON write lost its media type');
    check(requests.at(-1).headers.authorization === 'Bearer test-token', 'Signed request lost authorization');
    check(!errors.length, errors.join('; '));
    return 'Guest feed, blocked storage, desktop focus, viewport change, public headers and JSON writes passed';
}
