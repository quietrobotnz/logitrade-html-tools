# JSON Diff Tool

A browser-based tool for comparing two JSON documents and visualizing the differences as a git-like list of changes.

## Features

- **Side-by-side editors**: Two text areas for original and modified JSON
- **Deep recursive comparison**: Compares nested objects and arrays at all levels
- **Color-coded output**: Green for additions, red for removals, yellow for modifications
- **JSON path tracking**: Shows the exact path to each change (e.g., `$.address.city`, `$.skills[2]`)
- **Type change detection**: Highlights when a value changes type (string to number, etc.)
- **Counts**: Shows how many items were added, removed, and modified
- **Copy**: Copies the list of changes as text, with whole values
- **Format button**: Prettify JSON in each editor
- **Swap button**: Flip original and modified content, and compare again
- **Sample data**: Load example data to try the tool
- **Keyboard shortcut**: Ctrl/Cmd + Enter to compare
- **Share**: The URL follows your work and can be bookmarked or shared (up to 8,000 characters)
- **Persistence**: Both documents are saved in the browser between sessions

## Usage

1. Paste or type JSON into the "Original" box
2. Paste or type JSON into the "Modified" box
3. Click "Compare JSON" or press Ctrl/Cmd + Enter
4. Read the list of changes:
   - **+** (green): Property or value was added in the modified version
   - **-** (red): Property or value was removed from the original
   - **~** (yellow): Property value was changed (shows old → new)

## URL Parameters

- `?data=<encoded-json>` - Both documents, as `{"original": "…", "modified": "…"}` with each document as text

## Technical Notes

- All processing happens client-side; no data leaves your browser
- Uses recursive deep comparison algorithm for accurate nested diffs
- Handles arrays by index comparison
- Detects and reports type mismatches between values
- Syntax errors are reported with line and column numbers, worded the same in every browser
- Links hold two documents, so the limit is 8,000 characters instead of the usual 1,500

## Created

2026-01-22 - Initial implementation with side-by-side editors, deep diff algorithm, and color-coded output.

## Updated

2026-12-25 - Moved to the shared themes and script. The URL follows your work, links containing `%` open, the list of changes can be copied, Swap compares again, and every syntax error shows its line and column.
