(() => {
    const edition = document.getElementById('edition');
    const expired = document.getElementById('expired');
    const share = document.getElementById('share');
    const status = document.getElementById('status');
    const checked = Date.parse(edition.dataset.checked);
    const limit = checked + 48 * 60 * 60 * 1000;
    const url = document.querySelector('link[rel="canonical"]').href;
    const canShare = navigator.share || navigator.clipboard?.writeText;
    let timer;

    // This is a dated selection of verified applications. Never carry the
    // snapshot into a later edition or keep a stale link active in an open tab.
    function refresh() {
        clearTimeout(timer);
        const now = Date.now();
        let next = limit;
        for (const article of edition.querySelectorAll('article')) {
            const end = article.dataset.until ? Date.parse(article.dataset.until) : limit;
            article.hidden = !(checked <= now && now < limit && now < end);
            if (!article.hidden) next = Math.min(next, end);
        }
        for (const section of edition.querySelectorAll('section')) {
            section.hidden = !section.querySelector('article:not([hidden])');
        }
        edition.hidden = !edition.querySelector('article:not([hidden])');
        share.hidden = edition.hidden || !canShare;
        expired.hidden = !edition.hidden;
        if (edition.hidden) status.textContent = '';
        else timer = setTimeout(refresh, next - now);
    }

    edition.addEventListener('click', event => {
        const job = event.target.closest('article');
        if (!job) return;
        refresh();
        if (job.hidden) event.preventDefault();
    });
    share.addEventListener('click', async () => {
        refresh();
        if (share.hidden) return;
        status.textContent = '';
        try {
            if (navigator.share) {
                await navigator.share({ title: document.querySelector('h1').textContent.trim(), url });
            } else {
                await navigator.clipboard.writeText(url);
                status.textContent = 'Link copied';
            }
        } catch (error) {
            if (error.name !== 'AbortError') status.textContent = 'Copy this link to share it. ' + url;
        }
    });
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', refresh);
    refresh();
})();
