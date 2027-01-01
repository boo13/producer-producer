// node --test tests/reader-order.test.js
// Use the exact module loaded by the static board. The only inputs here are
// synthetic public job facts, a code and a recommended array.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ppReaderOrder: order } = require('../js/reader-order');
const fakeSource = {
    matches: () => true,
    description: job => job.body || '',
    ignore: line => /\b(?:our organization|our company|about us|we produce|our network)\b/i.test(line),
};
const facts = {
    evidence: (job, focus) => order.evidence(job, focus, fakeSource),
    deadline: job => job.closing ? { day: job.closing, label: 'Closes soon' } : null,
};

test('canonical rule codes reject private state, unknown options and ambiguous combinations', () => {
    const set = new Set();
    const topics = ['none', 'podcast', 'video', 'news', 'social'];
    for (const focus of topics) for (const later of [...topics, 'marketing', 'assistant']) {
        for (const evidence of ['work', 'experience', 'board']) for (const titles of [true, false]) {
            for (const soon of [true, false]) {
                const rule = { focus, later, evidence, titles, soon };
                const code = order.encode(rule);
                const allowed = focus === 'none' ? !titles && evidence === 'work' &&
                    (soon || later !== 'none') : focus !== later;
                assert.equal(Boolean(code), allowed);
                if (!code) continue;
                assert.deepEqual(order.decode(code), rule);
                assert.equal(order.encode({ ...rule, city: 'Your city', q: 'personal query', tracked: [16] }), code);
                assert(!set.has(code));
                set.add(code);
            }
        }
    }
    assert.equal(set.size, 301);
    const valid = '3.podcast.work.keep.any.none';
    for (const code of ['', undefined, null, {}, [valid], valid + '\n', valid.toUpperCase(), valid + '.city',
        valid + '?email=x', valid + '#job=9', valid + '&other=yes', ' ' + valid, valid + '\0', '3.none.work.keep.any.none',
        '3.none.work.titles.soon.none', '3.news.work.keep.any.news', '3.news.work.keep.x.none',
        valid.replace('work', '__proto__'), valid.repeat(10), 'https://example.invalid/' + valid]) {
        assert.equal(order.decode(code), null);
        assert.equal(order.plan([{ id: 1, title: 'Producer' }], code, facts), null);
    }
    assert.equal(order.encode(order.decode('v2.podcast.work')), valid);
});

const fixtures = Object.freeze([
    { id: 1, title: 'Producer', body: 'Our organization has a podcast.' },
    { id: 2, title: 'Marketing Producer', body: 'Produce ads for podcasts.', closing: 1 },
    { id: 3, title: 'Producer', body: 'You will edit the daily podcast.', closing: 8 },
    { id: 4, title: 'Assistant Producer', closing: 6 },
    { id: 5, title: 'Producer', body: 'Experience in podcast production is a plus.' },
    { id: 6, title: 'Producer', body: 'Do not produce podcasts.' },
    { id: 7, title: 'Assistant Podcast Producer', closing: 10 },
    { id: 8, title: 'Video Producer', closing: 3 },
    { id: 9, title: 'Producer', body: 'You will produce a weekly podcast.', closing: 8 },
].map(Object.freeze));
const ids = list => list.map(job => job.id);

