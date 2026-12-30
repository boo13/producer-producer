// Playwright CLI run-code only, from an isolated site checkout.
async page => {
    const origin = 'http://localhost:8080';
    const assert = (ok, label) => { if (!ok) throw Error(label); };
    const real = [], errors = [];
    let unavailable = false;
    let present = false;
    const role = { id: 719, title: 'News Producer', company_name: 'FOX', source: 'workday',
        city: 'New York', state: 'NY', country: 'US', location_raw: 'New York, NY',
        score: 79, is_active: true, filter_status: 'pass', first_seen: new Date().toISOString(),
        description: 'Produce local news updates.', description_cleaned: 'Produce local news updates.', url: 'https://example.invalid/job/719' };
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin === origin) return route.continue();
        if (url.href === target && request.isNavigationRequest()) {
            real.push([request.url(),request.headers().referer || '', request.method()]);
            return route.fulfill({ status:200,contentType:'text/html',body:'<h1>Mock employer</h1>' });
        }
        if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType:'text/css',body:'' });
        const result = (x, status = 200) => route.fulfill({ status,contentType:'application/json',body:JSON.stringify(x) });
        const path = url.pathname.replace(/^\/v1/,'');
        if (path === '/health') return result({ status:'ok' });
        if (path === '/opportunities/feed') {
            if (unavailable) return result({detail:'Unavailable'},503);
            return result(present && url.searchParams.get('window') !== 'older' &&
                url.searchParams.get('filter_status') !== 'exception' ? [role] : []);
        }
        return route.abort();
    });
    const target = 'https://www.foxcareers.com/Search/SearchResults?keyword=producer';
    const actionText = 'Search FOX for producer jobs';
    for (const width of [320, 390, 1024, 1440]) {
        await page.setViewportSize({ width, height: 820 });
        const root = page.locator(width < 600 ? '#m-feed' : '#company-list');
        const open = (q, params='locations=extended&older=1') =>
            page.goto(origin + '/?' + params + '&q=' + encodeURIComponent(q) + '#private-test');
        const link = root.locator('a.pp-browse-all[rel~="external"]');
        const has = async (what) => {
            await what.first().waitFor({state:'visible'});
            assert(await link.count() === 0, 'Employer exit displaced an earlier action at '+width);
        };
        await open('Producer at FOX','locations=extended');
        await has(root.locator('.pp-search-older'));
        await root.locator('.pp-search-older').click();
        await link.waitFor({state:'visible'});
        assert(await link.count()===1 && await link.innerText()===actionText,'Wrong exit at '+width);
        assert(await link.getAttribute('href')===target && await link.getAttribute('referrerpolicy')==='no-referrer',
            'Unexpected address or referrer');
        const box=await link.boundingBox();
        assert(box && box.x>=0 && box.x+box.width<=width+1 && box.height>=36,'Clipped exit '+width);
        await link.focus();
        await link.press('Enter');
        await page.waitForURL(target);
        assert(JSON.stringify(real.at(-1))===JSON.stringify([target,'','GET']),'Unexpected navigation data');
        await open('Producer at FOX','locations=remote');
        await has(root.locator('.pp-search-everywhere, .pp-search-remote'));
        await open('Producer at FOX','locations=extended&older=1&min_score=95');
        await has(root.locator(width < 600 ? '.m-empty-title' : '.empty-state'));
        await open('Producer at FOX for contract work');
        await has(root.locator(width < 600 ? '.m-empty-title' : '.empty-state'));
        present=true;
        await open('Producer at FOX');
        await has(root.locator('[data-opportunity-id="719"]'));
        present=false;
        unavailable=true;
        await open('Producer at FOX');
        await has(root.locator('a[href="/jobs/employers/"]'));
        unavailable=false;
    }
    assert(real.length===4&&!errors.length, 'Check navigations and page errors');
    return {widths:4,redirects:real.length,errors:errors.length};
}
