/**
 * API Client for Producer-Producer
 * Handles authentication, token management, and API communication
 */

// NOTE: `api.producer-producer.com` is DNS-only (grey-clouded) in Cloudflare so
// browser fetch() is never bot-challenged; it must stay un-proxied.
// It leads the health probes because `*.fly.dev` appears on tracker blocklists and
// gets silently blocked by some mobile content blockers.
const DEFAULT_LOCAL_API_BASE_URLS = [
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    'http://localhost:8000',
    'http://127.0.0.1:8000',
];
const DEFAULT_PRODUCTION_API_BASE_URLS = [
    'https://api.producer-producer.com',
    'https://producer-producer-api.fly.dev',
    'https://api2.producer-producer.com',
];
// For signed-out listings the first-party api2 domain serves the same
// board. Keep the direct origin and the DNS-only domain as fallbacks. A
// phone can block *.fly.dev, and the original domain can return a 503.
const DEFAULT_PUBLIC_READ_URLS = [...DEFAULT_PRODUCTION_API_BASE_URLS].reverse();
const REQUEST_TIMEOUT_MS = 12000;
const HEALTHCHECK_TIMEOUT_MS = 2500;
const FIRST_PUBLIC_READ_TIMEOUT_MS = 4500;

const TOKEN_KEY = 'pp_auth_token';
const USER_KEY = 'pp_user_data';

function normalizeBaseUrl(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    return trimmed.replace(/\/+$/, '');
}

function parseConfiguredApiBaseUrls(rawValue) {
    if (!rawValue) return [];

    if (Array.isArray(rawValue)) {
        return rawValue.map(normalizeBaseUrl).filter(Boolean);
    }

    if (typeof rawValue === 'string') {
        return rawValue
            .split(',')
            .map(normalizeBaseUrl)
            .filter(Boolean);
    }

    return [];
}

function unique(values) {
    return [...new Set(values)];
}

function getRuntimeConfiguredBaseUrls() {
    const config = window.__PP_CONFIG__ || {};
    const metaTagValue = document.querySelector('meta[name="pp-api-base-url"]')?.content;

    return parseConfiguredApiBaseUrls(
        config.apiBaseUrls || config.apiBaseUrl || window.PP_API_BASE_URLS || window.PP_API_BASE_URL || metaTagValue
    );
}

function getQueryParamConfiguredBaseUrls() {
    const apiParam = new URLSearchParams(window.location.search).get('api');
    if (!apiParam) return [];

    if (apiParam === 'local') {
        return [...DEFAULT_LOCAL_API_BASE_URLS];
    }

    if (apiParam === 'prod' || apiParam === 'production') {
        return [...DEFAULT_PRODUCTION_API_BASE_URLS];
    }

    return parseConfiguredApiBaseUrls(apiParam);
}

function getApiBaseUrls() {
    const queryConfigured = getQueryParamConfiguredBaseUrls();
    if (queryConfigured.length > 0) {
        return unique(queryConfigured);
    }

    // Default to production endpoints even during local frontend dev.
    // Append local fallbacks for convenience if production is unreachable.
    const isLocalHost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const runtimeConfigured = getRuntimeConfiguredBaseUrls();
    const localFallbacks = isLocalHost ? DEFAULT_LOCAL_API_BASE_URLS : [];
    return unique([...runtimeConfigured, ...DEFAULT_PRODUCTION_API_BASE_URLS, ...localFallbacks]);
}

function publicReadUrls(configured, selected) {
    // Never add a host or override a custom list. Development hosts stay last.
    const stock = DEFAULT_PRODUCTION_API_BASE_URLS.every((url, i) => configured[i] === url);
    const urls = stock ? [...DEFAULT_PUBLIC_READ_URLS, ...configured.slice(DEFAULT_PUBLIC_READ_URLS.length)] : configured;
    return selected ? [selected, ...urls.filter(url => url !== selected)] : urls;
}

function isNetworkError(error) {
    if (!error) return false;

    const name = String(error.name || '');
    const message = String(error.message || '');

    if (name === 'TypeError' || name === 'AbortError') {
        return true;
    }

    return /fetch|network|load failed|failed to fetch/i.test(message);
}

