# JSON to YAML

A browser-based tool for converting JSON to YAML in multiple styles.

## Features

- **Block Style**: Standard YAML with 2-space indentation
- **Flow Style**: Compact inline YAML representation
- **Quoted Strings**: All string values wrapped in double quotes
- **Live Conversion**: Converts as you type
- **Copy**: One-click copy for each output style
- **Share**: The URL follows your work and can be bookmarked or shared (up to 1500 chars)
- **Persistence**: Input and style saved to localStorage between sessions

## Usage

1. Paste or type JSON into the input area
2. Pick Block, Flow or Quoted; the YAML updates automatically
3. Click "Copy" to copy the YAML
4. Use "Share URL" to create a link with your JSON embedded

## URL Parameters

- `?json=<encoded-json>` - Pre-populate the input with URL-encoded JSON
- `?style=flow` or `?style=quoted` - Output style; Block when left out

## Technical Notes

- All processing happens client-side; no data leaves your browser
- Uses js-yaml 4.1.0 for YAML serialization
- URL sharing limited to ~1500 characters to ensure browser compatibility
- Responsive layout: side-by-side on desktop, stacked on mobile

## Created

2026-03-25 - Initial implementation with block, flow, and quoted string output styles.

## Updated

2026-12-25 - Moved to the shared themes and script. Styles are now a toggle, the URL follows your work, links containing `%` open, Quoted quotes every string, and Copy no longer claims success when it fails.
