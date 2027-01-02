// node --test tests/view-rules.test.js
// Public rule grammar, backwards compatibility, toolbar parity and the
// storage boundary. No network or new dependency is needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ppBoardViews: rules } = require('../js/view-rules');
const { ppReaderOrder: order } = require('../js/reader-order');
const { defaults, compose, tokens, readTokens, parse, link } = rules;

test('every legal priority, combination of switches and allowed demotion round trips', () => {
    const flags = Object.keys(rules.toggles);
    const layouts = Array.from({ length: 1 << flags.length }, (_, mask) =>
        Object.fromEntries(flags.map((key, i) => [key, Boolean(mask & (1 << i))])));
    let count = 0;
    const unique = new Set();
    for (const focus of rules.focuses) for (const later of rules.lows) {
        if (focus !== 'none' && focus === later) continue;
        for (const evidence of rules.isTopic(focus) ? Object.keys(rules.levels) : ['work']) {
            for (const choices of layouts) {
                if (choices.titles && !rules.isTopic(focus)) continue;
                const value = { focus, later, evidence, ...choices };
                const text = tokens(value);
                if (!text) { assert.deepEqual(value, defaults); continue; }
                const decoded = readTokens(text), code = order.encode(value);
                assert.deepEqual(decoded, value, text);
                assert.equal(tokens({ ...defaults, ...order.decode(code) }), text);
                assert.equal(new URL(link(value)).hash, '#view=' + text);
                assert.ok(['3.', '4.'].includes(code.slice(0, 2)));
                assert.equal(unique.has(code), false, 'wire collision ' + code);
                unique.add(code);
                count++;
            }
        }
    }
    assert.ok(count > 10000);
});

test('portable fragments carry only chosen flags and reject malformed requests', () => {
    for (const bad of [null, {}, ['compact'], '', '.', '..', 'compact.', 'pay.pay', 'editor.producer',
        'video.later-video', 'podcast&view=video', 'video#job=11', 'later-host', 'recommend', 'pay%20',
        'compact.no-dates.focus-news', 'Video', 'video<script>', 'editor.experience', 'writer.titles',
        'experience', 'pay.__proto__', 'video.titles.titles', 'video\n', 'none', 'constructor']) {
        assert.equal(readTokens(bad), null, 'Bad fragment ' + String(bad));
    }
    const safe = readTokens('compact.podcast.pay.later-assistant');
    assert.equal(link({ ...safe, search: 'private', city: 'Seattle', job: '42' }),
        'https://producer-producer.com/#view=podcast.pay.compact.later-assistant');
    for (const code of ['v1.podcast.title', 'v2.podcast.work', '3.video.work.keep.any.none', '3.podcast.work.titles.soon.marketing']) {
        const legacy = order.decode(code);
        assert.ok(legacy);
        assert.ok(order.encode(legacy).startsWith('3.'));
        assert.equal(legacy.compact, undefined);
    }
});

test('a conversational refinement keeps other choices, and replacement begins clean', () => {
    const base = compose({ focus: 'video', titles: true, pay: true, compact: true, later: 'assistant', soon: true });
    const next = compose({ focus: 'producer', soon: false, hideDates: true }, base);
    assert.equal(tokens(next), 'producer.pay.compact.no-dates.later-assistant');
    assert.equal(tokens(compose({ mode: 'replace', focus: 'video' }, next)), 'video');
    assert.equal(tokens(compose({ evidence: 'experience' }, base)), 'video.experience.titles.soon.pay.compact.later-assistant');
    assert.equal(tokens(base), 'video.titles.soon.pay.compact.later-assistant');
    for (const invalid of [null, [], { mode: 'adjust' }, { mode: 'create', focus: 'podcast' }, { later: 'video' },
        { focus: 'news', evidence: ['experience'] }, { focus: 'writer', evidence: 'experience' }, { focus: 'social', evidence: 'toString' },
        { focus: 'editor', titles: true }, { any: 'video' }, { filter: 'remote only' }, { pay: 'false' }, { pay: 1 },
        { hideDates: null }, { compact: 'true' }, { compact: {}, liked: [] }, JSON.parse('{"__proto__":{},"pay":true}'),
        Object.create({ focus: 'podcast' })]) assert.equal(compose(invalid, base), null, String(invalid));
});