function withRequestTimeout(timeoutMs, upstreamSignal) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    if (upstreamSignal) {
        if (upstreamSignal.aborted) {
            controller.abort();
        } else {
            upstreamSignal.addEventListener('abort', () => controller.abort(), { once: true });
        }
    }

    return {
        signal: controller.signal,
        cleanup: () => clearTimeout(timeoutId),
    };
}

class APIClient {
    constructor() {
        this.baseUrls = getApiBaseUrls();
        this.baseUrl = this.baseUrls[0];
        this.baseUrlResolved = false;
        try {
            this.token = localStorage.getItem(TOKEN_KEY);
            this.user = this.loadUser();
        } catch {
            this.token = null;
            this.user = null;
        }
    }

    /**
     * Load user data from localStorage
     */
    loadUser() {
        const userData = localStorage.getItem(USER_KEY);
        if (!userData) return null;
        try {
            return JSON.parse(userData);
        } catch (err) {
            console.error('Failed to parse user data:', err);
            return null;
        }
    }

    /**
     * Save user data to localStorage
     */
    saveUser(user) {
        this.user = user;
        localStorage.setItem(USER_KEY, JSON.stringify(user));
    }

    /**
     * Check if user is authenticated
     */
    isAuthenticated() {
        return !!this.token && !!this.user;
    }

    /**
     * Get current user
     */
    getCurrentUser() {
        return this.user;
    }

    /**
     * Provide API connection diagnostics for UI error reporting.
     */
    getNetworkDiagnostics() {
        return {
            activeBaseUrl: this.baseUrl,
            candidateBaseUrls: [...this.baseUrls],
            baseUrlResolved: this.baseUrlResolved,
        };
    }

    /**
     * Switch to the next configured API base URL.
     */
    switchToNextBaseUrl(currentBaseUrl) {
        const currentIndex = this.baseUrls.indexOf(currentBaseUrl);
        if (currentIndex < 0) return false;

        const nextIndex = currentIndex + 1;
        if (nextIndex >= this.baseUrls.length) return false;

        this.baseUrl = this.baseUrls[nextIndex];
        this.baseUrlResolved = true;
        return true;
    }

    /**
     * Set authentication token
     */
    setToken(token) {
        this.token = token;
        localStorage.setItem(TOKEN_KEY, token);
    }

    /**
     * Clear authentication
     */
    logout() {
        this.token = null;
        this.user = null;
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
    }

    /**
     * Select a reachable API host when multiple candidates are configured.
     */
    async resolveBaseUrl() {
        if (this.baseUrlResolved || this.baseUrls.length <= 1) {
            this.baseUrlResolved = true;
            return;
        }

        for (const candidate of this.baseUrls) {
            const { signal, cleanup } = withRequestTimeout(HEALTHCHECK_TIMEOUT_MS);
            try {
                const response = await fetch(`${candidate}/health`, {
                    method: 'GET',
                    signal,
                });

                if (response.ok) {
                    this.baseUrl = candidate;
                    this.baseUrlResolved = true;
                    return;
                }
            } catch (_) {
                // Try the next candidate host.
            } finally {
                cleanup();
            }
        }

        this.baseUrlResolved = true;
    }

    /**
     * Parse response body safely for both JSON and non-JSON responses.
     */
    async parseResponseBody(response) {
        if (response.status === 204) {
            return null;
        }

        const contentType = response.headers.get('content-type') || '';
        const isJson = contentType.includes('application/json');

        if (isJson) {
            try {
                return await response.json();
            } catch (_) {
                return null;
            }
        }

        const text = await response.text();
        return text || null;
    }

    /**
     * Build a user-safe, actionable API error message for non-2xx responses.
     */
    buildHttpErrorMessage(response, body) {
        if (body && typeof body === 'object' && typeof body.detail === 'string') {
            return body.detail;
        }

        if (typeof body === 'string' && body.trim()) {
            return body.trim();
        }

        return `HTTP ${response.status}: ${response.statusText}`;
    }

