# Base64 Encoder / Decoder

Encode text to Base64 or decode Base64 back to text with live conversion.

## Features

- **Encode mode** - Convert plain text to Base64
- **Decode mode** - Convert Base64 back to plain text
- **Live conversion** - Output updates as you type
- **UTF-8 support** - Handles multi-byte characters (emoji, accented characters, etc.)
- **URL sharing** - The URL follows your work and can be bookmarked or shared (up to 1500 chars)
- **localStorage** - Persists the mode and the input of both directions between sessions

## Usage

1. Select **Encode** or **Decode** mode using the toggle at the top
2. Type or paste content into the input pane
3. The output updates automatically as you type
4. Use **Copy** to copy the output, or **Share URL** to generate a shareable link

## URL Parameters

- `?input=<text>` - Pre-populate the input with URL-encoded text or Base64
- `?mode=decode` - Direction: `encode` or `decode`; Encode when left out

## Technical Notes

- All processing happens client-side; no data leaves your browser
- Text is encoded as UTF-8; Base64 that holds binary data is reported as an error
- Decode accepts line breaks, surrounding spaces and missing `=` signs
- A link holds the input of the current direction only

## Created

2026-03-31 - Initial implementation

## Updated

2026-12-25 - Moved to the shared themes and script. The URL follows your work, shared links keep spaces and line breaks at the ends, errors are in plain words, and Copy no longer claims success when it fails.