test('shortcuts accept whole requests and do not silently discard a condition', () => {
    for (const [input, expected] of [
        ['Put remote jobs first, compact', 'remote.compact'],
        ['Podcast first, listed pay first, compact', 'podcast.pay.compact'],
        ['Video first then marketing last and show reasons', 'video.reasons.later-marketing'],
        ['Deadlines first, compact, hide dates', 'soon.compact.no-dates'],
        ['Editor first, pay first', 'editor.pay'], ['Podcast titles first, added this week', 'podcast.titles.recent'],
        ['#view=podcast.pay.reasons', 'podcast.pay.reasons'],
        ['https://producer-producer.com/#view=video.no-dates', 'video.no-dates'],
    ]) assert.equal(tokens(parse(input)), expected, input);
    for (const bad of ['Podcast first, remote only', 'Podcast first, delete everything', 'Podcast first, pay below $20',
        'podcast first, assistant only', 'video first and podcast first', 'video first, video last', 'shorter, delete old jobs',
        'javascript:alert(1)', 'https://other.invalid/#view=podcast', 'https://producer-producer.com/?city=home#view=video',
        'https://producer-producer.com/#view=video.pay?remember=true', 'a'.repeat(281)]) {
        assert.equal(parse(bad), null, bad);
    }
});

test('a remote priority respects published deadlines, location restrictions and stable ties', () => {
    const listings = [
        { id: 1, title: 'Producer', description: 'Occasional remote editing', is_remote: false },
        { id: 2, title: 'Coordinator' },
        { id: 3, title: 'News Editor', is_remote: true, location_raw: 'Remote in CA only' },
        { id: 4, title: 'Podcast Host', is_remote: false, close: true },
        { id: 5, title: 'Editor', is_remote: 'false' },
        { id: 6, title: 'Reporter', is_remote: true },
    ].map(Object.freeze);
    const preview = order.plan(Object.freeze(listings), order.encode(compose({ remote: true, soon: true })), {
        deadline: listing => listing.close ? { day: 1, label: 'Closes today' } : null,
    });
    assert.deepEqual(preview.jobs.map(job => job.id), [4, 3, 6, 1, 2, 5]);
    assert.equal(preview.jobs[1].location_raw, 'Remote in CA only');
    assert.deepEqual(preview.rows.filter(row => row.remote).map(row => row.job.id), [3, 6]);
});

test('names are opt-in and local, browser storage changes cannot overwrite a different rule', t => {
    const store = new Map();
    const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const install = value => Object.defineProperty(globalThis, 'localStorage', { configurable: true, value });
    t.after(() => {
        if (original) Object.defineProperty(globalThis, 'localStorage', original);
        else delete globalThis.localStorage;
    });
    install({ getItem: key => store.get(key) || null, setItem: (key, value) => store.set(key, value) });
    let key = 'guest';
    const shelf = rules.shelf(() => key);
    assert.equal(shelf.write(' Morning   brief ', 'pay.compact'), '');
    assert.deepEqual(shelf.get(), [{ name: 'Morning brief', view: 'pay.compact' }]);
    assert.ok(shelf.write('Morning brief', 'video'));
    assert.equal(shelf.write('Morning brief', 'video', 'pay.compact'), '');
    assert.ok(shelf.write('Morning brief', '', 'pay.compact'), 'Stale removal');
    assert.equal(shelf.write('Morning brief', '', 'video'), '');
    assert.ok(shelf.write('  ', 'pay'));
    assert.ok(shelf.write('unnamed\u202e', 'recent'));
    assert.ok(shelf.write('Something', 'city=home'));
    for (let n = 0; n < 12; n++) assert.equal(shelf.write('Rule ' + n, 'news'), '');
    assert.ok(shelf.write('Thirteenth', 'podcast'));
    key = '';
    assert.equal(shelf.get(), null);
    assert.ok(shelf.write('Signed in', 'video'));
    key = 'guest';
    store.set(key,'not-json');
    assert.equal(shelf.get(), null);
    assert.ok(shelf.write('Never overwrite', 'pay'));
    assert.equal(store.get(key),'not-json');
    install({ getItem() { throw Error('blocked'); } });
    assert.equal(shelf.get(), null);
    assert.ok(shelf.write('Loose', 'pay'));
});