    /**
     * Make HTTP request with error handling
     */
    async request(endpoint, options = {}) {
        // The initial public request can select a working server itself.
        // Keep the health probe for authenticated calls and writes.
        const publicRead = !this.token && options.method === 'GET' &&
            DEFAULT_PRODUCTION_API_BASE_URLS.includes(this.baseUrl) &&
            /^\/opportunities\/(?:feed(?:\?.*)?|\d+)$/.test(endpoint);
        const initialRead = !this.baseUrlResolved && publicRead;
        const isFeed = endpoint.startsWith('/opportunities/feed');
        if (!initialRead) await this.resolveBaseUrl();

        const triedBaseUrls = [];
        const maxAttempts = Math.max(this.baseUrls.length, 1);
        // Regional jobs, older posts and tracked jobs can load in parallel.
        // Another request must not move this one past a host it hasn't tried
        // or back to one it already tried. Remember only a validated reply.
        const publicHosts = publicRead ? publicReadUrls(this.baseUrls, initialRead ? null : this.baseUrl) : null;

        for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
            const activeBaseUrl = publicRead ? publicHosts[attempt] : this.baseUrl;
            const tryNext = () => publicRead ? attempt + 1 < publicHosts.length : this.switchToNextBaseUrl(activeBaseUrl);
            triedBaseUrls.push(activeBaseUrl);

            const url = `${activeBaseUrl}${endpoint}`;
            const headers = {
                // A JSON header on public reads triggers an unnecessary CORS preflight.
                ...(options.body == null ? {} : { 'Content-Type': 'application/json' }),
                ...options.headers,
            };

            // Add auth token if available
            if (this.token && !publicRead) {
                headers['Authorization'] = `Bearer ${this.token}`;
            }

            const config = {
                ...options,
                headers,
            };

            const timeout = initialRead && this.baseUrls.length > 1 ? FIRST_PUBLIC_READ_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
            const { signal, cleanup } = withRequestTimeout(timeout, config.signal);
            config.signal = signal;
            let badPublicReply = false;

            try {
                const response = await fetch(url, config);

                // The host can fail on a later regional or older page even after
                // the first public page succeeded. Never retry writes or a 429.
                if (publicRead && [502, 503, 504].includes(response.status)) {
                    if (tryNext()) continue;
                    badPublicReply = true;
                }
                // Handle 401 Unauthorized. Auth verification endpoints return
                // 401 for a bad/expired code or link — surface that detail
                // instead of nuking the current session.
                const isAuthAttempt = endpoint.startsWith('/auth/verify') || endpoint.startsWith('/auth/magic-link');
                if (response.status === 401 && !isAuthAttempt) {
                    this.logout();
                    throw new Error('Authentication required. Please log in again.');
                }

                const data = await this.parseResponseBody(response);
                if (response.status === 404 && options.method === 'GET' && /^\/opportunities\/\d+$/.test(endpoint)) {
                    // Only a specific job response establishes that a posting is missing.
                    const detail = typeof data === 'string' ? data : data?.detail;
                    if (typeof detail !== 'string' || !/^(?:Opportunity not found|Closed)\.?$/i.test(detail.trim())) {
                        if (publicRead && tryNext()) continue;
                        badPublicReply = publicRead;
                        throw new Error('Could not read the job response.');
                    }
                    if (publicRead) {
                        this.baseUrl = activeBaseUrl;
                        this.baseUrlResolved = true;
                    }
                }
                if (publicRead && response.ok) {
                    // A gateway can return a maintenance page with HTTP 200.
                    const valid = isFeed ? Array.isArray(data) : data?.id === Number(endpoint.split('/').pop()) &&
                        typeof data.is_active === 'boolean' && data.filter_status !== undefined;
                    if (!valid) {
                        if (tryNext()) continue;
                        badPublicReply = publicRead;
                        throw new Error('Could not read the job response.');
                    }
                    this.baseUrl = activeBaseUrl;
                    this.baseUrlResolved = true;
                }

                if (!response.ok) {
                    const error = new Error(this.buildHttpErrorMessage(response, data));
                    error.status = response.status;
                    throw error;
                }

                return data;
            } catch (err) {
                const networkError = !err.status && isNetworkError(err);
                if (networkError && tryNext()) continue;
                if ((initialRead && (isFeed || err.status !== 404)) || badPublicReply || (publicRead && networkError)) {
                    // A user-initiated retry should start from the first host again.
                    this.baseUrl = this.baseUrls[0];
                    this.baseUrlResolved = false;
                }
                if (!networkError) throw err;
                throw new Error(
                    `Network error while contacting API. Tried: ${triedBaseUrls.join(', ')}.`
                );
            } finally {
                cleanup();
            }
        }

