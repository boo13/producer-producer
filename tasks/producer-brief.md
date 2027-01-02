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

![The NYC board with a small morning watercolor above Location and links to recent jobs and pay beside the total.](nyc-watercolor.png)

Keep the job total, area and seven-day shortcut together on a phone. Leave space for longer counts and larger text to wrap. On wider screens, align a small New York watercolor above Location on the NYC board. Leave it out of remote, all-location, saved and shared views. Group refresh with the job counts. The morning and evening paintings follow the reader’s system theme.

Use a serif for the name, totals and reading view. Set the jobs in a sans serif. Align employer, date, role, pay and unusual requirements in that order on a phone. Let long titles wrap. Use the right side of a wide list for pay and exceptions so a reader can compare several offers without opening them. A familiar city belongs in the scope at the top. A commute, a shift change or a different city can still matter in the row.

### Alternatives tried

| Direction | What informed the choice |
| --- | --- |
| Original (paper) | The warm background worked. The texture, borders and typewriter controls competed with the listings. |
| Soft cards | The color wash softened the page. Separate rounded cards took too much vertical space. |
| Coast | Plain rules made scanning easier. The location and count got squeezed against the status tabs. |
| Serif job titles | Expressive on a single job. Long, similar titles made the next employer harder to pick out. |
| Sunrise | A wide landscape softened the page but left less space for jobs. |
| Moonrise | Keep the same reading order and swap the sky, sea and ink with the system theme. Avoid a new preference or a timer. |
| Watercolor beside the phone count | The seven-day shortcut took a second line. With the count and shortcut on one line, the first job starts 31 CSS pixels higher on the 390 × 844 sample. |
| Watercolor above Location | On a larger screen the bridge and skyline give the NYC view a sense of place. The open space next to the heading keeps attention on the totals. |

### What the counts mean

“Added in 7 days” uses the board’s first-seen time. The date in a listing can be the employer’s earlier posting date. The shortcut and the typed search use the same date window. The pay shortcut on wide screens uses the existing pay filter. Both work on the listings already in view, without a second request. A typed query, a partial response and a saved list each take priority over the shortcuts.

In the signed-out January 1 sample for the NYC area, 54 of 71 jobs were new to the board in seven days. 70 had pay listed. Combining both shortcuts left 53. These are checks against a fixed sample. Live counts change with the date, location and filters.

### How much fits

Complete, closed job rows are counted after loading the same 71 jobs in the same order with the site fonts, system text at 100% and no filters. A partially visible row does not count.

| CSS viewport | Earlier board | Watercolor draft | After review |
| --- | ---: | ---: | ---: |
| 320 × 568 | 2 | 3 | 3 |
| 375 × 667 | 3 | 4 | 4 |
| 390 × 844 | 5 | 5 | 5 |
| 425 × 911 | 5 | 5 | 6 |
| 768 × 1024 | 5 | 5 | 5 |
| 1009 × 800 | 4 | 5 | 5 |
| 1024 × 768 | 4 | 4 | 5 |
| 1320 × 892 | 4 | 5 | 6 |
| 1440 × 956 | 5 | 6 | 7 |

Chromium showed one more complete listing than the watercolor draft at four sizes and the same count at the other five. Job length, browser toolbars and text settings affect how many rows fit. The comparison measures layout only.

### Review the interactions

1. Start signed out. Count the roles you can compare before scrolling and open a longer title. Check pay, the employer’s date, schedule and city against the expanded view.
2. Use the seven-day link, clear it, and try a typed search. On a wide screen combine date and pay. Check that the pay and date summaries agree with the filtered rows.
3. Save a job. Undo. Change My order and return to the list. Open a job from a direct link and return to all jobs.
4. Try both system themes, keyboard-only browsing, a narrow phone, larger text and a slow feed. Hold back the fonts. Search and the status tabs should stay put while the list arrives.

The paintings load only on the local board at least 768 CSS pixels wide and 480 pixels high. The page requests one local AVIF for the current theme (49 KB for morning or 37 KB for evening). Smaller views skip both downloads. Listings stay in place while the painting loads or if it is unavailable. The other pages share the board stylesheet and use its updated URL. The fonts, feed, imports and account setup stay the same.

Run the checks with the project’s `playwright-cli` runner. The `tests/board-brief.browser.js` test holds back the initial feed to check loading and covers both themes, portrait and landscape layouts, image requests, location changes, the seven-day boundary, keyboard focus, target sizes, combined filters, searches, saved jobs and repeat feed requests.
