(() => {
    const notice = document.getElementById('notice');
    const jobs = document.getElementById('jobs');
    const browse = document.querySelector('.legal-link');
    const preview = 'https://api2.producer-producer.com/jobs/';
    // The primary host is still the canonical URL on older preview pages.
    const previous = 'https://api.producer-producer.com/jobs/';
    const details = 'https://api2.producer-producer.com/v1/opportunities/';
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

    function readPublic(url, signal) {
        return fetch(url, {
            credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', signal,
        });
    }

    function timestamp(value) {
        if (typeof value !== 'string') return NaN;
        // The detail API stores UTC, including older timestamps without a zone.
        const noZone = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value);
        return Date.parse(noZone ? value + 'Z' : value);
    }

    async function publicDetail(id, signal) {
        const response = await readPublic(details + id, signal);
        if (response.status === 404) return undefined;
        if ([500, 502, 503, 504].includes(response.status)) throw new PreviewUnavailable();
        if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json')) throw Error();
        const job = await response.json();
        if (job?.id !== Number(id) || typeof job.is_active !== 'boolean' || typeof job.filter_status !== 'string') throw Error();
        if (!job.is_active || !['pass', 'exception'].includes(job.filter_status)) return null;
        const withdrawal = id === '55480'
            ? ['https://job-boards.greenhouse.io/nflcareers/jobs/5503765008', '2026-12-28T20:34:23.832Z']
            : id === '50610' ? ['https://aenetworks.wd1.myworkdayjobs.com/AE-Careers/job/New-York/Supervising-Producer--Social---Original-Video_R0010949-3', '2026-12-28T23:20:47.364Z'] : null;
        if (withdrawal && job.url === withdrawal[0] && ![job.source_updated_at, job.posted_date, job.employer_verified_at]
            .some(value => timestamp(value) > Date.parse(withdrawal[1]))) return null;
        if (job.closing_at) {
            const end = timestamp(job.closing_at);
            if (!Number.isFinite(end)) throw Error();
            if (end <= Date.now()) return null;
        }
        if (job.closing_date) {
            const end = Date.parse(job.closing_date);
            if (!Number.isFinite(end) || new Date(end).toISOString().slice(0, 10) !== job.closing_date) throw Error();
            if (end + 86400000 <= Date.now()) return null;
        }
        return job;
    }

    // Recover a named job outside the current feed using the same timeout
    // and worker slot as the preview. Never revive a withdrawn posting.
    async function outsideResult(id, signal) {
        const job = await publicDetail(id, signal);
        if (!job) return job;
        const clean = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
        const title = clean(job.title);
        const company = clean(job.company_name);
        if (!title || !clean(job.url)) throw Error();
        const place = job.is_remote === true ? 'Remote' : [clean(job.city), clean(job.state)].filter(Boolean).join(', ');
        return {
            title: company ? title + ' at ' + company : title,
            description: [place, 'Outside search results', 'Check availability'].filter(Boolean).join(' · '),
        };
    }

    async function read(id, signal) {
        const response = await readPublic(preview + id, signal);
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
        if (response.status === 404) return undefined;
        if (title === 'This job is outside the current feed.' && meta('description') === 'Check the listing for availability.') {
            return outsideResult(id, signal);
        }
        const posted = page.content.querySelector('meta[name="producer-producer:posted-date"]')?.content;
        // The preview can lag the confirmed NFL withdrawal. See checkedAvailability in list.js.
        if (id === '55480' && title === 'Cinematographer at National Football League' &&
            (!posted || posted === '2026-12-18')) return null;
        // The old A+E preview lacks a date. A newer detail can confirm a reopening.
        if (id === '50610' && title === 'Supervising Producer, Social & Original Video at A+E Networks' &&
            (!posted || posted === '2026-10-22') && !await publicDetail(id, signal)) return null;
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
                row.textContent = job === undefined ? 'This job is no longer on the board.' : 'This job is no longer available.';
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
