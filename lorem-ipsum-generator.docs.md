# Lorem Ipsum Generator

Generate placeholder text for your designs and layouts. Choose from words, characters, sentences, or paragraphs.

## Features

- **Multiple units**: Generate by words, characters, sentences, or paragraphs
- **Configurable amount**: Set any amount from 1 to 10,000
- **Classic Lorem Ipsum**: Option to start with the traditional "Lorem ipsum dolor sit amet..."
- **One-click copy**: Copy generated text to clipboard instantly
- **Shareable links**: Share your settings via URL
- **Persistent state**: Settings and generated text saved to localStorage

## Usage

1. Enter the desired amount (1-10,000)
2. Select a unit type: Words, Characters, Sentences, or Paragraphs
3. Toggle "Start with Lorem ipsum..." checkbox as needed
4. Click **Generate**, or press Enter in the amount box, to create placeholder text
5. Click **Copy** to copy to clipboard
6. Click **Share URL** to share your settings
7. Click **Clear** to empty the text and go back to the default settings

## URL Parameters

- `?amount=50` - Number of units to generate (1-10,000)
- `?unit=words` - Unit type: `words`, `characters`, `sentences`, or `paragraphs`
- `?lorem=1` - Start with "Lorem ipsum...": `1` (yes) or `0` (no)

Example: `?amount=100&unit=words&lorem=1`

## Technical Notes

- All processing happens client-side in your browser
- No data is sent to any server
- Links hold the settings, not the text, which is random each time
- Settings and the generated text persist in localStorage between sessions
- URL parameters take priority over saved localStorage state
- Generated text uses classic Latin-based Lorem Ipsum vocabulary

## Created

2026-01-26 - Initial implementation

## Updated

2026-12-25 - Moved to the shared themes and script. Added Clear and Enter to generate. Characters gives exactly the number asked for, an amount of 0 is refused, errors go away after a good amount, and a link never holds an amount that is not allowed.
