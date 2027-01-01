// Synthetic editorial review set, from the first podcast editor. These are examples used to develop the rule.
// They test the boundaries of the three choices. They do not measure accuracy on unseen roles.
async page => {
    const origin = 'http://localhost:8080';
    const check = (ok, detail) => { if (!ok) throw Error(detail); };
    const errors = [], reads = [];
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(8000);
    const statements = {
        work: [
            "You will oversee end-to-end production of the podcast.",
            "Produce and edit our weekly podcast.",
            "In this job, you will host a tech news podcast.",
            "Write and record an original daily podcast.",
            "You’ll develop and produce two podcasts, from pitch to publication.",
            "Oversee the virtual recording of a daily tech news podcast — including the mix.",
            "We need an editor to edit the flagship podcast.",
            "You will produce weekly vodcast episodes for an engaged audience.",
            "Lead podcast recording sessions each week.",
            "Direct the podcast and grow the newsletter.",
            "You will produce the video podcast and edit the weekly show.",
            "Manage the production of our original news podcasts.",
            "You will edit podcast episodes for broadcast.",
            "Mix the podcast audio for the weekly show.",
            "Run the production of a daily live podcast.",
            "Record episodes of our new video podcast with the host.",
            "Edit the show for video and audio, then record a weekly podcast.",
            "This role will mix and edit podcast episodes.",
            "You will produce video podcasts. Podcast experience is a plus.",
            "We value audio experience. You will produce our podcasts.",
            "Experience with podcasts preferred. Edit our weekly podcast.",
            "Your work includes producing, recording and editing podcasts.",
            "You will produce news on television; you will also record our daily podcast.",
            "As a producer, your main duty is to host our news podcast.",
            "No podcast experience is needed. You’ll record our podcast.",
            "Audio is one of several platforms. In this role you will edit the podcast.",
            "You will produce our flagship podcast, and distribute its clips.",
            "Write scripts for the weekly news podcast.",
            "You will pitch and produce stories for our investigative podcast.",
            "Record and mix audio for the daily podcast.",
            "You will book guests for the podcast and prep hosts.",
            "Script and edit our documentary podcast series.",
            "Plan, write and produce podcast episodes.",
            "Produce each podcast from pitch to final mix.",
            "Podcast production: record and edit episodes for our weekly program.",
            "Your duties include editing podcast interviews every Monday.",
            "Responsible for producing and hosting the new podcast.",
            "Every week, you’ll cut a fresh podcast episode.",
            "You are responsible for recording and mixing podcast episodes.",
            "Experience editing podcasts is preferred, but you will produce our weekly podcast.",
        ],
        experience: [
            "Five years of experience producing or editing podcasts is a plus.",
            "Candidates must have experience producing branded video, podcasts and multimedia.",
            "A background in podcasts is preferred.",
            "Podcast production experience is preferred.",
            "Must have a track record of producing podcasts regularly.",
            "Your portfolio will include podcasts.",
            "Familiarity with podcast workflows and audio tools.",
            "Prior experience producing at least two news podcasts.",
            "Three years editing podcasts at a newsroom is required.",
            "An experienced podcast editor and journalist would thrive here.",
            "Understanding of podcast editing tools is helpful.",
            "Candidates who have produced podcasts are encouraged to apply.",
            "Two years of production experience. Prior work on podcasts is helpful.",
            "You have edited podcasts before and know how to use Audition.",
            "Required skills: Producing a podcast from scratch.",
            "Preferred qualifications: producing podcasts.",
            "An ability to edit a podcast using Pro Tools is a plus.",
            "Portfolio: produce a podcast as your work sample.",
            "Demonstrated ability to run an independent podcast.",
            "You have experience leading social video, podcasts and newsletters.",
        ],
        other: [
            "Our company produces hundreds of podcasts each year.",
            "The department produces a podcast that won an award last year.",
            "We produce a weekly podcast and five shows for television.",
            "Our team produces multiple podcasts every day.",
            "We are a network with websites, live events, and podcasts.",
            "We produce the podcast. You will work on live TV.",
            "The audio team produces award-winning daily podcasts.",
            "We distribute stories through newsletters, radio, podcasts and social media.",
            "Publish across digital channels, including web, video, podcasts, and other formats.",
            "Produces articles, interactive videos, podcasts and print advertisements.",
            "We are recruiting for a senior executive who has produced podcasts.",
            "Create social media graphics for podcasts.",
            "Manage the marketing budget of a podcast.",
            "Direct audience growth for our new podcast.",
            "Regularly host events promoting our weekly podcast.",
            "Produce the campaign for a major podcast.",
            "Produce trailers for a weekly video podcast.",
            "Launch a podcast marketing campaign.",
            "Oversee podcast sales for the region.",
            "Edit promotional clips for a branded podcast.",
            "Schedule guests for podcast advertising videos.",
            "Create paid social content for the company podcast.",
            "Pitch campaigns to podcast sponsors.",
            "Develop new monetization opportunities for podcasts.",
            "Manage a podcast sponsorship strategy and the sales team.",
            "Run podcast analytics and distribute the show.",
            "Edit the transcript for our podcast promo.",
            "Cut reels and video clips from the podcast for social media.",
            "Develop scripts for podcast ads.",
            "Write promotional descriptions of podcast episodes.",
            "Lead distribution of the video podcast.",
            "Manage metadata for our weekly podcast.",
            "Produce graphics for podcast launch events.",
            "Record an ad for our daily podcast.",
            "Record our podcast ads.",
            "Host a booth at the podcast festival.",
            "Shoot photos of podcast talent.",
            "Write social copy for the podcast.",
            "Work with a producer who edits the podcast.",
            "Will report to the executive producer who produces a podcast.",
            "Partner with the team that produces daily podcasts.",
            "We are not looking for someone to edit podcasts.",
            "You will not edit or host a podcast.",
            "Do not produce a podcast for this channel.",
            "This job involves no recording or editing of podcasts.",
            "There is no need to create a new podcast.",
            "Although we produce podcasts, this job focuses on paywalls.",
            "We may produce podcasts in the future.",
            "You won’t produce the podcast.",
            "You will edit video for a daily broadcast rather than produce a podcast.",
            "Interview a journalist who hosts a podcast.",
            "The position does not involve podcast production.",
            "You might appear on a podcast occasionally.",
            "No prior experience producing podcasts is necessary.",
            "Podcast experience not required.",
            "You need not have produced podcasts.",
            "You do not need podcast or audio experience.",
            "The ability to edit the podcast is not required.",
            "Over five years of TV producing experience; podcast experience is not required.",
            "Enthusiasm for our podcasts.",
            "Audio description, podcast distribution and social posts are part of our business.",
            "We offer a free subscription to a podcast network.",
            "The host of the podcast will work with the team.",
            "Develop talent for our podcast division.",
            "Deliver the news on radio, video and podcasts.",
            "We’re hiring a producer for video. The team produces a podcast.",
            "Join a team that hosts and produces our weekly podcast.",
            "Our newsroom produces local podcasts.",
            "Manage podcast finances.",
            "Cut clips from our podcast for promotional videos.",
            "Oversee podcast distribution across platforms.",
            "Run the podcast team’s travel calendar.",
            "Write posts for a podcast audience.",
            "Produce video for social media and our podcast team.",
            "Plan events around each podcast recording.",
            "Head up a podcast ad sales team.",
            "Help develop our podcast app.",
            "Edit stories for the homepage and pitch to podcast teams.",
            "Manage our audio brand including our podcast.",
            "Create campaigns to market a podcast.",
        ],
    };
    const sample = [];
    for (const [key, examples] of Object.entries(statements)) {
        for (const line of examples) sample.push({ key, line });
    }
    // Mix all three sets, breaking ties in the board’s own order. Each job
    // has a board-level podcast tag. Nobody has a title that gives it away.
    const fixed = Date.parse('2027-01-01T14:30:00Z');
    const jobs = Array.from({ length: 141 }, (_, i) => {
        const fact = i ? sample[(i * 37) % sample.length] : null;
        return {
            id: i + 1, score: 100 - Math.floor(i / 3), company_name: 'Studio ' + i, title: 'Producer ' + (i + 1),
            location_raw: 'New York, NY', city: 'New York', state: 'NY', country: 'US', is_remote: false,
            is_active: true, filter_status: 'pass', source: 'greenhouse', url: 'https://roles.invalid/' + (i+1),
            first_seen: new Date(fixed - (i+1) * 80000).toISOString(),
            description_cleaned: fact?.line || 'Work on the afternoon newscast.',
            media_category: fact ? 'podcast' : 'video',
        };
    });
    await page.addInitScript(n => { Date.now = () => n; }, fixed);
    await page.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin === origin) {
            return route.continue();
        }
        if (url.pathname.endsWith('/health')) return route.fulfill({json: {status: 'healthy'}});
        if (request.method() !== 'GET' || !url.pathname.endsWith('/opportunities/feed')) return route.abort();
        reads.push(url.search);
        const src = url.searchParams.has('window') || url.searchParams.get('filter_status') === 'exception' ? [] : jobs;
        const at = Number(url.searchParams.get('offset') || 0);
        const limit = Number(url.searchParams.get('limit') || 100);
        return route.fulfill({json: src.slice(at, at + limit)});
    });
    const notes = [];
    const ids = () => page.locator('.pp-card-wrap').evaluateAll(nodes => nodes.map(n => Number(n.dataset.opportunityId)));

    for (const width of [320, 1280]) {
        const phone = width < 768;
        await page.setViewportSize({ width, height: phone ? 568 : 810 });
        await page.goto(origin + '/?category=producer&locations=extended');
        await page.waitForFunction(n => document.querySelectorAll('.pp-card-wrap').length === n, jobs.length);
        const before = await ids();
        const network = reads.length;
        const storage = () => page.evaluate(() => localStorage.getItem('pp_guest_reader_order'));
        const sort = page.locator((phone ? '#m-filters' : '#desktop-browse') + ' .listing-sort');
        if (phone) await page.locator('#show-filters').click();
        await sort.selectOption('reader');
        const editor = page.locator('#reader-dialog');
        await editor.waitFor({ state: 'visible' });
        const buttons = page.locator(phone ? '#order-phone button' : '#order-wide button');
        await page.locator('#order-tune > summary').click();
        await page.locator('#order-changes > summary').click();
        const role = id => id === 1 ? 'plain' : sample[((id - 1) * 37) % sample.length].key;
        for (const [mode, count] of [['work', 40], ['experience', 60], ['board', 140]]) {
            await page.locator('#order-evidence').selectOption(mode);
            const first = before.filter(id => id !== 1 && (mode === 'board' || role(id) === 'work' ||
                mode === 'experience' && role(id) === 'experience'));
            check(first.length === count, mode + ' fixture drift');
            const expected = first.concat(before.filter(id => !first.includes(id)));
            const moves = await page.locator('#order-list li strong').evaluateAll(rows => rows.map(n => Number(n.textContent.slice(9))));
            check(moves.join() === expected.join(), mode + ' unexpected match or missing explanation ' +
                (moves.find((id, i) => id !== expected[i]) || moves.length));
            check((await ids()).join() === before.join() && !(await storage()), mode + ' draft affected board or storage');
            check((await page.locator('#order-count').textContent()).startsWith(count + ' first'), mode + ' count');
            notes.push([width, mode, first.length, moves.length]);
        }
        await page.locator('#order-evidence').selectOption('work');
        await page.locator('#order-apply').click();
        await buttons.last().click();
        check((await ids()).join() === before.join() && !(await storage()), 'Undo must restore every position');
        check(reads.length === network, 'Editing must not reread the feed');
    }
    check(!errors.length, errors.join(','));
    return { checks: notes, errors };
}
