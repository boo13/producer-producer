// A view is a small set of switches, never a query, a script or a list of job IDs.
// The same allowlist backs previews, saved views, agent tools and portable links.
(function (root) {
    'use strict';

    const topics = { podcast: 'Podcast', video: 'Video', news: 'News', social: 'Social' };
    const roles = { producer: 'Producer', editor: 'Editor', reporter: 'Reporter', writer: 'Writer',
        director: 'Director', designer: 'Designer', coordinator: 'Coordinator', host: 'Host', marketing: 'Marketing & sales', assistant: 'Assistant' };
    const names = Object.freeze({ ...topics, ...roles });
    const focuses = ['none', ...Object.keys(topics), ...Object.keys(roles)];
    const lows = ['none', ...Object.keys(topics), 'marketing', 'assistant'];
    const levels = { work: 'Title or assigned work', experience: 'Also count experience', board: 'Any category match' };
    const toggles = {
        titles: ['titles', 'Titles before other matches'],
        soon: ['soon', 'Earlier published deadlines in the next 14 days'],
        remote: ['remote', 'Jobs marked remote first'],
        pay: ['pay', 'Listed pay first'],
        recent: ['recent', 'Added in the past 7 days first'],
        compact: ['compact', 'Compact rows'],
        hideDates: ['no-dates', 'Posting dates in details only'],
        reasons: ['reasons', 'Show reasons on cards'],
    };
    const defaults = Object.freeze({ focus: 'none', later: 'none', evidence: 'work',
        ...Object.fromEntries(Object.keys(toggles).map(k => [k, false])) });
    const isRole = token => Object.hasOwn(roles, token);
    const isTopic = token => Object.hasOwn(topics, token);
    function valid(value) {
        return Boolean(value && typeof value === 'object' && !Array.isArray(value) &&
            focuses.includes(value.focus) && lows.includes(value.later) && typeof value.evidence === 'string' && Object.hasOwn(levels, value.evidence) &&
            (value.focus === 'none' || value.later !== value.focus) &&
            (isTopic(value.focus) || !value.titles && value.evidence === 'work') &&
            Object.keys(toggles).every(key => typeof value[key] === 'boolean'));
    }
    function tokens(value) {
        if (!valid(value)) return '';
        const parts = [];
        if (value.focus !== 'none') parts.push(value.focus);
        if (value.evidence !== 'work') parts.push(value.evidence);
        for (const [option, [token]] of Object.entries(toggles)) {
            if (value[option]) parts.push(token);
        }
        if (value.later !== 'none') parts.push('later-' + value.later);
        return parts.join('.');
    }
    function readTokens(raw) {
        if (typeof raw !== 'string' || raw.length > 144 || !/^[a-z-]+(?:\.[a-z-]+)*$/.test(raw)) return null;
        const rule = { ...defaults }, seen = new Set();
        for (const word of raw.split('.')) {
            let option, value;
            if (focuses.includes(word) && word !== 'none') {
                option = 'focus'; value = word;
            } else if (word.startsWith('later-') && word !== 'later-none' && lows.includes(word.slice(6))) {
                option = 'later'; value = word.slice(6);
            } else if (word === 'experience' || word === 'board') {
                option = 'evidence'; value = word;
            } else {
                option = Object.keys(toggles).find(key => toggles[key][0] === word);
                if (!option) return null;
                value = true;
            }
            if (seen.has(option)) return null;
            seen.add(option);
            rule[option] = value;
        }
        // Never silently discard invalid syntax (unknown keys, duplicates,
        // incompatible options, whitespace or a trailing line terminator).
        return valid(rule) && raw.trim() === raw ? rule : null;
    }

    // Missing fields in an adjustment retain the current view. A replacement
    // starts from Recommended. No implicit type casts, strings or nested data.
    function compose(input, current = defaults) {
        if (!input || typeof input !== 'object' || Array.isArray(input) ||
            ![Object.prototype, null].includes(Object.getPrototypeOf(input)) ||
            !Object.keys(input).some(key => Object.hasOwn(defaults, key)) ||
            Object.keys(input).some(k => k !== 'mode' && !Object.hasOwn(defaults, k)) ||
            ![undefined, 'adjust', 'replace'].includes(input.mode)) return null;
        if (input.mode !== 'replace' && !valid(current)) return null;
        const result = { ...defaults, ...(input.mode === 'replace' ? {} : current) };
        for (const k of Object.keys(defaults)) {
            if (Object.hasOwn(input, k)) result[k] = input[k];
        }
        if (Object.hasOwn(input, 'focus') && !isTopic(result.focus)) {
            if (!Object.hasOwn(input, 'titles')) result.titles = false;
            if (!Object.hasOwn(input, 'evidence')) result.evidence = 'work';
        }
        return tokens(result) ? result : null;
    }

    // Local shortcuts, not a language model. Only accept complete, known
    // clauses. Never discard an unsupported condition such as "remote only".
    const topicWords = { podcast: 'podcasts?', video: 'videos?', news: 'news(?:room)?', social: 'social(?: media)?',
        producer: 'producers?', editor: 'editors?', reporter: 'reporters?', writer: 'writers?',
        director: 'directors?', designer: 'designers?', coordinator: 'coordinators?', host: 'hosts?',
        marketing: 'marketing(?: and sales)?', assistant: 'assistants?' };
    const clauses = [
        [/^(?:(?:jobs? )?marked remote|remote(?: jobs?| roles?| work)?)(?: first| up front)$/, 'remote', true],
        [/^(?:listed pay|pay listed|salar(?:y|ies) listed|jobs? (?:with|that list) (?:listed )?(?:pay|salary|salaries)|(?:jobs? with )?(?:published|posted|disclosed) (?:pay|salary)|pay(?: disclosure)?)(?: first| up front)?$/, 'pay', true],
        [/^(?:deadlines?|(?:earli(?:est|er)|approaching|upcoming|nearest|soonest) deadlines?|closing soon|jobs? closing soon|closes soon)(?: first)?$/, 'soon', true],
        [/^(?:new(?:er|est)?(?: jobs?)?|recent(?:ly added)?(?: jobs?)?|added (?:in the last 7 days|this week))(?: first)?$/, 'recent', true],
        [/^(?:denser|tighter|compact|compact (?:rows|cards|layout|view|list)|less spacing|smaller (?:cards|rows)|fewer gaps)$/, 'compact', true],
        [/^(?:standard|normal|comfortable|roomier|more space)(?: (?:rows|spacing|view|layout))?$/, 'compact', false],
        [/^(?:hide|remove|quiet|no) (?:the )?(?:posting |posted |post |published )?dates?$/, 'hideDates', true],
        [/^(?:restore|show) (?:the )?(?:posting |posted |post |published )?dates?$/, 'hideDates', false],
        [/^(?:explain (?:why|matches|the order)|(?:show )?(?:match |ranking )?reasons|show why(?: jobs move)?)$/, 'reasons', true],
        [/^(?:hide|no) (?:match )?reasons$/, 'reasons', false],
        [/^(?:job )?titles?(?: before (?:other )?matches| first)$/, 'titles', true],
        [/^(?:also (?:count|include) )?experience$/, 'evidence', 'experience'],
        [/^(?:any category match|board (?:category|matches))$/, 'evidence', 'board'],
        [/^(?:title or assigned work|assigned work|duties)$/, 'evidence', 'work'],
    ];
    function parse(text) {
        if (typeof text !== 'string' || text.length > 280) return null;
        const raw = text.trim();
        const plain = readTokens(raw.replace(/^(?:https:\/\/producer-producer\.com\/)?#view=/, ''));
        if (plain) return plain;
        if (!/^[a-z0-9 ,;.\n-]+[.!]?$/i.test(raw)) return null;
        const parts = raw.toLowerCase().replace(/[.!]$/, '').replace(/\s+/g, ' ').split(/\s*[,;]\s*(?:and )?|\s+(?:and|then)\s+/);
        const rule = { mode: 'replace' };
        for (let part of parts) {
            part = part.replace(/^(?:please )?(?:then )?(?:put |bring |move |prioritize |prefer |make (?:it|the (?:page|board)) |use (?:a )?)?/, '');
            let match = clauses.find(tuple => tuple[0].test(part));
            for (const [topic, phrase] of Object.entries(topicWords)) {
                if (!match && new RegExp('^(?:' + phrase + ')(?: jobs?| roles?| (?:job )?titles?)? (?:later|last|at the bottom)$').test(part)) {
                    match = [null, 'later', topic];
                }
                if (!match && new RegExp('^(?:' + phrase + ')(?: jobs?| roles?| (?:job )?titles?)?(?: first| up front| at the top| forward)?$').test(part)) {
                    match = [null, 'focus', topic];
                    if (part.includes('title')) rule.titles = true;
                }
            }
            if (!match || Object.hasOwn(rule, match[1])) return null;
            rule[match[1]] = match[2];
        }
        return compose(rule);
    }

    // Save recipes deliberately, on this browser only. Names are never part
    // of a rule, exported link, tool result or analytics event.
    function shelf(storageKey) {
        const clean = name => typeof name === 'string' ? name.replace(/\s+/gu, ' ').trim() : '';
        const good = name => name && name.length <= 36 && !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(name);
        const keyFor = name => clean(name).toLowerCase();
        function get() {
            const key = storageKey();
            if (!key) return null;
            try {
                const list = JSON.parse(localStorage.getItem(key) || '[]');
                if (!Array.isArray(list) || list.length > 12 ||
                    list.some(x => !x || !good(clean(x.name)) || !readTokens(x.view))) return null;
                return list.map(x => ({ name: clean(x.name), view: x.view }));
            } catch { return null; }
        }
        function write(name, value, known = '') {
            const list = get(), label = clean(name), key = storageKey();
            if (!list || !key) return 'Storage is unavailable. You can still try and share views.';
            if (!good(label)) return 'Give the view a name, up to 36 characters.';
            const i = list.findIndex(x => keyFor(x.name) === keyFor(label));
            if ((list[i]?.view || '') !== known) return 'That name is in use or changed in another tab. Choose the view again or use a new name.';
            if (value && !readTokens(value)) return 'Choose a priority or layout first.';
            if (i < 0 && list.length >= 12) return 'You have 12 views. Remove one to make room.';
            if (!value && i < 0) return 'This view has already been removed.';
            if (!value) list.splice(i, 1);
            else if (i >= 0) list[i] = { name: label, view: value };
            else list.push({ name: label, view: value });
            try {
                localStorage.setItem(key, JSON.stringify(list));
                if (JSON.stringify(get()) !== JSON.stringify(list)) throw Error();
                return '';
            } catch { return 'Couldn’t save changes here. Try a different browser or share a link.'; }
        }
        return { get, write };
    }

    const link = rule => tokens(rule) ? 'https://producer-producer.com/#view=' + tokens(rule) : '';
    root.ppBoardViews = Object.freeze({
        names, defaults, focuses, lows, levels, toggles, isTopic, isRole, valid, tokens, readTokens, compose, parse, shelf, link,
    });
})(typeof window === 'undefined' ? module.exports : window);
