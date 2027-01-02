(function () {
    'use strict';

    const { listingEmployer, sharedJobLabel, publicWorkdayReference, officeName, splitPlaces } = window.ppJobLabels;
    const DEFAULT_MIN_SCORE = 0;
    const BOARD_TITLE = document.title;
    const linkProof = Symbol('employer posting update');
    const PAGE_SIZE = 100;
    const MAX_PAGES = 50;
    const CATEGORIES = ['all', 'producer', 'news', 'podcast', 'video', 'social'];
    const SORTS = ['recommended', 'score', 'newest', 'posted', 'pay'];
    const LOCATIONS = ['local', 'remote', 'extended'];
    const STATUS_FILTERS = [
        { key: 'all', label: 'All Jobs' },
        { key: 'saved', label: 'Saved', store: 'savedIds', status: 'todo' },
        { key: 'applied', label: 'Applied', store: 'appliedIds', status: 'applied' },
        { key: 'passed', label: 'Passed', store: 'passedIds', status: 'ignored' },
    ];

    const CATEGORY_LABELS = {
        all: 'All',
        producer: 'Producer',
        news: 'News',
        podcast: 'Podcast',
        video: 'Video',
        social: 'Social',
    };

    const state = {
        minScore: DEFAULT_MIN_SCORE,
        category: 'all',
        search: '',
        sort: 'recommended',
        locationScope: 'local',
        workCity: '',
        extraJobs: null,
        includeOlder: false,
        payListed: false,
        olderJobs: null,
        statusFilter: 'all',
        listings: [],
        sharedId: null,
        sharedJob: null,
        userConfig: null,
        savedIds: new Set(),
        passedIds: new Set(),
        appliedIds: new Set(),
        isMobile: window.matchMedia('(max-width: 767px)').matches,
    };

    const statusKeys = STATUS_FILTERS.map(filter => filter.store).filter(Boolean);
    function currentStatusFilter() {
        return STATUS_FILTERS.find(filter => filter.key === state.statusFilter);
    }

    var activeAccount;
    var statusWrites = new Map();
    var statusRevision = 0;
    let digestLoadRevision = 0;
    var accountStatusFailed = false;
    var searchTimer = null;
    var overlayOpener = null;
    const descriptionCache = new WeakMap();
    const searchCache = new WeakMap();
    const searchTextCache = new WeakMap();
    const excerptLines = new WeakMap();
    let searchExcerpts = new WeakMap();
    const postingNotesCache = new WeakMap();
    const payNotesCache = new WeakMap();
    const categoryCache = new WeakMap();
    var listingLoadGeneration = 0;
    var loadingListings = true;
    var listingLoadFailed = false;
    var showingListingError = false;
    var locationLoadGeneration = 0;
    const loadingExtras = new Set();
    const pendingExtraPages = new Map();
    const failedExtras = new Set();
    const guestHistory = new Map();
    var guestHistoryGeneration = 0;
    var loadingGuestHistory = false;
    var guestHistoryIncomplete = false;
    var undoTimer = null;
    var pendingUndo = null;

    const $id = (id) => document.getElementById(id);

    const els = {
        thresholdForm: $id('threshold-form'),
        minScoreInput: $id('min-score'),
        scoreValue: $id('score-value'),
        categoryChips: $id('category-chips'),
        statusChips: $id('status-chips'),
        statusFilterGroup: $id('status-filter-group'),
        refreshBtn: $id('refresh-btn'),
        siteIntro: $id('site-intro'),
        resultsCaption: $id('results-caption'),
        errorBanner: $id('error-banner'),
        summaryTotal: $id('summary-total'),
        summaryCompanies: $id('summary-companies'),
        summaryNew: $id('summary-new'),
        summary7d: $id('summary-7d'),
        companyList: $id('company-list'),
        companyTrack: $id('company-track'),
        skeletonList: $id('skeleton-list'),
        digestPreferences: $id('digest-preferences'),
        digestPreferencesCopy: $id('digest-preferences-copy'),
        digestPreferencesToggle: $id('digest-preferences-toggle'),
        digestPreferencesStatus: $id('digest-preferences-status'),
        digestScoreForm: $id('digest-score-form'),
        digestScore: $id('digest-score'),
        digestScoreSave: $id('digest-score-save'),
    };

    function isAuthenticated() {
        return Boolean(window.api && window.api.isAuthenticated && window.api.isAuthenticated());
    }

    function getMobileDigestBtn() {
        return document.getElementById('m-digest-btn');
    }

    function showGuestAlerts() {
        const button = getMobileDigestBtn();
        if (!button) return;
        button.textContent = 'Alerts';
        button.setAttribute('aria-label', 'Email alerts');
        button.classList.remove('is-hidden');
        button.disabled = false;
    }

    function accountKey() {
        if (!isAuthenticated()) return null;
        const user = window.api.getCurrentUser();
        return String(user.id || user.email);
    }

    function cityStorageKey() {
        if (activeAccount === null) return 'pp_guest_city';
        const id = window.api?.getCurrentUser()?.id;
        return id ? 'pp_city_' + id : null;
    }

    let lastCityPreferences;
    function cityPreferences() {
        const locations = state.userConfig?.locations;
        const device = state.workCity;
        if (lastCityPreferences?.device === device && lastCityPreferences.locations === locations) {
            return lastCityPreferences;
        }
        // A region or remote preference does not make every city in it familiar.
        const saved = new Map();
        for (const value of Array.isArray(locations) ? locations : []) {
            if (typeof value !== 'string') continue;
            for (const city of splitPlaces(value)) {
                if (/^(?:usa|united states(?: of america)?|canada|remote\b.*|hybrid)$/i.test(city)) continue;
                if (/^[a-z]{2}$/i.test(city) && !/^(?:dc|sf)$/i.test(city)) continue;
                const key = cityKey(officeName(city));
                if (!saved.has(key)) saved.set(key, city);
            }
        }
        const cities = new Map();
        if (device.trim()) cities.set(cityKey(officeName(device.trim())), device.trim());
        for (const [key, city] of saved) {
            if (!cities.has(key)) cities.set(key, city);
        }
        lastCityPreferences = {
            device, locations, saved: [...saved.values()], cities: [...cities.values()], keys: new Set(cities.keys()),
        };
        return lastCityPreferences;
    }

    function familiarCities() {
        const { keys } = cityPreferences();
        if (!keys.size && state.statusFilter === 'all' && state.locationScope === 'local') {
            return new Set(['new york']);
        }
        return keys;
    }

    function syncCityButtons() {
        const { saved, cities } = cityPreferences();
        const account = $id('account-cities');
        account.hidden = !saved.length;
        account.textContent = saved.length ? 'From your profile · ' + saved.join(' · ') : '';
        $id('city-title').textContent = cities.length > 1 ? 'My cities' : 'My city';
        $id('city-form').querySelector('.city-clear').textContent = saved.length ? 'Clear device city' : 'Use default';
        document.querySelectorAll('.city-settings').forEach(button => {
            button.textContent = cities.length > 1 ? 'My cities · ' + cities.length :
                cities.length ? 'My city · ' + cities[0] : 'Set my city';
            button.title = cities.length > 1 ? cities.join(' · ') : '';
        });
    }

    function showCitySettings() {
        const dialog = $id('city-dialog');
        const field = $id('work-city');
        field.value = state.workCity;
        updateCitySearch();
        const { saved } = cityPreferences();
        field.placeholder = saved.length === 1 ? saved[0] : 'City, state';
        // Keep the same literal labels as the original datalist. A full address can
        // survive getLocation even when the source's city column is blank.
        const cities = new Set();
        for (const job of availableListings()) {
            if (job.is_remote) continue;
            const site = getLocation(job);
            if (site) site.split(' · ').filter(place => place !== 'Hybrid').forEach(place => cities.add(place));
        }
        cityOptions = [...cities].sort().map(place => ({ place, key: cityWords(place) }));
        $id('show-cities').hidden = !cityOptions.length;
        hideCityOptions();
        dialog.showModal();
        field.focus();
        field.select();
    }

    let cityOptions = [];

    function cityWords(text) {
        return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
            .replace(/[.’']/g, '').replace(/[,\s]+/g, ' ').trim();
    }

    function hideCityOptions() {
        const field = $id('work-city');
        field.removeAttribute('aria-activedescendant');
        field.setAttribute('aria-expanded', 'false');
        $id('show-cities').setAttribute('aria-expanded', 'false');
        $id('city-options').hidden = true;
        $id('city-options').replaceChildren();
    }

    function clearActiveCity() {
        $id('city-options').querySelector('[aria-selected="true"]')?.setAttribute('aria-selected', 'false');
        $id('work-city').removeAttribute('aria-activedescendant');
    }

    function resetCityDraft() {
        hideCityOptions();
        cityOptions = [];
        const field = $id('work-city');
        field.value = '';
        field.placeholder = 'City, state';
        updateCitySearch();
    }

    function showCityOptions(all = false) {
        const field = $id('work-city');
        const options = $id('city-options');
        const words = cityWords(field.value);
        const matches = all ? cityOptions : cityOptions.filter(city => city.key.includes(words));
        hideCityOptions();
        if (!matches.length || (!all && (!words || matches.length === 1 && matches[0].place === field.value.trim()))) return;
        options.replaceChildren(...matches.map(({ place }, i) => {
            const choice = document.createElement('li');
            choice.id = 'city-option-' + i;
            choice.textContent = place;
            choice.setAttribute('role', 'option');
            choice.setAttribute('aria-selected', 'false');
            return choice;
        }));
        options.hidden = false;
        options.scrollTop = 0;
        field.setAttribute('aria-expanded', 'true');
        $id('show-cities').setAttribute('aria-expanded', 'true');
    }

    function useCityOption(option) {
        const field = $id('work-city');
        field.value = option.textContent;
        hideCityOptions();
        updateCitySearch();
        field.focus({ preventScroll: true });
        field.setSelectionRange(field.value.length, field.value.length);
    }

    function chooseCityKey(event) {
        if (event.isComposing || event.keyCode === 229) return;
        const options = $id('city-options');
        const current = options.querySelector('[aria-selected="true"]');
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (options.hidden) showCityOptions(true);
            const next = event.key === 'ArrowDown'
                ? current?.nextElementSibling || options.firstElementChild
                : current?.previousElementSibling || options.lastElementChild;
            if (!next) return;
            current?.setAttribute('aria-selected', 'false');
            next.setAttribute('aria-selected', 'true');
            event.currentTarget.setAttribute('aria-activedescendant', next.id);
            next.scrollIntoView({ block: 'nearest' });
        } else if (event.key === 'Enter' && current) {
            event.preventDefault();
            useCityOption(current);
        } else if (event.key === 'Escape' && !options.hidden) {
            event.preventDefault();
            hideCityOptions();
        } else if (event.key === 'Tab') {
            hideCityOptions();
        } else if (current && ['Home', 'End', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
            clearActiveCity();
        }
    }

    function updateCitySearch() {
        const field = $id('work-city');
        const city = field.value.trim();
        // A programmatic choice can exceed maxlength. Never save a truncated office.
        field.setCustomValidity(city.length > field.maxLength ? 'Use ' + field.maxLength + ' characters or fewer for your city.' : '');
        const button = $id('city-search');
        // A preference alone must never enter the public URL. Offer this
        // separate action only for an explicit city and an empty search.
        button.hidden = !city || !field.validity.valid || state.sharedId || state.statusFilter !== 'all' || Boolean(state.search.trim());
        button.setAttribute('aria-label', 'Find jobs in ' + city);
    }

    function searchCity() {
        const city = $id('work-city').value.trim();
        if (!city || state.sharedId || state.statusFilter !== 'all' || state.search.trim()) return;
        $id('city-dialog').close();
        if ($id('m-filter-dialog').open) $id('m-filter-dialog').close();
        state.search = city;
        changeLocationScope('extended');
        $id(state.isMobile ? 'mobile-browse' : 'desktop-browse')
            ?.querySelector('.listing-search')?.focus({ preventScroll: true });
    }

    function setWorkCity(value) {
        state.workCity = value.trim().slice(0, 60);
        const key = cityStorageKey();
        if (key) {
            try {
                if (state.workCity) localStorage.setItem(key, state.workCity);
                else localStorage.removeItem(key);
            } catch {}
        }
        syncCityButtons();
        $id('city-dialog').close();
        renderListings();
    }

    function changeAccount() {
        const account = accountKey();
        if (account === activeAccount) return false;
        if ($id('share-jobs')?.open) $id('share-jobs').close();
        if ($id('city-dialog')?.open) {
            $id('city-dialog').close();
            resetCityDraft();
        }
        closeOverlay();
        pendingExtraPages.clear();
        if (activeAccount !== undefined) reader?.clear();
        activeAccount = account;
        accountStatusFailed = false;
        state.userConfig = null;
        state.workCity = '';
        const key = cityStorageKey();
        if (key) {
            try { state.workCity = (localStorage.getItem(key) || '').slice(0, 60); } catch {}
        }
        syncCityButtons();
        resetGuestHistory();
        statusRevision++;
        statusWrites.clear();
        hideUndoToast();
        statusKeys.forEach(function(key) {
            state[key].clear();
            if (account !== null) return;
            try { state[key] = guestIds(key); } catch {}
        });
        return true;
    }

    async function refreshAccountStatuses() {
        if (activeAccount === null) return;
        const revision = ++statusRevision;
        try {
            await Promise.all(statusWrites.values());
            if (revision !== statusRevision) return;
            const statuses = await window.api.getOpportunityStatuses();
            if (revision !== statusRevision || activeAccount !== accountKey()) return;
            accountStatusFailed = false;
            statusKeys.forEach(key => state[key].clear());
            Object.entries(statuses).forEach(([id, status]) => setLocalStatus(Number(id), status));
            if (state.sharedJob) {
                // Keep the current card, focus and scroll position during an account refresh.
                const card = document.querySelector('.pp-card');
                if (card) updateCardState(card, statusFromSnapshot(statusSnapshot(state.sharedJob.id)));
                updateListingError();
            } else {
                renderListings();
            }
            updateMobileCounts();
        } catch (error) {
            if (revision !== statusRevision) return;
            accountStatusFailed = true;
            updateListingError();
        }
    }

    let guestStorageFailed = false;
    let guestStorageChanged = false;

    function guestIds(key) {
        const value = localStorage.getItem('pp_guest_' + key);
        if (!value) return new Set();
        let raw;
        try { raw = JSON.parse(value); } catch { return new Set(); }
        if (!Array.isArray(raw)) return new Set();
        return new Set(raw.filter(id => Number.isSafeInteger(id) && id > 0));
    }

    function refreshGuestStatuses() {
        if (activeAccount !== null || guestStorageFailed || accountKey() !== null) return;
        const changed = new Set();
        for (const key of statusKeys) {
            let latest;
            try { latest = guestIds(key); } catch { continue; }
            if (latest.size === state[key].size && [...latest].every(id => state[key].has(id))) continue;
            state[key] = latest;
            changed.add(key);
        }
        if (!changed.size) return;
        if (pendingUndo && statusFromSnapshot(statusSnapshot(pendingUndo.opp.id)) !== pendingUndo.status) hideUndoToast();
        updateMobileCounts();
        const overlayAction = $id('m-overlay')?.open && $id('m-overlay').querySelector('.m-overlay-applied');
        if (overlayAction) {
            const id = Number(overlayAction.dataset.opportunityId);
            updateStatusButton(overlayAction, statusFromSnapshot(statusSnapshot(id)));
        }
        if (state.statusFilter !== 'all') {
            if (!changed.has(currentStatusFilter().store) || loadingListings) return;
            loadGuestHistory();
            renderListings();
        } else if (changed.has('passedIds') && !state.sharedId) {
            renderListings();
        } else {
            const feed = state.isMobile ? $id('m-feed') : els.companyList;
            feed?.querySelectorAll('.pp-card-wrap').forEach(wrap => {
                const card = wrap.querySelector('.pp-card');
                if (card) updateCardState(card, statusFromSnapshot(statusSnapshot(Number(wrap.dataset.opportunityId))));
            });
        }
    }

    function saveStatusSets(id) {
        if (activeAccount !== null) return;
        // Another shared job may have changed this device's history since this page opened.
        // Apply only the requested change to the latest saved set for each status.
        statusKeys.forEach(function(key) {
            try {
                const storageKey = 'pp_guest_' + key;
                const latest = guestIds(key);
                if (latest.has(id) === state[key].has(id)) return;
                if (state[key].has(id)) latest.add(id);
                else latest.delete(id);
                localStorage.setItem(storageKey, JSON.stringify(Array.from(latest)));
            } catch { guestStorageFailed = true; }
        });
    }

    function setLocalStatus(id, status) {
        restoreStatusSnapshot(id, {
            saved: status === 'todo',
            passed: status === 'ignored',
            applied: status === 'applied',
        });
    }

    function statusSnapshot(id) {
        return {
            saved: state.savedIds.has(id),
            applied: state.appliedIds.has(id),
            passed: state.passedIds.has(id),
        };
    }

    function restoreStatusSnapshot(id, snapshot) {
        state.savedIds[snapshot.saved ? 'add' : 'delete'](id);
        state.appliedIds[snapshot.applied ? 'add' : 'delete'](id);
        state.passedIds[snapshot.passed ? 'add' : 'delete'](id);
    }

    function statusFromSnapshot(snapshot) {
        if (snapshot.applied) return 'applied';
        if (snapshot.saved) return 'todo';
        if (snapshot.passed) return 'ignored';
        return null;
    }

    function statusLabel(status) {
        if (status === 'todo') return 'Saved';
        if (status === 'applied') return 'Applied';
        if (status === 'ignored') return 'Passed';
        return 'Removed from list';
    }

    function hideUndoToast() {
        var toast = document.getElementById('undo-toast');
        if (toast) toast.classList.add('is-hidden');
        $id('m-feed')?.style.removeProperty('margin-bottom');
        pendingUndo = null;
        if (undoTimer) {
            clearTimeout(undoTimer);
            undoTimer = null;
        }
    }

    function showUndoToast(opp, status, prev, btn) {
        var toast = document.getElementById('undo-toast');
        var text = document.getElementById('undo-toast-text');
        if (!toast || !text) return;

        pendingUndo = { opp, prev, status };
        const scope = guestStorageFailed ? ' in this tab only' : ' on this device';
        text.textContent = statusLabel(status) + (activeAccount === null ? scope : '') +
            ' — ' + (opp.title || 'Untitled role');
        toast.classList.remove('is-hidden');

        // Leave the feed scrollable above Undo, including for keyboard focus.
        if (state.isMobile) {
            const feed = $id('m-feed');
            const inset = toast.offsetHeight + parseFloat(getComputedStyle(toast).bottom) + 6;
            feed.style.marginBottom = inset + 'px';
            // With large text the header can scroll as well. Make room for
            // the full results pane before bringing the selected action in.
            if (feed.getBoundingClientRect().bottom > toast.getBoundingClientRect().top) {
                feed.parentElement.scrollTop = feed.parentElement.scrollHeight;
            }
            const actions = btn?.closest('.pp-actions');
            const target = actions?.isConnected
                ? (actions.offsetHeight <= feed.clientHeight ? actions : btn)
                : document.activeElement;
            if (feed.contains(target)) target.scrollIntoView({ block: 'nearest' });
        }

        if (undoTimer) clearTimeout(undoTimer);
        undoTimer = setTimeout(hideUndoToast, 8000);
    }

    function undoLastStatusChange() {
        if (pendingUndo) refreshGuestStatuses();
        if (!pendingUndo) {
            hideUndoToast();
            return;
        }

        var undo = pendingUndo;
        var priorStatus = statusFromSnapshot(undo.prev);
        restoreStatusSnapshot(undo.opp.id, undo.prev);
        saveStatusSets(undo.opp.id);
        renderListings();
        updateMobileCounts();
        hideUndoToast();
        focusListing(undo.opp.id);

        persistStatus(undo.opp, priorStatus);
    }

    function persistStatus(opp, status) {
        const account = activeAccount;
        if (account === null) return;
        statusRevision++;
        const prior = statusWrites.get(opp.id) || Promise.resolve();
        const write = prior.then(function() {
            if (account !== activeAccount || account !== accountKey()) return;
            if (status === null) return window.api.clearOpportunityStatus(opp.id);
            return window.api.updateOpportunityStatus(opp.id, status);
        }).catch(function() {
            if (account !== activeAccount || statusWrites.get(opp.id) !== write) return;
            hideUndoToast();
            showError('Your change could not be saved. Please try again.');
            refreshAccountStatuses();
        }).finally(function() {
            if (statusWrites.get(opp.id) === write) statusWrites.delete(opp.id);
        });
        statusWrites.set(opp.id, write);
    }

    function clampScore(value) {
        const num = Number(value);
        if (!Number.isFinite(num)) return DEFAULT_MIN_SCORE;
        return Math.max(0, Math.min(100, Math.round(num)));
    }

    function isValidEmail(email) {
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
    }

    function safeExternalUrl(url) {
        if (!url) return null;
        try {
            var parsed = new URL(String(url));
            if (parsed.username || parsed.password || !['http:', 'https:'].includes(parsed.protocol)) return null;
            if (parsed.protocol === 'http:' && ['boards.greenhouse.io', 'job-boards.greenhouse.io'].includes(parsed.hostname)) {
                parsed.protocol = 'https:';
            }
            return parsed.href;
        } catch (e) {}
        return null;
    }

    function setInlineStatus(el, message, type) {
        if (!el) return;
        el.textContent = message;
        el.className = 'newsletter-status newsletter-status--' + type;
    }

    function getInitialMinScore() {
        const params = new URLSearchParams(window.location.search);
        const fromQuery = params.get('min_score');
        return fromQuery == null ? DEFAULT_MIN_SCORE : clampScore(fromQuery);
    }

    function getInitialCategory() {
        const params = new URLSearchParams(window.location.search);
        const category = String(params.get('category') || 'all').toLowerCase();
        return CATEGORIES.includes(category) ? category : 'all';
    }

    function setBrowseParams(url) {
        const filters = {
            job: state.sharedId,
            min_score: state.minScore || null,
            category: state.category === 'all' ? null : state.category,
            sort: state.sort === 'recommended' ? null : state.sort,
            q: state.search.trim(),
            locations: state.locationScope === 'local' ? null : state.locationScope,
            older: state.includeOlder ? '1' : null,
            pay: state.payListed ? 'listed' : null,
        };
        Object.entries(filters).forEach(([key, value]) => {
            if (value) url.searchParams.set(key, String(value));
            else url.searchParams.delete(key);
        });
    }

    function updateFiltersInUrl(push = false) {
        const url = new URL(window.location.href);
        setBrowseParams(url);
        if (url.href === window.location.href) return;
        if (push) window.history.pushState({ fromSharedJob: true }, '', url);
        else window.history.replaceState(window.history.state, '', url);
    }

    function setScoreControlValue(value) {
        var score = clampScore(value);
        if (els.minScoreInput) {
            els.minScoreInput.value = String(score);
            els.minScoreInput.setAttribute('aria-valuetext', score ? score + ' or higher' : 'All scores');
        }
        if (els.scoreValue) els.scoreValue.textContent = score ? score + '+' : 'All';
        const mobile = $id('m-min-score');
        if (mobile) {
            const custom = mobile.querySelector('[data-custom]');
            if (custom) custom.remove();
            if (!Array.from(mobile.options).some(option => Number(option.value) === score)) {
                const option = new Option(score + '+', String(score));
                option.dataset.custom = 'true';
                mobile.appendChild(option);
            }
            mobile.value = String(score);
        }
        return score;
    }

    function leaveSharedJob(reloadFeed = true) {
        if (!state.sharedId) return;
        const linkStatus = $id('job-link-status');
        if (linkStatus) linkStatus.textContent = '';
        // A delayed response for the shared URL no longer belongs on the board.
        listingLoadGeneration++;
        loadingListings = false;
        setLoading(false);
        state.sharedId = state.sharedJob = state.sharedLinkIssue = null;
        document.title = BOARD_TITLE;
        updateFiltersInUrl(true);
        if (reloadFeed && (!state.listings.length || listingLoadFailed)) {
            loadListings();
            return;
        }
        if (!loadingListings && !listingLoadFailed) loadAdditionalResults();
    }

    function applyBrowseFilters() {
        clearTimeout(searchTimer);
        leaveSharedJob();
        updateFiltersInUrl();
        syncFilterControls();
        renderListings();
        if (state.isMobile) $id('m-feed')?.scrollTo(0, 0);
    }

    function commitMinScore(value) {
        state.minScore = setScoreControlValue(value);
        applyBrowseFilters();
    }

    function changeLocationScope(scope) {
        state.locationScope = scope;
        loadAdditionalResults();
        applyBrowseFilters();
    }

    function toggleOlderPosts() {
        state.includeOlder = !state.includeOlder;
        loadAdditionalResults();
        applyBrowseFilters();
    }

    function toggleListedPay() {
        state.payListed = !state.payListed;
        applyBrowseFilters();
    }

    function resetBrowseFilters(scope) {
        reader?.changedSort();
        state.search = '';
        state.category = 'all';
        state.sort = 'recommended';
        state.locationScope = scope === 'extended' ? scope : 'local';
        state.includeOlder = false;
        state.payListed = false;
        commitMinScore(DEFAULT_MIN_SCORE);
    }

    // A refresh or a search can format hundreds of dates for the same locale.
    const integers = new Intl.NumberFormat('en-US');
    const dates = new Intl.DateTimeFormat('en-US', {
        month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
    });
    const easternDates = new Intl.DateTimeFormat('en-US', {
        month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York',
    });
    const easternTimes = new Intl.DateTimeFormat('en-US', {
        hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York',
    });

    function fmtInteger(value) {
        return integers.format(Number(value || 0));
    }

    function listingTimestamp(value) {
        if (typeof value !== 'string') return NaN;
        // The API stores timestamps in UTC. Older responses can omit the zone.
        const hasNoZone = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(value);
        return Date.parse(hasNoZone ? value + 'Z' : value);
    }

    function fmtDate(value) {
        if (!value) return 'Date unknown';
        const date = new Date(listingTimestamp(value));
        if (Number.isNaN(date.getTime())) return 'Date unknown';
        return dates.format(date);
    }

    function listingDate(opp) {
        if (Number.isFinite(listingTimestamp(opp.posted_date))) return 'Posted ' + fmtDate(opp.posted_date);
        if (Number.isFinite(listingTimestamp(opp.first_seen))) return 'Added ' + fmtDate(opp.first_seen);
        return '';
    }

    function employerDeadline(opp, lines) {
        // Only an explicit employer cutoff qualifies. A reminder, an interview
        // time or competing deadlines should stay in the original posting.
        const posted = listingTimestamp(opp.posted_date);
        if (!Number.isFinite(posted) || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(opp.posted_date) ||
            new Date(posted).toISOString().slice(0, 10) !== opp.posted_date.slice(0, 10)) return '';
        const found = lines.filter(line => /\b(?:application deadline|apply by)\b/i.test(line));
        if (found.length !== 1) return '';
        const match = found[0].match(/^Application deadline:\s*(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),?\s+(January|February|March|April|May|June|July|August|September|October|November|December) ([1-9]|[12]\d|3[01])(st|nd|rd|th)? at (1[0-2]|[1-9]):([0-5]\d)\s*(am|pm) ET\.?$/i);
        if (!match) return '';
        const [, weekday, month, day, suffix, hour, minute, period] = match;
        const ordinal = day.length === 2 && day.startsWith('1') ? 'th' : ['th', 'st', 'nd', 'rd'][day % 10] || 'th';
        if (suffix && suffix.toLowerCase() !== ordinal) return '';
        // Infer the year only for the next matching calendar day within
        // 90 days of publication. This calculation never controls eligibility.
        const months = ['January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'];
        const index = months.findIndex(name => name.toLowerCase() === month.toLowerCase());
        const from = new Date(posted);
        const postedDay = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
        const year = from.getUTCFullYear() + Number(index < from.getUTCMonth());
        const date = new Date(Date.UTC(year, index, Number(day)));
        const calendar = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        if (date.getUTCMonth() !== index || date.getUTCDate() !== Number(day) ||
            calendar[date.getUTCDay()].toLowerCase() !== weekday.toLowerCase() ||
            date.getTime() < postedDay || date.getTime() > postedDay + 90 * 86400000) return '';
        const hours = Number(hour) % 12 + (period.toLowerCase() === 'pm' ? 12 : 0);
        return {
            text: dates.format(date) + ' at ' + hour + ':' + minute + ' ' + period.toUpperCase() + ' ET',
            wallTime: Date.UTC(year, index, Number(day), hours, Number(minute)),
        };
    }

    let easternClock;
    function statedDeadlineLabel(deadline) {
        if (!deadline) return '';
        // Compare local calendar minutes. This is a label only, so changes
        // to the employer's application window never disable the original link.
        easternClock ||= new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric',
            hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
        });
        const local = Object.fromEntries(easternClock.formatToParts(Date.now()).map(part => [part.type, part.value]));
        const now = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
        return (now > deadline.wallTime ? 'Deadline was ' : 'Closes ') + deadline.text;
    }

    function closingLabel(opp, compact = false) {
        if (opp.is_active === false || deadlinePassed(opp)) return '';
        const timed = Boolean(opp.closing_at);
        let value = timed ? opp.closing_at : opp.closing_date;
        if (opp.closing_at == null && opp.closing_date == null) {
            // Prefer the complete statement, including any time and zone.
            // A saved employer date can only supply a missing display label.
            const stated = postingNotes(opp).sourceClosing;
            if (stated) return statedDeadlineLabel(stated);
            value = window.ppAvailability?.employerDay?.(opp, listingTimestamp);
        }
        if (!value || (!timed && !/^\d{4}-\d{2}-\d{2}$/.test(value))) return '';
        const stamp = listingTimestamp(value);
        if (!Number.isFinite(stamp) || (!timed && new Date(stamp).toISOString().slice(0, 10) !== value)) return '';
        const day = (timed ? easternDates : dates).format(stamp);
        const time = timed ? ' at ' + easternTimes.format(stamp) + ' ET' : '';
        // Keep the full date and any stated time in expanded details and shares.
        if (compact && Math.abs(stamp - Date.now()) < 90 * 86400000) return 'Closes ' + day.split(',')[0];
        return 'Closes ' + day + time;
    }

    function updateDate(opp) {
        const updated = listingTimestamp(opp.source_updated_at);
        const posted = listingTimestamp(opp.posted_date);
        if (!Number.isFinite(updated) || updated > Date.now()) return '';
        if (Number.isFinite(posted) && updated - posted < 86400000) return '';
        return 'Updated ' + fmtDate(opp.source_updated_at);
    }

    const nonAnnualRate = /\b(?:hourly|daily|weekly|monthly|per\s+(?:hour|day|week|month|shift|project))\b|\/\s*(?:hr|hour|day|wk|week|mo|month)\b/i;
    const otherCurrency = /\b(?:CAD|EUR|GBP|AUD|INR|JPY|MXN)\b|[£€¥]|(?:CA|C|AU)\$/i;

    // Some archived Workday labels were rebuilt from whole-dollar bounds.
    // Retain the employer's cents only when both amounts and the office agree.
    const preciseQuote = /^[ \t]*(?:annual )?(?:base )?salary(?: range)? *:\s*(?:([a-z][a-z .'-]{1,39}) pay range *: *)?(\$([\d,]+(?:\.\d\d)?) *(?:[-–—]|to) *\$([\d,]+(?:\.\d\d)?)(?: (?:per year|annually))?)\.?[ \t]*$/im;
    function exactArchivedQuote(opp, raw) {
        const low = opp.salary_min, high = opp.salary_max;
        if (opp.source !== 'workday' || opp.country !== 'US' || opp.is_remote !== false || !opp.city || !opp.state ||
            !(low >= 10000 && high > low && high <= 2000000) || raw !== '$' + fmtInteger(low) + ' - $' + fmtInteger(high) ||
            opp.pay_scope || splitPlaces(opp.location_raw || '').length !== 1 ||
            officeName(opp.location_raw.trim()).toLowerCase() !== (opp.city + ', ' + opp.state).toLowerCase()) return '';
        const text = listingDescription(opp);
        if (!/\.\d{2}\b/.test(text) || text.split('$').length !== 3 || otherCurrency.test(text) ||
            nonAnnualRate.test(text) || /Canadian dollars?|Australian dollars?|per (?:episode|shift|week|month)|[¥₹]/i.test(text)) return '';
        const match = text.match(preciseQuote);
        if (!match || (match[1] && match[1].toLowerCase() !== opp.city.toLowerCase())) return '';
        const [, , label, min, max] = match;
        const agrees = (quote, value) => {
            const number = Number(quote.replace(/,/g, ''));
            return Math.round(number) === value &&
                (!quote.includes(',') || number.toLocaleString('en-US', { minimumFractionDigits: quote.includes('.') ? 2 : 0 }) === quote);
        };
        return /\.(?!00)\d\d\b/.test(label) && agrees(min, low) && agrees(max, high) ? label : '';
    }

    // Keep an explicit employer instruction in the details only. The notice
    // isn't a rate and must never count as a quote in filters or sorting.
    function missingPayText(opp) {
        const text = listingDescription(opp);
        if (!/\b(?:human resources|hr)\b/i.test(text) || /[$€£¥]|\b(?:USD|CAD|GBP|EUR|AUD)\b/i.test(text)) {
            return 'Pay not listed';
        }
        const ranges = postingNotes(opp).lines.filter(line => /\b(?:pay|salary|compensation) range\b/i.test(line));
        const notice = /^(?:base )?(?:pay|salary|compensation) range\s*:\s*to be provided by (?:human resources|hr)\.?$/i;
        return ranges.length === 1 && notice.test(ranges[0]) ? 'HR to provide pay range' : 'Pay not listed';
    }

    function listedPay(opp) {
        const raw = String(opp.salary_raw || '').trim();
        if (!raw && !opp.salary_min && !opp.salary_max &&
            /\bpay type\s*:\s*hourly\b/i.test(listingDescription(opp))) {
            return 'Hourly · Rate not listed';
        }
        // Older saved jobs can have a numeric pay block without its heading.
        // Only restore a unit explicitly stated in the employer's description.
        if (/^\$\s*\d{1,3}(?:\.\d{1,2})?\s*[-–—]\s*\$?\d{1,3}(?:\.\d{1,2})?(?:\s+USD)?$/i.test(raw)
            && /\bhourly (?:(?:pay |salary )?range|rate of base pay)\b/i.test(listingDescription(opp))) {
            return raw + ' per hour';
        }
        return exactArchivedQuote(opp, raw) || raw;
    }

    function formatSalary(min, max, salaryRaw) {
        const formatAmount = (amount) => {
            if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) return null;
            return amount >= 1000 ? `$${amount / 1000}k` : `$${amount}`;
        };

        const raw = String(salaryRaw || '').trim();
        if (nonAnnualRate.test(raw) || otherCurrency.test(raw) || /\$[\d,]+\.\d{2}\b/.test(raw)) return raw;
        const minLabel = formatAmount(min);
        const maxLabel = formatAmount(max);

        if ([min, max].some(amount => amount >= 1000 && amount % 100 !== 0)) {
            const full = amount => '$' + fmtInteger(amount);
            if (minLabel && maxLabel) return min === max ? full(min) : full(min) + '–' + full(max);
            if (maxLabel) return 'Up to ' + full(max);
            if (minLabel) return 'From ' + full(min);
        }
        if (minLabel && maxLabel) {
            return minLabel === maxLabel ? minLabel : `${minLabel}–${maxLabel}`;
        }
        if (minLabel) return 'From ' + minLabel;
        if (maxLabel) return 'Up to ' + maxLabel;
        return raw || 'Salary not listed';
    }

    const annualOfficeQuote = /\b(?:hiring|salary|pay|compensation|base pay) range for this (?:position|role|job) in ([a-z][a-z .'-]{1,40}), ([A-Z]{2}) is \$([\d,]+(?:\.\d+)?)\s*(?:[-–—]|to)\s*\$?([\d,]+(?:\.\d+)?)\s*(?:per year|annually|a year)\b/i;

    function payNotes(opp) {
        if (payNotesCache.has(opp)) return payNotesCache.get(opp);
        let scope = opp.pay_scope || '';
        let commission = false;
        let hourBasis = 0;
        if (!scope && opp.salary_min && opp.salary_max) {
            const text = listingDescription(opp).replace(/\s+/g, ' ');
            commission = /\b(?:annual base(?: salary)?|base salary|base pay)\. (?:This (?:position|role) is )?eligible for commission\b/i.test(text);
            // A separate office's rate is useful context, but it is not a quote
            // for this workplace. Match both amounts before attaching a place.
            const local = text.match(annualOfficeQuote);
            if (local && stateCodes.has(local[2].toLowerCase()) &&
                [opp.salary_min, opp.salary_max].every((value, i) => Math.round(Number(local[i + 3].replace(/,/g, ''))) === Number(value))) {
                const state = local[2].toUpperCase();
                const sameOffice = cityKey(opp.city) === cityKey(local[1]) && opp.state?.toUpperCase() === state;
                if (!sameOffice || opp.is_remote || locationChoices(opp.location_raw || '').length) {
                    scope = local[1] + (opp.state?.toUpperCase() === state ? '' : ', ' + state) + ' range';
                } else {
                    // The employer's calculation basis need not be the hours actually scheduled.
                    const basis = text.slice(local.index + local[0].length).match(
                        /^ based on a ([1-9]\d?)[ -]hour work ?week\. The amount of hours scheduled per week may vary based on business needs\.?/i);
                    if (basis && Number(basis[1]) <= 60 && !nonAnnualRate.test(opp.salary_raw || '')) {
                        hourBasis = Number(basis[1]);
                    }
                }
            } else if (/\b(?:compensation|salary|pay) range (?:will |may )?var(?:y|ies) (?:based on|by) location\b/i.test(text)) {
                scope = 'Varies by location';
            }
        }
        const notes = { scope, commission, hourBasis };
        payNotesCache.set(opp, notes);
        return notes;
    }

    // An office quote needs its own annual range. Accept only a complete set
    // of offices, including the exact primary band, from a verified disclosure.
    const officePayCache = new WeakMap();
    function officePay(opp) {
        if (!Array.isArray(opp.office_pay) || opp.is_remote || opp.country !== 'US') return null;
        if (!officePayCache.has(opp)) officePayCache.set(opp, confirmedOfficePay(opp));
        return officePayCache.get(opp);
    }

    function confirmedOfficePay(opp) {
        const offices = locationChoices(opp.location_raw || '').map(cityKey);
        const places = new Set(offices);
        const offers = opp.office_pay;
        const primary = cityKey(opp.city + ', ' + opp.state);
        const amounts = annualBounds(opp, listedPay(opp));
        if (!amounts || otherCurrency.test(listedPay(opp)) || offers.length < 2 || offers.length > 4 ||
            offices.length !== places.size || offers.length !== places.size || !places.has(primary)) return null;
        const result = [];
        for (const offer of offers) {
            if (!offer || typeof offer.city !== 'string' || typeof offer.state !== 'string' ||
                !officeCodes.has(offer.state.toLowerCase())) return null;
            const label = offer.city + ', ' + offer.state;
            const key = cityKey(label);
            const { salary_min: min, salary_max: max } = offer;
            if (!places.delete(key) || !Number.isInteger(min) || !Number.isInteger(max) ||
                min < 10000 || min >= max || max > 2000000) return null;
            if (key === primary && (min !== amounts[0] || max !== amounts[1] ||
                (opp.pay_scope && opp.pay_scope !== label + ' range'))) return null;
            const quote = { key, label, region: offer.state.toLowerCase(), min, max, rate: formatSalary(min, max) + '/yr' };
            if (key === primary) result.unshift(quote);
            else result.push(quote);
        }
        return result;
    }

    function relevantRanges(offers, intent) {
        if (intent.city || intent.region) {
            return offers.filter(o => (!intent.city || o.key === intent.city ||
                o.key === intent.city + ' ' + o.region || (intent.city === 'washington' && o.key === 'washington dc')) &&
                (!intent.region || o.region === intent.region));
        }
        // A preferred city is private. It only affects comparisons on this device.
        const familiar = familiarCities();
        const local = offers.filter(o => familiar.has(o.key));
        return local.length ? local : offers;
    }

    const cardPayCache = new WeakMap();
    function cardPay(opp) {
        if (!cardPayCache.has(opp)) cardPayCache.set(opp, computeCardPay(opp));
        return cardPayCache.get(opp);
    }

    // Keep an explicit pay period even when the dollar range is compacted.
    // A nearby annual bonus or an unrelated office's quote is not evidence.
    function hasAnnualQuote(opp, raw) {
        if (!raw || otherCurrency.test(raw) || nonAnnualRate.test(raw)) return false;
        const bounds = annualBounds(opp, raw);
        if (!bounds) return false;
        if (/(?:\(yearly\)|per year|annually|\/yr)$/i.test(raw)) return true;
        const text = listingDescription(opp).replace(/\s+/g, ' ');
        if (!/\b(?:annual(?:ly)?|per year)\b/i.test(text)) return false;
        const range = /\$(\d[\d,]*(?:\.\d{1,2})?) *(?:[-–—]|to) *\$?(\d[\d,]*(?:\.\d{1,2})?)(?![.,]\d|\w)(?: USD\b)?/gi;
        for (const match of text.matchAll(range)) {
            if (!bounds.every((n, i) =>
                Number(match[i + 1].replace(/,/g, '')) === Number(n))) continue;
            const before = text.slice(Math.max(0, match.index - 100), match.index);
            const after = text.slice(match.index + match[0].length, match.index + match[0].length + 55);
            if (otherCurrency.test(before.slice(-5) + '$') || /\bNZD? ?$/i.test(before) ||
                /^ *(?:CAD|AUD|NZD|EUR|GBP|INR|JPY|MXN)\b/i.test(after)) continue;
            if (/\b(?:bonus|incentive|stipend|commission|equity|benefits?|budget|reimbursement|expenses?)\b[^.!?;]{0,28}$/i.test(before)) continue;
            if (/^ (?:per (?:hour|day|week|month|shift|project)|hourly|weekly|monthly)\b|^\/\s*(?:hr|day|wk|mo)\b/i.test(after)) continue;
            const follows = /^ (?:(?:annually|per year)\b|annual(?: base)?(?=[.,;:]|$| the actual salary\b))/i;
            const precedes = /\b(?:annually|annual (?:base )?(?:salary|pay)(?: hiring)?(?: range)?(?: for this (?:role|position))?(?: is(?: between)?)?:?) $/i;
            if (follows.test(after) || precedes.test(before)) return true;
        }
        return false;
    }

    function computeCardPay(opp) {
        const bands = officePay(opp);
        if (bands) return bands.map(o => o.label + ' ' + o.rate).join(' · ');
        const raw = listedPay(opp);
        let label = formatSalary(opp.salary_min, opp.salary_max, raw);
        // Some contract listings give a dollar amount without saying how often
        // it is paid. Keep the quote and avoid assuming an hourly rate.
        const quoted = raw.match(/^\$(\d{1,3}(?:\.\d{1,2})?)\s*[-–—]\s*\$?(\d{1,3}(?:\.\d{1,2})?)(\s+USD)?$/i);
        if (quoted && !opp.salary_min && !opp.salary_max && !opp.pay_scope) {
            const [first, last, currency] = quoted.slice(1);
            const amount = '$' + first + (Number(first) === Number(last) ? '' : '–$' + last);
            return amount + (currency || '') + ' · Pay period not stated';
        }
        const { duration, project } = postingNotes(opp);
        if ((duration || project) && raw && !nonAnnualRate.test(raw) && !/\b(?:annual|yearly|per year)\b/i.test(label)) {
            const annual = /\b(?:yearly|annual(?:ly)?|per year|per annum)\b|\/yr\b/i.test(raw)
                || /\b(?:annual(?:ized)? (?:base )?(?:salary|pay|compensation)|USD annual(?:ly)?)\b/i.test(listingDescription(opp))
                || /\b(?:hiring|salary|pay) range\b[^.!?]{0,115}\$\d[\d,]+\s+per year\b/i.test(listingDescription(opp));
            if (annual) label += '/yr';
        }
        if (!/\b(?:annual|yearly|per year)\b|\/yr\b/i.test(label) && hasAnnualQuote(opp, raw)) label += '/yr';
        // Keep qualifications with the amount on cards, overlays and shared links.
        const { scope, commission, hourBasis } = payNotes(opp);
        if (scope) return label + ' · ' + scope;
        if (hourBasis) {
            const unit = /\b(?:annual|yearly|per year)\b|\/yr\b/i.test(label) ? '' : '/yr';
            return label + unit + ' · ' + hourBasis + ' hr/week basis';
        }
        return commission ? label + ' · Commission eligible' : label;
    }

    function normalizeDescription(rawDescription) {
        if (!rawDescription) return 'No description available.';

        // DOMParser documents are inert — unlike a detached div's innerHTML,
        // <img onerror> in ATS-supplied HTML can never execute here.
        let text = String(rawDescription).replace(/\bwork l ong days\b/gi, 'work long days');
        // Greenhouse can return an escaped HTML fragment inside the description.
        // Decode at most twice, and only ever insert the resulting text into the page.
        for (let pass = 0; pass < 2; pass++) {
            if (!/<[a-z][^>]*>|&(?:[a-z]+|#\d+);/i.test(text)) break;
            if (pass && !/<[a-z][^>]*>/i.test(text)) break;
            const html = text.replace(/<br\s*\/?>|<\/(?:li|p|div|h[1-6]|tr)>/gi, '\n');
            const doc = new DOMParser().parseFromString(html, 'text/html');
            doc.querySelectorAll('script,style,template').forEach(element => element.remove());
            text = doc.body?.textContent || '';
        }
        const normalized = text
            .replace(/\r\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .replace(/[ \t]{2,}/g, ' ')
            .trim();

        return normalized || 'No description available.';
    }

    function listingDescription(opp) {
        if (!descriptionCache.has(opp)) {
            descriptionCache.set(opp, normalizeDescription(opp.description_cleaned || opp.description));
        }
        return descriptionCache.get(opp);
    }

    function stripLeadingSectionHeading(text) {
        var normalized = String(text || '').replace(/\r\n/g, '\n').trim();
        var lines = normalized.split('\n').map(function(line) { return line.trim(); }).filter(Boolean);

        if (lines.length > 1) {
            var first = lines[0].replace(/[:：-]+$/, '');
            var words = first.split(/\s+/);
            var looksLikeHeading = first.length <= 48
                && words.length <= 6
                && /^[A-Z][A-Za-z&/ ]+$/.test(first);
            if (looksLikeHeading) {
                return lines.slice(1).join(' ').trim();
            }
        }

        return normalized.replace(/\s+/g, ' ');
    }

    function splitDetailLines(value) {
        if (!value) return [];
        return String(value)
            .split(/\n+|•+/)
            .map(stripLeadingSectionHeading)
            .map(function(item) { return item.replace(/^[-*]\s*/, '').trim(); })
            .filter(function(item) { return item.length > 0 && item.length < 220; });
    }

    function getRoleSummaryBullets(opp) {
        // An employer refresh can replace a posting without refreshing the
        // old summary. Prefer the current requirements and duties.
        if (opp.employer_verified_at && listingDescription(opp)) return [];
        var summary = splitDetailLines(opp.ai_summary);
        if (summary.length) return summary.slice(0, 4);

        var requirements = splitDetailLines(opp.requirements);
        if (requirements.length) return requirements.slice(0, 4);

        return [];
    }

    function jobAge(opp) {
        const ref = opp.first_seen;
        if (!ref) return null;
        const timestamp = listingTimestamp(ref);
        if (Number.isNaN(timestamp)) return null;
        return Math.max(0, Math.floor((Date.now() - timestamp) / 86400000));
    }

    function locationChoices(raw) {
        const places = splitPlaces(raw);
        return places.length < 2 ? [] : places.map(officeName);
    }

    const stateNames = {
        alabama: 'al', alaska: 'ak', arizona: 'az', arkansas: 'ar', california: 'ca', colorado: 'co',
        connecticut: 'ct', delaware: 'de', florida: 'fl', georgia: 'ga', hawaii: 'hi', idaho: 'id',
        illinois: 'il', indiana: 'in', iowa: 'ia', kansas: 'ks', kentucky: 'ky', louisiana: 'la',
        maine: 'me', maryland: 'md', massachusetts: 'ma', michigan: 'mi', minnesota: 'mn',
        mississippi: 'ms', missouri: 'mo', montana: 'mt', nebraska: 'ne', nevada: 'nv',
        'new hampshire': 'nh', 'new jersey': 'nj', 'new mexico': 'nm', 'north carolina': 'nc',
        'north dakota': 'nd', ohio: 'oh', oklahoma: 'ok', oregon: 'or', pennsylvania: 'pa',
        'rhode island': 'ri', 'south carolina': 'sc', 'south dakota': 'sd', tennessee: 'tn', texas: 'tx',
        utah: 'ut', vermont: 'vt', virginia: 'va', 'west virginia': 'wv', wisconsin: 'wi', wyoming: 'wy',
    };
    const stateCodes = new Set(Object.values(stateNames));

    // Use the same place names for search and for hiding a familiar office.
    const cityNames = [
        ['new york', /\b(?:(?:nyc|new york(?: city)?)(?: ny| new york)?|ny ny)\b/],
        ['washington dc', /\b(?:washington (?:dc|district of columbia)|dc)\b/],
        ['san francisco', /\b(?:sf|san francisco(?: ca| california)?)\b/],
        ['culver city', /\bculver city(?: ca| california| la)?\b/],
        ['los angeles', /\b(?:los angeles(?: ca| california)?|la)\b/],
        ['chicago', /\bchicago(?: il| illinois)?\b/],
        ['stamford', /\bstamford(?: ct| connecticut)?\b/],
    ];

    function cityKey(place) {
        const text = String(place || '').toLowerCase().replace(/\./g, '').replace(/[,\s]+/g, ' ').trim();
        const known = cityNames.find(([, pattern]) => text.match(pattern)?.[0] === text);
        if (known) return known[0];
        const [city, region] = String(place || '').toLowerCase().split(',').map(value => value.trim());
        return region && Object.hasOwn(stateNames, region) ? city + ' ' + stateNames[region] : text;
    }

    const officeStatement = /\b(?:this|the) (?:job|position|role) is based in ([a-z ]{2,32}) or ([a-z ]{2,32})(?:[.!?]|$)/i;

    function statedOffices(opp) {
        // A state-level remote tag can coexist with a narrower requirement
        // in the actual posting. Do not take city names from company history.
        if (!opp.is_remote || opp.country !== 'US' || !opp.state) return [];
        const choices = opp.city ? locationChoices(opp.location_raw || '') : [];
        if (opp.city && !choices.some(place => /^Remote \([A-Z]{2}\)$/.test(place))) return [];
        const text = listingDescription(opp).replace(/\s+/g, ' ');
        const match = text.match(officeStatement);
        if (!match) return [];
        const places = match.slice(1).map(name => officeName(name.trim().replace(/^New York City$/i, 'New York')));
        const keys = places.map(cityKey);
        if (keys[0] === keys[1] || !keys.every(key => cityNames.some(([city]) => city === key))) return [];
        if (opp.city && !keys.every(key => choices.some(place => cityKey(place) === key))) return [];
        return places;
    }

    const getLocationCache = new WeakMap();
    function getLocation(opp) {
        if (!getLocationCache.has(opp)) getLocationCache.set(opp, computeGetLocation(opp));
        return getLocationCache.get(opp);
    }

    function computeGetLocation(opp) {
        if (opp.is_remote && /\bremote in approved states\b/i.test(listingDescription(opp))) {
            return opp.country === 'US' ? 'Remote · Approved US states' : 'Remote · Approved states';
        }
        const city = String(opp.city || '').trim().replace(/^US\s*-\s*/i, '');
        let region = String(opp.state || '').trim();
        if (/^new york$/i.test(region)) region = 'NY';
        if (region.toLowerCase() === city.toLowerCase()) region = '';
        const raw = String(opp.location_raw || '').trim();
        if (opp.is_remote && !city && region) {
            const offices = postingNotes(opp).offices;
            if (offices.length) return [...offices, 'Remote (' + region + ')'].join(' · ');
        }
        const choices = locationChoices(raw);
        if (opp.is_remote && opp.country === 'Canada' && choices.length === 2 &&
            choices.every(choice => /, Canada$/i.test(choice))) {
            return 'Remote · ' + choices.map(choice => choice.replace(/, Canada$/i, '')).join(' or ');
        }
        if (!choices.length) {
            const single = officeName(raw);
            if (opp.is_remote && /^Remote Worker Location\b/i.test(raw) && region) return 'Remote (' + region + ')';
            if (opp.is_remote && /^Remote \([A-Z]{2}\)$/.test(single)) return single;
            // A raw address can supply a state the board's separate fields omit.
            if (!region && city && single.startsWith(city + ', ') && /^[A-Z]{2}$/.test(single.slice(city.length + 2))) {
                return single;
            }
        }
        let place = choices.join(' · ') || [city, region].filter(Boolean).join(', ') || raw;
        if (opp.is_remote && opp.country === 'US' && !city && !region &&
            /^(?:remote(?:\s*[-,]?\s+(?:us|usa|united states(?: of america)?))?|(?:us\s*-\s*)?(?:us|usa|united states(?: of america)?))$/i.test(place)) {
            return 'Remote (US)';
        }
        if (opp.is_remote && !city && region && /^[A-Za-z ]+\s*-\s*Remote\b/i.test(raw)) {
            return raw.replace(/,\s*United States(?: of America)?$/i, '').replace(/\s*-\s*/, ' · ');
        }
        const work = opp.is_remote ? 'Remote' : /\bhybrid\b/i.test(raw) ? 'Hybrid' : '';
        if (work && !place.toLowerCase().includes(work.toLowerCase())) {
            place = [place, work].filter(Boolean).join(' · ');
        }
        return place || null;
    }

    function distinguishOffices(listings) {
        // Two applications can share the same employer, title and pay.
        // Keep the city visible when it distinguishes the applications.
        const groups = new Map();
        for (const opp of listings) {
            if (opp.is_remote || !opp.city || locationChoices(opp.location_raw || '').length) continue;
            const key = JSON.stringify([listingEmployer(opp), opp.title, cardPay(opp)]);
            if (!groups.has(key)) groups.set(key, { cities: new Set(), ids: [] });
            const group = groups.get(key);
            group.cities.add(cityKey(getLocation(opp)));
            group.ids.push(opp.id);
        }
        const show = new Set();
        for (const group of groups.values()) {
            if (group.cities.size > 1) group.ids.forEach(id => show.add(id));
        }
        return show;
    }

    function preferredOffice(opp, place) {
        if (!place || opp.is_remote) return null;
        const offices = place.split(' · ');
        const lines = postingNotes(opp).workplace;
        if (offices.length === 1 && cityKey(place) === cityKey('New York City')) {
            const schedule = lines.find(line => /^Candidates located in or willing to relocate to the New York metro area are preferred, with an expectation for in-office work at least two days a week\.?$/i.test(line));
            const travel = lines.find(line => /^Monthly travel will be required for candidates based outside of New York\.?$/i.test(line));
            if (schedule && travel) {
                return {
                    place: place + ' preferred · Monthly travel required if based outside New York',
                    details: lines.filter(line => line !== travel).map(line => line === schedule
                        ? 'At least 2 office days a week expected. Willingness to relocate also counts.' : line),
                };
            }
        }
        if (offices.length !== 2) return null;
        for (const line of lines) {
            const match = line.match(/^This position is based out of ([a-z .,'-]{2,44}) \(preference\) or ([a-z .,'-]{2,44})\.?$/i) ||
                line.match(/^We have a preference for candidates who will work in ([a-z .,'-]{2,44}), with a secondary preference for ([a-z .,'-]{2,44})\.?$/i);
            if (!match || cityKey(match[1]) === cityKey(match[2]) ||
                !match.slice(1).every(city => offices.some(office => cityKey(office) === cityKey(city)))) continue;
            return {
                place: offices.map(city => cityKey(city) === cityKey(match[1]) ? city + ' (preferred)' : city).join(' · '),
                details: lines.filter(item => item !== line),
            };
        }
        return null;
    }

    function cardLocation(opp, showOffice = false) {
        // Each place already travels with its pay on the card and in public text.
        if (officePay(opp)) return { place: '', familiar: true, fullPlace: getLocation(opp) };
        const record = baseCardLocation(opp, showOffice);
        if (opp.employer_workplace === 'conflict') {
            return { ...record, place: [record.place, 'Confirm work arrangement'].filter(Boolean).join(' · ') };
        }
        if (!record.place && !record.fullPlace) return record;
        // Shared jobs need their full location even when the sender's familiar city is hidden.
        if ((showOffice || state.sharedId) && !opp.is_remote) {
            const preferred = preferredOffice(opp, record.place);
            if (preferred) return { ...record, place: preferred.place };
        }
        if (opp.is_remote && opp.country === 'US' && record.place === 'Phoenix, AZ · Remote (US)' &&
            postingNotes(opp).workplace.some(line => /^Candidates should be deeply rooted in the Twin Cities or Phoenix\.?$/i.test(line))) {
            return { ...record, place: 'Remote (US) · Twin Cities or Phoenix roots preferred' };
        }
        if (opp.is_remote && opp.country === 'US' && record.place === 'Remote (US)') {
            const notes = postingNotes(opp).workplace;
            if (notes.some(line => /^While the position is Remote Eligible, you must live in a state where [^!?]{1,70} has a registered entity\.?$/i.test(line))) {
                return { ...record, place: 'Remote · Eligible US states' };
            }
            if (notes.some(line => /\b(?:employee|employees|you) may choose to work on a remote basis from a location that [^.!?]{1,50} approves\.?$/i.test(line))) {
                return { ...record, place: 'Remote · Approved US locations' };
            }
        }
        if (!opp.is_remote && !/\bremote\b/i.test(opp.location_raw || '') && /Los Angeles, CA/.test(record.fullPlace || record.place) && locationChoices(opp.location_raw || '').length > 1) {
            const policy = postingNotes(opp).workplace.map(line =>
                line.match(/^We are open to an? [a-z -]{2,45} working out of our (?:LA|Los Angeles) office for the ([a-z &-]{2,45}) role only\.?$/i)
            ).find(Boolean);
            if (!policy) return record;
            const qualify = text => text.replace('Los Angeles, CA', 'Los Angeles, CA (' + policy[1] + ' only)');
            // Suppress a familiar office only when that won't hide its restriction.
            const place = record.place?.includes('Los Angeles, CA') ? qualify(record.place)
                : ['LA (' + policy[1] + ' only)', record.place].filter(Boolean).join(' · ');
            return { ...record, familiar: false, place, ...(record.fullPlace && { fullPlace: qualify(record.fullPlace) }) };
        }
        return record;
    }

    function baseCardLocation(opp, showOffice = false) {
        const place = getLocation(opp);
        if (!place || state.sharedId || showOffice) return { place };
        const familiar = familiarCities();
        if (!familiar.size) return { place };
        const offices = opp.is_remote && postingNotes(opp).offices;
        if (offices?.length) {
            // Only an actual office can be familiar. Retain the remote restriction
            // even when the device preference is free text such as "Remote, CA".
            const parts = place.split(' · ');
            const others = parts.filter(part => !familiar.has(cityKey(part)) ||
                !offices.some(office => cityKey(office) === cityKey(part)));
            if (others.length === parts.length) return { place };
            const label = others.join(' · ');
            return { place: others.length > 1 ? 'Also ' + label : label, fullPlace: place };
        }
        // Shared links must stand alone. Remote work may still have a residency requirement.
        if (opp.is_remote || /\b(?:remote|on.site)\b/i.test(place)) return { place };
        const choices = locationChoices(opp.location_raw || '');
        if (choices.length) {
            const other = choices.filter(choice => !familiar.has(cityKey(choice)));
            if (other.length === choices.length) return { place };
            if (other.length) return { place: 'Also ' + other.join(' · '), fullPlace: place };
        }
        // Keep a single workplace visible when a different city's salary is quoted.
        if (opp.is_remote === false && !choices.length && / range$/i.test(payNotes(opp).scope || '')) return { place };
        const city = place.replace(/ · Hybrid$/, '');
        // A bare city is only a match when neither primary nor alternate
        // offices give it a second meaning. Respect an explicit state.
        const familiarName = !choices.length && opp.city && opp.state && familiar.has(cityKey(opp.city)) &&
            cityPreferences().cities.some(pref => searchText(pref) === searchText(opp.city));
        if (familiarName) {
            const name = cityKey(opp.city), key = cityKey(city);
            const ambiguous = availableListings().some(job => {
                if (job.city && job.state && cityKey(job.city) === name &&
                    (cityKey(job.city + ', ' + job.state) !== key || job.country !== opp.country)) return true;
                return locationChoices(job.location_raw || '').some(choice => {
                    const [other, region] = choice.split(',');
                    return region && cityKey(other) === name && (cityKey(choice) !== key || job.country !== opp.country);
                });
            });
            if (ambiguous) return { place };
        }
        if (!choices.length && !familiar.has(cityKey(city)) && !familiarName) {
            // A commute option can be absent from the board's primary address.
            // If it is the chosen city, label the other office just as we do
            // for a listing with multiple addresses.
            const alternatives = additionalMarkets(opp, new Set([cityKey(city)]), true);
            if ([...familiar].some(home => alternatives.has(home))) {
                return { place: 'Also ' + place, fullPlace: place };
            }
            return { place };
        }
        return { familiar: true, place: city !== place ? 'Hybrid' : '', fullPlace: place };
    }

    const employerIntro = /\b(?:our mission|equal opportunity|all qualified applicants|award-winning (?:company|shows)|global leader|benefits package|plan options include|eligible for (?:various )?benefits|we are proud|we are committed|our company|company overview|our values|we believe|we offer|we strive|who we are|accommodations|job applicants|privacy policy|terms of use|discrimination|diversity and inclusion|whatever your role|work with talented teams|in every role|opportunity to make an impact|we are an employer|we are a team)\b/i;
    const roleVerb = /^(?:produce|plan|develop|write|edit|create|pitch|book|manage|coordinate|lead|oversee|direct|shoot|film|research|report|work with|partner with|collaborate|deliver|support|build|identify|monitor|record|design|supervise|schedule|prepare|capture|conduct|commission|review|maintain|own|guide|drive|execute|translate|shape|tell|craft|run|source|mentor|ensure)\b/i;
    const roleContext = /\b(?:you(?:'ll|’ll| will| must| are)|responsible for|this (?:role|position)|the (?:(?:executive|senior|lead) )?(?:producer|editor|director|candidate)|as (?:a|an|the) [^,]{1,60},|seeking (?:a|an)|looking for (?:a|an)|[0-9]+\+? years? of (?:relevant |professional )?experience|experience (?:in|with|producing|editing|managing))\b/i;

    function postingLines(opp) {
        const lines = listingDescription(opp).split(/\n+|[•●▪]+|(?<=[.!?])\s+(?=[A-Z]|\d{1,2}\+?\s*(?:years?|yrs)\b)(?![EPCM][DS]?T\b)/)
            .map(line => line.replace(/^[\s*–-]+/, '').replace(/[\s*]+$/, '').replace(/\s+/g, ' ').trim())
            .map(line => line.replace(/^Workplace Location Overview\s+/i, ''));
        // Some employer feeds flatten an entire qualifications list into
        // one paragraph. Keep only the explicit conditions in the summary.
        return lines.flatMap(line => {
            const notes = [];
            if (/\bwriting sample is required\s+(?:location|position type|time type)\s*:/i.test(line) &&
                !/\b(?:no|not|optional) (?:a )?writing sample\b/i.test(line)) {
                notes.push('Writing sample required.');
            }
            if (/\bflexibility to work morning and evening or weekend\b.{0,70}\bwork schedule changes frequently and with short notice\b/i.test(line) &&
                !/\b(?:no|not|without) flexibility to work\b/i.test(line)) {
                notes.push('Morning, evening or weekend shifts may change on short notice.');
            }
            return notes.length ? notes : [line];
        });
    }

    function workTerm(lines) {
        const approximate = /\btemporary\s*\(~\s*(\d{1,2})\s*m\)\s*(?:position|role|assignment)\b/i;
        const term = lines.find(line => /\b(?:fixed[- ]term|temporary|short[- ]term|estimated duration|contract position|limited[- ]term)\b/i.test(line)
            && (/\b\d{1,2}[- ]months?\b/i.test(line) || approximate.test(line)));
        const length = term?.match(/\b(\d{1,2})[- ]months?\b/i) || term?.match(approximate);
        if (!length || !Number(length[1]) || /\b(?:at least|minimum|more than|extendable|consecutive|experience)\b/i.test(term)
            || /\b\d{1,2}\s*(?:-|–|to)\s*\d{1,2}[- ]months?\b/i.test(term)) {
            return { term, duration: '' };
        }
        const maximum = /\b(?:or less|up to|maximum)\b/i.test(term);
        const prefix = maximum ? 'Up to ' : approximate.test(term) ? 'About ' : '';
        const duration = prefix + length[1] + (length[1] === '1' ? ' month' : ' months');
        if (maximum && /\bestimated duration\b/i.test(term) && /\bunless otherwise amended or terminated\b/i.test(term)) {
            return { term, duration: duration + ' (estimated)' };
        }
        return { term, duration };
    }

    const workDays = /\b(?:sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?)\s*(?:[-–—]|to|through)\s*(?:sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?)\b/i;

    const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const shiftHeading = /^(?:you will be offered the following shift|the (?:standard|weekly|regular) work schedule is|your shifts? (?:will be|are))\s*:\s*$/i;

    function shiftTable(lines, start) {
        // Only combine complete rows from one advertised schedule. A single
        // day's hours can be misleading when the rest of the week differs.
        const seen = new Set();
        const groups = [];
        let zone = '';
        const time = (hour, min, half) => hour + (min && min !== '00' ? ':' + min : '') + ' ' + half.toLowerCase();
        for (const row of lines.slice(start + 1, start + 9)) {
            if (!/^(?:sun|mon|tues|wednes|thurs|fri|satur)day\b/i.test(row)) break;
            const text = row.replace(/\b([EPCM])\s+T\b/g, '$1T');
            const parts = text.match(/^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\s*[-–—:]\s*(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap]m)\s*,?\s*(ET|PT|CT|MT)\s*[-–—]\s*(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap]m)\s*,?\s*(ET|PT|CT|MT)\.?$/i);
            if (!parts) return '';
            const [, day, hour, min, half, fromZone, end, endMin, endHalf, toZone] = parts;
            if (fromZone.toUpperCase() !== toZone.toUpperCase() || (zone && fromZone.toUpperCase() !== zone)) return '';
            zone = fromZone.toUpperCase();
            const index = weekdays.findIndex(d => d.toLowerCase() === day.toLowerCase());
            if (seen.has(index)) return '';
            seen.add(index);
            const span = time(hour, min, half) + '–' + time(end, endMin, endHalf);
            const last = groups.at(-1);
            if (last && last.span === span && (last.end + 1) % 7 === index) last.end = index;
            else groups.push({ start: index, end: index, span });
        }
        if (seen.size < 2) return '';
        return groups.map(({ start, end, span }) =>
            weekdays[start].slice(0, 3) + (start === end ? '' : '–' + weekdays[end].slice(0, 3)) + ' ' + span
        ).join(' · ') + ' ' + zone;
    }

    function workShift(lines) {
        const start = lines.findIndex(line => shiftHeading.test(line));
        if (start >= 0) {
            const hours = shiftTable(lines, start);
            return { shift: hours ? lines[start] : null, hours };
        }
        const rotating = lines.find(line => /^This is a Sunday[-–]Thursday schedule role, this shift will include a regular cadence of early mornings\b.{0,105}\brotate between editors on the team\.?$/i.test(line));
        if (rotating) return { shift: rotating, hours: 'Sun–Thu · Rotating early mornings' };
        for (const line of lines) {
            // A single meridiem can apply to the whole shift. Only use it
            // on an explicit schedule with two increasing clock times.
            const sharedPeriod = line.match(/^The (?:anticipated )?weekly work schedule is (five|5) days?,\s*(1[0-2]|[1-9])\s*[-–—]\s*(1[0-2]|[1-9])\s*(am|pm)\s+([EPCM][DS]?T)\.?$/i);
            if (sharedPeriod && Number(sharedPeriod[2]) < Number(sharedPeriod[3])) {
                const [, , start, end, period, zone] = sharedPeriod;
                return { shift: line, hours: '5 days · ' + start + ' ' + period.toLowerCase() + '–' +
                    end + ' ' + period.toLowerCase() + ' ' + zone.toUpperCase() };
            }
            const changing = line.match(/\bstart (?:out )?on a (wed(?:nesday)?)\s*[-–—]\s*(sun(?:day)?) schedule before moving to weekdays(?: after a period of time)?\.?$/i);
            if (changing) return { shift: line, hours: 'Wed–Sun, then weekdays' };
            if (!/\b(?:schedule|work|shift|hours|sunday|saturday|monday|tuesday|wednesday|thursday|friday)\b/i.test(line)
                || /\b(?:deadline|apply|applications?|interviews?|available to watch|airs? at|broadcasts? at)\b/i.test(line)) continue;
            const span = line.match(/\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap])\.?m\.?(?:\s*([EPCM][DS]?T)\b)?\s*(?:[-–—]|to)\s*(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap])\.?m\.?(?:\s*([EPCM][DS]?T)\b)?/i);
            if (!span) continue;
            const weekend = line.match(/^The typical schedule includes Saturday and Sunday .*?, as well as (two|three|four|[2-4]) flexible weekday shifts adding up to ([1-9]\d?) hours weekly\.?$/i);
            if (!weekend && /\b(?:between|flexible|one of|alternating|either|or)\b/i.test(line.replace(/\bor later\b/i, ''))) continue;
            if (span[4] && span[4].toUpperCase() !== span[8]?.toUpperCase()) continue;
            const time = (hour, minutes, period) => hour + (minutes && minutes !== '00' ? ':' + minutes : '') + ' ' + period.toLowerCase() + 'm';
            const start = time(span[1], span[2], span[3]);
            const end = time(span[5], span[6], span[7]);
            const zoneName = line.slice(span.index + span[0].length).match(/^\s*(pacific|central|mountain|eastern) time\b/i);
            const zone = span[8] ? ' ' + span[8].toUpperCase() : zoneName ? ' ' + zoneName[1][0].toUpperCase() + 'T' : '';
            if (weekend) {
                const count = ({ two: 2, three: 3, four: 4 })[weekend[1].toLowerCase()] || weekend[1];
                return { shift: line, hours: 'Sat–Sun ' + start + '–' + end + zone + ' · ' +
                    count + ' flexible weekdays · ' + weekend[2] + ' hours/week' };
            }
            const days = /\bmonday\s*(?:[-–—]|through|to)\s*friday\b/i.test(line) ? 'Mon–Fri ' :
                /\bsunday\s*(?:[-–—]|through|to)\s*thursday\b/i.test(line) ? 'Sun–Thu ' : '';
            const estimate = /\b(?:estimated|approximately|around)\b/i.test(line) ? 'Approx. ' : '';
            const later = /\bor later\b/i.test(line) ? ' or later' : '';
            return { shift: line, hours: days + estimate + start + '–' + end + zone + later };
        }
        const irregular = lines.find(line =>
            /^(?:This|The) (?:position|role) will at times include early mornings? and late nights? work\.?$/i.test(line));
        if (irregular) return { shift: irregular, hours: 'Occasional early mornings and late nights' };
        return { shift: null, hours: '' };
    }

    const officeOption = /^work option:\s*in[- ]office(?:\s*_{3,}.*|\.?)$/i;
    const requiredOnSite = /^Required on-site:\s*This position is required to be performed full[- ]time from (?:an?|the) (?:[\w.]+-)?designated worksite(?: in [a-z .'-]{2,44}, [a-z]{2})?\.?$/i;
    const requiredStudio = /^This position is based in ([a-z .'-]{2,44}) and requires working in[- ]person at the ([a-z0-9 .'-]{2,42} Broadcast Center)\.?$/i;
    const studioNights = /^Willingness and ability to work in person at ([A-Za-z0-9 ]{1,36}) (one|two|three|four|five|[1-5]) nights? (?:a|per|each) week\.?$/i;
    const weeklyHours = /^(minimum|standard schedule averages)\s+([1-9]\d?)\s+hours?(?: per| each| a) week\.?$/i;
    const officeDays = /\brequires in[- ]office presence (Monday|Tuesday|Wednesday|Thursday|Friday) (?:through|to) (Monday|Tuesday|Wednesday|Thursday|Friday)\b/i;
    const temporaryProject = /^This is a temporary project hire(?: with no guarantee of permanent placement)?\.?$/i;
    const contractEngagement = /^This role compensates at \$[0-9.]+ (?:to|[-–]) \$[0-9.]+ per hour for this (?:long[- ]term,? )?(?:benefited )?contract engagement\.?$/i;

    // A confirmed office requirement is useful even when the city is familiar.
    // Keep it distinct from a full-time on-site promise or an invented day count.
    function requiredAttendance(opp, lines) {
        if (opp.is_remote !== false || !opp.city || locationChoices(opp.location_raw || '').length ||
            lines.some(line => /\b(?:fully remote|remote[- ]only|no office attendance|attendance is optional|remote (?:candidates|applicants) may)\b/i.test(line))) return null;
        const office = cityKey(getLocation(opp).replace(/ · Hybrid$/, ''));
        const rule = lines.find(line => {
            const match = line.match(/^This (?:role|job|position) is based in ([a-z .'-]{2,40}(?:, [a-z]{2})?) and will require attendance in (?:our|the) ([a-z .'-]{2,40}(?:, [a-z]{2})?) office\.?$/i);
            return match && match.slice(1).every(city => cityKey(city) === office);
        });
        if (rule) return { line: rule, label: 'Office attendance required' };
        const model = lines.find(line => {
            if (/^In-office position\.?$/i.test(line)) return true;
            const match = line.match(/^([^.!?]{2,55}) adheres to an on[- ]?site work model\.?$/i);
            return match && match[1].toLowerCase() === opp.company_name?.toLowerCase();
        });
        return model ? { line: model, label: 'On-site' } : null;
    }

    function onSiteRequirement(line) {
        // A partner's operating policy says nothing about this role.
        if (/^(?:(?:a|the|our) )?(?:partner|client|supplier|vendor)(?: company)? adheres to an on[- ]?site work model\.?$/i.test(line)) return false;
        if (/^Regular,? on[- ]site attendance at the workplace a minimum of [1-5] days? (?:per|each|a) week is an essential function of the position\.?$/i.test(line)) return true;
        if (/^This position requires you to work in[- ]office and on[- ]site as needed\.?$/i.test(line)) return true;
        if (requiredOnSite.test(line) || studioNights.test(line)) return true;
        if (/\b(?:if|unless|depending on|subject to)\b/i.test(line)) return false;
        if (officeOption.test(line)) return true;
        if (/^on[- ]?site\s*:/i.test(line) && !/\b(?:optional|may|flexible|hybrid|occasionally)\b/i.test(line)) return true;
        if (/\b(?:requires?|must have) on[- ]?site presence\b/i.test(line) &&
            !/\b(?:no|does not|may|optional|occasionally|flexible)\b/i.test(line)) return true;
        if (/\b(?:in[- ]office|in the office|on[- ]?site)\s+(?:five|5) days? (?:a|per|each) week\b/i.test(line)
            && !/\b(?:no|not|optional|may|can|occasionally|flexible|hybrid|remote|up to|at most)\b/i.test(line)) return true;
        return /\b(?:on[- ]?site|in[- ]office) (?:work model|work arrangement|position|role|schedule)\b|\b(?:work arrangement|workplace)\s*:\s*on[- ]?site\b/i.test(line)
            && !/\b(?:no|not|optional|may|can|occasionally|flexible|hybrid|remote)\b/i.test(line);
    }

    const workHeaders = new Map([
        ['Hybrid position.', 'Hybrid'],
        ['On-site position.', 'On-site'],
        ['Fully on-site position.', 'On-site'],
        ['Primarily on-site, occasionally from home.', 'Mostly on-site'],
        ['Part-time position.', 'Part-time'],
    ]);

    const hybridSchedule = /\bhybrid work (?:week )?schedule\b/i;
    const hybridOffice = /^(?:this|the) (?:role|job|position) is hybrid,? based (?:in|out of)\b/i;
    const excludedHybrid = /\bnon[- ]hybrid\b|\b(?:no|not (?:a )?|not eligible for )\s*(?:remote (?:or|and) )?hybrid\b|\bhybrid\b.{0,38}\b(?:not offered|not available|not permitted|not an option)\b/i;

    function workMode(line) {
        if (requiredOnSite.test(line)) return 'On-site';
        if (workHeaders.has(line)) return workHeaders.get(line);
        if ((hybridSchedule.test(line) || hybridOffice.test(line) || /^this is a hybrid role based in\b/i.test(line)) && !excludedHybrid.test(line)) return 'Hybrid';
        if ((/^on[- ]?site\s*:/i.test(line) || officeOption.test(line)) && onSiteRequirement(line)) return 'On-site';
    }

    // Count only employer markers on their own line or in a Workday
    // hiring footer. Treat conflicting arrangements as unknown.
    function taggedHybrid(opp, schedule) {
        const text = listingDescription(opp);
        if (!/#LI-Hybrid\b/i.test(text) || opp.is_remote !== false || !opp.city || !opp.state) return false;
        const marker = /^(?:#LI-Hybrid|\(\(#LI-Hybrid\)\))$/im;
        const footer = /\b(?:benefits|referral program) #LI-Hybrid Equal Opportunity Employer\b/i;
        if (!marker.test(text) && !(opp.source === 'workday' && footer.test(text))) return false;
        const rest = [opp.title, opp.location_raw, text.replace(/#LI-Hybrid\b/i, '')].join(' ');
        // A partial-week office requirement can coexist with a hybrid
        // marker. Search can use both. Show the exact days once on the card.
        const partialWeek = schedule && /\b(?:office|attendance)\b/i.test(schedule) &&
            /\b(?:one|two|three|four|[1-4]) days (?:a|per|each) week\b/i.test(schedule) &&
            !/\b(?:five|[5-7]|six|seven|every|all|daily)\b/i.test(schedule);
        if (/#LI-|\b(?:hybrid|(?:only|fully|exclusively|100%) (?:remote|on[- ]?site)|(?:remote|on[- ]?site) only)\b/i.test(rest)) return false;
        if (partialWeek) return true;
        const arrangement = /\b(?:remote(?:ly)?|on[- ]?site|off[- ]?site|work(?:ed|ing)?[- ]from[- ]home|WFH|office[- ]based|tele(?:work|commut)\w*)\b/i;
        if (arrangement.test(rest)) return false;
        if (locationChoices(opp.location_raw || '').length) return false;
        const office = /\b(?:in[- ](?:office|person)|office (?:attendance|requirement|policy|daily|is required)|(?:at|in) (?:our|the) (?:campus|studio) daily|commut(?:e|ing) to|(?:days?|times?) (?:a|per|each|every) week|every (?:day|weekday|workday))\b/i;
        const presence = /\b(?:(?:working|work|attendance|present|attendance required) (?:at|in|from)|attend|report to) (?:an?|the|our|your|their) (?:[a-z.-]+ ){0,4}(?:office|campus|studios?|newsroom|headquarters)\b/i;
        return !office.test(rest) && !presence.test(rest);
    }

    function remoteOffice(opp, lines) {
        // A remote job can offer an office without requiring attendance.
        // Only describe it as hybrid when the employer uses that term.
        if (!opp.is_remote || opp.country !== 'US' || opp.city || opp.state) return null;
        for (const line of lines) {
            const hybrid = line.match(/\bremote (?:in|within|from) (?:the )?(?:us|united states) or hybrid in (?:our )?([a-z][a-z .'-]{1,43}(?:, [a-z]{2})?)\.?$/i);
            const hub = line.match(/\bbased in (?:the )?(?:u\.?s\.?|united states) remotely or from our ([a-z][a-z .'-]{1,43}) hub\.?$/i);
            const city = (hybrid || hub)?.[1].replace(/\.$/, '').trim();
            if (city) return { line, city, hybrid: Boolean(hybrid) };
        }
        return null;
    }

    function remoteOfficeLabel(office, showOffice = false) {
        const known = !showOffice && !state.sharedId && cityPreferences().keys.has(cityKey(office.city));
        if (office.hybrid) return known ? 'Hybrid option' : 'Hybrid in ' + office.city.replace(/^Culver City, LA$/i, 'Culver City');
        return known ? 'Office option' : office.city + ' hub available';
    }

    function applicantInstructions(lines) {
        const instructions = [];
        // Keep conditions on the applicant separate from sponsorships
        // handled on the job and from a company's portfolio of brands.
        const authorization = lines.find(line =>
            /^(?:applicants?|candidates?) must have the right to work in the (?:U\.S\.|United States) without (?:immigration )?sponsorship\.?$/i.test(line)
            || /^Must have unrestricted work authorization to work in the United States\.?$/i.test(line)
            || /^Applicants must be currently authorized to work in the United States on a full-time basis\.?$/i.test(line)
            || /^Applicants must be eligible to work in the U\.S\.?$/i.test(line));
        if (authorization) instructions.push(authorization);
        const passport = lines.find(line => /^Must have a U\.S\. passport with unrestricted ability to travel domestically and internationally\.?$/i.test(line));
        if (passport) instructions.push('US passport and unrestricted domestic and international travel required.');
        const license = lines.find(line => /^Valid driver['’]s license with unrestricted ability to drive required\.?$/i.test(line));
        if (license && passport) instructions.push(license.replace(/driver's/i, 'driver’s'));
        const language = lines.find(line =>
            /^Fluency in Spanish and English, with exceptional written and verbal communication skills in both languages\.?$/i.test(line)
            || /^Must be able to speak, read,? and write (?:perfect Spanish|fluently in Spanish) and must be able to speak, read,? and (?:understand|write in) English\.?$/i.test(line)
            || /^Fully Bilingual \(read and write English\/Spanish\)$/i.test(line)
            || /^Fluent in Spanish \(read and write\)\.?$/i.test(line));
        if (language) instructions.push(language);
        const portfolio = lines.find(line =>
            /^a current portfolio of work is required for each applicant\.(?:\s*\*?please include your password if you have one\.?)?$/i.test(line));
        if (portfolio) {
            instructions.push('Current portfolio required.' +
                (/password/i.test(portfolio) ? ' Include the portfolio password if applicable.' : ''));
        }
        if (lines.some(line =>
            /^(?:important note:\s*)?submission of a professional portfolio or wor?k samples required for consideration\.?$/i.test(line))) {
            instructions.push('Submit a professional portfolio or work samples.');
        }
        // These describe the work to show, without specifying a submission step.
        if (lines.some(line => /^Strong experience \(with accompanying work samples\) producing and editing vertical videos for TikTok, Reels, and Shorts\.?$/i.test(line))) {
            instructions.push('Work samples of vertical videos for TikTok, Reels and Shorts.');
        }
        if (lines.some(line => /^Hands-on proficiency in [^.!?]{5,72}, with a portfolio of short-form clips you['’]ve cut yourself\b/i.test(line))) {
            instructions.push('Portfolio of short-form clips you edited yourself.');
        }
        if (lines.some(line => /^A portfolio, reel or collection of work that demonstrates your creativity and ability to execute\.?$/i.test(line))) {
            instructions.push('Portfolio, reel or examples of your creative work.');
        }
        // Keep portfolio guidance separate from explicit upload instructions.
        const quality = lines.find((line, i) =>
            /^(?:Strong|Proven) portfolio showcasing [^.!?]{10,110}\.?$/i.test(line) &&
            /\b(?:creative work|creative with|cinematography|photography|storytelling|design|video production)\b/i.test(line) &&
            !/\b(?:brands?|optional|preferred|bonus|upload|submit|attach|not required)\b/i.test(line) &&
            !/\b(?:upload|submit|attach|send|include|provide)\s+(?:it|this|your portfolio|a link)\b/i.test(lines[i + 1] || ''));
        if (quality) instructions.push(quality);
        if (lines.includes('Social media reel.')) instructions.push('Social media reel.');
        const requiredWork = lines.find(line =>
            /^(?:portfolio:\s*)?(?:a )?portfolio or case studies demonstrating [^.!?]{8,145} (?:is|are) required\.?$/i.test(line));
        if (requiredWork) {
            instructions.push(requiredWork.replace(/^Portfolio:\s*/i, '').replace(/ is required\.?$/i, ' are required.'));
        }
        const fieldReel = lines.find(line =>
            /^Candidates should be prepared to provide a reel or examples of work that demonstrate both field producing and shooting ability\b/i.test(line));
        if (fieldReel) {
            instructions.push('Be ready to share a reel or work examples showing field producing and shooting.');
        }
        const demo = lines.indexOf('Portfolio or demo reel of relevant work is strongly encouraged.');
        if (demo >= 0 && /^Candidates should include a link when submitting their application, if available\.?$/i.test(lines[demo + 1] || '')) {
            instructions.push('Portfolio or demo reel strongly encouraged. Include a link if available.');
        }
        const skills = lines.findIndex(line => /^Please note your skill[ -]?set in your application\.?$/i.test(line));
        if (skills > 0 && /^The ideal candidate is a strong video editor; experience with audio editing is a strong plus\.?$/i.test(lines[skills - 1])) {
            instructions.push('Describe your video editing skills and any audio editing experience in your application.');
        }
        const test = lines.find(line => /^Must pass (?:a )?(?:comprehensive )?(?:[A-Z][\w-]+ ){0,4}writing test\.?$/i.test(line));
        if (test) instructions.push(test.replace(/\.?$/, '.'));
        const exercise = lines.find(line =>
            /^Candidates will be asked to complete a writing and editing exercise as part of the interview process, and must retain the right to work where they live\.?$/i.test(line));
        if (exercise) {
            instructions.push('The interview includes a writing and editing exercise. You must have the right to work where you live.');
        }
        return instructions;
    }

    // A new marker does not end a clause if the next words continue it.
    function qualificationContinuation(text) {
        const plain = (text || '').replace(/^[·•▪●-]\s*/, '');
        return qualificationContinues.test(plain.split(/[.!?]/, 1)[0]) ||
            /^(?:provided|when|without|subject to|conditions? apply|this applies|for (?:[a-z-]+ ){0,4}(?:those|positions?|roles?|only)|and|but|not|instead|applicable only|upon approval|conditional|alternatives?|(?:applicants?|candidates?) (?:can|may) substitute|(?:required|preferred) (?:in|for|only))\b/i.test(plain);
    }

    const conditionalQualification = /[!?]|\b(?:no|never|waiv\w+|if|unless|except|only|not|instead|optional|otherwise|provided|subject to|rather than|in lieu of)\b/i;

    // A list heading sometimes remains on the preceding line. Keep its
    // scope for one complete item only, with no intervening soft heading.
    function listSection(before, heading) {
        const label = before?.match(heading);
        if (!label || before.length - label.index > 1400) return;
        const section = before.slice(Math.max(0, label.index - 70));
        if (conditionalQualification.test(section) || optionalQualification.test(section) ||
            /\b(?:without|responsibilities|duties|perks|benefits)\b/i.test(section)) return;
        return before.slice(label.index).replace(/[.;]$/, '');
    }

    // A feed may lose list markers. Require a complete left item (group 1)
    // and independent evidence of a new item on the right. Leave the listing intact.
    function completeListItem(text, pattern, following = '', related) {
        const match = text.match(pattern);
        if (!match) return;
        const rest = text.slice(match.index + match[0].length);
        // The peer can survive on a separate line, or join the same line
        // when the feed loses a list marker. Require the same proof either way.
        const separate = /^[.;]?$/.test(rest);
        const next = separate ? following : rest.match(/^[.;]? (.+)/)?.[1];
        if (!next || qualificationContinuation(next) || related?.test(next.slice(0, 130))) return;
        if (/^[·•▪●] \S/.test(next)) return match[1];
        if (/^; /.test(rest) && /^[A-Z][^.;]{3,96}; [A-Z]/.test(next)) return match[1];
        if (separate && /[·•▪●] /.test(match[0]) && /^[A-Z][a-z]+ (?:[a-z]+ ){1,6}[a-z]+ [·•▪●] /.test(next)) return match[1];
        if (/\bYou /.test(match[0]) && /^You [a-z]+ /.test(next)) return match[1];
        if (/^Our [A-Z][a-z]+(?: [A-Z][a-z]+|:)/.test(next)) return match[1];
        // Parallel descriptors, an infinitive skill, or a skill followed
        // by a second independent item (years of experience or a field).
        const series = /^[A-Z][a-z-]+, (?:[a-z]+ to [a-z]+|[a-z-]+, and [a-z]+ [a-z]+ing)\b/.test(next);
        const skill = /^[A-Z][a-z]+(?:able|ible) to [a-z]+ [a-z ]{2,43} [A-Z][a-z]+ to [a-z]+\b/.test(next);
        const quantified = /^[A-Z][a-z]+ly [A-Z][a-z]+ \([^()]{3,72}\) (?:[A-Z][a-z]+(?: [a-z]+)? )?\d{1,2}\+? years?\b/.test(next);
        const field = /^[A-Z][a-z]+ [a-z]+ is required (?:[A-Z][a-z]+ ){0,1}[A-Z][a-z]+:/.test(next);
        // Without a second skill for context, require a concrete schedule.
        // "Transferable to satisfy all credits" could still qualify the degree.
        const schedule = /^[A-Z][a-z]+(?:able|ible) to (?:work|cover|take|handle) (?:any|each|all) (?:shifts?|hours?|(?:week)?days?|nights?|weekends?|holidays?)\.?$/.test(next);
        // A standalone language skill can name its two languages directly.
        // A trailing qualifier or an unqualified location pair is ambiguous.
        const languages = /^(?:[A-Z][a-z]+ly )?[A-Z][a-z]*lingual in [A-Z][a-z-]+ and [A-Z][a-z-]+\.?$/.test(next);
        if (series || skill || quantified || field || schedule || languages) return match[1];
    }

    // Quoting what an applicant's portfolio should demonstrate is different
    // from telling them to upload it. Skip optional or unfinished alternatives.
    function portfolioGuidance(lines) {
        if (!lines.some(line => /\b(?:portfolio|reel)\b/i.test(line))) return;
        let basic = false, soft = false;
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].replace(/\s+/g, ' ').trim();
            if (/^(?:basic|required|minimum) qualifications(?: and job requirements)?(?:\s*[:|]|$)/i.test(line)) {
                basic = true;
                soft = false;
            } else if (/^(?:preferred|optional|desired|nice to have|bonus|a plus)\b/i.test(line)) {
                soft = true;
            } else if (/^(?:benefits|responsibilities|about (?:us|the role)|what you(?:['’]ll| will) do|perks|how to apply)\b/i.test(line)) {
                basic = false;
            }
            if (soft || !/\b(?:portfolio|reel)\b/i.test(line) ||
                /\b(?:not|no|unless|except|only|if|optional|preferred|instead|must|attach|submit|upload|send|include|link|or similar|may|helpful|when|bonus|plus|conditional|desired|recommended|suggested|subject to|encouraged|acceptable|waived)\b/i.test(line)) continue;
            let prev = i - 1, next = i + 1;
            while (prev >= 0 && !lines[prev].trim()) prev--;
            while (next < lines.length && !lines[next].trim()) next++;
            const before = (lines[prev] || '').replace(/^[·•-]\s*/, '');
            const after = (lines[next] || '').replace(/^[·•-]\s*/, '');
            if (/^(?:or|if|unless|except|alternative(?:ly)?|instead|only|no|not|this|these|please|submit|upload|include|provide|attach|link|otherwise|however|in lieu of|applications? without|preferred(?=\.?$))\b/i.test(after) ||
                /\b(?:also acceptable|may substitute|may be accepted|not required|optional|waived|instead|(?:applicants?|candidates?) may)\b/i.test(after) ||
                /^(?:if|unless|except|not|no|optional|alternatively|instead|in lieu of)\b|\b(?:only|optional)\b/i.test(before)) continue;

            if (qualificationContinuation(after) ||
                /\b(?:alternative|substitut\w+|waiver|in lieu of|in its place|exempt|skip|omit|replace|contingent|you have to|different combination)\b/i.test(line + ' ' + after)) continue;
            // In flattened lists take a complete clause only between two
            // distinct applicant skills. Avoid an employer's portfolio of brands.
            const moreWork = /\b(?:portfolio|examples?|clips?|samples?|reel|link|upload|send|submit)\b/i;
            const own = completeListItem(line, /\bYou have a (portfolio of [a-z-]{3,26} work that demonstrates [a-z-]{2,24}(?: [a-z-]{2,24}){1,6})\b/, after, moreWork);
            if (own && !/\b(?:or|without|provided|for|under|plus)\b/.test(own)) return 'A ' + own + '.';
            if (basic && (/^Education:/i.test(line) ||
                (/^A portfolio demonstrating /i.test(line) && listSection(before, /^Education:/i)))) {
                const design = completeListItem(line, /\b(A portfolio demonstrating [^.!?]{8,116} (?:campaigns|visuals|design work))\b/i, after, moreWork);
                if (design) return design + '.';
            }
            if (/^A strong background in [^.!?]{3,159}, a portfolio that demonstrates /i.test(line)) {
                const visual = line.match(/, a (portfolio that demonstrates [^.!?]{8,129} across (?:campaigns|projects) and formats)\.?$/i);
                if (visual) return 'A ' + visual[1] + '.';
            }
            if (/^Experience (?:producing|writing|editing|reporting) [^.!?]{5,85}, with a strong portfolio\.?$/i.test(line)) return line;
            if (basic && /^(?:Design portfolio featuring [^.!?]{3,78} work|Strong (?:reel|portfolio) of (?:[a-z-]+ ){0,4}(?:graphics|footage|visuals?|sources|stories|work|samples)|A portfolio that demonstrates you [^.!?]{12,125})\.?$/i.test(line) &&
                !/\b(?:or|brands?|clients?|newsrooms?|organizations?|accounts?|investments?)\b/i.test(line) &&
                /\b(?:design|edit|graphics|footage|visuals?|topics|sources|stories|news|reporting|production)\b/i.test(line)) {
                return line.replace(/\bof of\b/i, 'of').replace(/\.?$/, '.');
            }
        }
    }

    function applicationDetails(lines, allLines, hasClosingTime) {
        // Prefer submission instructions for this opening over a general
        // list of file types accepted by the employer's application portal.
        const submission = lines.find(line =>
            /^Interested candidates should upload a r[eé]sum[eé] and (?:a )?cover letter to (?:our|the) jobs portal\.?$/i.test(line));
        const addressee = lines.find(line => /^The cover letter should be addressed to [^.!?]{2,175}\.?$/i.test(line));
        const instructions = applicantInstructions(lines);
        if (submission && addressee) {
            const rolling = lines.find(line => /^Applications will be reviewed on a rolling basis until the position is filled\b/i.test(line));
            const field = lines.find(line =>
                /^All of your application materials, .{0,145}must be uploaded to the field labeled Resume\/Cover Letter\/Work Samples to be considered for the position\.?$/i.test(line));
            const history = lines.find(line =>
                /^(?:Application Instructions\s*:?\s*)?Please list all professional experience and explain any gaps in employment history\.?$/i.test(line));
            const upload = field ? 'Upload your résumé, cover letter and any samples in the Resume/Cover Letter/Work Samples field.'
                : 'Upload a résumé and cover letter.';
            return [upload, addressee.replace(/^The cover letter should be addressed to /i, 'Address the letter to '),
                history?.replace(/^Application Instructions\s*:?\s*/i, ''), rolling, ...instructions].filter(Boolean);
        }
        const materials = /\b(?:cover letters?|work samples?|demo reels?|writing samples?|portfolio of your work|links to (?:a |your )?portfolio)\b/i;
        const requested = lines.filter(line => materials.test(line)
            && /\b(?:submit(?:ted|ting)?|provide|include|attach|send|applicants?|applications?|please|your)\b/i.test(line));
        const deadline = lines.find(line => /\b(?:application deadline|apply by)\b/i.test(line)
            && !(hasClosingTime && /^Application deadline\s*:\s*(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),?\s+[A-Za-z]+ \d{1,2}(?:st|nd|rd|th)?(?:,? \d{4})? at \d{1,2}(?::\d{2})?\s*(?:am|pm) ET\.?$/i.test(line)));
        const required = lines.find(line => /^writing sample (?:is )?required\.?$/i.test(line) ||
            /\bapplications? without\b.{0,95}\b(?:portfolios?|work samples?|reels?|links?)\b.{0,135}\b(?:will not be considered|will not be reviewed)\b/i.test(line));
        const fallback = lines.find(line => /\b(?:portfolio of (?:3d|your work)|(?:submit|provide) (?:a |your )?(?:resume|résumé|cv))\b/i.test(line));
        // Prefer a mandatory submission rule over a description of a good portfolio.
        const letter = required && requested.find(line => /\bcover letter\b/i.test(line));
        // A deadline without a separate closing timestamp must not displace
        // a specific writing prompt that follows the list of materials.
        const prompted = requested.length > 1 && /\bcover letter\b/i.test(requested[0]) &&
            /^Within your cover letter, please respond to the following prompt:/i.test(requested[1]);
        const selected = [...new Set([deadline, required, letter, ...requested, fallback].filter(Boolean))]
            .slice(0, deadline && (prompted || (required && letter)) ? 3 : 2);
        const details = new Set(instructions);
        for (const line of selected) {
            details.add(line);
            if (!/\bcover letter\b/i.test(line)) continue;
            // Some employers put the actual questions or specialty names on
            // the next lines. Stop at the first unrelated sentence or section.
            const start = allLines.indexOf(line) + 1;
            // The first question may follow the colon or begin a new line.
            const prompt = /\bcover letter\b.{0,56}\b(?:prompt|questions?)\s*:\s*(?:[‘“"']?(?:how|what|why|when|which|explain|share|give|describe|tell us|drawing on)\b.*)?$/i.test(line);
            const closesQuote = /[.!?][’”"']$/;
            if (prompt && closesQuote.test(line)) continue;
            const topics = /\bcover letter\s*:\s*$/i.test(line);
            let length = line.length;
            for (const next of allLines.slice(start, start + 3)) {
                if (next.length > 220 || length + next.length > (prompt ? 640 : 415) ||
                    /^(?:about|benefits|duties|overview|qualifications|requirements|responsibilities|salary|schedule)\b/i.test(next)) break;
                const question = prompt && /^(?:how|what|why|when|which|explain|share|give|describe|tell us|drawing on)\b/i.test(next);
                const instruction = /^(?:in your cover letter\b|for each\b|also,? (?:give|describe|include|explain|provide|share)\b|your cover letter should\b)/i.test(next);
                const topic = topics && /^[A-Z][a-z]+(?: (?:and )?[A-Za-z]+)?(?: \([^)]{1,65}\))?$/.test(next);
                const videos = /^Include links to (?:\d{1,2}|one|two|three|four|five) videos? that demonstrate [^.!?]{8,145}\.?$/i.test(next);
                const onCamera = /^At least one video example should prominently feature your on-camera work\.?$/i.test(next)
                    && /^Include links to .{1,16}videos? /i.test(allLines[allLines.indexOf(next) - 1] || '');
                if (!question && !instruction && !topic && !videos && !onCamera) break;
                details.add(next);
                if (prompt && closesQuote.test(next)) break;
                length += next.length;
            }
        }
        if (!details.size) {
            const samples = portfolioGuidance(allLines);
            if (samples) details.add(samples);
        }
        return Array.from(details);
    }

    // A few Workday boards join a full list of requirements into one paragraph.
    // Isolate explicit conditions without summarizing away the original text.
    function flattenedRequirements(opp) {
        if (opp.source !== 'workday' || opp.is_remote) return [];
        const url = opp.url || '';
        const text = listingDescription(opp).replace(/\s+/g, ' ');
        const notes = [];
        if (opp.company_name === 'TelevisaUnivision' && url.startsWith('https://univision.wd1.myworkdayjobs.com/External/job/')) {
            const office = text.match(/\bMust be willing to work from office in ([a-z .'-]{2,42})(?:, [a-z ]{2,15})? (?:Employment\/education will be verified )?(Applicants must be currently authorized to work in the United States on a full-time basis)\b/i);
            if (!office || cityKey(office[1]) !== cityKey(opp.city)) return notes;
            notes.push('On-site position.', office[2] + '.');
            if (/\bApplicants must have a valid driver['’]s license, proof of insurance, and a clean driving record\b/i.test(text)) {
                notes.push('Valid driver’s license, proof of insurance and a clean driving record required.');
            }
            const multimedia = text.match(/\bDigital Media\.\s+(2[-–]4 years of experience with different types of broadcast & multimedia \(video, audio and graphics\))\s*undefinedCandidate must have functional to advanced knowledge\b/i);
            if (multimedia) {
                notes.push('2–4 years of broadcast and multimedia experience (video, audio and graphics).');
            }
            const language = text.match(/\b(Fully Bilingual \(read and write English\/Spanish\)|Fluent in Spanish \(read and write\))(?=\s+(?:Minimum |Must be willing to work from office))/i);
            if (language) notes.push(language[1]);
        }
        if (opp.company_name === 'Nexstar Media Group' && url.startsWith('https://nexstar.wd5.myworkdayjobs.com/nexstar/job/')) {
            if (/#LI-Onsite\s+Nexstar Media Group, Inc\./i.test(text) && !/\b(?:remote|hybrid)\b/i.test(text)) {
                notes.push('On-site position.');
            }
            if (/\bRequirements & Skills:\s*Social media reel\s+Experience\/education in journalism\b/i.test(text)) {
                notes.push('Social media reel.');
            }
            if (/\bFlexibility to work any shift\b/i.test(text)) notes.push('Flexibility to work any shift.');
            else if (/\bRequirements & Skills:?\s+[^.!?]{1,700}\bFlexible to work any shift(?=\s+Flexibility to (?:absorb|perform|work)\b)/i.test(text)) {
                notes.push('Flexible to work any shift.');
            }
            if (/\bOccasional weekends, evenings, and holiday shifts will be required\b/i.test(text)) {
                notes.push('Occasional weekends, evenings and holiday shifts are required.');
            }
            if (/\bValid driver['’]s license with a good driving record Flexibility to work any shift\b/i.test(text)) {
                notes.push('Valid driver’s license and good driving record required.');
            } else if (/\bMust maintain a valid driver['’]s license and good driving record as some travel may be required for client shoots and production meetings\b/i.test(text)) {
                notes.push('Valid driver’s license and good driving record required.');
                notes.push('Travel for client shoots and production meetings may be required.');
            }
        }
        return notes;
    }

    function roleRepresentation(lines) {
        // Require a statement about this opening, not benefits boilerplate,
        // references to union crews or a list of protected characteristics.
        const labels = new Set();
        for (const line of lines) {
            if (!/\b(?:union|guild|newsguild|represented)\b/i.test(line)) continue;
            const status = line.match(/^(?:Business Area: [^.!?]{1,90} Job Category: [^.!?]{1,90} )?Union Status:\s*(Union|Non-Union) role(?:\.?$|(?=\s+Base Pay Range:))/i);
            if (status) labels.add(/^non/i.test(status[1]) ? 'Non-union role' : 'Union role');
            if (/^(?:Salary minimum: \$[\d,]+\s+salary maximum: \$[\d,]+\s+)?This is a Guild position\.?$/i.test(line)) labels.add('Guild position');
            const rep = line.match(/^This (?:position|role) is represented by the (NewsGuild of (?:NY|New York)|WGA East)\.?$/i);
            if (rep) labels.add('Represented by ' + rep[1].replace(/ of NY$/i, ' of New York'));
            const agreement = line.match(/^This is a union-represented role covered under the terms of a collective bargaining agreement with (\(select one\): )?(SAG-AFTRA|NABET-CWA DMU)\.?$/i);
            if (agreement) labels.add(agreement[1] ? 'Union-represented' : 'Represented by ' + agreement[2]);
            if (/^This is a position covered under the Writers Guild of America, East, Collective Bargaining Agreement\.?$/i.test(line)) {
                labels.add('Represented by Writers Guild of America, East');
            }
            if (/^This role is a part of the Vox Media Union, represented by the Writers Guild of America, East\.?$/i.test(line)) {
                labels.add('Represented by Writers Guild of America, East');
            }
        }
        return labels.size === 1 ? [...labels][0] : '';
    }

    // The card can already say "weekends" while omitting holidays or
    // specific extra duties. Add one short line in the expanded job only.
    function additionalTiming(lines, workplace) {
        const already = workplace.join(' ');
        const signal = /\b(?:holidays?|travel\s+(?:approximately|about|roughly)|odd\s+hours)\b/i;
        if (!lines.some(line => signal.test(line))) return;
        let optional = false;
        const context = n => (lines[n] || '').replace(/\s+/g, ' ').trim();
        for (let i = 0; i < lines.length; i++) {
            const text = context(i);
            if (/^(?:preferred|desired|optional|nice to have|bonus|a plus|would be helpful|additional preferred|desirable)\b/i.test(text)) optional = true;
            if (/^(?:working conditions|responsibilities|essential duties(?: include)?|(?:required|basic|minimum) qualifications)[: ]?$/i.test(text)) optional = false;
            if (optional || !signal.test(text) ||
                /\b(?:not|never|without|unless|except|if|only|optional|preferred|benefits?|limited to|instead of|employees who|doesn[’']t|don[’']t|was|previously|historically|other departments|another team|examples? of|could|might|may|rarely|for example|waived|paid holidays?|instead|otherwise|subject to|can be waived|may opt out|or equivalent|voluntary|volunteer|no)\b/i.test(text)) continue;
            let j = i + 1;
            while (j < lines.length && !context(j)) j++;
            if (/^(?:if|unless|except|only|or|not|this is|this applies|(?:staff|employees?|candidates?|you|we) (?:may|can|might|can choose|can opt)|when |as a (?:voluntary|preferred)|other roles|restricted to|for the purposes of|exceptions? (?:include|may)|opt out|preferred(?=\.?$)|subject to|otherwise|provided that|in lieu of|a waiver|voluntary|as an alternative|waived)\b/i.test(context(j).replace(/^[•·-]\s*/, ''))) continue;

            // Preserve both rates and their shared period. They can describe
            // different commitments. Do not silently combine mixed periods.
            const travel = text.match(/^Ability to travel (?:approximately|about|roughly) (once|twice) per (week|month|quarter|year), (?:attend|participate in) (?:approximately|about|roughly) ((\d{1,2}|[a-z]{3,5}) to (\d{1,2}|[a-z]{3,5}) (?:events|meetings|productions|shoots)) per \2, and (occasionally|sometimes) work outside (?:traditional|regular|normal) business hours(?: to support [^.!?]{6,100})?\.?$/i);
            if (travel && !/\b(?:once|twice|events?|meetings?|shoots?|weekly|monthly|quarterly|annually)\b/i.test(already)) {
                const [, rate, period, duties, low, high, frequency] = travel.map(word => word.toLowerCase());
                const count = n => /^[1-9]\d?$/.test(n) ? Number(n) :
                    'one two three four five six seven eight nine ten'.split(' ').indexOf(n) + 1;
                if (!count(low) || count(low) >= count(high)) continue;
                return 'Ability to travel about ' + rate + ' a ' + period + ', attend about ' + duties + ' per ' +
                    period + ' and ' + frequency + ' work outside normal business hours.';
            }
            // Never infer what "do so" refers to from a title or schedule alone.
            if (/^Available to do so at odd hours and in difficult circumstances\.?$/i.test(text) && !/\bodd hours\b/i.test(already)) {
                const previous = context(i - 1).match(/^(?:Troubleshoots?|Resolves?) (remote (?:production|broadcast|recording|studio) (?:problems|issues|failures)) as they (?:arise|appear|occur)\.?$/i);
                if (previous) return 'Availability to troubleshoot ' + previous[1].toLowerCase() + ' at odd hours and in difficult circumstances.';
            }
            if (/\bholidays?\b/i.test(already) || !/\bweekends?\b/i.test(already)) continue;
            if (/^(?:The (?:leader|candidate|person) in this role|You|Candidates?) must be willing to work (?:on )?weekends, holidays, and (?:different|varying) shifts (?:throughout the work week )?(?:as necessary|as needed)(?: to ensure [^.!?]{10,120})?\.?$/i.test(text)) {
                return 'Must be willing to work holidays and different shifts as needed.';
            }
            if (!/\b(?:occasionally|potentially|potential|sometimes|as available)\b/i.test(text) &&
                /^You will\b[^.!?]{15,280} (?:provide|providing) (?:additional )?support for (?:stories|coverage) that (?:move or break|develop or break) at night, on weekends or holidays\.?$/i.test(text)) {
                return 'Support for developing or breaking stories can include holidays.';
            }
        }
    }

    function postingNotes(opp) {
        if (postingNotesCache.has(opp)) return postingNotesCache.get(opp);
        const allLines = postingLines(opp);
        const lines = allLines.filter(line => (line.length >= 15 || /^valid passport\.?$/i.test(line)) && line.length <= 320);
        for (const line of flattenedRequirements(opp)) {
            if (!lines.includes(line)) lines.push(line);
        }
        const alternative = remoteOffice(opp, lines);
        const remoteTravel = opp.is_remote ? lines.find(line =>
            /^remote (?:ok|allowed|permitted) with regular travel to [a-z .'-]{2,40}\.?$/i.test(line)) : undefined;
        const workplace = [];
        const possibleRemote = !opp.is_remote && lines.find(line =>
            /^Remote (?:candidates|applicants) may (?:also )?be considered\.?$/i.test(line)) &&
            !lines.some(line => /\b(?:not eligible for remote|no remote work|not a remote role|on[- ]site only)\b/i.test(line));
        const offices = statedOffices(opp);
        const addWork = (line, essential = false) => {
            // An explicit office schedule can coexist with a location restriction and a shift.
            const compact = workplace.includes('Part-time position.') && workplace.some(item =>
                item !== 'Part-time position.' && workHeaders.has(item));
            if (line && workplace.length - Number(compact) < (essential ? 3 : 2) && !workplace.includes(line)) {
                workplace.push(line);
            }
        };
        if (offices.length) {
            const places = offices.map(place => place === 'New York, NY' ? 'New York City' : place);
            addWork('Based in ' + places.join(' or ') + '.', true);
        }
        if (possibleRemote) addWork('Remote candidates may also be considered.', true);
        // A hidden city can still be an explicit requirement or a preferred office.
        addWork(lines.find(line => /\b(?:must|are required to) (?:also )?(?:live|reside|be based) (?:in|within|near)\b/i.test(line)), true);
        addWork(lines.find(line => /\b(?:candidates?|applicants?) (?:should|must) be based on the (?:west|east) coast\b/i.test(line)), true);
        if (locationChoices(opp.location_raw || '').length) {
            addWork(lines.find(line => /\b(?:office|working out of|based (?:in|out of)|work in|location)\b/i.test(line)
                && !/\b(?:salar(?:y|ies)|compensation|pay|benefits|market data|not limited to)\b/i.test(line)
                && /\b(?:only|limited to|for .{1,60} roles? exclusively|preference|preferred)\b/i.test(line)), true);
        }
        addWork(lines.find(line => /\b(?:must be commutable|must live within commuting distance|must be within commuting distance)\b/i.test(line)));
        // Keep employers' qualifications and exceptions intact. A remote role
        // can require local contacts, travel or a specific home base.
        if (opp.is_remote) {
            addWork(alternative?.line, true);
            addWork(remoteTravel, true);
            addWork(lines.find(line => /^[a-z .'-]{2,40} metro area preferred\.?$/i.test(line)));
            addWork(lines.find(line => /\b(?:approved states|location that .{1,45} approves|approved location within|must live in|must reside in)\b/i.test(line)));
            addWork(lines.find(line => /\b(?:travel|in[- ]person meetings)\b.{0,75}\b(?:required|expected|mandatory)\b/i.test(line)
                || /\b(?:ability|willingness) to travel,? as needed\b|\bmust be willing to travel\b/i.test(line)), true);
            addWork(lines.find(line => /\b(?:must|should|need to|are required to) (?:be |live |reside |have |work )?(?:deeply rooted|based in|in |within |near |local to|ties to|connections to)\b/i.test(line)));
            addWork(lines.find(line => /\b(?:remote and based in|remote position based in|in-person meetings|in person meetings|must reside in|must live in)\b/i.test(line)));
            addWork(lines.find(line => /\b(?:must be eligible|must be authorized|must have authorization) to work in\b/i.test(line)));
            addWork(lines.find(line =>
                /^the role may include occasional work at an? (?:[\w.]+ )?office or attendance at offsites, as agreed to with your manager\.?$/i.test(line)), true);
        }
        const schedule = lines.find(line =>
            /\b(?:office|attendance|on[- ]site)\b/i.test(line) &&
            /\b(?:[1-5]|one|two|three|four|five)\s+(?:days?|times?)\s+(?:a|each|per)\s+week\b|\b(?:monday|tuesday|wednesday|thursday|friday) (?:through|to|and) (?:tuesday|wednesday|thursday|friday)\b|\bhybrid [1-5]x a week\b/i.test(line))
            || lines.find(line => /\b\d{1,2}\s*(?:-|–|to)\s*\d{1,2}\s+hours? (?:per|a|each) week\b/i.test(line));
        const { term, duration } = workTerm(lines);
        const { shift, hours } = workShift(lines);
        const days = lines.find(line => /\b(?:schedule|shift|work|role|position)\b/i.test(line)
            && !/\b(?:deadline|apply|applications?|interviews?|broadcasts? at|airs? at)\b/i.test(line)
            && workDays.test(line));
        const early = lines.find(line =>
            /^Comfort (?:with an early schedule and pace of live shows|working at the pace and early schedule of news programming)\.?$/i.test(line));
        const occasional = lines.find(line =>
            /^(?:the|this) (?:role|position) will at times (?:include|involve) (?:night, early-morning, and weekend|weekend, night, and early-morning) work\.?$/i.test(line)
            || /\bincludes some night and\/or weekend work as needed\.?$/i.test(line));
        const specificHours = lines.find(line =>
            /^Work a variety of shifts, including weekends and evenings\.?$/i.test(line)
            || /^Must be willing to work overtime, nights, holidays, and weekends, often with short notice\.?$/i.test(line)
            || /^Flexibility to work extended hours\.?$/i.test(line)
            || /^Flexibility to work a schedule that includes regular weekend shifts\.?$/i.test(line)
            || shiftAvailability.test(line)
            || /^Flexibility to work early mornings and accommodate changing production schedules\.?$/i.test(line));
        const weekends = occasional || specificHours || lines.find(line =>
            line !== shift && line !== days && /\b(?:work(?:ing)?|schedule|shifts?|hours?|overtime|coverage)\b/i.test(line)
            && /\b(?:must|may|(?:can|could|will likely) include|expected|require[ds]?|willing(?:ness)?|ability to|able to|flexibility|regular weekend)\b/i.test(line)
            && /\b(?:weekends?|evenings?|nights?|overnights?|holidays?|overtime)\b/i.test(line)
            && !/\b(?:not required|no weekends?|optional|benefits?|time off|paid holidays?)\b/i.test(line));
        const extraDay = lines.find(line => /^Applicants must be willing to work in [a-z ,]{2,44} a minimum of 4 days\/week, with potential for 5-days\/week in [a-z ]{2,44}\.?$/i.test(line));
        addWork(extraDay || schedule, true);
        addWork(shift || days || weekends, true);
        if (shift || days) addWork(weekends, true);
        addWork(early);
        let mode = !opp.is_remote && lines.find(line => line !== 'Part-time position.' && workMode(line));
        const studio = !opp.is_remote && !possibleRemote && !schedule && !mode && lines.find(line => {
            const match = line.match(requiredStudio);
            return match && cityKey(match[1]) === cityKey(getLocation(opp));
        });
        const requirement = !schedule && !mode && !studio && !possibleRemote && requiredAttendance(opp, lines);
        const onsite = studio || (!opp.is_remote && lines.find(onSiteRequirement));
        const partTime = lines.find(line => line === 'Part-time position.');
        const remoteDay = !opp.is_remote && lines.find(line =>
            /\b(?:option of|option to|may|can|allowed to)\b.{0,35}\b(?:work(?:ing)? remotely|work(?:ing)? from home)\b.{0,32}\b(?:one|two|three|[1-3]) days? (?:per|a|each) week\b/i.test(line)
            && !/\b(?:not|no|never)\b/i.test(line));
        const variable = lines.find(line => /\bno (?:requirement for a |guarantee of a )?regular schedule\b/i.test(line));
        const weekly = lines.find(line =>
            /\b(?:regular attendance in the office each week|weekly in[- ]office attendance)\b/i.test(line)
            && !/\b(?:not|no|never)\b/i.test(line));
        if (studio) addWork(studio, true);
        if (requirement) addWork(requirement.line, true);
        if (schedule && mode && /^this is a hybrid role based in\b/i.test(mode)) addWork(mode, true);
        if (!schedule && !requirement) addWork(weekly || remoteDay || mode || onsite || lines.find(line =>
            /\b(?:work in[- ]office|work on[- ]site|hybrid (?:position|schedule)|requires in[- ]office|in[- ]office presence|in[- ]office expectations)\b/i.test(line)
            && !/\b(?:no regular|no in[- ]office|remote and based)\b/i.test(line)));
        addWork(partTime, true);
        addWork(variable, true);
        addWork(lines.find(line =>
            /^(?:must have the ability to work any shift, any day of the week|(?:flexibility|flexible|ability) to work any shift)\.?$/i.test(line)), true);
        const travelLimit = lines.find(line =>
            /^(?:ability|willingness) to travel up to (?:[1-9]\d?|100)%(?: of the time)?\.?$/i.test(line));
        const travel = lines.find(line =>
            /^must be willing to (?:work in [a-z ,.]{2,48} and )?travel as needed(?: for special assignments)?\.?$/i.test(line)
            || /^ability to travel with short notice both domestically and internationally\.?$/i.test(line)
            || /^travels on international assignments to support and\/or coordinate and\/or train reporting teams\.?$/i.test(line)
            || /^travel for client shoots and production meetings may be required\.?$/i.test(line)
            || /^willingness to travel and work outside traditional business hours when productions require it\.?$/i.test(line)
            || /^regardless of where you choose to work from, you may be expected to travel to other locations from time to time to perform the duties of your position\.?$/i.test(line)
            || /^(?:monthly travel will be required for candidates based outside of [a-z .-]{2,50}|travel \(domestic and international\) for production is required as needed|(?:availability|ability|willingness|flexibility) to travel (?:domestically and internationally|for field shoots)(?:, [^.!?]{10,120})?|available to work flexible hours and travel out of town on an as-needed basis)\.?$/i.test(line)
            || /^candidates must be willing to work flexible hours and frequently travel domestically and internationally as needed\.?$/i.test(line)
            || /^ability to support key events, including occasional travel, evenings,? and weekends\.?$/i.test(line));
        const project = lines.find(line => temporaryProject.test(line));
        const contract = lines.some(line => contractEngagement.test(line));
        const time = lines.find(line => weeklyHours.test(line));
        const nights = lines.find(line => studioNights.test(line));
        // A temporary contract or explicit hour requirement should never
        // disappear just because there are also office and travel rules.
        if (project && !workplace.includes(project)) workplace.push(project);
        if (time || contract) workplace.push(time || 'Contract engagement.');
        addWork(travelLimit || travel || lines.find(line =>
            /\b(?:travel frequently|frequent travel|travel on short notice|travel regularly|make periodic visits (?:to|there))\b/i.test(line)
            && !/\b(?:no|not|without|optional|rarely)\b/i.test(line)), true);
        addWork(nights, true);
        if (travel && !workplace.some(line => /\btravels?\b/i.test(line))) workplace.push(travel);
        addWork(term);
        addWork(lines.find(line =>
            /\b(?:must|requires?|required|expected|willingness|may include|may be required)\b/i.test(line)
            && /\b(?:nights? and weekends?|weekend coverage|working weekends?|evening or weekend work|weekends? as needed|in-person meetings|travel to .{1,55}required)\b/i.test(line)));
        const changingShifts = lines.find(line =>
            /^Flexibility to work overtime and alter shifts\/days off to accommodate projects and departmental objectives\.?$/i.test(line));
        if (changingShifts && !workplace.includes(changingShifts)) workplace.push(changingShifts);
        if (lines.some(line => /^Flexibility in scheduling to accommodate varying travel demands, including weekends and holidays\.?$/i.test(line))
            && !workplace.some(line => /\bweekends?\b/i.test(line))) {
            workplace.push('Travel may include weekends and holidays.');
        }
        const timing = additionalTiming(allLines, workplace);
        if (timing) workplace.push(timing);
        if (lines.some(line => /^No relocation assistance will be provided\.?$/i.test(line))) {
            workplace.push('No relocation assistance.');
        }
        if (payNotes(opp).hourBasis) workplace.push('Weekly hours may vary with business needs.');
        const noBenefits = lines.find(line => /^This is a non-staff, fixed term position without benefits based in [a-z ,.'-]{2,54}\.?$/i.test(line));
        if (noBenefits) workplace.push(noBenefits);
        const sourceClosing = opp.closing_at == null && opp.closing_date == null && opp.is_active === true ?
            employerDeadline(opp, allLines) : '';
        const apply = applicationDetails(lines, allLines, sourceClosing || (opp.closing_at && closingLabel(opp)));
        if (opp.closing_at == null && opp.closing_date == null && !sourceClosing &&
            /\bThe application window is 30 days from the date job is posted, unless the number of applicants requires it to close sooner or later\./i.test(listingDescription(opp))) {
            apply.push('Usually open for 30 days after posting. It may close earlier or later.');
        }
        // An eligibility requirement belongs in the application section only.
        const eligibility = workplace.findIndex(line => apply.includes(line));
        if (eligibility !== -1) workplace.splice(eligibility, 1);
        if (lines.includes('Valid driver’s license, proof of insurance and a clean driving record required.')) {
            apply.push('Valid driver’s license, proof of insurance and a clean driving record required.');
        }
        const employerHybrid = opp.employer_workplace === 'hybrid' || taggedHybrid(opp, schedule);
        // Preserve stronger terms and do not displace a schedule or travel note.
        if (!mode && !schedule && !requirement && !onsite && !possibleRemote && !weekly && !remoteDay &&
            workplace.length < 2 && employerHybrid) {
            mode = 'Hybrid position.';
            addWork(mode);
        }
        const notes = { requirement, sourceClosing, employerHybrid, representation: roleRepresentation(lines), workplace, apply, lines, allLines, schedule, duration, hours, term, shift, onsite, mode, partTime, remoteDay, weekly,
            alternative, remoteTravel, travelLimit, offices, possibleRemote, early, occasional, project, contract, time, nights, studio, noBenefits };
        postingNotesCache.set(opp, notes);
        return notes;
    }

    function officeDayCount(count) {
        return Number(count) || ['one', 'two', 'three', 'four', 'five'].indexOf(count.toLowerCase()) + 1;
    }

    // Keep the card and the search on the same reading of the employer's policy.
    function officeAttendance(opp) {
        const { schedule, workplace } = postingNotes(opp);
        if (workplace.some(line => /\bminimum of 4 days\/week, with potential for 5-days\/week\b/i.test(line))) {
            return { days: 4, minimum: true, unit: 'day', extraDay: true };
        }
        if (!schedule || !/\b(?:office|on[- ]site)\b/i.test(schedule)) return null;
        // “Office A or B” is a choice of workplace. “Two or three days”
        // is an uncertain attendance requirement and should stay verbatim.
        const policy = schedule.replace(/\bone of our .{1,130} locations\b/i, 'an office');
        if (/\b(?:no|not|may|can|could|optional|up to|at most|less than|depending|unless|either|or)\b/i.test(policy)) return null;
        const localOnly = /^if you (?:are|live) within commuting distance of (?:our|the) [^,]{1,65} office,/i.test(policy);
        if (!localOnly && /\b(?:if|when|subject to|depending on|provided that)\b/i.test(policy)) return null;
        const range = policy.match(officeDays);
        if (range && !/\b(?:usually|minimum|at least|also|except|but|some|rotating)\b/i.test(policy)) {
            return { range };
        }
        const matches = [...schedule.matchAll(/\b([1-5]|one|two|three|four|five)\s+(days?|times?)\s+(?:a|each|per)\s+week\b/gi)];
        if (matches.length !== 1 || /\b(?:[1-5]|one|two|three|four|five)\s*(?:[-–]|to)\s*[1-5a-z]+\s+(?:days?|times?)\b/i.test(schedule)) return null;
        // Office opening hours, a team's broadcast schedule and an employee's
        // remote days are different from required attendance.
        const before = schedule.slice(0, matches[0].index);
        if (/\b(?:open|opens|opening hours|interviews?|interviewing|broadcasts?|airs?|publishes|visitors?|office hours)\b/i.test(policy) ||
            /\b(?:remotely|remote work|from home|wfh|work from anywhere)\b/i.test(before)) return null;
        // Don't turn a temporary, typical or variable schedule into a promise.
        if (/\b(?:typically|usually|normally|generally|potential(?:ly)?|possible|around|roughly|approximately|varies|additional days?|during (?:production|launch)|(?:the )?first (?:week|month)|increase to)\b/i.test(policy)) return null;
        const count = matches[0][1].toLowerCase();
        const days = officeDayCount(count);
        const minimum = /\b(?:minimum|at least|no fewer than)\b/i.test(schedule);
        const unit = /^time/i.test(matches[0][2]) ? 'visit' : 'day';
        return { days, minimum, localOnly, unit };
    }

    function officeSummary(opp) {
        const { schedule, nights, studio, workplace, mode } = postingNotes(opp);
        if (studio) return 'In person at the ' + studio.match(requiredStudio)[2];
        if (nights) {
            const [, studio, value] = nights.match(studioNights);
            const count = officeDayCount(value);
            return count + (count === 1 ? ' night' : ' nights') + '/week at ' + studio;
        }
        const remoteAllowance = schedule?.match(/^Hybrid [1-5]x a week[- ]+\([^)]{1,50}\) In-office Expectations: This position is hybrid in-office, with the ability to work remotely for up to ([1-3]) days? per week\.?$/i);
        if (remoteAllowance) {
            const count = remoteAllowance[1];
            return 'Hybrid · Up to ' + count + (count === '1' ? ' remote day' : ' remote days') + '/week';
        }
        if (workMode(mode || '') === 'Hybrid' && workplace.some(line =>
            /^Due to the nature of video production, the position may require more than four days per week in the office, as well as occasional weekend work\.?$/i.test(line))) {
            return 'Hybrid · May exceed 4 office days/week';
        }
        const attendance = officeAttendance(opp);
        if (!attendance) return postingNotes(opp).requirement?.label || '';
        const { days, minimum, unit, range, localOnly, extraDay } = attendance;
        if (extraDay) return '4 office days/week · Possibly 5';
        if (range) return range[1].slice(0, 3) + '–' + range[2].slice(0, 3) + ' in office';
        const base = locationChoices(opp.location_raw || '').length ?
            schedule.match(/\bbased in ([a-z ]{2,30}) and include/i)?.[1] : '';
        const where = localOnly ? ' if local' : ' in ' + (base ? base + ' ' : '') + 'office';
        return days + (minimum ? '+' : '') + ' ' + unit + (days === 1 ? '' : 's') + '/week' + where;
    }

    function weeklyHoursLabel(line) {
        const [, type, count] = line.match(weeklyHours);
        return (/^minimum/i.test(type) ? 'At least ' : 'Average ') + count + ' hours/week';
    }

    function localSchedule(opp, line) {
        // Hide only the familiar city. Never remove a choice of offices,
        // a commute condition or a limit on who can use an arrangement.
        if (state.sharedId || !cardLocation(opp).familiar) return '';
        const local = line.match(/^(?:(?:This is (?:an in-office|a hybrid|a temporary(?: \([^()]{2,14}\))?(?: in-office)?) position|These are in-office positions),? based in|This (?:role|position) is based in|Hybrid work schedule based in|Ability to work in person in our) ([a-z ]{2,40}?(?:, [A-Z]{2})?)(?: office)?,? ((?:and |with |[1-5]|one |two |three |four |five ).+)$/i);
        if (!local) return '';
        const [, city, rule] = local;
        const home = cityKey(getLocation(opp).replace(/ · Hybrid$/, ''));
        if (cityKey(city) !== home) return '';
        if (/^and (?:follows|operates on) a hybrid (?:work )?schedule\.?$/i.test(rule)) return 'Hybrid.';
        const count = officeSummary(opp);
        if (!count) return '';
        const attendance = /^(?:(?:and )?(?:includes?|with) regular attendance (?:in the office )?|and requires (?:working in the office )?|and (?:follows|operates on) a hybrid (?:work )?schedule,? with |with an expectation of working in the office |and will require )?(?:[1-5]|one|two|three|four|five) days? (?:a|each|per) week(?: in the office| of attendance in our [a-z ]{1,36} office)?\.?$/i;
        if (!attendance.test(rule)) return '';
        const other = rule.match(/attendance in our (.*?) office/i);
        if (other && cityKey(other[1]) !== home) return '';
        const duration = postingNotes(opp).duration || (/\btemporary\b/i.test(line) ? 'Temporary' : '');
        return [duration, /\bhybrid\b/i.test(line) ? 'Hybrid' : '', count].filter(Boolean).join(' · ') + '.';
    }

    function otherWorksite(opp, line) {
        if (!line || !requiredOnSite.test(line)) return '';
        const city = line.match(/worksite in ([a-z .'-]{2,44}, [a-z]{2})\.?$/i)?.[1];
        return city && cityKey(city) !== cityKey(getLocation(opp)) ? city : '';
    }

    function newsroomOption(opp, line, showOffice = false) {
        // A listing can name Burbank in its location field but explicitly
        // offer a Los Angeles newsroom. Keep the original office list intact.
        if (opp.is_remote || !line || !hybridOffice.test(line) || !/\bour newsroom in Washington,? D\.?C\.? or Los Angeles\b/i.test(line)) return '';
        const places = getLocation(opp).split(' · ').map(cityKey);
        if (!places.includes('burbank ca') || !places.includes('washington dc')) return '';
        if (!showOffice && !cardLocation(opp).place) return 'Hybrid · Washington, DC or Los Angeles newsroom';
        return 'Hybrid · Los Angeles newsroom option';
    }

    function workNote(opp, line) {
        if (workHeaders.has(line)) return workHeaders.get(line);
        if (/^Flexibility to work a schedule that includes regular weekend shifts\.?$/i.test(line)) {
            return 'Must be available for regular weekend shifts.';
        }
        if (/^Available for early mornings, nights, overnights, weekends, holidays\.?$/i.test(line)) {
            return 'Availability for early mornings, nights, overnights, weekends and holidays.';
        }
        if (/^Flexibility to work early mornings and accommodate changing production schedules\.?$/i.test(line)) {
            return 'Early mornings and changing production schedules.';
        }
        if (/^Flexibility to work overtime and alter shifts\/days off to accommodate projects and departmental objectives\.?$/i.test(line)) {
            return 'Overtime and changes to shifts or days off may be needed.';
        }
        if (/^Applicants must be willing to work in [a-z ,]{2,44} a minimum of 4 days\/week, with potential for 5-days\/week in [a-z ]{2,44}\.?$/i.test(line)) {
            return 'At least 4 days in the office per week, possibly 5.';
        }
        if (/^Ability to travel with short notice both domestically and internationally\.?$/i.test(line)) {
            return 'Domestic and international travel on short notice.';
        }
        if (officeOption.test(line)) return 'On-site';
        if (requiredOnSite.test(line)) {
            const city = otherWorksite(opp, line);
            return 'Full-time on-site' + (city ? ' in ' + city : '') + '.';
        }
        if (/^This is a non-staff, fixed term position without benefits based in /i.test(line)) {
            return 'Fixed-term, non-staff position without benefits.';
        }
        if (/^regardless of where you choose to work from, you may be expected to travel to other locations/i.test(line)) {
            return 'Occasional travel may be required.';
        }
        if (/^travels on international assignments to support and\/or coordinate and\/or train reporting teams\.?$/i.test(line)) {
            return 'International travel to support reporting teams.';
        }
        if (weeklyHours.test(line)) {
            const { contract, lines } = postingNotes(opp);
            const agency = contract && lines.some(item => contractEngagement.test(item) && /\bbenefited contract engagement\b/i.test(item))
                && lines.some(item => /^The individual selected for this role will be an employee of that third-party agency and not the [A-Z]{2,8}\.?$/.test(item))
                && lines.some(item => /^All compensation, benefits, and other terms and conditions of employment are handled by the agency\.?$/i.test(item))
                && lines.some(item => /^The assignment to provide services to the [A-Z]{2,8} will be limited in duration but may be extended for an additional period by agreement between the [A-Z]{2,8} and the agency\.?$/.test(item));
            const terms = agency ? 'Agency contract with benefits. Limited term, possible extension. ' :
                contract ? 'Contract engagement. ' : '';
            return terms + weeklyHoursLabel(line) + '.';
        }
        const requirement = postingNotes(opp).requirement;
        if (requirement?.line === line) return requirement.label + '.';
        if (requiredStudio.test(line)) return 'In person at the ' + line.match(requiredStudio)[2] + '.';
        const nights = line.match(studioNights);
        if (nights) return 'In person at ' + nights[1] + ' ' + nights[2].toLowerCase() + (/\b(?:1|one) night\b/i.test(line) ? ' night a week.' : ' nights a week.');
        const single = line.match(/^The employee will be required to be in the office at the ([a-z .,'-]{2,44}) location (at least [1-5](?:[-–][1-5])? days a week)\.?$/i);
        if (single && !opp.is_remote && cityKey(single[1]) === cityKey(getLocation(opp))) {
            return 'In the office ' + single[2] + '.';
        }
        const preference = line.match(/^This position is based out of ([a-z .,'-]{2,44}) \(preference\) or ([a-z .,'-]{2,44})\.?$/i);
        if (preference && !opp.is_remote) {
            const places = getLocation(opp).split(' · ').map(cityKey);
            if (places.length === 2 && preference.slice(1).every(city => places.includes(cityKey(city))) && cardLocation(opp).place) {
                return preference[1] + ' preferred.';
            }
        }
        const local = localSchedule(opp, line);
        if (local) return local;
        if (/^this position is full-time and could include some nights, weekend and holiday work\.?$/i.test(line)) {
            return 'Full-time. Nights, weekends and holidays possible.';
        }
        const simpleOffice = line.match(/^(?:On-site: This is an on-site|This is a hybrid) role based in ([^.!?]+)\.?$/i);
        if (simpleOffice && !opp.is_remote) {
            const offices = getLocation(opp).split(' · ').map(cityKey);
            const named = simpleOffice[1].split(/\s+or\s+/i).map(cityKey);
            if (offices.length === named.length && named.every(city => offices.includes(city))) {
                return /^On-site/i.test(line) ? 'On-site' : 'Hybrid';
            }
        }
        const coast = line.match(/^(Candidates should be based on the (?:West|East) Coast) [–—-] the time zone of almost our entire team\.$/i);
        if (coast) return coast[1] + '.';
        const { alternative, shift, hours, early, occasional } = postingNotes(opp);
        if (line === early) return 'Early schedule.';
        if (line === occasional) return /early-morning/i.test(line)
            ? 'Some nights, early mornings and weekends.' : 'Nights or weekends as needed.';
        if (hybridOffice.test(line)) return (newsroomOption(opp, line) || 'Hybrid') + '.';
        if (alternative?.line === line) return remoteOfficeLabel(alternative) + '.';
        if (line === shift && (shiftHeading.test(line) || /^(?:The standard work schedule for this opportunity is|The shift for this position will start out on|The (?:anticipated )?weekly work schedule is)\b/i.test(line))) {
            return hours + '.';
        }
        if (/^WORK OPTION:\s*/i.test(line)) {
            const policy = line.replace(/^WORK OPTION:\s*/i, '').split(/\s+_{3,}/)[0];
            return policy.replace(/^The .{1,40} currently provides eligible employees the option of working remotely /i,
                'Eligible employees may work remotely ');
        }
        const weekly = line.match(/^This position is based in ([^,.]+) and includes regular attendance in the office each week\.$/i);
        if (weekly) {
            const city = weekly[1];
            if (cityKey(city) === cityKey(opp.city || '') && cardLocation(opp).familiar) {
                return 'Weekly office attendance.';
            }
            return 'Weekly office attendance in ' + city + '.';
        }
        const visits = line.match(/^The person will also work closely with our bureau in ([^,.]+) and make periodic visits there\.$/i);
        if (visits) return 'Periodic visits to the ' + visits[1] + ' bureau.';
        if (/^An as-needed employee is hired to work on a daily basis with no requirement for a regular schedule\.$/i.test(line)) {
            return 'Daily assignments with no regular schedule.';
        }
        // Only shorten an attendance sentence if the card already lists
        // exactly those offices. Keep any extra conditions in the original.
        const attendance = line.match(/^The employee will be required to be in the office at one of our (.+) locations ((?:at least )?(?:\d+|one|two|three|four|five) days? (?:a|each|per) week)\.?$/i);
        if (attendance) {
            const offices = locationChoices(opp.location_raw || '').map(cityKey);
            const listed = locationChoices(attendance[1].replace(/;\s*or\s+/gi, ';')).map(cityKey);
            if (offices.length && listed.length === offices.length && listed.every(city => offices.includes(city))) {
                return 'In the office ' + attendance[2] + '.';
            }
        }
        return line.replace(/^The employee must also reside in /i, 'Must live in ')
            .replace(/^The standard work schedule for this opportunity is /i, '');
    }

    function appendPostingNotes(opp, body) {
        const { workplace, apply } = postingNotes(opp);
        const preferred = state.sharedId && preferredOffice(opp, getLocation(opp));
        for (const [name, title, lines] of [
            ['pp-work', 'Location and schedule', preferred?.details || workplace],
            ['pp-apply-tip', 'Application details', apply],
        ]) {
            if (!lines.length) continue;
            const note = document.createElement('div');
            note.className = name;
            appendDataCell(note, 'pp-section-lbl', title);
            const details = lines.map(line => name === 'pp-work' ? workNote(opp, line) :
                line.replace(/^Materials to Submit: Please submit a cover letter in addition to your resume\.$/i, 'Include a résumé and cover letter.')
                    .replace(/^Within your cover letter, please respond to the following prompt:\s*[‘“"']?/i, '')
                    .replace(/^Please submit a cover letter answering the following prompt:$/i, 'Answer these questions in your cover letter.')
                    .replace(/^In your cover letter, share /i, 'In your letter, share '));
            if (name === 'pp-apply-tip' && lines.some(line => /^Within your cover letter, please respond to the following prompt:\s*[‘“"']/i.test(line))) {
                const last = details.length - 1;
                details[last] = details[last].replace(/([.!?])[’”"']$/, '$1');
            }
            const part = lines.indexOf('Part-time position.');
            const mode = lines.findIndex(line => line !== 'Part-time position.' && workHeaders.has(line));
            if (part >= 0 && mode >= 0) {
                details[mode] += ' · ' + details[part];
                details.splice(part, 1);
            }
            for (const line of details) {
                const p = document.createElement('p');
                p.textContent = line;
                note.appendChild(p);
            }
            body.appendChild(note);
        }
    }

    const optionalQualification = /\b(?:preferred|optional|a plus|nice to have|not required|not necessary|a bonus|desired|helpful)\b/i;

    const genericIntro = /^(?:this (?:role|position) (?:is with|may (?:also )?qualify for|(?:is|may be) eligible for)|as an employee of |if you are (?:a |an )?(?:current|existing) employee|(?:we|the company) (?:offer|provide) (?:a |an )?(?:competitive |comprehensive )?(?:benefits|compensation))/i;
    const roleHeading = /^(?:job description|position summary|about the role|what you will do|(?:key )?responsibilities)\s*[:–-]\s*/i;

    function qualificationPreference(allLines, item) {
        const index = allLines.findIndex(line => line.includes(item));
        // Some posts put a trailing “Optional.” in its own sentence.
        if (index >= 0 && /^optional\.$/i.test(allLines[index + 1] || '')) return 'Optional';
        for (let i = index - 1; i >= 0; i--) {
            const heading = allLines[i].match(/^(preferred|optional|desired|required|basic|minimum|nice to have)(?: (?:qualifications|education|experience|skills))?:?$/i);
            if (!heading) continue;
            if (/^(?:required|basic|minimum)$/i.test(heading[1])) break;
            return heading[1][0].toUpperCase() + heading[1].slice(1).toLowerCase();
        }
        return '';
    }

    function roleExcerpts(opp) {
        const { workplace, apply, lines, allLines } = postingNotes(opp);
        const highlights = [];
        const duties = [];
        const supplemental = [];
        let followingExamples = false;
        const directDuty = /^(?:this person|they|the (?:creative director|selected editor|[^.]{1,50} managing editor)) will (?:research|oversee|produce|create|manage|write|edit|guide|play a (?:central|key|critical|integral) role|also work|lead|coordinate|design)\b/i;
        const flatHeading = /^(?:(?:key )?responsibilities(?:(?: will)? include)?|(?:newsletter|content|copy) editing)\s*:\s*/i;
        for (const original of lines) {
            const line = original.replace(roleHeading, '');
            if (line.length < 24 || line.length > 245 || employerIntro.test(line)) continue;
            // A heading with no example or action is not a useful highlight.
            if (/:\s*$/.test(line)) {
                followingExamples = /\b(?:examples of (?:the )?(?:kinds of )?stories|following responsibilities)\b/i.test(line);
                if (followingExamples || roleVerb.test(line)) continue;
            }
            if (/\b(?:vaccinat(?:ed|ion)|reference checks?|background checks?|request (?:a )?reasonable accommodation)\b/i.test(line)) continue;
            // Leave preferences to the qualification formatter so a heading
            // omitted from the short list cannot turn them into requirements.
            if (/\b(?:years?|yrs)\b/i.test(line) &&
                (optionalQualification.test(line) || qualificationPreference(allLines, original))) continue;
            if (apply.includes(original) || workplace.includes(original) || genericIntro.test(line)) continue;
            if (/\$\s*\d|\b(?:salary range|pay range|base pay|compensation package|estimate of what we expect to pay)\b/i.test(line)) continue;
            if (/^(?:(?:this|the) (?:role|position|job)|it) (?:is|will be) based in [^!?]{1,110}\.?$/i.test(line)) continue;
            if (/\b(?:we encourage you to apply|we are accepting applications|if you[’']re excited about this (?:role|position))\b/i.test(line)) continue;
            const cleanDuty = line.replace(flatHeading, '').replace(flatHeading, '');
            if (directDuty.test(line) || /^our (?:senior )?(?:producers|editors|directors) are equally comfortable presenting\b/i.test(line)
                || (cleanDuty !== line && roleVerb.test(cleanDuty))) {
                supplemental.push(cleanDuty);
            }
            // Named assignments can follow a job title instead of starting with a verb.
            if (/^the (?:[a-z]+ ){0,4}producer (?:will (?:produce|film|record|write|edit|develop)|crafts)\b/i.test(line)) {
                duties.push(line);
                if (highlights.length < 3 && !highlights.includes(line)) highlights.push(line);
                continue;
            }
            if (followingExamples && /^(?:analy[sz]e|generate|work across)\b/i.test(line)) {
                duties.push(line);
                continue;
            }
            if (!roleVerb.test(line) && !roleContext.test(line)
                && !/\b(?:seeks? (?:a|an) |this (?:producer|editor|reporter) (?:will|must|is) )/i.test(line)) continue;
            if (roleVerb.test(line) && !duties.includes(line)) duties.push(line);
            if (highlights.length < 3 && !highlights.includes(line)) highlights.push(line);
            if (duties.length === 3) break;
        }
        // Prefer the employer's task list when it follows a long introduction.
        if (duties.length >= 2) return [...new Set([...duties, ...highlights])].slice(0, 3);
        // Two introductory sentences about the same job can crowd out an actual task.
        if (/^this role is for a\b/i.test(highlights[1] || '')) {
            const task = supplemental[0] || highlights.find(line => /^you[’']ll (?:develop|produce|write|edit|book|lead|manage|build)\b/i.test(line));
            if (task) {
                const context = /\b(?:studio|team|show|series|department|unit|desk|division) [A-Z]/.test(highlights[1])
                    ? highlights[1] : highlights[0];
                return [task, context, ...highlights.filter(line => line !== task && line !== context)].slice(0, 3);
            }
        }
        if (highlights.length < 3) {
            for (const raw of postingLines(opp)) {
                if (raw.length <= 320) continue;
                const first = raw.match(/^This position requires [^;]{20,165};/i)?.[0];
                if (first) supplemental.push(first.replace(/;$/, '.'));
            }
        }
        if (highlights.length < 3 && supplemental.length >= 2) return [...new Set([...supplemental, ...highlights])].slice(0, 3);
        return [...new Set([...highlights, ...supplemental])].slice(0, 3);
    }

    function getBullets(opp) {
        const roleSummary = getRoleSummaryBullets(opp).filter(line => !employerIntro.test(line));
        if (roleSummary.length) return roleSummary;

        const cls = opp.employer_verified_at && listingDescription(opp) ? null : opp.sentence_classifications;
        if (cls && cls.length) {
            const highlights = cls
                .filter(function(item) { return item.tier === 'highlight' && item.text; })
                .map(function(item) { return stripLeadingSectionHeading(item.text); })
                .filter(line => line && !employerIntro.test(line))
                .slice(0, 4);
            if (highlights.length) return highlights;
        }

        return roleExcerpts(opp);
    }

    function flattenedProducerDuties(opp) {
        // Some station postings combine every bullet on a single line.
        // Keep only complete duties before the explicit requirements heading.
        if (opp.source !== 'workday' || !/\bproducer\b/i.test(opp.title || '')) return [];
        const text = listingDescription(opp).replace(/\s+/g, ' ');
        const end = text.search(/\bRequirements(?: & Skills)?:/i);
        if (end < 0) return [];
        const boundary = /\s*·\s*|\s+(?=(?:Produces|Writes|Approves|Balances|Edits|Interacts|Uses|Collaborates|Shoots|Finds|Reviews|Gathers|Pitches|Ensures|Builds|Performs|Fluent)\b)/;
        const parts = text.slice(0, end).split(boundary);
        const verb = /^(?:Produces|Writes|Approves|Edits|Collaborates|Shoots|Pitches|Assists|Contributes|Execute|Photograph)\b/;
        return parts.map(s => s.trim()).filter(line => verb.test(line) && line.length <= 110
            && !/[.!?]\s+\w|\b(?:no|not|preferred|optional|benefits|salary)\b/i.test(line)).slice(0, 3);
    }

    function experienceRequirement(line) {
        // Keep the employer's wording, including any alternatives or specialties.
        const text = line.replace(/^(?:(?:the skills and experience you bring|the role[’']s minimum qualifications and job requirements|qualifications(?: & experience)?|you have|(?:[\w&/]+ ){1,4}experience:)\s*[:…-]?\s+)+/i, '');
        if (/^Minimum 2 years of experience in the Assignment Desk Possess extensive experience in and proven strategies for sourcing and sharing content through social media\.?$/i.test(text)) {
            return 'At least 2 years on an assignment desk. Extensive experience and proven strategies for sourcing and sharing content on social media.';
        }
        if (text.length > 220 || /\b(?:years old|years of age|years in business|no experience|experience is not required)\b/i.test(text)) return;
        const years = /^(?:(?:a )?minimum(?: of)? |at least |(?:you |candidates )?must have )?(?:\d{1,2}(?:\s*(?:[-–]|to)\s*\d{1,2})?\s*\+?|(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen)(?: \(\d{1,2}\+?\))?)\s*(?:or more )?(?:years?|yrs)\b/i;
        if (!years.test(text)) return;
        if (/\bexperience\b|\b(?:years|yrs) (?:producing|editing|reporting|writing|shooting|managing|working (?:within|in)|as (?:a|an)|running (?:YouTube and\/or social channels|social channels))\b/i.test(text)) return text;
        if (/\b(?:years|yrs) in (?:digital news|editorial|journalism|newsrooms?|broadcast|video|creative\/brand strategy|operating social media|YouTube programming|event marketing|creative direction)\b/i.test(text)) return text;
    }

    function candidateExperience(opp) {
        // A flattened list can put qualifications after a long set of duties.
        // Use just the first complete item and retain an employer's preference.
        const text = listingDescription(opp).replace(/\s+/g, ' ');
        const match = text.match(/\bqualifications of (?:a|the) (ideal|successful) candidate(?: include)?:\s*(\d{1,2}\+? years? .{1,175})/i);
        if (!match) return;
        // A new capitalized item follows the first experience statement in
        // these flattened lists. Lowercase words can still be part of it.
        const first = match[2].split(/\s+(?:A |An |Attention |Mastery |Previous |Prior |Strong )|[.;]\s/)[0].trim();
        if (first.length >= 175 || optionalQualification.test(first)) return;
        const item = experienceRequirement(first);
        if (item) return match[1].toLowerCase() === 'ideal' ? 'Ideally, ' + item : item;
    }

    function additionalExperience(opp, lines) {
        // Keep the full qualifier when only a specialty is preferred, or the
        // employer describes what is typical. Avoid guessing a minimum.
        const optional = /\b(?:not required|optional|not necessary|a bonus|a plus|nice to have|not needed|no experience)\b/i;
        const genericPreference = /\byears?[’']? (?:of )?(?:(?:editing|production|professional|relevant|related|prior) )?experience (?:is )?preferred\b/i;
        for (const line of lines) {
            const text = line.replace(/^(?:·\s*|(?:creative leadership|you have)\s*:?\s+)/i, '');
            const item = text.replace(/^(?:typically, |(?:a )?bachelor[’']s degree and |a college degree and )/i, '');
            if (text.length <= 210 && !optional.test(text) && !genericPreference.test(text) &&
                experienceRequirement(item)) return text;
        }
        // A required specialty need not specify a number of years.
        const heading = lines.findIndex(line => /^(?:basic|required) qualifications:?$/i.test(line));
        if (heading !== -1) {
            const first = lines[heading + 1] || '';
            if (/^Experience (?:producing|in) [^.!?]{15,155}\.?$/i.test(first) && !optional.test(first)) return first;
        }
        // Flattened lists can hide the first experience item beyond the line cap.
        // Only use explicit qualification headings and known item boundaries.
        const text = listingDescription(opp).replace(/\s+/g, ' ');
        // Preserve the alternative to a degree and the station's market caveat.
        const news = text.match(/\bRequirements & Skills:\s*(Bachelor[’']s degree in [^.!?]{5,65}? or an equivalent combination of education and work-related experience)\s+Fluency in English Excellent communication skills, both oral and written(?: with the ability to ad lib when required)?\s+(Minimum (?:\d{1,2}|two|three) years[’']? experience in news (?:operations|reporting) \(Depending on market size\))/i);
        if (news && !optional.test(news[1])) return news[1] + '. ' + news[2] + '.';
        if (opp.source === 'workday' && opp.company_name === 'Nexstar Media Group' &&
            opp.url?.startsWith('https://nexstar.wd5.myworkdayjobs.com/nexstar/job/')) {
            const production = text.match(/\bRequirements & Skills:\s*(Minimum \d{1,2} years commercial, promotion, long form production experience)(?=\s+Must be a positive representative\b)/i);
            if (production) return production[1] + '.';
        }
        // Some employer feeds repeat the title after a requirements heading.
        // Retain a complete requirement only when the next item is identifiable.
        const required = text.match(/\bbasic requirements:\s*([^.!?]{3,85}?)\s+(\d{1,2}(?:[-–]\d{1,2})?\+? years? experience [^.!?]{12,150}? required)(?=\s+Strong [a-z-]+ (?:video )?editing\b)/i);
        if (required && searchText(required[1]) === searchText(opp.title) && !optional.test(required[2])) {
            return required[2].replace(/\bpersonel\b/i, 'personnel') + '.';
        }
        const combined = text.match(/\bEducation:\s*((?:a )?Bachelor[’']s degree,? or equivalent education and experience)\s+Experience:\s*(\d{1,2}[-–]\d{1,2} years as [^.!?]{7,145}?)(?=\s+Specific Knowledge, Skills and Abilities:)/i);
        if (combined && !optional.test(combined[2])) return combined[1] + '. ' + combined[2] + '.';
        const degree = text.match(/\b(?:experience requirements|qualifications):\s*((?:a )?bachelor[’']s degree in [^.!?]{5,85}?(?:required|equivalent experience))\s+(\d{1,2}\+? years? (?:of )?[^.!?]{5,95}?(?:leadership|preferred))\s+(?=demonstrated success|commitment to)/i);
        if (degree && !/\b(?:no|not|optional)\b/i.test(degree[1])) return degree[1] + '. ' + degree[2] + '.';
        const match = text.match(/\b(?:you have|what you bring|what you[’']ll need|qualifications)\s*:?\s*(?:-\s*)?(\d{1,2}(?:[-–]\d{1,2})?\+? years?\b.{1,191}?)(?=\.\s|\s+(?:you have a|strong (?:editorial|editing)|deep knowledge|exceptional writing|sound editorial)\b|$)/i);
        if (!match || optional.test(match[1]) || genericPreference.test(match[1])) return;
        return experienceRequirement(match[1]);
    }

    function explicitCredential(allLines) {
        for (let i = 0; i < allLines.length; i++) {
            const line = allLines[i];
            if (/^Required Education:?$/i.test(allLines[i - 1] || '') &&
                /^Bachelor[’']s Degree \(related degree preferred in Journalism, TV\/Production, etc\.\)\.?$/i.test(line)) {
                return 'Bachelor’s degree required. A related field is preferred.';
            }
            if (!/^(?:Bachelor[’']s degree required|High School Diploma \(required\)|Fluency using ENPS is a must|Design software experience is considered a required qualification|Bachelor[’']s degree in Broadcast Journalism or Communications)\.?$/i.test(line)) continue;
            if (qualificationPreference(allLines, line) ||
                /\b(?:or equivalent|may substitute|can substitute|waived|not required)\b/i.test(allLines[i + 1] || '')) continue;
            if (/^Bachelor[’']s degree in Broadcast Journalism or Communications/i.test(line)) {
                if (!allLines.slice(Math.max(0, i - 5), i).some(item => /^Basic Qualifications:?$/i.test(item))) continue;
                return line.replace(/\.?$/, '.');
            }
            if (/^High School Diploma/i.test(line)) return 'High school diploma required.';
            if (/^Fluency using ENPS/i.test(line)) return 'ENPS fluency required.';
            if (/^Design software/i.test(line)) return 'Design software experience required.';
            return 'Bachelor’s degree required.';
        }
        return '';
    }

    function keyQualification(opp) {
        const { lines, allLines, workplace, apply } = postingNotes(opp);
        const candidates = lines.filter(line => !workplace.includes(line) && !apply.includes(line) && !employerIntro.test(line)
            && !optionalQualification.test(line));
        const essential = candidates.find(line => {
            if (line.length > 175) return false;
            if (/^valid passport\.?$/i.test(line) || /^must be skilled in [a-z0-9 ,&/+.\-]{2,100}$/i.test(line)) return true;
            const license = /\bdriver['’]?s licen[cs]e\b/i.test(line)
                && /\b(?:valid|must|require[ds]?|mandatory)\b/i.test(line)
                && !apply.some(item => /\bdriver['’]?s licen[cs]e\b/i.test(item));
            const portfolio = /\b(?:must (?:have|submit|provide|include|share) (?:a |an |your )?(?:\w+ ){0,2}portfolio|strong portfolio demonstrating)\b/i.test(line);
            return license || portfolio;
        });
        const experience = candidates.map(experienceRequirement).filter(Boolean);
        if (!experience.length) {
            const eligible = lines.filter(line => !workplace.includes(line) && !apply.includes(line) && !employerIntro.test(line));
            const item = additionalExperience(opp, eligible);
            if (item) experience.push(item);
        }
        const start = allLines.indexOf(experience[0]);
        if (start >= 0 && /^At least 8 years of professional daily broadcast news production experience, ideally spanning multiple platforms\.?$/i.test(experience[0]) &&
            /^At least 4 years of professional experience in editorial decision-making, demonstrating sound, independent news judgment across diverse beats\b/i.test(allLines[start + 1]) &&
            /^At least 4 years of professional experience in daily news, including audio production and writing as a producer or editor\.?$/i.test(allLines[start + 2]) &&
            !qualificationPreference(allLines, experience[0]) && !qualificationPreference(allLines, allLines[start + 1]) &&
            !qualificationPreference(allLines, allLines[start + 2])) {
            const audio = allLines.some(line => /^Digital audio editing proficiency required\.?$/i.test(line)
                && !qualificationPreference(allLines, line)) ?
                ' Digital audio editing required.' : '';
            return '8+ years producing daily broadcast news, ideally across platforms. 4+ years making editorial decisions and 4+ years in daily news, including audio production and writing as a producer or editor.' + audio;
        }
        // A minimum under Preferred Qualifications is still a preference.
        if (experience.length) {
            const preference = qualificationPreference(allLines, experience[0]);
            if (preference && !optionalQualification.test(experience[0])) {
                experience[0] = preference + ': ' + experience[0];
            }
        }
        // This employer lists languages under desired skills, separately from eligibility.
        if (opp.source === 'workday' && opp.company_name === 'TelevisaUnivision' &&
            opp.url?.startsWith('https://univision.wd1.myworkdayjobs.com/External/job/') &&
            experience.length && !essential && !/Spanish|English/i.test(experience[0]) &&
            /\bDesired Skills & Experience Proficient in written and oral Spanish and English\.\s+Experience in commercial production\b/i
                .test(listingDescription(opp).replace(/\s+/g, ' '))) {
            const summary = experience[0].replace(/\.?$/, '.') + ' Desired: written and spoken Spanish and English.';
            if (summary.length <= 175) return summary;
        }
        const credential = explicitCredential(allLines);
        if (credential) {
            if (credential === 'High school diploma required.' && !experience.length &&
                /^Valid driver['’]s license, auto insurance, and vehicle \(required\)\.?$/i.test(essential)) {
                return 'Required: high school diploma, valid driver’s license, auto insurance and a vehicle.';
            }
            const combined = [experience[0], essential, credential].filter(Boolean).map(item => item.replace(/\.?$/, '.')).join(' ');
            if (combined.length <= 270) return combined;
        }
        if (essential) {
            const evidence = experience[0];
            // A preferred experience line must not qualify a required license.
            const index = allLines.indexOf(essential);
            if (/^Preferred: /.test(evidence || '') && /^Valid Driver['’]s License(?: Required)?\.?$/i.test(essential)
                && index > 0 && /^Required Qualifications:?$/i.test(allLines[index - 1])) {
                const license = essential.replace(/(?: required)?\.?$/i, ' required.');
                return license + ' ' + evidence.replace(/\.?$/, '.');
            }
            if (evidence && !evidence.includes(essential) && !essential.includes(evidence)) {
                const combined = evidence.replace(/\.?$/, '.') + ' ' + essential;
                if (combined.length <= 270) return combined;
            }
            return essential;
        }
        if (experience.length && /^\d+ or more years of relevant experience\b/i.test(experience[0])) {
            const lead = candidates.find(line => /^\d{1,2}\+ years of experience leading, coaching, and developing creative teams and complex, high-visibility projects\b/i.test(line));
            if (lead) return experience[0].replace(/ or more years/i, '+ years').replace(/\.?$/, '.') + ' ' +
                lead.replace(/, with a track record.*/i, '').replace(/\.?$/, '.');
        }
        // A second, adjacent threshold can require leadership or editing
        // experience in addition to the broader production background.
        const first = experience[0];
        const index = lines.indexOf(first);
        const next = index >= 0 && lines[index + 1];
        if (next && !optionalQualification.test(first) && !optionalQualification.test(next) &&
            /^(?:at least )?\d{1,2}(?:[-–]\d{1,2})?\+? years? (?:of )?(?:management experience|people-management experience|(?:experience )?(?:managing|leading|editing staff)\b)/i.test(next)) {
            const combined = first.replace(/\.?$/, '.') + ' ' + next;
            // The shortened list can omit a heading such as “Preferred”.
            const start = allLines.indexOf(first);
            if (start >= 0 && allLines[start + 1] === next && !qualificationPreference(allLines, next) &&
                combined.length <= 270) return combined;
        }
        if (experience.length > 1 && /\byears managing people\b/i.test(experience[1])) {
            const combined = experience.slice(0, 2).join(' ');
            if (combined.length <= 175) return combined;
        }
        return experience[0] || candidateExperience(opp);
    }

    // When introductory copy occupies a card, use two explicit assignments
    // from the employer instead. Keep the source wording and the screening item.
    function concreteDuties(opp, bullets, requirement) {
        const generic = /^(?:(?:we(?:[’']re| are)|.{2,68} (?:is|are)) (?:seeking|looking for)|you will bring (?:a|your) passion|reporting to .{2,70}, this role|this role (?:combines|is responsible)|this individual is responsible for nurturing|the .{2,55} will play a central role)/i;
        if (!/\b(?:producer|production|data journalism|art director|managing editor)\b/i.test(opp.title || '')) return bullets;
        if (!bullets.slice(0, 2).some(line => generic.test(line))) return bullets;
        // Work only with already visible bullets. Preserve every standalone
        // screening detail, even when it is separate from the years requirement.
        const screening = bullets.filter(line =>
            (requirement && (line.includes(requirement) || requirement.includes(line))) ||
            /\b(?:must|required|requirements|minimum|years?|yrs|license|proficiency|experience|degree|authorization|portfolio|work samples?)\b/i.test(line));
        const { allLines, workplace, apply } = postingNotes(opp);
        // A required production skill may sit below the first excerpt.
        // Preserve it beside the experience threshold when replacing an intro.
        if (screening.length === 1 && requirement && /\b(?:years?|yrs)\b/i.test(requirement)) {
            const heading = allLines.findIndex(line => /^required (?:qualifications|skills):?$/i.test(line));
            for (let i = heading + 1; heading !== -1 && i < allLines.length; i++) {
                const line = allLines[i];
                if (/^(?:preferred|optional|bonus|nice to have|benefits|what we offer|responsibilities|about us|how to apply)\b/i.test(line)) break;
                if (line.length > 200 || workplace.includes(line) || apply.includes(line) ||
                    optionalQualification.test(line) || screening[0].includes(line)) continue;
                if (/^(?:hands-on )?(?:production|editing|software|technical) proficiency:\s*.{16,}$/i.test(line)) {
                    screening.push(line);
                    break;
                }
            }
        }
        const space = Math.min(3, bullets.length) - screening.length;
        if (space < 1) return bullets;
        const tasks = [];
        let inDuties = false;
        let outsideRole = false;
        for (const raw of allLines) {
            if (/^(?:(?:core |key )?responsibilities(?: include but are not limited to)?|what you[’']ll (?:work on|do)|overview and responsibilities)(?::|$)/i.test(raw)) {
                inDuties = true;
                outsideRole = false;
            }
            if (/^(?:(?:basic|required|minimum|preferred) )?(?:qualifications|requirements|skills|experience|benefits)(?::|$)|^(?:who you are|about us|what we offer|how to apply|application instructions):?$/i.test(raw)) {
                if (inDuties) break;
                outsideRole = true;
            }
            if (outsideRole) continue;
            if (raw.length < 26 || raw.length > 270 || workplace.includes(raw) || apply.includes(raw) ||
                employerIntro.test(raw) || optionalQualification.test(raw) || /\b(?:years?|yrs|salary|compensation|must have|eligible|benefits|experience required|cover letter|portfolio|resume|résumé)\b/i.test(raw)) continue;
            let action = raw.replace(/^(?:You will |You[’']ll |(?:What you[’']ll do|[^.!?:]{3,49}):\s*|·\s*)/i, '');
            action = action.replace(/^(?:Key Responsibilities: )?(?:Newsletter Editing|Copy Write and Edit with Style):\s*/i, '');
            action = action.replace(/^(?:The [a-z ]{0,36}Producer will |This (?:person|leader|role) will |They will (?:also )?)/i, '');
            if (/^This role actively monitors breaking news, gathers information from official sources, and creates digital-first content\b/i.test(raw)) {
                action = raw.replace(/^This role actively monitors /i, 'Monitor ').replace(', gathers ', ', gather ').replace(', and creates ', ', and create ');
            }
            if (!inDuties && !/^(?:You will |You[’']ll |This (?:person|role) will |They will |The [a-z ]{0,36}Producer will |This role actively monitors breaking news|Editorial Research & Briefing:|Production Lead on [^!:]{2,32}:|Conceptualize and assign stories\b|Set direction for responsible use of AI\b)/i.test(raw)) continue;
            if (!/^(?:produce|edit|write|pitch|book|manage|lead|guide|direct|assign|conduct|oversee|coordinate|coach|supervise|challenge teams|draw|commission|create|review|directly supervise|consult on data|monitor breaking news|conceptualize and assign|set direction for responsible use)\b/i.test(action)) continue;
            if (/\b(?:applicant|candidate|employer|compensation|employment|opening|legal requirements|work authorization)\b/i.test(action)) continue;
            // A complete first action can precede a separate task or a purpose clause.
            action = action.replace(/, (?:managing a team|manage technical setups|creating a comfortable|while developing the systems|ensuring each edition).*$/i, '.')
                .replace(/, guiding projects from executional briefs /i, ' from executional briefs ')
                .replace(/, and ensure content meets brand standards.*$/i, '.')
                .replace(/^Coordinate internal creative reviews, manage production schedules\./i, 'Coordinate internal creative reviews and manage production schedules.')
                .replace(/(Pitch original content ideas and )conceive, draft, and present structured (development briefs for prospective YouTube series), formats, and packaging strategies\.?$/i, '$1draft $2.')
                .replace(/(Write and refine headlines, subject lines, standfirsts and other display copy) that communicate .*$/i, '$1.');
            if (action.length > 165 || action.length < 34 || /^Edit copy for accuracy\b/i.test(action)) continue;
            action = action[0].toUpperCase() + action.slice(1).replace(/\.?$/, '.');
            if (!tasks.includes(action)) tasks.push(action);
        }
        if (tasks.length < 2) return bullets;
        const first = tasks.find(task => /^Direct weekly (?:in-studio|remote)/i.test(task)) || tasks[0];
        const tone = bullets.find(line => /^Ensure the writing is funny and light\b/i.test(line));
        const duties = [first, ...tasks.filter(task => task !== first), tone].filter(Boolean).slice(0, space);
        return [...duties, ...screening];
    }

    const qualificationContinues = /^(?:or|unless|except|waived|only|if|otherwise|(?:can|may) substitute|in lieu of|not (?:required|necessary)|(?:can|may) be substituted|(?:preferred|optional|desired)(?=\.?$)|(?:an? )?equivalent|alternatives? include|this is (?:preferred|optional|desired)|(?:candidates?|applicants?) may instead|for (?:applicants?|candidates?))\b/i;

    // Some education alternatives occupy two lines, while others sit inside
    // a flattened list. Quote both routes together, with a clear end boundary.
    function educationAlternative(opp, line, lines, following, previous) {
        const next = lines[following] || '';
        const degree = line.replace(/^(?:[•·-]\s*)?(?:You Have:?\s+)?/i, '');
        if (/^(?:bachelor[’']s? degree|BA\/BS|BS\/BA)\b/i.test(degree) &&
            /^(?:Equivalent (?:work |professional )?experience is acceptable|Will accept (?:(?:any|a) )?(?:suitable )?combination of education, experience and training)\.?$/i.test(next)) {
            let after = following + 1;
            while (after < lines.length && !lines[after].trim()) after++;
            if (!qualificationContinuation(lines[after])) return degree.replace(/\.?$/, '.') + ' ' + next;
            return;
        }
        if (qualificationContinuation(next)) return;
        // postingLines can replace the whole list with a sample instruction.
        // Inspect the original only at the matching qualifications boundary.
        if (line === 'Writing sample required.') {
            const flat = listingDescription(opp).replace(/\s+/g, ' ');
            const list = flat.match(/\bWhat You[’']ll Need: ([^.!?]{1,1400}?)[.;]? (?=Four[- ]year college degree\b)/i);
            if (list && !conditionalQualification.test(list[1]) && !optionalQualification.test(list[1]) && !/\bwithout\b/i.test(list[1])) {
                const start = list.index + list[0].length;
                return completeListItem(flat.slice(start), /^(Four[- ]year college degree, preferably in [^.!?]{3,70} or the equivalent work experience)\b/i);
            }
            return;
        }
        if (/^(?:BA\/BS|BS\/BA)\b.* preferred or equivalent in experience\.?$/i.test(degree)) return degree;

        if (/\b(?:preferred|desired|without|a plus|nice to have)\b[^!?]{0,950}\bdegree\b/i.test(line)) return;
        line = line.replace(/\b(You Have|Requirements):; /i, '$1: ');
        const intro = listSection(previous, /\b(?:You Have|Requirements):/i);
        if (intro && /^(?:BA\/BS|BS\/BA|A university degree|Bachelor[’']s? degree)\b/i.test(line)) {
            // postingLines consumes bullets and line endings. At a
            // standalone requirements label, preserve explicit separators.
            if (/^Requirements:$/i.test(intro)) {
                const marked = listingDescription(opp).replace(/\s*[\n·•▪●;.]\s*/g, ' · ').replace(/\s+/g, ' ');
                const start = marked.indexOf(intro + ' · ' + line.replace(/\.$/, '') + ' · ');
                if (start < 0) return;
                line = marked.slice(start);
            } else {
                line = intro + ' ' + line;
            }
        }
        if (/\bRequirements:\s+(?:[·•▪●]\s+)?Bachelor/i.test(line)) {
            return completeListItem(line, /\bRequirements:\s+(?:[·•▪●]\s+)?(Bachelor[’']s? degree [^·.!?]{3,120} or equivalent experience may substitute)\b/i, next);
        }
        if (/^You Have: (?:[·•▪●;] )?(?:BA\/BS|BS\/BA)\b/i.test(line)) {
            return completeListItem(line.replace(/^You Have: (?:[·•▪●;] )?/i, ''), /^((?:BA\/BS|BS\/BA) [^.!?]{3,115} or equivalent (?:work )?experience)\b/i, next);
        }
        if (/^Requirements & Skills\b/i.test(line)) {
            return completeListItem(line, /\b(Bachelor[’']s? degree in [^.!?]{3,86} or an equivalent combination of education and work-related experience)\b/i, next);
        }
        const skills = (line + ' ' + next).match(/\bYou Have: .{1,980}? Our [A-Z][a-z]+(?: [A-Z][a-z]+|:)/)?.[0];
        if (skills) return completeListItem(skills, /\b(A university degree -OR- (?:relevant )?professional experience)\b/i);
    }

    // Look for one more screening detail when a reader opens the listing.
    // Keep whole alternatives and preserve the preference of the section.
    function additionalQualification(opp, displayed) {
        const { allLines, workplace, apply } = postingNotes(opp);
        const shown = [...displayed, ...workplace, ...apply].join(' ').normalize('NFKC').toLowerCase();
        const headings = /^(?:(?:basic|required|minimum|preferred|desired|optional|additional|nice to have)(?: (?:qualifications|requirements|education|skills|experience|characteristics))?(?: (?:and|&) experience)?|qualifications(?: & experience)?|education|experience|who you are|you have|what you bring|responsibilities|benefits|about us|what we offer|how to apply):?$/i;
        const numbers = '(?:[1-9]\\d?|one|two|three|four|five|six|seven|eight|nine|ten|twelve)';
        const years = new RegExp('^(?:(?:a )?minimum(?: of)? |at least )?(' + numbers + '(?:\\s*(?:[–-]|to)\\s*' + numbers + ')?\\+? years?)\\b', 'i');
        const diploma = /^(?:a )?(?:bachelor[’']s? degree|college degree|high school diploma|university degree)\b/i;
        const editor = /\b(?:Adobe Premiere|Premiere Pro|Premiere(?=[, .]+(?:and )?(?:After Effects|Avid|Creative Suite|CS))|editing [^.]{1,40} Premiere)\b/i;
        const shownDegree = /\b(?:bachelor[’']s? degree|college degree|high school diploma|university degree|BA\/BS|BS\/BA)\b/i.test(shown);
        const shownEditor = editor.test(shown);
        const normalized = value => value.toLowerCase()
            .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve)(?=\s*\+?\s*years?\b)/g,
                n => String(['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', '', 'twelve'].indexOf(n)))
            .replace(/\b(?:(?:a )?minimum(?: of)?|at least) (\d+)\s*years?\b/g, '$1+ years')
            .replace(/\b(\d+)\s*\+?\s*years?\b/g, '$1 years');
        const shownExperience = ' ' + normalized(shown);
        let section = '', education, editing;
        for (let i = 0; i < allLines.length; i++) {
            const line = allLines[i].normalize('NFKC').replace(/\s+/g, ' ').trim();
            if (headings.test(line)) {
                section = line;
                continue;
            }
            // A qualification can continue on the next line.
            let following = i + 1;
            while (following < allLines.length && !allLines[following].trim()) following++;
            const next = allLines[following] || '';
            const soft = /^(?:preferred|desired|optional|nice to have)\b/i.test(section);
            if (!education && !shownDegree && !soft && /\b(?:degree|BA\/BS|BS\/BA)\b|^Writing sample required\.$/i.test(line) &&
                !conditionalQualification.test(line)) {
                let prior = i - 1;
                while (prior >= 0 && !allLines[prior].trim()) prior--;
                const conditional = /^(?:if|otherwise|unless|except|only|preferred|optional|nice to have|desired)\b/i.test(allLines[prior] || '');
                const route = !conditional && educationAlternative(opp, line, allLines, following, allLines[prior]);
                if (route && route.length <= 170 && !/\bwithout\b/i.test(route) &&
                    !allLines.some(part => /\b(?:no|without|waived|optional)\b[^.!?]{0,40}\bdegree\b|\bdegree\s+(?:(?:is )?not (?:needed|required)|waived)\b/i.test(part))) {
                    education = route.replace(/\.?$/, '.');
                }
            }
            if (qualificationContinues.test(next)) continue;
            const basic = /^(?:basic|required) qualifications(?: and experience)?:?$/i.test(section);
            // A flattened list can start Qualifications in mid-line.
            const folded = line.match(/\bQualifications:\s*((?:one|two|three|four|five|six|seven|eight|nine|ten) to \w+ years? of experience [^.!?]{20,190}\.)/i);
            const wording = folded?.[1] || line.replace(/^(?:[•·-]\s*)?(?:(?:Education(?:\/Experience)?|Qualifications|You Have):?\s+)?(?:[•·-]\s*)?/i, '');
            if (!wording || /[!?]|\b(?:no|never|waived|unless|except|rather than|not (?!including intern)|doesn.t require)\b/i.test(wording)) continue;
            if (!education && !shownDegree && diploma.test(wording) && !qualificationContinuation(next) && wording.length <= 170 &&
                /\bor (?:(?:an? )?equivalent|relevant (?:professional )?work experience)\b/i.test(wording) &&
                !/\b(?:without|may substitute)\b/i.test(wording)) {
                const optional = soft && !optionalQualification.test(wording);
                const required = /^Required Education:?$/i.test(section) && !optionalQualification.test(wording);
                education = (optional ? 'Preferred: ' : required ? 'Required: ' : '') + wording.replace(/\.?$/, '.');
            }
            if (soft || optionalQualification.test(wording) || /\b(?:preferred|desired|optional)\s+qualifications:/i.test(line)) continue;
            if (basic && !editing && !shownEditor && editor.test(wording) && wording.length <= 160 &&
                /\b(?:proficien\w*|expert\w*|knowledge|skills?|experience|ability|must be skilled)\b/i.test(wording) &&
                !/\b(?:without|plus|other options|or similar)\b/i.test(wording)) editing = wording.replace(/\.?$/, '.');

            // Include ranges, leadership time and any exceptions. Leave the
            // actual equipment list in the full job description.
            const experience = wording.replace(/ using the following tools:$/i, ' using the listed tools.');
            if (!basic && !/^Who you are:?$/i.test(section) && !/^You Have:\s+(?:Minimum|At least)/i.test(line) &&
                !/\bnot including internship\b/i.test(experience) && !folded) continue;
            const threshold = years.exec(experience);
            if (!threshold || experience.length > 270 || /:$/.test(experience) ||
                /\byears (?:old|or older|of age|in business|of our|as a company)|\boptional\b/i.test(experience) ||
                !/\b(?:experience|producing|editing|leading|managing|supervising)\b/i.test(experience)) continue;
            const extracted = experienceRequirement(line);
            if (extracted && (' ' + shown).includes(' ' + extracted.toLowerCase())) continue;
            if (!shownExperience.includes(' ' + normalized(experience).replace(/\.$/, ''))) {
                return experience.replace(/\.?$/, '.');
            }
        }
        return education || editing;
    }

    function cardHighlights(opp) {
        let bullets = getBullets(opp);
        if (bullets.length === 1) {
            const operation = postingNotes(opp).lines.find(line =>
                /^This position is responsible for managing the day-to-day operations of .{25,153} while ensuring /i.test(line));
            if (operation) {
                const action = operation.replace(/^This position is responsible for managing /i, 'Manage ').replace(/ while ensuring .*/i, '.');
                if (!bullets[0].includes(action)) bullets = [...bullets, action];
            }
        }
        if (bullets.length === 1) {
            const skill = postingNotes(opp).lines.find(line => /^Experience (?:interviewing|writing|editing|producing) [^.]{1,105} required\.?$/i.test(line));
            if (skill) bullets = [...bullets, skill];
        }
        if (bullets.length < 2) {
            const tasks = flattenedProducerDuties(opp);
            if (tasks.length >= 2) bullets = [...new Set([...tasks, ...bullets])].slice(0, 3);
        }
        const requirement = keyQualification(opp);
        if (requirement && !bullets.some(line => line.includes(requirement))) {
            // An excerpt can contain just the first of two requirements.
            const index = bullets.findIndex(line => requirement.includes(line));
            if (index !== -1) {
                bullets = bullets.flatMap((line, i) => i === index ? [requirement] : requirement.includes(line) ? [] : [line]);
            } else {
                // Keep two concrete duties when a qualification also matters.
                bullets = [...bullets.slice(0, Math.max(2, bullets.length - 1)), requirement];
            }
        }
        const summary = concreteDuties(opp, bullets, requirement);
        const detail = summary.length && additionalQualification(opp, summary);
        if (!detail) return summary;
        // Keep two duties and one screening item. Put a preference last
        // so it cannot qualify the requirement that follows it.
        // A literal source bullet should not prevent the two details pairing.
        if (requirement && summary.at(-1)?.replace(/^[·•]\s+/, '') === requirement) {
            const pair = /^(?:preferred|desired|optional):/i.test(requirement)
                ? [detail, requirement] : [requirement, detail];
            return [...summary.slice(0, -1), pair.map(item => item.replace(/\.?$/, '.')).join('\n')];
        }
        if (summary.length < 3) return [...summary, detail];
        if (!requirement && !optionalQualification.test(detail)) return [...summary.slice(0, 2), detail];
        return summary;
    }

    function normalizeMediaCategory(value) {
        return String(value || '')
            .trim()
            .toLowerCase()
            .replace(/[^a-z]+/g, '_')
            .replace(/^_+|_+$/g, '');
    }

    function categoryFromStructuredFields(opp) {
        var category = normalizeMediaCategory(opp.media_category);
        if (category) return category;

        var inferred = normalizeMediaCategory(opp.media_category_inferred);
        if (inferred) return inferred;

        return null;
    }

    const categoryDuties = {
        podcast: /\b(?:podcasts? (?:episodes?|videos?|production|shows?|hosted|recordings?)|(?:production|recording|editing) (?:of|for) (?:[\w-]+ ){0,5}podcasts?|(?:produce|record|edit|develop|oversee|manage|pitch|host)(?:s|ing)? (?:[\w-]+ ){0,4}podcasts?|(?:branded|social) video, (?:and )?podcasts?|podcasts?, video series|(?:audio|digital), (?:digital, )?podcast, newsletter|politics podcast|work(?:ing)? across (?:midform and )?podcasts?|adapt content for production across [^.!?]{1,75}\bpodcast)\b/i,
        video: /\b(?:video (?:series|shoots?|production|editing|content|podcast|producers?)|(?:tv|television) (?:production|news|traffic)|(?:launch|produce|develop)(?:ing)? (?:new )?video efforts|(?:full[- ]length|on[- ]air) (?:video|segments?)|live video (?:storytelling|coverage)|(?:sports?|remote) broadcasts?|camera operation|(?:edit|produce|shoot|direct|create|deliver|oversee|manage|distribute)(?:s|ing)? (?:[\w-]+ ){0,3}(?:videos?|films?|trailers)|(?:oversee|manage) (?:all aspects of )?post[- ]production)\b/i,
        news: /\b(?:news (?:coverage|programming|podcast|stories|desk|show|bulletin)|(?:assign|edit|produce|write|cover) (?:[\w-]+ ){0,3}news|reporting on (?:hollywood|business|politics|government|sports|the economy)|(?:join|lead|manage) (?:the |our )?newsroom|(?:hire|manage|work with|supervise) (?:a team of )?(?:staff )?reporters|reporting teams .{0,48}publish .{0,25}articles|politics podcast|focus on political analysis|FOX News (?:Media|Channel) is (?:seeking|hiring|looking for))\b/i,
        social: /\b(?:social (?:videos?|clips?|posts?|channels?|campaigns?|strategy|media accounts)|short[- ]form (?:vertical )?video clips?|(?:instagram|youtube|tiktok) (?:strategy|shorts|reels|series|surfaces)|(?:edit|write|publish|distribute|create|adapt|produce|post|optimize|translate|manage)(?:s|ing|ed)? .{0,65}\b(?:social media|social platforms|youtube|tiktok|instagram)|(?:caption|headline) copy for .{0,45}(?:social|youtube)|distribution (?:of|across) .{0,65}(?:social media|social platforms)|(?:social media programming|social-first video)|(?:engage audiences|audience engagement|packaging|segments work) .{0,64}(?:social platforms|social feeds|social formats))\b/i,
    };
    const nonMediaRole = /\b(?:software (?:engineer|developer)|(?:it|technical|technology|end user) support|accounting|general ledger|financial analyst|human resources|sales|subscriptions|client partnerships|media relations|data strategy|production technologies|product design|business development|game|games)\b/i;
    const mediaRole = /\b(?:producer|production|editor|editorial|reporter|journalist|writer|showrunner|programming|creative|video|social|content|digital|broadcast|anchor|multimedia|audio|podcast|news|film|photo)\b/i;
    const categoryIntro = /\b(?:the wall street journal engages readers|the washington post, you[’']ll help reinvent news|(?:our|the) (?:company|team) (?:publishes|produces|creates|runs|offers)|about (?:our|the) company|netflix is one of|we are a company|world-renowned newsroom|global news organization|(?:our|the) (?:network|publisher|organization|business|company) (?:is|offers|operates|publishes|produces|distributes)|(?:our|the) (?:channels?|brands?|portfolio) (?:include|span)|we (?:offer|publish|broadcast|produce|distribute) (?:a |an |the )?(?:wide range|variety|weekly|daily)|most watched television news channel|podcast stakeholders|status reporting|expense reporting|financial reporting|reporting configuration|(?:report|reporting) to (?:a|the|our) [^,.!?]{1,55}(?=[.!?]|$| while )|(?:support|assist) (?:the |a |our )?(?:video|podcast|social media) (?:department|team|staff) with (?:administrative|design|technical|software) (?:tasks?|tools?|support|requests?))\b/i;

    function matchesCategory(opp, cat) {
        if (cat === 'all') return true;
        const title = opp.title || '';
        if (cat === 'producer') {
            return /\bproducers?\b/i.test(title) ||
                mediaRole.test(title) && !nonMediaRole.test(title) &&
                /\b(?:seeking|looking for|hiring|serve as|act as|work as|take on the role of) (?:a |an |the )?(?:(?:senior|executive|creative|line|field|digital|video|on[- ]air|social|lead|associate) ){0,2}producer\b/i.test(listingDescription(opp).slice(0, 2100));
        }
        const category = categoryFromStructuredFields(opp);
        if (category === 'other') return false;
        const map = { news: ['news', 'editorial'], podcast: ['podcast'], video: ['video', 'television', 'film', 'streaming'], social: ['social'] };
        if (map[cat]?.includes(category)) return true;
        if (/\b(?:software (?:engineer|developer)|(?:it|technical|technology|end user) support)\b/i.test(title)) return false;
        if (cat === 'video' && /\bvideo games?\b/i.test(title)) return false;
        if (cat === 'social' && /\bsocial (?:impact|responsibility|worker|and environmental)\b/i.test(title)) return false;
        const text = title + ' ' + (opp.department || '');
        const direct = {
            news: /\b(?:news|newsroom|journalis[mt]|reporters?|assignment editor|anchor|(?:investigative|local|community|regional|political) reporting|editorial|cnn|fox & friends|cbs mornings|dateline|60 minutes|meet the press|nightly news|today show|foia editor|opinion|newsletter (?:managing )?editor|local newsletters|reporting network|open source reporting|price reporting)\b/i,
            podcast: /\b(?:podcasts?|podcasting|vodcasts?)\b/i,
            video: /\b(?:videos?|videography|videographer|film(?:ing)?|tv|television|showrunner|cinematographer|director of photography|vodcasts?|camera(?:s| operator)?|youtube|vod|streaming|animation|trailer editor)\b/i,
            social: /\b(?:social|tiktok|instagram|youtube|audience editor)\b/i,
        };
        if (direct[cat]?.test(text)) return true;
        if (cat === 'news' && /\b(?:crash|field|segment|show) producer\b/i.test(text) && /\btoday\b/i.test(text)) return true;
        // A pre- or postgame show can be a television assignment. Keep the
        // usual game-development exclusion unless the advertised show is on TV.
        if (cat === 'video' && /\bproducer\b/i.test(title) && /\b(?:pre[-/ ]|post[- ]?)game shows?\b/i.test(title) &&
            /\b(?:pre[- ]game and )?post[- ]game television programming\b/i.test(listingDescription(opp).slice(0, 1600))) return true;
        if (nonMediaRole.test(title)) return false;
        if (!categoryCache.has(opp)) {
            const highlights = getBullets(opp).filter(line => !categoryIntro.test(line)).join(' ');
            const duties = mediaRole.test(title) ? listingDescription(opp).slice(0, 4500)
                .split(/\n+|[•●▪]+|(?<=[.!?])\s+(?=[A-Z0-9])/)
                .filter(line => !employerIntro.test(line) && !categoryIntro.test(line))
                .map(line => line.replace(/\b(?:video editing tools|video production, program management)\b/ig, ''))
                .join('\n') : '';
            categoryCache.set(opp, { highlights, duties, matches: {} });
        }
        const { highlights, duties, matches } = categoryCache.get(opp);
        if (matches[cat] !== undefined) return matches[cat];
        if (cat === 'social' && /\bsocial media feeds and other sources\b/i.test(highlights)) return categoryDuties.social.test(duties);
        // Look for an assignment that creates, edits or puts television
        // material on air. A station name or a generic channel list is insufficient.
        if (cat === 'news' && /\bproducer\b/i.test(title) &&
            /\b(?:newscast producer duties|(?:create|produce|develop)(?:s)? (?:an? )?(?:[a-z]+ ){0,4}newscasts?|[0-9]+ news is looking for an associate content producer|the digital producer leads the transition from broadcast focused newsrooms)\b/i.test(duties)) {
            matches.news = true;
            return true;
        }
        if (cat === 'video' && /\bproducers?\b/i.test(title) &&
            /\b(?:(?:produce(?:s)?|producing) (?:original news content, primarily for broadcast|short newscasts|live cut-ins|and publish content across broadcast)|(?:creation of|line produces? (?:as needed )?on|write for fast-paced overnight) live newscasts?|supervise and execute live shots|deliver news via broadcast|overseeing daily content on both digital and broadcast|manage the broadcast and digital platforms|bring breaking stories to air|edits? video using non-linear|produce segments for [“"']|produce station image, news|(?:shoot|edit) (?:original )?commercials|produc(?:e|es|ing) lifestyle show content)\b/i.test(duties)) {
            matches.video = true;
            return true;
        }
        const summary = {
            news: /\b(?:news|newsroom|journalis[mt]|reporters?|assignment editor|anchor|(?:investigative|local|community|regional|political) reporting)\b/i,
            video: /\b(?:videos?|videography|videographer|film(?:ing)?|television|showrunner|cinematographer|director of photography|vodcasts?|camera(?:s| operator)?|shoot(?:ing)? interviews?)\b/i,
            podcast: direct.podcast,
            social: /\b(?:social|tiktok|instagram|short[- ]form (?:vertical |social )?videos?|audience editor)\b/i,
        };
        const summaryText = cat === 'podcast' ? highlights.replace(/\bcover beats? [^.!?]{1,160}/gi, '') : highlights;
        matches[cat] = Boolean(summary[cat]?.test(summaryText) || categoryDuties[cat]?.test(duties));
        return matches[cat];
    }

    const postingHeadings = new Set([
        'application instructions', 'how to apply', 'job description', 'position overview', 'position summary',
        'overview', 'about the role', 'about the team', 'about our team', 'about us', 'about the atlantic',
        'why this role matters', 'what motivates you', 'the skills and experience you bring',
        'your responsibilities', 'responsibilities', 'key responsibilities', 'role responsibilities',
        'what you will do', "what you'll do", 'what you do', 'you will', 'you have',
        'what you need', 'what you will need', "what you'll need", 'what we need', 'who you are',
        'minimum qualifications', 'basic qualifications', 'required qualifications', 'preferred qualifications',
        'qualifications', 'job requirements', 'requirements', 'desired characteristics', 'required education',
        'compensation', 'compensation and benefits', 'salary range', 'pay range', 'base pay range',
        'base salary range', 'benefits', 'our benefits', 'additional compensation and benefits',
        'additional information', 'candidate use of genai tools', 'disclaimer', 'what comes next',
        'our dei commitment', 'overview of the company', 'a snapshot of your responsibilities',
        'editing and production', 'leadership and coaching', 'equal opportunity employer',
        'what we offer', 'about the position', 'what you bring', 'preferred education', 'the role'
    ]);

    function markHeading(element) {
        element.setAttribute('role', 'heading');
        element.setAttribute('aria-level', '3');
    }

    function formatEmployerText(paragraph) {
        const text = paragraph.textContent;
        const isLabel = value => postingHeadings.has(value.trim().replace(/:$/, '').replace(/’/g, "'").toLowerCase());
        const markers = [];
        for (const line of text.matchAll(/^[^\n]{2,65}$/gm)) {
            if (isLabel(line[0])) markers.push([line.index, line.index + line[0].length, true]);
        }
        // Some job boards flatten a whole posting into one long paragraph.
        // Add visual breaks only. The employer's text stays intact for selection.
        const flat = text.length > 900 && text.split('\n').length < 6;
        if (flat) {
            const headings = /(?:^|\n|[.!?]\s+)(Application Instructions|About Our Team|Why This Role Matters|What Motivates You|The Skills and Experience You Bring|Editing and Production|Leadership and Coaching|About the Role|About The Atlantic|Responsibilities(?: will include)?|Qualifications(?: of the (?:ideal candidate|successful candidate include))?|You Will|You Have|Who You Are|Our Benefits|Compensation and Benefits|Equal Opportunity Employer|About Us)(?=:(?:\s|$)|\s+[A-Z0-9*•-]|$)/g;
            for (const match of text.matchAll(headings)) {
                const start = match.index + match[0].lastIndexOf(match[1]);
                let end = start + match[1].length;
                if (text[end] === ':') end++;
                markers.push([start, end, true]);
            }
            const fields = /\b(?:What (?:You(?:['’]ll| Will) (?:Do|Need)|We Need)|Job Description|Key Responsibilities|Preferred Qualifications|Basic Qualifications|Required Qualifications|Minimum Qualifications|You Will|You Have|Compensation|(?:Base |Annual )?(?:Pay|Salary) Range|About the Role|About the Team|Application Instructions|How to Apply|Qualifications|Responsibilities):(?=\s)/g;
            for (const match of text.matchAll(fields)) {
                const before = text.slice(Math.max(0, match.index - 54), match.index);
                const contextual = /^(?:What (?:You'll|You’ll|You Will|We)|(?:Annual |Base )?(?:Pay|Salary) Range|(?:Required|Minimum|Preferred|Basic) Qualifications|You (?:Will|Have))/.test(match[0]);
                const boundary = match.index === 0 || /(?:\n|[.!?:]\s+)$/.test(before);
                if (!boundary && (!contextual || /\b(?:the|our|a|your|their)\s+$/i.test(before))) continue;
                markers.push([match.index, match.index + match[0].length, true]);
            }
            const safeBoundaries = /[.!?](?=\s+[A-Z])/g;
            let last = 0;
            for (const match of text.matchAll(safeBoundaries)) {
                const end = match.index + 1;
                if (end - last < 330 || text.slice(last, end).includes('\n') ||
                    /(?:\b[A-Z]|[ap]\.m|[A-Z]\.\w|[A-Z]\.\w\.\w|[Mm]r|[Mm]rs|[Mm]s|[Dd]r|[Ii]nc|[Cc]o|[Jj]r|[Ss]r)\.$/.test(text.slice(Math.max(0, end-12), end))) {
                    if (text.slice(last, end).includes('\n')) last = text.lastIndexOf('\n', end) + 1;
                    continue;
                }
                markers.push([end, end, false]);
                last = end;
            }
        }
        if (!markers.length) return;
        markers.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
        const nodes = document.createDocumentFragment();
        let offset = 0;
        const segment = (from, to) => {
            if (to <= from) return;
            const chunk = document.createElement('span');
            chunk.className = 'pp-prose';
            chunk.textContent = text.slice(from, to);
            nodes.appendChild(chunk);
        };
        const headings = markers.filter(item => item[2]).map(item => item[0]);
        for (const [from, to, isHeading] of markers) {
            if (from < offset) continue;
            if (!isHeading && (from - offset < 230 || headings.some(start => start >= from && start - from < 150))) continue;
            segment(offset, from);
            if (isHeading) {
                const heading = document.createElement('span');
                heading.className = 'pp-posting-heading';
                markHeading(heading);
                heading.textContent = text.slice(from, to);
                if (from > 0 && !text.slice(Math.max(0, from - 2), from).includes('\n')) heading.classList.add('pp-split-before');
                if (to < text.length && text[to] !== '\n') heading.classList.add('pp-split-after');
                nodes.appendChild(heading);
            } else {
                const br = document.createElement('span');
                br.className = 'pp-split';
                br.setAttribute('aria-hidden', 'true');
                nodes.appendChild(br);
            }
            offset = to;
        }
        segment(offset, text.length);
        paragraph.replaceChildren(nodes);
    }

    function renderDescription(opportunity, container) {
        var classifications = opportunity.employer_verified_at && listingDescription(opportunity) ? null : opportunity.sentence_classifications;

        if (!classifications || !classifications.length) {
            var p = document.createElement('p');
            p.className = 'listing-description tier-normal';
            // The importer preserves employer header fields as separate lines.
            // Show them once, keeping all the original body text available.
            const { workplace } = postingNotes(opportunity);
            p.textContent = listingDescription(opportunity).split('\n')
                .filter(line => !workHeaders.has(line) || !workplace.includes(line)).join('\n');
            formatEmployerText(p);
            container.appendChild(p);
            return;
        }

        var groups = [];
        var currentGroup = null;

        classifications.forEach(function(item) {
            if (currentGroup && currentGroup.tier === item.tier) {
                currentGroup.sentences.push(item.text);
            } else {
                currentGroup = { tier: item.tier, sentences: [item.text] };
                groups.push(currentGroup);
            }
        });

        groups.forEach(function(group) {
            var p = document.createElement('p');
            p.className = 'listing-description';

            if (group.tier === 'highlight') {
                group.sentences.forEach(function(sentence, i) {
                    if (i > 0) p.appendChild(document.createTextNode(' '));
                    var span = document.createElement('span');
                    span.className = 'tier-highlight';
                    span.textContent = sentence;
                    p.appendChild(span);
                });
            } else {
                p.classList.add('tier-' + group.tier.replace('_', '-'));
                p.textContent = group.sentences.join(' ');
            }

            container.appendChild(p);
        });
    }

    function setLoading(isLoading) {
        if (els.refreshBtn) els.refreshBtn.disabled = isLoading;
        const mobileRefresh = $id('m-refresh-btn');
        if (mobileRefresh) mobileRefresh.disabled = isLoading;
        if (!els.skeletonList) return;

        if (isLoading && !state.isMobile && !state.sharedId && !state.listings.length) {
            els.skeletonList.classList.remove('is-hidden');
        } else {
            els.skeletonList.classList.add('is-hidden');
        }
    }

    function showError(message, retry) {
        showingListingError = Boolean(retry);
        [els.errorBanner, $id('m-error')].forEach(banner => {
            if (!banner) return;
            banner.textContent = message;
            if (retry) {
                const button = document.createElement('button');
                button.className = 'listing-retry';
                button.type = 'button';
                button.textContent = 'Retry';
                button.addEventListener('click', retry);
                banner.appendChild(button);
            }
            banner.classList.remove('is-hidden');
        });
    }

    function clearError() {
        showingListingError = false;
        if (els.errorBanner) {
            els.errorBanner.textContent = '';
            els.errorBanner.classList.add('is-hidden');
        }
        var mErr = document.getElementById('m-error');
        if (mErr) {
            mErr.textContent = '';
            mErr.classList.add('is-hidden');
        }
    }

    function failedAdditionalResults() {
        return Array.from(failedExtras).filter(needsExtraJobs);
    }

    function updateListingError() {
        const failed = failedAdditionalResults();
        if (listingLoadFailed) {
            showError(state.sharedId ? 'Could not load this job.' : state.listings.length ?
                'Could not refresh. Showing the last jobs loaded.' : 'Could not load jobs.', loadListings);
        } else if (guestHistoryIncomplete) {
            showError('Some tracked jobs could not load.', () => {
                loadGuestHistory();
                renderListings();
            });
        } else if (failed.length) {
            showError(failed.length === 1 && failed[0] === 'olderJobs' ? 'Older posts could not load.' :
                'Some jobs could not load.', () => {
                loadAdditionalResults();
                renderListings();
            });
        } else if (accountStatusFailed) {
            showError('Could not load your tracked jobs.', refreshAccountStatuses);
        } else if (showingListingError) {
            clearError();
        }
    }

    function checkedAvailability(job) {
        if (job?.is_active !== true) return job;
        const revision = window.ppAvailability?.applicationUpdate?.(job, listingTimestamp);
        if (revision) return { ...job, is_active: false, [linkProof]: revision };
        if (window.ppAvailability?.withdrawn(job, listingTimestamp)) return { ...job, is_active: false };
        const mode = window.ppAvailability?.employerWorkplace?.(job, listingTimestamp);
        if (!mode) return job;
        // The cached match score and its explanation assume remote work.
        // Avoid a new score or an unsupported remote-work promise.
        return { ...job, is_remote: false, employer_workplace: mode, score: null, match_reasons: [] };
    }

    function dedupeListings(listings) {
        const seen = new Set();
        return listings.filter((item) => {
            if (!item || item.id == null) return false;
            if (seen.has(item.id)) return false;
            seen.add(item.id);
            return true;
        });
    }

    function normalizeUserOpportunity(item) {
        if (!item || !item.opportunity) return null;

        return {
            ...item.opportunity,
            in_current_feed: item.in_current_feed ?? item.opportunity.in_current_feed,
            score: item.score ?? item.opportunity.score,
            user_status: item.status,
            user_opportunity_id: item.id,
        };
    }

    async function fetchAllListings() {
        if (state.statusFilter !== 'all' && isAuthenticated()) {
            const account = activeAccount;
            const statusFilter = state.statusFilter;
            await Promise.all(statusWrites.values());
            if (account !== activeAccount || statusFilter !== state.statusFilter) return [];
            const revision = statusRevision;
            const filter = currentStatusFilter();
            var params = {
                status_filter: filter.status,
                limit: PAGE_SIZE,
            };
            var results = [];
            for (var page = 0; page < MAX_PAGES; page += 1) {
                var batch = await window.api.getUserOpportunities({
                    ...params,
                    offset: results.length,
                });
                if (!Array.isArray(batch) || batch.length === 0) break;
                results.push(...batch);
                if (batch.length < PAGE_SIZE) break;
            }
            var normalized = results.map(normalizeUserOpportunity).filter(Boolean);

            if (account === activeAccount && statusFilter === state.statusFilter && revision === statusRevision) {
                state[filter.store].clear();
                normalized.forEach(opp => setLocalStatus(opp.id, opp.user_status));
            }

            return dedupeListings(normalized).map(checkedAvailability).map(rememberFeedWindow);
        }

        return fetchFeed();
    }

    async function fetchFeed(filterStatus, windowName) {
        const items = [];

        for (let page = 0; page < MAX_PAGES; page += 1) {
            const batch = await window.api.getOpportunityFeed({
                compact: true,
                filter_status: filterStatus,
                window: windowName,
                limit: PAGE_SIZE,
                offset: items.length,
            });

            if (!Array.isArray(batch)) throw new Error('Could not read the job feed.');
            if (batch.length === 0) break;

            items.push(...batch);
            if (batch.length < PAGE_SIZE) break;
        }

        const feed = dedupeListings(items).map(checkedAvailability).map(rememberFeedWindow);
        if (items.length >= PAGE_SIZE * MAX_PAGES) cappedOrderFeeds.add(feed);
        return feed;
    }

    // Browsing and guest history can need the same page before either has
    // received it. Share the read only within this feed refresh.
    function fetchExtraPage(field, filterStatus, windowName) {
        const pending = pendingExtraPages.get(field);
        if (pending) return pending;
        const request = fetchFeed(filterStatus, windowName).finally(() => {
            if (pendingExtraPages.get(field) === request) pendingExtraPages.delete(field);
        });
        pendingExtraPages.set(field, request);
        return request;
    }

    function availableListings() {
        if (state.statusFilter === 'all') {
            const local = state.locationScope === 'local';
            const extras = local ? [] : state.extraJobs || [];
            const older = state.includeOlder ? (state.olderJobs || []).filter(job => !local || job.filter_status === 'pass') : [];
            if (!extras.length && !older.length) return state.listings;
            return dedupeListings([...state.listings, ...extras, ...older]);
        }
        if (isAuthenticated()) return state.listings;
        return dedupeListings([...state.listings, ...(state.extraJobs || []), ...(state.olderJobs || []), ...guestHistory.values()]);
    }

    function resetGuestHistory() {
        guestHistoryGeneration++;
        loadingGuestHistory = false;
        guestHistoryIncomplete = false;
        guestHistory.clear();
    }

    async function loadGuestHistory() {
        const generation = ++guestHistoryGeneration;
        loadingGuestHistory = guestHistoryIncomplete = false;
        if (activeAccount !== null || state.statusFilter === 'all' || loadingListings) return;
        const tracked = state[currentStatusFilter().store];
        const missingIds = () => {
            const local = new Set(availableListings().map(opp => opp.id));
            return [...tracked].filter(id => !local.has(id));
        };
        let missing = missingIds();
        if (!missing.length) return;
        loadingGuestHistory = true;
        // Large lists can be covered by two public pages. For a short list
        // the existing individual lookups transfer less data.
        if (missing.length > 3) {
            const pages = [
                ['extraJobs', 'exception'], ['olderJobs', 'eligible', 'older'],
            ].filter(([field]) => state[field] === null);
            const results = await Promise.allSettled(pages.map(args => fetchExtraPage(...args)));
            if (generation !== guestHistoryGeneration || activeAccount !== null) return;
            results.forEach((result, i) => {
                if (result.status === 'fulfilled') state[pages[i][0]] = result.value;
            });
            missing = missingIds();
            if (missing.length && results.some(result => result.status === 'rejected')) {
                // When every needed page failed, each already exhausted its
                // public hosts. Let the reader retry instead of repeating the
                // outage for each tracked ID. Keep any successful page.
                if (results.every(result => result.status === 'rejected')) {
                    guestHistoryIncomplete = true;
                    missing = [];
                } else if (missing.length > 3) {
                    guestHistoryIncomplete = true;
                    missing.length = 3;
                }
            }
        }
        // Look up only this device's missing listings. Limit concurrent requests
        // and ignore results from a previous tab or account.
        async function fetchNext() {
            while (generation === guestHistoryGeneration && missing.length) {
                const id = missing.shift();
                try {
                    const job = await window.api.getOpportunity(id);
                    if (generation !== guestHistoryGeneration) return;
                    if (job?.id === id) guestHistory.set(id, rememberFeedWindow(checkedAvailability(job)));
                    else guestHistoryIncomplete = true;
                } catch (error) {
                    if (generation !== guestHistoryGeneration) return;
                    if (error.status === 404) {
                        guestHistory.set(id, { id, title: 'Listing unavailable', is_active: false, unavailable: true });
                    } else {
                        guestHistoryIncomplete = true;
                    }
                }
            }
        }
        await Promise.all(Array.from({ length: Math.min(3, missing.length) }, fetchNext));
        if (generation !== guestHistoryGeneration || activeAccount !== null) return;
        loadingGuestHistory = false;
        renderListings();
    }

    function needsExtraJobs(field) {
        return !state.sharedId && state.statusFilter === 'all' &&
            (field === 'olderJobs' ? state.includeOlder : state.locationScope !== 'local');
    }

    function loadingMoreJobs() {
        return Array.from(loadingExtras).some(needsExtraJobs);
    }

    async function loadExtraJobs(field, filterStatus, windowName) {
        if (!needsExtraJobs(field) || loadingExtras.has(field) || state[field] !== null) return;
        const generation = locationLoadGeneration;
        failedExtras.delete(field);
        loadingExtras.add(field);
        syncFilterControls();
        try {
            const extras = await fetchExtraPage(field, filterStatus, windowName);
            if (generation !== locationLoadGeneration) return;
            state[field] = extras;
        } catch (error) {
            if (generation !== locationLoadGeneration) return;
            failedExtras.add(field);
        } finally {
            if (generation === locationLoadGeneration) {
                loadingExtras.delete(field);
                const needed = needsExtraJobs(field);
                const restore = needed && readingPosition();
                syncFilterControls();
                if (needed) renderListings({ more: true });
                if (restore) restore();
            }
        }
    }

    function loadAdditionalResults() {
        if (loadingListings || listingLoadFailed) return;
        loadExtraJobs('extraJobs', 'exception');
        loadExtraJobs('olderJobs', 'eligible', 'older');
    }

    function sortListings(listings, sort = state.sort, intent = {}) {
        if (sort === 'recommended') return listings;
        const value = (opp) => {
            if (sort === 'score') return opp.score ?? -1;
            if (sort === 'pay') {
                const markets = officePay(opp);
                if (markets) {
                    const rates = relevantRanges(markets, intent);
                    return rates.length ? Math.min(...rates.map(o => o.max)) : -1;
                }
                const raw = listedPay(opp);
                // Keep quoted rates ahead of missing pay without annualizing
                // a freelance day, hour or other incomparable amount.
                // A location-specific or otherwise qualified quote can be useful
                // without establishing a comparable annual figure for this job.
                if (!nonAnnualRate.test(raw) && !otherCurrency.test(raw) && !payNotes(opp).scope) {
                    const annual = opp.salary_max || opp.salary_min;
                    if (annual > 0) return annualMaximum(opp, raw) ?? annual;
                }
                return /\d/.test(raw) || opp.salary_max > 0 || opp.salary_min > 0 ? -1 : -2;
            }
            return listingTimestamp(sort === 'posted' ? opp.posted_date : opp.first_seen) || 0;
        };
        // Compute each pay or date key once, including when several jobs tie.
        const keys = new Map();
        for (const opp of listings) keys.set(opp, value(opp));
        return listings.sort((a, b) => keys.get(b) - keys.get(a));
    }

    // A still-active record can outlast a structured application deadline.
    // Do not infer expiry from a date mentioned only in the description.
    function deadlinePassed(opp, when = Date.now()) {
        if (opp.closing_at && listingTimestamp(opp.closing_at) <= when) return true;
        if (!opp.closing_date || !/^\d{4}-\d{2}-\d{2}$/.test(opp.closing_date)) return false;
        const day = listingTimestamp(opp.closing_date);
        return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === opp.closing_date &&
            day + 86400000 <= when;
    }

    // An accepted result can age out while a tab is open. Preserve the
    // server's decision at load, and update only known public feed cutoffs.
    const feedWindows = new WeakMap();

    function rememberFeedWindow(job) {
        if (!job || job.in_current_feed === false || feedWindows.has(job)) return job;
        const now = Date.now();
        const seen = listingTimestamp(job.first_seen);
        if (!Number.isFinite(seen) || seen > now) return job;
        const posted = listingTimestamp(job.posted_date);
        const updated = listingTimestamp(job.source_updated_at);
        const checked = listingTimestamp(job.employer_verified_at);
        const day = 86400000;
        const verified = checked <= now && (['greenhouse', 'smartrecruiters', 'workday'].includes(job.source)
            || job.source === 'successfactors' && ['bbc', 'paramount'].includes(job.source_company));
        const recheck = verified ? checked + 2 * day : -Infinity;
        let recent = seen + 21 * day;
        let end = recent;
        if (posted <= now) {
            const revised = job.source === 'greenhouse' && updated > posted && updated <= now;
            const edit = revised ? updated + 21 * day : -Infinity;
            end = Math.max(end, Math.min(posted + 120 * day, Math.max(edit, recheck)));
            if (job.filter_tier === 'regional') end = Math.min(end, Math.max(posted + 21 * day, recheck));
            if (!revised) recent = Math.max(recent, Math.min(posted + 21 * day, recheck));
            recent = Math.min(recent, end);
        }
        // Missing metadata or a clock mismatch must not hide an accepted row.
        if (end >= now) feedWindows.set(job, { end, recent });
        return job;
    }

    function outsideFeed(opp) {
        return opp.in_current_feed === false || feedWindows.get(opp)?.end < Date.now();
    }

    function inBrowseWindow(opp) {
        if (opp.is_active === false || deadlinePassed(opp) || outsideFeed(opp)) return false;
        return state.includeOlder || !(feedWindows.get(opp)?.recent < Date.now());
    }

    function availabilityNotice(opp) {
        return outsideFeed(opp) && opp.is_active === true
            ? 'Outside the current feed. Check the employer’s posting before applying.'
            : '';
    }

    function disableUnavailableLink(link, opp, sharing) {
        const expired = deadlinePassed(opp);
        if (!expired && (!sharing || !outsideFeed(opp))) return false;
        link.removeAttribute('href');
        link.removeAttribute('role');
        if (link.nextElementSibling?.classList.contains('pp-manual-share')) link.nextElementSibling.remove();
        link.setAttribute('aria-disabled', 'true');
        link.setAttribute('aria-label', expired ? 'Application deadline passed' : 'Outside the current feed');
        link.textContent = expired ? 'Deadline passed' : 'Outside the current feed';
        $id('job-link-status').textContent = expired ? 'The application deadline has passed.' : availabilityNotice(opp);
        return true;
    }

    function guardAvailability(link, opp, sharing = false) {
        // A card can stay open across the cutoff. The Saved picker also
        // checks availability at the moment a person shares.
        if (!sharing && !opp.closing_at && !opp.closing_date) return link;
        link.addEventListener('click', event => {
            if (!disableUnavailableLink(link, opp, sharing)) return;
            event.preventDefault();
            event.stopImmediatePropagation();
        }, true);
        return link;
    }

    function originalLink(opp, mobile) {
        const url = opp.is_active === false || deadlinePassed(opp) ? null : safeExternalUrl(opp.url);
        if (!url) return null;
        const link = document.createElement('a');
        link.className = mobile ? 'm-overlay-apply' : 'pp-action-link';
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = mobile ? 'View original posting' : 'View posting ↗';
        link.setAttribute('aria-label', (mobile ? 'View original posting for ' : 'View posting for ') + shareContext(opp) + ' in a new tab');
        return guardAvailability(link, opp);
    }

    // Compare each visible job once. An employer may post two openings with
    // the same title, pay and cities, including the same cities in a different order.
    function distinguishReferences(listings) {
        const groups = new Map();
        const show = new Set();
        for (const opp of listings) {
            if (!publicWorkdayReference(opp)) continue;
            const offices = splitPlaces(opp.location_raw || '').map(cityKey).sort();
            const key = JSON.stringify([opp.company_name, opp.title, offices, cardPay(opp)]);
            if (groups.has(key)) {
                show.add(groups.get(key));
                show.add(opp.id);
            } else groups.set(key, opp.id);
        }
        return show;
    }

    let visibleReferences = new Set();
    let repeatedTitles = new Set();

    function regularTravelLabel(line) {
        return line?.replace(/^remote (?:ok|allowed|permitted) with regular travel to /i, 'Regular travel to ').replace(/\.$/, '');
    }

    const gameWorkCache = new WeakMap();
    function gameWork(opp) {
        if (!gameWorkCache.has(opp)) gameWorkCache.set(opp, computeGameWork(opp));
        return gameWorkCache.get(opp);
    }

    function computeGameWork(opp) {
        // Only name the specialty when the advertised duties establish it.
        // A sports broadcast, a studio's catalogue or a past job is insufficient.
        const title = opp.title || '';
        if (/\b(?:games?|gaming|gameplay)\b/i.test(title)) return '';
        const producer = /\bproducers?\b/i.test(title);
        if (!producer && !/\bcreative director\b/i.test(title)) return '';
        const text = listingDescription(opp).slice(0, 6500).replace(/\s+/g, ' ');
        if (/\b(?:shoot|edit|direct|produce|create|deliver|record|film)(?:ing|s)? (?:[\w-]+ ){0,4}(?:video|broadcast|trailer|recap|podcast|film|documentar(?:y|ies)|livestream|highlight)s?\b/i.test(text)) return '';
        if (producer) {
            const duties = /\b(?:own|lead|manage|coordinate|oversee|drive|build|develop|contribute)(?: and (?:coordinate|manage|oversee))? (?:the |our |hands-on |to |prototype and |day-to-day |development of |large |new |core |multiple |complex ){0,6}(?:game systems|game development|gameplay systems|game design)\b/i;
            const evidence = /\b(?:mobile games|playable experiences|liveops|game systems and features|game development teams|gameplay systems|prototype and game development)\b/i;
            return duties.test(text) && evidence.test(text) ? 'Game development' : '';
        }
        return /\bplayer experience\b[^.!?]{0,60}\bwithin Netflix Games\b/i.test(text)
            && /\b(?:guide|support) titles from initial concept through production, launch, and live operations\b/i.test(text)
            ? 'Game development' : '';
    }

    function assignmentLabel(opp) {
        // Use an explicit assignment from the hiring sentence or duties.
        // A portfolio of properties, other shows or past credits isn't enough.
        const title = opp.title || '';
        const company = opp.company_name;
        const has = pattern => postingNotes(opp).lines.some(line => pattern.test(line));
        if (company === 'NBCUniversal' && /^(?:Sr\.|Senior) Director, Production Operations$/i.test(title) &&
            has(/^You will oversee (?:a significant slate of )?advertising and marketing productions\b/i)) {
            return 'Advertising';
        }
        if (company === 'Fox Corporation' && /^Hybrid Senior\/Line Producer$/i.test(title) &&
            has(/^FOX News Media is looking for .{0,70}Hybrid Senior\/Line Producer to help lead the editorial development and production of a weekly, one-on-one talk show\b/i)) {
            return 'Weekly talk show';
        }
        if (company === 'Hearst Magazines' && /^Supervising Producer$/i.test(title) &&
            has(/^Produce (?:high-volume )?celebrity and editorial video content, primarily for Esquire\b/i)) {
            return 'Esquire video';
        }
        if (company === 'Hearst Magazines' && /^Temporary Video Producer$/i.test(title) &&
            has(/^As a Temporary Video Producer on the HearstMade team,\s/i) &&
            has(/^HearstMade is Hearst Magazines’ .*\bbranded content studio\b/i)) {
            return 'Branded video';
        }
        if (company === 'Dow Jones' && /^Senior Booking Producer$/i.test(title) &&
            has(/^The Senior Booking Producer will help build a booking function for Dow Jones original videos\b/i) &&
            has(/^Job Description: About the Role Dow Jones is building .*\bbusiness news now\b/i)) {
            return 'Business news';
        }
        if (company === 'Dow Jones' && /^Executive Producer, Original Video$/i.test(title) &&
            has(/^(?:You Will )?Own a specific show’s editorial planning and rundown through live production\b/i) &&
            has(/^Shape each show around the news agenda\b/i)) {
            return 'Live news';
        }
        if (company === 'CBS' && /^Senior Social Media Producer$/i.test(title) &&
            has(/^The Senior Social Media Producer will produce, write, and edit social media content and copy for 60 Minutes\b/i)) {
            return '60 Minutes';
        }
        if (company === 'CBS' && /^WGA Line Producer$/i.test(title) &&
            has(/^CBS News Streaming is seeking a (?:New York-based )?WGA Line Producer\b/i)) {
            return 'CBS News Streaming';
        }
        return '';
    }

    // Use the same employment classification in search and in a shared job.
    // An on-site requirement describes where the work happens, not the employment type.
    function employmentLabel(opp) {
        const { conditions } = searchFields(opp);
        const full = conditions.includes('fulltime');
        const part = conditions.includes('parttime');
        if (full === part || /\b(?:part|full)[- ]?time\b/i.test(opp.title || '')) return '';
        return full ? 'Full-time' : 'Part-time';
    }

    function shareContext(opp, includeTerms = false) {
        // Only public listing details belong in a message. Show all offices,
        // even if the visitor's preferences hide them on their own feed.
        const title = sharedJobLabel(opp).trim();
        let office = cardLocation(opp, true).place;
        // A title may already end in the full office, e.g. “Kansas City, Missouri”.
        const suffix = (opp.title || '').split(/\s+[-–—]\s+/).pop();
        if (office && suffix.includes(',') && cityKey(suffix) === cityKey(office)) office = '';
        const pay = cardPay(opp);
        const rate = /^(?:pay|salary) not listed\.?$/i.test(pay) ? '' : pay;
        // A public requisition distinguishes applications even when title and pay match.
        const reference = publicWorkdayReference(opp);
        const notes = postingNotes(opp);
        let travel = regularTravelLabel(notes.remoteTravel);
        if (includeTerms && office === 'Remote · Los Angeles, CA' && travel === 'Regular travel to LA' &&
            notes.workplace.some(line => /^Los Angeles metro area preferred\.?$/i.test(line))) {
            office = 'Remote';
            travel = 'Regular travel to LA (metro area preferred)';
        }
        let option = '';
        if (notes.alternative) option = remoteOfficeLabel(notes.alternative, true);
        if (notes.possibleRemote) option = 'Remote candidates may also be considered';
        const named = otherWorksite(opp, notes.onsite);
        if (named) option = 'Full-time on-site in ' + named;
        if (notes.studio) option = officeSummary(opp);
        if (notes.mode) option = newsroomOption(opp, notes.mode, true) || option;
        const details = [title, gameWork(opp), office, option, travel];
        if (includeTerms) {
            const assignment = assignmentLabel(opp);
            if (assignment && !details.some(value => containsTerm(searchText(value), searchText(assignment)))) {
                const employer = listingEmployer(opp);
                // Keep a named team together when the employer already ends the heading.
                if (title.endsWith(' at ' + employer) && assignment.startsWith(employer + ' ')) {
                    details[0] += assignment.slice(employer.length);
                } else {
                    details.splice(1, 0, assignment);
                }
            }
            const add = text => {
                if (text && !details.some(value => value && value.toLowerCase().includes(text.toLowerCase()))) details.push(text);
            };
            if (!opp.is_remote && !notes.possibleRemote && !option && /^On-site: This is an on-site role based in /i.test(notes.mode)) {
                add('On-site');
            }
            if (!opp.is_remote && !notes.possibleRemote && !notes.alternative) {
                const attendance = officeSummary(opp);
                const mode = workMode(notes.mode || '');
                if (attendance) add(attendance);
                else if (mode && !option && !/\bhybrid\b/i.test(office || '')) add(mode);
            }
            add(employmentLabel(opp));
            if (notes.project) add('Temporary project');
            if (notes.noBenefits) add('Fixed term · Non-staff · No benefits');
            if (notes.contract) add('Contract');
            if (notes.time) add(weeklyHoursLabel(notes.time));
            if (notes.workplace.some(line => /^An as-needed employee is hired to work on a daily basis with no requirement for a regular schedule\.$/i.test(line))) {
                add('No regular schedule');
            }
            add(notes.duration);
            add(notes.hours);
            if (notes.workplace.some(line => /^The employee must also reside in Washington, D\.C\. \/ Maryland \/ Virginia\.?$/i.test(line))) {
                add('Must live in DC, MD or VA');
                const days = notes.workplace.map(line => line.match(
                    /^The employee will be required to be in the office at the Washington, D\.C\. location at least ([1-5](?:[-–][1-5])?) days a week\.?$/i
                )).find(Boolean);
                if (days) add('Office at least ' + days[1].replace('-', '–') + ' days/week');
            }
            if (!travel && notes.workplace.some(line =>
                /^Occasional travel to our [a-z .'-]{2,42} office or other domestic locations may be required\b/i.test(line))) {
                add('Occasional travel may be required');
            }
        }
        return [...details, rate, reference, closingLabel(opp)].filter(Boolean).join(' · ');
    }

    function publicJobUrl(opp) {
        const url = new URL('/', window.location.origin);
        url.searchParams.set('job', opp.id);
        // Only the public board shares a preview. Do not copy a runtime API
        // override, private filters, or a local preview into a recipient's URL.
        if (window.location.origin === 'https://producer-producer.com' && hasPublicPreview(opp)) {
            url.href = 'https://api2.producer-producer.com/jobs/' + opp.id;
        }
        return url;
    }

    function jobLink(opp) {
        const link = shareLink(publicJobUrl(opp), 'job', shareContext(opp, true), opp.title?.trim() || 'this role', sharedJobLabel(opp), opp);
        return guardAvailability(link, opp, true);
    }

    function shareLink(url, kind, description, title, shareTitle, job = null) {
        const link = document.createElement('a');
        link.className = 'pp-' + kind + '-link';
        link.href = url.href;
        const name = kind === 'job' ? 'Job' : 'Search';
        const subject = title ? ' for ' + title : '';
        const label = text => {
            if (link.getAttribute('aria-disabled') === 'true') return;
            link.textContent = text;
            link.setAttribute('aria-label', text + (kind === 'job' ? ' for ' + description : subject));
        };
        label(name + ' link');
        const shareData = { title: shareTitle + ' · Producer-Producer', text: description, url: url.href };
        // Keep the original search or public preview available when the
        // recipient's browser redirects, or the sender cannot use either API.
        const manualCopy = kind === 'search' || url.origin !== window.location.origin;
        let canShare = typeof navigator.share === 'function' && navigator.canShare?.(shareData) !== false;
        if (canShare || navigator.clipboard?.writeText || manualCopy) {
            label(canShare ? 'Share ' + kind : 'Copy ' + kind + ' link');
            link.setAttribute('role', 'button');
            let reset;
            let sharing = false;
            let field;
            const hideField = () => {
                field.remove();
                field = null;
                label('Copy ' + kind + ' link');
                link.focus();
            };
            link.addEventListener('keydown', event => {
                if (event.key === ' ' && link.hasAttribute('role')) {
                    event.preventDefault();
                    link.click();
                }
            });
            link.addEventListener('click', async event => {
                if (!link.hasAttribute('role') || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                if (sharing) return;
                clearTimeout(reset);
                const status = $id('job-link-status');
                status.textContent = '';
                if (field) return hideField();
                sharing = true;
                try {
                    if (canShare) {
                        try {
                            await navigator.share(shareData);
                            return;
                        } catch (error) {
                            // Canceling the share sheet should leave the clipboard untouched.
                            if (error?.name === 'AbortError') return;
                            canShare = false;
                        }
                    }
                    // A canceled or unsupported native sheet can return in a new application window.
                    if (job && (!link.isConnected || disableUnavailableLink(link, job, true))) return;
                    if (navigator.clipboard?.writeText) {
                        try {
                            await navigator.clipboard.writeText(url.href);
                            label('Copied ✓');
                            status.textContent = name + ' link copied' + subject;
                            reset = setTimeout(() => label('Copy ' + kind + ' link'), 3000);
                            return;
                        } catch {
                            // Clipboard permission may be denied even when the method exists.
                        }
                    }
                    if (manualCopy) {
                        if (!link.isConnected || (job && disableUnavailableLink(link, job, true))) return;
                        field = document.createElement('input');
                        field.className = 'pp-manual-share';
                        field.type = 'text';
                        field.readOnly = true;
                        field.value = url.href;
                        field.setAttribute('aria-label', 'Select and copy the ' + kind + ' link' + subject);
                        field.addEventListener('keydown', event => {
                            if (event.key !== 'Escape') return;
                            event.preventDefault();
                            event.stopPropagation();
                            hideField();
                        });
                        label('Hide ' + kind + ' link');
                        link.after(field);
                        field.focus();
                        field.select();
                        return;
                    }
                    link.removeAttribute('role');
                    label('Open ' + kind + ' link');
                    status.textContent = 'Copy unavailable. Open the ' + kind + ' link' + subject;
                } finally {
                    sharing = false;
                }
            });
        }
        return link;
    }

    function buildFeedActions(opp) {
        const div = document.createElement('div');
        div.className = 'pp-actions';
        const current = statusFromSnapshot(statusSnapshot(opp.id));
        const actions = opp.is_active === false
            ? [[null, 'pass', 'Remove from list']]
            : [['todo', 'save', 'Save', 'Unsave'], ['applied', 'apply', 'Mark applied', 'Unmark applied'],
                ['ignored', 'pass', 'Pass', 'Restore']];
        actions.forEach(([status, key, label, selectedLabel]) => {
            const button = document.createElement('button');
            button.className = 'pp-action-btn pp-action-' + key;
            if (status) {
                button.dataset.statusAction = status;
                button.dataset.label = label;
                button.dataset.selectedLabel = selectedLabel;
                updateStatusButton(button, current);
            } else {
                button.textContent = label;
            }
            button.type = 'button';
            button.addEventListener('click', () => {
                const active = statusFromSnapshot(statusSnapshot(opp.id)) === status;
                recordStatus(opp, active ? null : status, button);
            });
            div.appendChild(button);
        });
        const link = originalLink(opp, false);
        if (link) div.appendChild(link);
        if (shareableJob(opp)) div.appendChild(jobLink(opp));
        return div;
    }

    function buildSwipeRow() {
        var row = document.createElement('div');
        row.className = 'pp-swipe-row';

        var pass = document.createElement('div');
        pass.className = 'pp-swipe-row-pass';
        pass.textContent = '← swipe to pass';

        var mid = document.createElement('div');
        mid.className = 'pp-swipe-row-mid';

        var save = document.createElement('div');
        save.className = 'pp-swipe-row-save';
        save.textContent = 'save →';

        row.appendChild(pass);
        row.appendChild(mid);
        row.appendChild(save);
        return row;
    }

    function recordStatus(opp, status, btn) {
        if (activeAccount !== accountKey()) return;
        var prev = statusSnapshot(opp.id);
        if (statusFromSnapshot(prev) === status) return;
        setLocalStatus(opp.id, status);
        saveStatusSets(opp.id);
        if (btn) {
            const card = btn.closest('.pp-card');
            if (card) updateCardState(card, status);
            if (state.statusFilter !== 'all' || status === 'ignored') {
                const next = card?.closest('.pp-card-wrap')?.nextElementSibling?.dataset.opportunityId;
                renderListings();
                if (card) focusListing(next);
            }
        }
        updateMobileCounts();
        persistStatus(opp, status);
        showUndoToast(opp, status, prev, btn);
    }

    function focusListing(id) {
        const feed = state.isMobile ? $id('m-feed') : els.companyList;
        const cards = [...feed.querySelectorAll('.pp-card-wrap')];
        const card = cards.find(el => el.dataset.opportunityId === String(id)) || cards[0];
        const control = card?.querySelector('.pp-card-toggle') ||
            $id(state.isMobile ? 'mobile-browse' : 'desktop-browse')?.querySelector('.listing-search');
        control?.focus({ preventScroll: !state.isMobile });
    }

    function updateStatusButton(button, status) {
        const selected = button.dataset.statusAction === status;
        button.classList.toggle('is-active', selected);
        button.setAttribute('aria-pressed', String(selected));
        button.textContent = selected ? button.dataset.selectedLabel : button.dataset.label;
    }

    function updateCardState(card, status) {
        const label = card.querySelector('.pp-card-status');
        if (!label || card.classList.contains('is-closed')) return;
        label.textContent = status ? statusLabel(status) : '';
        label.hidden = !label.textContent;
        card.querySelectorAll('[data-status-action]').forEach(button => updateStatusButton(button, status));
    }

    function createListingCard(opp, mode, showOffice, dateSort, searchCity, reopen) {
        var wrap = document.createElement('div');
        wrap.className = 'pp-card-wrap';
        wrap.setAttribute('data-opportunity-id', opp.id);

        var scoreEl = document.createElement('div');
        scoreEl.className = 'pp-score';
        if (state.sharedId === opp.id || (state.sort !== 'score' && !(state.minScore && state.statusFilter === 'all'))) {
            scoreEl.hidden = true;
        }
        if (opp.score == null) scoreEl.hidden = true;
        scoreEl.textContent = opp.score == null ? '—' : Math.round(opp.score);
        scoreEl.setAttribute('role', 'img');
        scoreEl.setAttribute('aria-label', opp.score == null ? 'No match score' : 'Match score ' + scoreEl.textContent + ' out of 100');
        scoreEl.title = scoreEl.getAttribute('aria-label');
        wrap.appendChild(scoreEl);

        if (mode === 'swipe') {
            var swipeBg = document.createElement('div');
            swipeBg.className = 'pp-swipe-bg';
            wrap.appendChild(swipeBg);
        }

        var card = document.createElement('div');
        card.className = 'pp-card paper-card';
        const expired = deadlinePassed(opp);
        card.classList.toggle('is-closed', opp.is_active === false || expired);

        var head = document.createElement('div');
        head.className = 'pp-card-head';

        var titleArea = document.createElement('div');
        titleArea.className = 'pp-title-area';

        var title = document.createElement('h2');
        title.className = 'pp-card-title';
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'pp-card-toggle';
        toggle.textContent = opp.title || 'Untitled role';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.setAttribute('aria-controls', 'posting-' + opp.id);
        title.appendChild(toggle);

        var coRow = document.createElement('div');
        coRow.className = 'pp-co-row';

        var coName = document.createElement('span');
        coName.className = 'pp-co-name';
        coName.textContent = listingEmployer(opp) || 'Unknown Company';

        coRow.appendChild(coName);
        const posted = listingDate(opp);
        const updated = updateDate(opp);
        const seen = listingTimestamp(opp.first_seen);
        const added = Number.isFinite(seen) ? 'Added ' + fmtDate(opp.first_seen) : '';
        const checked = listingTimestamp(opp.employer_verified_at);
        const shared = state.sharedId === opp.id;
        const checkedAfterUpdate = shared && updated && checked > listingTimestamp(opp.source_updated_at) &&
            fmtDate(opp.employer_verified_at) !== fmtDate(opp.source_updated_at);
        const verified = (!updated || checkedAfterUpdate) && Number.isFinite(checked) && checked <= Date.now() && opp.is_active !== false;
        const sort = state.sharedId ? '' : dateSort || state.sort;
        // When sorting by a date, show that same date even if the employer
        // updated an old post. Keep the original chronology in the details.
        const older = jobAge(opp) > 21 || listingTimestamp(opp.posted_date) < Date.now() - 21 * 86400000;
        let primary = posted;
        if (sort === 'newest' && added) primary = added;
        else if (sort !== 'posted' && older && updated) primary = updated;
        const dates = [posted, updated, verified && 'Checked ' + fmtDate(opp.employer_verified_at)];
        // A shared job with an explanation can keep discovery history there.
        // Without it, preserve a distinct discovery date alongside the post.
        const hasRanking = shared && Array.isArray(opp.match_reasons) &&
            opp.match_reasons.some(reason => typeof reason === 'string' && reason.trim());
        if (seen - listingTimestamp(opp.posted_date) >= 86400000 && !verified && !hasRanking) dates.push(added);
        // If both timestamps fall on one day, use a single tag with the
        // discovery label when collapsed and the posting label in details.
        const sameDay = primary === added && posted === 'Posted ' + fmtDate(opp.first_seen);
        if (primary && !sameDay && !dates.includes(primary)) dates.push(primary);
        for (const date of dates.filter(Boolean)) {
            const visible = date === primary || (sameDay && date === posted);
            appendDataCell(coRow, 'pp-co-tag pp-view-date' + (visible ? '' : ' detail-only'), date);
            if (!visible) continue;
            const tag = coRow.lastElementChild;
            const year = ', ' + new Date().getUTCFullYear();
            const short = primary.endsWith(year) ? primary.slice(0, -year.length) : primary;
            if (short !== date) {
                tag.dataset.fullDate = date;
                tag.dataset.shortDate = short;
                tag.textContent = short;
            }
        }
        const closing = closingLabel(opp);
        if (closing) {
            const deadline = document.createElement('span');
            deadline.className = 'pp-closing';
            deadline.dataset.fullDate = closing;
            deadline.dataset.shortDate = closingLabel(opp, true);
            deadline.textContent = deadline.dataset.shortDate;
            coRow.appendChild(deadline);
        }
        const reference = publicWorkdayReference(opp);
        if (reference && (state.sharedId || visibleReferences.has(opp.id))) {
            appendDataCell(coRow, 'pp-role-reference', reference);
        }
        const status = document.createElement('span');
        status.className = 'pp-card-status';
        if (opp[linkProof]) status.textContent = opp[linkProof].replacement ? 'Reposted' : 'Link unavailable';
        else if (opp.is_active === false) status.textContent = opp.unavailable ? 'Unavailable' : 'Closed';
        else if (expired) status.textContent = 'Deadline passed';
        coRow.appendChild(status);
        titleArea.appendChild(title);
        titleArea.appendChild(coRow);
        head.appendChild(titleArea);
        card.appendChild(head);
        updateCardState(card, statusFromSnapshot(statusSnapshot(opp.id)));

        var dataGrid = document.createElement('div');
        dataGrid.className = 'pp-data-grid';

        const sal = cardPay(opp);
        const missingPay = /^(?:pay|salary) not listed\.?$/i.test(sal);
        const payClass = missingPay ? 'pp-data-sal pp-pay-unlisted' + (state.sort === 'pay' ? '' : ' detail-only') : 'pp-data-sal';
        const offers = officePay(opp);
        if (offers) {
            const familiar = familiarCities();
            const home = offers.filter(o => familiar.has(o.key));
            const compact = home.length === 1 && !showOffice && !state.sharedId;
            const rows = compact ? [home[0], ...offers.filter(o => o !== home[0])] : offers;
            const group = document.createElement('span');
            group.className = payClass + ' pp-office-quotes';
            for (const quote of rows) {
                const line = document.createElement('span');
                appendDataCell(line, compact && quote === home[0] ? 'visually-hidden' : 'pp-data-loc', quote.label + ' ');
                line.appendChild(document.createTextNode(quote.rate));
                group.appendChild(line);
            }
            dataGrid.appendChild(group);
        } else {
            appendDataCell(dataGrid, payClass, missingPay ? missingPayText(opp) : sal);
        }
        const { place, familiar, fullPlace } = cardLocation(opp, showOffice);
        if (fullPlace) toggle.setAttribute('aria-description', fullPlace);
        if (opp.title?.trim()) {
            const label = sharedJobLabel(opp);
            if (repeatedTitles.has(opp.title)) {
                const req = visibleReferences.has(opp.id) ? reference : '';
                const office = familiar ? '' : place;
                toggle.setAttribute('aria-label', [label, office, missingPay ? '' : sal, req].filter(Boolean).join(' · '));
            } else {
                toggle.setAttribute('aria-label', label);
            }
        }
        if (!familiar) {
            appendDataCell(dataGrid, 'pp-data-loc', place || 'Location not listed');
            if (!place) dataGrid.lastElementChild.classList.add('detail-only');
        }
        const specialty = gameWork(opp);
        if (specialty) appendDataCell(dataGrid, 'pp-work-summary', specialty);
        const assignment = !specialty && !searchExcerpts.get(opp) && assignmentLabel(opp);
        if (assignment) appendDataCell(dataGrid, 'pp-work-summary summary-only', assignment);
        // If a search found an additional commute area, explain the match
        // until the person opens the employer's full requirement.
        if (searchCity) {
            const area = searchFields(opp).areas.get(searchCity);
            if (area) appendDataCell(dataGrid, 'pp-data-loc summary-only', area);
        }
        const { hours, duration, workplace, shift, term, onsite, mode: policyLine, partTime, remoteDay, weekly, project, contract, time, noBenefits,
            alternative, schedule, studio, remoteTravel, travelLimit, possibleRemote, early } = postingNotes(opp);
        const attendance = officeSummary(opp);
        const office = attendance || (familiar && !hours ? place || (weekly ? 'Weekly office attendance' : onsite ? 'On-site' : '') : '');
        const policy = policyLine && !office && !/\bhybrid\b/i.test(place || '') ? workMode(policyLine) : '';
        const part = partTime && !/\bpart[- ]time\b/i.test(opp.title || '') ? 'Part-time' : '';
        const secondary = alternative ? remoteOfficeLabel(alternative) : regularTravelLabel(remoteTravel);
        const travel = travelLimit ? 'Travel up to ' + travelLimit.match(/\d+%/)[0] :
            workplace.some(line => /^Ability to travel with short notice both domestically and internationally\.?$/i.test(line)) ?
                'Travel on short notice' : '';
        const appointment = noBenefits ? 'Fixed term · No benefits' : project ? 'Temporary project' : contract ? 'Contract' : duration;
        const arrangement = [appointment, time && weeklyHoursLabel(time), hours || (early ? 'Early schedule' : ''),
            office || policy || (remoteDay ? 'Hybrid' : ''), possibleRemote && 'Remote considered',
            secondary, part, travel].filter(Boolean).join(' · ');
        if (arrangement) {
            const inDetails = (!duration || workplace.includes(term)) && (!hours || workplace.includes(shift))
                && (!project || workplace.includes(project)) && (!time || workplace.includes(time))
                && (!contract || time || workplace.includes('Contract engagement.'))
                && (!policy || workplace.includes(policyLine)) && (!part || workplace.includes(partTime))
                && (!remoteDay || workplace.includes(remoteDay)) && (!weekly || workplace.includes(weekly))
                && (!alternative || workplace.includes(alternative.line)) && (!attendance || workplace.includes(schedule) || workplace.includes(studio) ||
                    workplace.includes(postingNotes(opp).requirement?.line))
                && (!early || workplace.includes(early)) && (!possibleRemote || workplace.includes('Remote candidates may also be considered.'))
                && (!remoteTravel || workplace.includes(remoteTravel)) && (!travelLimit || workplace.includes(travelLimit));
            appendDataCell(dataGrid, 'pp-work-summary' + (inDetails ? ' summary-only' : ''), arrangement);
        }
        const sharedHighlights = shared ? cardHighlights(opp) : null;
        if (shared && employmentLabel(opp) === 'Full-time' &&
            ![...workplace, ...sharedHighlights].some(line => /\bfull[- ]time\b/i.test(line))) {
            appendDataCell(dataGrid, 'pp-data-terms detail-only', 'Full-time');
        }
        const representation = postingNotes(opp).representation;
        if (representation) appendDataCell(dataGrid, 'pp-data-terms detail-only', representation);
        if (Array.from(dataGrid.children).every(cell => cell.classList.contains('detail-only'))) {
            dataGrid.classList.add('detail-only');
        }
        head.appendChild(dataGrid);
        const excerpt = searchExcerpts.get(opp);
        if (excerpt) {
            const quote = document.createElement('q');
            quote.className = 'pp-search-excerpt summary-only';
            quote.textContent = excerpt;
            head.appendChild(quote);
        }

        var body = document.createElement('div');
        body.className = 'pp-card-body';
        body.id = 'posting-' + opp.id;

        const department = (opp.department || '').trim().replace(/\s+-\s+(?:[A-Z]{4,}|\d{3,})$/, '');
        const repeated = /^(?:editing|editorial)$/i.test(department) && /\bedit(?:or|ing|orial)s?\b/i.test(opp.title)
            || /^video$/i.test(department) && /\bvideo\b/i.test(opp.title)
            || /^reporting$/i.test(department) && /\breport(?:er|ing)s?\b/i.test(opp.title);
        const parentUnit = opp.source === 'workday' && department === 'Disney Entertainment Television'
            && coName.textContent === 'Disney' && /\b(?:WABC|ABC News|KABC|KGO)\b/i.test(opp.title || '');
        if (department && department !== coName.textContent && !parentUnit && !repeated
            && !/^(?:all|none|other|n\/a|loading\.{0,3})$/i.test(department)) {
            const dept = document.createElement('p');
            dept.className = 'pp-department';
            dept.textContent = 'Department · ' + department;
            body.appendChild(dept);
        }
        const notice = availabilityNotice(opp);
        if (opp[linkProof]) {
            appendPostingChange(body, opp[linkProof]);
        } else if (opp.is_active === true && expired) {
            appendDataCell(body, 'pp-closed-note', 'The application deadline has passed.');
        } else if (notice) {
            appendDataCell(body, 'pp-department', notice);
        } else if (opp.is_active === false) {
            appendDataCell(body, 'pp-closed-note', opp.unavailable
                ? 'This posting is no longer on the board. You can remove it from your list.'
                : 'This opening has closed. Your history is still available.');
        }

        function renderDetails() {
            if (body.dataset.ready) return;
            body.dataset.ready = 'true';
            // Construct controls only for an opened job, using its current status.
            body.prepend(buildFeedActions(opp));
            appendRoleDetails(opp, body, mode, showOffice, sharedHighlights);
            reader?.offerSimilar?.(opp, body);
        }
        function toggleDetails() {
            const expanded = !body.classList.contains('is-open');
            if (expanded) renderDetails();
            body.classList.toggle('is-open', expanded);
            card.classList.toggle('is-expanded', expanded);
            wrap.classList.toggle('is-expanded', expanded);
            if (!expanded && retainedDeadline) refreshReturnedTab();
            coRow.querySelectorAll('[data-short-date]').forEach(tag => {
                tag.textContent = expanded ? tag.dataset.fullDate : tag.dataset.shortDate;
            });
            toggle.setAttribute('aria-expanded', String(expanded));
            // Keep the title in view while revealing newly opened actions near the fold.
            if (expanded && wrap.isConnected && !state.sharedId && state.statusFilter === 'all') {
                const feed = mode === 'swipe' ? $id('m-feed') : null;
                const bounds = feed?.getBoundingClientRect();
                const bottom = bounds?.bottom ?? window.innerHeight;
                const hidden = body.querySelector('.pp-actions').getBoundingClientRect().bottom - bottom;
                if (hidden > 0) {
                    const top = bounds?.top ?? document.querySelector('.header')?.getBoundingClientRect().bottom ?? 0;
                    const room = toggle.getBoundingClientRect().top - top;
                    const offset = Math.min(hidden + 8, room - 8);
                    if (offset > 0) (feed || window).scrollBy(0, offset);
                }
            }
        }
        toggle.addEventListener('click', toggleDetails);
        card.appendChild(body);
        wrap.appendChild(card);
        if (state.sharedId === opp.id || reopen) toggleDetails();
        if (reopen?.full) {
            const details = body.querySelector('details.pp-full-description');
            if (details) details.open = true;
        }

        if (mode === 'swipe' && opp.is_active !== false && state.statusFilter === 'all' && !state.sharedId) {
            var saveStamp = document.createElement('div');
            saveStamp.className = 'pp-stamp for-save';
            saveStamp.setAttribute('aria-hidden', 'true');
            saveStamp.textContent = 'SAVE';
            var passStamp = document.createElement('div');
            passStamp.className = 'pp-stamp for-pass';
            passStamp.setAttribute('aria-hidden', 'true');
            passStamp.textContent = 'PASS';
            card.appendChild(saveStamp);
            card.appendChild(passStamp);
            attachSwipe(wrap, opp);
        }

        card.addEventListener('click', function(e) {
            if (e.target.closest('a, button, .pp-stamp, .pp-card-body')) return;
            toggleDetails();
        });
        return wrap;
    }

    function appendMatchReasons(opp, body) {
        const source = Array.isArray(opp.match_reasons) ? opp.match_reasons : [];
        const reasons = [...new Set(source.filter(reason => typeof reason === 'string' && reason.trim()))].slice(0, 5);
        const shared = state.sharedId === opp.id;
        const score = opp.score == null ? '' : Math.round(opp.score) + '/100';
        if (!reasons.length) {
            if (score) appendDataCell(body, 'pp-score-note', (shared ? 'Board score ' : 'Match score ') + score);
            return;
        }
        const details = document.createElement('details');
        details.className = 'pp-match';
        const summary = document.createElement('summary');
        summary.textContent = shared ? 'How this job is ranked' : 'Why this match?' + (score ? ' · ' + score : '');
        details.appendChild(summary);
        if (shared) {
            const note = [];
            if (score) note.push('Board score ' + score);
            if (listingTimestamp(opp.first_seen) - listingTimestamp(opp.posted_date) >= 86400000) {
                note.push('Added ' + fmtDate(opp.first_seen));
            }
            if (note.length) appendDataCell(details, 'pp-score-note', note.join(' · '));
        }
        const list = document.createElement('ul');
        reasons.forEach(reason => {
            const item = document.createElement('li');
            item.textContent = reason;
            list.appendChild(item);
        });
        details.appendChild(list);
        body.appendChild(details);
    }

    function appendRoleDetails(opp, body, mode, showOffice, sharedHighlights) {
        appendPostingNotes(opp, body);
        if (state.sharedId !== opp.id) appendMatchReasons(opp, body);
        const bullets = sharedHighlights || cardHighlights(opp);
        if (bullets.length) {
            var bulletsLabel = document.createElement('div');
            bulletsLabel.className = 'pp-section-lbl';
            markHeading(bulletsLabel);
            bulletsLabel.textContent = 'At a glance';
            body.appendChild(bulletsLabel);

            var ul = document.createElement('ul');
            ul.className = 'pp-bullets';
            bullets.forEach(function(text) {
                var li = document.createElement('li');
                li.textContent = text;
                ul.appendChild(li);
            });
            body.appendChild(ul);
        }

        if (mode === 'feed' && (opp.description_cleaned || opp.description || opp.sentence_classifications?.length)) {
            var description = document.createElement('div');
            description.className = 'pp-description';
            renderDescription(opp, description);
            if (bullets.length || postingNotes(opp).workplace.length || postingNotes(opp).apply.length) {
                const details = document.createElement('details');
                details.className = 'pp-full-description';
                const summary = document.createElement('summary');
                summary.textContent = 'Full description';
                details.appendChild(summary);
                details.appendChild(description);
                body.appendChild(details);
            } else {
                body.appendChild(description);
            }
        }

        if (mode === 'swipe') {
            var readBtn = document.createElement('button');
            readBtn.className = 'pp-read-btn';
            readBtn.type = 'button';
            readBtn.textContent = 'Read full posting →';
            readBtn.addEventListener('click', function(e) {
                e.stopPropagation();
                openOverlay(opp, readBtn, showOffice);
            });
            body.appendChild(readBtn);
            if (opp.is_active !== false && state.statusFilter === 'all' && !state.sharedId) body.appendChild(buildSwipeRow());
        }
        if (state.sharedId === opp.id) appendMatchReasons(opp, body);
    }

    function appendDataCell(parent, className, text) {
        var span = document.createElement('span');
        span.className = className;
        if (className === 'pp-section-lbl') markHeading(span);
        span.textContent = text;
        parent.appendChild(span);
    }

    function searchText(value) {
        return String(value || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
            .replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
            .replace(/\b(part|full) time\b/g, '$1time').replace(/\bon site\b/g, 'onsite')
            .replace(/\b(fixed|short|limited) term\b/g, '$1term')
            .replace(/\b(producer|editor|director|journalist|videographer|photographer|podcast|sample|weekend|night|overnight|evening|control room)s\b/g, '$1')
            .replace(/\bsr (?=(?:[a-z]+ ){0,2}(?:producer|editor|director|journalist)\b)/g, 'senior ')
            .replace(/\bexec (?=producer\b)/g, 'executive ')
            .replace(/\bpostproduction\b/g, 'post production')
            .replace(/\btv\b/g, 'television');
    }

    // An availability list can be the whole schedule. Read the same
    // employer evidence in search and in the expanded Work details.
    const shiftAvailability = /^(?:must be )?available for (?:early[- ]mornings?|mornings?|evenings?|nights?|overnights?|weekends?|holidays?)(?:,? (?:or |and )?(?:early[- ]mornings?|mornings?|evenings?|nights?|overnights?|weekends?|holidays?)){0,7}\.?$/i;

    function shiftWindows(schedules) {
        // An afternoon producer may work on an early-morning program.
        // Only read lists of hours attached to the applicant's work.
        const times = new Set();
        for (const line of schedules) {
            if (!/\b(?:mornings?|holidays?)\b/i.test(line) || employerIntro.test(line) ||
                /\b(?:no|not|never|except|unless|without|preferred|experience|optional|voluntary|(?:your|our|their|other) (?:teams?|producers?|editors?|reporters?)|(?:manage|lead|oversee|coordinate|assign|supervise|book|interview|support|help|assist) .{0,55}(?:team|reporters?|producers?|editors?|hosts?|guests?|staff|employees?|people|crew|members?)|option to|support for|(?:working|work) (?:with|alongside))\b/i.test(line)) continue;
            const lead = /\b(?:work(?:ing)?|available for|availability for|open to|will at times (?:include|involve|require)|(?:shifts?|schedule|hours?)(?: *[,—–:-])? *(?:including|may include|will include(?: a regular cadence of)?|can include)|all shifts\s*[—–:-])\s+(?:including |on )?/gi;
            const periods = /^(?:(?:some|rotating|occasional) )?(?:early[- ]mornings?|mornings?|overtime|late nights?|long days?|evenings?|dayside|nights?|overnights?|weekends?|holidays?)\b(?=[,.;]|$| [—–-]| (?:and|or|shifts?|hours?|work|availability|is required|required|likely|as|with|when|are required|will be required|may be required)\b)/i;
            const read = text => {
                while (text) {
                    const item = text.match(periods)?.[0];
                    if (!item) break;
                    if (/\bmornings?$/i.test(item)) times.add('morningshift');
                    if (/\bearly[- ]mornings?$/i.test(item)) times.add('earlyshift');
                    if (/\bholidays?$/i.test(item)) times.add('holidayshift');
                    text = text.slice(item.length).replace(/^ (?:shifts?|hours?)\b/i, '').replace(/^,? (?:and |or )?/, '');
                }
            };
            for (const match of line.matchAll(lead)) {
                const before = line.slice(0, match.index);
                if (/\b(?:no|without|previous|past|used to|previously|formerly|has been|have been)\s*$/i.test(before)) continue;
                read(line.slice(match.index + match[0].length));
            }
            if (/\b(?:(?:work|availability) (?:is )?required|shifts? (?:are|may|will|required)|holidays? (?:will|may|are|work|shifts?))\b/i.test(line)
                && /\b(?:will|may|could|required)\b/i.test(line)) read(line.replace(/^.*?\b(?:may|could|will(?: likely)?) include /i, ''));
        }
        return [...times];
    }

    function shiftConditions(opp, title) {
        // A reference to weekend news, a nighttime broadcast or a list of
        // benefits doesn't establish the applicant's working hours.
        const notes = postingNotes(opp);
        const lines = notes.lines.filter(line =>
            /^(?:(?:some|occasional|rotating) )?(?:weekends?|evenings?|nights?)(?:,? (?:and |or )?(?:weekends?|nights?|evenings?|holidays?)){1,6} (?:will be |may be |are )?required\.?$/i.test(line) ||
            shiftAvailability.test(line) || /^(?:morning availability|(?:early[- ])?morning shifts?) (?:is |are )?required\.?$/i.test(line) ||
            /\b(?:must be |must be willing to )open to early[- ]morning shifts?\b/i.test(line) ||
            /^(?:(?:some|occasional|rotating|on[- ]call(?: on)?) )?(?:weekends?|saturdays?|sundays?|nights?|overnights?|evenings?)(?: (?:or |and )?(?:weekends?|saturdays?|sundays?|nights?|overnights?|evenings?))*(?: (?:will|may|can) be| (?:are|is))? required\.?$/i.test(line)
            || /\b(?:shifts?|schedul(?:e|ing)|hours?|work(?:ing)?|availability|flexibility|willing(?:ness)?|on[- ]site)\b/i.test(line)
            || /^ability to support key events, including occasional travel, evenings,? and weekends\.?$/i.test(line)
            || /\b(?:coverage|role|position)\b/i.test(line) && (workDays.test(line)
                || /\b(?:must|may include|expected|required|responsib(?:le|ility)|regularly|willing(?:ness)?)\b/i.test(line)));
        const scheduleException = /\b(?:no|not required|optional|benefits?|paid holidays?|time off|deadline|interviews?|broadcasts? at|airs? at)\b/i;
        const schedules = lines.filter(line => !scheduleException.test(line));
        const text = [title, ...schedules].join(' ')
            .replace(/\b(?:weekend|night|evening) (?:broadcast|newscast|show|program|news)\b/gi, '');
        const conditions = shiftWindows(lines.map(line => line.split(/,? (?:but|though|although|however) /i, 1)[0])
            .filter(line => !scheduleException.test(line)));
        if (/\b(?:weekends?|saturdays?|sundays?)\b/i.test(text) || /\b(?:Sat|Sun)\b/.test(notes.hours)
            || schedules.some(line => /\b(?:sat|sun)\b/i.test(line.match(workDays)?.[0] || ''))) conditions.push('weekend');
        if (/\bovernights?\b/i.test(text)) conditions.push('overnight');
        if (/\b(?:nights?|overnights?)\b/i.test(text) || /\bpm–\d{1,2}(?::\d{2})? am\b/i.test(notes.hours)) conditions.push('night');
        if (/\bevenings?\b/i.test(text) || /\b(?:[6-9]|1[01])(?::\d{2})? pm\b/i.test(notes.hours)) conditions.push('evening');
        return conditions;
    }

    const shiftNames = ['weekend', 'night', 'overnight', 'evening', 'morningshift', 'earlyshift', 'holidayshift'];
    const shiftExclusions = shiftNames.map(name => 'no' + name);
    // Plain “mornings” can name a show. Only use the plurals as
    // shifts inside constraints such as “no early mornings or holidays”.
    const shiftTerm = '(?:mornings|holidays|' + shiftNames.join('|') + ')';
    const shiftSequence = shiftTerm + '(?: (?:and |or )?' + shiftTerm + ')*';
    const excludedTimes = new RegExp('\\b(?:with )?(?:no|without(?: working)?|not(?: working)?) (?:any )?' + shiftSequence +
        '(?: work| availability)?\\b|\\b(?:with )?' + shiftSequence + ' off\\b', 'g');
    const roleNames = ['producer', 'editor', 'director', 'journalist', 'videographer', 'photographer'];
    const appointmentTypes = ['freelance', 'contract', 'temporary', 'fixedterm', 'shortterm', 'limitedterm'];
    const appointmentPatterns = appointmentTypes.map(type => {
        const label = type.replace('term', '[- ]term');
        return [type, new RegExp(
            '\\b(?:employment type|job type|position type|contract type)\\s*[:–-]\\s*' + label +
            '\\b|\\b' + label + '(?:\\s*\\([^)]{1,30}\\))?(?:,? (?:in-office|hybrid|remote|paid|full-time|part-time|contract|freelance))* ' +
            '(?:position|role|job|opening|appointment|assignment|opportunity)\\b', 'i'
        )];
    });

    function jobConditions(opp, title, location) {
        // An employer may list benefits for both full-time and part-time
        // employees, or describe a hybrid format without offering hybrid work.
        const text = listingDescription(opp).replace(/\s+/g, ' ')
            .replace(/\b(?:full[- ]?time|part[- ]?time)\s*(?:or|and|\/)\s*(?:part[- ]?time|full[- ]?time)\b/gi, '');
        const conditions = opp.is_remote ? ['remote'] : [];
        const titleWords = title.split(' ');
        const employment = [];
        for (const type of ['part', 'full']) {
            const keyword = type + 'time';
            const mode = type + '[- ]?time';
            const explicit = new RegExp(
                '\\b(?:employment type|job type|schedule|position type|status)\\s*[:–-]\\s*' + mode +
                '\\b|\\b(?:this|the) (?:position|role|job) is ' + mode +
                '\\b|\\b' + mode + '(?:,? (?:exempt|non-exempt|paid|temporary|permanent))? (?:job|role|position|schedule|opening|opportunity)\\b', 'i'
            );
            const denied = new RegExp('\\b(?:not (?:an? )?|no |non[- ])' + mode + '\\b', 'i');
            const preferred = new RegExp('\\b' + mode + ' (?:schedule|role|position) (?:is )?(?:preferred|optional|possible)\\b', 'i');
            if (!denied.test(text) && (titleWords.includes(keyword) || explicit.test(text) && !preferred.test(text))) {
                employment.push(keyword);
            }
        }
        if (employment.length === 1) conditions.push(employment[0]);
        // A job managing freelancers or negotiating contracts is not itself
        // a freelance or contract opening. Check the advertised appointment.
        const notes = postingNotes(opp);
        const advertised = notes.lines.filter(line => !employerIntro.test(line) &&
            !/\b(?:not|no|without|benefits?|work with|manage|oversee|hire|recruit|support)\b/i.test(line));
        for (const [type, pattern] of appointmentPatterns) {
            if (titleWords.includes(type) || (type === 'temporary' && titleWords.includes('temp'))
                || advertised.some(line => pattern.test(line))
                || (type === 'temporary' && notes.project) || (type === 'contract' && notes.contract)) conditions.push(type);
        }
        if (notes.noBenefits && !conditions.includes('fixedterm')) conditions.push('fixedterm');
        if (!conditions.includes('temporary') && conditions.some(type => type.endsWith('term'))) conditions.push('temporary');
        const hybrid = /\bhybrid(?:[- ]permitted| (?:position|schedule|work model|work arrangement|workplace)| \d\s*(?:x|days?))\b/i;
        if (!excludedHybrid.test(text) && (/\bhybrid\b/.test(location) || hybrid.test(text) || notes.employerHybrid || hybridSchedule.test(text)
            || notes.mode && workMode(notes.mode) === 'Hybrid' || notes.remoteDay || notes.alternative?.hybrid)) conditions.push('hybrid');
        if (notes.possibleRemote) conditions.push('remote');
        if (postingNotes(opp).onsite) conditions.push('onsite');
        return conditions.concat(shiftConditions(opp, title));
    }

    function additionalMarkets(opp, cities, commuteOnly = false) {
        const areas = new Map();
        // NBC explicitly requires Los Angeles work for this Universal City
        // office. A reference to a nearby bureau or a pay region is not enough.
        if (!opp.is_remote && opp.city === 'Universal City' && opp.state === 'CA' &&
            opp.company_name === 'NBCUniversal' && opp.source_company === 'NBCUniversal3' &&
            (opp.url || '').startsWith('https://jobs.smartrecruiters.com/NBCUniversal3/') &&
            postingNotes(opp).lines.some(line => /^willing and able to work in Los Angeles\.?$/i.test(line) ||
                (requiredOnSite.test(line) && /\bin Los Angeles, CA\.?$/i.test(line)))) {
            areas.set('los angeles', 'Los Angeles area');
        }
        // An explicit commute or residency requirement can name additional
        // markets. A client, event, salary region or news bureau cannot.
        for (const line of postingNotes(opp).workplace) {
            const commute = /\bmust be commutable\b/i.test(line);
            if (!commute && (commuteOnly || !/\bmust (?:also )?(?:live|reside|be based)\b/i.test(line))) continue;
            const area = searchText(line).replace(/\bd c\b/g, 'dc');
            for (const [key, pattern] of cityNames) {
                if (!pattern.test(area) || cities.has(key)) continue;
                const name = key.replace(/\b\w/g, letter => letter.toUpperCase()).replace('Dc', 'DC');
                areas.set(key, name + (commute ? ' option' : ' area'));
            }
        }
        return areas;
    }

    const searchNamesCache = new WeakMap();
    function searchNames(opp) {
        if (!searchNamesCache.has(opp)) {
            searchNamesCache.set(opp, { title: searchText(opp.title), company: searchText(opp.company_name) });
        }
        return searchNamesCache.get(opp);
    }

    function searchFields(opp) {
        if (searchCache.has(opp)) return searchCache.get(opp);
        const { title, company } = searchNames(opp);
        const notes = postingNotes(opp);
        const place = getLocation(opp);
        const location = searchText([place, opp.location_raw, notes.alternative?.city].join(' '))
            .replace(/\bunited states of america\b/g, 'united states');
        const cities = new Set([...(place || '').split(' · '), notes.alternative?.city].map(cityKey));
        if (opp.city) cities.add(cityKey(opp.city));
        for (const office of regionalOffices(opp)) cities.add(office.key);
        if (cities.has('burbank ca') && notes.mode && hybridOffice.test(notes.mode)
            && /\b(?:newsroom|office) in (?:Washington,? D\.?C\.? or )?Los Angeles\b/i.test(notes.mode)) {
            cities.add('los angeles');
        }
        const areas = additionalMarkets(opp, cities);
        for (const key of areas.keys()) cities.add(key);
        // The unqualified name can refer to DC or the state. Only use an
        // actual office, and keep "Washington Post" an employer query.
        if (cities.has('washington dc') || /^(?:WA|Washington)$/i.test(opp.state || '')
            || /,\s*(?:WA|Washington)(?:\s*·|$)/i.test(place || '')) cities.add('washington');
        const employerAlias = /^(?:the )?new york times$/.test(company) ? 'nyt' : company === 'nbcuniversal' ? 'nbc' : '';
        const raw = listedPay(opp);
        const pay = /\b(?:hourly|per hour)\b|\/\s*(?:hr|hour)\b/i.test(raw) ? 'hourly' : '';
        const conditions = jobConditions(opp, title, location);
        if (pay) conditions.push(pay);
        if (/\bday$/i.test(raw) && matchesPay(opp, { amount: 0, unit: 'day' })) conditions.push('dayrate');
        const metadata = [title, company, employerAlias, location, searchText(opp.department), ...conditions].join(' ');
        // Keep representation out of the free-text metadata. The words
        // “union crew” can describe the work rather than the appointment.
        const representation = postingNotes(opp).representation;
        if (representation) conditions.push(representation === 'Non-union role' ? 'nonunion' : 'union');
        // A remote option restricted to one state need not apply to every
        // office listed in the same posting.
        const offices = locationChoices(opp.location_raw || '');
        const region = splitPlaces(opp.location_raw || '').map(place => place.match(/^Remote \(([A-Z]{2})\)$/)?.[1]).find(Boolean);
        const remoteCities = region && new Set(offices.filter(place => place.endsWith(', ' + region)).map(cityKey));
        const fields = { title, company, metadata, cities, areas, conditions, remoteCities };
        searchCache.set(opp, fields);
        return fields;
    }

    // Only index full descriptions for searches that actually need them.
    function searchBody(opp) {
        if (!searchTextCache.has(opp)) {
            let description = listingDescription(opp);
            // A salary disclosure can mention a city with no opening there.
            // Preserve all other mentions, including a genuine second workplace.
            if (opp.is_remote === false && opp.country === 'US' && opp.city && opp.state &&
                !locationChoices(opp.location_raw || '').length && / range$/i.test(payNotes(opp).scope || '')) {
                description = description.replace(/\s+/g, ' ').replace(annualOfficeQuote, (quote, office, region, low, high) => {
                    const sameOffice = cityKey(office + ', ' + region) === cityKey(opp.city + ', ' + opp.state);
                    const matches = [low, high].every((n, i) => Number(n.replace(/,/g, '')) === Number([opp.salary_min, opp.salary_max][i]));
                    return sameOffice || !matches ? quote : quote.replace(office, '');
                });
            }
            searchTextCache.set(opp, searchText([opp.requirements, description].join(' ')));
        }
        return searchTextCache.get(opp);
    }

    function shortExcerpt(line, phrase) {
        if (!line) return '';
        if (line.length <= 145) return line;
        // Allow a complete assignment or requirement to run slightly longer
        // than a generic quote so its subject and qualifiers remain visible.
        if (line.length <= 180 && /^(?:(?:the|a) (?:executive|senior|line) producer (?:is|will)|(?:serve as|we are seeking) (?:a|an) .{0,35}producer\b|produce original news content\b|\d{1,2}\+? years? (?:of )?(?:[a-z]+ ){0,2}experience\b)/i.test(line)) return line;
        const match = new RegExp(phrase.split(' ').join('[^\\p{L}\\p{N}]+'), 'iu');
        const index = Math.max(0, line.search(match));
        const start = Math.min(Math.max(0, index - 54), line.length - 145);
        const end = Math.min(start + 145, line.length);
        const before = start ? '…' : '';
        const after = end < line.length ? '…' : '';
        const fragment = line.slice(start, end);
        const left = start ? fragment.replace(/^\S+\s+/, '') : fragment;
        return before + (after ? left.replace(/\s+\S+$/, '') : left) + after;
    }

    function matchingExcerpt(opp, phrase, requireDuty) {
        const needle = ' ' + phrase + ' ';
        // Normalize only when an excerpt is needed. Keep original lines for
        // display and reuse the index while the immutable posting is in use.
        const original = postingNotes(opp).lines;
        if (!excerptLines.has(original)) excerptLines.set(original, original.map(searchText));
        const normalized = excerptLines.get(original);
        const lines = original.filter((line, i) => (' ' + normalized[i] + ' ').includes(needle));
        if (phrase === 'digital') {
            const line = lines.find(item => !employerIntro.test(item) &&
                /\b(?:produce|publish|create|edit|write|deliver)(?:s|ing|ed)?\b.{0,55}\bdigital\b/i.test(item));
            if (line) return shortExcerpt(line, phrase);
        }
        if (phrase === 'podcast') {
            const opening = lines.find(line => !employerIntro.test(line) &&
                /\b(?:hiring|seeking|looking for)\b.{0,100}\b(?:producer|editor|director)\b/i.test(line));
            if (opening) return shortExcerpt(opening, phrase);
        }
        const duty = lines.find(line => !employerIntro.test(line) &&
            !(requireDuty && ['video', 'audio'].includes(phrase) && excludedMediaDuty(line)) &&
            !(requireDuty && /\b(?:operates the|portfolio includes|our brands include|video games?|video producers?)\b/i.test(line)) && (
            /\b(?:edit|cut|produce|shoot|create|make|deliver|assemble|oversee|manage|develop|direct|publish|write)(?:s|ing|ed)?\b/i.test(line)
            || /\b(?:video production|video editing|video journalism|video content|video storytelling|video clips?|video programming|video packaging|select compelling video)\b/i.test(line)
        ));
        const line = duty || (!requireDuty && lines.find(item => !employerIntro.test(item)));
        return shortExcerpt(line, phrase);
    }

    // Keep the 320-character limit on display notes. For search, use a bounded
    // context around the actual assignment, even in a flattened posting.
    // Precompile each family once. The literal rules have explicit word
    // boundaries and bounded gaps so distant clauses never form one duty.
    const mediaPattern = (...rules) => new RegExp(rules.map(rule => rule.source).join('|'), 'gi');
    const mediaEvidence = {
        video: mediaPattern(
            /\b(?:produc(?:e[sd]?|ing)|shoot(?:s|ing)?|captur(?:es?|ing)|film(?:s|ing)?|edit(?:s|ing)?|cut(?:s|ting)?|creat(?:es?|ing)|publish(?:es|ing)?|manag(?:es?|ing)|develop(?:s|ing)?|deliver(?:s|ing)?|oversee(?:s|ing)?|record(?:s|ing)?|select(?:s|ing)?|utiliz(?:es?|ing))(?: and (?:edit|produce|publish))? (?:[\w-]+,? ){0,4}videos?\b/,
            /\b(?:seeking|hiring|looking for) (?:a |an )?(?:[a-z]+ ){0,3}producer to join (?:our |the )?video(?: and [a-z]+)?(?: [a-z]+)? team\b/,
            /\b(?:video (?:production|editing)|video and photo editing) (?:experience|skills?|abilities)\b/,
            /\b(?:experience (?:in|with)|knowledge of) (?:digital )?video production\b/,
            /\bwrite (?:the )?scripts for videos?\b/,
            /\b(?:lead|manage|drive|direct|oversee|responsible for) (?:[\w-]+ ){0,5}production of (?:original |daily )?YouTube (?:videos?|content|series|shows?|programming)\b/,
        ),
        audio: mediaPattern(
            /\b(?:produc(?:es?|ing)|record(?:s|ing)?|mix(?:es|ing)?|captur(?:es?|ing)|edit(?:s|ing)?|cut(?:s|ting)?|creat(?:es?|ing)|manag(?:es?|ing)|oversee(?:s|ing)?|collect(?:s|ing)?|assembl(?:es?|ing))(?: and (?:edit|produce|mix))? (?:[\w-]+ ){0,3}audio\b/,
            /\b(?:manage|managing|oversee|overseeing) [^.!?;]{0,180}\baudio production\b/,
            /\b(?:experience (?:in|with)|knowledge of) audio production\b/,
            /\baudio production (?:experience|skills?)\b/,
        ),
        sound: /\b(?:capture|record|edit|mix|cut|produce|operate|create|design|locate|locating|research|researching|shape|shaping|takes?) (?:[\w-]+,? ){0,5}sound(?: (?:effects|bites|equipment|tracks?|design))?\b|\bsound(?:\/music)? design (?:that|for)\b/gi,
        editVideo: /\b(?:(?:edit(?:s|ing)?|cut(?:s|ting)?)(?: and (?:produce|publish|deliver))? (?:[\w-]+ ){0,3}videos?|video[- ]editing|edit(?:s|ing)? journalism for video)\b/gi,
        editAudio: /\b(?:(?:edit(?:s|ing)?|cut(?:s|ting)?)(?: and mix)? (?:[\w-]+ ){0,3}audio|audio (?:production and )?editing|editing for radio)\b/gi,
        editSound: /\b(?:(?:edit(?:s|ing)?|cut(?:s|ting)?|mix(?:es|ing)?) (?:[\w-]+ ){0,3}sound|sound editing)\b/gi,
    };

    function excludedMediaDuty(line, applicant = false) {
        return categoryIntro.test(line) ||
            /\b(?:video|audio|sound) (?:production )?(?:team|department|staff) with (?:administrative|clerical) (?:duties|tasks|support)\b/i.test(line) ||
            (!applicant && /\b(?:video|audio|sound) (?:editing |production )?(?:software|platforms?|tools|scripts?|reporters?|editors?|producers?|departments?|standards?|staff)\b/i.test(line)) ||
            /\b(?:feedback on|review) (?:story )?edits for (?:video|audio|sound)\b/i.test(line) ||
            /\b(?:no need to|do not|will not|never|must not|need not|won['’]t|not required|not expected|optional|not part of (?:the|this)|no (?:video|audio|sound) editing)\b/i.test(line) ||
            /\b(?:work with|partner with|coordinate with|manage|direct|hire|supervise|coach|train|assign|oversee|collaborate with|lead|commission) [^.!?;]{0,75}\b(?:who|that|to) (?:(?:can|will|should|may|must) )?(?:shoot|make|produc|creat|edit|record|mix|cut)/i.test(line) ||
            /\b(?:the|our|a) (?:team|editors?|producers|videographers?|client|company)(?: of [a-z]+)? (?:can|will|may|must) (?:shoot|make|produc|creat|edit|record|mix|cut)/i.test(line) ||
            /\b(?:our|the|a) (?:team|client|company|editors?) (?:edits?|produces?|records?|shoots?|creates?)\b/i.test(line) ||
            /\b(?:lead|manage|supervise|oversee|direct) (?:a |the |our )?team of (?:video|audio|sound) (?:editors?|producers?)\b/i.test(line) ||
            /\b(?:help|assist) (?:the|a|our) (?:lead |senior )?(?:editor|producer|videographer) (?:to )?(?:shoot|produce|record|edit|create)\b/i.test(line) ||
            /\b(?:team|editors?|producers?) (?:who |that )?(?:will|may|can) be (?:responsible for |tasked with )?(?:editing|producing|shooting|recording|creating)\b/i.test(line);
    }

    const mediaEvidenceCache = new WeakMap();
    function mediaAssignment(opp, medium, editing) {
        const key = editing ? 'edit' + medium[0].toUpperCase() + medium.slice(1) : medium;
        if (!mediaEvidence[key]) return;
        if (!mediaEvidenceCache.has(opp)) mediaEvidenceCache.set(opp, new Map());
        const cache = mediaEvidenceCache.get(opp);
        if (cache.has(key)) return cache.get(key);
        const source = listingDescription(opp).replace(/\s+/g, ' ');
        let best;
        for (const match of source.matchAll(mediaEvidence[key])) {
            const before = source.slice(Math.max(0, match.index - 95), match.index).split(/[.!?;•·]/).pop();
            const after = source.slice(match.index + match[0].length, match.index + match[0].length + 74).split(/[.!?;•·]/)[0];
            const line = before + match[0] + after;
            if (employerIntro.test(line) || excludedMediaDuty(line) ||
                /^\s+(?:and )?(?:editing |production )?(?:software|platforms?|tools|games?|copy|scripts?|reporters?|editors?|producers?|teams?|departments?|standards?|staff)\b/i.test(after)) continue;
            if (editing && (/\b(?:scripts?|copy|briefs?|supervise|oversee|experience|of)\b/i.test(match[0]) ||
                /\bfor\b/i.test(match[0]) && !/\b(?:journalism for video|editing for radio)\b/i.test(match[0]) ||
                /\b(?:supervise|oversee|manage|direct) (?:the )?(?:video and )?$/i.test(before) ||
                /^,? or (?:data visualization|motion graphics|design)\b/i.test(after))) continue;
            if (medium === 'sound' && /\bsound (?:judgment|editorial|decisions?|like|instincts|news judgment)\b/i.test(line)) continue;
            const optional = /\b(?:preferred|a (?:strong )?plus|nice to have|desired characteristics)\b/i.test(line);
            if (optional && medium !== 'audio' && !/\bdesired characteristics\b/i.test(line) &&
                (editing || !/\b(?:production|workflows?)\b/i.test(line))) continue;
            const rank = optional ? 1 : /\b(?:experience|skills?|proficiency)\b/i.test(line) ? 2 : 3;
            const subject = /\byoutube\b/i.test(match[0]) ? 'youtube' : medium;
            if (!best || rank > best.rank) best = { rank, excerpt: shortExcerpt(line.trim(), subject) };
            if (rank === 3) break;
        }
        cache.set(key, best);
        return best;
    }

    function videoEditingRank(opp) {
        // A job can name the person sought only in the description. A
        // colleague's title or a supervisor's reporting line is not a duty.
        const line = postingNotes(opp).lines.find(line => !employerIntro.test(line) && !excludedMediaDuty(line, true) &&
            /\b(?:candidate (?:is|will be|must be)|you(?:'ll|’ll| will) (?:be|serve as|work as)|you are|seeking|looking for|as|serve as) (?:an? |the )?(?:(?:experienced|skilled|strong|senior|lead|associate|talented) ){0,2}video (?:producer\/)?editor\b/i.test(line) &&
            !/\b(?:report(?:ing)? to|manag(?:e|ing)|coordinat(?:e|ing) with|collaborat(?:e|ing) with|looking for someone to hire)\b/i.test(line));
        if (!line) return 0;
        searchExcerpts.set(opp, shortExcerpt(line, 'video'));
        return 4;
    }

    // These names are also city aliases when used alone. Here they follow a
    // recognized city, so "Arlington, NY" asks for a state-qualified office.
    const officeStates = { ...stateNames, 'new york': 'ny', washington: 'wa', 'district of columbia': 'dc' };
    const officeCodes = new Set(Object.values(officeStates));
    const regionalOfficeCache = new WeakMap();
    function regionalOffices(opp) {
        if (!regionalOfficeCache.has(opp)) {
            const offices = [];
            const add = (city, region, primary = false) => {
                if (!city || !region) return;
                const state = region.toLowerCase();
                offices.push({ city: searchText(city), key: cityKey(city), state: officeStates[state] || state, primary });
            };
            add(opp.city, opp.state, true);
            for (const place of locationChoices(opp.location_raw || '')) {
                const match = place.match(/^([^,]+),\s*([a-z]{2})$/i);
                if (match) add(match[1], match[2]);
            }
            regionalOfficeCache.set(opp, offices);
        }
        return regionalOfficeCache.get(opp);
    }

    function regionalSearch(text, listings, explicitOffice = false) {
        const qualifier = text.match(/\b(?:in|near) ([a-z ]+)$/);
        const place = (qualifier?.[1] || text).trim();
        if (!place) return null;
        const prefix = qualifier ? text.slice(0, qualifier.index).trim() : '';
        if (Object.hasOwn(stateNames, place)) return { prefix, region: stateNames[place] };
        if (stateCodes.has(place) && place !== 'la' && (qualifier || !['in', 'or'].includes(place))) {
            return { prefix, region: place };
        }
        // Prefer a complete office over an abbreviation. In Baton Rouge, LA
        // the last two letters identify Louisiana. Alone, LA means Los Angeles.
        for (const opp of listings) {
            for (const { city, key, state, primary } of regionalOffices(opp)) {
                if (place !== city && !place.startsWith(city + ' ')) continue;
                const suffix = place.slice(city.length).trim();
                const region = officeStates[suffix] || suffix;
                if (region && region !== state && !officeCodes.has(region)) continue;
                // An alternate office on one posting shouldn't turn a bare
                // keyword into a requirement on every other posting. "Anaheim"
                // can be a studio or travel destination. "In Anaheim" is a place.
                if (!primary && !region && !qualifier && !explicitOffice) continue;
                // Named cities already have rules for alternate offices.
                if (cityNames.some(([name]) => name === key)) return null;
                return { prefix, city: key, region: region || undefined };
            }
        }
        return null;
    }

    // Only an explicit choice of a place or remote work is a union.
    // Use the same office names and state rules as an ordinary place search.
    function remoteAlternative(text, listings) {
        if (!text.includes(' or ') || /\bremote interviews?\b/.test(text)) return null;
        const choice = text.match(/\b(?:or remote|remote or)\b/);
        if (!choice) return null;
        const before = text.slice(0, choice.index).trim();
        const after = text.slice(choice.index + choice[0].length).trim();
        const cityFirst = choice[0] === 'or remote';
        const side = cityFirst ? before : after;
        if (!side || /\bremote\b/.test(before + ' ' + after)) return null;
        const named = cityNames.some(([, pattern]) => {
            const place = side.match(pattern);
            return place && (cityFirst ? place.index + place[0].length === side.length : place.index === 0);
        });
        if (named) return { text: (before + ' ' + after).trim() };
        if (!listings.length) return null;
        if (cityFirst) {
            const market = regionalSearch(before, listings);
            if (market?.city) return { market: { ...market, prefix: (market.prefix + ' ' + after).trim() } };
        } else {
            // “Remote or Charlotte producer” has the office before the role.
            // Bound the number of lookups even on a long pasted search.
            const words = after.split(/\s+/);
            for (let n = Math.min(words.length, 5); n; n--) {
                const market = regionalSearch(words.slice(0, n).join(' '), listings);
                if (market?.city && !market.prefix) {
                    return { market: { ...market, prefix: [before, ...words.slice(n)].join(' ').trim() } };
                }
            }
        }
        return null;
    }

    function queryReference(literal) {
        return /^(?:req ?\d+|r ?\d{3,})$/.test(literal) ? literal.replace(' ', '') : '';
    }

    function inDateWindow(job, range) {
        const stamp = listingTimestamp(job[range.field]);
        return stamp >= range.start && stamp < range.end;
    }

    function searchDates(literal) {
        // The seven-day window matches the board's count of recently added jobs.
        const match = literal.match(/\b(?:new jobs|recently (?:posted|added)(?: jobs)?|(?:posted|added|jobs?) today)\b/);
        if (!match) return null;
        const now = Date.now();
        const today = match[0].endsWith(' today');
        const start = today ? new Date(now).setUTCHours(0, 0, 0, 0) : now - 7 * 86400000;
        const field = match[0].includes('posted') ? 'posted_date' : 'first_seen';
        return { phrase: match[0], field, start, end: today ? start + 86400000 : now + 1,
            sort: field === 'posted_date' ? 'posted' : 'newest' };
    }

    // A request to see a figure is different from a threshold. A regional
    // quote or an amount without a period is still useful when left labeled.
    const listedPayPhrase = new RegExp([
        /(?:^|\s)(?:(?:jobs?|roles?|positions?)\s+)?(with\s+(?:a\s+)?)?/,
        /(?:(listed|posted|disclosed)\s+)?(?:(pay|salary)|(hourly|daily|weekly)\s+(?:pay|rates?))/,
        /(?:\s+(listed|posted|disclosed))?(?:\s+only(?!\s+(?:remote|hybrid|onsite)\b))?(?=$|\s+(?:in|near|at|for|remote|hybrid|onsite)\b)/,
    ].map(part => part.source).join(''), 'i');
    function listedPaySearch(input) {
        if (/[\d$]/.test(input)) return null;
        // Recognize "with pay", "salary listed" or "hourly rate". Keep
        // a bare "hourly" work type and phrases like "pay transparency" intact.
        const query = input.match(listedPayPhrase);
        if (!query) return null;
        const [phrase, withPay, before, pay, period, after] = query;
        if (!withPay && !before && !period && !after) return null;
        if (/\b(?:without|no|not|unpaid|avoid|except|excluding)\s*$/i.test(input.slice(0, query.index))) return null;
        const listed = (pay || period).toLowerCase();
        const label = { pay: 'Pay listed', salary: 'Salary listed', hourly: 'Hourly pay', daily: 'Daily pay', weekly: 'Weekly pay' };
        return { listed, label: label[listed], query: input.replace(phrase, ' ').trim() };
    }

    // A minimum uses the starting rate. An explicit upper bound checks the whole range.
    // Parse the units and punctuation before normalizing search text.
    function paySearch(value) {
        const text = String(value || '').trim();
        const numbers = [...text.matchAll(/(^|\s|[<>=≥≤])(\$?)((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)(?:\s*(k\b))?(?=\s|[+/,]|$)/gi)];
        if (!numbers.length) return listedPaySearch(text);
        if (numbers.length !== 1) return null;
        const [match, boundary, symbol, number, thousands] = numbers[0];
        // In production, a day rate is a pay unit. “Daily news” is a format.
        const before = text.slice(0, numbers[0].index + boundary.length).trimEnd()
            .replace(/\b(?:per[ -])?day[ -]rates?\b/gi, 'daily rate')
            .replace(/\b(?:per[ -])?hour[ -]rates?\b/gi, 'hourly rate');
        const after = text.slice(numbers[0].index + match.length).trimStart();
        // Leave the rest of the query for the usual role, location and date matching.
        const prefix = before.match(/(?:^|\s)(?:(?:(?:with|that)\s+)?(?:a\s+)?(?:(?:starting|base|annual|minimum|hourly|daily)\s+)?(?:salary|pay(?:ing|s)?|rate|compensation|earning|making|paid|hourly|daily)\b\s*(?:of\s*)?)?(?:(?:starting\s+at|at\s+least|at|at\s+or\s+above|minimum(?:\s+of)?|from|for|over|above|more\s+than|>=|>|≥|under|below|less\s+than|at\s+most|up\s+to|no\s+more\s+than|no\s+higher\s+than|not\s+above|not\s+over|no\s+greater\s+than|(?:max|maximum)(?:\s+of)?|<=|<|≤)\s*)?$/i)?.[0].trim() || '';
        const suffix = after.match(/^(?:(?:\+|(?:or|and)\s+(?:more|up|higher|above|over|better)\b|minimum\b|plus\b)\s*)?(?:(?:US\s+)?dollars?\s+(?=(?:per\s+|an?\s+)(?:hour|day|year)\b))?(?:(?:\/\s*|per\s+|an?\s+)(?:hr|hour|day|year|yr|annum)\b|(?:day|hour)\s+rates?\b|(?:hourly|daily|annually|yearly)\b)?(?:\s*(?:USD|(?:(?:annual|base)\s+)?salary|pay|minimum|compensation)\b)?(?:\s*(?:(?:or|and)\s+(?:more|up|higher|above|over|better)|minimum|plus)\b)?/i)?.[0].trim() || '';
        const rest = after.slice(suffix.length).replace(/^,\s*/, '').trimStart();
        const upperSuffix = rest.match(/^(?:(?:or|and)\s+(?:less|below|under|lower)|max(?:imum)?|ceiling)\b/i)?.[0] || '';
        const upperPrefix = /(?:^|\s)(?:under|below|less\s+than|at\s+most|up\s+to|no\s+more\s+than|no\s+higher\s+than|not\s+above|not\s+over|no\s+greater\s+than|(?:max|maximum)(?:\s+of)?|<=|<|≤)$/i.test(prefix);
        const ceiling = upperPrefix || Boolean(upperSuffix);
        const tail = rest.slice(upperSuffix.length).trimStart();
        const remainder = before.slice(0, before.length - prefix.length).trimEnd();
        // A range, a budget or an audience size is not a salary filter.
        if (ceiling && ((upperPrefix && upperSuffix) || /\b(?:minimum|starting)\b/i.test(prefix) ||
                /(?:\+|\b(?:minimum|plus|more|higher|above|over|better)\b)/i.test(suffix) ||
                (!upperPrefix && /\b(?:at least|from|over|above|more than|minimum|starting at)\b|[>≥]/i.test(prefix))))
            return null;
        if (/\b(?:under|below|less than|at most|up to|max|maximum|between|around|budget|bonus|raising|raise|project|weekly|monthly|per (?:show|episode|shift|project))(?: of)?$/i.test(remainder)
            || /\b(?:hourly|daily|annual|weekly|monthly|per (?:day|hour|week|month|project|episode|shift)|bonus|budget|minimum|maximum|starting|starting pay)\s*$/i.test(remainder)
            || otherCurrency.test(remainder) || otherCurrency.test(tail)
            || /(?:^|\s)(?:<|<=|≤)\s*$/.test(remainder) || /^[-–—/<]/.test(tail)
            || /^(?:to\s+\$?\d|(?:or|and)\s+(?:less|below|under|lower)|max(?:imum)?|ceiling|per\b|(?:US\s+)?dollars?\s+(?:per\b|an?\s+(?:week|month|project|shift|episode))|an?\s+(?:week|month|project|shift|episode)|weekly|monthly|views?|followers?|subscribers?|audience|budget|bonus|project|range)\b/i.test(tail)) return null;
        const role = /\b(?:producers?|editors?|directors?|jobs?|roles?|production|remote)\b/i.test(remainder + ' ' + tail);
        if (!symbol && !(thousands && role) && !prefix && !suffix.includes('+') && !/(?:hour|day|year|hr|yr|salary|pay|minimum|USD)/i.test(suffix)) return null;
        const period = prefix + ' ' + suffix;
        const hourly = /\b(?:hr|hour|hourly)\b/i.test(period);
        const daily = /\b(?:day|daily)\b/i.test(period);
        const annual = /\b(?:annual|annually|yearly|year|yr|annum)\b/i.test(period);
        if ((hourly && daily) || ((hourly || daily) && annual)) return null;
        // Do not discard a second, incompatible period after an explicit unit.
        if ((hourly || daily) && /^(?:annual(?:ly)?|yearly|year|yr)\b/i.test(tail)) return null;
        if (annual && /^(?:hourly|daily|hours?|days?|hrs?)\b/i.test(tail)) return null;
        const unit = hourly ? 'hr' : daily ? 'day' : 'yr';
        const amount = Math.round(Number(number.replace(/,/g, '')) * (thousands ? 100000 : 100)) / 100;
        if (!(amount > 0) || (unit === 'yr' ? amount < 10000 || amount > 9999999 : amount > 99999)) return null;
        const over = /(?:over|above|more than|>)$/i.test(prefix) && !/at or above$/i.test(prefix);
        const under = upperPrefix && /(?:^|\s)(?:under|below|less\s+than|<)$/i.test(prefix);
        const label = (ceiling ? (under ? 'Under ' : 'Up to ') : over ? 'Above ' : 'From ') + (unit === 'yr' && amount % 1000 === 0
            ? '$' + amount / 1000 + 'k' : '$' + amount.toLocaleString('en-US')) + '/' + unit;
        const query = [remainder, tail].join(' ').trim().replace(/^(?:jobs?|roles?)\s*$/i, '')
            .replace(/\s+(?:jobs?|roles?)(?=\s+in\b|$)/i, '').replace(/^jobs?\s+(?=in\b)/i, '');
        return { amount, unit, over, ceiling, under, label, query };
    }

    // Structured salary bounds may be rounded to whole dollars. Use the
    // employer's exact upper figure when present and reject conflicting ranges.
    function annualBounds(opp, raw) {
        const low = Number(opp.salary_min);
        const high = Number(opp.salary_max);
        if (!(high >= 10000 && high < 10000000) || !(low > 0 && low <= high) || nonAnnualRate.test(raw)) return null;
        if (!raw) return [low, high];
        const range = raw.match(/^\$?([\d,]+(?:\.\d{1,2})?)(?:\s*(?:[-–—]|to)\s*\$?([\d,]+(?:\.\d{1,2})?))?(?:\s*USD)?(?:\s*(?:\(yearly\)|per year|annually|\/yr))?$/i);
        if (!range) return null;
        const quotedLow = Number(range[1].replace(/,/g, ''));
        const quotedHigh = Number((range[2] || range[1]).replace(/,/g, ''));
        return quotedLow <= quotedHigh && Math.round(quotedLow) === low && Math.round(quotedHigh) === high
            ? [quotedLow, quotedHigh] : null;
    }

    function annualMaximum(opp, raw) {
        return annualBounds(opp, raw)?.[1] ?? null;
    }

    const payPeriod = {
        hour: 'hourly', hr: 'hourly', hourly: 'hourly', day: 'daily', daily: 'daily',
        wk: 'weekly', week: 'weekly', weekly: 'weekly', year: 'salary', yr: 'salary',
        yearly: 'salary', annually: 'salary', annual: 'salary',
    };
    const rateNumber = /((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)/.source;
    const rateUnits = /(?:(?:per\s+|\/\s*)(hour|hr|day|week|wk|month|mo|year|yr)|(hourly|weekly|daily|monthly|annually|yearly|annual))?/.source;
    const quotedRate = new RegExp('^\\$\\s*' + rateNumber + '(?:\\s*(?:[-–—]|to)\\s*\\$?' + rateNumber +
        '|\\+)?\\s*(?:(?:USD|CAD|AUD|EUR|GBP|INR|MXN|JPY)\\s*)?' + rateUnits + '$', 'i');
    function disclosedRate(raw) {
        // A foreign quote counts as information. Leave its original currency
        // on the card and keep it out of dollar comparisons.
        const amount = raw
            .replace(/^(?:USD|CAD|AUD|EUR|GBP|INR|MXN|JPY)\s+(?=\$|[£€¥])/i, '')
            .replace(/^(?:(?:CA|C|AU)\$|[£€¥])/i, '$').match(quotedRate);
        if (!amount) return null;
        const start = Number(amount[1].replace(/,/g, ''));
        const end = Number((amount[2] || amount[1]).replace(/,/g, ''));
        if (!(start > 0 && end >= start && Number.isFinite(end))) return null;
        const unit = (amount[3] || amount[4] || '').toLowerCase();
        return { start, end, kind: payPeriod[unit] || 'amount' };
    }

    function listedPayKind(opp) {
        const raw = listedPay(opp);
        const low = Number(opp.salary_min || 0);
        const high = Number(opp.salary_max || 0);
        if (officePay(opp) || annualBounds(opp, raw)) return 'salary';
        if (![low, high].every(Number.isFinite) || low < 0 || high < 0 || (low && high && high < low)) return '';
        if (!raw && (low || high) && [low, high].every(n => !n || (n >= 10000 && n < 10000000))) return 'salary';
        const quote = disclosedRate(raw);
        if (!quote) return '';
        // Some imports contain annualized bounds for an actual hourly
        // quote. Prefer the explicit rate. An unlabeled conflicting range
        // cannot override a different figure printed on the card.
        if ((low || high) && !nonAnnualRate.test(raw) &&
            ((low && Math.round(quote.start) !== low) || (high && Math.round(quote.end) !== high))) return '';
        return quote.kind;
    }

    function matchesPay(opp, pay, intent = {}) {
        const markets = officePay(opp);
        if (pay.listed) {
            if (markets && !relevantRanges(markets, intent).length) return false;
            // A figure can be public while its pay period is disputed.
            if (pay.listed !== 'pay' && opp.pay_scope === 'Pay period unclear') return false;
            const kind = listedPayKind(opp);
            return pay.listed === 'pay' ? Boolean(kind) : kind === pay.listed;
        }
        if (markets) {
            if (pay.unit !== 'yr') return false;
            // With no single market selected, every possible office must pass.
            const quotes = relevantRanges(markets, intent);
            return quotes.length > 0 && quotes.every(quote => pay.ceiling
                ? (pay.under ? quote.max < pay.amount : quote.max <= pay.amount)
                : (pay.over ? quote.min > pay.amount : quote.min >= pay.amount));
        }
        const raw = listedPay(opp);
        if (otherCurrency.test(raw) || payNotes(opp).scope) return false;
        let start;
        if (pay.unit === 'yr') {
            if (pay.ceiling) {
                const maximum = annualMaximum(opp, raw);
                return maximum !== null && (pay.under ? maximum < pay.amount : maximum <= pay.amount);
            }
            if (nonAnnualRate.test(raw) || !(opp.salary_min > 0) ||
                (opp.salary_max && Number(opp.salary_max) < Number(opp.salary_min))) return false;
            start = Number(opp.salary_min);
            // Some feeds round the structured amount to the nearest dollar.
            const exact = raw.match(/^\$?([\d,]+\.\d{2})(?=\s*(?:[-–—]|to|USD|$))/i);
            if (exact) {
                const quoted = Number(exact[1].replace(/,/g, ''));
                if (Math.round(quoted) === start) start = quoted;
            }
        } else {
            // A quoted day or hour is never estimated from an annual total.
            const rate = disclosedRate(raw);
            if (!rate || rate.kind !== (pay.unit === 'day' ? 'daily' : 'hourly')) return false;
            start = rate.start;
            const maximum = rate.end;
            if (pay.ceiling) {
                if (raw.includes('+')) return false;
                return pay.under ? maximum < pay.amount : maximum <= pay.amount;
            }
        }
        return pay.over ? start > pay.amount : start >= pay.amount;
    }

    const officeLimit = '(?:(at least|minimum(?: of)?|up to|at most|no more than|maximum(?: of)?|exactly) )?';
    const officeCount = '([1-5]|one|two|three|four|five)(\\+)?';
    const officeWeek = '(?: (?:per|a|each) week| *\\/ *week)?';
    const officePlace = '(?:in[- ](?:the )?office|on[- ]?site|at the office)';
    const officePhrase = new RegExp('\\b' + officeLimit + officeCount + ' (?:office days?' + officeWeek +
        '|days?' + officeWeek + ' ' + officePlace + officeWeek + ')\\b|\\b' + officePlace + ' ' + officeLimit +
        officeCount + ' days?' + officeWeek + '\\b', 'gi');

    function officeSearch(value) {
        // Remove the commute constraint before looking for a pay figure.
        const text = String(value || '');
        if (!/\b(?:office|on[- ]?site)\b/i.test(text)) return null;
        const matches = [...text.matchAll(officePhrase)];
        if (matches.length !== 1) return null;
        const match = matches[0];
        const before = text.slice(0, match.index);
        const after = text.slice(match.index + match[0].length);
        // A range or negation cannot be reduced to a single day count.
        if (/(?:\b(?:not|no|without|avoid|between|from|or|to|over|under|than|[1-5]|one|two|three|four|five)\s+|[-–—<>$]\s*)$/i.test(before) ||
            /^\s*(?:[-–—/]\s*\d|(?:or|to)\s+(?:\d|more|less|fewer))\b/i.test(after)) return null;
        const operator = (match[1] || match[4] || '').toLowerCase();
        const plus = match[3] || match[6];
        if (plus && operator && !/^(?:at least|minimum)/.test(operator)) return null;
        const minimum = Boolean(plus) || /^(?:at least|minimum)/.test(operator);
        const maximum = /^(?:up to|at most|no more than|maximum)/.test(operator);
        return { days: officeDayCount(match[2] || match[5]), minimum, maximum, query: before + ' ' + after };
    }

    function matchesOffice(opp, office) {
        const attendance = officeAttendance(opp);
        // A visit, a remote allowance, a local condition or a list of weekdays
        // doesn't establish a fixed number of office days.
        if (!attendance || attendance.localOnly || attendance.unit !== 'day') return false;
        if (office.minimum) return attendance.days >= office.days;
        if (attendance.minimum) return false;
        return office.maximum ? attendance.days <= office.days : attendance.days === office.days;
    }

    // A search can include employers willing to consider remote candidates.
    // "Remote only" requires the same evidence as the Remote jobs view.
    function remoteRequest(text) {
        if (!/\b(?:remote(?:ly)?|wfh|from home)\b/.test(text) ||
            /\b(?:not|never|no|without|except|cannot|unless|only if|fully|100 percent)\b/.test(text)) return;
        const role = /\b(?:jobs?|roles?|positions?)\b/.test(text) ||
            roleNames.some(role => containsTerm(text, role));
        // Match an arrangement, not interviews, teams or remote production.
        const mode = text.replace(/\b(?:wfh|work(?:ing)? from home|work(?:ing)? remotely|remote work)\b/g, 'remote')
            .replace(/^(?:i want to )?remote as an? /, 'remote as a ');
        const firm = mode.replace(/^(remote (?:[a-z]+ ){0,3}(?:producer|editor|director|journalist)(?: jobs?)?) only$/, '$1')
            .replace(/\b(?:remote(?: jobs?)? only|only remote|must (?:allow|be) remote)\b|^i need to remote(?= as\b)/g, 'remote');
        const words = firm
            .replace(/\bremote from (?=(?:[a-z]+ ){0,2}[a-z]+$)/g, 'remote in ')
            .replace(/\b(producer|editor|journalist|director) from home\b/g, 'remote $1')
            .replace(/^(?:can i )?remote as an? /, 'remote ')
            .replace(/\b(?:eligible for|with|open to) remote\b(?=$| (?:in|at|for|with|and)\b)/g, 'remote')
            .replace(/\b(?:(?:who |that )?can|that (?:allows?|lets? me|will let me)|looking to) remote\b/g, 'remote')
            .replace(/\bopen to remote candidates\b|\bwhere remote is possible\b/g, 'remote')
            .replace(/\b(?:with (?:an? )?)?(?:option to remote|remote option)\b|\bremote (?:friendly|optional|eligible)\b/g, 'remote')
            .replace(/\b(?:jobs?|roles?|positions?) (?=remote\b)/g, '')
            .replace(/\bremote (?:jobs?|roles?|positions?)$/, 'remote');
        if (!/\bremote\b/.test(words) || (!role && words !== 'remote')) return;
        return { words, must: firm !== mode };
    }

    function searchIntent(value, listings = []) {
        // Resolve employer names before looking for a city. A query for the
        // New York Post should never match a job that says "post a video".
        const office = officeSearch(value);
        const input = office?.query ?? value;
        const pay = paySearch(input);
        const literal = searchText(String(pay?.query ?? input ?? '')
            .replace(/\b(nbc(?: news)?|vox(?: media)?|cbs(?: news)?|npr|fox(?: news)?|atlantic|netflix|politico|esquire)['’]s\b/gi, '$1')
            .replace(/\bparamount\s*\+/gi, 'Paramount Plus '));
        const reference = queryReference(literal);
        // The dates printed on the cards use UTC. "Jobs today" refers to
        // additions, while "posted today" requires a date from the employer.
        const recent = searchDates(literal);
        let text = (recent ? literal.replace(recent.phrase, ' ') : literal).trim().replace(/\bcbs morning show\b/g, 'cbs mornings');
        // Keep the underlying role, duties and location when someone writes a
        // first-person request. Only strip a lead-in before a recognized topic.
        text = text.replace(/^(?:im|i am) (?:a|an) (?=(?:[a-z]+ ){0,3}(?:producer|editor|journalist)\b)/, '')
            .replace(/^(?:i want to )?work (?:on|in) (?:a )?(?:podcast|podcasting)\b/, 'podcast')
            .replace(/^i want to produce (?:a )?(video )?podcast\b/, '$1podcast producer')
            .replace(/^i want to produce videos?\b/, 'video producer')
            .replace(/^i (?:want to |can )?(?=book (?:guests?|talent)\b)/, '')
            .replace(/^(?:(?:im |i am )?looking for|find(?: me)?|show me|i (?:need|want)(?: to be)?) (?:a |an )?(?=(?:[a-z]+ ){0,4}(?:producer|editor|journalist|podcast|jobs?)\b)/, '')
            .trim();
        const arrangement = remoteRequest(text);
        text = (arrangement?.words || text).replace(/\b(?:work(?:ing)? )?remotely$/, 'remote')
            .replace(/\bwith remote work\b/g, 'remote');
        // A station's list of shows is weaker evidence than the job's actual assignment.
        text = text.replace(/\bcbs (?:news )?streaming(?: network)?\b/g, 'cbs news streaming')
            .replace(/\bcbs news 60 minutes\b/g, 'cbs 60 minutes')
            .replace(/\bfox business network\b/g, 'fox business')
            .replace(/\bindynow\b/g, 'indy now')
            .replace(/\b(?:on|at|for) (?=(?:npr )?all things considered\b)/g, '')
            .replace(/\bon (?=(?:nbc(?: news)?|vox(?: media)?|npr|cbs|fox) (?:today|dateline|pivot|america actually|create or destroy|all things considered|cbs mornings|fox friends)\b)/g, '');
        text = text.replace(/\bnba t2\b/g, 'nbat2')
            .replace(/\b(pre|post)game\b/g, '$1 game')
            .replace(/\batlantic rethink\b/g, 'atlantic re think')
            .replace(/\bny ?mag\b/g, 'new york magazine')
            .replace(/\bkc royals\b/g, 'kansas city royals')
            .replace(/\b(?:on|for) (?=royals\b)/g, '')
            .replace(/\bon (?=(?:telemundo|nbat2|wisdomous)\b)/g, '');
        const assignment = text.match(/\b(?:60 minutes|cbs news streaming|cbs (?:evening news|saturday morning|sunday morning)|fox (?:business|nation|news digital)|indy now|kansas city royals|esquire|weekly talk show)\b/)?.[0];
        const program = assignment || text.match(/\b(?:today(?: show)?|pivot|cbs mornings|fox (?:and )?friends)\b/)?.[0]
            .replace('today show', 'today').replace('fox and friends', 'fox friends');
        text = text.replace(/^(line|field) produc(?:e|ing)(?: jobs?)?$/, 'producer who can $1 produce')
            .replace(/^(?:ep|e p)\b/, 'executive producer')
            .replace(/\b(?:ep|e p)\b(?= |$)/, token => /\bpodcast\b/.test(literal) ? 'executive producer' : token)
            .replace(/\b(?:day rates?|daily rates?|paid (?:per day|by the day))\b/g, 'dayrate')
            .replace(/\b(?:hourly rates?|hour rates?|paid (?:per hour|by the hour))\b/g, 'hourly')
            // Keep named programs and the broad “morning producer” query intact.
            .replace(/\bearly mornings?(?: shifts?)?\b(?! (?:shows?|newscasts?|programs?|broadcasts?|news|edition)\b)/g, 'earlyshift')
            .replace(/\bmorning shifts?\b|\bwork(?:ing)? mornings\b/g, 'morningshift')
            .replace(/\b(?:work|working|on) earlyshift\b/g, 'earlyshift')
            .replace(/\bholiday (?:work|shifts?)\b|\bwork(?:ing)?(?: on)? holidays\b/g, 'holidayshift')
            .replace(/\b(weekend|night|evening|overnight) shifts?\b/g, '$1')
            .replace(/\bnew jersey\b/g, 'nj').replace(/\bconnecticut\b/g, 'ct');
        // Parse an exclusion as a constraint, never as a request for that shift.
        text = text.replace(excludedTimes, phrase => phrase.split(' ')
            .map(word => word === 'mornings' ? 'morningshift' : word === 'holidays' ? 'holidayshift' : word)
            .filter(word => shiftNames.includes(word))
            .map(word => 'no' + word).join(' '))
            .replace(/\b(?:(?:on |work |working )?weekdays? only|(?:on |work |working )?(?:m|mon|monday) (?:(?:through|thru|to) )?(?:f|fri|friday))\b/g, 'noweekend')
            .replace(/\b(?:on |work |working )?weekdays?\b(?= (?:only|jobs?|producer|editor|roles?|positions?)\b|$)/g, 'noweekend');
        text = text.replace(/\b(?:on|working) (?=(?:weekend|night|overnight|evening)\b)/g, '')
            .replace(/\bwith (?=(?:morningshift|earlyshift|holidayshift|no(?:morningshift|earlyshift|holidayshift))\b)/g, '');
        // Only convert a work arrangement, not the people interviewed or the
        // subject of a story.
        if (/\b(?:producer|editor|journalist|jobs?|roles?|positions?|director)\b/.test(text) ||
            /^(?:wfh|work from home|work remotely)$/.test(text)) {
            text = text.replace(/\b(?:wfh|work from home|work remotely)\b/g, 'remote');
        }
        if (text.includes('podcast')) text = text.replace(/\bpolitical podcast\b/g, 'politics podcast');
        if (assignment) {
            text = text.replace(assignment, ' ').replace(/\b(?:on|at|for|the|show)\b/g, ' ');
        } else if (program) {
            text = text.replace(/\b(?:on|at|for) (?:the )?(?=today(?: show)?\b|pivot\b|cbs mornings\b|fox (?:and )?friends\b)/g, '')
                .replace(/\b(today|cbs mornings) show\b/g, '$1');
        }
        if (program || /\b(?:producer|production|editor|podcast|video|director)\b/.test(text)) {
            text = text.replace(/\bjobs? (?:in|for) (video|audio) editing\b/g, '$1 editor')
                .replace(/\bjobs? (?:in|for) (?=(?:video|audio|producer|editor|production|podcast)\b)/g, '')
                .replace(/\b(video|audio) editing (?=jobs?\b)/g, '$1 editor ')
                .replace(/\bjobs?\b/g, ' ').replace(/\bfor (?:a|an|the) /g, 'for ');
        }
        // Request syntax such as “jobs in LA” is not a duty or skill.
        const request = text.trim().replace(/^jobs (?:in|at) /, '')
            .replace(/ jobs(?= (?:in|at) |$)/g, '').trim();
        if (request && request !== text.trim() &&
            (cityNames.some(([, pattern]) => pattern.test(request)) ||
             regionalSearch(request, listings, true) ||
             /^(?:remote|hybrid|onsite|parttime|fulltime|freelance|contract|hourly|temporary|weekend|night|evening|overnight|earlyshift|morningshift|holidayshift)$/.test(request))) {
            text = request;
        }
        const publisher = text.match(/\b(?:the )?(?:(?:new york|ny) (?:post|times)|washington post|wall street journal|cbs(?: news| sports)?|fox(?: news(?: media| channel)?| corporation)?|nbc news|nbc sports|nbcuniversal|nbc|espn|cnn|wabc|abc ?7(?:ny)?|abc(?! news)|telemundo|nbat2|wisdomous(?: company)?|new york magazine|nyt|nytimes|wapo|wsj|wbd|nbcu|disney|hearst(?: magazines)?|npr|vox(?: media)?|netflix|atlantic|politico|dow jones|semafor|business insider|twitch|paramount(?: streaming| plus| sports)?|mlb(?: network)?)\b(?! production\b)/);
        let company = '';
        if (publisher) {
            const name = publisher[0].replace(/^the /, '').replace(/^ny /, 'new york ');
            company = ({ nyt: 'new york times', nytimes: 'new york times', wapo: 'washington post',
                wsj: 'wall street journal', wbd: 'warner bros discovery', nbc: 'nbcuniversal', nbcu: 'nbcuniversal',
                abc: 'wabc', 'abc 7': 'abc7', abc7ny: 'abc7', 'abc 7ny': 'abc7',
                'wisdomous company': 'wisdomous', mlb: 'mlb network', 'fox news media': 'fox news', 'fox news channel': 'fox news' })[name] || name;
            text = text.replace(publisher[0], ' ');
            if (/^(?:jobs|jobs at|jobs in)$/.test(text.trim())) text = '';
        }
        text = text.replace(/\bd c\b/g, 'dc')
            .replace(/\b(?:washington state|state of washington|wa state)\b/g, 'wa')
            .replace(/\b(?:new york state|state of new york|ny state)\b/g, 'ny');
        const alternatives = remoteAlternative(text, listings);
        if (alternatives?.text) text = alternatives.text;
        const market = alternatives?.market || regionalSearch(text.trim(), listings, /\bjobs? (?:in|near)\b/.test(literal));
        if (market) text = market.prefix;
        const city = market?.city ? [market.city] : cityNames.find(([, pattern]) => pattern.test(text))
            || (/\bwashington\b/.test(text) ? ['washington', /\bwashington\b/] : null);
        if (city?.[1]) text = text.replace(new RegExp(city[1], 'g'), ' ');
        // A city can be an alternate office described only in the posting.
        // Consume its state with the city before checking for a state alone.
        const region = market?.region || text.match(/\b(?:nj|ct|wa|ny)\b/)?.[0];
        if (region && !market?.region) text = text.replace(region, ' ');
        const qualifiers = ['parttime', 'fulltime', 'hybrid', 'onsite', 'hourly', 'dayrate', ...shiftNames,
            ...shiftExclusions, ...appointmentTypes];
        // Only a role or employment search calls for explicit representation.
        // Leave searches such as “union relations” as ordinary text searches.
        const employment = text.replace(/\bnon union\b/g, 'nonunion').trim();
        if (/\b(?:union|nonunion)\b/.test(employment) && !(/\bunion\b/.test(employment) && /\bnonunion\b/.test(employment)) &&
            employment.split(/\s+/).every(word =>
            roleNames.includes(word) || qualifiers.includes(word) ||
            /^(?:union|nonunion|jobs?|roles?|positions?|senior|executive|associate|assistant|line|supervising|creative|news|sports|broadcast|radio|video|audio|social|digital|podcast|remote|in|at|for|and|near)$/.test(word))) {
            text = employment.replace(/\b(?:jobs?|roles?|positions?)\b/g, ' ');
            qualifiers.push('union', 'nonunion');
        }
        const words = text.replace(/\btemp\b/g, 'temporary').trim().split(/\s+/).filter(Boolean);
        const conditions = words.filter(term => qualifiers.includes(term));
        // "Remote editor" describes the opening. "Remote interviews" is a skill.
        if (words.includes('remote') && !/\bremote interviews?\b/.test(text) && (words.length === 1 || city || company || conditions.length ||
            words.includes('podcast') || words.some(word => roleNames.includes(word)))) {
            conditions.push('remote');
        }
        const hasQualifier = city || company || region || conditions.length || program || recent || office ||
            words.some(term => roleNames.includes(term)) && words.some(term => ['television', 'podcast', 'video', 'audio'].includes(term));
        const multipleRoles = words.filter(word => roleNames.includes(word)).length > 1;
        const rest = words.filter(term => !(office && /^(?:jobs?|roles?|positions?|with)$/.test(term))
            && !conditions.includes(term) && !(multipleRoles && term === 'and')
            && !(hasQualifier && ['in', 'at', 'for', 'and'].includes(term)) && !(city && term === 'near'));
        const query = rest.join(' ');
        const production = /\b(?:producer|guest|talent|book|booking|produce)\b/.test(query) ? productionRequest(query) : null;
        return { literal, requiresRemote: arrangement?.must, reference, company, program, assignment, recent, pay, office, city: city?.[0], region, conditions,
            exactOffice: Boolean(market?.city && market.region), cityOrRemote: Boolean(alternatives && city),
            query, production, terms: [...new Set(rest)] };
    }

    const rolePattern = target => new RegExp('(?:\\b(?:seeking|hiring|looking for|serve as|role for|you(?:ll| will) (?:work|act) as)\\b|^(?:work|act) as\\b|^as (?:a|an|the)\\b)' +
        '(?: [a-z]+){0,5} ' + target + '\\b');
    const advertisedRoles = new Map(roleNames.map(name => [name, rolePattern(name)]));

    const roleEvidence = new WeakMap();
    // Only the fixed combinations of seniority and role can enter this cache.
    // Keep the matching line, or a miss, instead of a second copy of a posting.
    const qualifiedRoles = new WeakMap();
    function qualifiedRole(opp, role) {
        if (!qualifiedRoles.has(opp)) qualifiedRoles.set(opp, new Map());
        const matches = qualifiedRoles.get(opp);
        if (!matches.has(role)) {
            const isProducer = role.endsWith(' producer');
            const advertised = rolePattern(isProducer ? role.replace(' producer',
                '(?: (?:video|audio|podcast|television|digital|social|news|sports|broadcast)){0,2} producer') : role);
            const lines = postingNotes(opp).lines;
            const normalized = excerptLines.get(lines);
            const line = lines.find((item, i) => {
                if (employerIntro.test(item)) return false;
                const match = advertised.exec(normalized ? normalized[i] : searchText(item));
                if (!match || !isProducer) return Boolean(match);
                // The advertised title can include a beat. A hiring sentence
                // can also name the producer that the applicant will support.
                if (/^ (?:assistant|coordinator|support|office|team)\b/.test(match.input.slice(match.index + match[0].length))) return false;
                const opening = match[0].replace(/^(?:looking|role|hiring) for /, '');
                return !/\b(?:with|for|to|under|supports?|supporting|assists?|assisting|reports?|reporting|alongside)\b/.test(opening);
            });
            matches.set(role, line || '');
        }
        return matches.get(role);
    }

    function advertisedRoleRank(opp, role, roles, missing) {
        if (roles.length > 2) return 0;
        const wanted = roles.length === 2
            ? rolePattern('(?:' + roles.join(' (?:and )?') + '|' + [...roles].reverse().join(' (?:and )?') + ')')
            : advertisedRoles.get(role);
        // The text that names the advertised role is independent of the
        // current query. Index it only when a title doesn't settle the match.
        if (!roleEvidence.has(opp)) {
            const lines = postingNotes(opp).lines.filter(item => !employerIntro.test(item) &&
                /\b(?:seeking|hiring|looking|serve|as|role)\b/i.test(item));
            roleEvidence.set(opp, lines.map(line => ({ line, key: searchText(line) })));
        }
        const match = roleEvidence.get(opp).find(item => wanted.test(item.key));
        if (!match || missing.some(term => !containsTerm(match.key, term))) return 0;
        const { line } = match;
        searchExcerpts.set(opp, shortExcerpt(line, role));
        return 2;
    }

    function containsTerm(text, word) {
        return (' ' + text + ' ').includes(' ' + word + ' ');
    }

    function employerMatches(opp, name, company, title) {
        if (containsTerm(company, name) || containsTerm(searchText(listingEmployer(opp)), name)) return true;
        if (name === 'paramount' || name.startsWith('paramount ')) {
            // CBS and The Free Press recruit on Paramount's careers site. A
            // benefits paragraph mentioning Paramount+ is insufficient on its own.
            const onBoard = opp.source === 'successfactors' && opp.source_company === 'paramount';
            if (!onBoard && company !== 'paramount') return false;
            if (name === 'paramount') return true;
            if (name === 'paramount sports') return /\b(?:cbs|paramount) sports\b/.test(title);
            const description = listingDescription(opp);
            if (/\bParamount Streaming\b/i.test(description)) return true;
            if (name === 'paramount streaming') return false;
            return /\b(?:distribut(?:e|ion)|publish|deliver|produce|create|edit)\b[^.!?\n]{0,90}\bParamount\s*\+/i.test(description);
        }
        const department = searchText(opp.department);
        if (name === 'cbs sports' && company === 'cbs') {
            return containsTerm(title, name) || containsTerm(department, name) ||
                /(?:^|\n)\s*CBS Sports (?:is |seeking |Digital |Network )/i.test(listingDescription(opp));
        }
        if (name === 'nbc news' && company === 'nbcuniversal' && /\b(?:dateline|today)\b/i.test(title)) return true;
        if (name === 'new york magazine') {
            return containsTerm(title, name) ||
                /\bNew York Magazine is (?:hiring|seeking|looking for)\b/i.test(listingDescription(opp));
        }
        if (name === 'abc7') {
            return containsTerm(title, 'abc7') ||
                (containsTerm(title, 'wabc') && /\babc7ny\.com\b/i.test(listingDescription(opp)));
        }
        if (name === 'nbat2') {
            return containsTerm(title, name) || /\bAbout NBAT2\b/i.test(listingDescription(opp));
        }
        if (name === 'wisdomous') {
            return /\bWisdomous Company (?:is|are) (?:hiring|seeking|looking for)\b/i.test(listingDescription(opp));
        }
        if (name === 'cnn' || name === 'espn' || name === 'wabc' || name === 'telemundo') {
            return containsTerm(title, name) || containsTerm(department, name);
        }
        if (name === 'fox news' && company === 'fox corporation') {
            return /\b(?:overview of the company|job description)\s+fox news (?:media|channel)\b/i.test(listingDescription(opp).slice(0, 1300));
        }
        if (name === 'wall street journal' && company === 'dow jones') {
            return /\b(?:wsj|wall street journal)\b/i.test(listingDescription(opp).slice(0, 1200));
        }
        if (name === 'cbs news' || name === 'nbc news' || name === 'nbc sports') {
            return company.startsWith(name.slice(0, 3)) &&
                (containsTerm(title, name) || containsTerm(searchBody(opp), name));
        }
        return false;
    }

    // Match hands-on production work by the employer's verbs. Keep the requested
    // role and seniority in the title, and quote the work the applicant will do.
    function productionRequest(query) {
        const role = query.match(/\b(?:(?:senior|assistant|associate|executive|field|supervising) )?(?:video )?producer\b/)?.[0];
        const request = query.replace(role || '', '').trim();
        // Keep the same evidence requirements for “producer who can shoot
        // and edit”, “shoot and edit producer” and “producer/shooter/editor”.
        const duty = request.replace(/^(?:(?:who|that) )?(?:can )?/, '')
            .replace(/^(?:shooter (?:and )?editor|editor (?:and )?shooter)$/, 'shoots and edits')
            .replace(/^(shoots?|edits?) (?:videos?|footage) (?:(?:and )?(?:then )?)(edits?|shoots?)(?: videos?| footage| it)?$/, '$1 and $2 video')
            .replace(/^(?:film|films) (?:and )?edits?(?: videos?| footage)?$/, 'shoots and edits')
            .replace(/^(shoots?|edits?) (?:and )?then (shoots?|edits?)(?= |$)/, '$1 and $2')
            .replace(/^(shoots? and edits?|edits? and shoots?) footage$/, '$1 video')
            .replace(/^(shoot|edit|write|cut)(?= |$)/, '$1s')
            .replace(/^(shoots|edits) (?:and )?(edit|shoot)(?= |$)/, '$1 and $2s')
            .replace(/^(shoots|edits) (edits|shoots)(?= |$)/, '$1 and $2')
            .replace(/^edits video audio$/, 'edits video and audio');
        return { role, request, duty };
    }

    const producerSupport = /\b(?:assistant (?:to|for) (?:the |an? )?(?:[a-z]+ ){0,3}producer|producer assistant)\b/;

    function productionDutyRank(opp, title, intent) {
        const { query, production } = intent;
        if (!production) return;
        const { role, request, duty } = production;
        const guests = /^(?:book(?:s|ing)? guests?|guest booking)$/.test(duty);
        const talent = /^(?:book(?:s|ing)? talent|talent booking)$/.test(duty);
        const camera = role && (/^(?:shooter|shoots?)(?: videos?)?$/.test(duty) ||
            /^(?:who|that) films?(?: videos?)?$/.test(request));
        const writes = role && /^writes(?: scripts?)?$/.test(duty);
        const edits = role && /^(?:edits(?: (?:videos?|audio|scripts?|video and audio))?|cuts videos?)$/.test(duty);
        const both = role && /^(?:shoots and edits|edits and shoots)(?: videos?)?$/.test(duty);
        const operator = role && /^(?:with )?camera experience$/.test(request);
        const producing = role && duty.match(/^(line|field) produc(?:es?|ing)$/)?.[1];
        const segments = !role && query === 'produce segments';
        if (!guests && !camera && !talent && !writes && !edits && !both && !operator && !segments && !producing) return;
        if (role && !role.split(' ').every(word => containsTerm(title, word))) return 0;
        if (camera && containsTerm(title, 'shooter')) return 4;
        if (producing) {
            if (producerSupport.test(title)) return 0;
            const label = producing + ' producer';
            if (containsTerm(title, label)) return 4;
            const line = qualifiedRole(opp, label);
            if (line) {
                searchExcerpts.set(opp, shortExcerpt(line, label));
                return 3;
            }
        }
        let evidence;
        if (guests) evidence = /\b(?:guest booking|guests (?:we|you) book|book(?:s|ing)? (?:interview |on[- ]air |high[- ]profile )?guests?|book(?:s|ing)? [^.!?;]{0,36}\b(?:interviews?|talent|hosts?)\b[^.!?;]{0,16} and guests)\b/i;
        if (both) evidence = /\b(?:shoot(?:s|ing)?(?:, (?:and )?| and )edit(?:s|ing)?|edit(?:s|ing)? and shoot(?:s|ing)?|filming, and editing|shooting and non[- ]linear editing)\b/i;
        if (camera) evidence = /\b(?:(?:as|be|seeking|hiring|looking for) (?:a )?(?:[a-z]+ ){0,3}shooter|shoot(?:s|ing)?, (?:and )?(?:edit(?:s|ing)?|writes?|produce)|shoots? and edits?|shoot(?:s|ing)? (?:videos?|interviews?|footage|content)|film(?:s|ing)? (?:with talent|and help produce)|filming, and editing|(?:field producing|directing) and shooting|(?:operate|being) (?:a )?b-camera|shooting (?:pilots?|and non-linear editing experience is a must))\b/i;
        if (talent) evidence = /\b(?:talent booking|book(?:s|ing)? (?:of |and (?:direct|manage) )?(?:on[- ]camera |celebrity |high[- ]profile )?talent)\b/i;
        if (writes) evidence = /\b(?:write(?:s)?|writing) (?:and (?:edit(?:ing)?|publish(?:ing|es)?) )?(?:[\w-]+,? ){0,2}(?:scripts?|stories|copy|headlines?|teases|news articles?|show opens|rundowns?|interview questions?)\b|\bwrite, (?:shoot, edit|edit, and manage approvals for social copy)|\bpitch, write and edit\b|\bwrite, shoot, and produce stories\b/i;
        if (edits) evidence = /\b(?:(?:edit(?:s|ing)?|cut(?:s|ting)?) (?:and (?:post|repurpose|publish|produc(?:e|ing)) )?(?:(?!for |or |of |on |in |to |and |with |at )[\w-]+,? (?:(?:and|or) )?){0,4}(?:videos?|clips?|audio|scripts?|stories|footage|content|packages?|news (?:reports?|events?)|copy|material|interviews?)|edit, and (?:produce|present))\b/i;
        if (operator) evidence = /\b(?:camera operation|do camera work|operate (?:[\w-]+ ){0,3}cameras?(?: systems| equipment)?|expertise with different cameras|(?:being|operate) (?:a )?b-camera|standing in for second camera operator|with either a TV camera|advanced knowledge of [^.!?;]{0,30}cameras)\b/i;
        if (producing === 'line') evidence = /\b(?:line[- ]produc(?:es?|ing)|experience (?:in|with) line[- ]production)\b/i;
        if (producing === 'field') evidence = /\bfield[- ]produc(?:es?|ing)\b/i;
        if (segments) evidence = /\bproduce(?:s|ing)? (?:live |special |assigned |live cut-ins, special )?segments\b/i;
        for (const line of postingLines(opp)) {
            const match = evidence.exec(line);
            if (!match) continue;
            // Check the assignment next to the verb. Some boards flatten the
            // entire job into a single line, with unrelated duties at either end.
            const before = line.slice(Math.max(0, match.index - 128), match.index);
            const context = before.slice(-60) + match[0] + line.slice(match.index + match[0].length, match.index + match[0].length + 60);
            if (employerIntro.test(context) || categoryIntro.test(context) ||
                /\b(?:preferred|preferable|a plus|nice to have|not required|optional|no need to|do not|won't|will not|hire (?:a |an )?(?:camera operator|videographer|shooter) to)\b/i.test(context)) continue;
            if (/\b(?:hire|assign|ask|coach|supervise|oversee|direct|manage|instruct) (?:[\w-]+ ){0,4}(?:editors?|writers?|producers?|operators?|bookers?|teams?|staff|vendors?|contractors?) (?:to|who|with experience)\b/i.test(before)) continue;
            if (/\b(?:direct|oversee|manage|supervise) (?:a |the )?team of [^.!?;]{1,95}\b(?:to|who|with experience)\b/i.test(before)) continue;
            if (/\b(?:train|teach|advise|mentor|coach) (?:and )?(?:advise |train |coach )?[^.!?;]{0,100}\b(?:in|on|to|how to)\b/i.test(before)) continue;
            if ((talent || guests) && /^\s+(?:managers?|teams?|departments?|staff|coordinators?|agents?|directors?|agencies)\b/i.test(
                line.slice(match.index + match[0].length))) continue;
            if ((edits || both) && /\b(?:oversee a team of|producing or editing|such as editing software|editing software|editing tools)\b/i.test(context)) continue;
            if (edits && /\b(?:teams?|staff|vendors?|contractors?|editors?|producers?) (?:who |that )?(?:are )?responsible for\s*$/i.test(before)) continue;
            if (edits && /\b(?:write|writing|direct|directing|prepare|preparing|draft|drafting|create|creating|supply|provide|providing) (?:or (?:write|writing|direct|directing) )?(?:the |an? )?$/i.test(before)) continue;
            if (producing && /^\s+(?:teams?|staff|departments?|managers?)\b/i.test(line.slice(match.index + match[0].length))) continue;
            if (producing && /\b(?:(?:company|agency|client|employer|team) (?:has|have)|(?:editors?|staff|teams?|contractors?|producers?|writers?|freelancers?) with)\s*$/i.test(before)) continue;
            if (both || producing) {
                // Keep delegated assignments separate from the applicant’s duties.
                if (/\b(?:manage|supervise|direct|hire|assign|oversee|coach|instruct|lead|contract|with) [^.!?;]{1,80}\b(?:to|who|that|responsible for|experienced in|with experience in) (?:can |will |must |are |is )?(?:be able to |responsible for )?$/i.test(before)) continue;
                if (/\b(?:team|others|vendors?|colleagues?|freelancers?|staff|contractors?|reporters?|editors?|photographers?|operators?) (?:who |that )?(?:are |is )?(?:can |will |responsible for |to )?$/i.test(before)) continue;
                if (/\b(?:not (?:expected|needed|required) to|(?:does|do) not (?:include|involve|require|expect you to)|no (?:need to|experience in)|no|need not|without|not)\s*$/i.test(before)) continue;
            }
            // A role that edits scripts and mixes audio has two separate duties.
            // Only count media named as the object of the edit, including a
            // list such as "edit video and audio".
            const object = match[0].split(/\b(?:and|or) (?:mix(?:es|ing)?|produc(?:es?|ing)|write(?:s)?|writing|shoot(?:s|ing)?|guide(?:s|ing)?)\b/i)[0];
            if (edits && /videos?$/.test(duty) && /\bvideos?\s+(?:copy|scripts?|briefs?)\b/i.test(context)) continue;
            if (edits && /videos?$/.test(duty) && !/\b(?:videos?|footage|clips?|packages?|news reports?|news events?)\b/i.test(object)) continue;
            if (duty === 'edits video and audio' && !/\bvideo and audio\b/i.test(object)) continue;
            if (edits && duty.endsWith(' audio') && !/\baudio\b/i.test(object)) continue;
            if ((edits || writes) && /scripts?$/.test(duty) && !/\bscripts?\b/i.test(object)) continue;
            if (both && /^\s+(?:[\w-]+ ){0,2}(?:scripts?|copy)\b/i.test(line.slice(match.index + match[0].length))) continue;
            if (operator && /\b(?:on[- ]camera|camera operator to|direct(?:ing)? (?:a |the )?camera|experience with cameras preferred)\b/i.test(context)) continue;
            const phrase = match[0].replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
            searchExcerpts.set(opp, shortExcerpt(line, phrase));
            return /\b(?:experience|skills?)\b/i.test(context) ? 2 : 3;
        }
        return 0;
    }

    // A publisher's channel catalogue, a source list and a colleague's
    // title should not stand in for a production assignment.
    function producerAssignmentRank(opp, title, terms) {
        if (!terms.includes('producer')) return;
        const sports = terms.includes('sports') && terms.every(term =>
            ['sports', 'producer', 'live', 'video', 'broadcast', 'news'].includes(term));
        const radio = terms.includes('radio') && terms.every(term => ['radio', 'producer', 'news'].includes(term));
        if (!(sports || radio)) return;
        if (!containsTerm(title, 'producer')) {
            // The advertised job can name its producer role in the posting.
            return advertisedRoleRank(opp, 'producer', ['producer'], terms.filter(t => !containsTerm(title, t)));
        }
        const whole = listingDescription(opp);
        const text = whole.slice(0, 4500);
        const lines = postingNotes(opp).lines;
        const show = (line, term, rank) => {
            searchExcerpts.set(opp, shortExcerpt(line, term));
            return rank;
        };
        if (radio) {
            const news = terms.includes('news');
            if (news && (!matchesCategory(opp, 'news') || /\b(?:creative|marketing|commercial)\b/.test(title))) return 0;
            if (/\bradio\b/.test(title)) return 4;
            const radioWork = text.match(/\b(?:produc(?:e|ing) (?:live and\/or pre-recorded )?radio (?:shows?|programs?|segments?)|radio (?:show|program) production)\b/i)?.[0];
            if (radioWork) return show(radioWork, 'radio', 3);
            const line = lines.find(item => !employerIntro.test(item) && !categoryIntro.test(item) &&
                /\bshape the newscasts during NPR['’]s All Things Considered\b/i.test(item));
            if (line) return show(line, /radio/i.test(line) ? 'radio' : 'newscasts', 3);
            if (/\b[a-z]{3,5} fm\b/.test(title) && /\b(?:on-air shows|live broadcasts)\b/i.test(text)) return 3;
            const cross = lines.find(item => !employerIntro.test(item) &&
                /\b(?:create|produce|develop|production of)\b.{0,125}\b(?:content|commercials|projects)\b.{0,100}\bradio\b/i.test(item));
            return cross ? show(cross, 'radio', 1) : 0;
        }
        const live = terms.includes('live'), video = terms.includes('video'), broadcast = terms.includes('broadcast');
        if (terms.includes('news') && !matchesCategory(opp, 'news')) return 0;
        if (video && !matchesCategory(opp, 'video')) return 0;
        const sportsTitle = containsTerm(title, 'sports');
        const gameShows = /\b(?:pre|post) game shows?\b/.test(title) && /\b(?:pre[- ]game and post[- ]game television programming|lead producer for live .{0,30} shows)\b/i.test(text);
        const sportsTeam = /\b(?:basketball[- ]obsessed creative producer|(?:redefining|brings) basketball culture)\b/i.test(text);
        const assignment = lines.find(line => !employerIntro.test(line) && !categoryIntro.test(line) &&
            /\b(?:produc(?:e|es|ing)|pitch|edit|cover|film|shoot|create|deliver|develop|report on)\b.{0,70}\b(?:sports stories|sports coverage|sports programming|athlete profiles|sports & olympic profiles|sports shows)\b/i.test(line));
        if (!sportsTitle && !gameShows && !sportsTeam && !assignment) return 0;
        if (live || broadcast) {
            const lead = lines.find(item => /^Serve as the lead producer for live [^.!?]{5,85} shows\.?$/i.test(item));
            const line = lead || lines.find(item => !employerIntro.test(item) && !categoryIntro.test(item) &&
                /\b(?:live sports (?:television|podcasts?|programming|production|broadcasts?)|lead producer for live .{0,35}shows|television programming|live broadcasts?)\b/i.test(item));
            if (live && !/\b(?:live sports (?:television|podcasts?|programming|production|broadcasts?)|lead producer for live .{0,35}shows)\b/i.test(whole)) return 0;
            if (broadcast && !/\b(?:television|broadcasts?|control room)\b/i.test(text)) return 0;
            return line ? show(line, live ? 'live' : 'television', 3) : 2;
        }
        if (sportsTitle) return 4;
        if (gameShows) return 3;
        if (assignment) return show(assignment, 'sports', 3);
        const line = lines.find(item => /\bbasketball culture\b/i.test(item));
        return line ? show(line, 'basketball culture', 2) : 2;
    }

    // A missing weekend mention is not proof of weekdays only. Use the
    // advertised work schedule, and veto conflicting availability clauses.
    function fitsShiftExclusion(opp, shift, conditions) {
        if (conditions.includes(shift) || (shift === 'night' && conditions.includes('evening')) ||
            ((shift === 'overnight' || shift === 'evening') && conditions.includes('night'))) return false;
        if (shift.endsWith('shift')) {
            // Don't assume a regular daytime job is exempt. Require the
            // employer to rule it out explicitly and reject conflicting terms.
            const free = shift === 'earlyshift' ? /^(?:no (?:early[- ])?mornings?(?: work| shifts?)?|(?:early[- ])?mornings? off)\.?$/i :
                shift === 'morningshift' ? /^(?:no mornings?(?: work| shifts?)?|mornings? off)\.?$/i :
                /^(?:no holidays?(?: work| shifts?)?|holidays? off)\.?$/i;
            const conflict = shift === 'holidayshift' ? /\bholidays?\b/i : /\bmornings?\b/i;
            const source = postingLines(opp).filter(line => !employerIntro.test(line));
            return source.some(line => free.test(line)) && !source.some(line => !free.test(line) &&
                (/\b(?:all|any|flexible|rotating) shifts?\b/i.test(line) || conflict.test(line)));
        }
        const { hours } = postingNotes(opp);
        const days = /^Mon–Fri\b/.test(hours || '');
        const daytime = days && /\b(?:[1-9]|1[01])(?::\d\d)? am–[1-5] pm\b/.test(hours);
        let evidence = shift === 'weekend' ? days : shift === 'overnight' ? days &&
            /\b(?:am|pm)–\d{1,2}(?::\d\d)? pm\b/.test(hours) : daytime;
        const conflict = shift === 'weekend' ? /\b(?:weekends?|saturdays?|sundays?)\b/i :
            shift === 'night' ? /\b(?:nights?|overnights?|evenings?)\b/i : new RegExp('\\b' + shift + 's?\\b', 'i');
        for (const line of postingLines(opp)) {
            if (employerIntro.test(line) || /\b(?:application deadline|deadline to apply|shows? airs?|broadcasts? airs?|program airs?)\b/i.test(line)) continue;
            if (/\b(?:all|any|flexible|rotating) shifts?\b|\bany day of the week\b/i.test(line)) return false;
            if (/^(?:(?:work )?(?:hours|schedule|shifts?)\s*[:–-]\s*)?(?:weekdays? only|weekends? off|no (?:weekends?|nights?|overnights?|evenings?)(?: shifts?| work)?(?:,? (?:and |or )?(?:weekends?|nights?|overnights?|evenings?|holidays?)(?: shifts?| work)?)*)\.?$/i.test(line)) {
                if (shift === 'weekend' && /\bweekdays? only\b/i.test(line) || new RegExp('\\b' + shift + 's?\\b','i').test(line)) evidence = true;
                continue;
            }
            if (conflict.test(line) && /\b(?:work(?:ing)?|must|required?|need(?:ed)?|availability|available|on[- ]call|shifts?|hours?|schedule|occasional(?:ly)?|expected|coverage|staffing|flexibility|off|including|record(?:ed|ing)?|shoot(?:ing)?)\b/i.test(line)) return false;
        }
        return evidence;
    }

    function programAssignment(opp, program) {
        // The role may name the program only in its hiring sentence or duties.
        const weekly = program === 'weekly talk show';
        const phrase = weekly ? 'talk show' : program;
        if (!containsTerm(searchBody(opp), phrase)) return false;
        const line = postingNotes(opp).lines.find(item => {
            if (employerIntro.test(item) || categoryIntro.test(item)) return false;
            const text = searchText(item);
            if (!containsTerm(text, phrase)) return false;
            if (weekly) {
                return /\b(?:lead|produce|producing|production of|develop|developing|book|edit|host)\b.{0,70}\bweekly (?:one on one )?talk show\b/.test(text);
            }
            const at = text.indexOf(program);
            return /^ (?:network )?is (?:hiring|seeking|looking for)\b/.test(text.slice(at + program.length)) ||
                /\bproduction of (?:the )?$/.test(text.slice(0, at)) ||
                /\b(?:produce|write|edit|create|develop)\b.{0,90}\bfor (?:the )?$/.test(text.slice(0, at));
        });
        if (!line) return false;
        searchExcerpts.set(opp, shortExcerpt(line, phrase));
        return true;
    }

    function searchRank(opp, intent) {
        const { query, terms } = intent;
        if (intent.pay && !matchesPay(opp, intent.pay, intent)) return 0;
        if (intent.office && !matchesOffice(opp, intent.office)) return 0;
        if (intent.reference) {
            return publicWorkdayReference(opp).toLowerCase().replace('-', '') === intent.reference ? 6 : 0;
        }
        const contains = containsTerm;
        if (intent.recent && !inDateWindow(opp, intent.recent)) return 0;
        if (!intent.city && !intent.region && !intent.company && !intent.program && !intent.conditions.length) {
            if (!query) return 1;
            if (advertisedRoles.has(query)) {
                // A role alone needs neither a location index nor a scan of every benefit and policy.
                const { title, company } = searchNames(opp);
                if (contains(title, query)) return 6;
                if (contains(company, query)) return 5;
                return advertisedRoleRank(opp, query, terms, terms);
            }
        }
        const { title, company, metadata, cities, conditions, remoteCities } = searchFields(opp);
        if (intent.requiresRemote && !intent.cityOrRemote && opp.is_remote !== true) return 0;
        const remoteMatch = intent.cityOrRemote && opp.is_remote === true;
        if (!remoteMatch && intent.city && !cities.has(intent.city)) return 0;
        // When two offices are listed, the city and state must belong to the same office.
        if (!remoteMatch && intent.exactOffice && !regionalOffices(opp).some(o => o.key === intent.city && o.state === intent.region)) return 0;
        if (!remoteMatch && !intent.exactOffice && intent.region && intent.region !== (opp.state || '').toLowerCase() &&
            !locationChoices(opp.location_raw || '').some(place => place.toLowerCase().endsWith(', ' + intent.region))) return 0;
        if (intent.company && !employerMatches(opp, intent.company, company, title)) return 0;
        if (intent.program && !contains(title, intent.program) &&
            (!intent.assignment || !programAssignment(opp, intent.program))) return 0;
        if (intent.city && intent.conditions.includes('remote') && remoteCities && !remoteCities.has(intent.city)) return 0;
        // A word such as "hybrid" can be part of the actual job title.
        // A search for the entire title should still find that posting.
        if (query && (intent.literal === title || intent.literal === company + ' ' + title)) return 6;
        if (intent.conditions.some(term => shiftExclusions.includes(term) ?
            !fitsShiftExclusion(opp, term.slice(2), conditions) : !conditions.includes(term))) return 0;
        if (!query) return intent.program && contains(title, intent.program) ? 6 : 1;
        // A remote role that involves interviews doesn't establish the skill.
        if (/\bremote interviews?\b/.test(query)) {
            const filming = /\b(?:(?:who (?:can )?|can )?(?:shoots?|shooting|films?|filming)) remote interviews?\b/;
            const skill = filming.test(query) ? /\b(?:shoots?|shooting|films?|filming) remote interviews?\b/ : /\bremote interviews?\b/;
            if (!skill.test(title)) {
                const line = postingNotes(opp).lines.find(item =>
                    !employerIntro.test(item) && skill.test(searchText(item)));
                if (!line) return 0;
                searchExcerpts.set(opp, shortExcerpt(line, 'remote interview'));
            }
            const other = query.replace(filming, ' ').split(/\s+/).filter(term => term && !['remote', 'interview', 'interviews'].includes(term));
            return other.every(word => contains(title, word)) ? 3 : 0;
        }
        // A media chip already establishes the format, including video podcasts.
        if (terms.includes('podcast') && (query === 'podcast' || terms.some(term => roleNames.includes(term)))) {
            if (!matchesCategory(opp, 'podcast')) return 0;
            if (query === 'podcast') return contains(title, query) ? 6 : 3;
        }
        if (query === 'podcast' && /\bvodcasts?\b/i.test(opp.title || '')) return 4;
        // Interviewing someone remotely does not make the opening remote.
        if (terms.includes('remote') && !opp.is_remote && !contains(searchBody(opp), query)) return 0;
        // An assistant to a producer is a different job from an assistant producer.
        if (/^(?:assistant|executive|field|line|senior|coordinating|associate|supervising) (?:[a-z]+ ){0,2}producer$/.test(query) &&
            producerSupport.test(title)) return 0;
        if (contains(title, query)) return 6;
        if (contains(company, query)) return 5;
        // A broad availability statement does not change a fixed overnight shift.
        if (terms.includes('daytime') && /\bovernights?\b/.test(title) &&
            /\bpm–\d{1,2}(?::\d{2})? am\b/i.test(postingNotes(opp).hours || '')) return 0;
        if (terms.length === 3 && terms.includes('live') && terms.includes('producer') &&
            (terms.includes('event') || terms.includes('events')) && contains(title, 'producer')) {
            const lines = postingNotes(opp).lines;
            const assignment = lines.find(line => !employerIntro.test(line) && !categoryIntro.test(line) &&
                /\b(?:produc(?:e|ing)|manage|take|booth(?:ing)?|assist with|work with|adapt|guide a team|on breaking news)\b.{0,105}\blive events?\b/i.test(line));
            if (/\bevents?\b/.test(title) && /\bproducing live events\b/i.test(listingDescription(opp))) return 4;
            if (!assignment) return 0;
            searchExcerpts.set(opp, shortExcerpt(assignment, 'live event'));
            return /\b(?:manage|take|booth(?:ing)?|produc(?:e|ing)|guide a team)\b/i.test(assignment) ? 3 : 2;
        }
        if (/^show ?run(?:n(?:ers?|ing))?(?: producer)?$/.test(query)) {
            if (/\bshow ?runners?\b/.test(title)) return 4;
            if (!contains(title, 'producer')) return 0;
            const line = postingNotes(opp).lines.find(item => !employerIntro.test(item) &&
                /\b(?:responsible (?:to|for)|you(?:['’]ll| will)|will|must) (?:creatively )?show[- ]?run(?:ning)? (?:their|the|a|an|our|your|this)\b/i.test(item));
            if (!line) return 0;
            searchExcerpts.set(opp, shortExcerpt(line, 'show run'));
            return 3;
        }
        if (terms.length === 3 && terms.includes('news') && terms.includes('broadcast') &&
            terms.includes('producer') && contains(title, 'producer')) {
            const line = postingNotes(opp).lines.find(item => !employerIntro.test(item) && !categoryIntro.test(item) &&
                /\b(?:produce original news content, primarily for broadcast|write for fast-paced overnight newscasts|produce(?:s)? (?:short|daily|live) newscasts|provide live breaking news coverage|produce live cut-ins|capture broadcast-quality interviews|produce and publish content across broadcast|deliver news via broadcast)\b/i.test(item));
            if (line) {
                searchExcerpts.set(opp, shortExcerpt(line, /broadcast/i.test(line) ? 'broadcast' : 'newscasts'));
                return 3;
            }
        }
        const duty = productionDutyRank(opp, title, intent);
        if (duty !== undefined) return duty;
        const assignment = producerAssignmentRank(opp, title, terms);
        if (assignment !== undefined) return assignment;
        // A publisher called "Post" and a production department aren't evidence
        // of post-production work. Keep this phrase together across fields.
        if (query === 'post production') {
            if (contains(searchText(opp.department), query)) return 3;
            if (!contains(searchBody(opp), query)) return 0;
            const excerpt = matchingExcerpt(opp, query, false);
            if (excerpt) searchExcerpts.set(opp, excerpt);
            return 2;
        }
        if (query === 'production' && /\bproduction jobs?\b/.test(intent.literal) &&
            !contains(title, 'production') && !contains(title, 'producer')) return 0;
        if (/\b(?:production director|director of production)\b/.test(query) &&
            !(contains(title, 'production') && contains(title, 'director'))) return 0;
        // Named programs can have a plain job title even when the words
        // "morning show" or "TV show" never appear in the posting.
        if (terms.includes('producer') && contains(title, 'producer') && terms.includes('show') &&
            terms.every(term => ['producer', 'show', 'morning', 'television'].includes(term))) {
            if (/\b(?:today|cbs mornings|fox friends)\b/.test(title)) return 4;
            if (terms.includes('morning')) {
                const line = postingNotes(opp).lines.find(item => !employerIntro.test(item) && /\b(?:produce|lead|run|join|work on)\b.{0,50}\bmorning show\b/i.test(item));
                if (line) searchExcerpts.set(opp, shortExcerpt(line, 'morning show'));
                return line ? 2 : 0;
            }
            if (terms.includes('television') && /\bdateline\b/.test(title)) return 4;
            if (terms.includes('television') && /\bshows?\b/.test(title) &&
                /\btelevision (?:programs?|programming|series)\b|\bdevelop content for television\b/i.test(listingDescription(opp))) return 3;
        }
        if (terms.every(term => contains(title, term))) return 4;
        if (terms.includes('producer') && (terms.includes('video') || terms.includes('audio')) &&
            /\bgames?\b/.test(title) && !terms.some(term => /^games?$/.test(term))) return 0;
        // Searching for a role should find the person being hired. "Work
        // with producers" is useful context, but isn't a producer opening.
        const missing = terms.filter(term => !contains(metadata, term));
        const roles = terms.filter(term => roleNames.includes(term));
        const roleInBody = roles.find(term => !contains(title, term));
        // A reader can ask for collaboration as a duty. Match the whole phrase
        // without turning an adjacent colleague's title into the advertised job.
        if (roles.length && /^(?:work|partner|collaborate) with (?:the |a |an )?/.test(query)) {
            const line = postingLines(opp).find(item => !employerIntro.test(item) && contains(searchText(item), query));
            if (!line) return 0;
            searchExcerpts.set(opp, shortExcerpt(line, query));
            return 2;
        }
        // A role that the applicant manages or reports to is not this opening.
        const qualified = query.match(/\b(executive|associate|assistant|senior|line|supervising|managing|field|booking|segment|creative)(?: (?:video|audio|podcast|television|digital|social)){0,2} (producer|editor|director)\b/) ||
            query.match(/\b(coordinating|executive|senior)(?: (?:video|audio|podcast|television|digital|social|news|sports|broadcast)){0,2} (producer)\b/);
        // "Senior Staff Editor" satisfies "senior editor" even when the
        // employer inserts another word in the title.
        if (qualified && (!contains(title, qualified[1]) || !contains(title, qualified[2]))) {
            const line = qualifiedRole(opp, qualified[1] + ' ' + qualified[2]);
            if (!line || missing.some(term => !contains(searchText(line), term))) return 0;
            searchExcerpts.set(opp, shortExcerpt(line, qualified[0]));
            return 2;
        }
        // A producer who edits video is relevant even without "editor" in
        // the title. Keep the existing distinction between work and a colleague.
        const format = terms.includes('video') ? 'video' : terms.includes('audio') ? 'audio' : '';
        if (terms.includes('editor') && terms.includes('sound') && terms.length === 2) {
            const evidence = mediaAssignment(opp, 'sound', true);
            if (!evidence) return 0;
            searchExcerpts.set(opp, evidence.excerpt);
            return evidence.rank;
        }
        if (format && terms.includes('editor') && missing.length &&
            missing.every(term => [format, 'editor', 'podcast'].includes(term))) {
            if (roles.includes('producer') && !contains(title, 'producer')) return 0;
            if (contains(title, format) && contains(title, 'editor')) return 5;
            const evidence = mediaAssignment(opp, format, true);
            if (evidence) {
                searchExcerpts.set(opp, evidence.excerpt);
                return evidence.rank;
            }
            return format === 'video' ? videoEditingRank(opp) : 0;
        }
        if (roleInBody) {
            const remaining = roles.includes('producer') && contains(title, 'producer')
                ? missing.filter(term => term !== 'podcast') : missing;
            return advertisedRoleRank(opp, roleInBody, roles, remaining);
        }
        // A tech-forward employer or a preferred skill is not a tech podcast.
        if (roles.length && terms.includes('podcast') && terms.some(term => term === 'tech' || term === 'technology') &&
            missing.every(term => ['podcast', 'tech', 'technology', 'video', 'audio', 'daily', 'news', 'show'].includes(term))) {
            const raw = searchText(listingDescription(opp));
            const line = raw.match(/\b(?:daily )?(?:tech|technology)(?: news)? podcast\b/)?.[0];
            if (!line && /\b(?:tech|technology) content\b.{0,60}\bsubject matter\b/.test(raw) &&
                !missing.some(term => !['tech', 'technology', 'podcast'].includes(term))) return 2;
            if (!line || terms.includes('daily') && !contains(line, 'daily') || terms.includes('news') && !contains(line, 'news')) return 0;
            if (missing.includes('video') || missing.includes('audio')) return 0;
            return 3;
        }
        if (roles.length && terms.includes('podcast') && terms.some(term => term === 'daily' || term === 'weekly')) {
            const subject = missing.filter(term => term !== 'podcast' && term !== 'show');
            const format = searchText(listingDescription(opp)).match(/\b(?:daily|weekly) (?:[a-z]+ ){0,4}podcast\b/g);
            return format?.some(name => subject.every(term => contains(name, term))) ? 3 : 0;
        }
        if (roles.includes('producer') && terms.includes('podcast') && missing.includes('news') &&
            missing.every(term => ['news', 'podcast', 'video', 'audio'].includes(term))) {
            const raw = searchText(listingDescription(opp));
            if (/\bnews podcast\b/.test(raw) && !missing.includes('video') && !missing.includes('audio')) return 3;
            if (/\bnews\b.{0,90}\bsubject matter\b/.test(raw) && !missing.includes('video') && !missing.includes('audio')) return 2;
            return 0;
        }
        if (!missing.length) return 3;
        if (roles.length && missing.every(term => term === 'podcast' || term === 'video') && /\bvodcasts?\b/i.test(opp.title || '')) return 3;
        if (roles.length && missing.includes('podcast') &&
            (missing.length === 1 || missing.length === 2 && missing.some(term => term === 'audio' || term === 'video'))) {
            const format = missing.find(term => term === 'audio' || term === 'video');
            const line = postingNotes(opp).lines.find(item => !employerIntro.test(item) &&
                (format ? /\b(?:video podcasts?|full[- ]length video|video podcast production|podcast and digital video|audio stories|audio production)\b/i.test(item) && contains(searchText(item), format)
                    : /\b(?:podcasts? (?:episodes?|production)|(?:hiring|seeking|looking for|edit|produce|develop|oversee)\b.{0,105}\bpodcasts?)\b/i.test(item)));
            if (line) {
                searchExcerpts.set(opp, shortExcerpt(line, format || 'podcast'));
                return /\bedit(?:s|ing)?\b.{0,45}\bpodcasts?\b/i.test(line) ? 4 : 3;
            }
        }
        if (roles.length && missing.length === 1 && missing[0] === 'television') {
            if (/\b(?:dateline|cbs mornings|fox friends|cnn vod|cnn visual investigations|wabc|today)\b/i.test(title)) return 3;
            const line = postingLines(opp).find(item => !employerIntro.test(item) &&
                !/\b(?:our brands|network includes|our company|our portfolio|entertainment services|NBA TV|tv series, films, games)\b/i.test(item) &&
                /\b(?:television (?:production|programming|audience|producer)|tv (?:producer|traffic producer|news producer)|(?:morning|broadcast) television|(?:cable|network) news (?:show|program)|(?:studio|live) broadcasts?|(?:fox news (?:media|channel) is (?:seeking|looking for|hiring))|on[- ]air segments?)\b/i.test(item) && !/\bradio\b/i.test(item));
            if (!line || /\bradio\b/i.test(listingDescription(opp).slice(0, 850)) && !/\b(?:tv|television)\b/i.test(line)) return 0;
            searchExcerpts.set(opp, shortExcerpt(line, 'television'));
            return 2;
        }
        const body = searchBody(opp);
        if (query === 'podcast production' && /\bproduction of (?:a |an |the |our )?podcast\b/.test(body)) return 2;
        if (contains(body, query) && !(roles.length && missing.length === 1 &&
            ['video', 'audio', 'photo'].includes(missing[0]))) {
            const excerpt = matchingExcerpt(opp, query, false);
            if (excerpt) searchExcerpts.set(opp, excerpt);
            return 2;
        }
        // Combine a skill with a company, role or location. Avoid matching
        // unrelated words scattered through a long employer description.
        if (missing.length > 1) {
            // A named team or subject can appear only in the posting. Keep
            // its words together and require the role in the actual title.
            const phrase = missing.join(' ');
            if (!roles.length || !contains(query, phrase) || !contains(body, phrase)) return 0;
            const excerpt = matchingExcerpt(opp, phrase, false);
            if (!excerpt) return 0;
            // A channel's ratings say little about the producer's work. Keep
            // the original phrase for ranking and display a role-specific line.
            const assignment = phrase === 'television news' && /\b(?:most watched|number one) television news channel\b/i.test(excerpt)
                ? postingNotes(opp).lines.find(line => !employerIntro.test(line) && !categoryIntro.test(line) &&
                    /\b(?:compelling television|television production experience)\b/i.test(line))
                : null;
            searchExcerpts.set(opp, assignment ? shortExcerpt(assignment, 'television') : excerpt);
            // A team name is stronger evidence than a passing mention of
            // the subject elsewhere in the employer's description.
            const context = searchText(excerpt);
            return ['team', 'desk', 'department'].some(label => contains(context, phrase + ' ' + label)) ? 3 : 1;
        }
        if (!contains(body, missing[0]) && !(missing[0] === 'video' && roles.length && contains(body, 'videos'))) return 0;
        const requireDuty = terms.length > 1 && ['video', 'audio', 'photo'].includes(missing[0])
            && terms.some(term => ['editor', 'producer', 'director', 'journalist'].includes(term) && contains(title, term));
        if (terms.length > 1 && ['video', 'audio', 'sound'].includes(missing[0]) &&
            roles.some(role => contains(title, role))) {
            const evidence = mediaAssignment(opp, missing[0], roles.includes('editor'));
            if (evidence) {
                searchExcerpts.set(opp, evidence.excerpt);
                return evidence.rank;
            }
            if (missing[0] === 'sound') return 0;
        }
        const excerpt = matchingExcerpt(opp, missing[0], requireDuty);
        if (requireDuty && (!excerpt || /^(?:experience with )?video editing (?:preferred|a plus)/i.test(excerpt))) return 0;
        if (excerpt) searchExcerpts.set(opp, excerpt);
        return 1;
    }

    function getFilteredListings({ ignoreScore = false, ignorePayFilter = false, sort = state.sort } = {}) {
        if (state.sharedId) return state.sharedJob ? [state.sharedJob] : [];
        const listings = availableListings();
        const query = searchIntent(state.search, listings);
        // A typed threshold or period is more specific. Never relax it to any amount.
        if (state.statusFilter === 'all' && state.payListed && !ignorePayFilter && !query.pay) {
            query.pay = { listed: 'pay' };
        }
        const ranks = new Map();
        const tracked = state[currentStatusFilter().store];
        const matches = listings.filter(function(opp) {
            if (state.statusFilter === 'all' && (state.passedIds.has(opp.id) || !inBrowseWindow(opp))) return false;
            if (state.statusFilter === 'all' && state.locationScope === 'remote' && opp.is_remote !== true) return false;
            if (tracked && !tracked.has(opp.id)) return false;
            if (!ignoreScore && state.statusFilter === 'all' && state.minScore && Math.round(opp.score ?? -1) < state.minScore) return false;
            if (!matchesCategory(opp, state.category)) return false;
            const rank = searchRank(opp, query);
            if (rank) ranks.set(opp, rank);
            return rank > 0;
        });
        if (state.search.trim() && sort === 'recommended') {
            if (query.recent) return sortListings(matches, query.recent.sort);
            return matches.sort((a, b) => ranks.get(b) - ranks.get(a));
        }
        return sortListings(matches, sort, query);
    }

    function browsingIsFiltered() {
        return state.category !== 'all' || Boolean(state.search.trim()) ||
            (state.statusFilter === 'all' && (state.minScore > 0 || state.locationScope === 'remote' || state.includeOlder || state.payListed));
    }

    // Exact producer searches from jobs/employers/. No search data goes into the link.
    const producerBoards = [
        ["Dow Jones","https://dowjones.wd1.myworkdayjobs.com/Dow_Jones_Career?q=producer"],
        ["New York Post","https://dowjones.wd1.myworkdayjobs.com/New_York_Post_Careers?q=producer"],
        ["The New York Times","https://job-boards.greenhouse.io/thenewyorktimes?keyword=producer"],
        ["ProPublica","https://job-boards.greenhouse.io/propublica?keyword=producer"],
        ["Semafor","https://job-boards.greenhouse.io/semafor?keyword=producer"],
        ["The Washington Post","https://washpost.wd5.myworkdayjobs.com/washingtonpostcareers?q=producer"],
        ["FOX","https://www.foxcareers.com/Search/SearchResults?keyword=producer"],
        ["Hearst","https://job-boards.greenhouse.io/hearst?keyword=producer"],
        ["NBCUniversal","https://careers.smartrecruiters.com/NBCUniversal3?search=producer"],
        ["Nexstar","https://nexstar.wd5.myworkdayjobs.com/nexstar?q=producer"],
        ["Paramount / CBS","https://careers.paramount.com/search/?q=producer"],
        ["TelevisaUnivision","https://univision.wd1.myworkdayjobs.com/External?q=producer"],
        ["Disney","https://join.disneycareers.com/global/en/search-results?keywords=producer"],
        ["Sony Pictures","https://www.sonypicturesjobs.com/search-jobs?k=producer"],
        ["Warner Bros. Discovery","https://careers.wbd.com/global/en/search-results?keywords=producer"],
        ["The Atlantic","https://atlanticmedia.wd1.myworkdayjobs.com/Careers?q=producer"],
        ["People Inc.","https://meredith.wd5.myworkdayjobs.com/EXT?q=producer"],
        ["iHeartMedia","https://iheartmedia.wd5.myworkdayjobs.com/External_iHM?q=producer"],
        ["NPR","https://job-boards.greenhouse.io/nationalpublicradioinc?keyword=producer"],
        ["MLB Network","https://job-boards.greenhouse.io/mlbnetwork?keyword=producer"],
        ["NBA","https://careers.nba.com/search-results?keywords=producer"],
    ];

    function producerBoardForEmptySearch(state) {
        if (state.statusFilter !== 'all' || state.sharedId || state.locationScope !== 'extended' ||
            state.minScore || state.payListed || (!state.includeOlder && state.olderJobs?.length !== 0) ||
            (state.category !== 'all' && state.category !== 'producer')) return null;
        if (typeof state.search !== 'string' || state.search.length > 128 || /[^\x20-\x7e]/.test(state.search)) return null;
        const query = state.search.trim().toLowerCase().replace(/ +/g, ' ');
        const role = query.match(/^producers?(?: jobs)? at (.+)$/) || query.match(/^(.+) producers?(?: jobs)?$/);
        if (!role && state.category !== 'producer') return null;
        const bare = role?.[1] || query.match(/^jobs at (.+)$/)?.[1] || query.replace(/ jobs$/, '');
        const name = bare.replace(/^ny /, 'new york ');
        const aliases = new Map([
            ['nyt', 'the new york times'], ['nytimes', 'the new york times'],
            ['wapo', 'the washington post'], ['wbd', 'warner bros. discovery'],
            ['nbc', 'nbcuniversal'], ['nbcu', 'nbcuniversal'],
        ]);
        const target = aliases.get(name) || name;
        return producerBoards.find(([label]) => {
            const company = label.toLowerCase();
            return company === target || company.replace(/\./g, '') === target ||
                company.replace(/^the /, '') === target ||
                target === 'the ' + company || (company.includes(' / ') && company.split(' / ').includes(target));
        }) || null;
    }

    function getEmptyStateCopy() {
        var status = state.statusFilter;
        var authed = isAuthenticated();

        if (loadingListings) return { title: state.sharedId ? 'Loading job…' : 'Loading jobs…', body: '' };
        if (loadingGuestHistory) return { title: 'Loading tracked jobs…', body: '' };
        if (loadingMoreJobs()) {
            return { title: 'Loading more jobs…', body: '' };
        }
        if (listingLoadFailed || guestHistoryIncomplete || failedAdditionalResults().length) {
            return {
                title: 'Results could not load.',
                body: 'Select Retry to load the missing jobs.',
                employerSearch: listingLoadFailed && status === 'all' && !state.sharedId,
            };
        }
        if (state.sharedId) {
            if (state.sharedLinkIssue?.id === state.sharedId && !state.sharedJob) {
                return { title: state.sharedLinkIssue.proof.replacement ? 'The employer reposted this job.' :
                    'The employer’s application link is unavailable.', body: '' };
            }
            if (state.sharedJob === undefined) return { title: 'This job is no longer on the board.', body: '' };
            return { title: state.sharedId === 'invalid' ? 'This job link is invalid.' : 'This job is no longer available.', body: '' };
        }
        if (status === 'all' && state.minScore > 0) {
            const possible = getFilteredListings({ ignoreScore: true }).length;
            if (possible) {
                const count = fmtInteger(possible) + (possible === 1 ? ' job' : ' jobs');
                return { title: 'No jobs reach this score.', body: 'Show all scores to see ' + count + ' matching your other filters.' };
            }
        }
        const intent = status === 'all' && state.search.trim() ? searchIntent(state.search) : null;
        if (status === 'all' && state.payListed && !intent?.pay) {
            const possible = getFilteredListings({ ignorePayFilter: true }).length;
            if (possible) return { title: 'No matches with listed pay.', body: '', withoutPay: possible };
        }
        const scheduleHint = intent?.office ? 'Only jobs with a stated office schedule match.' :
            intent?.conditions.some(term => shiftExclusions.includes(term)) ? 'A job needs a stated schedule to match.' : '';
        if (status === 'all' && state.search.trim() && state.locationScope !== 'extended') {
            if (wantsRemoteScope(intent)) return { title: 'No matches in the NYC area.', body: scheduleHint, expandRemote: true };
            const place = state.locationScope === 'local' ? 'the NYC area' : 'remote jobs';
            return { title: 'No matches for ' + place + '.', body: scheduleHint, expandSearch: true,
                includeRemote: state.locationScope === 'local' && intent?.cityOrRemote && intent.city === 'new york' };
        }
        if (status === 'all' && state.locationScope === 'extended' && !state.includeOlder &&
            (state.search.trim() || state.category !== 'all' || state.payListed) && state.olderJobs?.length !== 0) {
            return { title: 'No recent matches.', body: scheduleHint, expandOlder: true };
        }
        if (browsingIsFiltered()) {
            const board = producerBoardForEmptySearch(state);
            if (board) return { title: 'No jobs match these filters.', body: '', producerBoard: board };
            return { title: 'No jobs match these filters.', body: scheduleHint || 'Try another search or reset the filters.' };
        }
        if (status === 'saved') {
            return authed
                ? { title: 'No saved jobs yet.', body: 'Saved listings will collect here.' }
                : { title: 'No jobs saved on this device.', body: 'Open a job and select Save. Sign in to keep jobs across devices.' };
        }

        if (status === 'applied') {
            return authed
                ? { title: 'No applied jobs yet.', body: 'Jobs marked Applied will collect here.' }
                : { title: 'No applications on this device.', body: 'Mark jobs as applied to track them here.' };
        }

        if (status === 'passed') {
            return { title: 'No passed jobs yet.', body: 'Jobs you pass on appear here. Select Restore to see them again.' };
        }

        return {
            title: 'No jobs to show right now.',
            body: 'Check back for new listings.',
            employerSearch: true,
        };
    }

    function clearListingList() {
        if (!els.companyList) return;
        Array.from(els.companyList.children).forEach(function(child) {
            if (child.id !== 'skeleton-list') child.remove();
        });
    }

    function clearMobileFeed() {
        var feed = document.getElementById('m-feed');
        if (feed) feed.innerHTML = '';
    }

    function wantsRemoteScope(intent = searchIntent(state.search)) {
        return state.locationScope === 'local' && intent?.conditions.includes('remote');
    }

    // Keep employer selections within the searches they answer. Retire
    // their links even if the visitor leaves the tab open.
    const producerSelections = [
        { path: 'under-100k', label: 'Under $100k' },
        { path: 'local-producers', label: 'Local jobs', checked: '2026-12-28T22:17:49Z' },
        { path: 'producer-openings', label: 'Employer picks', checked: '2026-12-29T04:57:09Z' },
    ];
    const producerComparisons = [
        {
            path: 'video-journalism', label: 'Video journalism', checked: '2026-12-28T22:52:17Z',
            search: /^(?:video (?:news )?producers?|video journalism|video journalists?)$/i,
        },
        {
            path: 'producer-schedules', label: 'Compare shifts', checked: '2026-12-28T18:13:11Z',
            search: /^(?:(?:broadcast (?:news )?|news )producers?|producer (?:schedules?|shifts?))$/i,
        },
    ];
    let selectionTimer;

    function updateSelectionLinks() {
        clearTimeout(selectionTimer);
        const now = Date.now();
        let next = Infinity;
        for (const link of document.querySelectorAll('[data-selection-checked]')) {
            const start = Date.parse(link.dataset.selectionChecked);
            const end = start + 48 * 60 * 60 * 1000;
            link.hidden = !(start <= now && now < end);
            if (now < start) next = Math.min(next, start);
            else if (now < end) next = Math.min(next, end);
        }
        if (Number.isFinite(next)) selectionTimer = setTimeout(updateSelectionLinks, Math.min(2147483647, next - now));
    }

    function producerSelectionLink(selection, label = selection.label) {
        const link = document.createElement('a');
        link.className = 'pp-browse-all pp-selection';
        link.href = '/jobs/' + selection.path + '/';
        if (selection.checked) link.dataset.selectionChecked = selection.checked;
        link.textContent = label;
        link.addEventListener('click', event => {
            updateSelectionLinks();
            if (link.hidden) event.preventDefault();
        });
        return link;
    }

    function addProducerComparison(container) {
        if (state.locationScope !== 'extended' || state.category !== 'all' ||
            state.minScore || state.includeOlder || state.payListed || state.sort !== 'recommended') return;
        const query = state.search.trim().replace(/\s+/g, ' ');
        const comparison = producerComparisons.find(item => item.search.test(query));
        if (!comparison) return;
        container.appendChild(producerSelectionLink(comparison));
        updateSelectionLinks();
    }

    function addSearchAction(container, copy) {
        // Keep this route independent of the feed. Never forward search or personal state.
        if (copy.producerBoard) {
            const [employer, href] = copy.producerBoard;
            const link = document.createElement('a');
            link.className = 'pp-browse-all';
            link.href = href;
            link.rel = 'external noreferrer';
            link.referrerPolicy = 'no-referrer';
            link.textContent = 'Search ' + employer + ' for producer jobs';
            container.appendChild(link);
            return;
        }
        if (copy.employerSearch) {
            const link = document.createElement('a');
            link.className = 'pp-browse-all';
            link.href = '/jobs/employers/';
            link.rel = 'noreferrer';
            link.textContent = 'Search employer sites for producer jobs';
            container.appendChild(link);
            return;
        }
        if (copy.withoutPay) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'pp-browse-all pp-search-without-pay';
            const count = fmtInteger(copy.withoutPay) + (copy.withoutPay === 1 ? ' job' : ' jobs');
            button.textContent = 'Show ' + count + ' without listed pay';
            button.addEventListener('click', () => {
                toggleListedPay();
                focusListing();
            });
            container.appendChild(button);
            return;
        }
        if (state.statusFilter === 'all' && state.locationScope === 'extended' && !state.sharedId &&
            !state.minScore && !loadingListings && !loadingMoreJobs() && !listingLoadFailed && !failedAdditionalResults().length) {
            const pay = state.search.trim() && paySearch(state.search);
            const producer = (state.category === 'producer' && !pay?.query) ||
                (state.category === 'all' && /^producers?$/i.test(pay?.query || ''));
            if (producer && pay?.under && pay.unit === 'yr' && pay.amount === 100000 &&
                !state.includeOlder && state.sort === 'recommended') {
                container.appendChild(producerSelectionLink(producerSelections[0], 'See producer jobs under $100k'));
                updateSelectionLinks();
            }
            if (!pay) addProducerComparison(container);
        }
        if (!copy.expandSearch && !copy.expandOlder && !copy.expandRemote) return;
        const button = document.createElement('button');
        button.className = 'pp-browse-all ' + (copy.expandOlder ? 'pp-search-older' :
            copy.expandRemote ? 'pp-search-remote' : 'pp-search-everywhere');
        button.type = 'button';
        button.textContent = copy.expandOlder ? 'Include older posts' :
            copy.expandRemote ? 'Remote only' : copy.includeRemote ? 'Add remote jobs' : 'Search all locations';
        button.addEventListener('click', () => {
            if (copy.expandOlder) toggleOlderPosts();
            else changeLocationScope(copy.expandRemote ? 'remote' : 'extended');
            focusListing();
        });
        container.appendChild(button);
    }

    const searchPreviews = new Map([
        ['?category=producer', { path: 'nyc-producers', title: 'Producer jobs in the NYC area' }],
        ['?category=news', { path: 'nyc-news', title: 'News jobs in the NYC area' }],
        ['?category=podcast', { path: 'nyc-podcasts', title: 'Podcast jobs in the NYC area' }],
        ['?category=video', { path: 'nyc-video', title: 'Video jobs in the NYC area' }],
        ['?category=social', { path: 'nyc-social', title: 'Social media jobs in the NYC area' }],
        ['?locations=remote', { path: 'remote', title: 'Remote media jobs' }],
        ['?category=producer&locations=extended', { path: 'producers', title: 'Producer jobs across all locations' }],
        ['?category=producer&locations=remote', { path: 'remote-producers', title: 'Remote producer jobs' }],
        ['?category=podcast&locations=extended', { path: 'podcasts', title: 'Podcast jobs across all locations' }],
        ['?locations=extended', { path: 'all-locations', title: 'Media jobs across all locations' }],
        ['?q=sports+producer&locations=extended', { path: 'sports-producers', title: 'Sports producer jobs' }],
        ['?q=broadcast+news+producer&locations=extended', { path: 'broadcast-producers', title: 'Broadcast news producer jobs', mobileLabel: 'Broadcast news' }],
        ['?q=radio+producer&locations=extended', { path: 'radio-producers', title: 'Radio producer jobs' }],
        ['?q=podcast+producer&locations=extended', { path: 'podcast-producers', title: 'Podcast producer jobs' }],
        ['?q=video+producer&locations=extended', { path: 'video-producers', title: 'Video producer jobs' }],
        ['?q=producer+who+can+shoot+and+edit&locations=extended&older=1', { path: 'shoot-and-edit', title: 'Producers who shoot and edit', mobileLabel: 'Shoot and edit' }],
        ['?q=producer+who+can+line+produce&locations=extended&older=1', { path: 'line-producing', title: 'Line producing jobs', mobileLabel: 'Line produce' }],
        ['?q=live+events+producer&locations=extended', { path: 'event-producers', title: 'Live event producer jobs' }],
        ['?q=senior+producer&locations=extended', { path: 'senior-producers', title: 'Senior producer jobs' }],
        ['?q=executive+producer&locations=extended', { path: 'executive-producers', title: 'Executive producer jobs' }],
        ['?q=union+producer&locations=extended', { path: 'union-producers', title: 'Union producer jobs' }],
        ['?q=fixed+term+producer&locations=extended', { path: 'fixed-term-producers', title: 'Fixed-term producer jobs' }],
        ['?q=temporary+producer&locations=extended', { path: 'temporary-producers', title: 'Temporary producer jobs' }],
        ['?q=producer+%24120k&locations=extended', { path: 'producers-120k', title: 'Producer jobs starting at $120,000 a year' }],
    ]);

    function hasPublicPreview(opp) {
        return Number.isSafeInteger(opp.id) && opp.id > 0 && opp.id <= 2147483647 &&
            !outsideFeed(opp) && opp.is_active === true && ['pass', 'exception'].includes(opp.filter_status);
    }

    function shareableJob(opp) {
        const now = Date.now();
        return hasPublicPreview(opp) &&
            (!opp.closing_at || listingTimestamp(opp.closing_at) > now) &&
            (!opp.closing_date || opp.closing_date >= new Date(now).toISOString().slice(0, 10));
    }

    let reviewSavedDeadlines = null;

    function shareSavedJobs(jobs) {
        if (jobs.length < 2) return;
        const dialog = $id('share-jobs');
        const choices = $id('share-choices');
        const status = $id('share-count');
        const send = $id('share-submit');
        const one = $id('share-one');
        const fallback = $id('share-copy');
        const account = activeAccount;
        const selected = new Set();
        const labels = jobs.map(sharedJobLabel);
        const seen = new Set();
        const repeated = new Set();
        for (const label of labels) {
            if (seen.has(label)) repeated.add(label);
            seen.add(label);
        }
        const rows = jobs.map((job, i) => {
            const label = document.createElement('label');
            const input = document.createElement('input');
            input.type = 'checkbox';
            const text = document.createElement('span');
            const details = [];
            if (repeated.has(labels[i])) {
                const pay = cardPay(job);
                details.push(cardLocation(job, true).place, publicWorkdayReference(job));
                if (!/^(?:pay|salary) not listed\.?$/i.test(pay)) details.push(pay);
            }
            const name = [labels[i], ...details].filter(Boolean).join(' · ');
            text.textContent = [name, closingLabel(job)].filter(Boolean).join(' · ');
            label.appendChild(input);
            label.appendChild(text);
            input.addEventListener('change', () => {
                if (input.checked) selected.add(i);
                else selected.delete(i);
                update();
            });
            return { label, input, job, text, name, closed: false };
        });
        let busy = false;
        function update() {
            for (const { input, closed } of rows) input.disabled = closed || selected.size === 5 && !input.checked;
            send.disabled = selected.size < 2 || busy;
            one.hidden = selected.size < 2 || location.origin !== 'https://producer-producer.com';
            one.disabled = send.disabled;
            status.textContent = selected.size + ' selected';
            fallback.hidden = true;
            fallback.value = '';
        }
        const reviewDeadlines = () => {
            if (busy || !dialog.open) return;
            let changed = 0;
            let move = false;
            rows.forEach((row, i) => {
                if (row.closed || !deadlinePassed(confirmedCutoffs(row.job))) return;
                row.closed = true;
                changed++;
                move ||= document.activeElement === row.input;
                selected.delete(i);
                row.input.checked = false;
                row.text.textContent = row.name + ' · Deadline passed';
            });
            if (!changed) return;
            update();
            status.textContent += changed === 1 ? ' · One deadline passed' : ' · ' + changed + ' deadlines passed';
            if (move) (rows.find(row => !row.input.disabled)?.input || dialog.querySelector('.settings-close'))?.focus();
        };
        reviewSavedDeadlines = reviewDeadlines;
        choices.replaceChildren(...rows.map(row => row.label));
        send.textContent = navigator.share ? 'Share each job' : 'Copy links';
        one.textContent = navigator.share ? 'Share one link' : 'Copy one link';
        update();
        const close = () => {
            if (reviewSavedDeadlines === reviewDeadlines) reviewSavedDeadlines = null;
            choices.replaceChildren();
            selected.clear();
            fallback.value = '';
            send.onclick = one.onclick = null;
            // Another tab can replace the launcher while the picker is open.
            if (account === activeAccount && state.statusFilter === 'saved' &&
                (document.activeElement === document.body || dialog.contains(document.activeElement))) {
                const replacement = document.querySelector('.pp-share-saved') ||
                    $id(state.isMobile ? 'm-status-tabs' : 'status-chips')?.querySelector('[data-status="saved"]');
                replacement?.focus();
            }
        };
        dialog.addEventListener('close', close, { once: true });
        const share = async (event) => {
            if (busy || selected.size < 2 || selected.size > 5 || !dialog.open) return;
            if (account !== activeAccount || state.statusFilter !== 'saved') return dialog.close();
            const selectedRows = [...selected].map(i => rows[i]);
            if (selectedRows.some(row => !state.savedIds.has(row.job.id) || !shareableJob(row.job))) {
                status.textContent = 'Refresh your list and try again.';
                return;
            }
            const single = event.currentTarget === one;
            const data = { title: selected.size + ' jobs · Producer-Producer' };
            const summaries = selectedRows.map(row => shareContext(row.job, true));
            if (single) {
                data.url = location.origin + '/jobs/shortlist/#jobs=' + selectedRows.map(row => row.job.id).join(',');
                data.text = summaries.join('\n');
            } else {
                data.text = selectedRows.map((row, index) =>
                    summaries[index] + '\n' + publicJobUrl(row.job).href
                ).join('\n\n');
            }
            const text = data.url || data.text;
            busy = true;
            send.disabled = one.disabled = true;
            try {
                if (navigator.share && navigator.canShare?.(data) !== false) {
                    try {
                        await navigator.share(data);
                        if (send.onclick === share && dialog.open) dialog.close();
                        return;
                    } catch (error) {
                        if (error.name === 'AbortError') return;
                    }
                }
                if (send.onclick !== share || !dialog.open || account !== activeAccount) return;
                if (selectedRows.some(row => !shareableJob(row.job))) {
                    status.textContent = 'Refresh your list and try again.';
                    return;
                }
                try {
                    await navigator.clipboard.writeText(text);
                    if (send.onclick === share) status.textContent = single ? 'Link copied' : 'Links copied';
                } catch {
                    if (send.onclick !== share) return;
                    fallback.hidden = false;
                    fallback.value = text;
                    fallback.dataset.owner = single ? 'share-one' : 'share-submit';
                    fallback.setAttribute('aria-label', single ? 'Select and copy shortlist link' : 'Select and copy job links');
                    fallback.focus();
                    fallback.select();
                }
            } finally {
                busy = false;
                if (send.onclick === share) {
                    send.disabled = one.disabled = selected.size < 2;
                    reviewDeadlines();
                }
            }
        };
        send.onclick = one.onclick = share;
        dialog.showModal();
        rows[0].input.focus();
    }

    function addMobileCriteria(row, pay) {
        const add = (label, action) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'pp-active-filter';
            button.textContent = label + ' ×';
            button.setAttribute('aria-label', 'Remove filter: ' + label);
            button.addEventListener('click', () => {
                action();
                $id('show-filters')?.focus({ preventScroll: true });
            });
            row.appendChild(button);
        };
        // On phones, put the active date beside the other removable filters.
        if (state.search === briefQuery) add('Last 7 days', toggleBriefDate);
        if (state.category !== 'all') add(CATEGORY_LABELS[state.category], () => setCategory('all'));
        if (state.minScore) add('Score ' + state.minScore + '+', () => commitMinScore(0));
        if (state.payListed && !pay) add('Pay listed', toggleListedPay);
        if (state.includeOlder) add('Older posts', toggleOlderPosts);
    }

    function updateSearchLink(filtered) {
        const count = filtered.length;
        const container = state.isMobile ? $id('m-feed') : $id('status-filter-group');
        document.querySelector('.pp-search-link + .pp-manual-share')?.remove();
        document.querySelector('.pp-search-link')?.remove();
        document.querySelector('.pp-search-options')?.remove();
        document.querySelector('.pp-share-saved')?.remove();
        if (container && !state.sharedId && state.statusFilter === 'saved' &&
            !loadingListings && !loadingGuestHistory && !listingLoadFailed && !guestHistoryIncomplete) {
            let eligible = 0;
            for (const job of filtered) {
                if (!shareableJob(job) || ++eligible < 2) continue;
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'pp-browse-all pp-share-saved';
                button.setAttribute('aria-haspopup', 'dialog');
                button.textContent = 'Share jobs';
                button.addEventListener('click', () => shareSavedJobs(filtered.filter(shareableJob)));
                container.appendChild(button);
                break;
            }
            return;
        }
        if (!container || state.sharedId || state.statusFilter !== 'all' ||
            loadingListings || loadingMoreJobs() || listingLoadFailed || failedAdditionalResults().length) return;
        if (!browsingIsFiltered() && state.locationScope === 'local' && state.sort === 'recommended') return;

        const options = document.createElement('div');
        options.className = 'pp-search-options';
        const pay = paySearch(officeSearch(state.search)?.query ?? state.search);
        if (state.isMobile) addMobileCriteria(options, pay);
        if (pay) appendDataCell(options, 'pp-pay-filter', pay.label);
        if (!count) {
            if (options.childElementCount) container.appendChild(options);
            return;
        }

        const url = new URL('/', window.location.origin);
        setBrowseParams(url);
        // Use a dedicated preview only when it reproduces every public filter.
        // Typed searches and custom combinations keep their original query.
        const preview = url.origin === 'https://producer-producer.com' && searchPreviews.get(url.search);
        if (preview) url.href = url.origin + '/jobs/' + preview.path + '/';
        const scope = { local: 'NYC area jobs', remote: 'Remote jobs', extended: 'Jobs in all locations' };
        const query = (pay?.query ?? state.search).trim();
        const category = state.category !== 'all' ? CATEGORY_LABELS[state.category] : '';
        const text = [
            scope[state.locationScope],
            category && category.toLowerCase() !== query.toLowerCase() ? category : '',
            query && '“' + query + '”',
            pay?.label || (state.payListed && 'Pay listed'),
            state.minScore && state.minScore + '+ match score',
            state.includeOlder && 'Includes older posts',
        ].filter(Boolean).join(' · ');
        const searchTitle = preview?.title || [category, scope[state.locationScope]].filter(Boolean).join(' · ');
        const share = shareLink(url, 'search', text, '', searchTitle);
        if (state.locationScope === 'local' && state.search) {
            const intent = searchIntent(state.search);
            if (intent.cityOrRemote) {
                addSearchAction(options, { expandSearch: true, includeRemote: intent.city === 'new york' });
            } else if (wantsRemoteScope(intent)) addSearchAction(options, { expandRemote: true });
        }
        if (!pay) addProducerComparison(options);
        // A mobile search link can arrive after the first group of jobs.
        const control = options.childElementCount ? options : share;
        if (control === options) options.appendChild(share);
        if (state.isMobile) container.prepend(control);
        else container.appendChild(control);
    }

    function relatedSearch(job) {
        if (!job?.title || !hasPublicPreview(job) || !/\bproducer\b/i.test(job.title)) return null;
        const title = job.title.trim();
        if (/\bfixed[ -]term\b/i.test(title)) return ['Fixed-term producers', 'fixed term producer'];
        if (job.is_remote === true) return ['Remote producers', ''];
        const role = title.match(/\b(senior|executive) producer\b/i)?.[1]?.toLowerCase();
        if (role) return [role[0].toUpperCase() + role.slice(1) + ' producers', role + ' producer'];
        return null;
    }

    function appendPostingChange(body, receipt) {
        appendDataCell(body, 'pp-closed-note', receipt.replacement
            ? 'The employer reposted this job. Your history stays with the original.'
            : 'The employer link was unavailable when we checked. Your history is still here.');
        addCurrentPosting(body, receipt);
    }

    // Always check the replacement as a normal shared job. Never silently
    // transfer a producer's save, application history or notes to another ID.
    function addCurrentPosting(container, receipt) {
        if (!Number.isSafeInteger(receipt?.replacement) || receipt.replacement < 1) return;
        const link = document.createElement('a');
        link.className = 'pp-current-posting';
        link.href = '/?job=' + receipt.replacement;
        link.textContent = 'View ' + receipt.currentTitle;
        container.appendChild(link);
    }

    function addBrowseAllButton(container) {
        if (!state.sharedId) return;
        const button = document.createElement('button');
        button.className = 'pp-browse-all';
        button.type = 'button';
        const closed = Number.isSafeInteger(state.sharedId) && !state.sharedJob && !loadingListings && !listingLoadFailed;
        button.textContent = closed ? '← Browse all locations' : '← Browse all jobs';
        button.addEventListener('click', () => {
            resetBrowseFilters(closed ? 'extended' : 'local');
            $id(state.isMobile ? 'mobile-browse' : 'desktop-browse')
                ?.querySelector('.listing-search')?.focus({ preventScroll: true });
        });
        if (closed && state.sharedLinkIssue?.id === state.sharedId) addCurrentPosting(container, state.sharedLinkIssue.proof);
        const related = relatedSearch(state.sharedJob);
        if (!related) return container.appendChild(button);
        const [label, query] = related;
        const search = document.createElement('a');
        const url = new URL('/', location.origin);
        if (query) {
            url.searchParams.set('q', query);
            url.searchParams.set('locations', 'extended');
        } else {
            url.searchParams.set('category', 'producer');
            url.searchParams.set('locations', 'remote');
        }
        // Older shared jobs can fall outside the recent results. A verified
        // repost may have a new publication date and an older first-seen date.
        const cutoff = Date.now() - 21 * 86400000;
        const job = state.sharedJob;
        const posted = listingTimestamp(job.posted_date);
        const edited = job.source === 'greenhouse' && listingTimestamp(job.source_updated_at) > posted;
        if (listingTimestamp(job.first_seen) < cutoff && (!Number.isFinite(posted) || posted < cutoff || edited)) {
            url.searchParams.set('older', '1');
        }
        const preview = searchPreviews.get(url.search);
        search.href = location.origin === 'https://producer-producer.com' && preview
            ? '/jobs/' + preview.path + '/' : url.href;
        search.className = 'pp-related-jobs';
        search.textContent = label;
        const nav = document.createElement('nav');
        nav.className = 'pp-related-nav';
        nav.setAttribute('aria-label', 'Browse jobs');
        nav.append(button, search);
        container.appendChild(nav);
    }

    let retainedDeadline = false;

    // Keep the job someone is reading in place. Remove just the expired
    // actions and use the same status as a freshly opened Saved posting.
    function closeReturnedPosting(wrap, job) {
        function clearActions(root, fallback) {
            const actions = [...root.querySelectorAll('.pp-action-link, .pp-job-link, .pp-manual-share, .m-overlay-apply')];
            const focused = actions.includes(document.activeElement);
            for (const action of actions) action.remove();
            if (focused) root.querySelector(fallback)?.focus({ preventScroll: true });
        }

        const card = wrap?.querySelector('.pp-card');
        if (card && !card.classList.contains('is-closed')) {
            card.classList.add('is-closed');
            card.querySelector('.pp-closing')?.remove();
            const label = card.querySelector('.pp-card-status');
            if (label) {
                label.hidden = false;
                label.textContent = 'Deadline passed';
            }
            clearActions(card, '.pp-card-toggle');
        }
        const viewer = $id('m-overlay');
        if (viewer?.open && viewer.dataset.opportunityId === String(job.id)) {
            const meta = viewer.querySelector('.m-overlay-meta');
            if (meta?.dataset.afterDeadline) meta.textContent = meta.dataset.afterDeadline;
            clearActions(viewer, '.m-overlay-back');
        }
    }

    let renderedAt = 0;

    // This return-only signal cannot override the application link guards.
    function trustedDeadline(kind, value) {
        if (typeof value !== 'string') return false;
        const whole = kind === 'day' ? value : value.slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(whole) || whole.startsWith('0000-')) return false;
        const day = listingTimestamp(whole);
        if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== whole) return false;
        if (kind === 'day') return true;
        const clock = /^T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/;
        return kind === 'instant' && clock.test(value.slice(10)) && Number.isFinite(listingTimestamp(value));
    }

    function confirmedCutoffs(job) {
        return {
            closing_at: trustedDeadline('instant', job.closing_at) ? job.closing_at : null,
            closing_date: trustedDeadline('day', job.closing_date) ? job.closing_date : null,
        };
    }

    function elapsedDeadline(job, before, now) {
        return Boolean(job.closing_at || job.closing_date) &&
            !deadlinePassed(job, before) && deadlinePassed(job, now);
    }

    function refreshReturnedTab() {
        if (document.hidden) return;
        reviewSavedDeadlines?.();
        if (!renderedAt || loadingListings || loadingGuestHistory) return;
        const now = Date.now();
        if (now <= renderedAt) return;
        const jobs = state.sharedId ? [state.sharedJob] : availableListings();
        const newlyClosed = new Set();
        const changed = jobs.filter(job => {
            if (!job || job.is_active === false) return false;
            if ((job.closing_at || job.closing_date) && elapsedDeadline(confirmedCutoffs(job), renderedAt, now)) {
                newlyClosed.add(job);
                return true;
            }
            const window = feedWindows.get(job);
            if (!window) return false;
            const crossed = time => renderedAt <= time && time < now;
            return crossed(window.end) || (state.statusFilter === 'all' && !state.includeOlder && crossed(window.recent));
        });
        if (!changed.length) return;
        const feed = state.isMobile ? $id('m-feed') : els.companyList;
        // Keep the user's place in an open description or dialog. Retire its
        // stale preview immediately, without removing a live employer link.
        if (document.querySelector('dialog[open], .pp-card-wrap.is-expanded')) {
            for (const job of changed) {
                const card = feed?.querySelector('[data-opportunity-id="' + job.id + '"]');
                if (newlyClosed.has(job)) {
                    closeReturnedPosting(card, job);
                } else {
                    const link = card?.querySelector('.pp-job-link');
                    if (link) disableUnavailableLink(link, job, true);
                }
            }
            if (newlyClosed.size && state.statusFilter === 'saved') {
                const launch = document.querySelector('.pp-share-saved');
                if (launch && getFilteredListings().filter(shareableJob).length < 2) {
                    if (document.activeElement === launch) {
                        $id(state.isMobile ? 'm-status-tabs' : 'status-chips')?.querySelector('[data-status="saved"]')?.focus();
                    }
                    launch.remove();
                }
            }
            retainedDeadline = newlyClosed.size > 0 && !state.sharedId;
            return;
        }
        retainedDeadline = false;
        const focus = document.activeElement?.closest('.pp-card-wrap')?.dataset.opportunityId;
        renderListings();
        if (state.statusFilter === 'all') renderFeaturedCompanies();
        if (focus) focusListing(focus);
    }

    // The final page can insert results ahead of the reader and replace
    // the loading caption with filters above the list. Measure before either.
    function readingPosition() {
        const feed = state.isMobile ? $id('m-feed') : els.companyList;
        const focused = document.activeElement?.closest('.pp-card-wrap');
        if (!feed) return;
        const focus = feed.contains(focused) ? document.activeElement : null;
        let active = focus || feed.querySelector('.pp-card-wrap.is-expanded');
        const bounds = feed.getBoundingClientRect();
        // While browsing with a finger or wheel, focus may still be on an
        // earlier job. Anchor a visible result once the reader has scrolled.
        const topEdge = Math.max(bounds.top, 0);
        const bottomEdge = Math.min(bounds.bottom, window.innerHeight);
        const box = active?.getBoundingClientRect();
        if (bottomEdge > topEdge && (!box || box.bottom < topEdge || box.top > bottomEdge) &&
            (state.isMobile ? feed.scrollTop > 0 : bounds.top < 0)) {
            const middle = document.elementFromPoint(bounds.left + bounds.width / 2, (topEdge + bottomEdge) / 2);
            const visible = middle?.closest('.pp-card-wrap');
            if (feed.contains(visible)) active = visible;
        }
        if (!active) return;
        const card = active.closest('.pp-card-wrap');
        const top = active.getBoundingClientRect().top;
        const id = card.dataset.opportunityId;
        return () => {
            const current = card.isConnected ? card :
                Array.from(feed.querySelectorAll('.pp-card-wrap')).find(row => row.dataset.opportunityId === id);
            if (!current) return;
            let target = active;
            if (focus === active && document.activeElement !== active) {
                target = current.querySelector('.pp-card-toggle');
                const action = active.dataset.statusAction;
                if (action) target = current.querySelector('[data-status-action="' + action + '"]') || target;
                if (active.matches('summary')) target = current.querySelector('details.pp-full-description summary') || target;
                if (active.matches('.pp-action-link')) target = current.querySelector('.pp-action-link') || target;
                if (active.matches('.pp-job-link')) target = current.querySelector('.pp-job-link') || target;
                target.focus({ preventScroll: true });
            } else if (current !== card) target = current;
            const delta = target.getBoundingClientRect().top - top;
            if (Math.abs(delta) >= 1) (state.isMobile ? feed : window).scrollBy(0, delta);
        };
    }

    // Reuse cards only while adding a page to the same results. A filter,
    // account, city or feed refresh still builds a new list.
    const pendingCards = new WeakMap();

    function drawCards(host, listings, offices, dateSort, searchCity, more) {
        const existing = new Map();
        if (more) {
            for (const view of host.querySelectorAll('.pp-card-wrap')) {
                const job = pendingCards.get(view)?.job;
                if (job) existing.set(job, view);
            }
        }

        const waiting = loadingMoreJobs();
        const mode = state.isMobile ? 'swipe' : 'feed';
        const cards = listings.map((job, index) => {
            const old = existing.get(job);
            // A new result can make a second office or job number essential.
            const office = offices.has(job.id);
            const repeated = repeatedTitles.has(job.title);
            const reference = visibleReferences.has(job.id);
            const excerpt = searchExcerpts.get(job);
            const previous = pendingCards.get(old);
            if (old && previous.office === office && previous.repeated === repeated &&
                previous.reference === reference && previous.excerpt === excerpt &&
                previous.dateSort === dateSort && previous.searchCity === searchCity) {
                existing.delete(job);
                reader?.annotate?.(host, old, job, index);
                return old;
            }
            const reopen = old?.classList.contains('is-expanded') && {
                full: old.querySelector('details.pp-full-description')?.open,
            };
            const card = createListingCard(job, mode, office, dateSort, searchCity, reopen);
            reader?.annotate?.(host, card, job, index);
            if (waiting) pendingCards.set(card, { job, office, repeated, reference, excerpt, dateSort, searchCity });
            if (!state.isMobile && index < 6 && !more) card.style.animationDelay = index * 25 + 'ms';
            return card;
        });

        // Insert new rows around retained controls. Detaching a focused node
        // (even temporarily) loses keyboard focus and interrupts mobile taps.
        for (const stale of existing.values()) stale.remove();
        let next = more && host.querySelector('.pp-card-wrap');
        const batch = document.createDocumentFragment();
        for (const card of cards) {
            if (next === card) {
                if (batch.childElementCount) host.insertBefore(batch, card);
                next = card.nextElementSibling;
            } else batch.appendChild(card);
        }
        if (batch.childElementCount) host.appendChild(batch);
    }

    // Optional ordering is a final presentation step. Counts, membership,
    // search intent, status, filters, shared jobs and application links all
    // continue to use the same recommended result and the same job objects.
    let reader = null;
    const cappedOrderFeeds = new WeakSet();

    function orderScope(listings = getFilteredListings({ sort: 'recommended' })) {
        const guest = activeAccount === null && window.api?.isAuthenticated?.() === false &&
            window.api.token === null && window.api.user === null && state.statusFilter === 'all' && !state.sharedId;
        const busy = loadingListings || loadingGuestHistory || loadingMoreJobs();
        const main = state.listings;
        const extra = [state.extraJobs, state.olderJobs];
        const feeds = [main, ...extra.filter((batch, i) => needsExtraJobs(i ? 'olderJobs' : 'extraJobs'))];
        let reason = '';
        if (!guest) reason = 'My order is available on All jobs when browsing signed out.';
        else if (state.search.trim()) reason = 'Clear the search to preview a custom order.';
        else if (busy) reason = 'Waiting for the full list…';
        else if (listingLoadFailed || guestHistoryIncomplete || failedAdditionalResults().length || accountStatusFailed ||
            feeds.some(feed => !Array.isArray(feed) || cappedOrderFeeds.has(feed))) reason = 'Ordering paused. Refresh for the complete list.';
        else if (!listings.length) reason = 'No jobs match your filters yet.';
        return { ready: !reason, listings, mobile: state.isMobile, guest, busy, reason };
    }

    function orderFacts() {
        const readerOrder = window.ppReaderOrder;
        const source = {
            description: listingDescription,
            matches: matchesCategory,
            ignore: line => categoryIntro.test(line) || employerIntro.test(line),
        };
        // Use the same closing labels and verified fields as the card. Neither a
        // freshness timestamp nor an arbitrary date in the description qualifies.
        const day = 86400000;
        const now = Date.now();
        const today = Math.floor(now / day);
        function deadline(job) {
            if (job.is_active !== true || deadlinePassed(job, now)) return null;
            let stamp;
            if (job.closing_at != null) {
                if (!trustedDeadline('instant', job.closing_at)) return null;
                stamp = listingTimestamp(job.closing_at);
                if (stamp < now || stamp - now > 14 * day) return null;
            } else {
                const date = job.closing_date ?? window.ppAvailability?.employerDay?.(job, listingTimestamp);
                if (!trustedDeadline('day', date)) return null;
                stamp = listingTimestamp(date);
                if (stamp < today * day || stamp > (today + 14) * day) return null;
            }
            const label = closingLabel(job);
            if (!label.startsWith('Closes ')) return null;
            return { day: Math.floor(stamp / day), label };
        }
        const window7 = searchDates(briefQuery);
        return { evidence: (job, topic) => readerOrder.evidence(job, topic, source), deadline,
            paid: job => matchesPay(job, { listed: 'pay' }),
            recent: job => inDateWindow(job, window7),
        };
    }

    function startReader() {
        if (!window.ppReaderOrder || !$id('reader-dialog')) return;
        reader = window.ppReaderOrder.setup({
            inspect: orderScope,
            facts: orderFacts,
            repaint: () => { syncFilterControls(); renderListings(); },
            currentSort: () => {
                const select = document.querySelector('.listing-sort');
                return { value: state.sort, label: [...select.options].find(o => o.value === state.sort)?.textContent || 'Recommended' };
            },
            useRecommended: sort => {
                state.sort = sort;
                updateFiltersInUrl();
            },
            focusSort: () => state.isMobile ? $id('show-filters') : $id('desktop-browse')?.querySelector('.listing-sort'),
        });
    }

    function renderListings({ more = false } = {}) {
        renderedAt = Date.now();
        if (!more) retainedDeadline = false;
        searchExcerpts = new WeakMap();
        document.body.classList.toggle('is-shared-job', Boolean(state.sharedId));
        updateListingError();
        var filtered = getFilteredListings();
        if (reader) filtered = reader.present(filtered);
        const dateSort = state.sort === 'recommended' && state.search ? searchDates(searchText(state.search))?.sort : '';
        const city = state.search && !state.sharedId && searchIntent(state.search).city;
        const searchCity = city && !familiarCities().has(city) ? city : '';
        const showOffices = distinguishOffices(filtered);
        const seenTitles = new Set();
        repeatedTitles = new Set();
        for (const opp of filtered) {
            if (seenTitles.has(opp.title)) repeatedTitles.add(opp.title);
            else seenTitles.add(opp.title);
        }
        visibleReferences = queryReference(searchText(state.search))
            ? new Set(filtered.map(opp => opp.id)) : distinguishReferences(filtered);
        updateResultsCaption(filtered.length);
        renderBrief(filtered);
        if (!state.isMobile) updateSearchLink(filtered);

        if (state.isMobile) {
            clearListingList();
            var feed = document.getElementById('m-feed');
            if (!feed) return;
            if (!more || !filtered.length || !feed.querySelector('.pp-card-wrap')) feed.innerHTML = '';
            addBrowseAllButton(feed);
            updateSearchLink(filtered);

            // Show the loading message once in the phone header. Shared jobs
            // hide the header and need their own status in the list.
            if (loadingListings && !state.sharedId && !filtered.length && els.skeletonList) {
                const pending = els.skeletonList.cloneNode(true);
                pending.removeAttribute('id');
                pending.classList.remove('is-hidden');
                feed.append(pending);
                return;
            }
            if (!filtered.length) {
                var emptyCopy = getEmptyStateCopy();
                var empty = document.createElement('div');
                empty.className = 'm-empty';
                var emptyTitle = document.createElement('div');
                emptyTitle.className = 'm-empty-title';
                emptyTitle.textContent = emptyCopy.title;
                var emptySub = document.createElement('div');
                emptySub.className = 'm-empty-sub';
                emptySub.textContent = emptyCopy.body;
                empty.appendChild(emptyTitle);
                if (emptyCopy.body) empty.appendChild(emptySub);
                addSearchAction(empty, emptyCopy);
                feed.appendChild(empty);
                updateMobileCounts();
                return;
            }

            drawCards(feed, filtered, showOffices, dateSort, searchCity, more);
            updateMobileCounts();
            return;
        }

        if (!els.companyList) return;
        clearMobileFeed();
        if (!more || !filtered.length || !els.companyList.querySelector('.pp-card-wrap')) clearListingList();
        if (loadingListings && !state.sharedId && !filtered.length && els.skeletonList) {
            els.skeletonList.classList.remove('is-hidden');
            return;
        }
        if (els.skeletonList) els.skeletonList.classList.add('is-hidden');
        addBrowseAllButton(els.companyList);

        if (!filtered.length) {
            var copy = getEmptyStateCopy();
            var desktopEmpty = document.createElement('div');
            desktopEmpty.className = 'empty-state';
            desktopEmpty.textContent = [copy.title, copy.body].filter(Boolean).join(' ');
            addSearchAction(desktopEmpty, copy);
            els.companyList.appendChild(desktopEmpty);
            return;
        }

        drawCards(els.companyList, filtered, showOffices, dateSort, searchCity, more);
    }

    function hasOlderResults() {
        const matches = job => inBrowseWindow(job) && (state.locationScope === 'local' ? job.filter_status === 'pass' :
            state.locationScope !== 'remote' || job.is_remote === true);
        const recentlyMoved = job => feedWindows.get(job)?.recent < Date.now() && matches(job);
        return state.olderJobs.some(matches) || state.listings.some(recentlyMoved) ||
            (state.locationScope !== 'local' && state.extraJobs?.some(recentlyMoved));
    }

    function updateResultsCaption(count) {
        const status = state.statusFilter;
        const label = status === 'all' ? 'jobs' : status;
        const total = state.sharedId ? count : status === 'all'
            ? availableListings().filter(opp => !state.passedIds.has(opp.id) && inBrowseWindow(opp) &&
                (state.locationScope !== 'remote' || opp.is_remote === true)).length
            : state[currentStatusFilter().store].size;
        const caption = count === total ? fmtInteger(count) : fmtInteger(count) + ' of ' + fmtInteger(total);
        const countText = caption + ' ' + (total === 1 && label === 'jobs' ? 'job' : label);
        const score = status === 'all' && state.minScore ? ` · Score ${state.minScore}+` : '';
        const locations = status !== 'all' ? '' : state.locationScope === 'local' ? ' · NYC area' :
            state.locationScope === 'remote' ? ' · Remote only' :
            state.extraJobs?.length === 0 ? ' · No additional matches today' : ' · All locations';
        const older = status !== 'all' || !state.includeOlder || !state.olderJobs ? '' :
            hasOlderResults() ? ' · Includes older posts' : ' · No older posts';
        if (els.resultsCaption) {
            els.resultsCaption.textContent = state.sharedId ? '' : loadingListings ? 'Loading jobs…' : loadingGuestHistory ? 'Loading tracked jobs…' :
                countText + score +
                (loadingMoreJobs() ? ' · Loading more jobs…' : locations + older);
        }
        if ($id('m-results-caption')) {
            const busy = loadingListings || loadingGuestHistory || loadingMoreJobs();
            $id('m-brief').setAttribute('aria-busy', String(busy));
            $id('m-results-caption').textContent = state.sharedId ? '' : busy ? 'Loading…' : countText;
            const place = status !== 'all' || state.sharedId ? '' :
                state.locationScope === 'local' ? 'NYC area' : state.locationScope === 'remote' ? 'Remote' : 'All locations';
            $id('m-results-place').textContent = place;
        }
    }

    const briefQuery = 'recently added';

    // Use the search field and its shareable URL. Don't replace a typed query.
    function toggleBriefDate(event) {
        if (state.search && state.search !== briefQuery) return;
        state.search = state.search ? '' : briefQuery;
        applyBrowseFilters();
        if (state.isMobile && state.search && event?.detail === 0) {
            // The mobile shortcut has moved to the first active filter. Keep
            // keyboard focus there instead of dropping back to the document.
            $id('m-feed').querySelector('.pp-active-filter')?.focus({ preventScroll: true });
        }
    }

    function renderBrief(listings) {
        const browsing = state.statusFilter === 'all' && !state.sharedId;
        const browsingNYC = browsing && state.locationScope === 'local';
        els.siteIntro?.classList.toggle('is-local', browsingNYC);
        const dateActive = state.search === briefQuery;
        const ready = browsing && (!state.search || dateActive) && !loadingListings &&
            !listingLoadFailed && !loadingMoreJobs() && !failedAdditionalResults().length;
        const recentWindow = searchDates(briefQuery);
        // The desktop totals also describe typed searches, saved lists and
        // the results after following a shortcut, even when the link is gone.
        const recent = listings.filter(job => inDateWindow(job, recentWindow)).length;

        // No extra fetch. Count the same jobs and apply the same rules as
        // search. A thin market can have no additions in the past week.
        for (const button of document.querySelectorAll('[data-brief="recent"]')) {
            button.hidden = dateActive ? !browsing || state.isMobile : !ready || !recent;
            button.textContent = dateActive ? 'Clear date filter' : fmtInteger(recent) + ' added in 7 days';
            button.title = dateActive ? '' : 'Show jobs first added here in the last seven days. Employer posting dates can be earlier.';
        }
        if (state.isMobile) {
            $id('m-brief').classList.toggle('is-filtered', !browsing || Boolean(state.search) || listingLoadFailed);
            return;
        }

        const paid = listings.filter(job => matchesPay(job, { listed: 'pay' })).length;
        const pay = $id('list-pay-brief');
        pay.hidden = !ready || (!state.payListed && (!paid || paid === listings.length));
        pay.textContent = state.payListed ? 'Clear pay filter' : fmtInteger(paid) + ' with pay listed';
        const employers = new Set(listings.map(job => job.company_name?.trim()).filter(Boolean));
        if (els.summaryTotal) els.summaryTotal.textContent = fmtInteger(listings.length);
        if (els.summaryCompanies) els.summaryCompanies.textContent = fmtInteger(employers.size);
        if (els.summaryNew) els.summaryNew.textContent = fmtInteger(paid);
        if (els.summary7d) els.summary7d.textContent = fmtInteger(recent);
        $id('featured-companies')?.classList.toggle('is-hidden', state.statusFilter !== 'all');
    }

    function renderFeaturedCompanies() {
        if (!els.companyTrack) return;

        const counts = new Map();
        state.listings.forEach(function(opp) {
            const name = (opp.company_name || '').trim();
            if (!name || !inBrowseWindow(opp)) return;
            counts.set(name, (counts.get(name) || 0) + 1);
        });

        const sorted = [...counts]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6);

        if (sorted.length === 0) {
            els.companyTrack.textContent = 'No companies to show right now.';
            return;
        }

        els.companyTrack.replaceChildren();
        for (const [name] of sorted) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'company-shortcut';
            button.textContent = name;
            button.addEventListener('click', () => {
                state.search = name;
                applyBrowseFilters();
                $id('desktop-browse')?.querySelector('.listing-search')?.focus();
            });
            els.companyTrack.appendChild(button);
        }
    }

    // Older versions of the detail endpoint omit in_current_feed. A job
    // can still have a direct employer link after its preview expires.
    // Keep explicit server decisions and leave uncertain dates alone.
    function directAvailability(job) {
        if (typeof job.in_current_feed === 'boolean') return job;
        const now = Date.now();
        const seen = listingTimestamp(job.first_seen);
        if (!Number.isFinite(seen) || seen >= now - 21 * 86400000) return job;
        const posted = listingTimestamp(job.posted_date);
        const checked = listingTimestamp(job.employer_verified_at);
        const updated = listingTimestamp(job.source_updated_at);
        const recentCheck = checked >= now - 48 * 3600000 && checked <= now;
        const recentUpdate = job.source === 'greenhouse' && updated >= now - 21 * 86400000 &&
            updated <= now && updated > posted;
        if ((recentCheck || recentUpdate) && posted >= now - 120 * 86400000 && posted <= now) return job;
        return { ...job, in_current_feed: false };
    }

    async function findSharedJob(id) {
        if (!Number.isSafeInteger(id)) return null;
        try {
            const job = await window.api.getOpportunity(id);
            // A malformed response cannot establish that the requested job is gone.
            if (job?.id !== id || typeof job.is_active !== 'boolean' || job.filter_status === undefined) {
                throw new Error('Could not read the job response.');
            }
            const checked = checkedAvailability(job);
            if (checked[linkProof] && ['pass', 'exception'].includes(job.filter_status)) return checked;
            if (checked.is_active && ['pass', 'exception'].includes(job.filter_status) && !deadlinePassed(job)) {
                if (typeof job.title !== 'string' || !job.title.trim() || typeof job.url !== 'string' || !job.url.trim()) {
                    throw new Error('Could not read the job response.');
                }
                return rememberFeedWindow(directAvailability(checked));
            }
        } catch (error) {
            if (error.status !== 404) throw error;
            // A regional listing can age out of the API while the employer is
            // still accepting applications. Reserve null for a known closure.
            return undefined;
        }
        return null;
    }

    function focusSharedJob() {
        const view = state.isMobile ? $id('m-feed') : els.companyList;
        const title = view?.querySelector('.pp-card-toggle');
        title?.focus({ preventScroll: true });
        const browse = view?.querySelector('.pp-browse-all');
        if (state.isMobile || !browse) return;
        // Keep the heading intact on large screens. Scroll only when a short
        // viewport or a sticky header would obscure the job or the return action.
        const headerHeight = document.querySelector('.header')?.offsetHeight || 0;
        if (browse.getBoundingClientRect().top < headerHeight || title?.getBoundingClientRect().bottom > innerHeight) {
            browse.style.scrollMarginTop = 'calc(1rem + ' + headerHeight + 'px)';
            browse.scrollIntoView({ block: 'start' });
        }
    }

    async function loadListings() {
        if (!window.api || typeof window.api.getOpportunityFeed !== 'function') {
            loadingListings = false;
            showError('API client unavailable. Unable to load listings.');
            return;
        }

        var generation = ++listingLoadGeneration;
        const sharedId = state.sharedId;
        const linkStatus = $id('job-link-status');
        if (linkStatus) linkStatus.textContent = '';
        resetGuestHistory();
        loadingListings = true;
        state.sharedLinkIssue = null;
        listingLoadFailed = false;
        setLoading(true);
        clearError();
        if (sharedId || !state.listings.length) renderListings();

        try {
            if (sharedId) {
                let job = await findSharedJob(sharedId);
                if (generation !== listingLoadGeneration || sharedId !== state.sharedId) return;
                state.sharedLinkIssue = job?.[linkProof] ? { id: sharedId, proof: job[linkProof] } : null;
                if (state.sharedLinkIssue) job = null;
                state.sharedJob = job;
                document.title = job ? sharedJobLabel(job) + ' · Producer-Producer' : BOARD_TITLE;
                loadingListings = false;
                renderListings();
                if (job) focusSharedJob();
                else if (linkStatus) linkStatus.textContent = getEmptyStateCopy().title;
                return;
            }
            const listings = await fetchAllListings();
            if (generation !== listingLoadGeneration) return;
            state.listings = listings;
            loadingListings = false;
            if (state.statusFilter === 'all' || !isAuthenticated()) {
                // A new feed must never be combined with stale scores or
                // availability from a prior visit to the other two pages.
                state.extraJobs = null;
                state.olderJobs = null;
                locationLoadGeneration++;
                loadingExtras.clear();
                pendingExtraPages.clear();
                failedExtras.clear();
                if (state.statusFilter === 'all') loadAdditionalResults();
            }
            if (state.statusFilter !== 'all' && !isAuthenticated()) loadGuestHistory();
            renderListings();
            if (state.statusFilter === 'all') renderFeaturedCompanies();
        } catch (error) {
            if (generation !== listingLoadGeneration) return;
            console.error('Failed to load listings:', error);
            loadingListings = false;
            listingLoadFailed = true;
            renderListings();
        } finally {
            if (generation === listingLoadGeneration) {
                setLoading(false);
            }
        }
    }

    function setCategory(category) {
        if (!CATEGORIES.includes(category) || category === state.category) return;
        state.category = category;
        applyBrowseFilters();
    }

    function setStatusFilter(status) {
        refreshGuestStatuses();
        if (!STATUS_FILTERS.some(function(item) { return item.key === status; })) return;
        if (state.sharedId) {
            // Selecting an authenticated list already reloads it below.
            leaveSharedJob(status === state.statusFilter || !isAuthenticated());
            if (status === state.statusFilter) {
                renderListings();
                return;
            }
        }
        if (status === state.statusFilter) return;
        if (isAuthenticated()) state.listings = [];
        state.statusFilter = status;
        syncFilterControls();
        if (isAuthenticated()) {
            loadListings();
        } else {
            loadGuestHistory();
            if (status === 'all') loadAdditionalResults();
            renderListings();
        }
        if (state.isMobile) $id('m-feed')?.scrollTo(0, 0);
    }

    function canShowProducerSearches() {
        return !state.sharedId && state.statusFilter === 'all' && state.locationScope !== 'remote' &&
            !state.minScore && !state.includeOlder && !state.payListed && state.sort === 'recommended' &&
            ((state.category === 'producer' && !state.search.trim()) ||
                (state.category === 'all' && /^producers?$/i.test(state.search.trim())));
    }

    function addProducerSearches() {
        const searches = [
            ['Broadcast news', 'broadcast news producer'],
            ['Video', 'video producer'],
            ['Fixed-term', 'fixed term producer'],
            ['From $120k/yr', 'producer $120k'],
        ];
        document.querySelectorAll('#category-chips, .m-filter-categories').forEach(categories => {
            const group = document.createElement('div');
            group.className = 'producer-searches';
            group.hidden = true;
            group.setAttribute('role', 'group');
            group.setAttribute('aria-label', 'Producer searches across all locations');
            appendDataCell(group, 'producer-search-label', 'Across all locations');
            for (const [label, query] of searches) {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = label;
                button.setAttribute('aria-label', label + ' producer jobs across all locations');
                button.addEventListener('click', () => {
                    if (!canShowProducerSearches()) return;
                    state.search = query;
                    state.category = 'all';
                    if ($id('m-filter-dialog').open) $id('m-filter-dialog').close();
                    changeLocationScope('extended');
                    const next = state.isMobile ? $id('show-filters') : $id('desktop-browse').querySelector('.listing-search');
                    next.focus({ preventScroll: true });
                });
                group.append(button);
            }
            for (const selection of producerSelections) group.append(producerSelectionLink(selection));
            categories.after(group);
        });
        updateSelectionLinks();
    }

    function syncFilterControls() {
        document.querySelectorAll('.producer-searches').forEach(group => {
            group.hidden = !canShowProducerSearches();
        });
        document.querySelectorAll('[data-category]').forEach(function(chip) {
            const selected = chip.getAttribute('data-category') === state.category;
            chip.classList.toggle('is-active', selected);
            chip.setAttribute('aria-pressed', String(selected));
        });

        document.querySelectorAll('[data-status]').forEach(function(chip) {
            const selected = chip.getAttribute('data-status') === state.statusFilter;
            chip.classList.toggle('is-active', selected);
            chip.setAttribute('aria-pressed', String(selected));
        });
        document.querySelectorAll('.listing-search').forEach(input => {
            if (input.value !== state.search) input.value = state.search;
        });
        const mobileSearch = $id('mobile-browse')?.querySelector('.listing-search');
        const mobileLabel = mobileSearch?.nextElementSibling;
        if (mobileLabel?.classList.contains('pp-search-label')) {
            const url = new URL('/', location.origin);
            setBrowseParams(url);
            const label = searchPreviews.get(url.search)?.mobileLabel;
            mobileLabel.textContent = label || '';
            mobileLabel.hidden = !label;
            mobileSearch.classList.toggle('has-short-label', Boolean(label));
        }
        document.querySelectorAll('.listing-sort').forEach(input => input.value = state.sort);
        reader?.sync();
        document.querySelectorAll('.listing-reset').forEach(button => {
            button.disabled = !browsingIsFiltered() && state.sort === 'recommended' && state.locationScope === 'local';
        });
        document.querySelectorAll('.location-select').forEach(select => {
            select.value = state.locationScope;
            select.disabled = state.statusFilter !== 'all';
            select.setAttribute('aria-busy', String(loadingExtras.has('extraJobs')));
        });
        const skipToFilters = $id('skip-to-filters');
        if (skipToFilters) skipToFilters.hidden = state.statusFilter !== 'all';
        document.querySelectorAll('.listing-updates').forEach(button => {
            button.disabled = state.statusFilter !== 'all';
            button.setAttribute('aria-pressed', String(state.includeOlder));
            button.setAttribute('aria-busy', String(loadingExtras.has('olderJobs')));
            button.classList.toggle('is-active', state.includeOlder);
        });
        document.querySelectorAll('.listing-pay').forEach(button => {
            button.disabled = state.statusFilter !== 'all';
            button.setAttribute('aria-pressed', String(state.payListed));
            button.classList.toggle('is-active', state.payListed);
        });
        if (els.minScoreInput) els.minScoreInput.disabled = state.statusFilter !== 'all';
        const mobileScore = $id('m-min-score');
        if (mobileScore) mobileScore.disabled = state.statusFilter !== 'all';
        const filters = $id('show-filters');
        if (filters) {
            const active = [state.category !== 'all', state.sort !== 'recommended',
                state.statusFilter === 'all' && state.minScore > 0,
                state.statusFilter === 'all' && state.locationScope !== 'local',
                state.statusFilter === 'all' && state.payListed,
                state.statusFilter === 'all' && state.includeOlder].filter(Boolean).length;
            filters.textContent = active ? 'Filters · ' + active : 'Filters';
            filters.classList.toggle('has-filters', active > 0);
        }
        const advanced = document.querySelector('.rail-options');
        if (advanced && (state.minScore > 0 || state.includeOlder || state.payListed)) advanced.open = true;
    }

    function updateStatusVisibility() {
        syncFilterControls();
    }

    function renderMobileFilters() {
        var el = document.getElementById('m-filters');
        if (!el) return;

        const views = document.createElement('div');
        views.className = 'm-filter-views';
        const score = document.createElement('select');
        score.id = 'm-min-score';
        score.className = 'm-filter-pill m-score-select';
        score.setAttribute('aria-label', 'Minimum match score');
        [0, 50, 60, 70, 75, 80, 90].forEach(value => {
            score.appendChild(new Option(value ? 'Score ' + value + '+' : 'All scores', String(value)));
        });
        score.addEventListener('change', () => commitMinScore(score.value));
        views.appendChild(score);
        const label = document.createElement('span');
        label.className = 'filter-label category-label';
        label.textContent = 'Category';
        const browse = document.createElement('a');
        browse.href = '/jobs/';
        browse.textContent = 'Browse searches';
        label.appendChild(browse);
        el.appendChild(label);

        const categories = document.createElement('div');
        categories.className = 'm-filter-categories';
        el.appendChild(categories);
        CATEGORIES.forEach(function(key) {
            var pill = document.createElement('button');
            pill.type = 'button';
            pill.className = 'm-filter-pill';
            pill.setAttribute('data-category', key);
            pill.textContent = CATEGORY_LABELS[key] || key;
            pill.addEventListener('click', function() {
                setCategory(key);
            });
            categories.appendChild(pill);
        });

        STATUS_FILTERS.forEach(function(filter) {
            var pill = document.createElement('button');
            pill.type = 'button';
            pill.className = 'm-filter-pill m-filter-pill--status';
            pill.setAttribute('data-status', filter.key);
            pill.setAttribute('data-mobile-status', 'true');
            pill.textContent = filter.label;
            pill.addEventListener('click', function() {
                setStatusFilter(filter.key);
            });
            $id('m-status-tabs').appendChild(pill);
        });
        const pay = document.createElement('button');
        pay.type = 'button';
        pay.className = 'm-filter-pill listing-pay';
        pay.textContent = 'Pay listed only';
        views.appendChild(pay);
        const older = document.createElement('button');
        older.type = 'button';
        older.className = 'm-filter-pill listing-updates';
        older.textContent = 'Older posts';
        older.setAttribute('aria-label', 'Include older posts recently checked or updated by employers');
        views.appendChild(older);
        el.appendChild(views);
    }

    function updateMobileCounts() {
        STATUS_FILTERS.forEach(filter => {
            const count = filter.store && state[filter.store].size;
            document.querySelectorAll('[data-status="' + filter.key + '"]').forEach(button => {
                const label = count ? filter.label + ' ' + fmtInteger(count) : filter.label;
                if (button.textContent !== label) button.textContent = label;
            });
        });
    }

    function bindEvents() {
        document.querySelectorAll('[data-brief="recent"]').forEach(button => button.addEventListener('click', toggleBriefDate));
        $id('list-pay-brief').addEventListener('click', toggleListedPay);
        const template = $id('browse-controls');
        const mobileDialog = $id('m-filter-dialog');
        const cityDialog = $id('city-dialog');
        $id('show-alerts')?.addEventListener('click', openDigestDialog);
        document.querySelectorAll('.settings-dialog').forEach(dialog => {
            dialog.querySelector('.settings-close').addEventListener('click', () => dialog.close());
            dialog.addEventListener('keydown', cycleModalFocus);
        });
        document.querySelectorAll('.city-settings').forEach(button => button.addEventListener('click', showCitySettings));
        const field = $id('work-city');
        field.addEventListener('input', event => {
            updateCitySearch();
            if (event.isComposing) hideCityOptions();
            else showCityOptions();
        });
        field.addEventListener('keydown', chooseCityKey);
        field.addEventListener('pointerdown', clearActiveCity);
        $id('show-cities').addEventListener('click', () => {
            if ($id('city-options').hidden) showCityOptions(true);
            else hideCityOptions();
            field.focus({ preventScroll: true });
        });
        // Collapsing suggestions recenters the dialog. Wait until the press
        // lands so Save, Clear and Find stay under the pointer through release.
        cityDialog.addEventListener('click', event => {
            if (!event.target.closest('.city-field, #city-options')) hideCityOptions();
        });
        $id('city-options').addEventListener('click', event => {
            const option = event.target.closest('[role=option]');
            if (option) useCityOption(option);
        });
        cityDialog.addEventListener('close', () => {
            if (cityDialog.open) return;
            resetCityDraft();
        });
        $id('city-search').addEventListener('click', searchCity);
        $id('city-form').addEventListener('submit', event => {
            event.preventDefault();
            setWorkCity($id('work-city').value);
        });
        cityDialog.querySelector('.city-clear').addEventListener('click', () => setWorkCity(''));
        mobileDialog.querySelector('.settings-done').addEventListener('click', () => mobileDialog.close());
        mobileDialog.querySelector('.listing-reset').addEventListener('click', resetBrowseFilters);
        ['desktop-browse', 'mobile-browse'].forEach(id => {
            const root = $id(id);
            if (!root || !template) return;
            root.appendChild(template.content.cloneNode(true));
            const search = root.querySelector('.listing-search');
            search.addEventListener('input', () => {
                state.search = search.value;
                clearTimeout(searchTimer);
                searchTimer = setTimeout(applyBrowseFilters, 120);
            });
            search.addEventListener('keydown', event => {
                if (event.key === 'Enter') {
                    applyBrowseFilters();
                    if (state.isMobile) search.blur();
                }
            });
            const sort = root.querySelector('.listing-sort');
            const reset = root.querySelector('.listing-reset');
            sort.addEventListener('change', event => {
                if (event.target.value === 'reader') {
                    event.target.value = state.sort;
                    reader?.sync();
                    reader?.edit(event.target);
                    return;
                }
                reader?.changedSort();
                state.sort = event.target.value;
                applyBrowseFilters();
            });
            if (id === 'mobile-browse') {
                // Preserve the full, editable query while showing the directory's
                // shorter wording on a phone when the input has no focus.
                const label = document.createElement('span');
                label.className = 'pp-search-label';
                label.hidden = true;
                label.setAttribute('aria-hidden', 'true');
                search.after(label);
                $id('m-filters').appendChild(sort);
                const filters = document.createElement('button');
                filters.type = 'button';
                filters.id = 'show-filters';
                filters.className = 'show-filters';
                filters.setAttribute('aria-haspopup', 'dialog');
                filters.textContent = 'Filters';
                filters.addEventListener('click', () => mobileDialog.showModal());
                reset.replaceWith(filters);
            } else {
                reset.addEventListener('click', resetBrowseFilters);
            }
        });
        els.minScoreInput?.addEventListener('input', event => commitMinScore(event.target.value));
        els.thresholdForm?.addEventListener('submit', event => event.preventDefault());
        $id('share-copy')?.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.hidden = true;
            $id(event.currentTarget.dataset.owner || 'share-submit').focus();
        });
        $id('skip-to-filters')?.addEventListener('click', () => $id('listing-location')?.focus());
        document.querySelectorAll('.location-select').forEach(select => {
            select.addEventListener('change', () => changeLocationScope(select.value));
        });
        document.querySelectorAll('.listing-pay').forEach(button => {
            button.addEventListener('click', toggleListedPay);
        });
        document.querySelectorAll('.listing-updates').forEach(button => {
            button.addEventListener('click', toggleOlderPosts);
        });

        els.categoryChips?.addEventListener('click', (e) => {
            const chip = e.target.closest('.chip');
            if (!chip) return;
            setCategory(chip.dataset.category);
        });

        els.statusChips?.addEventListener('click', function(e) {
            var chip = e.target.closest('.chip');
            if (!chip) return;
            setStatusFilter(chip.getAttribute('data-status'));
        });

        els.refreshBtn?.addEventListener('click', () => {
            loadListings();
        });
        $id('m-refresh-btn')?.addEventListener('click', () => {
            mobileDialog.close();
            loadListings();
        });

        els.digestPreferencesToggle?.addEventListener('click', toggleDigestPreference);
        els.digestScore?.addEventListener('change', () => {
            if (!state.userConfig) return;
            const changed = Number(els.digestScore.value) !== (state.userConfig.digest_threshold ?? 60);
            const canSave = state.userConfig.digest_enabled && changed;
            els.digestScoreSave.classList.toggle('is-hidden', !canSave);
            els.digestScoreSave.disabled = !canSave;
            els.digestPreferencesStatus?.classList.add('is-hidden');
        });
        els.digestScoreForm?.addEventListener('submit', event => {
            event.preventDefault();
            if (!state.userConfig?.digest_enabled || els.digestScoreSave.disabled) return;
            updateDigestSetting({ digest_threshold: Number(els.digestScore.value) });
        });
        getMobileDigestBtn()?.addEventListener('click', openDigestDialog);
    }

    function showGuestHistoryNote(dialog) {
        const hasGuestJobs = activeAccount === null &&
            (state.savedIds.size || state.appliedIds.size || state.passedIds.size);
        dialog.querySelector('.guest-history-note')?.classList.toggle('is-hidden', !hasGuestJobs);
    }

    function openDigestDialog() {
        const dialog = $id('digest');
        if (!dialog || dialog.open) return;
        showGuestHistoryNote(dialog);
        if (state.userConfig && !els.digestPreferencesToggle.disabled) {
            renderDigestPreference();
            els.digestPreferencesStatus?.classList.add('is-hidden');
        }
        if (isAuthenticated() && !state.userConfig && !getMobileDigestBtn()?.disabled) {
            loadDigestPreference();
        }
        dialog.showModal();
    }

    function digestOutcome(config) {
        const last = new Date(config.last_digest_at);
        if (!config.last_digest_at || !Number.isFinite(last.getTime())) {
            return 'Waiting for the next daily check.';
        }
        const date = last.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        switch (config.last_digest_status) {
            case 'accepted': {
                const jobs = config.last_digest_jobs;
                const count = jobs === 1 ? '1 listing' : jobs + ' listings';
                return 'Email provider accepted ' + count + ' on ' + date + '.';
            }
            case 'no_matches':
                return 'No new listings met your score on ' + date + '.';
            case 'failed':
                return 'Email could not be sent on ' + date + '.';
            case 'preview_only':
                return 'Email delivery was unavailable on ' + date + '.';
            default:
                return 'Waiting for the next daily check.';
        }
    }

    function renderDigestPreference() {
        if (!state.userConfig) return;

        var enabled = Boolean(state.userConfig.digest_enabled);
        var mobileDigestBtn = getMobileDigestBtn();
        const outcome = enabled ? digestOutcome(state.userConfig) : '';
        const threshold = state.userConfig.digest_threshold ?? 60;
        els.digestPreferences?.classList.remove('is-hidden');
        mobileDigestBtn?.classList.remove('is-hidden');

        if (els.digestPreferencesCopy) {
            els.digestPreferencesCopy.textContent = enabled ? outcome : 'Email alerts are off.';
        }
        if (els.digestScore) {
            const select = els.digestScore;
            select.querySelector('[data-custom]')?.remove();
            if (![...select.options].some(option => Number(option.value) === threshold)) {
                const option = new Option(threshold + '+', String(threshold));
                option.dataset.custom = 'true';
                select.appendChild(option);
            }
            select.value = String(threshold);
            select.disabled = false;
            els.digestScoreSave.disabled = true;
            els.digestScoreSave.classList.add('is-hidden');
            els.digestScoreForm.classList.remove('is-hidden');
        }
        if (els.digestPreferencesToggle) {
            els.digestPreferencesToggle.textContent = enabled ? 'Unsubscribe' : 'Subscribe';
            els.digestPreferencesToggle.disabled = false;
        }
        if (mobileDigestBtn) {
            mobileDigestBtn.textContent = enabled ? 'Digest on' : 'Digest off';
            mobileDigestBtn.setAttribute('aria-label', 'Open email alerts. Digest ' + (enabled ? 'on' : 'off'));
            mobileDigestBtn.disabled = false;
        }
    }

    async function loadDigestPreference() {
        const revision = ++digestLoadRevision;
        const account = accountKey();
        var mobileDigestBtn = getMobileDigestBtn();
        els.digestScoreForm?.classList.add('is-hidden');
        if (account === null) {
            state.userConfig = null;
            els.digestPreferences?.classList.add('is-hidden');
            showGuestAlerts();
            return;
        }

        els.digestPreferences?.classList.remove('is-hidden');
        mobileDigestBtn?.classList.remove('is-hidden');
        if (els.digestPreferencesCopy) {
            els.digestPreferencesCopy.textContent = 'Loading your email preference…';
        }
        if (els.digestPreferencesToggle) {
            els.digestPreferencesToggle.textContent = 'Loading';
            els.digestPreferencesToggle.disabled = true;
        }
        if (mobileDigestBtn) {
            mobileDigestBtn.textContent = 'Digest…';
            mobileDigestBtn.disabled = true;
        }

        try {
            const config = await window.api.getUserConfig();
            if (revision !== digestLoadRevision || account !== accountKey()) return;
            if (config.user_id !== window.api.getCurrentUser()?.id) throw new Error('Account mismatch');
            const oldCities = cityPreferences().cities.join('|');
            state.userConfig = config;
            syncCityButtons();
            if (!state.sharedId && oldCities !== cityPreferences().cities.join('|')) renderListings();
            renderDigestPreference();
        } catch {
            if (revision !== digestLoadRevision || account !== accountKey()) return;
            state.userConfig = null;
            syncCityButtons();
            if (els.digestPreferencesToggle) {
                els.digestPreferencesToggle.textContent = 'Retry';
                els.digestPreferencesToggle.disabled = false;
            }
            if (els.digestPreferencesCopy) {
                els.digestPreferencesCopy.textContent = 'Email preferences are temporarily unavailable.';
            }
            if (mobileDigestBtn) {
                mobileDigestBtn.textContent = 'Digest';
                mobileDigestBtn.setAttribute('aria-label', 'Open email alerts');
                mobileDigestBtn.disabled = false;
            }
        }
    }

    function toggleDigestPreference() {
        if (!state.userConfig) {
            els.digestPreferencesStatus?.classList.add('is-hidden');
            loadDigestPreference();
            return;
        }
        const digest_enabled = !state.userConfig.digest_enabled;
        const changes = { digest_enabled };
        if (digest_enabled && Number(els.digestScore.value) !== (state.userConfig.digest_threshold ?? 60)) {
            changes.digest_threshold = Number(els.digestScore.value);
        }
        updateDigestSetting(changes);
    }

    async function updateDigestSetting(changes) {
        const account = activeAccount;
        if (!state.userConfig || account === null || els.digestPreferencesToggle.disabled) return;
        const control = 'digest_enabled' in changes ? els.digestPreferencesToggle : els.digestScore;
        const mobileDigestBtn = getMobileDigestBtn();
        els.digestPreferencesToggle.disabled = true;
        els.digestScore.disabled = true;
        els.digestScoreSave.disabled = true;
        if (mobileDigestBtn) mobileDigestBtn.disabled = true;

        try {
            const updated = await window.api.updateUserConfig({
                version: state.userConfig.version,
                ...changes,
            });
            if (activeAccount !== account || account !== accountKey()) return;
            if (updated.user_id !== window.api.getCurrentUser()?.id) throw new Error('Account mismatch');
            state.userConfig = updated;
            renderDigestPreference();
            const message = 'digest_enabled' in changes
                ? (changes.digest_enabled ? 'Daily digest subscribed.' : 'Daily digest unsubscribed.')
                : 'Minimum score saved.';
            setInlineStatus(els.digestPreferencesStatus, message, 'success');
        } catch (error) {
            if (activeAccount !== account || account !== accountKey()) return;
            setInlineStatus(els.digestPreferencesStatus, error.status === 409
                ? 'Your settings changed elsewhere. Review them and try again.'
                : 'Could not save your email settings. Try again.', 'error');
            await loadDigestPreference();
        } finally {
            if (activeAccount === account && $id('digest')?.open && document.activeElement === document.body) {
                control?.focus({ preventScroll: true });
            }
        }
    }

    function handleAuthChanged(detail) {
        var isAuth = detail && detail.isAuthenticated;
        var user = detail && detail.user;

        var greeting = document.getElementById('user-greeting');
        var signInBtn = document.getElementById('sign-in-btn');
        var signOutBtn = document.getElementById('sign-out-btn');
        var mobileSignInBtn = document.getElementById('m-sign-in-btn');
        var mobileAccountBtn = document.getElementById('m-account-btn');
        const roleChanged = document.activeElement === signOutBtn || document.activeElement === mobileAccountBtn;

        if (isAuth && user) {
            if (greeting) greeting.textContent = user.email || '';
            greeting?.classList.remove('is-hidden');
            signOutBtn?.classList.remove('is-hidden');
            signInBtn?.classList.add('is-hidden');
            mobileSignInBtn?.classList.add('is-hidden');
            if (mobileAccountBtn) {
                var emailName = String(user.email || '').split('@')[0];
                var initials = emailName
                    .split(/[._-]+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map(function(part) { return part.charAt(0).toUpperCase(); })
                    .join('');
                mobileAccountBtn.textContent = initials || 'ME';
                mobileAccountBtn.classList.remove('is-hidden');
            }
        } else {
            greeting?.classList.add('is-hidden');
            signOutBtn?.classList.add('is-hidden');
            signInBtn?.classList.remove('is-hidden');
            mobileSignInBtn?.classList.remove('is-hidden');
            mobileAccountBtn?.classList.add('is-hidden');
        }

        var newsletterForm = document.getElementById('newsletter-form');
        if (newsletterForm) {
            newsletterForm.classList.toggle('is-hidden', Boolean(isAuth));
        }
        if (isAuth) {
            document.getElementById('otp-section')?.classList.add('is-hidden');
            loadDigestPreference();
        } else {
            state.userConfig = null;
            els.digestPreferences?.classList.add('is-hidden');
            showGuestAlerts();
            if (els.digestPreferencesStatus) {
                els.digestPreferencesStatus.textContent = '';
                els.digestPreferencesStatus.classList.add('is-hidden');
            }
        }

        updateStatusVisibility();
        updateMobileCounts();

        if (changeAccount()) {
            if (state.statusFilter !== 'all') {
                state.statusFilter = 'all';
                state.listings = [];
                syncFilterControls();
                loadListings();
            }
            if (isAuth) refreshAccountStatuses();
            updateMobileCounts();
            if (!isAuth && roleChanged) (state.isMobile ? mobileSignInBtn : signInBtn)?.focus();
        }

        renderListings();
    }

    function openAuthDialog() {
        var dialog = document.getElementById('auth-dialog');
        if (!dialog || dialog.open) return;
        showGuestHistoryNote(dialog);
        const manageAlerts = digestDialogFromHash === dialog && location.hash === '#digest';
        const title = $id('auth-dialog-title');
        if (title) title.textContent = manageAlerts ? 'Sign in for email settings' : 'Sign in';
        $id('auth-digest-opt-in').checked = false;
        dialog.classList.remove('is-hidden');
        dialog.showModal();
        document.getElementById('auth-email')?.focus();
    }

    function closeAuthDialog() {
        var dialog = document.getElementById('auth-dialog');
        if (!dialog?.open) return;
        dialog.close();
        dialog.classList.add('is-hidden');
        const id = isAuthenticated() ? (state.isMobile ? 'm-account-btn' : 'sign-out-btn') :
            (state.isMobile ? 'm-sign-in-btn' : 'sign-in-btn');
        $id(id)?.focus({ preventScroll: true });
    }

    function cycleModalFocus(event) {
        if (event.key !== 'Tab') return;
        const controls = [...event.currentTarget.querySelectorAll('button, a[href], input, select, textarea')]
            .filter(element => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (!first || document.activeElement !== (event.shiftKey ? first : last)) return;
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
    }

    function bindCodeForm(isNewsletter) {
        const dialog = $id(isNewsletter ? 'digest' : 'auth-dialog');
        const form = $id(isNewsletter ? 'newsletter-form' : 'auth-form');
        const section = $id(isNewsletter ? 'otp-section' : 'auth-otp-section');
        if (!dialog || !form || !section) return;
        const emailField = form.querySelector('input[type="email"]');
        const requestButton = form.querySelector('button[type="submit"]');
        const requestStatus = form.querySelector('.newsletter-status');
        const codeField = section.querySelector('input');
        const verifyButton = section.querySelector('button');
        const verifyStatus = section.querySelector('.newsletter-status');
        let pendingEmail;
        let revision = 0;

        function clearCode() {
            revision++;
            pendingEmail = null;
            codeField.value = '';
            section.classList.add('is-hidden');
            for (const status of [requestStatus, verifyStatus]) {
                status.textContent = '';
                status.className = 'newsletter-status is-hidden';
            }
        }

        dialog.addEventListener('close', () => {
            if (dialog.open) return;
            clearCode();
            form.reset();
        });

        form.addEventListener('submit', async event => {
            event.preventDefault();
            if (requestButton.disabled || verifyButton.disabled) return;
            const email = emailField.value.trim();
            if (!isValidEmail(email)) {
                setInlineStatus(requestStatus, 'Please enter a valid email address.', 'error');
                emailField.focus();
                return;
            }

            clearCode();
            const current = revision;
            requestButton.disabled = true;
            try {
                await window.api.requestMagicLink(email, null, isNewsletter || $id('auth-digest-opt-in').checked);
                if (current !== revision || !dialog.open) return;
                pendingEmail = email;
                setInlineStatus(requestStatus, 'Check your inbox for the 6-digit code.', 'success');
                section.classList.remove('is-hidden');
                codeField.focus();
            } catch (err) {
                if (current !== revision || !dialog.open) return;
                const message = /email/i.test(err?.message || '')
                    ? 'Please enter a valid email address.'
                    : 'Could not send a code. Please try again.';
                setInlineStatus(requestStatus, message, 'error');
            } finally {
                requestButton.disabled = false;
            }
        });

        codeField.addEventListener('keydown', event => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            verifyButton.click();
        });
        verifyButton.addEventListener('click', async () => {
            if (verifyButton.disabled || !pendingEmail) return;
            const code = codeField.value.trim();
            if (!/^\d{6}$/.test(code)) {
                setInlineStatus(verifyStatus, 'Enter all 6 digits.', 'error');
                codeField.focus();
                return;
            }
            const current = revision;
            verifyButton.disabled = true;
            try {
                const result = await window.api.verifyOtpCode(pendingEmail, code);
                if (!result?.access_token) throw new Error('Could not sign in. Please try again.');
                const manageAlerts = digestDialogFromHash === dialog && location.hash === '#digest';
                clearCode();
                form.reset();
                window.authFunctions?.updateAuthUI();
                if (!isNewsletter) closeAuthDialog();
                if (manageAlerts) {
                    clearDigestAnchor();
                    openDigestDialog();
                }
            } catch (err) {
                if (current !== revision || !dialog.open) return;
                const message = /network/i.test(err?.message || '')
                    ? 'Check your connection and try again.'
                    : (err?.message || 'Invalid code. Try again.');
                setInlineStatus(verifyStatus, message, 'error');
            } finally {
                verifyButton.disabled = false;
            }
        });
    }

    function bindDomReadyEvents() {
        var undoToastBtn = document.getElementById('undo-toast-btn');
        if (undoToastBtn) {
            undoToastBtn.addEventListener('click', undoLastStatusChange);
        }

        var signOutBtn = document.getElementById('sign-out-btn');
        if (signOutBtn) {
            signOutBtn.addEventListener('click', function() {
                if (window.authFunctions) {
                    window.authFunctions.logout();
                }
            });
        }

        var signInBtn = document.getElementById('sign-in-btn');
        if (signInBtn) {
            signInBtn.addEventListener('click', openAuthDialog);
        }

        document.getElementById('m-sign-in-btn')?.addEventListener('click', openAuthDialog);
        document.getElementById('auth-dialog-close')?.addEventListener('click', closeAuthDialog);
        document.getElementById('auth-dialog-backdrop')?.addEventListener('click', closeAuthDialog);
        document.getElementById('m-account-btn')?.addEventListener('click', function() {
            window.authFunctions?.logout();
        });

        bindCodeForm(false);
        bindCodeForm(true);

        $id('auth-dialog')?.addEventListener('cancel', event => {
            event.preventDefault();
            closeAuthDialog();
        });
        $id('auth-dialog')?.addEventListener('keydown', cycleModalFocus);
    }

    function attachSwipe(wrap, opp) {
        var card = wrap.querySelector('.pp-card');
        var swipeBg = wrap.querySelector('.pp-swipe-bg');
        var saveStamp = wrap.querySelector('.pp-stamp.for-save');
        var passStamp = wrap.querySelector('.pp-stamp.for-pass');
        if (!card || !swipeBg) return;

        let sx = 0;
        let sy = 0;
        let dragging = false;
        let pid = null;
        let moved = false;
        let passing = false;
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

        function resetSwipe() {
            card.style.cssText = reducedMotion.matches ? '' : 'transition: transform 0.2s ease-out';
            swipeBg.className = 'pp-swipe-bg';
            swipeBg.innerHTML = '';
            saveStamp?.classList.remove('is-visible');
            passStamp?.classList.remove('is-visible');
        }

        // A swipe starting on the title must not also open the job on release.
        card.addEventListener('click', function(e) {
            if (e.detail && moved) {
                e.preventDefault();
                e.stopPropagation();
            }
        }, true);

        card.addEventListener('pointerdown', function(e) {
            if (e.button !== 0 || !e.isPrimary || passing) return;
            moved = false;
            const title = e.target.closest('.pp-card-toggle');
            if (!title && !e.target.closest('.pp-swipe-row') && e.target.closest('.pp-card-body, a, button')) return;
            sx = e.clientX;
            sy = e.clientY;
            dragging = true;
            pid = e.pointerId;
            (title || card).setPointerCapture(e.pointerId);
        });

        card.addEventListener('pointermove', function(e) {
            if (!dragging || e.pointerId !== pid) return;
            const dx = e.clientX - sx;
            const dy = e.clientY - sy;
            if (Math.abs(dx) > 8 || Math.abs(dy) > 8) moved = true;

            if (Math.abs(dy) > Math.abs(dx) + 8) {
                dragging = false;
                resetSwipe();
                return;
            }

            if (!moved || reducedMotion.matches) return;
            const tilt = dx * 0.03;
            const opacity = Math.max(0.3, 1 - Math.abs(dx) / 400);
            card.style.cssText = `transform:translateX(${dx}px) rotate(${tilt}deg);opacity:${opacity};transition:none`;
            const stampOpacity = Math.min(1, Math.abs(dx) / 80);

            if (dx > 2) {
                swipeBg.className = 'pp-swipe-bg for-save';
                swipeBg.innerHTML = `<span class="pp-swipe-hint for-save" style="opacity:${stampOpacity}">→ SAVE</span>`;
                saveStamp?.classList.add('is-visible');
                passStamp?.classList.remove('is-visible');
            } else if (dx < -2) {
                swipeBg.className = 'pp-swipe-bg for-pass';
                swipeBg.innerHTML = `<span class="pp-swipe-hint for-pass" style="opacity:${stampOpacity}">PASS ←</span>`;
                passStamp?.classList.add('is-visible');
                saveStamp?.classList.remove('is-visible');
            } else {
                swipeBg.className = 'pp-swipe-bg';
                swipeBg.innerHTML = '';
                saveStamp?.classList.remove('is-visible');
                passStamp?.classList.remove('is-visible');
            }
        });

        const onEnd = function(e) {
            if (!dragging || e.pointerId !== pid) return;
            dragging = false;
            const dx = e.clientX - sx;
            if (Math.abs(dx) <= 80 || Math.abs(e.clientY - sy) > Math.abs(dx)) {
                resetSwipe();
                return;
            }
            moved = true;
            if (dx > 0) {
                resetSwipe();
                recordStatus(opp, 'todo', card);
                return;
            }
            // Use the same status, focus and empty-state handling as the Pass button.
            const account = activeAccount;
            const pass = () => {
                if (account === activeAccount && wrap.isConnected) recordStatus(opp, 'ignored', card);
            };
            if (reducedMotion.matches) {
                pass();
                return;
            }
            passing = true;
            card.style.cssText = 'transform:translateX(-100%);opacity:0;transition:transform 0.2s ease-out,opacity 0.2s ease-out';
            setTimeout(pass, 200);
        };

        card.addEventListener('pointerup', onEnd);
        card.addEventListener('pointercancel', function(e) {
            if (!dragging || e.pointerId !== pid) return;
            dragging = false;
            resetSwipe();
        });
    }

    function openOverlay(opp, opener, showOffice) {
        const overlay = document.getElementById('m-overlay');
        const flipper = document.getElementById('m-overlay-flipper');
        const content = document.getElementById('m-overlay-content');
        if (!overlay || !flipper || !content || overlay.open) return;
        overlayOpener = opener;
        overlay.dataset.opportunityId = String(opp.id);

        const sal = cardPay(opp);
        const { place: loc, fullPlace } = cardLocation(opp, showOffice);
        if (fullPlace) overlay.setAttribute('aria-description', fullPlace);
        else overlay.removeAttribute('aria-description');

        content.innerHTML = '';

        const bar = document.createElement('div');
        bar.className = 'm-overlay-bar';

        const backBtn = document.createElement('button');
        backBtn.className = 'm-overlay-back';
        backBtn.type = 'button';
        backBtn.innerHTML = '<span aria-hidden="true" class="m-overlay-back-icon">←</span>Back to card';
        backBtn.addEventListener('click', closeOverlay);

        bar.appendChild(backBtn);
        content.appendChild(bar);

        const body = document.createElement('div');
        body.className = 'm-overlay-body';

        const co = document.createElement('div');
        co.className = 'm-overlay-co';
        co.textContent = listingEmployer(opp);
        body.appendChild(co);

        const title = document.createElement('h2');
        title.id = 'm-overlay-title';
        title.className = 'm-overlay-title';
        title.textContent = opp.title || '';
        body.appendChild(title);

        const meta = document.createElement('div');
        meta.className = 'm-overlay-meta';
        const facts = [loc, sal, listingDate(opp), updateDate(opp)].filter(Boolean);
        const availability = opp[linkProof] ? (opp[linkProof].replacement ? 'Reposted' : 'Link unavailable')
            : opp.is_active === false ? 'Closed' : '';
        meta.textContent = [...facts, closingLabel(opp), availability].filter(Boolean).join(' · ');
        meta.dataset.afterDeadline = [...facts, 'Deadline passed'].join(' · ');
        body.appendChild(meta);

        const notice = availabilityNotice(opp);
        if (opp[linkProof]) {
            appendPostingChange(body, opp[linkProof]);
        } else if (opp.is_active === true && deadlinePassed(opp)) {
            appendDataCell(body, 'pp-closed-note', 'The application deadline has passed.');
        } else if (notice) appendDataCell(body, 'pp-department', notice);
        const apply = originalLink(opp, true);
        if (apply) body.appendChild(apply);

        if (opp.is_active !== false) {
            const applied = document.createElement('button');
            applied.className = 'm-overlay-applied';
            applied.type = 'button';
            applied.dataset.statusAction = 'applied';
            applied.dataset.opportunityId = String(opp.id);
            applied.dataset.label = 'Mark as applied';
            applied.dataset.selectedLabel = 'Applied ✓ · Undo';
            updateStatusButton(applied, statusFromSnapshot(statusSnapshot(opp.id)));
            applied.addEventListener('click', function() {
                const status = state.appliedIds.has(opp.id) ? null : 'applied';
                recordStatus(opp, status, applied);
                updateStatusButton(applied, status);
                const card = overlayOpener?.closest('.pp-card');
                if (card) updateCardState(card, status);
            });
            body.appendChild(applied);
        }

        appendPostingNotes(opp, body);
        if (state.sharedId !== opp.id) appendMatchReasons(opp, body);
        const primary = keyQualification(opp);
        const opening = listingDescription(opp).slice(0, 240);
        const requirements = [primary, additionalQualification(opp, [primary])]
            .filter(item => item && !opening.includes(item));
        if (requirements.length) {
            const note = document.createElement('div');
            note.className = 'pp-qualification pp-apply-tip';
            appendDataCell(note, 'pp-section-lbl', 'Qualifications');
            for (const item of requirements) {
                const text = document.createElement('p');
                text.textContent = item;
                note.appendChild(text);
            }
            body.appendChild(note);
        }

        const textEl = document.createElement('div');
        textEl.className = 'm-overlay-text';
        renderDescription(opp, textEl);
        body.appendChild(textEl);
        if (state.sharedId === opp.id) appendMatchReasons(opp, body);

        content.appendChild(body);

        overlay.classList.add('is-visible');
        flipper.classList.add('is-open');
        overlay.showModal();
        backBtn.focus({ preventScroll: true });
    }

    function closeOverlay() {
        const overlay = document.getElementById('m-overlay');
        if (!overlay?.open) return;
        overlay.close();
        overlay.classList.remove('is-visible');
        $id('m-overlay-flipper')?.classList.remove('is-open');
        if (overlayOpener?.isConnected) overlayOpener.focus({ preventScroll: true });
        else if (state.isMobile && overlayOpener) focusListing(overlayOpener.closest('.pp-card-wrap')?.dataset.opportunityId);
        else if (state.isMobile) $id('mobile-browse')?.querySelector('input')?.focus({ preventScroll: true });
        overlayOpener = null;
    }

    document.addEventListener('pp:auth-changed', function(e) {
        // auth.js emits once before this page initializes. The startup handler
        // reads the URL, sets the account, then asks auth.js for the current state.
        if (activeAccount === undefined) return;
        handleAuthChanged(e.detail || {});
    });

    let digestDialogFromHash;

    function showDigestSettings() {
        if (location.hash !== '#digest') return;
        if (!isAuthenticated()) {
            digestDialogFromHash = $id('auth-dialog');
            openAuthDialog();
        } else {
            digestDialogFromHash = $id('digest');
            openDigestDialog();
        }
    }

    function clearDigestAnchor(event) {
        // A queued close from an earlier dialog must leave a newly opened link intact.
        if (event && (event.currentTarget !== digestDialogFromHash || event.currentTarget.open)) return;
        digestDialogFromHash = null;
        if (location.hash !== '#digest') return;
        const url = new URL(location.href);
        url.hash = '';
        history.replaceState(history.state, '', url);
    }

    function readBrowseUrl() {
        state.sharedId = state.sharedJob = state.sharedLinkIssue = null;
        state.minScore = getInitialMinScore();
        state.category = getInitialCategory();
        const params = new URLSearchParams(window.location.search);
        state.search = (params.get('q') || '').slice(0, 100);
        state.sort = SORTS.includes(params.get('sort')) ? params.get('sort') : 'recommended';
        state.locationScope = LOCATIONS.includes(params.get('locations')) ? params.get('locations') : 'local';
        state.includeOlder = params.get('older') === '1';
        state.payListed = params.get('pay') === 'listed';
        const id = params.get('job');
        if (params.has('job')) {
            state.sharedId = /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) ? Number(id) : 'invalid';
            state.minScore = DEFAULT_MIN_SCORE;
            state.category = 'all';
            state.search = '';
            state.sort = 'recommended';
            state.locationScope = 'local';
            state.includeOlder = false;
            state.payListed = false;
        }
        setScoreControlValue(state.minScore);
        updateFiltersInUrl();
    }

    window.addEventListener('popstate', event => {
        const fromJob = new URLSearchParams(window.location.search).has('job');
        if (!fromJob && !state.sharedId && !event.state?.fromSharedJob) return;
        clearTimeout(searchTimer);
        closeOverlay();
        state.statusFilter = 'all';
        document.title = BOARD_TITLE;
        readBrowseUrl();
        syncFilterControls();
        loadListings();
    });

    window.addEventListener('storage', event => {
        if (!statusKeys.some(key => event.key === 'pp_guest_' + key)) return;
        if (document.hidden) guestStorageChanged = true;
        else refreshGuestStatuses();
    });
    window.addEventListener('pageshow', updateSelectionLinks);
    document.addEventListener('close', () => {
        if (retainedDeadline) refreshReturnedTab();
    }, true);
    window.addEventListener('pageshow', refreshReturnedTab);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
            updateSelectionLinks();
            refreshReturnedTab();
        }
        if (document.hidden || !guestStorageChanged) return;
        guestStorageChanged = false;
        refreshGuestStatuses();
    });

    window.addEventListener('hashchange', showDigestSettings);
    document.addEventListener('DOMContentLoaded', function() {
        $id('digest')?.addEventListener('close', clearDigestAnchor);
        $id('auth-dialog')?.addEventListener('close', clearDigestAnchor);
        changeAccount();
        startReader();
        renderMobileFilters();
        addProducerSearches();
        updateMobileCounts();
        bindDomReadyEvents();
        $id('m-overlay')?.addEventListener('cancel', event => {
            event.preventDefault();
            closeOverlay();
        });
        $id('m-overlay')?.addEventListener('keydown', cycleModalFocus);

        readBrowseUrl();
        bindEvents();
        updateStatusVisibility();
        if (window.authFunctions) {
            window.authFunctions.updateAuthUI();
        }
        showDigestSettings();
        if (isAuthenticated()) {
            refreshAccountStatuses();
        }
        loadListings();
    });

    var mq = window.matchMedia('(max-width: 767px)');
    mq.addEventListener('change', function(e) {
        if (state.isMobile === e.matches) return;
        state.isMobile = e.matches;
        if (!state.isMobile) {
            closeOverlay();
            $id('m-filter-dialog')?.close();
        }
        renderListings();
    });
})();
