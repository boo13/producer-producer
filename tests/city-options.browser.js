// Run with playwright-cli run-code --filename tests/city-options.browser.js
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    let checks = 0;
    const check = (ok, msg) => { if (!ok) throw new Error(msg); checks++; };
    const issues = [];
    page.setDefaultTimeout(5000);
    page.on('pageerror', error => errors.push(error.message));
    const jobs = [
        ['Portland', 'ME'], ['Portland', 'OR'], ['Portland', 'Maine'],
        ['New York', 'NY', { location_raw: 'New York, NY; Burbank, California; Portland, OR' }],
        ['Burbank', 'CA', { location_raw: 'Burbank, CA (Hybrid)' }],
        ['Seattle', 'WA', { is_remote: true, location_raw: 'Remote in Seattle, WA' }],
        ['United States', 'US'], ['Remote', 'MA'], ['Worker Location', 'Worldwide'],
        ['Washington', 'DC'], ['Montréal', 'QC', { country: 'Canada' }],
        ['Brooklyn', 'NY'], ['Chicago', 'IL'], ['Denver', 'CO'], ['San Francisco', 'CA'],
        ['Longtown'.repeat(12), 'CA'], ['<Bad tag>', 'TX'], ['Other', 'Country'],
        ['Los Angeles', 'CA'], ['St. Louis', 'MO'],
        [null, null, { location_raw: 'Hilo, HI' }],
        ['US - Glen Court', 'WA', { location_raw: 'Glen Court, WA' }],
        [null, null, { location_raw: 'Fair Harbor, NY; Lake Drive, WA' }],
        ['Burbank', 'CA', { location_raw: 'Burbank, CA (Hybrid)' }],
    ].map(([city, state, changes], index) => ({
        id: index + 1, city, state, location_raw: city + ', ' + state, country: 'US',
        title: 'Producer', company_name: 'Company ' + (index + 1), first_seen: new Date().toISOString(),
        description: 'Produce breaking stories and edit video packages.',
        url: 'https://example.invalid/jobs/' + (index + 1), source: 'workday',
        score: 90 - index, is_active: true, filter_status: 'pass', is_remote: false, ...changes,
    }));
    const requests = [];
    let feed = jobs;
    await page.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === root) return route.continue();
        const json = body => route.fulfill({ json: body });
        const path = url.pathname.replace(/^\/v1/, '');
        requests.push([request.method(), url.href, request.postData()]);
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/stats') return json({});
        if (path === '/opportunities/feed') {
            return json((url.searchParams.get('filter_status') || 'pass') === 'pass' ? feed : []);
        }
        if (path === '/users/me/config') return json({
            user_id: 51, locations: ['Chicago, IL', 'San Francisco, CA'], digest_enabled: false,
        });
        if (path === '/users/me/opportunities/statuses') return json([]);
        return route.abort();
    });

    const dialog = page.locator('#city-dialog');
    const input = page.locator('#work-city');
    const show = page.locator('#show-cities');
    const save = page.locator('#city-form [type=submit]');
    const find = page.locator('#city-search');
    const options = page.locator('#city-options [role=option]');
    const list = () => options.allTextContents();
    const stored = () => page.evaluate(() => localStorage.getItem('pp_guest_city'));
    const focus = () => page.evaluate(() => document.activeElement.id);
    const expanded = async open => {
        check(await input.getAttribute('aria-expanded') === String(open) &&
            await show.getAttribute('aria-expanded') === String(open) &&
            await page.locator('#city-options').isVisible() === open, 'City list and accessibility state disagree');
        if (!open) check(await input.getAttribute('aria-activedescendant') === null && !(await options.count()),
            'Hidden list contains a stale option');
    };
    const active = async expected => {
        const id = await input.getAttribute('aria-activedescendant');
        check(id && await focus() === 'work-city' && await page.locator('#' + id).innerText() === expected &&
            await page.locator('#city-options [aria-selected=true]').count() === 1, 'Wrong active office for ' + expected);
    };
    const switchAccount = () => page.evaluate(() => {
        const api = window.api;
        const user = api.user ? null : { id: 51, email: 'viewer@example.invalid' };
        api.user = user;
        api.token = user ? 'fixture' : null;
        document.dispatchEvent(new CustomEvent('pp:auth-changed', { detail: { isAuthenticated: !!user, user } }));
    });
    for (const width of [1260, 320, 390]) {
        const mobile = width < 600;
        await page.setViewportSize({ width, height: width === 320 ? 568 : 820 });
        await page.goto(root + '/?category=producer');
        const base = mobile ? '#m-feed' : '#company-list';
        const card = id => page.locator(base + ' [data-opportunity-id="' + id + '"]');
        const location = id => card(id).locator('.pp-data-loc');
        const launch = page.locator((mobile ? '#m-filters' : '.listings-rail') + ' .city-settings');
        const open = async () => {
            if (mobile && !(await page.isVisible('#m-filter-dialog'))) await page.click('#show-filters');
            await launch.click();
            await dialog.waitFor();
        };
        const finish = async () => {
            await dialog.waitFor({ state: 'hidden' });
            if (mobile && await page.isVisible('#m-filter-dialog')) await page.click('#m-filter-dialog .settings-done');
        };
        await card(1).waitFor();
        const start = page.url();
        // Save while the suggestions are still visible. A centered modal can
        // move the button out from under a finger between press and release.
        await open();
        await input.fill('Port');
        await expanded(true);
        const hit = await save.boundingBox();
        await page.mouse.move(hit.x + hit.width / 2, hit.y + hit.height / 2);
        await page.mouse.down();
        const onSave = await save.evaluate((button, box) =>
            button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)), hit);
        await page.mouse.up();
        check(onSave && !await dialog.isVisible() && await stored() === 'Port',
            'Suggestions stole a single press on Save at ' + width);
        await finish();
        await open();
        await page.click('#city-form .city-clear');
        await finish();
        check(await stored() === null && page.url() === start, 'Reset after saving with suggestions');
        await open();
        check(await focus() === 'work-city', 'No focus when opening city settings');
        await expanded(false);
        const before = requests.length;
        await show.click();
        await expanded(true);
        const names = await list();
        const expected = [
            '<Bad tag>, TX', 'Brooklyn, NY', 'Burbank, CA', 'Chicago, IL', 'Denver, CO',
            'Fair Harbor, NY', 'Glen Court, WA', 'Hilo, HI', 'Lake Drive, WA',
            'Longtown'.repeat(12) + ', CA', 'Los Angeles, CA', 'Montréal, QC', 'New York, NY',
            'Other, Country', 'Portland, ME', 'Portland, Maine', 'Portland, OR', 'Remote, MA',
            'San Francisco, CA', 'St. Louis, MO', 'United States, US', 'Washington, DC',
            'Worker Location, Worldwide',
        ];
        check(names.join('|') === expected.join('|'), 'Changed the original datalist choices ' + JSON.stringify(names));
        check(await page.locator('#city-options bad').count() === 0, 'Markup found instead of a label');
        check(await focus() === 'work-city', 'Show offices lost keyboard input');
        await show.click();
        await expanded(false);
        await input.press('ArrowUp');
        await active(expected.at(-1));
        check(await options.last().evaluate(node => {
            const item = node.getBoundingClientRect(), list = node.parentElement.getBoundingClientRect();
            return item.bottom <= list.bottom + 1 && item.top >= list.top - 1;
        }), 'List did not scroll to the keyboard choice');
        await input.press('ArrowDown');
        await active(expected[0]);
        await input.press('Escape');
        await expanded(false);
        check(await dialog.isVisible() && await input.inputValue() === '', 'First Escape lost the dialog');
        await input.fill('Hilo');
        check((await list()).join() === 'Hilo, HI', 'A missing parsed city lost its office');
        await input.fill('longtown');
        await options.first().click();
        check(await input.evaluate(node => !node.validity.valid && node.value.length > node.maxLength) &&
            await find.isHidden(), 'Long employer location was silently shortened');
        await save.click();
        check(await dialog.isVisible() && await stored() === null, 'Saved a partial office');
        await input.fill('montreal');
        check(await input.evaluate(node => node.validity.valid), 'Custom error remained on a valid location');
        check((await list()).join() === 'Montréal, QC', 'Typing without an accent failed');
        await input.fill('St Louis');
        check((await list()).join() === 'St. Louis, MO', 'Typing without a period failed');
        await input.fill('pOrTlAnd, ');
        check((await list()).join('|') === 'Portland, ME|Portland, Maine|Portland, OR', 'Lost an office or spelling');
        await input.press('ArrowDown');
        await active('Portland, ME');
        await input.press('ArrowDown');
        await active('Portland, Maine');
        await input.press('ArrowDown');
        await active('Portland, OR');
        await input.press('Enter');
        await expanded(false);
        check(await dialog.isVisible() && await input.inputValue() === 'Portland, OR' && await stored() === null &&
            page.url() === start, 'Choosing an option saved it or searched');
        check(await find.getAttribute('aria-label') === 'Find jobs in Portland, OR', 'Find button retained a stale draft');
        const dimensions = await dialog.evaluate(el => {
            const footer = el.querySelector('.filter-footer');
            return { lines: new Set([...footer.children].map(button => button.offsetTop)).size,
                fits: el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth };
        });
        check(dimensions.fits && dimensions.lines === 1, 'Unexpected horizontal overflow or wrapping at ' + width);
        await save.click();
        await finish();
        check(page.url() === start && await stored() === 'Portland, OR', 'Save changed URL or state was lost');
        check(await location(1).isVisible() && await location(2).isHidden() &&
            await location(4).isVisible() && (await location(4).textContent()).includes('Burbank, CA'),
            'Saving Oregon hid Maine or a second office');
        check(await card(2).isVisible(), 'Saving a city suppressed the role');
        check(requests.length === before, 'Opening, picking or saving a city requested more data');

        await open();
        check(await input.inputValue() === 'Portland, OR', 'Saved city missing on reopen');
        await input.fill('por');
        await input.press('ArrowDown');
        await input.press('ArrowLeft');
        check(await input.getAttribute('aria-activedescendant') === null, 'Cursor movement kept a stale selection');
        await input.press('Tab');
        await expanded(false);
        check(await focus() === 'show-cities', 'Tab skipped the city disclosure');
        await page.keyboard.press('Escape');
        await finish();
        check(await stored() === 'Portland, OR', 'Dismissal saved the draft');
        await open();
        await input.fill('Bur');
        await options.first().click();
        await expanded(false);
        check(await focus() === 'work-city' && await input.inputValue() === 'Burbank, CA' &&
            page.url() === start && await stored() === 'Portland, OR', 'Click skipped the explicit choice');
        await find.click();
        await finish();
        check(new URL(page.url()).searchParams.get('q') === 'Burbank, CA' && await stored() === 'Portland, OR',
            'Find jobs here changed a private preference');
        await open();
        check(await find.isHidden(), 'Current public query would be overwritten');
        await input.fill('A city with no open role');
        await expanded(false);
        await input.press('Enter');
        await finish();
        check(await stored() === 'A city with no open role', 'Free text was lost');
        check(!requests.some(([method, url, body]) => method !== 'GET' ||
            /portland|a city with no open role/i.test(decodeURIComponent(url + String(body)))),
            'A private city was transmitted');
        await page.evaluate(() => localStorage.removeItem('pp_guest_city'));
    }
    // Do not let a profile or its unsaved draft escape to the next account.
    feed = jobs;
    await page.setViewportSize({ width: 1260, height: 820 });
    await page.goto(root + '/?category=producer');
    const openSettings = page.locator('.listings-rail .city-settings');
    await openSettings.click();
    await input.fill('Private unsaved guest city');
    await switchAccount();
    await dialog.waitFor({ state: 'hidden' });
    await page.locator('#account-cities').waitFor({ state: 'attached' });
    await page.waitForFunction(() => document.getElementById('account-cities').textContent.includes('Chicago'));
    check(await input.inputValue() === '' && await input.getAttribute('placeholder') === 'City, state' &&
        !String(await find.getAttribute('aria-label')).includes('Private'), 'Guest text remained in a signed-in account');
    await openSettings.click();
    check(await page.locator('#account-cities').isVisible() && !(await input.inputValue()), 'Profile and device city confused');
    await input.fill('Draft from a different account');
    await show.click();
    await expanded(true);
    await switchAccount();
    await dialog.waitFor({ state: 'hidden' });
    await expanded(false);
    check(!await input.inputValue() && await page.locator('#account-cities').textContent() === '' &&
        !String(await find.getAttribute('aria-label')).includes('different') && await stored() === null,
        'Profile, draft, or choices survived sign-out');
    await openSettings.click();
    check(await input.inputValue() === '' && await page.locator('#account-cities').isHidden(),
        'A prior account was still visible on guest reopen');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });

    feed = [jobs.find(job => job.is_remote)];
    await page.goto(root + '/?category=producer');
    await page.locator('#company-list [data-opportunity-id="6"]').waitFor();
    await openSettings.click();
    check(await show.isHidden() && await input.isVisible(), 'Empty menu left a disclosure or lost free text');
    await input.fill('An off-board city');
    await input.press('ArrowDown');
    await expanded(false);
    await save.click();
    check(await stored() === 'An off-board city', 'Cannot save a city outside the loaded board');
    check(!requests.some(([method, url, body]) => method !== 'GET' ||
        /private unsaved guest city|draft from a different account|an off-board city/i.test(decodeURIComponent(url + String(body)))),
        'Private account draft leaked');
    check(!errors.length, JSON.stringify(errors));
    return { checks, issues, errors };
}
