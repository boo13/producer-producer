// Run with playwright-cli run-code --filename tests/tracked-refresh.browser.js
async page => {
    const root = 'http://localhost:8080';
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6000);
    let revised = false;
    let unavailable = false;
    let delayOlder;
    let holdPages;
    let pageStarted;
    let requests = [];
    const outage = { extra: [], older: [] };
    const rows = () => Array.from({ length: 8 }, (_, i) => ({
        id: i + 1, title: 'Producer ' + (i + 1), company_name: 'Studio', city: 'New York', state: 'NY',
        location_raw: 'New York, NY', source: 'greenhouse', is_active: true,
        first_seen: new Date().toISOString(), url: 'https://example.org/jobs/' + (i + 1),
        filter_status: i > 0 && i < 4 ? 'exception' : 'pass', score: revised ? 49 : 31,
        description: 'Write stories for the morning show.',
        match_reasons: [revised ? 'The employer lists a remote work option.' : 'The role is outside the New York tri-state area.'],
    }));
    await page.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return json({ status: 'ok' });
        if (path === '/opportunities/feed') {
            const key = url.searchParams.get('window') === 'older' ? 'older' :
                url.searchParams.get('filter_status') === 'exception' ? 'extra' : 'main';
            requests.push(key);
            const jobs = rows();
            if (holdPages && key !== 'main') {
                if (requests.includes('extra') && requests.includes('older')) pageStarted();
                await holdPages;
            }
            if (key === 'older' && delayOlder) await delayOlder;
            if (unavailable && key !== 'main') {
                outage[key].push(url.origin);
                // Let the other feed move to a fallback first.
                if (key === 'older') await new Promise(resolve => setTimeout(resolve, 60));
                return json({ detail: 'Unavailable' }, 503);
            }
            if (key === 'older') return json(jobs.slice(4, 8));
            if (key === 'extra') return json(jobs.slice(1, 4));
            return json(jobs.slice(0, 1));
        }
        const id = path.match(/^\/opportunities\/(\d+)$/)?.[1];
        if (id) {
            requests.push(Number(id));
            if (unavailable) return json({ detail: 'Unavailable' }, 503);
            return Number(id) === 9 ? json({ detail: 'Opportunity not found' }, 404) : json(rows()[Number(id) - 1]);
        }
        return route.abort();
    });

    const check = (ok, why) => { if (!ok) throw Error(why + ' ' + requests.join()); };
    const status = (key, mobile) => page.click((mobile ? '#m-status-tabs' : '#status-chips') + ' [data-status="' + key + '"]');
    const refresh = async mobile => {
        if (mobile) {
            await page.click('#show-filters');
            const fits = await page.locator('.filter-footer').first().evaluate(el =>
                el.clientWidth >= el.scrollWidth && el.getBoundingClientRect().right <= innerWidth);
            check(fits, 'Refresh controls overlap');
            await page.click('#m-refresh-btn');
        } else await page.click('#refresh-btn');
    };
    let checks = 0;
    for (const width of [320, 768, 1440]) {
        revised = unavailable = false;
        await page.setViewportSize({ width, height: 820 });
        const mobile = width < 768;
        const feed = mobile ? '#m-feed' : '#company-list';
        const card = id => page.locator(feed + ' [data-opportunity-id="' + id + '"]');
        const reason = async (id, text) => {
            await card(id).locator('.pp-card-toggle').click();
            await card(id).locator('.pp-match summary').click();
            check((await card(id).locator('.pp-match').innerText()).includes(text), 'Wrong explanation for ' + id);
        };
        await page.goto(root + '/?api=prod');
        await page.evaluate(() => {
            localStorage.clear();
            localStorage.setItem('pp_guest_savedIds', JSON.stringify([1, 2]));
            localStorage.setItem('pp_guest_appliedIds', JSON.stringify([3, 4, 5, 6, 7, 8]));
            localStorage.setItem('pp_guest_passedIds', JSON.stringify([9]));
        });
        await page.goto(root + '/?api=prod&locations=extended&older=1');
        await card(8).waitFor();
        await status('saved', mobile);
        await reason(2, 'outside');
        revised = true;
        requests = [];
        await refresh(mobile);
        await card(2).waitFor();
        await reason(2, 'remote work');
        check(requests.join() === 'main,2', 'A short list overfetched or used stale data');
        await status('applied', mobile);
        await card(8).waitFor();
        requests = [];
        await refresh(mobile);
        await card(8).waitFor();
        await reason(5, 'remote work');
        check(requests.slice().sort().join() === 'extra,main,older', 'Large list did not use the two pages');
        await status('passed', mobile);
        await card(9).waitFor();
        check((await card(9).innerText()).includes('Listing unavailable'), 'Closed job was lost');
        await status('applied', mobile);
        await card(8).waitFor();
        requests = [];
        outage.extra.length = outage.older.length = 0;
        // Signed-out pages use the second first-party host first. The
        // health-probe order on the client stays independent of these reads.
        const hosts = ['https://api2.producer-producer.com', 'https://producer-producer-api.fly.dev', 'https://api.producer-producer.com'];
        unavailable = true;
        await refresh(mobile);
        const banner = page.locator(mobile ? '#m-error' : '#error-banner');
        await banner.getByText('Retry').waitFor();
        check(hosts.length === 3 && outage.extra.join() === hosts.join() && outage.older.join() === hosts.join(),
            'Parallel pages should try each production host once');
        check(requests.length === 1 + 2 * hosts.length && requests[0] === 'main' &&
            !requests.some(id => typeof id === 'number'), 'Per-job requests during a full outage');
        unavailable = false;
        await banner.getByText('Retry').click();
        await card(8).waitFor();
        check(!await banner.isVisible(), 'Stale network error');
        requests = [];
        let resume;
        delayOlder = new Promise(resolve => { resume = resolve; });
        await refresh(mobile);
        await page.waitForFunction(() => document.querySelector('#m-results-caption')?.textContent.includes('Loading') || document.querySelector('#results-caption')?.textContent.includes('Loading'));
        await status('saved', mobile);
        resume();
        delayOlder = null;
        await card(2).waitFor();
        check(await page.locator(feed + ' .pp-card-wrap').count() === 2, 'Late page replaced a different tab');
        check((await card(2).locator('.pp-card-toggle').innerText()).includes('Producer 2'), 'Wrong active tab');
        // The board and guest history both need these same two pages.
        requests = [];
        const ready = new Promise(resolve => { pageStarted = resolve; });
        holdPages = new Promise(resolve => { resume = resolve; });
        await page.goto(root + '/?api=prod&locations=extended&older=1');
        await ready;
        await status('applied', mobile);
        await status('all', mobile);
        await status('applied', mobile);
        resume();
        holdPages = null;
        await card(8).waitFor();
        check(await page.locator(feed + ' .pp-card-wrap').count() === 6, 'A history page lost tracked jobs');
        check(requests.slice().sort().join() === 'extra,main,older', 'Duplicate supplemental page requests');
        await status('all', mobile);
        await card(1).waitFor();
        check(await page.locator(feed + ' .pp-card-wrap').count() === 8, 'Switching back lost jobs');
        checks += 9;
    }
    check(!errors.length, errors.join(' / '));
    return { checks, errors };
}
