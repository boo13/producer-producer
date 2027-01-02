// Portable view links work in ordinary browsers. Copy a fixed vocabulary
// only on request. Never read location, pasted text or browsing preferences.
(() => {
    'use strict';

    const rules = window.ppBoardViews;
    if (!rules) return;
    const keys = list => list.filter(k => k !== 'none').join(', ');
    const topics = keys(rules.focuses.filter(rules.isTopic));
    const levels = Object.entries(rules.levels).filter(([key]) => key !== 'work')
        .map(([key, text]) => key + ' (' + text + ')').join(' or ');
    const switches = Object.values(rules.toggles).map(([token, label]) => token + ' (' + label + ')').join(', ');
    const prompt = [
        'Help me arrange Producer-Producer. Return one clickable preview link starting with https://producer-producer.com/#view= followed by these lowercase tokens joined with periods. Skip unused choices. No other parameters or personal information.',
        '1. At most one first group from ' + keys(rules.focuses) + '. A role matches job titles only.',
        '2. Only for ' + topics + ', the default is title or duties. Optionally add ' + levels + '.',
        '3. Add the requested switches in this order: ' + switches + '. Only use titles for topics. All jobs stay.',
        '4. Optionally append later- followed by a different category from ' + keys(rules.lows) + ' (job titles only).',
        'Example: https://producer-producer.com/#view=podcast.pay.compact.reasons.later-marketing',
        'If a request would exclude jobs or requires unsupported data, tell me and ask before substituting. If I haven’t given a preference yet, ask what I would like to see first.',
    ].join('\n');
    const field = document.getElementById('instructions');
    field.value = prompt;
    document.getElementById('prompt').hidden = false;
    document.getElementById('copy').addEventListener('click', async () => {
        const feedback = document.getElementById('feedback');
        try {
            await navigator.clipboard.writeText(prompt);
            feedback.textContent = 'Copied. Add your request in chat.';
        } catch {
            field.focus();
            field.select();
            feedback.textContent = 'Select Copy, then paste into chat.';
        }
    });
})();
