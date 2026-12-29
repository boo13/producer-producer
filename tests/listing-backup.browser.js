// Reach an employer even if the public board or scripts are unavailable.
async page => {
    const home = 'http://localhost:8080/';
    const searches = '/jobs/employers/';
    const fail = message => { throw new Error(message); };
    const escapeLink = host => host.locator('a[href="' + searches + '"]');
    const errors = [], unexpected = [];
    let failed = true;
    let lookups = 0;
    page.on('pageerror', e => errors.push(e.stack || e.message));
    page.setDefaultTimeout(5000);
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === home.slice(0, -1)) return route.continue();
        if (url.hostname === 'fonts.googleapis.com') return route.fulfill({contentType:'text/css', body:''});
        const reply = data => route.fulfill({contentType: 'application/json', body:JSON.stringify(data)});
        const path = url.pathname.replace(/^\/v1/, '');
        if (path === '/health') return reply({status:'healthy'});
        if (path === '/stats') return reply({});
        if (path === '/opportunities/feed' || path === '/opportunities/128') {
            lookups++;
            if (failed) return route.fulfill({status: 503, body:'Temporarily unavailable'});
            return reply([]);
        }
        unexpected.push(url.origin);
        return route.abort();
    });
    const checkRoute = async target => {
        const link = escapeLink(target);
        await link.waitFor();
        if (await link.count() !== 1 || await link.getAttribute('rel') !== 'noreferrer' ||
            !/producer jobs/i.test(await link.textContent())) fail('Incorrect recovery link');
        const bounds = await link.evaluate(a => [a.getBoundingClientRect().left, a.getBoundingClientRect().right, innerWidth]);
        if (bounds[0] < -1 || bounds[1] > bounds[2] + 1) fail('Clipped link');
    };
    const absent = async () => {
        if (await escapeLink(page).count()) fail('Unexpected employer link in private, filtered or shared results');
    };
    for (const width of [320, 1440]) {
        await page.setViewportSize({width, height:780});
        const list = page.locator(width < 700 ? '#m-feed' : '#company-list');
        failed = true;
        await page.goto(home + '?q=producer#private');
        await page.locator('.listing-retry:visible').waitFor();
        await checkRoute(list);
        const tries = lookups;
        await escapeLink(list).focus();
        await page.keyboard.press('Enter');
        await page.waitForURL(home + searches.slice(1));
        if (await page.locator('a[rel~="external"]').count() !== 13 || tries !== lookups || await page.evaluate(() => document.referrer)) {
            fail('Employer searches depended on the board or carried prior state');
        }
        failed = false;
        await page.goto(home);
        await checkRoute(list);
        if (await page.locator('.listing-retry:visible').count()) fail('Empty board looked like an outage');
        await page.goto(home + '?q=nonexistent&locations=extended&older=1');
        await page.waitForFunction(() => /No jobs match/.test(document.body.innerText));
        await absent();
        failed = true;
        await page.goto(home + '?job=128');
        await page.locator('.listing-retry:visible').waitFor();
        await absent();
    }
    // Disabled JavaScript is different from aborting a particular script request.
    const plain = await page.context().browser().newContext({javaScriptEnabled:false, viewport:{width:320,height:640}});
    try {
        const tab = await plain.newPage();
        tab.setDefaultTimeout(5000);
        await tab.route('**/*', route => route.request().url().startsWith(home) ? route.continue() : route.abort());
        await tab.goto(home + '?job=128');
        const entry = escapeLink(tab);
        await entry.waitFor();
        await entry.click();
        await tab.waitForURL(home + searches.slice(1));
        if (await tab.locator('a[rel~="external"]:visible').count() !== 13) fail('No-script searches unavailable');
    } finally {
        await plain.close();
    }
    if (errors.length || unexpected.length) fail(JSON.stringify({errors, unexpected}));
    return {widths:[320,1440], noScript:true, errors, unexpected};
}
