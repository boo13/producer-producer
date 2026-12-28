# Browser checks

Run `npm test` from the frontend repo. It uses `playwright-cli`, Python 3,
`curl`, and `lsof`; install these commands before running it.

The runner serves this checkout on port 8080, which must be free before starting.
It runs each `*.browser.js` file in a fresh browser session and closes its
browsers and server when finished, including after a failed assertion.
API responses are mocked, so no backend or real account is needed.

- `account-lifecycle.browser.js`: sign-in, saved/applied jobs, pagination,
  digest preferences, unsubscribe, and mobile actions.
- `public-feed.browser.js`: compact responses, pagination, connection recovery and
  shared links.
- `production-queries.browser.js`: searches by title, employer, show, topic, location,
  shift and date.
- `launch-readiness.browser.js`: metadata, filters, card content, validation,
  keyboard controls, and responsive layouts.

Run `npm run lint` to check JavaScript syntax across current and archived pages.
The older `swipe-persistence.spec.ts` uses the retired Playwright test runner and
is not included in these CLI checks.
