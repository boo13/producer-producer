// An incomplete feed, a missing index row or a failed request cannot establish
// a withdrawal. Record only an explicit employer closure for the exact listing.
// Both browsing and shared shortlists must use the same receipt and reopening rule.
(() => {
    const receipts = new Map([
        // Greenhouse returned a missing requisition and removed the job from the board.
        [55480, {
            url: 'https://job-boards.greenhouse.io/nflcareers/jobs/5503765008',
            externalId: '5503765008',
            preview: 'Cinematographer at National Football League',
            checked: '2026-12-28T20:34:23.832Z',
        }],
        // Workday set postingAvailable to false and omitted the posting from its index.
        [50610, {
            url: 'https://aenetworks.wd1.myworkdayjobs.com/AE-Careers/job/New-York/Supervising-Producer--Social---Original-Video_R0010949-3',
            externalId: 'R0010949',
            preview: 'Supervising Producer, Social & Original Video at A+E Networks',
            checked: '2026-12-28T23:20:47.364Z',
        }],
        // The direct employer page returned HTTP 410 and identified the closed requisition.
        [56218, {
            url: 'https://join.disneycareers.com/global/en/job/10167306/Casting-Director-Project-Hire',
            externalId: '10167306',
            preview: 'Casting Director at Disney',
            checked: '2026-12-29T05:12:40.135Z',
        }],
        // HTTP 410 at the exact Disney requisition. The remaining JobPosting
        // metadata identified Remote Production Support at ESPN Productions.
        [56235, {
            url: 'https://join.disneycareers.com/global/en/job/10166212/Remote-Production-Support',
            externalId: '10166212',
            preview: 'Remote Production Support at Disney',
            checked: '2027-01-01T14:45:33.000Z',
        }],
    ]);

    // Preserve the original saved ID. A missing target is not proof that an
    // employer stopped hiring. A replacement must have the same employer job
    // identity, not just a similar name, city, or application path.
    // See tasks/verified-postings.py for the underlying receipt checks.
    const applicationChecks = new Map([
        // generated link checks start
        [55505, {
            url: "https://jobs.smartrecruiters.com/NBCUniversal3/744000167959129-producer-today?oga=true",
            externalId: "744000167959129",
            source: "smartrecruiters",
            board: "NBCUniversal3",
            title: "Producer, TODAY",
            employer: "NBCUniversal",
            posted: "2026-12-18",
            checked: "2027-01-01T13:32:22.291Z",
            status: "reissued",
            replacement: 56796,
            currentTitle: "Producer, TODAY (Nightside)",
        }],
        [56554, {
            url: "https://careers.nike.com/sr-digital-producer-global-jordan-digital-creative-production/job/R-98735",
            externalId: "R-98735",
            source: "workday",
            board: "https://nike.wd1.myworkdayjobs.com/wday/cxs/nike/nke",
            title: "Sr Digital Producer, Global Jordan Digital Creative Production",
            employer: "Nike",
            posted: "2026-12-18",
            checked: "2027-01-01T13:32:20.827Z",
            status: "unreachable",
        }],
        // generated link checks end
    ]);

    for (const proof of applicationChecks.values()) Object.freeze(proof);

    function applicationUpdate(job, timestamp) {
        const proof = applicationChecks.get(job?.id);
        if (!proof || job.url !== proof.url || job.source !== proof.source || job.source_company !== proof.board ||
            String(job.external_id) !== proof.externalId || job.title !== proof.title || job.company_name !== proof.employer ||
            typeof job.posted_date !== 'string' || job.posted_date.slice(0, 10) !== proof.posted ||
            newerEmployerSignal(job, proof, timestamp)) return null;
        return proof;
    }

    function checkApplicationPreview(id) {
        // A cached preview cannot identify an employer URL or a requisition.
        return applicationChecks.has(Number(id));
    }

    // Dates checked on the public requisition, kept separately from closures.
    // Refresh with tasks/verified-dates.py. Never assign a time or hide a job
    // solely because an earlier copy of the employer page listed a day.
    const calendars = new Map([
        // generated dates start
        [48410, {
            url: "https://nexstar.wd5.myworkdayjobs.com/nexstar/job/TX-Wichita-Falls/Producer-I--News_REQ-43277",
            externalId: "REQ-43277",
            source: "workday",
            board: "https://nexstar.wd5.myworkdayjobs.com/wday/cxs/nexstar/nexstar",
            title: "Producer I, News",
            employer: "Nexstar Media Group",
            posted: "2026-12-16",
            day: "2027-01-15",
            checked: "2026-12-29T07:21:06.739Z",
        }],
        [49875, {
            url: "https://nexstar.wd5.myworkdayjobs.com/nexstar/job/TX-Wichita-Falls/Digital-Producer_REQ-43389",
            externalId: "REQ-43389",
            source: "workday",
            board: "https://nexstar.wd5.myworkdayjobs.com/wday/cxs/nexstar/nexstar",
            title: "Digital Producer",
            employer: "Nexstar Media Group",
            posted: "2026-12-15",
            day: "2027-01-15",
            checked: "2026-12-29T07:21:09.270Z",
        }],
        [51162, {
            url: "https://univision.wd1.myworkdayjobs.com/External/job/San-Antonio-TX/Multimedia-Video-Producer---Temp_R021410",
            externalId: "R021410",
            source: "workday",
            board: "https://univision.wd1.myworkdayjobs.com/wday/cxs/univision/External",
            title: "Multimedia Video Producer - Temp",
            employer: "TelevisaUnivision",
            posted: "2026-10-28",
            day: "2027-01-28",
            checked: "2026-12-29T07:21:13.384Z",
        }],
        [52871, {
            url: "https://careers.bbc.co.uk/job/Managing-Editor%2C-Audience-Development/56474-en_GB/",
            externalId: "56474",
            source: "successfactors",
            board: "bbc",
            title: "Managing Editor, Audience Development",
            employer: "BBC",
            posted: "2026-11-10",
            day: "2027-01-01",
            checked: "2026-12-29T07:21:01.934Z",
        }],
        [56436, {
            url: "https://nexstar.wd5.myworkdayjobs.com/nexstar/job/LA-Baton-Rouge/Producer-I--News_REQ-43991",
            externalId: "REQ-43991",
            source: "workday",
            board: "https://nexstar.wd5.myworkdayjobs.com/wday/cxs/nexstar/nexstar",
            title: "Producer I, News",
            employer: "Nexstar Media Group",
            posted: "2026-12-18",
            day: "2027-01-24",
            checked: "2026-12-29T07:21:11.325Z",
        }],
        [56447, {
            url: "https://nexstar.wd5.myworkdayjobs.com/nexstar/job/HI-Honolulu/Lifestyle-Producer_REQ-43955",
            externalId: "REQ-43955",
            source: "workday",
            board: "https://nexstar.wd5.myworkdayjobs.com/wday/cxs/nexstar/nexstar",
            title: "Lifestyle Producer",
            employer: "Nexstar Media Group",
            posted: "2026-12-15",
            day: "2027-01-31",
            checked: "2026-12-29T07:21:15.591Z",
        }],
        [56450, {
            url: "https://nexstar.wd5.myworkdayjobs.com/nexstar/job/NV-Las-Vegas/Content-Producer--News_REQ-43969-1",
            externalId: "REQ-43969",
            source: "workday",
            board: "https://nexstar.wd5.myworkdayjobs.com/wday/cxs/nexstar/nexstar",
            title: "Content Producer, News",
            employer: "Nexstar Media Group",
            posted: "2026-12-14",
            day: "2027-02-15",
            checked: "2026-12-29T07:21:21.794Z",
        }],
        [56451, {
            url: "https://nexstar.wd5.myworkdayjobs.com/nexstar/job/PA-Philadelphia5001-Wynnefield-Avenue-Tribune-WPHL/Commercial-Producer-Photographer--Part-Time_REQ-43965",
            externalId: "REQ-43965",
            source: "workday",
            board: "https://nexstar.wd5.myworkdayjobs.com/wday/cxs/nexstar/nexstar",
            title: "Commercial Producer/Photographer, Part Time",
            employer: "Nexstar Media Group",
            posted: "2026-12-14",
            day: "2027-01-31",
            checked: "2026-12-29T07:21:17.667Z",
        }],
        [56638, {
            url: "https://univision.wd1.myworkdayjobs.com/External/job/Miami-FL/Assignment-Editor-and-Producer-Temp_R021672",
            externalId: "R021672",
            source: "workday",
            board: "https://univision.wd1.myworkdayjobs.com/wday/cxs/univision/External",
            title: "Assignment Editor and Producer-Temp",
            employer: "TelevisaUnivision",
            posted: "2026-12-18",
            day: "2027-01-31",
            checked: "2026-12-29T07:21:19.714Z",
        }],
        // generated dates end
    ]);

    // Workday can mark every city on a board TELECOMMUTE in its search
    // metadata, even when the actual requisition says Hybrid or In-Office.
    // Only the same opening and location can use an employer detail check.
    const workplaceChecks = new Map([
        [56633, {
            url: "https://iheartmedia.wd5.myworkdayjobs.com/External_iHM/job/Charlotte-NC/Part-time-traffic-producer-anchor_Req39906-3",
            externalId: "Req39906",
            source: "workday",
            board: "https://iheartmedia.wd5.myworkdayjobs.com/wday/cxs/iheartmedia/External_iHM",
            title: "Part time traffic producer/anchor",
            employer: "iHeartMedia",
            posted: "2026-12-22",
            city: "Charlotte",
            region: "NC",
            workplace: "hybrid",
            checked: "2026-12-29T15:38:18Z",
        }],
    ]);

    function employerWorkplace(job, timestamp) {
        const proof = workplaceChecks.get(job?.id);
        if (!proof || job.is_active !== true || job.is_remote !== true || job.url !== proof.url ||
            job.source !== proof.source || job.source_company !== proof.board || job.external_id !== proof.externalId ||
            job.title !== proof.title || job.company_name !== proof.employer || job.city !== proof.city ||
            job.state !== proof.region || typeof job.posted_date !== 'string' || job.posted_date.slice(0, 10) !== proof.posted ||
            job.country !== 'US' || job.workplace_confirmed === true ||
            newerEmployerSignal(job, proof, timestamp)) return '';
        const elapsed = Date.now() - Date.parse(proof.checked);
        // Retire the exact label after two days. The conflicting old data
        // still cannot establish that an applicant may work from home.
        if (elapsed < 0 || !Number.isFinite(elapsed)) return '';
        return elapsed < 48 * 60 * 60 * 1000 ? proof.workplace : 'conflict';
    }

    function checkWorkplacePreview(id, title) {
        // A cached preview does not carry the source, city or requisition.
        // Consult the public detail before accepting its Remote label.
        const proof = workplaceChecks.get(Number(id));
        return !!proof && title === proof.title + ' at ' + proof.employer;
    }

    function newerEmployerSignal(job, proof, timestamp) {
        const checked = Date.parse(proof.checked);
        return [job.source_updated_at, job.posted_date, job.employer_verified_at]
            .some(day => timestamp(day) > checked);
    }

    function employerDay(job, timestamp) {
        if (job?.is_active !== true || job.closing_at != null || job.closing_date != null) return '';
        const proof = calendars.get(job.id);
        if (!proof || job.url !== proof.url || String(job.external_id) !== proof.externalId ||
            job.source !== proof.source || job.source_company !== proof.board || job.title !== proof.title ||
            job.company_name !== proof.employer || job.posted_date?.slice?.(0, 10) !== proof.posted ||
            newerEmployerSignal(job, proof, timestamp)) return '';
        const now = Date.now();
        const checked = timestamp(proof.checked);
        const day = timestamp(proof.day);
        // Display evidence only through the inclusive date. A new or updated
        // listing is independent. Never turn a calendar date into an instant.
        return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === proof.day &&
            checked <= now && now < day + 86400000 ? proof.day : '';
    }

    function withdrawn(job, timestamp) {
        const proof = receipts.get(job?.id);
        if (!proof || job.url !== proof.url) return false;
        if (job.external_id != null && String(job.external_id) !== proof.externalId) return false;
        // A database edit, save or score change alone is not an employer signal.
        return !newerEmployerSignal(job, proof, timestamp);
    }

    function needsDetail(id, title, posted) {
        const proof = receipts.get(Number(id));
        if (!proof || proof.preview !== title) return false;
        // A stale social preview may lack a date. A genuinely newer posting
        // can stand on its own. Otherwise consult the public detail for proof.
        return !/^\d{4}-\d{2}-\d{2}$/.test(posted || '') || posted <= proof.checked.slice(0, 10);
    }

    window.ppAvailability = Object.freeze({ withdrawn, applicationUpdate, checkApplicationPreview, needsDetail, employerDay, employerWorkplace, checkWorkplacePreview });
})();
