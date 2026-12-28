(() => {
    const notice = document.getElementById('notice');
    const jobs = document.getElementById('jobs');
    const preview = 'https://api2.producer-producer.com/jobs/';
    // The primary host is still the canonical URL on older preview pages.
    const previous = 'https://api.producer-producer.com/jobs/';
    let active;

    function selection() {
        const fragment = location.hash;
        if (!/^#jobs=[1-9]\d{0,9}(?:,[1-9]\d{0,9}){1,4}$/.test(fragment)) return [];
        const ids = fragment.slice(6).split(',');
        return new Set(ids).size === ids.length && ids.every(id => Number(id) <= 2147483647) ? ids : [];
    }

    async function read(id, signal) {
        const response = await fetch(preview + id, {
            credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal,
        });
        if ((!response.ok && response.status !== 404) ||
            !response.headers.get('content-type')?.startsWith('text/html')) throw Error();
        // Only the public preview's two text fields are displayed. Never insert a remote document.
        const page = document.createElement('template');
        page.innerHTML = await response.text();
        const meta = name => page.content.querySelector('meta[property="og:' + name + '"]')?.content;
        const title = meta('title');
        const canonical = meta('url');
        if ((canonical !== preview + id && canonical !== previous + id) ||
            meta('site_name') !== 'Producer-Producer' || !title) throw Error();
        if (response.status === 404) return null;
        return { title, description: meta('description') };
    }

    async function show(id, row, group) {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        group.signal.addEventListener('abort', cancel, { once: true });
        const timer = setTimeout(cancel, 6500);
        row.textContent = 'Loading job…';
        try {
            const job = await read(id, controller.signal);
            if (group.signal.aborted) return;
            if (!job) {
                row.textContent = 'This job is no longer available.';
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
        } catch {
            if (group.signal.aborted) return;
            const retry = document.createElement('button');
            retry.type = 'button';
            retry.textContent = 'Retry';
            retry.setAttribute('aria-label', 'Retry job ' + id);
            retry.onclick = () => show(id, row, group);
            row.textContent = 'Could not load this job. ';
            row.append(retry);
        } finally {
            clearTimeout(timer);
            group.signal.removeEventListener('abort', cancel);
        }
    }

    async function load() {
        active?.abort();
        const group = active = new AbortController();
        const ids = selection();
        jobs.replaceChildren();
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
        if (!group.signal.aborted) notice.hidden = true;
    }

    window.addEventListener('hashchange', load);
    load();
})();
