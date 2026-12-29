(() => {
    const comparisons = document.getElementById('comparisons');
    if (comparisons) {
        const links = Array.from(comparisons.querySelectorAll('[data-checked]'));
        let timer;

        // The dated comparisons expire with their employer checks, even in a restored tab.
        function refresh() {
            clearTimeout(timer);
            const now = Date.now();
            let next = Infinity;
            for (const link of links) {
                const start = Date.parse(link.dataset.checked);
                const end = start + 48 * 60 * 60 * 1000;
                link.hidden = !(start <= now && now < end);
                if (now < start) next = Math.min(next, start);
                else if (now < end) next = Math.min(next, end);
            }
            comparisons.hidden = !comparisons.querySelector('a:not([hidden])');
            if (Number.isFinite(next)) timer = setTimeout(refresh, Math.min(2147483647, next - now));
        }

        comparisons.addEventListener('click', event => {
            const link = event.target.closest('a');
            if (!link) return;
            refresh();
            if (link.hidden) event.preventDefault();
        });
        window.addEventListener('pageshow', refresh);
        document.addEventListener('visibilitychange', refresh);
        refresh();
    }

    const share = document.getElementById('share');
    const status = document.getElementById('status');
    const url = document.querySelector('link[rel="canonical"]').href;
    share.hidden = !(navigator.share || navigator.clipboard?.writeText);
    share.addEventListener('click', async () => {
        status.textContent = '';
        try {
            if (navigator.share) {
                await navigator.share({ title: document.querySelector('h1').textContent, url });
            } else {
                await navigator.clipboard.writeText(url);
                status.textContent = 'Link copied';
            }
        } catch (error) {
            if (error.name !== 'AbortError') status.textContent = 'Copy this link to share it. ' + url;
        }
    });
})();
