// Dated employer picks should stay safe to share, even in an old tab.
async page => {
    const origin = 'http://localhost:8080';
    const editions = [
    {
        "slug": "video-journalism",
        "title": "Video journalism jobs",
        "checked": "2026-12-28T22:52:17Z",
        "expires": "2026-12-30T22:52:17Z",
        "first": "streaming",
        "remaining": 2,
        "rows": [
            {
                "id": 24830,
                "url": "https://careers.wbd.com/global/en/job/R000105829/Producer-CNN-VOD-Streaming",
                "headline": "CNN All Access · Streaming Producer",
                "pay": "New York, NY or Washington, DC · $77,000–$143,000"
            },
            {
                "id": 49179,
                "url": "https://careers.wbd.com/global/en/job/R000105831/Producer-CNN-VOD-Streaming",
                "headline": "CNN · VOD Streaming Producer",
                "pay": "New York, NY or Washington, DC · $77,000–$143,000"
            },
            {
                "id": 34081,
                "url": "https://careers.wbd.com/global/en/job/R000106993/Producer-CNN-Visual-Investigations",
                "headline": "CNN · Visual Investigations Producer",
                "pay": "New York, NY or Washington, DC · $77,840–$144,560"
            },
            {
                "id": 46539,
                "url": "https://dowjones.wd1.myworkdayjobs.com/Dow_Jones_Career/job/NYC---1211-Ave-of-the-Americas/Video-Journalist_Job_Req_55673",
                "headline": "Dow Jones · Video Journalist",
                "pay": "New York, NY · $85,000–$110,000"
            }
        ]
    },
    {
        "slug": "producer-schedules",
        "title": "Producer jobs by schedule",
        "checked": "2026-12-28T18:13:11Z",
        "expires": "2026-12-30T18:13:11Z",
        "first": "news",
        "remaining": 1,
        "rows": [
            {
                "id": 54870,
                "url": "https://job-boards.greenhouse.io/nationalpublicradioinc/jobs/4760707005",
                "headline": "NPR · Senior Producer, Newscast Evenings",
                "pay": "Washington, DC · $127,500–$149,000"
            },
            {
                "id": 53065,
                "url": "https://careers.paramount.com/job/New-York-WGA-Line-Producer-NY-10019/1449565000/",
                "headline": "CBS · WGA Line Producer",
                "pay": "New York, NY · $111,360–$120,000"
            },
            {
                "id": 54683,
                "url": "https://jobs.smartrecruiters.com/NBCUniversal3/744000165789789-freelance-feature-producer-nbc-sports?oga=true",
                "headline": "NBC Sports · Freelance Feature Producer",
                "pay": "Stamford, CT · $400–$500/day"
            }
        ]
    },
    {
        "slug": "production-by-city",
        "title": "Production jobs by city",
        "checked": "2026-12-29T00:45:58Z",
        "expires": "2026-12-31T00:45:58Z",
        "first": "new-york",
        "remaining": 5,
        "rows": [
            {
                "id": "4759802005",
                "headline": "The New York Times · Video Journalist, Shows",
                "url": "https://job-boards.greenhouse.io/thenewyorktimes/jobs/4759802005",
                "pay": "$113,270.67–$136,000 a year"
            },
            {
                "id": "5312135007",
                "headline": "WUSA9 · Executive Producer",
                "url": "https://boards.greenhouse.io/tegnainc/jobs/5312135007?gh_jid=5312135007",
                "pay": "$100,000–$117,000"
            },
            {
                "id": "8381961",
                "headline": "Tubi · Digital Producer (Temporary)",
                "url": "https://job-boards.greenhouse.io/tubitv/jobs/8381961",
                "pay": "$134,500"
            },
            {
                "id": "744000166269689",
                "headline": "Red Bull Media House · Senior Producer",
                "url": "https://jobs.smartrecruiters.com/RedBull/744000166269689-senior-producer?oga=true",
                "pay": "$85,600–$128,400 plus cash incentives"
            },
            {
                "id": "744000166727019",
                "headline": "Red Bull Media House · Senior Producer, Central Region",
                "url": "https://jobs.smartrecruiters.com/RedBull/744000166727019-senior-producer-central-region?oga=true",
                "pay": "$85,360–$128,040 plus cash incentives"
            },
            {
                "id": "8359968",
                "headline": "Tubi · Senior Director, Next-Gen Studio",
                "url": "https://job-boards.greenhouse.io/tubitv/jobs/8359968",
                "pay": "$202,700–$289,600"
            }
        ]
    }
];
    for (const edition of editions) {
        const path = '/jobs/' + edition.slug + '/';
        const canonical = 'https://producer-producer.com' + path;
        const checked = Date.parse(edition.checked);
        const end = checked + 48 * 60 * 60 * 1000;
        const targets = edition.rows.map(row => row.url);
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
            if (!location.pathname.includes(time.slug)) return;
            window.now = Date.parse(time.checked);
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
        }, edition);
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
            assert(record.url === canonical && record.image.startsWith('https://producer-producer.com/assets/search-previews/' + edition.slug + '.png'), 'Bad preview');
            assert(record.links.join() === targets.join() && !record.stored && !reached.length, 'Changed employer or private data');
            assert(record.notice.includes(edition.slug === 'production-by-city' ? 'Dec 29, 2026' : 'Dec 28, 2026') && record.pay.join('|') === edition.rows.map(row => row.pay).join('|'),
                'Wrong pay or location');
            const hours = await page.locator('article time').evaluateAll(items => items.map(el => el.dateTime));
            const notes = await page.locator('article .note').allTextContents();
            const titles = await page.locator('article h3').allTextContents();
            assert(titles.join('|') === edition.rows.map(row => row.headline).join('|'), 'Wrong role labels');
            assert(await page.locator('h1').innerText() === edition.title && await page.title() === edition.title + ' · Producer-Producer',
                'Wrong page title');
            const image = await page.evaluate(async url => {
                const img = new Image();
                img.src = new URL(url).pathname;
                await img.decode();
                return [img.naturalWidth, img.naturalHeight];
            }, record.image);
            assert(image.join() === '1200,630', 'Wrong preview image');
            if (edition.slug === 'video-journalism') {
                assert(!hours.length && notes[0].includes('B-camera') && !notes[0].includes('After Effects') &&
                    notes[1].includes('After Effects') && !notes[1].includes('weekends') &&
                    notes[2].includes('Investigative reporting') && notes[3].includes('MarketWatch and Barron’s'),
                    'Skills mixed across openings');
            } else if (edition.slug === 'production-by-city') {
                assert(!hours.length && notes[0].includes('Four office days') && notes[0].includes('NewsGuild') &&
                    notes[1].includes('late morning') && notes[2].includes('two to three office days') &&
                    notes[3].includes('athletes') && notes[4].includes('Supervise a producer') &&
                    notes[5].includes('AI-assisted') && notes[5].includes('12 years'), 'Wrong city or requirements');
                const cities = await page.locator('section h2').allTextContents();
                assert(cities.join('|') === 'New York, NY|Washington, DC|Los Angeles, CA|Miami, FL|Dallas, TX|New York, NY or Los Angeles, CA',
                    'Wrong city labels');
            } else {
                assert(hours.join() === '2027-01-04T04:59:00Z' && notes[0].includes('2–10 p.m. Eastern') &&
                    notes[0].includes('five-minute newscast') && notes[1].includes('All shifts') &&
                    notes[2].includes('Four office days') && record.pay[2].includes('/day'), 'Incorrect schedule or rate');
            }
            const issues = await page.evaluate(() => {
                const bad = Array.from(document.querySelectorAll('a,button,article')).filter(el => {
                    const r = el.getBoundingClientRect();
                    return r.left < 0 || r.right > innerWidth + 1 || (el.matches('a,button') && r.height < 43);
                });
                return [document.documentElement.scrollWidth > innerWidth, ...bad.map(el => el.textContent)];
            });
            assert(issues.length === 1 && !issues[0], 'Overflow or small target at ' + width + ' ' + issues);
            await page.locator('#share').click();
            assert(await page.evaluate(url => window.sent.length === 1 && window.sent[0].url === url && window.sent[0].title === document.querySelector('h1').textContent, canonical), 'Wrong share URL');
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
        assert(await page.locator('article:visible').count() === edition.remaining && !await page.locator('#' + edition.first).isVisible(), 'An expired section stayed visible');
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
        await page.unrouteAll({ behavior: 'wait' });
    }
    return 'Video, schedules and cities, direct applications, pay, expiry and sharing at five sizes';
}
