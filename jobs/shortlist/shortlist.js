(() => {
    const notice = document.getElementById('notice');
    const jobs = document.getElementById('jobs');
    const browse = document.querySelector('.legal-link');
    const preview = 'https://api2.producer-producer.com/jobs/';
    // The primary host is still the canonical URL on older preview pages.
    const previous = 'https://api.producer-producer.com/jobs/';
    const details = 'https://api2.producer-producer.com/v1/opportunities/';
    const dates = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    const linkProof = Symbol('employer posting update');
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
        if (window.ppAvailability?.withdrawn(job, timestamp)) return null;
        const receipt = window.ppAvailability?.applicationUpdate?.(job, timestamp);
        if (receipt) return { [linkProof]: receipt };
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

    function clean(value) {
        return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
    }

    function outsidePlace(job) {
        const raw = clean(job.location_raw);
        const town = clean(job.city).replace(/^US\s*-\s*/i, '');
        let region = clean(job.state);
        if (/^new york$/i.test(region)) region = 'NY';
        if (region.toLowerCase() === town.toLowerCase()) region = '';
        const city = [town, region].filter(Boolean).join(', ');
        const arrangement = window.ppAvailability?.employerWorkplace?.(job, timestamp);
        if (arrangement && city) return city + (arrangement === 'hybrid' ? ' · Hybrid' : ' · Confirm work arrangement');
        const remote = job.is_remote === true;
        const us = job.country === 'US';
        const { splitPlaces, officeName } = window.ppJobLabels;
        const parts = splitPlaces(raw);
        const office = text => us ? officeName(text.replace(/^New York City$/i, 'New York')) : text;
        const offices = [...new Set(parts.map(office))];
        // Only use words from the employer's text to retain explicit conditions.
        // The detail response is untrusted and is never interpreted as HTML.
        const text = clean(job.description_cleaned || job.description).slice(0, 120000)
            .replace(/(?:&lt;[^&]{0,160}&gt;|<[^>]{0,160}>|&(?:amp;)?nbsp;)/gi, ' ').replace(/\s+/g, ' ');
        if (!remote) {
            if (offices.length === 1 && city && /Monthly travel will be required for candidates based outside (?:of )?New York\b/i.test(text)
                && /New York metro area are preferred/i.test(text) && /^New York City$/i.test(city)) {
                return city + ' preferred · Monthly travel required if based outside New York';
            }
            if (offices.length === 2) {
                const preferred = text.match(/This position is based out of ([a-z .,'-]{2,44}) \(preference\) or ([a-z .,'-]{2,44})\./i)
                    || text.match(/We have a preference for candidates who will work in ([a-z .,'-]{2,44}), with a secondary preference for ([a-z .,'-]{2,44})\./i);
                if (preferred && preferred.slice(1).map(office).every(name => offices.includes(name))) {
                    return offices.map(name => name === office(preferred[1]) ? name + ' (preferred)' : name).join(' · ');
                }
                const limit = text.match(/working out of our (?:LA|Los Angeles) office for the ([a-z &-]{2,45}) role only\./i);
                if (limit && offices.includes('Los Angeles, CA')) {
                    return offices.map(name => name === 'Los Angeles, CA' ? name + ' (' + limit[1] + ' only)' : name).join(' · ');
                }
            }
            return offices.length > 1 ? offices.join(' · ') : city || raw;
        }
        if (us && /(?:^|\bLocation:\s*)Remote in Approved States\b/i.test(text)) return 'Remote · Approved US states';
        if (us && /\bmust live in a state where [^!?]{1,70} has a registered entity\./i.test(text)) return 'Remote · Eligible US states';
        if (us && /\bmay choose to work on a remote basis from a location that [^.!?]{1,50} approves\./i.test(text)) {
            return 'Remote · Approved US locations';
        }
        const roots = text.match(/Candidates should be deeply rooted in the ([a-z ]{2,30} or [a-z ]{2,30})\./i);
        if (us && roots && offices.includes('Remote (US)')) return 'Remote (US) · ' + roots[1] + ' roots preferred';
        // Keep the explicit remote location even if the primary city is empty.
        if (/^[A-Z]{2}$/.test(job.state) && !job.city && (/^Remote Worker Location, /i.test(raw) || (us && /^(?:Remote)?$/i.test(raw)))) {
            return 'Remote (' + job.state + ')';
        }
        if (job.country === 'Canada' && offices.length === 2 && offices.every(name => /, Canada$/i.test(name))) {
            return 'Remote · ' + offices.map(name => name.replace(/, Canada$/i, '')).join(' or ');
        }
        if (offices.length > 1) {
            return offices.some(name => /\bremote\b/i.test(name)) ? offices.join(' · ') : ['Remote', ...offices].join(' · ');
        }
        if (!city && region && /^[A-Za-z ]+\s*-\s*Remote\b/i.test(raw)) {
            return raw.replace(/,\s*United States(?: of America)?$/i, '').replace(/\s*-\s*/, ' · ');
        }
        if (/^Remote \([A-Z]{2}\)$/i.test(offices[0])) return offices[0];
        if (city && /\bremote\b/i.test(raw)) return city + ' · Remote';
        const national = /^(?:remote(?:\s*[-,]?\s+(?:us|usa|united states(?: of america)?))?|(?:us\s*-\s*)?(?:us|usa|united states(?: of america)?))?$/i;
        if (us && national.test(raw)) return 'Remote (US)';
        if (!city && raw) return /\bremote\b/i.test(raw) ? offices[0] : 'Remote · ' + offices[0];
        return city ? city + ' · Remote' : 'Remote';
    }

    // Recover a named job outside the current feed using the same timeout
    // and worker slot as the preview. Never revive a withdrawn posting.
    async function outsideResult(id, signal) {
        const job = await publicDetail(id, signal);
        if (!job || job[linkProof]) return job;
        if (!clean(job.title) || !clean(job.url)) throw Error();
        const { sharedJobLabel, publicWorkdayReference } = window.ppJobLabels;
        const place = outsidePlace(job);
        const extra = 'Outside search results · Check availability';
        const reference = publicWorkdayReference(job);
        return {
            title: sharedJobLabel(job),
            description: [place, extra].filter(Boolean).join(' · '),
            // Employers can put the same two offices in either order.
            offices: place.split(' · ').sort().join(' · '),
            alternate: reference ? [place, reference, extra].filter(Boolean).join(' · ') : '',
        };
    }

    async function read(id, signal) {
        // A preview, including a 404, cannot prove the status of the
        // employer's new edition. Read the public record once in its place.
        if (window.ppAvailability?.checkApplicationPreview?.(id)) return outsideResult(id, signal);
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
        if (window.ppAvailability?.checkWorkplacePreview?.(id, title)) {
            const job = await publicDetail(id, signal);
            if (!job) return job;
            return { title: window.ppJobLabels.sharedJobLabel(job), description:
                [outsidePlace(job), postingLabel(job.posted_date)].filter(Boolean).join(' · ') };
        }
        if (window.ppAvailability?.needsDetail(id, title, posted) && !await publicDetail(id, signal)) return null;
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

    const fallbackLabels = new WeakMap();

    // Wait for a matching caption before displaying a public requisition.
    // Arrival order, a retry or an earlier shortlist must not determine it.
    function distinguishOpenings() {
        const visible = Array.from(jobs.children, row => fallbackLabels.get(row)).filter(Boolean);
        for (const info of visible) {
            const duplicate = info.alternate && visible.some(other =>
                other !== info && info.title === other.title && info.offices === other.offices);
            const summary = duplicate ? info.alternate : info.description;
            if (info.element.textContent !== summary) info.element.textContent = summary;
        }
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
        if (fallbackLabels.delete(row)) distinguishOpenings();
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
            const receipt = job[linkProof];
            if (receipt && !receipt.replacement) {
                row.textContent = receipt.title + ' · Link unavailable';
                return;
            }
            if (receipt && selection().includes(String(receipt.replacement))) {
                row.textContent = receipt.title + ' · Reposted as ' + receipt.currentTitle + ' in this list';
                return;
            }
            const link = document.createElement('a');
            link.href = '/?job=' + (receipt?.replacement || id);
            link.textContent = receipt ? 'Reposted · View ' + receipt.currentTitle : job.title;
            row.replaceChildren(link);
            if (job.description) {
                const detail = document.createElement('p');
                detail.textContent = job.description;
                row.append(detail);
                // Active preview summaries already contain the board’s own context.
                if ('offices' in job) {
                    fallbackLabels.set(row, { ...job, element: detail });
                    distinguishOpenings();
                }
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
