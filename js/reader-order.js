// Optional guest reading order. The planner works only on the final recommended
// rows and returns a copy. The dialog owns all explicit reading preferences.
(function (root) {
    'use strict';

    const views = root.ppBoardViews || (typeof module !== 'undefined' ? require('./view-rules').ppBoardViews : null);
    const expanded = rule => views && rule && (views.isRole(rule.focus) ||
        ['remote', 'pay', 'recent', 'compact', 'hideDates', 'reasons'].some(key => rule[key] === true));
    const topics = ['none', 'podcast', 'video', 'news', 'social'];
    const later = [...topics, 'marketing', 'assistant'];
    const levels = ['work', 'experience', 'board'];
    const prior = new Map([
        ['v1.podcast.keep', '3.podcast.board.keep.any.none'],
        ['v1.podcast.title', '3.podcast.board.titles.any.none'],
        ['v2.podcast.work', '3.podcast.work.keep.any.none'],
        ['v2.podcast.work.title', '3.podcast.work.titles.any.none'],
        ['v2.podcast.experience', '3.podcast.experience.keep.any.none'],
        ['v2.podcast.experience.title', '3.podcast.experience.titles.any.none'],
    ]);

    // Rebuild the entire wire value, even for a link produced on this page.
    // No free text, URL parameters, job IDs, filters or account state.
    function encode(rule) {
        if (expanded(rule)) {
            const choice = views.tokens({ ...views.defaults, ...rule });
            return choice ? '4.' + choice : '';
        }
        if (!rule || !topics.includes(rule.focus) || !levels.includes(rule.evidence) ||
            !later.includes(rule.later) || typeof rule.soon !== 'boolean' || typeof rule.titles !== 'boolean') return '';
        if (rule.focus === 'none' && (rule.titles || rule.evidence !== 'work' || (!rule.soon && rule.later === 'none'))) return '';
        if (rule.focus !== 'none' && rule.focus === rule.later) return '';
        return ['3', rule.focus, rule.evidence, rule.titles ? 'titles' : 'keep', rule.soon ? 'soon' : 'any', rule.later].join('.');
    }

    function decode(raw) {
        if (views && typeof raw === 'string' && raw.startsWith('4.')) {
            const rule = views.readTokens(raw.slice(2));
            return rule && raw === encode(rule) ? rule : null;
        }
        if (typeof raw !== 'string' || raw.length > 77) return null;
        const value = prior.get(raw) || raw;
        const [, focus, evidence, first, dates, low] = value.split('.');
        const rule = { focus, evidence, titles: first === 'titles', soon: dates === 'soon', later: low };
        return encode(rule) === value && value ? rule : null;
    }

    const names = views?.names || { podcast: 'Podcast', video: 'Video', news: 'News', social: 'Social',
        marketing: 'Marketing & sales', assistant: 'Assistant' };
    const titles = {
        podcast: /\b(?:podcasts?|podcasting|vodcasts?)\b/i,
        video: /\b(?:videos?|videographer|film(?:maker)?|television|tv|cinematographer|multimedia|broadcast)\b(?! games?\b)/i,
        news: /\b(?:news(?:room|cast|letter)?|journalis[mt]|reporter|editorial|anchor|investigations?|breaking news)\b/i,
        social: /\b(?:social(?! (?:responsibility|impact|and environmental|worker|services))|youtube|tiktok|instagram|reels)\b/i,
        marketing: /\b(?:market(?:ing|er)|promotions?|sales|sponsored|advertising|promo(?:s|tional)?|brand partnerships?)\b/i,
        assistant: /\b(?:assistants?|assistants? to|asst\.?)\b/i,
    };

    // A preference can change rank only. Do not change the filter, feed or
    // the objects used to render links, salaries, dates and personal actions.
    // Equal keys always retain the board's recommended order.
    function plan(jobs, code, facts) {
        const rule = decode(code);
        if (!rule || !Array.isArray(jobs) || !jobs.length) return null;
        const seen = new Set();
        const rows = [];
        for (const job of jobs) {
            if (!job || !Number.isSafeInteger(job.id) || job.id < 1 || seen.has(job.id) ||
                typeof job.title !== 'string' || !job.title.trim()) return null;
            seen.add(job.id);
            const proof = rule.focus === 'none' ? null : facts.evidence(job, rule.focus);
            const first = Boolean(proof && (proof.kind === 'title' || proof.kind === 'duty' ||
                rule.evidence === 'board' || (rule.evidence === 'experience' && proof.kind === 'experience')));
            const title = first && rule.titles && proof.kind === 'title';
            const lower = rule.later !== 'none' && titles[rule.later].test(job.title);
            const due = rule.soon ? facts.deadline(job) : null;
            const group = first ? title ? 0 : 1 : lower ? 3 : 2;
            // Keep the listing's own remote designation, including any
            // geographic restrictions. A mention in the description isn't enough.
            const remote = rule.remote && job.is_remote === true ? 1 : 0;
            const paid = rule.pay && facts.paid(job) ? 1 : 0;
            const recent = rule.recent && facts.recent(job) ? 1 : 0;
            rows.push({ job, from: rows.length + 1, group, first, lower, proof, due, remote, paid, recent });
        }
        rows.sort((a, b) => a.group - b.group ||
            (a.due?.day ?? Infinity) - (b.due?.day ?? Infinity) ||
            b.remote - a.remote || b.paid - a.paid || b.recent - a.recent || a.from - b.from);
        let changed = 0;
        for (let index = 0; index < rows.length; index++) {
            const row = rows[index];
            row.to = index + 1;
            if (row.from !== row.to) changed++;
        }
        return { rule, rows, changed, jobs: rows.map(row => row.job) };
    }

    function shortExcerpt(line, phrase) {
        if (!line) return '';
        if (line.length <= 145) return line;
        // Allow a complete assignment or requirement to run slightly longer
        // than a generic quote so its subject and qualifiers remain visible.
        if (line.length <= 180 && /^(?:(?:the|a) (?:executive|senior|line) producer (?:is|will)|(?:serve as|we are seeking) (?:a|an) .{0,35}producer\b|produce original news content\b|\d{1,2}\+? years? (?:of )?(?:[a-z]+ ){0,2}experience\b)/i.test(line)) return line;
        // Each proof is a verbatim slice of the same line.
        const index = Math.max(0, line.indexOf(phrase));
        const start = Math.min(Math.max(0, index - 54), line.length - 145);
        const end = Math.min(start + 145, line.length);
        const before = start ? '…' : '';
        const after = end < line.length ? '…' : '';
        const fragment = line.slice(start, end);
        const left = start ? fragment.replace(/^\S+\s+/, '') : fragment;
        return before + (after ? left.replace(/\s+\S+$/, '') : left) + after;
    }

    // Only promote a direct assignment when the show or a part of the show
    // is the object. "Produce ads for our podcast" describes different work.
    const makePodcast = /\b(?:produc(?:e|ing)|edit(?:s|ing)?|record(?:s|ing)?|host(?:s|ing)?|mix(?:es|ing)?|creat(?:e|ing)|launch(?:es|ing)?|develop(?:s|ing)?|writ(?:e|ing)|script(?:s|ing)?|book guests for|direct(?:s|ing)?|engineer|cut(?:ting)?|assemble|pitch|oversee|manage|run|lead|film|shoot)\b/gi;
    const showParts = /^(?:episodes?|audio|scripts?|segments?|guests?|interviews?|recordings?|sessions?|series|shows?|tapings?|production|editing|mixing|episodes?' transcripts?)\b/i;
    const supportingWork = /\b(?:distribution|marketing|sales|analytics|artwork|graphics?|logos?|ads?|promo\w*|campaigns?|trailers?|sponsors?\w*|partnerships?|assets?|accounts?|branding|decks?|audiences?|clips?|sales|team|business|budgets?|strategy|platforms?|brand awareness)\b/i;
    const otherObject = /^(?:designs?|illustrations?|artwork|cover art|creative assets?|graphics?|advertis\w*|newsletters?|thumbnails?|apps?|division|group|workflows?|departments?|teams?|social|feeds?|websites?|exposure|talent|networks?|staff|writers?|ads?|trafficking|software|platforms?|calendar|producers?|brand|channels?|formats?|editing tools|launch events?|promos?|festival|sales|marketing|audiences?|launches?|industry|events?|logos?|sponsorships?|listeners?|clients?|business|strateg(?:y|ies)|advertis\w*|operations|metrics|data|equipment|strategy|art|host|artwork|partnerships?|content marketing|budgets?|administration|company|market|studio space|social|artwork|management)\b/i;

    function showDuty(before, after) {
        for (const verb of before.matchAll(makePodcast)) {
            const subject = before.slice(0, verb.index);
            if (/\b(?:company|network|newsroom|department|team|organization|host of|producer of|work of|which|that|who|we|they|we also|we may|we regularly)\s*$/i.test(subject)) continue;
            const middle = before.slice(verb.index + verb[0].length).trim();
            const tail = after.replace(/^[\s-]+/, '');
            if (supportingWork.test(middle) || otherObject.test(tail)) continue;
            // Limit the distance and the nouns that can introduce the show.
            if (/\b(?:across|including|among|events?|photos?|assets?|materials?|products?|team|transcripts?|clippings?|content|opportunities|photos?|segments? from|audience|app|brand|platforms?|assets?|talent|descriptions?|metadata|programming for|copy|campaigns?|decks?|promoting)\b/i.test(middle)) continue;
            const length = middle.split(/\s+/).length;
            if (length > 10 || /[;:.,/?]/.test(middle)) continue;
            if (/\b(?:for|on|of|from|about|including|with|around|to)\b/i.test(middle) &&
                !/\b(?:interviews?|guests?|stories|script(?:s|writing)?|audio|taping|production|mixing|edit(?:ing)?|recording|episodes?|segments?)\s+(?:of|for|on)\b/i.test(middle) &&
                !/^(?:book guests for|pitch stories for)$/i.test(verb[0])) continue;
            // Booking or managing the production is different from handling the business.
            if (/^(?:manage|oversee|lead|run|coordinate|book|write|pitch|develop|script)$/i.test(verb[0]) &&
                !/\b(?:episodes?|production|show|series|guests?|recording|taping|editing|stories|scripts?|audio|mixing)\b/i.test(middle) &&
                !showParts.test(tail) && !/^(?:pitch|develop|script|book guests for)$/i.test(verb[0])) continue;
            if (length <= 5 || showParts.test(tail) ||
                /\b(?:production|recording|mixing|editing|stories|audio|scripts?|guests?|interviews?|episodes?|taping)\b/i.test(middle)) return true;
        }
        return false;
    }

    // Employer copy can name the show between the assignment and its
    // format, e.g. "Producer for The Forecast, our weekly news podcast".
    // Require the job's own role, a bounded series name and the format.
    // This branch must never infer an assignment from employer boilerplate.
    function assignedShow(job, before, after) {
        if (otherObject.test(after.trimStart())) return false;
        const routine = /\b(?:company|agency|team|group|network|you won't|formerly|used to|was|were|worked|assisted|previous)\b/i;
        if (/\b(?:shoot(?:ing)?|film(?:ing)?|taping|record(?:ing)?) for (?:news|broadcast) and\s*$/i.test(before) &&
            !routine.test(before) && /^\s+(?:videos?|episodes?)\b/i.test(after)) return true;
        if (/\bcoordinate (?:scheduling and )?production (?:needs|logistics) for\s*$/i.test(before) &&
            !routine.test(before) && /^(?:[\s‑-]+video)?\s+(?:shoots?|tapings?|recordings?|episodes?)\b/i.test(after)) return true;
        if (!/\bproducer\b/i.test(job.title)) return false;
        const link = before.match(/\b(?:producer (?:for|of|to help (?:with production of|shape the future of))|help with production of|responsible for (?:recording|production of))\s+(.{2,92})$/i);
        if (!link || routine.test(before.slice(0, link.index))) return false;
        const name = link[1].match(/^([A-Z0-9][^;!?]{1,68}),\s+(?:an?|our|the|[\p{L}\p{N} -]{1,28}['’]s)\s+(?:[a-z-]+\s+){0,5}$/u);
        if (!name) return false;
        // A named assignment repeated in the title is useful even if the
        // subtitle contains a business term, e.g. "Firm Finance: The Market".
        const series = name[1].split(':')[0].trim();
        if (series.length >= 8 && job.title.trimEnd().endsWith(', ' + series) &&
            !/\b(?:ads?|sales|marketing|promo\w*|trailers?|clients?|sponsorship)\b/i.test(series)) return true;
        return !supportingWork.test(before) &&
            !/\b(?:clients?|company|network|studio|creator|broadcast|team|department|talent|products?|content|sponsors?|agency|posters?|artwork|branding|promot\w*|trailers?|advertis\w*|communications?|graphics?|outreach|media|working|another)\b/i.test(name[1]);
    }

    function spokenWork(job, body, ignore) {
        const keep = (kind, label, quote = '') => ({ kind, label, quote });
        const podcastTerm = titles.podcast;
        // Preserve the employer's own words. A later explicit assignment can
        // outweigh earlier experience in the same sentence or bullet.
        const parts = body.split(/\n+|[•●▪;]+|(?<=[.!?])\s+|,\s+(?=but\s+you|then\s+)|\s+(?=(?:What You’ll Do|Responsibilities|You will|You’ll)\b)/);
        let mention, experience, channels;
        for (const part of parts) {
            const term = part.match(podcastTerm);
            if (!term) continue;
            const line = part.trim();
            // Quote the posting verbatim, omitting a section heading and a
            // list of examples that follows a complete assignment.
            const context = line.replace(/^(?:responsibilities|what you(?:'ll|’ll| will) do)\s*[:–-]?\s+/i, '');
            const clause = context.match(/^.{10,96}?\b(?:podcast|vodcast)s?(?=:\s)/i)?.[0];
            const snippet = clause || shortExcerpt(context, term[0]);
            mention ||= snippet;
            if (ignore(line)) continue;
            const start = line.search(podcastTerm);
            const end = start + term[0].length;
            const left = line.slice(Math.max(0, start - 125), start);
            const right = line.slice(end, end + 72);
            if (/\b(?:no|not|never|won['’]t|without|needn['’]t|rather than|doesn['’]t|no need|don['’]t)\b/i.test(left) ||
                /^(?:(?: |-)[a-z]+){0,4}\s+(?:is |are )?(?:optional|not (?:required|necessary|needed)|unnecessary|isn['’]t required)\b/i.test(right)) continue;
            if (/\b(?:experienced?|examples|background|familiarity|knowledge|skills?|ability|track record|history|years?|portfolio|understanding|proficiency|interest|prior (?:work|role)|qualifications?|previously|have (?:produced|edited|recorded|hosted))\b/i.test(left) ||
                /^(?:[\s-]+(?:production|editing))? (?:experience|(?:is |are )?(?:required|a plus|preferred))\b/i.test(right)) {
                experience ||= snippet;
                continue;
            }
            if (/\b(?:publish|post|distribute|distribution|syndicat\w+|channels?|platforms?|formats?|social media|(?:web|TV|video|radio|print|broadcast|social),|(?:podcasts?|vodcasts?), (?:and )?(?:web|social|print|linear|video)|(?:campaigns?|ads?|trailers?|promos?|marketing|advertising) for)\b/i.test(line)) {
                channels ||= snippet;
            }
            if (showDuty(left, right) || assignedShow(job, left, right) || /^podcast production:\s*(?:record|edit|produce|oversee|host)\b/i.test(line)) {
                return keep('duty', 'Production duty', snippet);
            }
        }
        if (experience) return keep('experience', 'Experience requested', experience);
        if (channels) return keep('channel', 'One of several formats', channels);
        if (mention) return keep('mention', 'Mention in the listing', mention);
        if (podcastTerm.test(job.department)) return keep('mention', 'In the department', job.department);
        return null;
    }

    // Board tags are deliberately a separate, wider option. For the
    // narrower settings, a format list, team bio, software name or previous
    // work sample cannot establish a current assignment.
    // A delivery channel, tool or team on its own isn't a duty. Pair a
    // work verb with its object in the same clause. "Lead the coverage"
    // and "lead effectively during the coverage" are different claims.
    const assignments = {
        video: /\b(?:support|produce|direct|create|edit|shoot|film|publish|cut|oversee|lead|develop|script(?!s)|pitch|make|record|assemble|select|capture|co-produce)s?\s+((?:[\w-]+\s+){0,5}?)(?:videos?|films?|tv shows?|television segments?|reels)\b(?![\s-]+(?:games?|calls?|experiences?|equipment|software|team|platform|ads?|campaigns?|distribution|marketing|production tools|workflow|editing skills|departments?|calendar|division|packages? for sponsors?))/ig,
        news: /\b(?:cover|report|write|assign|research|pitch|oversee|produce|edit|develop|break|lead|manage|direct|coordinate|anchor|supervise)s?\s+((?:[\w-]+\s+){0,4}?)(?:news(?:cast|room)?|newscasts?|headlines?|breaking stories|investigative (?:stories|reporting)|editorial coverage|news coverage|reporters?|election coverage)\b(?!\s+(?:team|experience|partners?|channels?|subscriptions?|marketing|product|audience|sponsorship|advertisers?|network|app|priorities|standards|promos?|department))/ig,
        social: /\b(?:create|edit|publish|pitch|make|write|produce|adapt|cut|develop|manage|post|program|oversee|lead|run|own|schedule|script(?!s)|launch)s?\s+((?:[\w-]+\s+){0,4}?)(?:social[- ](?:first (?:video|content)|posts?|accounts?|channels?|clips?|videos?|copy|content|media (?:strategy|accounts?|content|posts?))|(?:instagram|tiktok|youtube) (?:accounts?|posts?|shorts|reels|channels?|content|videos?|series)|reels)\b/ig,
    };
    const channels = /\b(?:adapt|cut|edit|post|create|produce|shoot|make|publish|develop|write|script(?!s))s?\s+((?:[\w-]+\s+){0,3})(?:posts?|videos?|shorts?|episodes?|clips?|scripts?|stories|original content) (?:for|to|on) (?:our |the )?(?:social(?: media)?|instagram|youtube|tiktok)\b/ig;
    const collateral = /\b(?:marketing|sales|ads?|campaigns?|branded|distribution|summaries|tools?|promos?|materials|experiences?|designs?|graphics?|promotions?|descriptions?|guides?|subscriptions?|copy|software|assets?|teams?|budgets?|strategy|schedules?|platforms?|advertising|leadership|tips|examples?|support|calendar)\b/i;
    const apart = /\b(?:across|during|through|before|after|while|for|of|to|from|with|about|on|between|like|using|including|via|in|around|as|alongside|over|under)\b/i;
    const incidental = /\b(?:it|sure|time|effectively|who|that|which|helps?|opportunity|ability|responsibility|whether|works?|able)\b/i;
    const qualifier = /\b(?:experience|background|familiarity|skills?|years?|proficiency|portfolio|examples?|history|ability|knowledge|qualifications?|understanding|track record|preferred|required|interest in)\b/i;
    const priorWork = {
        video: /\b(?:videos?(?: editing| production)?|films?|tv shows?|television production|video journalism)\b(?![\s-]+(?:games?|equipment|ads?|marketing|tools?|team|software))/i,
        news: /\b(?:news(?:room|cast)?|journalism|reporting|election coverage)\b/i,
        social: /\b(?:social media|social (?:accounts?|posts?|channels?|video|content)|instagram|youtube|tiktok|reels)\b/i,
    };

    function relevantBackground(line, topic) {
        const marker = line.match(priorWork[topic]);
        if (!marker) return '';
        const before = line.slice(0, marker.index);
        const after = line.slice(marker.index + marker[0].length);
        const prefix = /\b(?:background in|experience(?: in| with)?) ((?:[\w-]+ ){0,5})$/i.exec(before);
        if (/^ (?:environment|spaces?|tools?|equipment|software|ads?|marketing|games?|platforms?|division|team|workflows?|organization|employer|advertisers?)\b/i.test(after)) return '';
        if (prefix && !apart.test(prefix[1].replace(/\b(?:posts?|videos?|stories|clips?) for $/i, '')) &&
            !collateral.test(prefix[1]) &&
            !/\b(?:passion|interest|qualifications?|skills?|familiarity|knowledge|hiring|leadership|working|environment|preferred|required)\b/i.test(prefix[1])) {
            return prefix[0] + marker[0];
        }
        const suffix = /^ ((?:(?:video|production|reporting|editing|work|journalism|media|news|producing|coverage|content|writing|management|strategy) ){0,2})(?:experience|background)\b/i.exec(after);
        return suffix ? marker[0] + suffix[0] : '';
    }

    function assignedWork(topic, text, ignore) {
        let qualification;
        for (const part of text.split(/\n+|[•●▪;]+|(?<=[.!?])\s+/)) {
            const line = part.trim();
            if (!line || ignore(line) ||
                /\b(?:we|our (?:producers?|team|company|newsroom|[\w-]+ department)|no|not|never|without|optional|used to|don['’]t|won['’]t|doesn['’]t|previously|rather than|isn['’]t|formerly)\b/i.test(line)) continue;
            if (qualifier.test(line)) {
                const clause = relevantBackground(line, topic);
                if (clause) qualification ||= { kind: 'experience', label: 'Experience mentioned', quote: shortExcerpt(line, clause) };
                continue;
            }
            const patterns = topic === 'social' ? [assignments.social, channels] : [assignments[topic]];
            for (const pattern of patterns) {
                for (const duty of line.matchAll(pattern)) {
                    const [phrase, between] = duty;
                    const subject = line.slice(Math.max(0, duty.index - 76), duty.index);
                    const role = phrase.slice(0, phrase.indexOf(' '));
                    // "The network produces newscasts" describes the employer.
                    if (/s$/i.test(role) &&
                        !/\b(?:producer|reporter|editor|role|position|candidate|journalist|person|you|and|then|also)\s+$/i.test(subject)) continue;
                    if (/^supports?$/i.test(role) && !/\bproduction of\b/i.test(between)) continue;
                    if (collateral.test(between) || incidental.test(between) ||
                        (apart.test(between) && !/\bproduction of (?:[\w-]+ ){0,3}$/i.test(between)) ||
                        /\b(?:team|that|which|who|organization|company|department|staff|ensure|(?:need(?:s|ed)?|time|opportunity|department) to|goals? to|our mission is to)\s*$/i.test(subject)) continue;
                    return { kind: 'duty', label: 'In the duties', quote: shortExcerpt(line, phrase) };
                }
            }
        }
        return qualification;
    }

    function evidence(job, topic, source) {
        if (views?.isRole(topic)) {
            // These roles match the title itself. Never infer a profession
            // from a job description mentioning someone else's position.
            const title = job.title;
            const token = titles[topic] || new RegExp('\\b' + topic + 's?\\b', 'i');
            return token.test(title) ?
                { kind: 'title', label: names[topic] + ' in the title', quote: title } : null;
        }
        if (!topic || topic === 'none' || !topics.includes(topic)) return null;
        if (titles[topic].test(job.title)) return { kind: 'title', label: 'In the title', quote: job.title };
        if (!source.matches(job, topic)) return null;
        const body = source.description(job).slice(0, 12000);
        const proof = topic === 'podcast' ? spokenWork(job, body, source.ignore) : assignedWork(topic, body, source.ignore);
        if (proof) return proof;
        return { kind: 'mention', label: 'Board category', quote: names[topic] };
    }


    function setup({ facts, inspect, repaint, useRecommended, focusSort, currentSort }) {
        const byId = key => document.getElementById(key);
        const item = key => byId('order-' + key);
        const editor = byId('reader-dialog');
        if (!editor?.showModal || !byId('reader-form')) return null;
        const bars = [item('wide'), item('phone')];
        const extra = views ? ['remote', 'pay', 'recent', 'compact', 'hideDates', 'reasons'] : [];
        const view = key => byId('view-' + key);
        const isTopic = name => topics.includes(name) && name !== 'none';
        if (views) {
            const group = document.createElement('optgroup');
            group.label = 'Job titles';
            for (const key of views.focuses.filter(views.isRole)) group.append(new Option(names[key], key));
            item('focus').append(group);
        }
        let agentDraft = null, recommended = null;
        const key = 'pp_guest_reader_order';
        const base = 'https://producer-producer.com/#order=';
        const focus = item('focus'), later = item('later'), evidenceSelect = item('evidence');
        const titlesFirst = item('titles'), sooner = item('soon'), remember = item('remember');
        let active = '', previous = null, request = '', recipient = false;
        let savedAtOpen = '', editingSaved = false;
        let openedBy, entered = false, effective = null, currentCode = '';
        let preview = null, link = '', ready = false, displayed = null;
        const read = () => {
            try { return encode(decode(localStorage.getItem(key))); } catch { return ''; }
        };
        function persist(value) {
            try {
                if (value) localStorage.setItem(key, value);
                else localStorage.removeItem(key);
                return read() === value;
            } catch { return false; }
        }
        function announce(message) {
            item('notice').hidden = true;
            const status = byId('job-link-status');
            if (status) status.textContent = message;
        }

        function warn(message) {
            if (editor.open) {
                item('message').textContent = message;
                return;
            }
            item('notice').hidden = false;
            item('warning').textContent = message;
        }
        item('dismiss').addEventListener('click', () => {
            item('notice').hidden = true;
            focusSort()?.focus({ preventScroll: true });
        });

        // The fragment never goes into the HTTP request. Consume just our
        // own namespace, preserving unrelated anchors and browser history.
        function receive() {
            const portable = location.hash.startsWith('#view=');
            if (!portable && !location.hash.startsWith('#order=')) return;
            request = '';
            const code = portable ? encode(views?.readTokens(location.hash.slice(6))) :
                encode(decode(location.hash.slice(7)));
            const url = new URL(location.href);
            url.hash = '';
            try { history.replaceState(history.state, '', url); } catch { return; }
            if (!code || url.searchParams.has('job') || editor.open) {
                warn(!code ? 'This link uses an unknown order. Your jobs are unchanged.' :
                    'Finish your current view before trying an order link.');
                return;
            }
            request = code;
        }

        const choices = () => ({
            focus: focus.value, later: later.value,
            evidence: isTopic(focus.value) ? evidenceSelect.value : 'work',
            titles: isTopic(focus.value) && titlesFirst.checked, soon: sooner.checked,
            ...Object.fromEntries(extra.map(key => [key, Boolean(view(key)?.checked)])),
        });

        function fill(rule) {
            focus.value = rule.focus;
            later.value = rule.later;
            evidenceSelect.value = rule.evidence;
            titlesFirst.checked = rule.titles;
            sooner.checked = rule.soon;
            for (const key of extra) if (view(key)) view(key).checked = Boolean(rule[key]);
        }

        function describe(rule) {
            const parts = [];
            if (rule.focus !== 'none') {
                parts.push(names[rule.focus] + ' first (' + (isTopic(rule.focus) ?
                    evidenceSelect.selectedOptions[0].textContent.toLowerCase() : 'job titles') + ')');
                if (rule.titles) parts.push('titles first');
            }
            if (rule.later !== 'none') parts.push(later.selectedOptions[0].textContent + ' last');
            if (rule.soon) parts.push('earlier deadlines first within groups (14 days)');
            for (const key of extra) if (rule[key]) parts.push(views.toggles[key][1]);
            return parts.join(' · ');
        }

        function explain(row, rule) {
            const reasons = [];
            if (row.first) {
                reasons.push(row.proof.label + (row.proof.kind === 'title' ? '' : ' · “' + row.proof.quote + '”'));
                if (row.lower) reasons.push(names[rule.focus] + ' takes priority over ' + names[rule.later].toLowerCase());
            } else if (row.lower) reasons.push(names[rule.later] + ' in the title');
            if (row.due) reasons.push(row.due.label);
            if (row.remote) reasons.push('Marked remote');
            if (row.paid) reasons.push('Listed pay');
            if (row.recent) reasons.push('Added in the past 7 days');
            if (row.proof && !row.first) reasons.push(row.proof.label + ' · outside your choice');
            if (!reasons.length) reasons.push('Keeps its order with the other jobs in this group');
            return reasons.join('. ');
        }

        function showList() {
            const list = item('list');
            list.replaceChildren();
            if (!preview || !item('changes').open) return;
            const fragment = document.createDocumentFragment();
            for (const row of preview.rows) {
                const li = document.createElement('li');
                const title = document.createElement('strong');
                const reason = document.createElement('span');
                const who = row.job.company_name ? row.job.company_name + ' · ' : '';
                title.textContent = row.job.title;
                reason.textContent = who + (row.from === row.to ? 'Kept position' : 'From ' + row.from) +
                    ' · ' + explain(row, preview.rule);
                li.append(title, reason);
                fragment.append(li);
            }
            list.append(fragment);
        }

        function update() {
            agentDraft = null;
            const scope = inspect();
            for (const option of later.options) option.disabled = focus.value !== 'none' && option.value === focus.value;
            if (later.selectedOptions[0]?.disabled) later.value = 'none';
            item('evidence-group').hidden = !isTopic(focus.value);
            item('window').hidden = !sooner.checked;
            const rule = choices();
            const extras = extra.filter(key => rule[key]);
            const enabled = [];
            if (rule.evidence === 'experience') enabled.push('Experience included');
            if (rule.evidence === 'board') enabled.push('All category matches');
            if (rule.titles) enabled.push('Titles first');
            if (rule.soon) enabled.push('Next 14 days');
            for (const key of extras) enabled.push(views.toggles[key][1]);
            item('options').textContent = enabled.join(' · ') || 'Priorities & layout';
            const code = encode(rule);
            link = code ? (code.startsWith('4.') ? views.link(rule) : base + code) : '';
            item('manual').hidden = true;
            item('address').value = '';
            item('message').textContent = '';
            item('description').textContent = code ? describe(rule) : '';
            item('send').hidden = !code;
            item('reset').hidden = !(active || editingSaved);
            preview = code && scope.ready ? plan(scope.listings, code, facts()) : null;
            // Resolve all ties against Recommended, even when opened from
            // another sort. Explain the move from the board the guest sees.
            if (preview && displayed && (recipient || code !== currentCode)) {
                const positions = new Map(displayed.map((job, i) => [job.id, i + 1]));
                if (positions.size !== preview.rows.length || preview.rows.some(row => !positions.has(row.job.id))) {
                    preview = null;
                } else {
                    preview.changed = 0;
                    for (const row of preview.rows) {
                        row.from = positions.get(row.job.id);
                        if (row.from !== row.to) preview.changed++;
                    }
                }
            }
            item('apply').disabled = !preview;
            item('changes').hidden = !preview;
            item('example').textContent = '';
            if (!preview) {
                item('count').textContent = !code ? 'Choose a preference to see a preview.' :
                    scope.reason || 'These listings cannot be reordered safely.';
                showList();
                return;
            }
            const rows = preview.rows;
            const matched = rows.filter(row => row.first).length;
            const low = rows.filter(row => row.group === 3).length;
            const due = rows.filter(row => row.due).length;
            const parts = [];
            if (rule.focus !== 'none') parts.push(matched + ' first');
            if (rule.later !== 'none') parts.push(low + ' later');
            if (rule.soon && (due || !parts.length)) parts.push(due + ' closing soon');
            if (rule.remote) parts.push(rows.filter(row => row.remote).length + ' marked remote');
            if (rule.pay) parts.push(rows.filter(row => row.paid).length + ' with pay');
            if (rule.recent) parts.push(rows.filter(row => row.recent).length + ' recent');
            parts.push('All ' + rows.length + ' kept');
            item('count').textContent = parts.join(' · ');
            const example = rows.find(row => row.first && row.to < row.from) ||
                rows.find(row => row.due && row.to < row.from) || rows.find(row => row.group === 3 && row.to > row.from) ||
                rows.find(row => (row.remote || row.paid || row.recent) && row.to < row.from);
            if (example) {
                const cue = example.proof?.kind === 'title' ? '' : ' · ' + explain(example, rule);
                item('example').textContent = example.from + ' → ' + example.to + ' · ' + example.job.title + cue;
            } else {
                item('example').textContent = !preview.changed && (rule.compact || rule.hideDates || rule.reasons) ?
                    'Layout changes only. Open a job to see all details.' : preview.changed ? preview.changed + ' positions change.' : 'The order is already the same here.';
            }
            showList();
        }

        function editOrder(opener, incoming = '', agent = false, fromJob = false) {
            if (editor.open) return;
            savedAtOpen = read();
            const rule = decode(incoming || active || savedAtOpen || '3.podcast.work.keep.any.none');
            if (!rule) return;
            item('notice').hidden = true;
            recipient = Boolean(incoming);
            byId('reader-title').textContent = agent || fromJob ? 'Preview order' : recipient ? 'Shared order' : 'My order';
            byId('reader-intro').textContent = agent ? 'This tab only. Close to keep your board as it is.' :
                fromJob ? 'Based on the job you chose. Check the match before applying.' :
                recipient ? 'Close to keep your order.' : 'Preview how your jobs will move.';
            fill(rule);
            resetStudio();
            editingSaved = !recipient && Boolean(savedAtOpen) && (!active || savedAtOpen === active);
            remember.checked = editingSaved;
            item('send').open = item('changes').open = false;
            // A shared or tool preview should show the result and decision
            // immediately. Details are available to edit on every screen size.
            item('tune').open = !recipient && !window.matchMedia('(max-width: 510px), (max-height: 710px)').matches &&
                (rule.soon || rule.titles || rule.evidence !== 'work' || extra.some(key => rule[key]));
            item('native').hidden = typeof navigator.share !== 'function';
            openedBy = opener;
            byId('m-filter-dialog')?.close();
            update();
            editor.showModal();
            editor.scrollTop = 0;
            focus.focus({ preventScroll: true });
        }

        function refresh() {
            repaint();
            byId('m-feed')?.scrollTo(0, 0);
            const editButton = bars.find(el => !el.hidden && el.offsetWidth)?.querySelector('button');
            (editButton || focusSort())?.focus({ preventScroll: true });
        }

        function reset(undo) {
            const old = undo ? previous : null;
            const wrote = old?.saved !== undefined && old.saved !== null;
            const stored = read();
            const localOnly = !undo && stored && (editor.open ? !editingSaved || savedAtOpen !== stored : active !== stored);
            let warning = false;
            if (wrote && stored === old.saved) warning = !persist(old.before);
            if (!undo && stored && !localOnly) warning = !persist('');
            active = old?.code || '';
            previous = null;
            if (editor.open) editor.close('updated');
            if (old?.sort) useRecommended(old.sort);
            refresh();
            if (warning) warn('Order changed for this tab. Browser settings prevented updating the saved order.');
            else if (localOnly) warn('Reset in this tab. Your saved order returns on reload.');
            else announce(active ? 'Restored your previous order.' : 'Restored ' + currentSort().label + '.');
        }

        function unchanged(before, after) {
            if (!before || !after || encode(before.rule) !== encode(after.rule) ||
                before.rows.length !== after.rows.length) return false;
            return before.rows.every((row, index) => {
                const next = after.rows[index];
                return row.job === next.job && row.from === next.from && row.group === next.group &&
                    row.remote === next.remote && row.paid === next.paid && row.recent === next.recent && row.lower === next.lower &&
                    row.due?.day === next.due?.day && row.due?.label === next.due?.label &&
                    row.proof?.kind === next.proof?.kind && row.proof?.quote === next.proof?.quote;
            });
        }

        function apply(event) {
            event?.preventDefault();
            const automatic = !event;
            if (automatic && (remember.checked || editingSaved || !agentDraft || !editor.open)) return false;
            const old = preview;
            update();
            // A timer can change the deadline or age bucket without changing
            // a single row's position. Recheck the evidence, not just the IDs.
            if (!unchanged(old, preview)) {
                item('message').textContent = 'The jobs changed. Check the new preview before applying.';
                return false;
            }
            const choice = encode(preview.rule);
            // Keep the original Undo when an agent repeats the very same
            // request. A redundant confirmation cannot replace its history.
            if (automatic && effective && choice === currentCode) {
                editor.close('updated');
                return true;
            }
            const before = read();
            // An unchecked draft is local to this tab. Only unchecking a
            // previously remembered order can remove it. Another tab may have
            // changed the saved choice while the preview was open.
            const save = remember.checked ? choice : editingSaved ? '' : before;
            const conflict = save !== before && before !== savedAtOpen;
            const ok = !conflict && (save === before || persist(save));
            previous = { code: active, sort: currentSort().value, automatic, before, saved: ok && save !== before ? save : null };
            active = choice;
            editor.close('updated');
            useRecommended('recommended');
            refresh();
            if (conflict) warn('Applied in this tab. The saved order changed in another tab.');
            else if (!ok) warn('Applied in this tab. Browser settings blocked the save.');
            else if (!remember.checked && save) {
                warn('Applied in this tab. Your saved order returns on reload.');
            } else announce(preview.changed + ' jobs moved. All ' + preview.rows.length + ' jobs kept.');
            return true;
        }

        function clear() {
            if (editor.open) editor.close('updated');
            request = active = '';
            item('notice').hidden = true;
            entered = true;
            previous = effective = recommended = displayed = preview = agentDraft = null;
            ready = false;
            currentCode = '';
            openedBy = null;
            bars.forEach(bar => { bar.hidden = true; bar.replaceChildren(); });
        }

        function badge(result, scope) {
            const count = result.rows.length;
            const rule = result.rule;
            const label = rule.focus !== 'none' ? names[rule.focus] + ' first' :
                rule.later !== 'none' ? names[rule.later] + ' later' : rule.soon ? 'Closing soon' :
                    rule.remote ? 'Remote first' : rule.pay ? 'Pay first' : rule.recent ? 'Recent first' : 'My layout';
            const status = result.changed || rule.compact || rule.hideDates || rule.reasons ?
                label + ' · ' + count + ' kept' : 'Same order · ' + count + ' kept';
            const host = bars[scope.mobile ? 1 : 0];
            for (const bar of bars) bar.hidden = bar !== host;
            const undo = previous ? 'Undo' : 'Reset';
            if (host.firstChild?.textContent === status && host.lastChild?.textContent === undo) return;
            const title = document.createElement('span');
            title.textContent = status;
            const edit = document.createElement('button');
            edit.type = 'button';
            edit.textContent = 'Why & edit';
            edit.setAttribute('aria-haspopup', 'dialog');
            edit.addEventListener('click', () => editOrder(edit));
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.textContent = undo;
            remove.setAttribute('aria-label', undo + ' order');
            remove.addEventListener('click', () => reset(Boolean(previous)));
            host.replaceChildren(title, edit, remove);
        }

        function sync(allowed = inspect([]).guest) {
            document.querySelectorAll('.listing-sort').forEach(select => {
                let option = select.querySelector('option[value="reader"]');
                if (!allowed) option?.remove();
                else if (!option) {
                    option = new Option('My order…', 'reader');
                    select.add(option);
                }
                if (option) {
                    option.disabled = !ready;
                    select.value = effective ? 'reader' : currentSort().value;
                }
            });
        }

        function present(listings) {
            const scope = inspect(listings);
            if (!scope.guest && entered && (active || editor.open)) clear();
            if (scope.guest && !entered) {
                entered = true;
                active = read();
            }
            ready = scope.ready;
            currentCode = ready && currentSort().value === 'recommended' ? active : '';
            effective = currentCode ? plan(listings, currentCode, facts()) : null;
            // The feed can currently be showing Newest or Pay. Preserve that
            // visible order for 'like', and compare freshness against the same
            // Recommended input that the preview will use.
            recommended = ready ? (currentSort().value === 'recommended' ? listings : inspect().listings) : null;
            displayed = ready ? effective?.jobs || listings : null;
            if (effective) badge(effective, scope);
            else bars.forEach(bar => bar.hidden = true);
            sync(scope.guest);
            if (editor.open) {
                if (!scope.guest) editor.close('updated');
                else update();
            }
            if (request && !scope.busy) {
                const code = request;
                request = '';
                if (ready && !document.querySelector('dialog[open]')) {
                    // Open on the next task after both feeds and the cards are ready.
                    queueMicrotask(() => {
                        if (inspect().ready && !document.querySelector('dialog[open]')) editOrder(null, code);
                        else warn('Open this link again on the complete guest board.');
                    });
                } else warn(scope.reason || 'Open this order on the signed-out board.');
            }
            return effective ? effective.jobs : listings;
        }

        function shareAddress() {
            // Generate from the visible choices, never location.href or filters.
            const code = encode(choices());
            return code ? (code.startsWith('4.') ? views.link(choices()) : base + code) : '';
        }

        async function send(native) {
            const address = shareAddress();
            if (!address || address !== link || !editor.open) return;
            item('message').textContent = '';
            try {
                if (native) await navigator.share({ url: address });
                else await navigator.clipboard.writeText(address);
                if (editor.open && link === address && !native) {
                    item('message').textContent = 'Link copied. Your colleague will see a preview.';
                }
            } catch (error) {
                if (!editor.open || link !== address || (native && error?.name === 'AbortError')) return;
                item('manual').hidden = false;
                item('address').value = address;
                item('address').focus();
                item('address').select();
                item('message').textContent = 'Select the link and copy it by hand.';
            }
        }

        // Local controls are deliberately separate from the tool adapter.
        // A typed shortcut, a personal name and a stored default stay local.
        // A partial asset response should leave the existing order controls
        // usable. Reveal new controls only after their behavior is available.
        if (views && view('studio')) {
            editor.querySelectorAll('[data-needs-views]').forEach(el => { el.hidden = false; });
        }
        const library = views?.shelf(() => inspect([]).guest ? 'pp_guest_board_views' : '');
        function loadLibrary(selected = '') {
            const entries = library?.get() || [];
            const select = view('library');
            select.replaceChildren(new Option('Choose a saved view…', ''));
            for (const entry of entries) select.add(new Option(entry.name, entry.view));
            view('library-row').hidden = view('library-label').hidden = !entries.length;
            const chosen = [...select.options].find(o => o.text === selected);
            select.value = chosen?.value || '';
            view('remove').hidden = !select.value;
        }
        function resetStudio() {
            if (!views || !view('studio')) return;
            view('studio').open = view('file').open = false;
            view('input').value = view('name').value = '';
            view('error').textContent = view('status').textContent = '';
            // A tool preview needs no named preferences. Read them only
            // after the person chooses to use the library in this dialog.
            view('library').replaceChildren();
            view('library-row').hidden = view('library-label').hidden = true;
        }
        function showRule(rule) {
            if (!rule) {
                view('error').textContent = 'Try “Podcast first, pay first, compact” or use the controls. Nothing changed.';
                return;
            }
            fill(rule);
            update();
            item('tune').open = false;
            view('studio').open = false;
            view('error').textContent = '';
            view('input').value = '';
            item('count').scrollIntoView({ block: 'nearest' });
            focus.focus({ preventScroll: true });
        }
        if (views && view('studio')) {
            view('studio').hidden = false;
            view('studio').addEventListener('toggle', () => {
                if (view('studio').open && !view('library').options.length) loadLibrary();
            });
            view('command').addEventListener('submit', event => {
                event.preventDefault();
                showRule(views.parse(view('input').value));
            });
            view('starters').addEventListener('click', event => {
                const button = event.target.closest('[data-recipe]');
                if (button) showRule(views.readTokens(button.dataset.recipe));
            });
            view('library').addEventListener('change', event => {
                const entry = event.target.selectedOptions[0];
                view('remove').hidden = !entry?.value;
                view('name').value = entry?.value ? entry.text : '';
                if (entry?.value) showRule(views.readTokens(entry.value));
            });
            view('save').addEventListener('submit', event => {
                event.preventDefault();
                const label = view('name').value.trim();
                const selected = view('library').selectedOptions[0];
                const known = selected?.text === label ? selected.value : '';
                const value = views.tokens(choices());
                const error = !value ? 'Choose a priority or layout first.' : library.write(label, value, known);
                view('status').textContent = error || 'Saved on this browser. Find it under Shortcuts.';
                if (!error) loadLibrary(label);
            });
            view('remove').addEventListener('click', () => {
                const selected = view('library').selectedOptions[0];
                if (!selected?.value || !window.confirm('Remove “' + selected.text + '” from this browser?')) return;
                const error = library.write(selected.text, '', selected.value);
                view('error').textContent = error || 'Removed from this browser.';
                if (!error) { loadLibrary(); view('name').value = ''; }
            });
            // Editing any control, including a preference outside the main
            // form, makes the draft human-owned. A tool can no longer commit it.
            editor.addEventListener('input', () => { agentDraft = null; });
        }

        // A site tool can only operate on a complete, already rendered guest
        // board. Never close another dialog, overwrite a human draft, or touch a
        // saved choice. Recheck this boundary on every call, including Undo.
        function allowed() {
            if (!ready || !displayed || !recommended || request || document.querySelector('dialog[open]:not(#reader-dialog)')) return false;
            if (editor.open && (!agentDraft || agentDraft !== preview || remember.checked || editingSaved ||
                encode(choices()) !== encode(preview.rule))) return false;
            const scope = inspect();
            return scope.ready && scope.guest && displayed.length === scope.listings.length &&
                scope.listings.every((job, i) => job === recommended[i]);
        }

        const board = {
            current() {
                if (!allowed()) return null;
                return { active: { ...views.defaults, ...(effective?.rule || {}) }, total: displayed.length,
                    pending: editor.open ? preview.rule : null, base: currentSort().value === 'recommended' ? 'recommended' : 'other' };
            },
            similar(position) {
                const job = displayed[position - 1], source = facts();
                if (!job) return null;
                // Only recommend clear assignments or a literal profession.
                // A passing mention or experience requirement is not evidence.
                for (const key of views.focuses.filter(views.isTopic)) {
                    if (['title', 'duty'].includes(source.evidence(job, key)?.kind)) return key;
                }
                return views.focuses.find(key => views.isRole(key) && source.evidence(job, key));
            },
            preview(rule) {
                if (!allowed()) return null;
                if (editor.open) {
                    fill(rule);
                    update();
                    editor.scrollTop = 0;
                } else editOrder(null, encode(rule), true);
                if (!editor.open || !preview || encode(rule) !== encode(preview.rule)) return null;
                agentDraft = preview;
                return preview;
            },
            summary() { return [describe(preview.rule), item('count').textContent].join('. '); },
            draft() { return editor.open && allowed() ? agentDraft : null; },
            apply: () => apply(),
            discard: () => editor.close(),
            canUndo: () => Boolean(previous?.automatic && previous.saved === null && effective && !editor.open && allowed()),
            undo: () => reset(true),
        };

        // The same single-example action is available without an assistant.
        // Build it lazily, below the details of an intentionally opened job.
        function offerSimilar(job, body) {
            const index = displayed?.indexOf(job) ?? -1;
            if (index < 0 || !views || !allowed()) return;
            const key = board.similar(index + 1);
            if (!key || effective?.rule?.focus === key) return;
            const priority = names[key].toLowerCase() + (views.isRole(key) ? ' titles' : ' jobs');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'view-similar';
            button.setAttribute('aria-haspopup', 'dialog');
            button.textContent = 'Preview ' + priority + ' first';
            button.addEventListener('click', () => {
                const position = displayed?.indexOf(job) ?? -1;
                if (position < 0 || !allowed() || editor.open || board.similar(position + 1) !== key) return;
                const current = { ...views.defaults, ...(effective?.rule || {}) };
                const rule = views.compose({ focus: key, ...(current.later === key ? { later: 'none' } : {}) }, current);
                if (rule) editOrder(button, encode(rule), false, true);
            });
            body.append(button);
        }

        function annotate(host, card, job, index) {
            // Page annotations refer to a visible position, not an identifier,
            // account, location or arbitrary text supplied by the employer.
            if (displayed?.[index] === job) {
                host.setAttribute('oai-annotation-container', '');
                card.setAttribute('oai-annotatable', 'Job ' + (index + 1));
                card.setAttribute('oai-annotation-metadata', JSON.stringify({ like: index + 1 }));
            } else {
                host.removeAttribute('oai-annotation-container');
                card.removeAttribute('oai-annotatable');
                card.removeAttribute('oai-annotation-metadata');
            }
            const row = effective?.rows?.[index];
            const rule = row?.job === job && effective.rule;
            card.classList.toggle('view-compact', Boolean(rule?.compact));
            card.classList.toggle('view-no-dates', Boolean(rule?.hideDates));
            const old = card.querySelector('.view-reason');
            if (!rule?.reasons) { old?.remove(); return; }
            const notes = [];
            if (row.first) notes.push(views.isRole(rule.focus) ? row.proof.label :
                names[rule.focus] + ' · ' + row.proof.label.toLowerCase());
            else if (row.lower) notes.push(names[rule.later] + ' later');
            if (row.due) notes.push(row.due.label);
            if (row.remote) notes.push('Marked remote');
            if (row.paid) notes.push('Pay listed');
            if (row.recent) notes.push('Added in the past 7 days');
            if (!notes.length) { old?.remove(); return; }
            const reason = old || document.createElement('p');
            reason.className = 'view-reason';
            reason.textContent = notes.join(' · ');
            if (!old) card.querySelector('.pp-title-area')?.append(reason);
        }

        editor.querySelector('.settings-close').addEventListener('click', () => editor.close());
        editor.addEventListener('close', () => {
            // A close event can arrive after a new preview has already opened.
            if (editor.open) return;
            agentDraft = null;
            if (editor.returnValue !== 'updated') (openedBy?.isConnected && openedBy.offsetWidth ? openedBy : focusSort())?.focus({ preventScroll: true });
            editor.returnValue = '';
            item('list').replaceChildren();
            item('address').value = '';
            preview = null;
            recipient = editingSaved = false;
            savedAtOpen = link = '';
            openedBy = null;
        });
        byId('reader-form').addEventListener('change', update);
        byId('reader-form').addEventListener('submit', apply);
        item('changes').addEventListener('toggle', showList);
        item('reset').addEventListener('click', () => reset(false));
        item('copy').addEventListener('click', () => send(false));
        item('native').addEventListener('click', () => send(true));
        root.ppViewTools?.register(views, board);
        receive();
        window.addEventListener('hashchange', () => {
            receive();
            if (request) repaint();
        });
        return {
            present, sync, clear, annotate, offerSimilar,
            changedSort() { active = ''; previous = effective = null; },
            edit: editOrder,
        };
    }

    root.ppReaderOrder = Object.freeze({ setup, decode, encode, plan, evidence, names: Object.freeze(names) });
})(typeof window === 'undefined' ? module.exports : window);
