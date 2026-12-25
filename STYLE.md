# Style guide

Every page on tools.julianwyngaard.dev shares two files. `tools.css` holds the themes, base
typography and components. `tools.js` holds the header, the theme choice, sharing and saving. A new
tool is mostly markup plus the code that does its job.

Start from `docs/tool-template.html`, the canonical skeleton. `json-to-yaml.html` is a finished
example.

## Include them

```html
<title>[Tool Name] - tools.julianwyngaard.dev</title>
<link rel="stylesheet" href="tools.css">
<script src="tools.js"></script>
```

Keep the script in `<head>` without `defer`. It sets the theme before the page draws, so the wrong
theme never flashes up.

## Themes

Visitors pick a theme in the header, and the browser remembers it for every tool. Each theme has a
light and a dark version. Auto follows the device.

| Theme | `data-theme` | Look |
|---|---|---|
| Spec sheet (default) | `spec` | Black and white, JetBrains Mono headings and controls, square corners, yellow for what is selected |
| Clean sheet | `clean` | White, blue accent, rounded corners, panels set apart |
| Workbench | `workbench` | Compact and full width, teal accent, joined panels |

**A theme is a list of token values and nothing else.** All three share the same markup and layout.
This is what keeps three themes affordable, so:

- A tool never mentions a theme. It uses tokens and works in all six looks.
- `tools.css` has no rules for one theme outside its token list. If a theme needs something new, add
  a token and give it a value in all three.
- A shared link never carries a theme. People see their own choice.

`docs/looks.html?page=[slug]` shows a page in all six looks at once.

## Tokens

Colours that change with light and dark are written `light-dark(#light, #dark)`.

| Token | Use |
|---|---|
| `--ink` / `--muted` | Text / ledes, hints, metadata |
| `--link` | Links, focus rings, accent-coloured text |
| `--primary` / `--on-primary` | Background / text of the main button. Always use them as a pair |
| `--primary-dark` | Hover on the main button |
| `--selected-bg` / `--selected-ink` | The chosen option, row or cell |
| `--surface` | Page, panel and control background |
| `--surface-alt` | Panel headers, code blocks, chips |
| `--surface-hover` | Hover on buttons and rows |
| `--border` | Control borders: inputs, selects, buttons |
| `--line` | Hairlines inside content: table rows, footer rule |
| `--panel-line` | Edges of cards and the header |
| `--ok-*`, `--warn-*`, `--err-*`, `--info-*` | Status messages and badges, each as `-bg` and `-ink` |
| `--radius` / `--radius-pill` | Every corner / chips |
| `--font` / `--mono` | Prose / data, code, textareas |
| `--heading` / `--ui` | Headings / buttons, labels, panel titles |
| `--focus-ring` | `box-shadow` ring on focused fields |

`--bar`, `--link-line`, `--h1-size`, `--page-top`, `--max-width` and `--panel-gap` belong to the
page layout. Tools have no reason to use them.

Two mistakes to avoid:

- `--primary` as a text colour. It is made to sit behind `--on-primary`, and can be too dark to read
  as text in dark mode. Use `--link`.
- White text on `--primary`. In Spec sheet's dark mode the button is white. Use `--on-primary`.

If a tool needs a colour of its own, such as the working hours in Timezone Comparison, define it once
at the top of its `<style>` with `light-dark()`. A colour that must never change, such as a swatch
in Color Picker, gets a `/* fixed: reason */` comment on its line.

`npm run build` fails on any other fixed colour, and on any theme whose text falls below 4.5:1
contrast.

## Type and spacing

| Role | Size |
|---|---|
| `h1` | Set by the theme, 1.4 to 2rem |
| `h2` | `1.15rem`, `margin-top: 2rem` |
| Body | `1rem` / 1.6 |
| Controls | `0.95rem` |
| Labels, table cells, small text | `0.82–0.9rem` |

Labels and table headers are in sentence case, never uppercase.

Spacing is multiples of `0.25rem`. One block of content to the next is `1rem`; a section is `2rem`.
Button rows and inline groups use `gap: 0.5rem`. Use `rem` everywhere; `px` only for borders.

Transitions are `0.12s` on `background`, `border-color` and `box-shadow` only, and
`prefers-reduced-motion: reduce` switches them off.

## Components

**Header.** `tools.js` fills in the element.

```html
<site-header></site-header>
<h1>Tool Name</h1>
<p class="lede">One sentence telling the user what to do.</p>
```

**Toolbar.** Modes and the tool's own actions, a spacer, then Share URL and Clear. On a phone the
spacer goes and a segmented toggle takes the full width.

```html
<div class="buttons">
    <div class="segmented">…</div>
    <span class="spacer"></span>
    <button id="share" class="primary">Share URL</button>
    <button id="clear">Clear</button>
</div>
```

**Buttons.** `.primary` for the one main action; `.small` for actions inside a card, like Copy. If
the tool has its own main action, such as Look up, that is the primary and Share URL is plain.

