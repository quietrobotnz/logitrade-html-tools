# URL Decoder

Split any URL into its parts and decode its query parameters in the browser.

## Features

- Decodes as you type or paste
- Shows the protocol, domain, port, path, hash and query parameters
- Decodes `%20`, `+` and other encoded characters in parameters
- Copy buttons for every part, parameter name and parameter value
- The address bar follows your work, so it can be bookmarked or shared
- Remembers your last URL

## Usage

1. Paste a URL into the URL box
2. Read its parts on the left and its query parameters on the right
3. Click Copy beside a value to copy it
4. Click Share URL to copy a link that opens the same URL

## URL Parameters

- `?url=<encoded-url>` - Opens the page with this URL

## Technical Notes

- Parses with the browser's built-in `URL` class; no data leaves your browser
- Shows the usual port when the URL names none: 443 for `https` and `wss`, 80 for `http` and `ws`, 21 for `ftp`
- Parameters are decoded once, so a URL inside a parameter keeps its own encoding
- Links are limited to 1,500 characters. Longer links made earlier still open

## Created

2026-01-29 - Initial implementation

## Updated

2026-12-25 - Moved to the shared themes and script. The address bar follows your work, long URLs wrap in the box, web socket URLs show their port, and Copy says whether it worked.
