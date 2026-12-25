# URL Cleaner

Remove click-tracking and UTM parameters from a URL while keeping everything else.

## Features

- Strips tracking parameters from a pasted link live, as you type
- Covers five families of click tags: UTM (`utm_*`), Google (`gclid`, `dclid`, …), social (`fbclid`, `igsh`, …), email (`mc_cid`, `mc_eid`), and other (`msclkid`, `pk_*`)
- Toggle any family on or off to control exactly what gets removed
- Keeps every other parameter, the path, and the hash — ordering and duplicates preserved
- Shows each removed parameter as a tag so you can see what was dropped
- Copy button for the cleaned URL
- Shareable URLs with the input and selected families embedded; the address bar follows your work
- Remembers your last URL and family selection via localStorage

## Usage

1. Paste a link into the URL field
2. Adjust the family checkboxes if you want to keep some trackers (all are on by default)
3. The cleaned URL and the list of removed parameters update instantly
4. Click **Copy** to copy the cleaned URL, or **Share URL** to copy a link that pre-loads it

## URL Parameters

- `input` — the URL to clean
- `fam` — comma-separated family ids to strip (`utm,google,social,email,other`); `none` strips nothing. When absent, or when no name in it is known, all families are enabled. Only the non-default selection is written into shared links.

## Technical Notes

- Parsing is done with plain string splitting on `?` and `#`, so it works on real URLs and on strings the `URL` constructor would reject
- Parameter names are matched case-insensitively after `decodeURIComponent`; `utm_` and `pk_` match as prefixes, every other tag on its exact name
- Kept parameters keep their original (still-encoded) segment text; the `?` is dropped when no parameters survive
- Rendering uses `textContent` only — user input is never inserted as HTML

## Created

2026-08-30 - Initial implementation

## Updated

2026-12-25 - Moved to the shared themes and script. The address bar follows your work, every `pk_` tag is removed, and your own family choice no longer changes what a shared link shows.
