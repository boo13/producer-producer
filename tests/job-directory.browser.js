// The directory is safe to share without the visitor's filters or account state.
async page => {
    const origin = 'http://localhost:8080';
    const canonical = 'https://producer-producer.com/jobs/';
    const check = (ok, message) => { if (!ok) throw Error(message); };
    const errors = [], extra = [];
    let noScript = false;
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(3500);
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) {
            if (noScript && url.pathname.endsWith('.js')) return route.abort();
            return route.continue();
        }
        if (url.hostname === 'fonts.googleapis.com') return route.fulfill({contentType: 'text/css', body: ''});
        extra.push(url.href);
        return route.abort();
    });
    await page.addInitScript(() => {
        window.now = Date.parse('2026-12-29T05:30:00Z');
        Date.now = () => window.now;
        window.sent = [];
        const width = Number(new URLSearchParams(location.search).get('width'));
        const share = width === 320 ? async data => {
            if (window.cancel) throw new DOMException('Cancelled', 'AbortError');
            window.sent.push(data);
        } : undefined;
        Object.defineProperty(navigator, 'share', {configurable: true, value: share});
        const clipboard = width === 768 ? undefined : {writeText: async url => {
            if (window.denied) throw new Error('Denied');
            window.sent.push(url);
        }};
        Object.defineProperty(navigator, 'clipboard', {configurable: true, value: clipboard});
    });
    const share = page.locator('#share');
    const picks = page.locator('#comparisons a[data-checked]');
    const salary = page.locator('#comparisons a[href="/jobs/under-100k/"]');
    const visible = page.locator('nav a:visible');
    const layout = async width => check(await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll('a,button')).filter(a => a.getClientRects().length);
        return document.documentElement.scrollWidth <= innerWidth && links.every(a => {
            const r = a.getBoundingClientRect();
            return r.width >= 40 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth + 1;
        });
    }), 'Link size or overflow at ' + width);
    for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({width, height: 800});
        await page.goto(origin + '/jobs/?ref=private&width=' + width + '#notes');
        check(await visible.count() === 31 && await picks.count() === 5 && await salary.isVisible(), 'Missing links at ' + width);
        await layout(width);
        const data = await page.evaluate(() => ({
            title: document.querySelector('h1').textContent,
            canonical: document.querySelector('link[rel=canonical]').href,
            url: document.querySelector('meta[property="og:url"]').content,
            image: document.querySelector('meta[property="og:image"]').content,
            twitter: document.querySelector('meta[name="twitter:image"]').content,
        }));
        check(data.canonical === canonical && data.url === canonical && data.image === data.twitter &&
            data.image.startsWith('https://producer-producer.com/assets/search-previews/find-jobs.png'), 'Wrong preview');
        if (width === 768) {
            check(!await share.isVisible(), 'Unavailable share button');
            continue;
        }
        await share.focus();
        await page.keyboard.press('Enter');
        const sent = await page.evaluate(() => window.sent);
        if (width === 320) {
            check(sent.length === 1 && sent[0].title === data.title && sent[0].url === canonical, 'Native share leaked state');
            await page.evaluate(() => { window.cancel = true; });
            await share.click();
            check(!await page.locator('#status').textContent(), 'Cancellation showed an error');
        } else {
            check(sent.join() === canonical && await page.locator('#status').textContent() === 'Link copied',
                'Clipboard issue at ' + width + ' ' + JSON.stringify(sent) + ' ' + await page.locator('#status').textContent());
            await page.evaluate(() => { window.denied = true; });
            await share.click();
            check((await page.locator('#status').textContent()).endsWith(canonical), 'Missing manual fallback');
            await layout(width);
        }
    }
    const times = await picks.evaluateAll(links => links.map(a => [a.pathname, a.dataset.checked]));
    const end = 48 * 60 * 60 * 1000;
    const move = async (now, type) => page.evaluate(([value, event]) => {
        window.now = value;
        (event === 'pageshow' ? window : document).dispatchEvent(new Event(event));
    }, [now, type]);
    for (const [index, [path, checked]] of times.entries()) {
        const response = await page.request.get(origin + path);
        check((await response.text()).includes('id="edition" data-checked="' + checked + '"'), 'Edition changed ' + path);
        const cutoff = Date.parse(checked) + end;
        await move(cutoff - 1, 'pageshow');
        check(await picks.nth(index).isVisible(), 'Hidden early ' + path);
        await move(cutoff, 'visibilitychange');
        check(!await picks.nth(index).isVisible(), 'Still visible ' + path);
    }
    check(await salary.isVisible() && await visible.count() === 26, 'A dated link survived or a permanent one disappeared');
    await move(Date.parse(times[0][1]) - 1, 'pageshow');
    check(await salary.isVisible() && await visible.count() === 26, 'Future issue');
    await move(Date.parse(times[0][1]), 'pageshow');
    check(await visible.count() === 27, 'First issue missing');
    await page.evaluate(() => { window.now += 48 * 60 * 60 * 1000; document.querySelector('#comparisons a').click(); });
    check(page.url().endsWith('/jobs/?ref=private&width=1440#notes') && !await picks.first().isVisible(), 'Stale click');
    noScript = true;
    await page.goto(origin + '/jobs/');
    check(await visible.count() === 26 && !await share.isVisible() &&
          await page.getByText("Employer searches", {exact: true}).isVisible(), 'No-script navigation failed');
    check(!errors.length && !extra.length, JSON.stringify({errors, extra}));
    return {widths: 5, searches: 25, comparisons: times.length + 1, errors, extra};
}
