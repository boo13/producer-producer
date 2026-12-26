// Exercise the dashboard with a local fixture and no external requests.
async (page) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const fixture = {
        passed: 2064, exceptions: 787, failed: 53188, pending: 0,
    };
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname !== 'localhost') return route.abort();
        if (!url.pathname.endsWith('/js/api.js')) return route.continue();
        return route.fulfill({
            contentType: 'text/javascript',
            body: `
                window.counts = ${JSON.stringify(fixture)};
                window.api = {
                    getCurrentUser: () => ({is_admin: true}),
                    isAuthenticated: () => true,
                    healthCheck: async () => ({}),
                    getPublicStats: async () => ({
                        active_opportunities: Object.values(window.counts).reduce((a,b) => a+b, 0),
                        filter_status_counts: window.counts,
                        score_distribution: [], sources_breakdown: [], top_companies_by_listings: []
                    }),
                    getGrowthStats: async () => ({data_points: []}),
                    getAdminStats: async () => ({}),
                    getAdminStatus: async () => ({health: []}),
                    getGithubWorkflows: async () => [],
                    getGithubFailedRuns: async () => [],
                    getGithubIssues: async () => [],
                    getGithubIssueCounts: async () => ({})
                };`,
        });
    });
    await page.goto('http://localhost:8080/admin.html');
    const labels = page.locator('#pipeline-legend span');
    await labels.first().waitFor();
    const expected = ['Matches', 'More', 'Filtered', 'Pending'];
    const key = ['passed', 'exceptions', 'failed', 'pending'];
    const read = async (counts) => {
        const total = Object.values(counts).reduce((a,b) => a+b, 0);
        const text = await labels.allTextContents();
        if (text.length !== expected.length) throw Error('Incomplete status list');
        expected.forEach((label, i) => {
            const count = counts[key[i]] || 0;
            if (text[i] !== label + ' ' + count.toLocaleString() + ' (' + (count * 100 / total).toFixed(1) + '%)') {
                throw Error('Wrong count or denominator for ' + label);
            }
        });
        const bars = await page.locator('#pipeline-bar div').evaluateAll(nodes =>
            nodes.map(n => parseFloat(n.style.width)));
        if (Math.abs(bars.reduce((a,b) => a+b, 0) - 100) > 0.01) throw Error('Incomplete chart');
        return text;
    };
    const refresh = async counts => {
        await page.evaluate(value => { window.counts = value; }, counts);
        await page.click('#refresh-btn');
        await page.waitForFunction(() => document.querySelector('#last-updated').textContent.startsWith('Updated'));
    };
    const actual = await read(fixture);
    for (const width of [320, 390, 1180]) {
        await page.setViewportSize({width, height: 860});
        if (await page.locator('#pipeline-legend').evaluate(n => n.scrollWidth > n.clientWidth + 1)) {
            throw Error('Overflow at ' + width);
        }
    }
    const additional = {exceptions: 7};
    await refresh(additional);
    await read(additional);
    await refresh({passed: 0, failed: 0, exceptions: 0, pending: 0});
    if (await page.locator('#pipeline-bar div').count()) throw Error('Zero results retained a bar');
    if ((await page.locator('#pipeline-legend').textContent()) !== 'No data') throw Error('Wrong empty state');
    if (errors.length) throw Error(errors.join('; '));
    return {actual, checks: 3};
}