```html
<button class="primary">Look up</button>
<button>Share URL</button>
<button class="small">Copy</button>
```

**Segmented toggle.** For modes where one is always on. Keep `.active` and `aria-pressed` in step.

```html
<div class="segmented" role="group" aria-label="Direction">
    <button class="active" aria-pressed="true">Encode</button>
    <button aria-pressed="false">Decode</button>
</div>
```

**Panes.** Input beside output. They stack at the breakpoint, and the theme decides if they are apart
or share an edge. A `textarea` or `pre` directly inside a card fills it.

```html
<main class="panes">
    <section class="card">
        <div class="card-header"><label for="input">JSON</label></div>
        <textarea id="input" spellcheck="false"></textarea>
    </section>
    <section class="card">
        <div class="card-header">
            <label for="output">YAML</label>
            <span class="spacer"></span>
            <button id="copy" class="small">Copy</button>
        </div>
        <textarea id="output" readonly></textarea>
    </section>
</main>
```

**Card.** One panel on its own. Put loose content in a `.card-body`. A table goes straight into the
card.

**Field.** A label stacked over its control. Wrap several in `.field-row` to sit them side by side;
the row stacks at the breakpoint.

```html
<div class="field">
    <label for="domain">Domain</label>
    <input id="domain" type="text">
</div>
```

**Status.** One per page, immediately before the footer. Empty means hidden.

```html
<div id="status" class="status" role="status" aria-live="polite"></div>
```

**Chip** (clickable pill) and **badge** (state label).

```html
<button class="chip">example.com</button>
<span class="badge ok">NOERROR</span>
<span class="badge err">SERVFAIL</span>
<span class="badge warn">Truncated</span>
<span class="badge info">DNSSEC</span>
```

**Table.** Rows are hairlines and numbers are tabular. Wrap anything wider than the page in
`.scroll-x`.

**Homepage only.** `.finder` and `.index-group` / `.index-row` live in `tools.css` but belong to
`index.html`. Don't use them in tools.

## Shared behaviour: `tools.js`

`tools.js` adds one global, `Tools`:

| Function | What it does |
|---|---|
| `Tools.createTool(options)` | Loads the tool's state, keeps it saved and in the URL, and wires `#share` and `#clear` |
| `Tools.showStatus(message, type)` | Shows a message in `#status`. An empty message clears it |
| `Tools.copyText(text)` | Copies text and reports what really happened |

`createTool()` works on one plain object, the tool's state. It calls `setState` straight away with
the state from the URL, from saved work or from the sample, in that order. It returns `changed()`,
which the tool calls after every change the user makes. That also clears a failed Share or Copy message.

| Option | Meaning |
|---|---|
| `slug` | The filename stem. Work is saved under `[slug]-state` |
| `sample` | State for a first visit |
| `empty` | State after Clear |
| `getState()` | Reads the state from the page |
| `setState(state)` | Puts a state on the page and runs the tool |
| `toParams(state)` | Returns the query params as an object. Empty values are left out |
| `fromParams(params)` | Returns a state from `URLSearchParams`, or `null` if there is none or it is malformed |
| `validate(state)` | Optional. Checks saved work, and returns a good state or `null` |
| `fromLegacy(text)` | Optional. Turns work saved in an older format into a state, or returns `null` |
| `maxUrlLength` | Optional. 1,500 by default |
| `liveUrl` | Optional. `false` keeps the state out of the address bar until Share is pressed, and takes it out again at the next change. Use it for credentials |
| `save` | Optional. `false` never saves the state, and deletes any saved before. Use it for credentials |
| `shareWarning` | Optional. A sentence added to the message after Share |

A tool that draws colours in JavaScript, such as a diagram, redraws on the document's `lookchange`
event.

## Do

- Use tokens: `var(--line)`, `var(--radius)`, `var(--mono)`.
- Keep tool CSS inline and scoped under a tool-specific class.
- Use single class or element selectors; no IDs in CSS, no `!important`.
- One breakpoint: `@media (max-width: 640px)`.
- Check all six looks at desktop and phone width before opening a PR.

## Don't

- Don't write `[data-theme]` or `[data-mode]` in a tool.
- Don't redefine base tokens or restyle base elements (`button`, `input`, `table`) in a tool.
- Don't write `outline: none` without a replacement ring.
- Don't add breakpoints, radii or status colours of your own.
- Don't put shadows on cards or animate for decoration. A soft shadow on a floating dropdown is the
  only exception.
- Don't add web fonts. JetBrains Mono is self-hosted, and only Spec sheet downloads it.
- Don't use `px` for anything but borders.

## Canonical strings

Use these exactly, so the tools read as one product. `tools.js` already does.

Share URL · URL copied to clipboard · URL updated — copy from address bar · Nothing to share ·
URL too long to share · Copied to clipboard · Copy failed — select and copy manually ·
Nothing to copy · Loaded from URL · Cleared
