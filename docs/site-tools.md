# Organizing a board with site tools

[Instructions for readers](https://producer-producer.com/views/) · [Portable order links](guest-order.md) · [OpenAI implementation guide](https://learn.chatgpt.com/docs/webmcp) · [Help and availability](https://help.openai.com/en/articles/20001423-using-site-tools-in-the-chatgpt-desktop-app)

Try “Put podcast jobs first, then roles with listed pay, make the rows compact and explain why. Show me a preview.” Follow with “Keep that, but put posting dates in the details.” The person can edit, close or apply the same preview they see if they use **Sort → My order…**. The first command opens a preview. The second changes it. Applying changes this tab. Undo restores the prior order and layout.

The static board runs every action itself. No model key, prompt-processing backend, application permission, paid workflow or always-on computer is involved. A separate chat or a phone can use the short link returned by a preview. The help page builds a fixed prompt from the supported choices without reading a visitor’s saved views, job records or filters.

## Availability and limits

- On a secure top-level page, the board offers five additive WebMCP tools when the host provides registration. The main target is the built-in browser of a supported ChatGPT desktop session. Availability depends on the app, model and the person's browser permissions. The visible editor also works without site tools.
- Run actions on **All jobs**, signed out, after the required public feeds have finished. Clear the text search and close other dialogs. The current city, pay filter, categories and eligibility rules keep determining membership. A partial list, account transition, shared job, human draft or changed feed blocks the action.
- The board cannot generate code, edit a posting, suppress a result, set filters, change an account, share anything automatically or select a permanent preference through these actions. A browser agent may separately have access to visible page content under its own permissions.
- The tool may change layout, verified priorities and the current sort. The initial tie-breaker is Recommended. Sorting ties preserve that order. Undo restores the previous sort. Within a topic, title preference wins over other matches. Within each group an enabled deadline priority comes before listings marked remote, then listed pay, then recent additions. Remote work can still be restricted to certain places. A title matching both first and later is brought forward. Everyone can open **See why jobs move** to inspect the evidence.
- **Compact rows** reduces spacing. **Dates in details only** removes posting dates from collapsed cards while keeping published closing dates, location conditions, status and pay visible. **Show reasons** uses short controlled labels. Ordinary cards keep their previous layout.
- Selecting a public card in a compatible client supplies a one-based position. The board derives a supported topic from a title or assignment, then tries a title-based role. It never sends an employer, ID, location, salary, title or excerpt in the site tool result. The board does not turn job descriptions into instructions. Approval for other browser capabilities such as sharing the page is separate.

## Action contract

| Tool | Inputs | Result |
| --- | --- | --- |
| `get_producer_view` | Empty object | Current priorities, pending choices if agent-owned, visible count, base sort type and Undo availability. |
| `preview_producer_view` | A validated subset of the fields below | Opens or updates an editable preview. Returns a unique receipt, summary, changed count, total, and a portable preview link. |
| `apply_producer_view` | Exact latest `preview` receipt | Applies the preview in this tab and makes Undo available. |
| `discard_producer_preview` | Exact latest `preview` receipt | Closes an unchanged agent preview. |
| `undo_producer_view` | Empty object | Reverts one temporary agent change. Cannot undo a human preference. |

The receipt is attached to the in-memory draft object. It is never saved or put into a URL. Only the latest draft can be used, once. A manual edit, close, account switch, board repaint or later preview invalidates it. Changing an input inside the editor gives control to the person. A call made during another editor's session fails closed. All fields are explicitly validated, including when the host skips JSON Schema validation. Results contain counts, fixed labels and allowlisted options only.

### Preview vocabulary

- `mode` can be `adjust` (retain unspecified choices) or `replace` (start from Recommended).
- `focus` moves a topic or role up. `like` uses a visible one-based position instead. `later` moves a category of job titles down. Only one first group and one later group are supported.
- `evidence` selects a topic threshold. `work` uses titles and assigned work, `experience` includes experience requirements, and `board` includes category matches. Literal professions are constrained to titles.
- `titles`, `soon`, `remote`, `pay`, `recent`, `compact`, `hideDates` and `reasons` are booleans. The application uses its own verified deadlines, posted pay and seven-day addition window. No free-form text is a ranking expression.

```json
{"mode":"replace","focus":"podcast","later":"marketing","pay":true,"compact":true,"reasons":true}
```

A follow-up like `{"hideDates":true}` modifies this preview. The person or assistant then has to apply the latest version. For a preview-only request, stop before Apply.

## Portable and local views

- `#view=podcast.pay.compact.reasons.later-marketing` opens a preview. Fragments are parsed by a strict allowlist and removed from history before the board opens it. Opening, closing or discarding a view never saves it as a default.
- `#order=` and stored v1, v2 and v3 choices remain supported. An extended choice uses a versioned v4 storage code. A public link contains only priorities and layout. It cannot import personal data, select jobs, include arbitrary code or carry a prompt.
- **Shortcuts & links** can also decode a compact phrase like “Podcast first, listed pay first, compact” locally. This is an exact parser for supported choices. Any unsupported condition fails the whole request. Use ChatGPT for free-form wording.
- A person may save up to 12 named recipes in this browser. The names are not part of a public link or the tool API. The separate **Remember on this browser** checkbox controls the guest default. A browser that blocks local storage can still preview and apply temporary views.
- Changing tabs, signing in, switching to a search, or sharing a job will never transfer temporary orders into an account.

## QA and rollback

1. Run `node --test tests/*.test.js`, `python3 -B -m unittest discover -s tests` and the repository browser checks in `tests/run-browser-tests.sh`. Both rule versions use the production planner.
2. For native site tools use the Playwright CLI in a secure local context. Enable WebMCP testing in an isolated Chromium profile with `--enable-features=WebMCPTesting` and `--enable-blink-features=WebMCP,WebMCPTesting` when the browser requires it. Run `tests/producer-tools.browser.js` through the CLI. The native path uses the browser registry and executor. The other path verifies portable links and the phone guide. Introspection is for tests only.
3. In the ChatGPT desktop app, verify **Site tools** in the address bar on the live HTTPS board with a supported model. Request a preview, change one option, apply it, then undo. Verify a guest feed with real postings. Check a narrow phone layout and an unsupported browser outside the signed-in app.
4. To disable the integration alone, remove the optional `js/view-tools.js` script entry. To roll the release back, revert the frontend commit with its versioned assets. No credentials, migrations or scheduled work are involved.
