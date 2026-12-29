// Public salary records are intentionally separate from the ordinary job feed.
// Only use the employer links and fields supplied by this response.
const endpoint = 'https://api2.producer-producer.com/v1/opportunities/producer-pay';
const employerUrl = /^https:\/\/job-boards\.greenhouse\.io\/(?:hearst|nationalpublicradioinc|thenewyorktimes)\/jobs\/[1-9]\d*$/;
const bases = new Set(['base salary', 'salary range', 'scheduled annual pay']);
const states = new Set(('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT ' +
    'NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY').split(' '));
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const deadline = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
});

function timestamp(value) {
    if (typeof value !== 'string') return NaN;
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/);
    if (!match) return NaN;
    const [, year, month, day] = match.map(Number);
    // Date.parse can silently roll February 30 into March.
    if (new Date(Date.UTC(year, month - 1, day)).getUTCDate() !== day || month < 1 || month > 12) return NaN;
    return Date.parse(value);
}

function valid(row, now) {
    if (!row || typeof row !== 'object' || !['title', 'company_name', 'city', 'state', 'url'].every(key =>
        typeof row[key] === 'string' && row[key].trim() && !/[\u0000-\u001f\u007f]/.test(row[key]))) return false;
    if (!states.has(row.state) || !employerUrl.test(row.url) || !bases.has(row.pay_basis)) return false;
    const low = row.salary_min;
    const high = row.salary_max;
    if (!Number.isSafeInteger(low) || !Number.isSafeInteger(high) || low <= 0 || high < low || high >= 100000) return false;
    const checked = timestamp(row.board_checked_at);
    const end = timestamp(row.expires_at);
    if (!(checked <= now && now < end && end <= checked + 48 * 3600000)) return false;
    return row.closing_at === null || timestamp(row.closing_at) > now;
}

function add(parent, tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    parent.appendChild(element);
    return element;
}

function render(edition, rows) {
    const now = Date.now();
    const fragment = document.createDocumentFragment();
    add(fragment, 'p', 'Annual pay · Employer links', 'byline');
    const groups = new Map();
    const seen = new Set();
    for (const row of rows) {
        if (!valid(row, now) || seen.has(row.url)) continue;
        seen.add(row.url);
        const place = row.city.trim() + ', ' + row.state;
        if (!groups.has(place)) {
            const section = add(fragment, 'section');
            const heading = add(section, 'h2', place);
            heading.id = 'place-' + groups.size;
            section.setAttribute('aria-labelledby', heading.id);
            groups.set(place, section);
        }
        const job = add(groups.get(place), 'article');
        job.dataset.checked = row.board_checked_at;
        job.dataset.until = row.closing_at && timestamp(row.closing_at) < timestamp(row.expires_at)
            ? row.closing_at : row.expires_at;
        const title = add(job, 'h3');
        const link = add(title, 'a', row.company_name.trim() + ' · ' + row.title.trim());
        link.href = row.url;
        const pay = dollars.format(row.salary_min) + (row.salary_max === row.salary_min ? '' : '–' + dollars.format(row.salary_max));
        add(job, 'p', pay + ' · ' + row.pay_basis, 'pay');
        if (row.closing_at) {
            const note = add(job, 'p', 'Apply by ', 'note');
            const parts = Object.fromEntries(deadline.formatToParts(timestamp(row.closing_at)).map(part => [part.type, part.value]));
            const label = parts.month + ' ' + parts.day + ', ' + parts.year + ' at ' + parts.hour + ':' + parts.minute +
                (parts.dayPeriod === 'AM' ? ' a.m.' : ' p.m.') + ' ET';
            const time = add(note, 'time', label);
            time.dateTime = row.closing_at;
        }
    }
    // A successful response replaces the whole selection, including an empty
    // response. Never merge in stale instructions based on a matching URL.
    edition.replaceChildren(fragment);
    edition.removeAttribute('data-checked');
    document.getElementById('expired').textContent = 'No verified openings under $100k right now.';
}

export async function loadProducerPay(edition) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    try {
        const response = await fetch(endpoint, {
            credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
            redirect: 'error', signal: controller.signal,
        });
        if (!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') || '')) return;
        const data = await response.json();
        if (!Array.isArray(data)) {
            edition.replaceChildren();
            document.getElementById('expired').textContent = 'Couldn’t verify these openings. Try again or browse producer jobs below.';
            return;
        }
        render(edition, data);
    } finally {
        clearTimeout(timeout);
    }
}
