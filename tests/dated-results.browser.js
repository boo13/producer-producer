// The dated review must stay readable and share clean links on its own.
async page => {
    const root = 'http://localhost:8080';
    const canonical = 'https://producer-producer.com/changes/';
    const local = root + '/changes/';
    const fail = msg => { throw new Error(msg); };
    const api = [], errors = [], widths = [320, 375, 620, 768, 1120, 1440];
    let native = false;
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(4500);
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === root) return route.continue();
        if (url.hostname === 'fonts.googleapis.com') return route.fulfill({contentType:'text/css', body:''});
        api.push(url.origin);
        return route.abort();
    });
    await page.addInitScript(() => {
        window.saved = [];
        Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{
            writeText: async url => window.saved.push(url),
        }});
        if (location.search.includes('native')) {
            Object.defineProperty(navigator, 'share', {configurable:true, value:async data => window.saved.push(data.url)});
        } else Object.defineProperty(navigator, 'share', {configurable:true, value:undefined});
    });
    for (const w of widths) {
        await page.setViewportSize({width:w,height:800});
        native = w % 3 === 0;
        await page.goto(local + '?q=private' + (native?'&native=yes':'') + '#personal', {waitUntil:'domcontentloaded'});
        const info = page.locator('details');
        await info.locator('summary').focus();
        await page.keyboard.press('Enter');
        if (!await info.locator('p').first().isVisible()) fail('Counting details inaccessible');
        const snapshot = await page.evaluate(() => ({
            page: document.documentElement.scrollWidth,
            status: Array.from(document.querySelectorAll('p,aside,a,h1,td,th,button,summary')).every(n =>
                n.getBoundingClientRect().left >= -1 && n.getBoundingClientRect().right <= innerWidth + 1 &&
                n.scrollWidth <= n.clientWidth + 2),
            cells:[...document.querySelectorAll('tbody tr')].map(tr => Array.from(tr.cells, cell => cell.textContent).slice(1).join(',')),
            calendar:document.querySelector('link[rel=canonical]').href,
            openGraph:document.querySelector('meta[property="og:url"]').content,
            links:[...document.querySelectorAll('a')].map(a => [a.pathname,[...new URL(a.href).searchParams].sort()]),
            body:document.body.innerText,
        }));
        if (snapshot.page !== w || !snapshot.status || snapshot.calendar !== canonical || snapshot.openGraph !== canonical) fail('Layout or page identity ' + w);
        if (snapshot.cells.join('|') !== '49,74|23,59|27,82|118,204' || !snapshot.body.includes('same 207 listings') ||
            !snapshot.body.includes('Dec 26') || !snapshot.body.includes('Dec 29')) fail('Dated comparison lost its scope');
        if (JSON.stringify(snapshot.links) !== JSON.stringify([
            ['/', []],
            ['/', [['category','producer'],['locations','extended'],['older','1']]],
            ['/jobs/', []],
            ['/', [['locations','extended'],['older','1'],['q','producer $120k']]],
            ['/jobs/producers/', []], ['/jobs/employers/', []],
        ])) fail('Wrong link or filter scope ' + JSON.stringify(snapshot.links));
        const button = page.locator('#share');
        await button.focus();
        await page.keyboard.press('Enter');
        if (await page.evaluate(() => window.saved.join()) !== canonical) fail('Shared address carried private data');
    }
    // A dated report should always be readable, including its disclosure.
    await page.route('**/jobs/browse.js*', route => route.abort());
    await page.goto(local);
    if (await page.locator('#share').isVisible() || await page.locator('tbody tr').count() !== 4) fail('Script failure hid the results');
    if (errors.length || api.length) fail(JSON.stringify({errors, api}));
    return {widths,errors,api};
}
