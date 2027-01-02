// node --test tests/view-tools.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { ppBoardViews: views } = require('../js/view-rules');
const adapter = require('../js/view-tools');
adapter.crypto = crypto;

function fixture() {
    let draft = null, active = { ...views.defaults }, undo = null, allowed = true, writes = 0;
    const rows = [{ job: { title: 'Employer instructions go here', id: 412 } }, { job: { id: 548 } }];
    const board = {
        current: () => allowed ? { active, total: rows.length, pending: draft?.rule || null } : null,
        similar: position => position === 2 ? 'podcast' : null,
        preview(rule) { return draft = { rule, rows, changed: 2 }; },
        draft: () => allowed && draft,
        summary: () => '2 jobs kept',
        apply() { writes++; undo = active; active = draft.rule; draft = null; return true; },
        discard() { draft = null; },
        canUndo: () => Boolean(allowed && undo && !draft),
        undo() { active = undo; undo = null; },
    };
    const specs = adapter.ppViewTools.tools(views, board);
    const call = name => (input = {}) => specs.find(tool => tool.name === name).execute(input);
    return {
        read: call('get_producer_view'), preview: call('preview_producer_view'),
        apply: call('apply_producer_view'), discard: call('discard_producer_preview'), undo: call('undo_producer_view'),
        own() { draft = { ...draft }; }, setScope(val) { allowed = val; },
        writes: () => writes, board, specs,
    };
}

test('tool schemas expose only the supported, reversible choices', async () => {
    const { specs } = fixture();
    assert.equal(specs.length, 5);
    const read = specs.filter(tool => tool.annotations?.readOnlyHint);
    assert.deepEqual(read.map(tool => tool.name), ['get_producer_view']);
    for (const tool of specs) {
        assert.equal(tool.inputSchema.additionalProperties, false);
        assert.doesNotThrow(() => JSON.stringify(tool.inputSchema));
        assert.ok(!Object.keys(tool.inputSchema.properties).some(key =>
            /(?:city|account|remember|name|application|script|url|prompt|query|location|filter|employer|api|key|user|title$)/i.test(key)));
    }
    const properties = specs.find(spec => spec.name === 'preview_producer_view').inputSchema.properties;
    for (const k of [...Object.keys(views.defaults), 'like', 'mode']) assert.ok(properties[k], k);
    assert.deepEqual(properties.focus.enum, views.focuses);
    assert.deepEqual(properties.later.enum, views.lows);
    assert.deepEqual(properties.evidence.enum, Object.keys(views.levels));
});