        throw new Error(`Network error while contacting API. Tried: ${triedBaseUrls.join(', ')}.`);
    }

    /**
     * Auth: Request magic link
     */
    async requestMagicLink(email, purpose, digestOptIn = false) {
        const body = purpose ? { email, purpose } : { email };
        if (digestOptIn) body.digest_opt_in = true;
        return await this.request('/auth/magic-link', {
            method: 'POST',
            body: JSON.stringify(body),
        });
    }

    /**
     * Auth: Verify OTP code
     */
    async verifyOtpCode(email, code) {
        const data = await this.request('/auth/verify-code', {
            method: 'POST',
            body: JSON.stringify({ email, code }),
        });
        this.setToken(data.access_token);
        this.saveUser(data.user);
        return data;
    }

    /**
     * Auth: Verify magic link token
     */
    async verifyMagicLink(token) {
        const data = await this.request(`/auth/verify?token=${token}`, {
            method: 'GET',
        });

        // Store token and user data
        this.setToken(data.access_token);
        this.saveUser(data.user);

        return data;
    }

    /**
     * Auth: Get current user info
     */
    async getMe() {
        const data = await this.request('/auth/me', {
            method: 'GET',
        });
        this.saveUser(data);
        return data;
    }

    /**
     * Users: Get user profile
     */
    async getUserProfile() {
        return await this.request('/users/me', {
            method: 'GET',
        });
    }

    /**
     * Users: Update user profile
     */
    async updateUserProfile(updates) {
        return await this.request('/users/me', {
            method: 'PUT',
            body: JSON.stringify(updates),
        });
    }

    /**
     * Users: Get user configuration
     */
    async getUserConfig() {
        return await this.request('/users/me/config', {
            method: 'GET',
        });
    }

    /**
     * Users: Update user configuration
     */
    async updateUserConfig(config) {
        return await this.request('/users/me/config', {
            method: 'PUT',
            body: JSON.stringify(config),
        });
    }

    /**
     * Digest: Unsubscribe using an email-scoped token
     */
    async unsubscribeDigest(token) {
        const query = new URLSearchParams({ token });
        return await this.request(`/users/digest/unsubscribe?${query.toString()}`, {
            method: 'POST',
        });
    }

    /**
     * Opportunities: Get public ranked feed (no auth required)
     */
    async getOpportunityFeed(params = {}) {
        const queryParams = new URLSearchParams();

        if (params.min_score !== undefined && params.min_score !== null) {
            queryParams.append('min_score', params.min_score);
        }
        if (params.compact === true) queryParams.append('compact', 'true');
        if (params.filter_status) queryParams.append('filter_status', params.filter_status);
        if (['updated', 'older'].includes(params.window)) queryParams.append('window', params.window);
        if (params.limit) queryParams.append('limit', params.limit);
        if (params.offset) queryParams.append('offset', params.offset);
        if (params.company_id) queryParams.append('company_id', params.company_id);

        const queryString = queryParams.toString();
        const endpoint = `/opportunities/feed${queryString ? '?' + queryString : ''}`;

        return await this.request(endpoint, {
            method: 'GET',
        });
    }

    /**
     * Opportunities: Get personalized opportunities
     */
    async getOpportunitiesForMe(params = {}) {
        const queryParams = new URLSearchParams();

        if (params.status_filter) {
            queryParams.append('status_filter', params.status_filter);
        } else if (params.status) {
            queryParams.append('status_filter', params.status);
        }
        if (params.min_score !== undefined) queryParams.append('min_score', params.min_score);
        if (params.limit) queryParams.append('limit', params.limit);
        if (params.offset) queryParams.append('offset', params.offset);

        const queryString = queryParams.toString();
        const endpoint = `/opportunities/for-me${queryString ? '?' + queryString : ''}`;

        return await this.request(endpoint, {
            method: 'GET',
        });
    }

    /**
     * Opportunities: Get user's opportunities with status
     */
    async getUserOpportunities(params = {}) {
        const queryParams = new URLSearchParams();

        if (params.status_filter) {
            queryParams.append('status_filter', params.status_filter);
        } else if (params.status) {
            queryParams.append('status_filter', params.status);
        }
        if (params.limit) queryParams.append('limit', params.limit);
        if (params.offset) queryParams.append('offset', params.offset);

        const queryString = queryParams.toString();
        const endpoint = `/users/me/opportunities${queryString ? '?' + queryString : ''}`;

        return await this.request(endpoint, {
            method: 'GET',
        });
    }

    async getOpportunityStatuses() {
        return this.request('/users/me/opportunities/statuses', { method: 'GET', cache: 'no-store' });
    }

    async clearOpportunityStatus(opportunityId) {
        return this.request(`/users/me/opportunities/${opportunityId}`, { method: 'DELETE' });
    }

    /**
     * Opportunities: Update opportunity status
     */
    async updateOpportunityStatus(opportunityId, status, options = {}) {
        const body = { status };
        if (options.score !== undefined && options.score !== null) {
            body.score = options.score;
        }
        if (options.ignore_reason !== undefined) {
            body.ignore_reason = options.ignore_reason;
        }

        return await this.request(`/users/me/opportunities/${opportunityId}`, {
            method: 'PUT',
            body: JSON.stringify(body),
        });
    }

    /**
     * Opportunities: Get single opportunity
     */
    async getOpportunity(id) {
        return await this.request(`/opportunities/${id}`, {
            method: 'GET',
        });
    }

    /**
     * Opportunities: Evaluate opportunity for current user
     */
    async evaluateOpportunity(id) {
        return await this.request(`/opportunities/${id}/evaluate`, {
            method: 'POST',
        });
    }

    /**
     * Health check
     */
    async healthCheck() {
        return await this.request('/health', {
            method: 'GET',
        });
    }

    /**
     * Stats: public aggregate stats
     */
    async getPublicStats() {
        return await this.request('/stats', { method: 'GET' });
    }

    /**
     * Stats: growth time-series
     */
    async getGrowthStats() {
        return await this.request('/stats/growth', { method: 'GET' });
    }

    /**
     * Stats: admin-only stats
     */
    async getAdminStats() {
        return await this.request('/stats/admin', { method: 'GET' });
    }

    /**
     * Admin: aggregated status (health + GitHub + BetterStack)
     */
    async getAdminStatus() {
        return await this.request('/admin/status', { method: 'GET' });
    }

    /**
     * Admin: GitHub workflow runs (60s cached server-side)
     */
    async getGithubWorkflows() {
        return await this.request('/admin/github/workflows', { method: 'GET' });
    }

    /**
     * Admin: failed GitHub workflow runs
     */
    async getGithubFailedRuns() {
        return await this.request('/admin/github/runs/failed', { method: 'GET' });
    }

    /**
     * Admin: open GitHub issues
     */
    async getGithubIssues() {
        return await this.request('/admin/github/issues', { method: 'GET' });
    }

    /**
     * Admin: accurate open issue + PR counts via Search API
     */
    async getGithubIssueCounts() {
        return await this.request('/admin/github/issue-counts', { method: 'GET' });
    }

    /**
     * Admin: BetterStack monitor list
     */
    async getBetterStackUptime() {
        return await this.request('/admin/uptime/betterstack', { method: 'GET' });
    }
}

// Create singleton instance
const api = new APIClient();

// Export for use in other scripts
window.api = api;
