# AGENTS.md

Instructions for AI agents (and humans) working on this repository. Read this whole file before building or changing a tool.

## What this repo is

A collection of single-file HTML tools hosted at tools.julianwyngaard.dev. Each tool is one `[slug].html` file at the repo root with inline JavaScript and tool-specific CSS. Two shared files give every page the same look and behaviour: `tools.css` (themes, components) and `tools.js` (header, sharing, saving).

- `tools.json` is the source of truth for the tool list and categories.
- `scripts/index-search.js` is the homepage search; the build inlines it into `index.html`.
- `index.html` and `colophon.html` are **generated** by `scripts/` and **committed**.
- `tools.css` is the shared stylesheet; `tools.js` is the shared script; `STYLE.md` is the style guide for both; `docs/tool-template.html` is the skeleton every new tool starts from.
- Visitors choose one of three themes, each in light and dark. **Every tool must work in all six looks.** It does if it uses the shared tokens and never names a theme.
- `acceptance/` holds what every tool must do, as criteria a script runs in a real browser at desktop and phone size.
- No npm dependencies. The build checks colours and contrast. The acceptance criteria need Playwright, installed globally, and are run by hand.

## Commands

```bash
npm run build           # Regenerate index.html and colophon.html — run before every commit that touches a tool
npm run check           # Only the colour and contrast checks (also part of the build)
npm run accept          # Every acceptance criterion; add -- [slug] for one tool
npx serve . -l 3737     # Local server (port 3000 is usually taken); open http://localhost:3737/[slug].html
```

## Adding a tool — checklist

1. **Branch**: `git checkout -b feature/[slug]`. Never commit to `main`.
2. **`[slug].html`**: copy `docs/tool-template.html` to the repo root, change `../tools.css` to `tools.css` and `../tools.js` to `tools.js`, and fill in the tool. Keep the template's chrome (`<site-header>`, `.buttons`, `#status`, footer).
3. **`[slug].docs.md`**: use exactly these headings, in this order:
   ```markdown
   # Tool Name

   One-line description on a single line. (The colophon build extracts this line — no wrapping.)

   ## Features
   ## Usage
   ## URL Parameters
   ## Technical Notes
   ## Created
   YYYY-MM-DD - Initial implementation
   ```
4. **`tools.json`**: append an entry with `slug`, `name`, `description`, `category`, `tags`, `created`, `updated`.
   - `slug` matches the filename stem.
   - `description` is one sentence and ends with `Shareable via URL.`
   - `category` is one of `data`, `networking`, `image`, `dev`, `misc` (add a new key with `name` + `order` if none fit).
   - `tags` power the homepage search, which matches names and tags but not descriptions. Add three to ten lowercase words or short phrases (letters, digits and single spaces) that someone would type to find the tool and that its name lacks: synonyms (`prettify`), formats (`exif`), jobs (`compare`). Reuse existing tags where they fit. The build fails if a tool has none.
   - `created` and `updated` are `YYYY-MM-DD` and **equal** on creation.
5. `npm run build`.
6. `acceptance/[slug].criteria.js`: write what the tool must do, and run it (see Acceptance criteria). Then verify every look in the browser at desktop and phone width (see Verification).
7. Commit **all six files**: `acceptance/[slug].criteria.js`, `[slug].html`, `[slug].docs.md`, `tools.json`, `index.html`, `colophon.html`.
8. Push and open a PR (see Git workflow).

## Updating a tool

- Bump `updated` in `tools.json` and add/extend `## Updated` in the docs (`YYYY-MM-DD - what changed`).
- Always `npm run build` and commit `colophon.html` — it embeds the git log of each tool's `.html`, so it changes on every tool commit.
- Commit subjects are published verbatim on the colophon page. Write them for a reader.

## Required functionality in every tool

`createTool()` in `tools.js` does most of this. `docs/tool-template.html` shows how to call it, and `STYLE.md` lists its options. Don't write your own version.