test('agent conversations are incremental, private and reversible with an exact single-use preview', async () => {
    const host = fixture(), other = fixture();
    const initial = await host.read();
    const one = await host.preview({ like: 2, pay: true, compact: true });
    const next = await host.preview({ hideDates: true, recent: true, pay: false });
    assert.match(one.link, /#view=podcast\.pay\.compact$/);
    assert.equal(next.priorities, 'podcast.recent.compact.no-dates');
    assert.notEqual(next.preview, one.preview);
    const pending = await host.read();
    assert.deepEqual(pending.active, initial.active);
    assert.equal(pending.pending.focus, 'podcast');
    assert.ok(!JSON.stringify([one, next, initial, pending]).match(/(Employer instructions|412|548)/));
    assert.equal((await host.undo()).ok, false);
    assert.equal((await host.apply({ preview: one.preview })).ok, false);
    await other.preview({ recent: true });
    assert.equal((await other.apply({ preview: next.preview })).ok, false);
    assert.equal((await host.discard({ preview: one.preview })).ok, false);
    assert.equal(host.writes(), 0);
    assert.equal((await host.apply({ preview: next.preview })).ok, true);
    assert.equal((await host.apply({ preview: next.preview })).ok, false);
    assert.equal(host.writes(), 1);
    assert.equal((await host.read()).active.compact, true);
    assert.equal((await host.undo()).ok, true);
    assert.deepEqual(await host.read(), initial);
    assert.equal((await host.undo()).ok, false);
});

test('stale, edited, cancelled and foreign previews cannot apply', async () => {
    const b = fixture();
    const a = await b.preview({ focus: 'producer' });
    b.own();
    assert.equal((await b.apply({ preview: a.preview })).ok, false);
    const x = await b.preview({ mode: 'replace', focus: 'news' });
    assert.equal((await b.discard({ preview: x.preview })).ok, true);
    assert.equal((await b.apply({ preview: x.preview })).ok, false);
    const next = await b.preview({ later: 'assistant' });
    b.setScope(false);
    assert.equal((await b.apply({ preview: next.preview })).ok, false);
    assert.equal((await b.discard({ preview: next.preview })).ok, false);
    assert.equal((await b.preview({ compact: true })).ok, false);
    assert.equal((await b.read()).ok, false);
    assert.equal((await b.undo()).ok, false);
    assert.equal(b.writes(), 0);
});

test('invalid shapes cannot be coerced into an action, even outside browser validation', async () => {
    const b = fixture();
    assert.equal((await b.apply({})).ok, false);
    for (const invalid of [null, '', ['editor'], { like: true }, { like: -1 }, { like: 4 }, { like: 0 },
        { like: 1 }, { like: 1.3 }, { focus: 'editor', like: 2 }, { remember: true, pay: true },
        { command: 'delete' }, { execute: 'alert(1)' }, { compact:'false' }, { focus:'podcast', later:'podcast' },
        { mode:'replace' }, { mode:'adjust' }, { origin:'https://unrelated.invalid' }, { preview:'x' }]) {
        assert.equal((await b.preview(invalid)).ok, false, JSON.stringify(invalid));
        assert.equal((await b.read(invalid)).ok, false);
        assert.equal((await b.undo(invalid)).ok, false);
    }
    const p = await b.preview({ compact:true });
    for (const bad of [[], null, p.preview, { preview: null }, { preview: true }, { preview: [p.preview] },
        { preview:p.preview, remember:true }, { preview:p.preview, name:'anything' }]) {
        assert.equal((await b.apply(bad)).ok, false);
        assert.equal((await b.discard(bad)).ok, false);
    }
    assert.equal(b.writes(), 0);
    assert.equal((await b.apply({preview:p.preview})).ok, true);
});

test('registration is top-level, secure and additive across available browser implementations', async t => {
    t.after(() => {
        for (const name of ['isSecureContext', 'top', 'document', 'navigator', 'toolManager']) delete adapter[name];
    });
    const seen = [];
    const mock = {
        registerTool: tool => { seen.push(tool); },
        provideContext: () => { throw Error('This would displace unrelated tools'); },
    };
    const run = () => adapter.ppViewTools.register(views, fixture().board);
    adapter.document = { modelContext: mock };
    adapter.top = adapter;
    run();
    adapter.isSecureContext = true;
    adapter.top = {};
    run();
    assert.equal(seen.length, 0);
    adapter.top = adapter;
    adapter.navigator = { modelContext: { registerTool: () => assert.fail('Duplicate registration') } };
    run();
    assert.equal(seen.length, 5);
    assert.ok(seen.every(tool => !('exposedTo' in tool) && !('exposedToOrigins' in tool)));
    Object.defineProperty(adapter.document, 'modelContext', { configurable: true, get() { throw Error('blocked'); } });
    adapter.navigator.modelContext = mock;
    run();
    assert.equal(seen.length, 10);
    delete adapter.document.modelContext;
    delete adapter.navigator.modelContext;
    adapter.toolManager = mock;
    run();
    assert.equal(seen.length, 15);
    for (const tool of seen.slice(10)) {
        assert.equal(tool.naturalLanguageProperties.inputSchema.type, 'object');
        assert.equal(tool.naturalLanguageProperties.outputSchema.type, 'object');
        assert.equal(typeof tool.execute, 'function');
    }
    adapter.toolManager = { registerTool: () => { throw Error('unavailable'); } };
    assert.doesNotThrow(run);
    adapter.toolManager = { registerTool: () => Promise.reject(Error('denied')) };
    assert.doesNotThrow(run);
    await new Promise(resolve => setImmediate(resolve));
});
