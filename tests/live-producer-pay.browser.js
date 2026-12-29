// Run with playwright-cli run-code --filename tests/live-producer-pay.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const endpoint = 'https://api2.producer-producer.com/v1/opportunities/producer-pay';
    const path = '/jobs/under-100k/';
    const now = Date.parse('2026-12-29T11:00:00Z');
    const hour = 3600000;
    const iso = time => new Date(time).toISOString();
    const check = (ok, why) => { if (!ok) throw Error(why); };
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(5500);
    const base = {
        title: 'Producer', company_name: 'Hearst', city: 'New York', state: 'NY',
        url: 'https://job-boards.greenhouse.io/hearst/jobs/4470834009',
        salary_min: 71400, salary_max: 71400, pay_basis: 'base salary',
        board_checked_at: iso(now), expires_at: iso(now + 48 * hour), closing_at: null,
    };
    const npr = {
        ...base, title: 'Newscast Producer', company_name: 'NPR', city: 'Washington', state: 'DC',
        url: 'https://job-boards.greenhouse.io/nationalpublicradioinc/jobs/4755595005',
        pay_basis: 'scheduled annual pay', salary_min: 88125, salary_max: 94350,
        closing_at: '2027-01-04T04:59:00Z',
    };
    const other = {
        ...base, title: 'Producer <b>Live</b>', pay_basis: 'salary range', salary_max: 78000,
        url: 'https://job-boards.greenhouse.io/thenewyorktimes/jobs/4747650005',
        expires_at: iso(now + hour), private: 'PRIVATE',
    };
    const bad = [
        { salary_min: 0 }, { salary_min: 77000 }, { salary_max: 100000 }, { salary_max: 71400.01 },
        { salary_max: '71400' }, { salary_max: null }, { pay_basis: 'hourly' }, { state: 'ZZ' },
        { city: ' ' }, { company_name: '' }, { title: null }, { board_checked_at: iso(now + 1) },
        { board_checked_at: iso(now - 48 * hour) }, { expires_at: iso(now) }, { expires_at: 'bad' },
        { expires_at: '2026-12-31T11:00:00' }, { expires_at: '2027-02-30T11:00:00Z' },
        { expires_at: iso(now + 48 * hour + 1000) },
        { closing_at: iso(now) }, { closing_at: 'invalid' }, { closing_at: undefined },
        { url: 'javascript:alert(1)' }, { url: base.url + '?id=2' }, { url: base.url + '#job' },
        { url: base.url.replace('greenhouse.io', 'greenhouse.io.invalid') },
        { url: base.url.replace('hearst', 'other') }, { url: base.url.replace('https:', 'http:') },
        { url: base.url.replace('jobs/', 'job/') }, { url: base.url.replace('https://', 'https://user@') },
    ].map((changes, i) => ({ ...base, url: base.url.replace(/\d+$/, String(i + 1)), ...changes }));
    let result = [npr, base, other, base, ...bad, null];
    let status = 200;
    const requests = [];
    await page.addInitScript(time => {
        window.now = time;
        Date.now = () => window.now;
        window.sent = [];
        Object.defineProperty(navigator, 'share', { configurable: true, value: data => window.sent.push(data) });
        const read = window.fetch;
        window.fetch = (url, options) => {
            window.requestOptions = { url, ...options };
            return read(url, options);
        };
    }, now);
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: '' });
        if (url.href !== endpoint) {
            errors.push('Unexpected request ' + url.href);
            return route.abort();
        }
        requests.push(route.request().headers());
        if (!status) return route.abort();
        return route.fulfill({ status, json: result, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    const open = async () => {
        const start = requests.length;
        await page.goto(origin + path + '?private=ignored&visit=' + start + '#local');
        await page.locator('#edition:visible, #expired:visible').waitFor();
        check(requests.length === start + 1, 'Expected one anonymous GET');
        const options = await page.evaluate(() => window.requestOptions);
        check(options.url === endpoint && options.credentials === 'omit' && options.cache === 'no-store' &&
            options.referrerPolicy === 'no-referrer' && options.redirect === 'error', 'Wrong request options');
        const { referer, authorization, cookie } = requests.at(-1);
        check(!(referer || authorization || cookie), 'Private data sent');
    };
    const cards = page.locator('#edition article:visible');
    const move = async time => page.evaluate(value => {
        window.now = value;
        document.dispatchEvent(new Event('visibilitychange'));
    }, time);
    for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        await open();
        check(await cards.count() === 3 && await page.locator('section:visible').count() === 2, 'Duplicate or unsafe records');
        const urls = await cards.locator('a').evaluateAll(links => links.map(link => link.href));
        check(urls.join() === [npr, base, other].map(row => row.url).join(), 'Incorrect employer links');
        const pay = await cards.locator('.pay').allTextContents();
        check(pay[0] === '$88,125–$94,350 · scheduled annual pay' && pay[1] === '$71,400 · base salary' &&
            pay[2] === '$71,400–$78,000 · salary range', 'Wrong salary or pay basis');
        check(await cards.locator('time').textContent() === 'Jan 3, 2027 at 11:59 p.m. ET', 'Wrong deadline');
        check(!await page.locator('#edition b, #edition details').count() && !(await page.locator('#edition').textContent()).includes('PRIVATE'),
            'Stale instructions or untrusted markup');
        check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('a,button')].every(a => a.getBoundingClientRect().height >= 44)), 'Layout at ' + width);
        await page.locator('#share').click();
        check(await page.evaluate(path => window.sent[0]?.url === 'https://producer-producer.com' + path, path), 'Wrong canonical link');
        await move(now + hour);
        check(await cards.count() === 2, 'Missed an individual expiry');
        await move(now + 48 * hour);
        check(!await cards.count() && await page.locator('#expired').isVisible() && !await page.locator('#share').isVisible(),
            'Expired verification remained visible');
    }
    result = [];
    await open();
    check(!await page.locator('#edition article').count() && !await page.locator('#share').isVisible(), 'Empty feed revived dated rows');
    result = { data: [] };
    await open();
    check(!await page.locator('#edition article').count() && (await page.locator('#expired').textContent()).includes('verify'), 'Bad envelope');
    result = [{ ...base, closing_at: iso(now + hour) }];
    await open();
    await page.evaluate(t => { window.now = t; }, now + hour);
    await cards.locator('a').click();
    check(!await cards.count() && await page.locator('#expired').isVisible(), 'Expired application opened');
    for (status of [404, 422, 429, 503, 0]) {
        await open();
        check(await cards.count() === 10, 'Dated fallback unavailable');
        await move(Date.parse('2026-12-30T21:01:45Z'));
        check(!await cards.count() && !await page.locator('#share').isVisible(), 'Expired fallback was shared');
    }
    check(!errors.length, errors.join(' / '));
    return { requests: requests.length, rejected: bad.length, widths: 4, errors };
}
