// Public labels travel with a shared job. No saved city, filters or account
// information belongs in them. Use the same words on a card and its shortlist.
(() => {
    'use strict';

    function clean(value) {
        return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
    }

    function listingEmployer(opp) {
        const parent = clean(opp.company_name);
        // The board can represent several newsrooms. Use its confirmed brand
        // where available, keeping the parent company searchable.
        if (opp.source === 'workday') {
            if (/^warner bros\.? discovery$/i.test(parent) && opp.department === 'CNN') return 'CNN';
            if (/^(?:the walt )?disney(?: company)?$/i.test(parent) && opp.department === 'ESPN') return 'ESPN';
        }
        return parent;
    }

    function sharedJobLabel(opp) {
        const title = clean(opp.title) || 'Media job';
        const employer = listingEmployer(opp);
        const words = text => ' ' + text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
        return employer && !words(title).includes(words(employer))
            ? title + ' at ' + employer : title;
    }

    function officeName(place) {
        // Some boards repeat a country suffix after each office, including
        // remote locations. Preserve the state when removing the country.
        return place.replace(/(?:,\s*(?:US|United States(?: of America)?))+$/i, '')
            .replace(/,\s*District of Columbia$/i, ', DC')
            .replace(/,\s*New York$/i, ', NY')
            .replace(/,\s*California$/i, ', CA')
            .replace(/^Washington\s+D\.?C\.?$/i, 'Washington, DC')
            .replace(/^New York$/i, 'New York, NY')
            .replace(/^Remote,\s*([A-Z]{2})$/i, 'Remote ($1)')
            .replace(/^Remote\s*[-–]\s*USA?$/i, 'Remote (US)');
    }

    function splitPlaces(raw) {
        return raw.split(/;|(?<!,)\s+or\s+(?=[a-z])/i).map(item => item.trim()).filter(Boolean);
    }

    const referenceCache = new WeakMap();

    function publicWorkdayReference(opp) {
        if (opp.source !== 'workday') return '';
        if (!referenceCache.has(opp)) referenceCache.set(opp, referenceInEmployerUrl(opp));
        return referenceCache.get(opp);
    }

    function referenceInEmployerUrl(opp) {
        const id = clean(opp.external_id);
        if (!/^(?:REQ-\d+|R\d{3,})$/i.test(id)) return '';
        let url;
        try { url = new URL(opp.url); } catch { return ''; }
        if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
        const { hostname, pathname } = url;
        if (hostname.endsWith('.myworkdayjobs.com') && pathname.includes('/job/')) {
            const path = pathname.replace(/\/$/, '');
            if (path.endsWith('_' + id) || path.replace(/-\d+$/, '').endsWith('_' + id)) return id;
        }
        if (hostname === 'careers.wbd.com' && pathname.includes('/job/' + id + '/')) return id;
        if (hostname === 'www.foxcareers.com' && pathname.includes('/JobDetail/' + id + '/')) return id;
        return '';
    }

    window.ppJobLabels = Object.freeze({
        listingEmployer, sharedJobLabel, publicWorkdayReference, officeName, splitPlaces,
    });
})();