test('keep hard filters, give the preferred work priority over a conflicting title and preserve all ties', () => {
    const run = code => order.plan(fixtures, code, facts);
    const basic = run('3.podcast.work.keep.any.none');
    assert.deepEqual(ids(basic.jobs), [3, 7, 9, 1, 2, 4, 5, 6, 8]);
    assert.deepEqual(ids(run('3.podcast.experience.keep.any.none').jobs), [3, 5, 7, 9, 1, 2, 4, 6, 8]);
    assert.deepEqual(ids(run('3.podcast.board.keep.any.none').jobs), ids(fixtures));
    const adjusted = run('3.podcast.work.titles.soon.assistant');
    assert.deepEqual(ids(adjusted.jobs), [7, 3, 9, 2, 8, 1, 5, 6, 4]);
    assert.equal(adjusted.rows[0].lower, true);
    assert.equal(adjusted.rows[0].first, true);
    assert.deepEqual(ids(run('3.none.work.keep.soon.none').jobs), [2, 8, 4, 3, 9, 7, 1, 5, 6]);
    assert.deepEqual(ids(run('3.none.work.keep.any.marketing').jobs), [1, 3, 4, 5, 6, 7, 8, 9, 2]);
    for (const result of [basic, adjusted]) {
        assert.equal(result.changed, result.rows.filter(row => row.to !== row.from).length);
        result.rows.forEach((row, i) => {
            assert.equal(row.to, i + 1);
            assert.equal(result.jobs[i], fixtures[row.from - 1]);
            assert.equal(result.jobs[i], row.job);
        });
    }
    assert.deepEqual(ids(fixtures), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const own = fixtures.filter(job => job.id % 2);
    const plan = order.plan(own, '3.podcast.work.titles.soon.none', facts);
    assert.deepEqual(ids(plan.jobs), [7, 3, 9, 1, 5]);
});

test('ambiguous membership and missing IDs revert safely', () => {
    for (const rows of [[], null, [null], [{id: 1}], [{id: -1, title:'Story'}], [fixtures[0], fixtures[0]],
        [{id: '1', title:'Reporter'}], [{id: Number.MAX_SAFE_INTEGER + 1, title:'Photo editor'}]]) {
        assert.equal(order.plan(rows, '3.none.work.keep.soon.none', facts), null);
    }
});

test('explicit format work, experience, supporting roles and weak mentions stay distinguishable', () => {
    for (const [focus, line, expected] of [
        ['podcast', 'We produce daily podcasts.', 'mention'],
        ['podcast', 'Produce our flagship podcast.', 'duty'],
        ['podcast', 'Create artwork for a podcast.', 'mention'],
        ['podcast', 'No podcast experience required.', 'mention'],
        ['podcast', 'Experience editing podcasts preferred.', 'experience'],
        ['video', 'Edit original videos on location.', 'duty'],
        ['video', 'Experience in producing videos is required.', 'experience'],
        ['video', 'Do not edit video clips here.', 'mention'],
        ['video', 'Our company creates video games.', 'mention'],
        ['news', 'Cover breaking news across the city.', 'duty'],
        ['news', 'We produce news reports every week.', 'mention'],
        ['social', 'Publish daily social posts.', 'duty'],
        ['social', 'Work with the team that publishes social accounts.', 'mention'],
    ]) {
        const job = { id: 1, title: 'Producer', body: line };
        assert.equal(order.evidence(job, focus, fakeSource).kind, expected, line);
        const proof = order.evidence(job, focus, fakeSource);
        if (proof.kind === 'duty') assert(line.includes(proof.quote));
    }
});

// These invented employer statements protect the meaning of the control. They
// are development cases, never an accuracy or job-count benchmark.
test('a direct assignment has a different subject and object from a format mention', () => {
    const cases = {
        podcast: {
            duty: [
                'Produce a daily pop culture podcast.',
                'Create podcast episodes from original interviews.',
                'Record an interview for the weekly vodcast.',
                'Edit podcast recordings for broadcast.',
            ],
            mention: [
                'Create podcast designs for our shows.',
                'Produce podcast cover art.',
                'Create graphics and share podcast artwork.',
                'Edit podcast advertisements and sponsor messages.',
                'Produce daily podcast newsletter illustrations.',
                'Design assets for a podcast and video series.',
                'Designers focus on creating social and podcast designs.',
            ],
        },
        video: {
            duty: [
                'Shoot and edit daily videos.',
                'You will oversee production of a weekly video series.',
                'The producer writes scripts and edits video on deadline.',
                'Our station is hiring a field producer to shoot original video.',
                'Coordinate camera crews and edit vertical video for publication.',
                'Produce and edit short films.',
                'You will report, shoot, and cut videos for digital platforms.',
            ],
            experience: [
                'Experience shooting and editing video preferred.',
                'Experience in producing long-form videos is a plus.',
                'Three years of video editing experience is required.',
            ],
            mention: [
                'Publish across broadcast, web, video and social.',
                'Make sure designers have time to make videos.',
                'Our producers make great videos every day.',
                'Write summaries about video production.',
                'Identify stories with potential for compelling television.',
                'Develop robust video software.',
                'Produce video game footage for our internal games division.',
                'Lead an external video team.',
                'Write descriptions for the videos.',
                'Our video department edits videos.',
                'Experience in project management. Video is one department.',
                'Experience in radio journalism and an interest in video.',
                'Experience with the video equipment is a bonus.',
                'Experience with budgets and contracting, reporting to the video team.',
                'Experience in finance is required for this video team.',
                'Edit the video marketing calendar.',
            ],
        },
        news: {
            duty: [
                'Cover breaking news across the region.',
                'You will assign and edit news stories.',
                'Produce the nightly newscast on deadline.',
                'Lead a newsroom of seven reporters.',
                'Oversee local news coverage.',
                'Pitch and report breaking news stories.',
            ],
            experience: [
                'Seven years of experience in a newsroom.',
                'Experience covering elections and breaking news preferred.',
                'Breaking news experience is required.',
            ],
            mention: [
                'Lead effectively during breaking news.',
                'Write profiles of news advertisers.',
                'Lead the sales team during breaking news.',
                'Work with reporters to cover events for the news marketing department.',
                'Publish a list of news subscriptions.',
                'We cover breaking news and post morning updates.',
                'Manage subscriptions to the news product.',
                'Experience leading designers in a newsroom environment.',
                'Background in software engineering and a passion for news.',
                'Experience in benefits administration for a news network.',
                'Experience in writing television commercials for news products.',
                'Do not produce any news programs.',
            ],
        },
        social: {
            duty: [
                'Publish daily social posts.',
                'Manage multiple Instagram accounts for the show.',
                'Oversee the social video output.',
                'You will write social copy and schedule posts.',
                'Edit short clips for TikTok.',
                'Develop original videos for our YouTube channel.',
                'Create, report, and script episodes for our YouTube series.',
            ],
            experience: [
                'Experience in social media is required.',
                'Experience managing social media accounts preferred.',
                'Two years of experience producing short videos for YouTube.',
            ],
            mention: [
                'Create the graphics package for our social videos.',
                'Manage a team that publishes social posts.',
                'Our newsroom runs several Instagram channels.',
                'Manage designer schedules for the social accounts.',
                'Publish tips on managing social media accounts.',
                'Edit scripts about YouTube accounts.',
                'Write a guide to social media strategy.',
                'Experience in graphic design for social media.',
                'Experience producing shows, familiarity with social media.',
                'Experience in hiring, preferably with a social impact organization.',
                'Past experience in accounting for a social media team.',
                'Lead our team of designers supporting social content.',
            ],
        },
    };
    const mismatches = [];
    for (const [topic, groups] of Object.entries(cases)) {
        for (const [want, lines] of Object.entries(groups)) for (const body of lines) {
            const job = { title: 'Producer', id: 91, body };
            const { kind, quote } = order.evidence(job, topic, fakeSource);
            if (want !== kind) mismatches.push(topic + ' ' + kind + ' instead of ' + want + ' for ' + body);
            if (kind !== 'mention') assert(body.includes(quote), 'Wrong quotation for ' + body);
        }
    }
    assert.deepEqual(mismatches, []);
});
