// The briefing must use the same jobs as search, including at the seven-day boundary.
async page => {
    const origin = 'http://localhost:8080';
    const start = Date.now();
    const week = 7 * 86400000;
    const date = age => new Date(start - age).toISOString();
    const jobs = [
        { first_seen: date(0), posted_date: date(week + 1), salary_min: 115000 },
        { first_seen: date(week), salary_raw: '$52 per hour' },
        { first_seen: date(week + 1), posted_date: date(0), salary_min: 110000 },
        { first_seen: date(100), salary_raw: 'Competitive' },
        { first_seen: date(-1000), salary_min: 120000 },
        { first_seen: 'unknown' },
        { first_seen: date(0), salary_min: 100000, filter_status: 'exception', city: 'Boston', state: 'MA' },
    ].map((fields, i) => ({
        id: i + 1, company_name: 'Studio ' + (i + 1), title: 'Producer, Program ' + (i + 1),
        city: 'New York', state: 'NY', country: 'US',
        description: 'Book guests for the weekday broadcast.', score: 80, is_active: true,
        filter_status: 'pass', url: 'https://example.invalid/jobs/' + (i + 1), ...fields,
    }));
    const check = (value, message) => { if (!value) throw Error(message); };
    const errors = [];
    const images = [];
    page.on('request', request => {
        const file = new URL(request.url()).pathname;
        if (file.startsWith('/assets/nyc-')) images.push(file);
    });
    const requests = [];
    let firstFeed;
    page.setDefaultTimeout(5500);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(time => { Date.now = () => time; }, start);
    await page.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === origin) return route.continue();
        const path = url.pathname.replace(/^\/v1/, '');
        const json = data => route.fulfill({ json: data });
        if (path === '/health') return json({ status: 'ok' });
        if (path !== '/opportunities/feed' || request.method() !== 'GET') return route.abort();
        const status = url.searchParams.get('filter_status') || 'pass';
        requests.push(status);
        await firstFeed;
        return json(url.searchParams.get('window') === 'older' ? [] :
            jobs.filter(job => job.filter_status === status));
    });

    for (const width of [390, 1280]) {
        const mobile = width < 768;
        const list = page.locator(mobile ? '#m-feed' : '#company-list');
        const cards = list.locator('.pp-card-wrap');
        const search = page.locator('.listing-search:visible');
        const recent = page.locator('[data-brief="recent"]:visible');
        const dateOff = mobile ? page.getByRole('button', { name: 'Remove filter: Last 7 days' }) : recent;
        const pay = page.locator('[data-brief="pay"]:visible');
        const checkList = async expected => {
            const ids = await cards.evaluateAll(nodes => nodes.map(el => Number(el.dataset.opportunityId)).sort());
            check(ids.join() === expected, width + ': expected ' + expected + ', got ' + ids);
        };
        await page.setViewportSize({ width, height: 844 });
        let release;
        firstFeed = new Promise(resolve => { release = resolve; });
        await page.goto(origin);
        const masthead = page.locator(mobile ? '#m-brief' : '.site-intro');
        const painting = () => masthead.evaluate(el => {
            const art = getComputedStyle(el, '::after');
            return art.display === 'none' ? 'none' : art.backgroundImage;
        });
        const topOfList = () => list.evaluate(el => el.getBoundingClientRect().top);
        const pendingRows = list.locator('.skeleton-list[aria-hidden="true"]');
        await pendingRows.waitFor();
        await page.waitForFunction(() => document.getElementById('m-results-place').textContent);
        const pendingTop = await topOfList();
        check(!await recent.count(), 'A partial feed offered a shortcut');
        if (mobile) {
            check(await page.getAttribute('#m-brief', 'aria-busy') === 'true', 'The sample is not marked busy');
        }
        release();
        await recent.waitFor();
        check(await pendingRows.isHidden(), 'A loaded board still has placeholders');
        check(Math.abs(await topOfList() - pendingTop) < 1, 'Jobs shifted the search and status controls');
        if (mobile) {
            check(await page.getAttribute('#m-brief', 'aria-busy') === 'false', 'The sample is still marked busy');
        }
        await checkList('1,2,3,4,5,6');
        const initial = requests.length;
        await page.emulateMedia({ colorScheme: 'light' });
        const morning = await painting();
        await page.emulateMedia({ colorScheme: 'dark' });
        const evening = await painting();
        if (mobile) {
            check(morning === 'none' && evening === 'none' && !images.length,
                'A phone displayed or downloaded the desktop watercolor');
            const singleRow = await masthead.evaluate(el => {
                const count = el.querySelector('.m-callsheet-label').getBoundingClientRect();
                const link = el.querySelector('.brief-link').getBoundingClientRect();
                return count.right < link.left && count.top < link.bottom && link.top < count.bottom;
            });
            check(singleRow, 'The phone separated the count and weekly filter');
        } else {
            check(/nyc-morning\.avif\?v=[a-f0-9]{16}\b/.test(morning) &&
                /nyc-evening\.avif\?v=[a-f0-9]{16}\b/.test(evening),
                'The desktop skyline did not follow the system theme');
            check(await masthead.evaluate(el => {
                const refresh = el.querySelector('.btn-refresh').getBoundingClientRect();
                const pay = el.querySelector('#list-pay-brief').getBoundingClientRect();
                return refresh.left - pay.right < 32 && refresh.left >= pay.right;
            }), 'Refresh is detached from the result controls');
        }
        check(Math.abs(await topOfList() - pendingTop) < 1, 'Changing appearance moved the jobs');
        await page.emulateMedia({ colorScheme: 'light' });
        const totalRecent = () => page.textContent('#summary-7d');
        if (!mobile) check(await totalRecent() === '3', 'Summary recent count disagrees with shortcut');
        check(await recent.textContent() === '3 added in 7 days', 'Count must use first_seen, not posted_date');
        await recent.focus();
        await recent.press('Enter');
        await checkList('1,2,4');
        if (!mobile) check(await totalRecent() === '3', 'Recent summary went to zero when filtered');
        if (mobile) check(await painting() === 'none', 'Phone search left space for the skyline');
        check(await search.inputValue() === 'recently added', 'Date is not editable');
        check(await dateOff.evaluate(el => el === document.activeElement), 'Keyboard focus lost while filtering');
        check(new URL(page.url()).searchParams.get('q') === 'recently added', 'Cannot share the date');
        await dateOff.press('Enter');
        if (mobile) {
            check(await page.locator('#show-filters').evaluate(el => el === document.activeElement),
                'Clearing the phone shortcut lost keyboard focus');
        } else {
            check(await recent.evaluate(el => el === document.activeElement), 'Clearing the date lost focus');
        }
        await checkList('1,2,3,4,5,6');
        check(await search.inputValue() === '', 'Date did not clear');

        if (mobile) {
            const filter = page.getByRole('button', { name: 'Filters', exact: true });
            const bar = await Promise.all([search.boundingBox(), filter.boundingBox()]);
            check(bar.every(rect => rect && rect.height >= 44) && Math.abs(bar[0].y - bar[1].y) < 1,
                'Search and Filters need equal phone targets');
            await page.evaluate(() => document.documentElement.style.fontSize = '200%');
            await page.setViewportSize({ width: 320, height: 568 });
            await search.fill('podcast');
            await page.waitForFunction(() => new URL(location.href).searchParams.get('q') === 'podcast');
            check(await search.evaluate(input => {
                const place = document.getElementById('m-results-place').getBoundingClientRect();
                return input.scrollWidth <= input.clientWidth + 1 &&
                    place.bottom <= input.getBoundingClientRect().top;
            }), 'Enlarged text clipped the search or covered the city');
            await search.fill('');
            await page.waitForFunction(() => !new URL(location.href).searchParams.has('q'));
            await page.locator('#show-filters').click();
            const filters = page.locator('#m-filter-dialog[open]');
            check(await filters.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth &&
                [...dialog.querySelectorAll('button, select')].every(button => !button.clientWidth ||
                    button.scrollWidth <= button.clientWidth + 1)), 'Some filter text overflows at 200%');
            const clipped = await filters.locator('.listing-sort').evaluate(select => {
                const css = getComputedStyle(select);
                const room = select.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
                const label = document.createElement('span');
                label.style.cssText = 'position:fixed;visibility:hidden;white-space:nowrap;width:max-content';
                label.style.font = css.fontWeight + ' ' + css.fontSize + ' ' + css.fontFamily;
                document.body.appendChild(label);
                const tooWide = [...select.options].some(option => {
                    label.textContent = option.label;
                    return label.getBoundingClientRect().width > room + 1;
                });
                label.remove();
                return tooWide;
            });
            check(!clipped, 'A sort label is cut off at 200%');
            await filters.locator('.settings-done').click();
            await page.evaluate(() => document.documentElement.style.removeProperty('font-size'));
            await page.setViewportSize({ width, height: 844 });
        } else {
            check(await pay.textContent() === '4 with pay listed', 'Vague pay was counted');
            await recent.click();
            check(await pay.textContent() === '2 with pay listed', 'Count ignored the date range');
            await pay.click();
            await checkList('1,2');
            check(await totalRecent() === '2', 'Summary ignored the combined date and pay filters');
            await recent.click();
            await checkList('1,2,3,5');
            await recent.click();
            await pay.click();
            await checkList('1,2,4');
            await recent.click();
        }
        check(requests.length === initial, 'A shortcut fetched the feed again');
        await search.fill('Producer');
        await page.waitForFunction(() => new URL(location.href).searchParams.get('q') === 'Producer');
        check(!await page.locator('[data-brief]:visible').count(), 'A shortcut could overwrite a typed search');
        if (!mobile) check(await totalRecent() === '3', 'Summary recent count disappeared during search');
        if (mobile) {
            // A landscape phone can cross the desktop width breakpoint.
            await page.setViewportSize({ width: 844, height: 390 });
            await page.locator('#company-list .pp-card-toggle').first().waitFor();
            check(!images.length, 'Turning the phone sideways fetched a watercolor');
            await page.setViewportSize({ width, height: 844 });
        } else {
            await page.goto(origin + '/?locations=remote');
            await page.waitForFunction(() => document.getElementById('listing-location').value === 'remote');
            check(await painting() === 'none', 'Remote-only jobs showed a New York skyline');
        }
        await page.goto(origin + '/?locations=extended');
        await list.locator('[data-opportunity-id="7"]').waitFor();
        check(await painting() === 'none', 'All locations still looks like New York');
        check(await recent.textContent() === '4 added in 7 days', 'Count ignored other markets');
        await recent.click();
        await checkList('1,2,4,7');
        await page.locator('[data-status="saved"]:visible').click();
        check(!await page.locator('[data-brief]:visible').count(), 'Saved jobs got browse shortcuts');
    }
    check(!errors.length, JSON.stringify(errors));
    return 'Phone and desktop, first seen dates, pay, combined filters, locations, search and saved jobs';
}
