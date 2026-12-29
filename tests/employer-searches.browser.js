// The alternative searches must still work after a dated collection has expired
// or the public listings cannot load. These are searches, not verified jobs.
async page => {
    const here = 'http://localhost:8080';
    const path = '/jobs/employers/';
    const canonical = 'https://producer-producer.com' + path;
    const names = {
        "Dow Jones": "https://dowjones.wd1.myworkdayjobs.com/Dow_Jones_Career?q=producer",
        "New York Post": "https://dowjones.wd1.myworkdayjobs.com/New_York_Post_Careers?q=producer",
        "The New York Times": "https://job-boards.greenhouse.io/thenewyorktimes?keyword=producer",
        "ProPublica": "https://job-boards.greenhouse.io/propublica?keyword=producer",
        "Semafor": "https://job-boards.greenhouse.io/semafor?keyword=producer",
        "The Washington Post": "https://washpost.wd5.myworkdayjobs.com/washingtonpostcareers?q=producer",
        "FOX": "https://www.foxcareers.com/Search/SearchResults?keyword=producer",
        "Hearst": "https://job-boards.greenhouse.io/hearst?keyword=producer",
        "NBCUniversal": "https://careers.smartrecruiters.com/NBCUniversal3?search=producer",
        "Nexstar": "https://nexstar.wd5.myworkdayjobs.com/nexstar?q=producer",
        "Paramount / CBS": "https://careers.paramount.com/search/?q=producer",
        "TelevisaUnivision": "https://univision.wd1.myworkdayjobs.com/External?q=producer",
        "Disney": "https://join.disneycareers.com/global/en/search-results?keywords=producer",
        "Sony Pictures": "https://www.sonypicturesjobs.com/search-jobs?k=producer",
        "Warner Bros. Discovery": "https://careers.wbd.com/global/en/search-results?keywords=producer",
        "The Atlantic": "https://atlanticmedia.wd1.myworkdayjobs.com/Careers?q=producer",
        "People Inc.": "https://meredith.wd5.myworkdayjobs.com/EXT?q=producer",
        "iHeartMedia": "https://iheartmedia.wd5.myworkdayjobs.com/External_iHM?q=producer",
        "NPR": "https://job-boards.greenhouse.io/nationalpublicradioinc?keyword=producer",
        "MLB Network": "https://job-boards.greenhouse.io/mlbnetwork?keyword=producer",
        "NBA": "https://careers.nba.com/search-results?keywords=producer"
    };
    const previous = ['/jobs/', '/jobs/video-journalism/', '/jobs/producer-schedules/', '/jobs/producer-openings/',
        '/jobs/local-producers/', '/jobs/production-by-city/', '/jobs/under-100k/'];
    const check = (ok, note) => { if (!ok) throw new Error(note); };
    const requests = [], errors = [], other = [];
    let js = true;
    page.setDefaultTimeout(5000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin === here) {
            if (url.pathname.endsWith('.js') && !js) return route.abort();
            return route.continue();
        }
        if (url.hostname === 'fonts.googleapis.com') return route.fulfill({contentType: 'text/css', body: ''});
        if (url.href === 'https://api2.producer-producer.com/v1/opportunities/producer-pay' &&
            route.request().frame().url().startsWith(here + '/jobs/under-100k/')) {
            return route.fulfill({status:503, contentType:'application/json', body:'{}'});
        }
        if (Object.values(names).includes(url.href) && req.isNavigationRequest()) {
            requests.push([url.href, req.headers().referer || '', req.method()]);
            return route.fulfill({contentType: 'text/html', body: '<title>Company job search</title>'});
        }
        other.push(url.href);
        return route.abort();
    });
    await page.addInitScript(() => {
        Date.now = () => Date.parse('2027-03-20T18:00:00Z');
        window.shared = [];
        const size = new URL(location.href).searchParams.get('screen');
        const share = size === '390' ? async data => {
            if (window.cancelShare) throw new DOMException('Share canceled', 'AbortError');
            window.shared.push(data);
        } : undefined;
        Object.defineProperty(navigator, 'share', {configurable:true, value:share});
        const clipboard = size === '768' ? undefined : {writeText:async text => {
            if (window.noCopy) throw Error('Clipboard unavailable');
            window.shared.push(text);
        }};
        Object.defineProperty(navigator, 'clipboard', {configurable:true, value:clipboard});
    });
    const share = page.locator('#share');
    const providers = page.locator('.topics a');
    const longUrl = '?from=friend&email=not-a-real-person%40example.invalid&screen=';
    const widths = [320, 375, 390, 430, 768, 900, 1230, 1440];
    const validate = async width => {
        const facts = await page.evaluate(() => {
            const pick = sel => document.querySelector(sel);
            const portals = [...document.querySelectorAll('a[rel~=external]')];
            const items = [...document.querySelectorAll('a,button:not([hidden])')];
            const layout = items.map(a => [a,a.getBoundingClientRect()]);
            const bad = layout.filter(([a,r]) => r.width < 42 || r.height < 44 || r.left < 0 || r.right > innerWidth + .1 ||
                a.scrollWidth > a.clientWidth + 2 || !r.height || !r.width).map(([a]) => a.innerText);
            const overlap = layout.some(([,a],i) => layout.slice(i+1).some(([,b]) => Math.max(a.left,b.left)+1 < Math.min(a.right,b.right) &&
                Math.max(a.top,b.top)+1 < Math.min(a.bottom,b.bottom)));
            return {
                title:pick('h1').textContent, referrer:pick('meta[name="referrer"]').content,
                og:pick('[property="og:url"]').content, canonical:pick('[rel="canonical"]').href,
                preview:pick('[property="og:image"]').content, name:pick('[property="og:title"]').content,
                metadata:[pick('[name="description"]'), pick('[property="og:description"]'), pick('[name="twitter:description"]')]
                    .every(tag => tag?.content.includes('at ' + portals.length + ' employers')),
                social:pick('[name="twitter:image"]').content, headings:document.querySelectorAll('.topics h2').length,
                targets:Object.fromEntries(portals.map(a => [a.textContent,a.getAttribute('href')])),
                layout:innerWidth >= document.documentElement.scrollWidth && document.body.scrollWidth <= innerWidth,
                bad, overlap, thirdParty:portals.every(a => a.relList.contains('noreferrer') &&
                    new URL(a.href).protocol === 'https:' && [...new URL(a.href).searchParams.values()].join()==='producer'),
            };
        });
        check(facts.layout && !facts.bad.length && !facts.overlap, 'Employer layout ' + width + JSON.stringify(facts.bad));
        check(facts.canonical === canonical && facts.og === canonical && facts.preview === facts.social &&
            facts.name.startsWith(facts.title) && facts.preview.startsWith('https://producer-producer.com/assets/search-previews/'),
            'Incorrect share metadata');
        check(facts.metadata && facts.thirdParty && facts.referrer === 'no-referrer' && facts.headings === 6 &&
            JSON.stringify(facts.targets) === JSON.stringify(names), 'Wrong official search');
        return facts.title;
    };
    for (const width of widths) {
        await page.setViewportSize({width, height:820});
        await page.goto(here + path + longUrl + width + '#private');
        const title = await validate(width);
        if (width === 768) {
            check(!await share.isVisible(), 'Unsupported sharing');
            continue;
        }
        await share.focus();
        await page.keyboard.press('Enter');
        const copied = await page.evaluate(() => window.shared);
        if (width === 390) {
            check(copied.length === 1 && copied[0].url === canonical && copied[0].title === title,
                'Share contains local state');
            await page.evaluate(() => { window.cancelShare = true; });
            await share.click();
            check(!await page.locator('#status').innerText(), 'Native share cancellation');
        } else {
            check(copied.length === 1 && copied[0] === canonical, 'Copied personal details');
            await page.evaluate(() => { window.noCopy = true; });
            await share.click();
            check((await page.locator('#status').innerText()).endsWith(canonical), 'No way to copy manually');
            await validate(width);
        }
    }
    check(!requests.length && !other.length, 'Contacted outside service without user action');
    check(await providers.count() === Object.keys(names).length, 'Search count changed');
    // Trapped navigations prove what a job seeker sends, without actually calling employers.
    for (const [i,url] of Object.values(names).entries()) {
        await page.goto(here + path + longUrl + '320#account');
        await providers.nth(i).focus();
        await page.keyboard.press('Enter');
        await page.waitForURL(url);
        check(requests.length === i+1 && requests[i][0] === url && !requests[i][1] && requests[i][2] === 'GET',
            'Wrong request or private referrer ' + i);
    }
    for (const prev of previous) {
        await page.goto(here + prev);
        const fallback = page.locator('a[href="/jobs/employers/"]');
        check(await fallback.count() === 1 && await fallback.isVisible(), 'Missing exit ' + prev);
        if (prev !== '/jobs/') {
            check(!await page.locator('article:visible').count(), 'Older jobs visible on ' + prev);
        }
    }
    js = false;
    await page.setViewportSize({ width: 320, height: 750 });
    await page.goto(here + '/jobs/producer-openings/');
    await page.locator('a[href="/jobs/employers/"]').click();
    check(!await share.isVisible() && await providers.count() === Object.keys(names).length, 'No-script fallback failed');
    await validate(320);
    check(!errors.length && !other.length, JSON.stringify({errors, other}));
    return {widths, matched:requests.length, earlierPages:previous.length, blocked:other.length, errors};
}
