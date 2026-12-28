// Run with playwright-cli run-code --filename tests/location-evidence.browser.js
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    const check = (value, message) => { if (!value) throw new Error(message); };
    page.on('pageerror', error => errors.push(error.message));
    const quote = 'The hiring range for this position in Anaheim, CA is $191,300 - $256,500 per year.';
    const roots = 'Candidates should be deeply rooted in the Twin Cities or Phoenix.';
    const phoenix = {
        company_name: 'Newsroom', title: 'Editor, Local Newsletters', is_remote: true,
        city: 'Phoenix', state: 'AZ', location_raw: 'Phoenix, AZ; Remote - USA',
        salary_min: null, salary_max: null, description: roots + ' You will edit breaking local stories.',
    };
    const jobs = [
        { description: quote, company_name: 'Studio' },
        { description: quote.replace('Anaheim', 'Burbank') },
        { description: quote + ' Travel to the Anaheim campus twice a month.' },
        { description: quote, requirements: 'Meet the Anaheim team every day.' },
        { description: quote, location_raw: 'Burbank, CA; Anaheim, CA' },
        { description: quote, title: 'Producer at Anaheim Studios' },
        { description: quote.replace('256,500', '256,501') },
        { ...phoenix },
        { ...phoenix, description: 'Our newsroom covers the Twin Cities and Phoenix.' },
        { ...phoenix, description: 'Some of our readers are deeply rooted in the Twin Cities or Phoenix.' },
    ].map((job, i) => ({
        id: i + 1, title: 'Director', company_name: 'Media Company', source: 'workday',
        city: 'Burbank', state: 'CA', country: 'US', location_raw: 'Burbank, California, United States',
        is_remote: false, salary_min: 191300, salary_max: 256500, first_seen: new Date().toISOString(),
        url: 'https://example.com/jobs/' + (i + 1), is_active: true, filter_status: 'pass', score: 74, ...job,
    }));
    await page.addInitScript(() => {
        localStorage.setItem('pp_guest_city', 'Burbank, CA');
        window.shared = [];
        Object.defineProperty(navigator, 'share', { configurable: true, value: data => window.shared.push(data) });
        Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    });
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = body => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') return json((url.searchParams.get('filter_status') || 'pass') === 'pass' ? jobs : []);
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        return id ? json(jobs[Number(id) - 1]) : route.abort();
    });
    for (const width of [320, 1260]) {
        const mobile = width < 768;
        const feed = mobile ? '#m-feed' : '#company-list';
        const input = (mobile ? '#mobile-browse' : '#desktop-browse') + ' .listing-search';
        const card = id => page.locator(feed + ' [data-opportunity-id="' + id + '"]');
        const place = id => card(id).locator('.pp-data-loc');
        await page.setViewportSize({ width, height: 850 });
        await page.goto(origin + '/');
        await card(1).waitFor();
        check(await place(1).isVisible() && await place(1).textContent() === 'Burbank, CA', 'Burbank hidden');
        check(await place(2).isHidden(), 'Redundant city visible');
        check((await card(1).locator('.pp-data-sal').textContent()).endsWith('Anaheim range'), 'Missing rate qualifier');
        const remote = 'Remote (US) · Twin Cities or Phoenix roots preferred';
        check(await place(8).textContent() === remote, 'Lost the applicant preference');
        for (const id of [9, 10]) check(!(await place(id).textContent()).includes('preferred'), 'Invented a preference');
        for (const q of ['Anaheim', 'Anaheim, CA', 'Director Anaheim', 'Studio Anaheim']) {
            await page.fill(input, q);
            await page.press(input, 'Enter');
            check(await card(1).count() === 0, 'A pay note created a workplace match for ' + q);
            if (q === 'Anaheim') {
                for (const id of [3, 4, 5, 6, 7]) check(await card(id).count() === 1, 'Lost a valid mention ' + id);
            }
        }
        for (const q of ['jobs in Anaheim', 'Director in Anaheim', 'Anaheim, CA', 'Anaheim, California']) {
            await page.fill(input, q);
            await page.press(input, 'Enter');
            check(await card(5).count() === 1 && await card(3).count() === 0 && await card(6).count() === 0,
                'Workplace request included a travel or title reference for ' + q);
        }
        await page.fill(input, 'Burbank');
        await page.press(input, 'Enter');
        await card(1).waitFor();
        for (const id of [1, 8]) {
            await page.goto(origin + '/?job=' + id);
            await card(id).locator('.pp-job-link').click();
            const { text, url } = await page.evaluate(() => window.shared.at(-1));
            check(url === origin + '/?job=' + id, 'Private search state appeared');
            check(id === 1 ? text.includes('Burbank, CA') && text.endsWith('Anaheim range') : text.includes(remote),
                'Incomplete location in shared text');
            check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width);
        }
    }
    check(errors.length === 0, errors.join(' / '));
    return { roles: jobs.length, widths: 2, errors };
}
