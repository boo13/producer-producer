// Only a single, unambiguous employer marker can supply a missing work mode.
async page => {
    const origin = 'http://localhost:8080';
    const errors = [];
    const check = (ok, reason) => { if (!ok) throw Error(reason); };
    const base = 'Produce live stories.\nEdit the morning show.';
    const tag = '#LI-Hybrid';
    const tagged = base + '\n' + tag;
    const jobs = [
        { description: tagged, expected: 'Hybrid' },
        { description: base + '\n((#LI-Hybrid))\nREQ-12345', expected: 'Hybrid' },
        { description: 'Flexibility to do weekend/evening work as required.\nEmployee Referral Program #LI-Hybrid Equal Opportunity Employer All qualified applicants may apply.',
            source: 'workday', expected: 'Hybrid', keep: 'weekend/evening' },
        { description: 'Produce a daily show. Learn more about all our US benefits #LI-Hybrid Equal Opportunity Employer',
            city: 'Houston', state: 'TX', location_raw: 'Houston, TX', source: 'workday', expected: 'Hybrid' },
        { description: tagged, is_remote: true },
        { description: tagged + '\nThis role is fully remote.' },
        { description: 'Remote candidates may also be considered.\n' + tag, expected: 'Remote considered' },
        { description: 'In-office position.\n' + tag, expected: 'On-site' },
        { description: 'This role requires three days a week in the office.\n' + tag,
            expected: '3 days/week in office', keep: 'three days a week in the office' },
        { description: tagged + '\n#LI-Remote' },
        { description: '#LI-Onsite\n' + tagged },
        { description: tagged + '\n' + tag },
        { description: 'We use the #LI-Hybrid tag on some posts. Edit the evening show.' },
        { description: 'Hybrid cameras record our events.\n' + tag },
        { description: 'Our training covers #LI-Hybrid and several other labels.' },
        { description: tagged, location_raw: 'New York, NY; Houston, TX' },
        { description: tagged, location_raw: 'New York, NY (Remote)' },
        { description: 'Remote production experience preferred.\n' + tag },
        { description: 'This position does not allow work from home.\n' + tag },
        { description: 'This is not a hybrid job.\n' + tag },
        { description: 'Discuss membership benefits #LI-Hybrid Equal Opportunity Employer', source: 'greenhouse' },
        { description: 'Working in the office is required every day.\n' + tag },
        { description: 'This assignment is based at our studio five days a week.\n' + tag },
        { description: 'The staff cannot work off site.\n' + tag },
        { description: 'Five days a week at our studio.\n' + tag },
        { description: 'Our team follows a work-from-home policy.\n' + tag },
        { description: 'Willingness to commute to the studio every weekday.\n' + tag },
        { description: 'This position is eligible for full-time telework.\n' + tag },
        { description: 'Teleworking only.\n' + tag },
        { description: 'This job may be worked from home.\n' + tag },
        { description: 'Office-based role.\n' + tag },
        { description: 'Must attend the office Mon-Fri.\n' + tag },
        { description: 'Report to our studio Monday to Friday.\n' + tag },
        { description: 'Report to our senior producer.\n' + tag, expected: 'Hybrid' },
        { description: '#LI-Hybrid\n#LI-Onsite' },
        { description: tagged, is_remote: undefined },
        { description: tagged, city: '' },
        { description: tagged, state: '' },
        { description: base + '\n((#LI-Hybrid))\n' + tag },
        { description: 'Benefits #LI-Hybrid Equal Opportunity Employer', source: 'workday',
            location_raw: 'New York, NY or Boston, MA' },
        { description: base + '\n#LI-Hybrid', is_remote: null },
        { description: tagged, location_raw: 'New York, NY (remote eligible)' },
        { description: tagged + '\nTravel to shoots up to 15% of the time.', expected: 'Hybrid' },
    ].map((job, k) => ({
        id: k + 1, title: 'Video Producer ' + (k + 1), company_name: 'Studio', city: 'New York', state: 'NY',
        location_raw: 'New York, NY', country: 'US', is_remote: false, source: 'greenhouse', is_active: true,
        url: 'https://example.invalid/jobs/' + (k + 1), first_seen: new Date().toISOString(),
        score: 88, filter_status: 'pass', ...job,
    }));
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(6500);
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin === origin) return route.continue();
        const json = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
        if (url.pathname.endsWith('/health')) return json({ status: 'ok' });
        if (url.pathname.endsWith('/opportunities/feed')) {
            return json(url.searchParams.get('filter_status') === 'exception' ? [] : jobs);
        }
        const id = url.pathname.match(/\/opportunities\/(\d+)$/)?.[1];
        return id ? json(jobs[Number(id) - 1]) : route.abort();
    });
    let checks = 0;
    for (const width of [320, 1360]) {
        const root = width < 768 ? '#m-feed' : '#company-list';
        await page.setViewportSize({ width, height: 800 });
        // All locations removes the home market assumed on a first local visit.
        await page.goto(origin + '/?locations=extended');
        for (const home of ['', 'New York, NY']) {
            await page.evaluate(city => {
                if (city) localStorage.setItem('pp_guest_city', city);
                else localStorage.removeItem('pp_guest_city');
            }, home);
            await page.reload();
            const card = id => page.locator(root + ' [data-opportunity-id="' + id + '"]');
            await card(jobs.length).waitFor();
            for (const j of jobs) {
                const row = card(j.id);
                const summary = async () => (await row.locator('.pp-work-summary:visible').allInnerTexts()).join(' ');
                const places = async () => (await row.locator('.pp-data-loc:visible').allInnerTexts()).join(' ');
                const label = 'width ' + width + ' role ' + j.id + ' city ' + home;
                const isHybrid = j.expected === 'Hybrid';
                const collapsed = await summary();
                check((collapsed.match(/\bHybrid\b/gi) || []).length === Number(isHybrid), label + ' summary ' + collapsed);
                if (j.expected) check(collapsed.includes(j.expected), label + ' requirement ' + collapsed);
                const familiar = home === j.city + ', ' + j.state;
                if (isHybrid) check((await places()).includes(j.city) === !familiar, label + ' local office');
                await row.locator('.pp-card-toggle').click();
                const detail = (await row.locator('.pp-work:visible').allInnerTexts()).join(' ');
                check((detail.match(/\bHybrid\b/gi) || []).length === Number(isHybrid), label + ' detail ' + detail);
                if (isHybrid) {
                    check(!/#LI-|\bdays?\b|office attendance/i.test(detail), label + ' invented attendance ' + detail);
                    check(!await summary(), label + ' repeated header');
                    check((await places()).includes(j.city) === !familiar && !detail.includes(j.city), label + ' repeated city');
                }
                if (j.keep) check(detail.includes(j.keep), label + ' replaced stronger term');
                await row.locator('.pp-card-toggle').click();
                checks++;
            }
        }
    }
    // An explicit two- or three-day office policy can coexist with the
    // marker. Hide the weaker label on that card, keep it in hybrid search.
    await page.setViewportSize({ width: 1360, height: 800 });
    await page.goto(origin + '/?locations=extended&q=hybrid+producer');
    const listing = page.locator('#company-list .pp-card-wrap');
    await listing.first().waitFor();
    const hits = await listing.evaluateAll(cards => cards.map(el => Number(el.dataset.opportunityId)).sort((a, b) => a - b));
    const expected = jobs.filter(job => job.expected === 'Hybrid' || /\bdays\/week in office\b/i.test(job.expected || '')).map(job => job.id);
    check(hits.join() === expected.join(), 'Unconfirmed hybrid terms in results ' + hits + ' expected ' + expected);

    check(!errors.length, errors.join(' | '));
    return { jobs: jobs.length, checks, matched: hits.length, errors };
}
