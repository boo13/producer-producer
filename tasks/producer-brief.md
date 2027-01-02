# A quieter morning board

Design task opened January 2, 2027 for `design/producer-brief`.

A producer checking between calls needs to tell whether a job is worth opening. Make that moment calm, distinct and fast, with a visual identity of its own. The briefings from The Browser Company are a reference for typography, restraint and rhythm.

## What to try

- Compare three or more real layouts on the same public job summaries.
- Test each on a phone and desktop. Include narrow screens, keyboard-only navigation, saved jobs, long employer names, filters and expanded descriptions in the final comparison.
- Give the employer, position, pay and any unusual requirements a clear reading order. Preserve the original posting details. Keep known cities quiet.
- Give readers a short way into current results if the counts reflect their actual selection. Distinguish a job first added to the board from a date supplied by an employer.
- Keep sign-in optional. Preserve the guest order, Undo, links to individual jobs and links to orders.
- Use the existing static site, feed and fonts. Keep assets small. Avoid any additional network service, scheduled work or tracking.

## Review

Use the same signed-out public sample and fixed browser dimensions when comparing typography. Measure the layout after fonts load and the feed settles. Keep a compact record of the alternatives, including any rejected for fitting fewer jobs, duplicating information, misleading readers or breaking an existing workflow.

## Choice

![The same phone header in morning and evening themes. A watercolor of the New York skyline and Brooklyn Bridge sits to the right of the job count.](nyc-watercolor.png)

A New York watercolor sits beside the job count on phones and the headline on larger screens. In light mode the skyline has blue shadows and warm brick. In dark mode window light spills onto the river. The two paintings follow the reader’s device theme. The art gives way to results on short phones, shared jobs and phone searches.

Use a serif for the name, totals and reading view. Set the jobs in a sans serif. Align employer, date, role, pay and unusual requirements in that order on a phone. Let long titles wrap. Use the right side of a wide list for pay and exceptions so a reader can compare several offers without opening them. A familiar city belongs in the scope at the top. A commute, a shift change or a different city can still matter in the row.

### Alternatives tried

| Direction | What informed the choice |
| --- | --- |
| Original (paper) | The warm background worked. The texture, borders and typewriter controls competed with the listings. |
| Soft cards | The color wash softened the page. Separate rounded cards took too much vertical space. |
| Coast | Plain rules made scanning easier. The location and count got squeezed against the status tabs. |
| Serif job titles | Expressive on a single job. Long, similar titles made the next employer harder to pick out. |
| Sunrise | A larger landscape worked on a wide screen. On a phone a small illustration beside the count kept the first job close. |
| Moonrise | Keep the same reading order and swap the sky, sea and ink with the system theme. Avoid a new preference or a timer. |
| New York watercolor | Use the same viewpoint at morning and evening. Let the count and area take the space they need before sizing the painting. |

### What the counts mean

“Added in 7 days” uses the board’s first-seen time. The date in a listing can be the employer’s earlier posting date. The shortcut and the typed search use the same date window. The pay shortcut on wide screens uses the existing pay filter. Both work on the listings already in view, without a second request. A typed query, a partial response and a saved list each take priority over the shortcuts.

In the signed-out January 1 sample for the NYC area, 54 of 71 jobs were new to the board in seven days. 70 had pay listed. Combining both shortcuts left 53. These are checks against a fixed sample. Live counts change with the date, location and filters.

### How much fits

Complete, closed job rows are counted after loading the same 71 jobs in the same order with the site fonts, system text at 100% and no filters. A partially visible row does not count.

| CSS viewport | Earlier board | Watercolor board |
| --- | ---: | ---: |
| 320 × 568 | 2 | 3 |
| 375 × 667 | 3 | 4 |
| 390 × 844 | 5 | 5 |
| 425 × 911 | 5 | 5 |
| 768 × 1024 | 5 | 5 |
| 1009 × 800 | 4 | 5 |
| 1024 × 768 | 4 | 4 |
| 1320 × 892 | 4 | 5 |
| 1440 × 956 | 5 | 6 |

These measurements describe the sample in Chromium. Replacing the sailboat with the watercolor left the first row at the same height and the same jobs in view at all nine sizes. Job length, the browser’s toolbars and text settings all affect how many rows fit. This is a layout comparison. It does not establish how quickly people read or whether they apply.

### Review the interactions

1. Start signed out. Count the roles you can compare before scrolling and open a longer title. Check pay, the employer’s date, schedule and city against the expanded view.
2. Use the seven-day link, clear it, and try a typed search. On a wide screen combine date and pay. Check that the pay and date summaries agree with the filtered rows.
3. Save a job. Undo. Change My order and return to the list. Open a job from a direct link and return to all jobs.
4. Try both system themes, keyboard-only browsing, a narrow phone, larger text and a slow feed. Hold back the fonts. Search and the status tabs should stay put while the list arrives.

Each watercolor is a decorative CSS background. A phone downloads one local image for its current theme (49 KB for morning or 37 KB for evening). Listings stay in place while it loads or if the image is unavailable. Fonts and job data are unchanged. The updated CSS URL appears in the other page templates because they share that file. No change is needed to the API, imports or account setup.

Run the checks on the board branch with the project’s `playwright-cli` runner. The new `tests/board-brief.browser.js` holds the initial feed on each layout. It checks the date boundary, target sizes, keyboard focus while applying and clearing dates, counts, combined filters, searches, saved jobs and the absence of extra feed requests.
