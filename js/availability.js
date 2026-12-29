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
    ]);

    function withdrawn(job, timestamp) {
        const proof = receipts.get(job?.id);
        if (!proof || job.url !== proof.url) return false;
        if (job.external_id != null && String(job.external_id) !== proof.externalId) return false;
        const checked = Date.parse(proof.checked);
        // A database edit, save or score change alone is not an employer signal.
        return ![job.source_updated_at, job.posted_date, job.employer_verified_at]
            .some(date => timestamp(date) > checked);
    }

    function needsDetail(id, title, posted) {
        const proof = receipts.get(Number(id));
        if (!proof || proof.preview !== title) return false;
        // A stale social preview may lack a date. A genuinely newer posting
        // can stand on its own. Otherwise consult the public detail for proof.
        return !/^\d{4}-\d{2}-\d{2}$/.test(posted || '') || posted <= proof.checked.slice(0, 10);
    }

    window.ppAvailability = Object.freeze({ withdrawn, needsDetail });
})();
