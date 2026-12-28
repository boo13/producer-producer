(() => {
    const notice = document.getElementById('notice');
    const jobs = document.getElementById('jobs');
    const browse = document.querySelector('.legal-link');
    const preview = 'https://api2.producer-producer.com/jobs/';
    // The primary host is still the canonical URL on older preview pages.
    const previous = 'https://api.producer-producer.com/jobs/';
    const dates = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    let active;

    function postingLabel(value) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return '';
        const date = new Date(value);
        if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now() || date.toISOString().slice(0, 10) !== value) return '';
        return 'Posted ' + dates.format(date);
    }

    function selection() {
        const fragment = location.hash;
        if (!/^#jobs=[1-9]\d{0,9}(?:,[1-9]\d{0,9}){1,4}$/.test(fragment)) return [];
        const ids = fragment.slice(6).split(',');
        return new Set(ids).size === ids.length && ids.every(id => Number(id) <= 2147483647) ? ids : [];
    }

    class PreviewUnavailable extends Error {}

    async function read(id, signal) {
        const response = await fetch(preview + id, {
            credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal,
        });
        if ([500, 502, 503, 504].includes(response.status)) throw new PreviewUnavailable();
        if ((!response.ok && response.status !== 404) ||
            !response.headers.get('content-type')?.startsWith('text/html')) throw Error();
        // Only public preview text and a validated calendar date. Never insert a remote document.
        const page = document.createElement('template');
        page.innerHTML = await response.text();
        const meta = name => page.content.querySelector('meta[property="og:' + name + '"]')?.content;
        const title = meta('title');
        const canonical = meta('url');
        if ((canonical !== preview + id && canonical !== previous + id) ||
            meta('site_name') !== 'Producer-Producer' || !title) throw Error();
        if (response.status === 404) return null;
        const posted = page.content.querySelector('meta[name="producer-producer:posted-date"]')?.content;
        // The preview can lag the confirmed NFL withdrawal. See checkedAvailability in list.js.
        if (id === '55480' && title === 'Cinematographer at National Football League' &&
            (!posted || posted === '2026-12-18')) return null;
        return { title, description: [meta('description'), postingLabel(posted)].filter(Boolean).join(' · ') };
    }

    function showUnavailable() {
        const closed = jobs.querySelectorAll('[data-unavailable]');
        if (closed.length !== jobs.childElementCount) {
            // Keep each unavailable job in its original position beside any good or retryable rows.
            if (closed.length > 1) {
                Array.from(jobs.children).forEach((row, index) => {
                    if (row.hasAttribute('data-unavailable')) row.textContent = 'Job ' + (index + 1) + ' is no longer listed here.';
                });
            }
            return;
        }
        const focused = jobs.contains(document.activeElement);
        jobs.replaceChildren();
        notice.textContent = 'These jobs are no longer listed here.';
        notice.hidden = false;
        browse.href = '/?locations=extended';
        browse.textContent = 'Browse all locations';
        if (focused) browse.focus();
    }

    async function show(id, row, group, retried = false) {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        group.signal.addEventListener('abort', cancel, { once: true });
        const timer = setTimeout(cancel, 6500);
        if (row.contains(document.activeElement)) {
            row.tabIndex = -1;
            row.focus({ preventScroll: true });
        }
        row.textContent = 'Loading job…';
        try {
            const job = await read(id, controller.signal);
            if (group.signal.aborted) return;
            if (!job) {
                row.dataset.unavailable = '';
                row.textContent = 'This job is no longer available.';
                if (retried) showUnavailable();
                return;
            }
            const link = document.createElement('a');
            link.href = '/?job=' + id;
            link.textContent = job.title;
            row.replaceChildren(link);
            if (job.description) {
                const detail = document.createElement('p');
                detail.textContent = job.description;
                row.append(detail);
            }
        } catch (error) {
            if (group.signal.aborted) return;
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.textContent = 'Retry';
            retry.setAttribute('aria-label', 'Retry job ' + id);
            retry.onclick = () => show(id, row, group, true);
            row.textContent = 'Could not load this preview. ';
            row.append(retry);
            // A preview outage need not affect the board's independent detail lookup.
            if (retried && (error instanceof PreviewUnavailable || error instanceof TypeError || error.name === 'AbortError')) {
                const open = document.createElement('a');
                open.href = '/?job=' + id;
                open.textContent = 'Open job directly';
                open.setAttribute('aria-label', 'Open job directly (job ' + id + ')');
                row.append(open);
            }
        } finally {
            if (!group.signal.aborted && document.activeElement === row) {
                row.querySelector('button, a')?.focus({ preventScroll: true });
            }
            clearTimeout(timer);
            group.signal.removeEventListener('abort', cancel);
        }
    }

    async function load() {
        active?.abort();
        const group = active = new AbortController();
        const ids = selection();
        jobs.replaceChildren();
        browse.href = '/';
        browse.textContent = 'Browse all jobs';
        notice.hidden = false;
        if (!ids.length) {
            notice.textContent = 'This shortlist link is incomplete or invalid.';
            return;
        }
        notice.textContent = 'Loading jobs…';
        const queue = ids.map(id => {
            const row = document.createElement('li');
            jobs.append(row);
            return { id, row };
        });
        async function next() {
            while (!group.signal.aborted && queue.length) {
                const { id, row } = queue.shift();
                await show(id, row, group);
            }
        }
        await Promise.all([next(), next()]);
        if (!group.signal.aborted) {
            notice.hidden = true;
            showUnavailable();
        }
    }

    window.addEventListener('hashchange', load);
    load();
})();