| Feature | Rule |
|---|---|
| Header | `<site-header></site-header>` first in `<body>`: site name, Tools menu, theme, light or dark. Then `<h1>`, then `<p class="lede">`, one sentence telling the user what to do. |
| Toolbar | A `<div class="buttons">` directly under the lede: modes and the tool's own actions, a `.spacer`, then **Share URL**, then **Clear** (or **Reset** for tools that always have state). One `button.primary`: the tool's main action, or Share URL if it has none. |
| Shareable URL | State lives in query params, never the hash. The address bar follows the user's work, so a bookmark always holds what is on screen. Unknown or malformed values fall back to defaults. Past 1,500 characters the address goes back to the bare page and Share says `URL too long to share`. |
| Old links | Never rename or drop a query param that a released tool has used. Read the old form and write the new one. `URLSearchParams` has already decoded the value: decoding it again breaks any link with a `%`. |
| Secrets | A tool that takes credentials passes `liveUrl: false`, `save: false` and a `shareWarning`, so they are never saved and reach the address bar only when the user presses Share. |
| Copy buttons | Every output the user would paste elsewhere gets a `button.small` "Copy" that calls `copyText()`. |
| Status box | `<div id="status" class="status" role="status" aria-live="polite"></div>` before the footer. All feedback goes through `showStatus(message, type)` with type `success`/`error`/`info`/`warning`. Messages clear after 3 s, except errors. |
| Persistence | Saved to the `localStorage` key `[slug]-state`. Precedence on load: URL, then saved work, then the built-in sample. If a tool saved in another format before, `fromLegacy` reads it. |
| Default input | Load with a useful sample so the tool demonstrates itself; or focus the input if a sample makes no sense. |
| Clear/Reset | Blanks the tool, its saved work and the address bar. |
| Keyboard | `Enter` submits single-line inputs. Never remove focus outlines. |
| Responsive | Works at 390px wide. One breakpoint only: `@media (max-width: 640px)`. |
| Dependencies | Client-side only. External libraries via CDN `<script>` only, pinned to an exact version. No analytics. |
| Script header | The `<script>` starts with two `// ABOUTME:` lines: what the tool is, and how it works. |
| Wiring | `addEventListener` on ids, not inline `onclick`. |

### Canonical strings

Use these exactly so the tools read as one product:

`Share URL` · `URL copied to clipboard` · `URL updated — copy from address bar` · `Nothing to share` · `URL too long to share` · `Copied to clipboard` · `Copy failed — select and copy manually` · `Nothing to copy` · `Loaded from URL` · `Cleared`

## Styling

- After the title in `<head>`: `<link rel="stylesheet" href="tools.css">`, then `<script src="tools.js"></script>`. Not `defer`: it sets the theme before the page draws.
- Use the components and tokens in `STYLE.md` (`.buttons`, `button.primary`, `button.small`, `.segmented`, `.field`, `.card`, `.panes`, `.status`, `.chip`, `.badge`, tables). Do not redefine base tokens or restyle base elements.
- Tool-specific CSS goes in the tool's inline `<style>`, scoped under a tool-specific class, and uses `var(--…)` tokens for colours, radius, and borders. A colour the tokens lack is written `light-dark(#light, #dark)`. The build fails on any other fixed colour, unless its line has a `/* fixed: reason */` comment.
- Never write a rule for one theme in a tool. If a theme needs something, it is a token in `tools.css`.

## Acceptance criteria

`acceptance/[slug].criteria.js` lists what a tool must do. `common.js` holds what every page must do. Each criterion is one plain sentence and a function that proves it.

- `npm run accept -- [slug]` runs a tool's criteria. Run it before every commit that touches the tool, and run them all after changing `tools.css` or `tools.js`.
- A new tool, or a new feature, comes with its criteria. Change a criterion only when the intended behaviour changes, and say so in the PR.
- "Not verified" means a live service could not be reached. It is not a pass.
- `--root [folder]` tests another checkout, to compare before and after. `--url https://tools.julianwyngaard.dev` tests the live site after a deploy.

## Verification

Serve on 3737. Open `http://localhost:3737/docs/looks.html?page=[slug]` to see the tool in all six looks at once, at desktop and phone width, and check that everything is readable. Then open the tool itself and check:

- Loads with a sensible default; `?param=` URL loads the same state; malformed params don't crash.
- Share URL copies and the address bar updates; Copy buttons work; Clear empties everything and the URL.
- Tab through the page — every control shows a focus ring.
- Status messages appear and clear.
- `git status` shows only the intended files; no screenshots or binaries in the tree (the font in `fonts/` is the exception).

## Git workflow

- Branches: `feature/[slug]` for new tools, `fix/[topic]` for fixes. Every change lands via a GitHub PR to `main`.
- `main` is protected by a GitHub ruleset: direct pushes, force pushes, and deletion are rejected. PRs merge by squash only, and the branch is deleted on merge.
- Commit subjects: imperative, sentence case, no prefixes — `Add Colour Picker tool`, `Fix DST handling in Timezone Comparison`. Body: a short paragraph on why, then a bullet list of what changed.
- Keep the working tree free of build-unrelated binaries; reference images from the PR, not the repo.
