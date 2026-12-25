# Word & Character Counter

A browser-based tool for counting words and characters in text with support for multiple sections.

## Features

- **Word Count**: Accurately counts words by splitting on whitespace
- **Character Count**: Counts all characters including spaces and punctuation; an emoji counts as one
- **Newlines**: Choose if line breaks count as characters
- **Multiple Sections**: Track different pieces of text independently
- **Real-time Updates**: Counts update as you type
- **Shareable URLs**: The URL follows your work and can be bookmarked or shared (up to 1500 chars)
- **Persistence**: All sections are saved to localStorage between sessions
- **Clean Interface**: Simple, distraction-free counting experience

## Usage

1. Type or paste text into the text area
2. Word and character counts update automatically
3. Click "Add Section" to track multiple pieces of text
4. Click "Remove" to delete a section (at least one section always remains)
5. Use "Share URL" to create a link with your sections embedded, or "Clear" to start again

## URL Parameters

- `?sections=<encoded-json>` - Pre-populate the tool with an array of text sections
- `?newlines=1` - Count line breaks as characters; not counted when left out

The tool automatically updates the URL as you type, allowing you to bookmark or share your current state. If the content exceeds URL length limits (~1500 characters), the URL parameter is cleared.

## Technical Notes

- All processing happens client-side; no data leaves your browser
- Word counting uses whitespace splitting (`/\s+/` regex)
- Characters are counted as a person sees them, with `Intl.Segmenter`
- Empty or whitespace-only text counts as 0 words
- Multiple sections are stored as a JSON array in the URL
- URL state updates automatically but only if content is under size limit

## Created

2026-01-19 - Initial implementation with multi-section support and URL sharing.

## Updated

2026-12-25 - Moved to the shared themes and script. Your work is saved, there is a Clear button, links keep the newline setting, links containing `%` open, and Copy reports what happened. The link limit is now 1500 characters, as in the other tools; longer old links still open.
