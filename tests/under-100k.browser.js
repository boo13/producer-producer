// Dated employer picks should stay safe to share, even in an old tab.
async page => {
    const origin = 'http://localhost:8080';
    const path = '/jobs/under-100k/';
    const canonical = 'https://producer-producer.com' + path;
    const checked = Date.parse('2026-12-28T21:01:45Z');
    const end = checked + 48 * 60 * 60 * 1000;
    const targets = ['nationalpublicradioinc/jobs/4755595005', 'hearst/jobs/4466272009', 'hearst/jobs/4477491009',
        'hearst/jobs/4476645009', 'hearst/jobs/4466365009', 'hearst/jobs/4470834009', 'hearst/jobs/4466512009',
        'thenewyorktimes/jobs/4747650005', 'hearst/jobs/4466317009', 'hearst/jobs/4466227009']
        .map(key => 'https://job-boards.greenhouse.io/' + key);
    const assert = (ok, message) => { if (!ok) throw Error(message); };
    const errors = [], reached = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        if (url.hostname === 'fonts.googleapis.com') return route.fulfill({contentType:'text/css',body:''});
        if (url.pathname === '/v1/opportunities/producer-pay') return route.fulfill({status: 404, json: {detail: 'Not Found'}});
        reached.push([url.href, route.request().headers().referer]);
        return route.fulfill({contentType:'text/html',body:'Employer'});
    });
    await page.addInitScript(time => {
        window.now = time;
        Date.now = () => window.now;
        window.sent = [];
        Object.defineProperty(navigator, 'share', {configurable:true, value:async data => {
            if (window.cancelled) throw new DOMException('Cancelled', 'AbortError');
            window.sent.push(data);
        }});
        Object.defineProperty(navigator, 'clipboard', {configurable:true,value:{writeText:async text => {
            if (window.denied) throw new Error('Denied');
            window.sent.push(text);
        }}});
    }, checked);
    const widths = [320, 375, 390, 768, 1440];
    for (const width of widths) {
        await page.setViewportSize({width,height:820});
        await page.goto(origin + path + '?ref=private&width=' + width + '#personal');
        await page.waitForSelector('article');
        const record = await page.evaluate(() => ({
            links:[...document.querySelectorAll('article a')].map(a => a.href),
            url:document.querySelector('link[rel="canonical"]').href,
            image:document.querySelector('meta[property="og:image"]').content,
            pay:[...document.querySelectorAll('.pay')].map(p => p.textContent),
            notice:document.querySelector('.byline').textContent,
            stored:localStorage.length + sessionStorage.length,
        }));
        assert(record.url === canonical && record.image.startsWith('https://producer-producer.com/assets/search-previews/under-100k.png'), 'Bad preview');
        assert(record.links.join() === targets.join() && !record.stored && !reached.length, 'Changed employer or private data');
        assert(record.pay[0].includes('$88,125–$94,350') && !record.pay[0].includes('$117,500') &&
            record.pay[1].includes('$88,000–$95,000') && record.pay[2].includes('$71,400–$89,000') &&
            record.pay[3].includes('$71,400–$89,000') && record.pay[4].includes('$71,400–$80,000') &&
            record.pay[5].includes('$71,400–$75,000') && record.pay[6] === '$71,400 · 4 office days a week' &&
            record.pay[7].includes('$70,000–$80,000') && record.pay[8].includes('$56,000–$66,000 · 3 office days') &&
            record.pay[9].includes('$56,000–$66,000') && record.notice.includes('Dec 28, 2026'), 'Wrong pay or date');
        const notes = await page.locator('article .note').allTextContents();
        assert(notes[3].includes('food video') && notes[4].includes('WGA East') && notes[6].includes('WGA East') &&
            notes[8].includes('nights and weekends'), 'Lost a production requirement');
        await page.locator('summary').click();
        assert((await page.locator('.schedule').textContent()).includes('4:30 a.m.'), 'Missing schedule');
        const issues = await page.evaluate(() => {
            const bad = Array.from(document.querySelectorAll('a,button,summary,article,dd')).filter(el => {
                const r = el.getBoundingClientRect();
                return r.left < 0 || r.right > innerWidth + 1 || (el.matches('a,button,summary') && r.height < 43);
            });
            return [document.documentElement.scrollWidth > innerWidth, ...bad.map(el => el.textContent)];
        });
        assert(issues.length === 1 && !issues[0], 'Overflow or small target at ' + width + ' ' + issues);
        await page.locator('#share').click();
        assert(await page.evaluate(url => window.sent.length === 1 && window.sent[0].url === url, canonical), 'Wrong share URL');
    }
    await page.evaluate(() => { window.cancelled = true; });
    await page.locator('#share').click();
    assert(!await page.locator('#status').textContent(), 'Cancellation should be silent');
    await page.evaluate(() => { delete navigator.share; });
    await page.locator('#share').click();
    assert(await page.evaluate(url => window.sent[1] === url, canonical), 'Wrong copied URL');
    await page.evaluate(() => { window.denied = true; });
    await page.locator('#share').click();
    assert((await page.locator('#status').textContent()).includes(canonical), 'No manual copy link');
    await page.evaluate(now => { window.now=now; },end);
    await page.locator('article a').first().click();
    assert(await page.locator('#expired').isVisible() && !await page.locator('article a').first().isVisible() &&
        !await page.locator('#share').isVisible() && !reached.length, 'Stale open tab');
    assert(await page.locator('nav a').count() === 4 &&
            await page.locator('nav a[href="/jobs/employers/"]').isVisible(), 'Missing fallback for an expired guide');
    await page.evaluate(now => {
        window.now = now;
        document.querySelector('article').dataset.until = new Date(now).toISOString();
        window.dispatchEvent(new Event('pageshow'));
    },end-1);
    assert(await page.locator('article:visible').count() === 9 && !await page.locator('#dc').isVisible(), 'Deadline should hide one role');
    await page.evaluate(now => {
        window.now=now;
        document.dispatchEvent(new Event('visibilitychange'));
    },checked-1);
    assert(await page.locator('#expired').isVisible(), 'Future edition');
    await page.goto(origin+path);
    await page.locator('article a').first().click();
    assert(reached.length === 1 && reached[0][0] === targets[0] && !reached[0][1], 'Wrong destination or referrer');
    assert(!errors.length, errors.join(' / '));
    return 'Ten employer links and current searches at five widths, native share, copying, expiry and Back';
}
