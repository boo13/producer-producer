// Additional employer links remain useful during a feed outage and honor the earliest expiry.
async page => {
    const origin = 'http://localhost:8080';
    const path = '/jobs/producer-openings/';
    const clean = 'https://producer-producer.com' + path;
    const checked = Date.parse('2026-12-29T04:57:09Z');
    const expires = checked + 48 * 60 * 60 * 1000;
    const links = [
    "https://job-boards.greenhouse.io/propublica/jobs/4737536006",
    "https://atlanticmedia.wd1.myworkdayjobs.com/Careers/job/New-York---Prince-St/Producer_R770",
    "https://atlanticmedia.wd1.myworkdayjobs.com/Careers/job/New-York---Prince-St/Staff-Writer-Producer_R769",
    "https://www.businessinsider.com/work-at-business-insider?gh_jid=6307396004",
    "https://www.businessinsider.com/work-at-business-insider?gh_jid=6307392004",
    "https://job-boards.greenhouse.io/semafor/jobs/4762565005",
    "https://www.sonypicturesjobs.com/job/new-york/series-producer-kids-tv-animation-ny/22978/101967826576",
    "https://join.disneycareers.com/global/en/job/10167250/Producer",
    "https://www.sonypicturesjobs.com/job/culver-city/senior-producer-brand-and-integrated-marketing-wheel-of-fortune/22978/104776887248",
    "https://join.disneycareers.com/global/en/job/10167124/Editor-New-Formats-Multiplatform-Producer-Editor",
    "https://join.disneycareers.com/global/en/job/10167133/Producer-Editor-Podcast",
    "https://job-boards.greenhouse.io/hearst/jobs/4466441009",
    "https://job-boards.greenhouse.io/hearst/jobs/4477423009",
    "https://job-boards.greenhouse.io/hearst/jobs/4489544009",
    "https://job-boards.greenhouse.io/hearst/jobs/4470929009",
    "https://job-boards.greenhouse.io/hearst/jobs/4488670009",
    "https://univision.wd1.myworkdayjobs.com/External/job/Salt-Lake-City-UT/Multimedia-Producer_R021610",
    "https://univision.wd1.myworkdayjobs.com/External/job/Dallas-TX/Assignment-Editor-and-Producer---Temp_R021563"
];
    const pay = [
    "$90,000–$105,000",
    "$85,000–$105,000",
    "$105,000–$175,000",
    "$100,000",
    "$135,000–$160,000",
    "$90,000–$115,000",
    "$90,000–$125,000",
    "$104,000–$143,000",
    "$100,326–$130,000",
    "$80,700–$108,100/yr",
    "$84,500–$113,300/yr",
    "$117,200–$157,100/yr"
];
    const widths = [320, 375, 390, 768, 1440];
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const errors = [], applications = [];
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(5000);
    await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === origin) return route.continue();
        if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' });
        applications.push([url.href, request.headers().referer, request.method()]);
        return route.fulfill({ contentType: 'text/html', body: '<title>Employer</title>' });
    });
    await page.addInitScript(date => {
        window.now = date;
        Date.now = () => window.now;
        window.sent = [];
        Object.defineProperty(navigator, 'share', { configurable: true, value: async data => {
            if (window.cancelTest) throw new DOMException('Dismissed', 'AbortError');
            window.sent.push(data);
        }});
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
            writeText: async url => { window.sent.push({url}); },
        }});
    }, checked);
    const move = async time => page.evaluate(stamp => {
        window.now = stamp;
        document.dispatchEvent(new Event('visibilitychange'));
    }, time);
    const share = page.locator('#share');
    const cards = page.locator('article:visible');
    const expired = page.locator('#expired');
    const employer = page.locator('article a');
    await page.goto(origin + '/jobs/');
    const shortcut = page.locator('#comparisons a[href="' + path + '"]');
    check(await shortcut.isVisible(), 'Directory shortcut not active');
    await shortcut.click();
    await cards.first().waitFor();
    const preview = await page.evaluate(async () => {
        const img = new Image();
        const remote = document.querySelector('meta[property="og:image"]').content;
        img.src = new URL(remote).pathname;
        await img.decode();
        return {
            image: remote,
            twitter: document.querySelector('meta[name="twitter:image"]').content,
            url: document.querySelector('link[rel="canonical"]').href,
            direct: document.querySelector('meta[property="og:url"]').content,
            size: [img.naturalWidth, img.naturalHeight],
        };
    });
    check(preview.url === clean && preview.direct === clean && preview.image === preview.twitter &&
        preview.image.includes('/assets/search-previews/producer-openings.png') && preview.size.join() === '1200,630',
    'Bad share preview or canonical address');
    for (const width of widths) {
        await page.setViewportSize({ width, height: 850 });
        await page.goto(origin + path + '?from=test&private=filter&width=' + width + '#example');
        await cards.first().waitFor();
        const state = await page.evaluate(() => ({
            text: document.querySelector('#edition').innerText,
            links: [...document.querySelectorAll('article a')].map(a => a.href),
            pay: [...document.querySelectorAll('.pay')].map(p => p.textContent),
            posts: [...document.querySelectorAll('time')].map(t => t.dateTime),
            offices: [...document.querySelectorAll('article .meta:has(.pay)')].filter(p =>
                p.closest('article').querySelector('a').href.includes('/10167124/')).map(p =>
                [p.querySelector('.role-place').textContent, p.querySelector('.pay').textContent]),
            officeFits: [...document.querySelectorAll('article .meta *')].every(el => {
                const rect = el.getBoundingClientRect();
                return rect.left >= -0.1 && rect.right <= innerWidth + .1 && el.scrollWidth <= el.clientWidth + 1;
            }),
            oneHeading: document.querySelectorAll('h1').length === 1,
            fits: document.documentElement.scrollWidth <= innerWidth &&
                [...document.querySelectorAll('a:not([hidden]), button:not([hidden])')].every(control => {
                    const box = control.getBoundingClientRect();
                    return box.height >= 44 && box.width >= 42 && box.left >= -0.1 && box.right <= innerWidth + .1 &&
                        control.scrollWidth <= control.clientWidth + 1;
                }),
            stored: localStorage.length + sessionStorage.length,
        }));
        check(state.fits && state.oneHeading && !state.stored && !applications.length, 'Privacy or size at ' + width);
        check(state.links.join() === links.join() && new Set(state.links).size === links.length &&
            state.links.every(url => url.startsWith('https://')), 'Wrong or repeated application link');
        check(state.pay.join('|') === pay.join('|') && !/NaN|undefined|null|Pay unknown/.test(state.text), 'Changed compensation');
        check(state.officeFits && JSON.stringify(state.offices) === JSON.stringify([
            ['Washington, DC', '$80,700–$108,100/yr'], ['New York, NY', '$84,500–$113,300/yr'],
        ]), 'Pay separated from its office at ' + width);
        check(links.length === 18 && state.links.length === 18 && state.text.includes('working reel link') &&
            state.text.includes('four days a week in the office') && state.text.includes('National Geographic') &&
            state.posts.includes('2026-12-22'), 'Producer and editor requirements disappeared');
        check(state.posts.length === 12 && state.posts.every(d => Date.parse(d) < checked), 'Recheck date used as posting date');
        check(/Washington, DC candidates also considered/.test(state.text) &&
            /motion graphics from templates required/.test(state.text) && /Occasional travel/.test(state.text) &&
            /preferred/.test(state.text) && /three office days/i.test(state.text) &&
            /Sunday through Thursday/.test(state.text) && /clean driving record/.test(state.text) &&
            /Spanish & English/.test(state.text) && /temporary/i.test(state.text), 'Missing work conditions');
        await share.focus();
        await page.keyboard.press('Enter');
        if (!(await page.evaluate(url => window.sent.length === 1 && window.sent[0].url === url &&
            window.sent[0].title === document.querySelector('h1').textContent, clean))) throw Error('Sharing '+width+' '+JSON.stringify(await page.evaluate(()=>[window.sent,location.href,document.activeElement.id,window.cancelTest,document.querySelector('#status').textContent])));
    }
    await page.evaluate(() => { window.cancelTest = true; });
    await share.click();
    check(!await page.locator('#status').textContent(), 'Cancellation should be silent');
    await page.evaluate(() => { delete navigator.share; });
    await share.click();
    check(await page.evaluate(url => window.sent[1]?.url === url, clean), 'Wrong clipboard URL');
    await move(checked - 1);
    check(!await cards.count() && await expired.isVisible() && !await share.isVisible(), 'Future check visible');
    const film = page.locator('article:has(a[href*="/101967826576"])');
    const deadline = Date.parse('2026-12-31T00:00:00Z');
    check(deadline < expires && await film.getAttribute('data-until') === '2026-12-31T00:00:00Z',
        'Closing employer record outlives the employer date');
    await move(deadline - 1);
    check(await cards.count() === links.length && await film.isVisible() &&
        /Employer end date Dec 31/.test(await film.innerText()), 'Early withdrawal or missing date');
    await move(deadline);
    check(await cards.count() === links.length - 1 && !await film.isVisible() &&
        await share.isVisible() && !await expired.isVisible(), 'One cutoff hid unrelated links');
    await move(expires - 1);
    check(await cards.count() === links.length - 1 && !await film.isVisible(), 'Premature expiry');
    // An old tab cannot open a stale link, even between timer ticks.
    await page.evaluate(end => {
        window.now = end;
        document.querySelector('article a').click();
    }, expires);
    check(!await cards.count() && await expired.isVisible() && !await share.isVisible() && !applications.length,
        'Stale action remained available');
    check(await page.locator('nav a[href="/jobs/producers/"]').isVisible(), 'No way back to search');
    for (const [i, url] of links.entries()) {
        await page.goto(origin + path);
        await employer.nth(i).click();
        check(applications.length === i + 1 && applications[i][0] === url && !applications[i][1] &&
            applications[i][2] === 'GET', 'Link or referrer changed at ' + i);
    }
    check(errors.length === 0, errors.join(', '));
    return { widths, listings: links.length, pay: pay.length, errors };
}
