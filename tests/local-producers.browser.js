// Dated employer picks should stay safe to share, even in an old tab.
async page => {
    const origin = 'http://localhost:8080';
    const path = '/jobs/local-producers/';
    const canonical = 'https://producer-producer.com' + path;
    const checked = Date.parse('2026-12-28T22:17:49Z');
    const end = checked + 48 * 60 * 60 * 1000;
    const targets = [
        'https://job-boards.greenhouse.io/hearst/jobs/4471709009',
        'https://job-boards.greenhouse.io/hearst/jobs/4466392009',
        'https://nexstar.wd5.myworkdayjobs.com/nexstar/job/IN-Indianapolis6910-Network-Place-Tribune-WXINWTTV/News-Producer_REQ-42604',
        'https://nexstar.wd5.myworkdayjobs.com/nexstar/job/TX-Wichita-Falls/Producer-I--News_REQ-43277',
        'https://job-boards.greenhouse.io/hearst/jobs/4466451009',
        'https://job-boards.greenhouse.io/hearst/jobs/4466464009',
        'https://nexstar.wd5.myworkdayjobs.com/nexstar/job/TX-Wichita-Falls/Digital-Producer_REQ-43389',
        'https://univision.wd1.myworkdayjobs.com/External/job/San-Antonio-TX/Multimedia-Video-Producer---Temp_R021410',
    ];
    const assert = (ok, message) => { if (!ok) throw Error(message); };
    const errors = [], reached = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        if (url.hostname === 'fonts.googleapis.com') return route.fulfill({contentType:'text/css',body:''});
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
        assert(record.url === canonical && record.image.startsWith('https://producer-producer.com/assets/search-previews/local-producers.png'), 'Bad preview');
        assert(record.links.join() === targets.join() && !record.stored && !reached.length, 'Changed employer or private data');
        assert(record.notice.includes('Dec 28, 2026') && record.pay.join('|') === [
            'Needham, MA · $70,000–$90,000', 'Salinas, CA · $48,000–$53,000',
            'Indianapolis, IN · Full-time · Pay not listed', 'Wichita Falls, TX · Full-time · Pay not listed',
            'Sacramento, CA · $60,000–$68,000', 'Baltimore, MD · $50,000–$52,000',
            'Wichita Falls, TX · Full-time · Pay not listed', 'San Antonio, TX · Full-time · Pay not listed',
        ].join('|'), 'Wrong pay or location');
        const dates = await page.locator('article time').evaluateAll(items => items.map(el => el.dateTime));
        assert(dates.join() === '2027-01-15,2027-01-15,2027-01-28', 'Wrong employer dates');
        const notes = await page.locator('article .note').allTextContents();
        assert(notes[1].includes('Two years') && notes[2].includes('Fox59') && notes[4].includes('Four or more years') &&
            notes[5].includes('WordPress') && notes[6].includes('social media reel') &&
            notes[7].includes('Spanish and English are desired'), 'Lost a station requirement');
        const issues = await page.evaluate(() => {
            const bad = Array.from(document.querySelectorAll('a,button,article')).filter(el => {
                const r = el.getBoundingClientRect();
                return r.left < 0 || r.right > innerWidth + 1 || (el.matches('a,button') && r.height < 43);
            });
            return [document.documentElement.scrollWidth > innerWidth, ...bad.map(el => el.textContent)];
        });
        assert(issues.length === 1 && !issues[0], 'Overflow or small target at ' + width + ' ' + issues);
        await page.locator('#share').click();
        assert(await page.evaluate(url => window.sent.length === 1 && window.sent[0].url === url && window.sent[0].title === 'Local producer jobs', canonical), 'Wrong share URL');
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
        document.querySelectorAll('section:first-of-type article').forEach(job => {
            job.dataset.until = new Date(now).toISOString();
        });
        window.dispatchEvent(new Event('pageshow'));
    },end-1);
    assert(await page.locator('article:visible').count() === 4 && !await page.locator('#newscasts').isVisible(), 'An expired section stayed visible');
    await page.evaluate(now => {
        window.now=now;
        document.dispatchEvent(new Event('visibilitychange'));
    },checked-1);
    assert(await page.locator('#expired').isVisible(), 'Future edition');
    for (const [index, target] of targets.entries()) {
        await page.goto(origin+path);
        await page.locator('article a').nth(index).click();
        assert(reached.length === index + 1 && reached[index][0] === target && !reached[index][1], 'Wrong destination or referrer');
    }
    assert(!errors.length, errors.join(' / '));
    return 'Eight local openings, employer dates and current searches at five widths, native share, copying, expiry and Back';
}
