# Mermaid Diagram Visualiser

Render Mermaid diagrams in the browser with live preview.

## Features

- **Live preview**: Redraws as you type
- **Twelve examples**: Flowchart, sequence, state, ER, class, Gantt, pie, mindmap, timeline, Git graph, quadrant and Sankey
- **Export**: Download as SVG, or as PNG at twice the size on a white background
- **Copy**: Copy the source or the drawing as SVG
- **Resizable**: Drag the divider between source and preview, or focus it and use the arrow keys
- **Share**: The URL follows your work and can be bookmarked or shared (up to 1500 chars)
- **Persistence**: Your last diagram is saved to localStorage between sessions

## Usage

1. Type or paste Mermaid syntax into the editor, or load an example
2. The diagram redraws shortly after you stop typing; click "Render" to redraw it straight away
3. Use the buttons above the preview to copy or download the drawing
4. Use "Share URL" to create a link with your diagram embedded

Tab indents in the editor. Shift+Tab moves back out of it, and Esc then Tab moves on.

## URL Parameters

- `?src=<encoded-source>` - Pre-populate the editor with URL-encoded Mermaid syntax

## Technical Notes

- Uses [Mermaid](https://mermaid.js.org/) 11.17.2 from the jsDelivr CDN, with `securityLevel: strict`
- SVG files hold their labels as HTML, which browsers show but some drawing programs do not; use PNG for those
- Links in a diagram work only if they are `http`, `https` or `mailto` addresses, and open in a new tab. Every other address, event handler and script is removed before the drawing reaches the page, so copies and downloads are safe too
- Drawings always sit on a light background, because their colours are chosen for one, so dark mode shows what the exported file will look like
- All processing happens client-side

## Created

2026-03-15 - Initial implementation

## Updated

2026-12-25 - Moved to the shared themes and script. The URL follows your work, links containing `%` open, PNG download works for every diagram type and at full size, mistakes no longer leave error pictures below the page, the editor no longer traps the keyboard, and Copy no longer claims success when it fails.
