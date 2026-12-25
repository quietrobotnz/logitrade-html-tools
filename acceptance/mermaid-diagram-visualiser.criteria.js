// ABOUTME: Acceptance criteria for Mermaid Diagram Visualiser, runnable before and after the refresh.
// ABOUTME: Looks for the words in the drawing, and uses only class names Mermaid itself puts in its SVG.

const fs = require('fs');

const OLD_KEY = 'mermaid-diagram-visualiser-src';
const input = t => t.page.locator('#mermaid-input');
const preview = t => t.page.locator('#preview');
const press = (t, name) => t.page.getByRole('button', { name, exact: true }).click();
const says = (t, pattern) => t.until(async () => pattern.test(await t.status()), `a message like ${pattern}`);
const search = t => new URL(t.page.url()).search;

// Waits until all these words are in the drawing. Loading Mermaid can take a while, so up to 10 s.
async function shows(t, ...words) {
    await t.page.waitForFunction(list => {
        const svg = document.querySelector('#preview svg');
        if (!svg) return false;
        const copy = svg.cloneNode(true);
        copy.querySelectorAll('style').forEach(style => style.remove());
        const text = copy.textContent.replace(/\s+/g, ' ');
        return list.every(word => text.includes(word));
    }, words, { timeout: 10000 }).catch(() => { throw new Error('Timed out waiting for a drawing with ' + words.join(', ')); });
    t.ok('drawn: ' + words.join(', ').slice(0, 80), true);
}

async function draw(t, source, ...words) {
    await t.open();
    await shows(t, 'Save to DB'); // the sample, so the library is ready
    await input(t).fill(source);
    if (words.length) await shows(t, ...words);
}

const failure = (t, pattern) => t.until(async () => pattern.test(await preview(t).innerText()), `an error like ${pattern} in the preview`);

// Contrast between the line joining two shapes and what is behind it.
const lineContrast = t => t.page.evaluate(() => {
    const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = colour => {
        pen.clearRect(0, 0, 1, 1);
        pen.fillStyle = colour;
        pen.fillRect(0, 0, 1, 1);
        return [...pen.getImageData(0, 0, 1, 1).data];
    };
    const light = colour => {
        const [r, g, b] = rgba(colour).slice(0, 3).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const line = document.querySelector('#preview svg path.flowchart-link');
    if (!line) return 0;
    let behind = line.closest('svg');
    while (behind.parentElement && rgba(getComputedStyle(behind).backgroundColor)[3] < 255) behind = behind.parentElement;
    const [a, b] = [light(getComputedStyle(line).stroke), light(getComputedStyle(behind).backgroundColor)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
});

async function download(t, name) {
    const [file] = await Promise.all([t.page.waitForEvent('download'), press(t, name)]);
    return { name: file.suggestedFilename(), bytes: fs.readFileSync(await file.path()) };
}

// Size of a PNG, the colour of its corner and how many of its pixels are dark.
const measure = (t, bytes) => t.page.evaluate(async base64 => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + base64;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
    const pen = canvas.getContext('2d');
    pen.drawImage(image, 0, 0);
    const data = pen.getImageData(0, 0, image.width, image.height).data;
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200 && Math.max(data[i], data[i + 1], data[i + 2]) < 110) dark++;
    return { width: image.width, height: image.height, corner: [...data.slice(0, 4)], dark };
}, bytes.toString('base64'));

// Is this text a well-formed SVG file?
const isSvg = (t, text) => t.page.evaluate(source => {
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    return doc.documentElement.localName === 'svg' && !doc.querySelector('parsererror');
}, text);

// Words that must appear in each example's drawing.
const EXAMPLES = {
    Flowchart: ['Read Input', 'Process Data', 'More Items?', 'Yes', 'No'],
    'Sequence Diagram': ['Web App', 'API Gateway', 'Login request', 'Token valid for 24h', 'Render dashboard'],
    'State Diagram': ['In Review', 'PeerReview', 'Archived', 'Changes Requested', 'Author can edit freely'],
    'ER Diagram': ['CUSTOMER', 'LINE_ITEM', 'appears in', 'unit_price', 'CATEGORY'],
    'Class Diagram': ['EventEmitter', 'ConsoleLogger', 'implements', '+rotate()', 'Application'],
    'Gantt Chart': ['Product Launch Plan', 'Market analysis', 'Public launch', 'Research'],
    'Pie Chart': ['Browser Market Share (2026)', 'Chrome [62.5]', '63%', 'Samsung Internet'],
    Mindmap: ['Web Development', 'PostgreSQL', 'Svelte', 'Azure'],
    Timeline: ['Early Web (1990s)', 'Gmail launches', '2024'],
    'Git Graph': ['feature/auth', 'Add login page', 'v1.0', 'develop'],
    'Quadrant Chart': ['Task Prioritisation Matrix', 'Do First', 'Fix login bug', 'High Impact'],
    'Sankey Diagram': ['Source Code', 'Production', 'Rollback']
};

// What Mermaid calls each kind of drawing.
const KINDS = {
    Flowchart: 'flowchart-v2', 'Sequence Diagram': 'sequence', 'State Diagram': 'stateDiagram', 'ER Diagram': 'er', 'Class Diagram': 'classDiagram', 'Gantt Chart': 'gantt',
    'Pie Chart': 'pie', Mindmap: 'mindmap', Timeline: 'timeline', 'Git Graph': 'gitGraph', 'Quadrant Chart': 'quadrantChart', 'Sankey Diagram': 'sankey'
};

module.exports = {
    criteria: [
        {
            id: 'sample',
            text: 'A first visit shows a sample flowchart, already drawn',
            async run(t) {
                await t.open();
                await shows(t, 'Start', 'Read Input', 'Valid?', 'Save to DB', 'End');
                t.is('shapes', await preview(t).locator('svg g.node').count(), 8);
                t.has('source', await input(t).inputValue(), 'graph TD');
            }
        },
        {
            id: 'examples-1',
            text: 'The flowchart, sequence, state, database, class and Gantt examples load and draw',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                t.is('examples in the menu', await t.page.locator('#examples option:not([value=""])').allInnerTexts(), Object.keys(EXAMPLES));
                for (const [name, words] of Object.entries(EXAMPLES).slice(0, 6)) {
                    await t.page.locator('#examples').selectOption({ label: name });
                    await shows(t, ...words);
                    t.is(name + ' kind', await preview(t).locator('svg').getAttribute('aria-roledescription'), KINDS[name]);
                }
            }
        },
        {
            id: 'examples-2',
            text: 'The pie, mindmap, timeline, Git, quadrant and Sankey examples load and draw',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                t.is('examples in the menu', await t.page.locator('#examples option:not([value=""])').allInnerTexts(), Object.keys(EXAMPLES));
                for (const [name, words] of Object.entries(EXAMPLES).slice(6)) {
                    await t.page.locator('#examples').selectOption({ label: name });
                    await shows(t, ...words);
                    t.is(name + ' kind', await preview(t).locator('svg').getAttribute('aria-roledescription'), KINDS[name]);
                }
            }
        },
        {
            id: 'error',
            text: 'A mistake in the source shows what is wrong and where, and fixing it brings the diagram back',
            async run(t) {
                await draw(t, 'graph TD\n    A --> B\n    B --> --> C\n    C --> D');
                await failure(t, /Parse error on line 3/);
                t.has('message', await preview(t).innerText(), /Parse error on line 3/);
                t.is('diagrams left', await preview(t).locator('svg').count(), 0);
                await input(t).fill('just some words');
                await failure(t, /No diagram type detected/);
                await input(t).fill('graph TD\n    Fixed');
                await shows(t, 'Fixed');
                t.ok('the error is gone', !/error/i.test(await preview(t).innerText()));
            }
        },
        {
            id: 'error-leftovers',
            text: 'A mistake leaves no stray "Syntax error" pictures at the bottom of the page',
            change: 'Each mistake added a large error picture below the footer before',
            async run(t) {
                await draw(t, 'graph TD\n    A -->');
                await failure(t, /Parse error/);
                await input(t).fill('graph TD\n    B -->');
                await t.page.waitForTimeout(900);
                await failure(t, /Parse error/);
                t.is('stray pictures', await t.page.evaluate(() => [...document.querySelectorAll('svg')].filter(svg => !svg.closest('#preview') && /Syntax error/.test(svg.textContent)).length), 0);
            }
        },
        {
            id: 'emptied',
            text: 'Deleting the source removes the diagram and asks for some',
            async run(t) {
                await draw(t, '');
                await t.until(async () => await preview(t).locator('svg').count() === 0, 'the diagram to go');
                t.has('preview', await preview(t).innerText(), /enter Mermaid/i);
            }
        },
        {
            id: 'share-percent',
            text: 'A shared link containing % opens, including Mermaid comments, and text like %41 is not altered',
            change: 'These links failed to open, or changed the text, before',
            async run(t) {
                const source = 'graph TD\n    %% a comment\n    A["100% of %41"]';
                await t.open({ src: source });
                await shows(t, '100% of %41');
                t.is('source', await input(t).inputValue(), source);
            }
        },
        {
            id: 'download-png',
            text: 'Download PNG saves diagram.png on a white background',
            async run(t) {
                await draw(t, 'pie\n    "Dark" : 1', 'Dark');
                const file = await download(t, 'Download PNG');
                t.is('file name', file.name, 'diagram.png');
                const png = await measure(t, file.bytes);
                t.is('corner colour', png.corner, [255, 255, 255, 255]);
                t.ok(`${png.dark} dark pixels, so something is drawn`, png.dark > 100);
                await says(t, /downloaded/i);
            }
        },
        {
            id: 'download-png-flowchart',
            text: 'Download PNG works for flowcharts, and the words in the boxes are in the picture',
            change: 'It did nothing for flowcharts, state, class, database and mindmap diagrams in Chrome before',
            async run(t) {
                // The box and its border are pale, so dark pixels can only come from the words.
                await draw(t, 'graph TD\n    A[WWWWWWWWWWWW]', 'WWWWWWWWWWWW');
                const file = await download(t, 'Download PNG');
                t.is('file name', file.name, 'diagram.png');
                const png = await measure(t, file.bytes);
                t.ok(`${png.dark} dark pixels, so the words are there`, png.dark > 200);
            }
        },
        {
            id: 'download-png-size',
            text: 'The PNG is twice the size of the diagram, so it stays sharp',
            change: 'Most diagrams were saved at a small fixed size before',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                await t.page.locator('#examples').selectOption({ label: 'Quadrant Chart' });
                await shows(t, 'Fix login bug');
                const png = await measure(t, (await download(t, 'Download PNG')).bytes);
                t.is('size', [png.width, png.height], [1000, 1000]); // Mermaid draws quadrant charts at 500 × 500
            }
        },
        {
            id: 'link-no-code',
            text: 'A diagram from a stranger cannot run code on this site, on opening or when clicked',
            async run(t) {
                await t.open({ src: 'graph TD\n    A["Trap <img src=x onerror=window.ran=1>"]\n    B["Bait"]\n    click B "javascript:window.ran=1"' });
                await shows(t, 'Trap', 'Bait');
                await preview(t).locator('svg g.node', { hasText: 'Bait' }).click();
                await t.page.waitForTimeout(300);
                t.is('code ran', await t.page.evaluate(() => window.ran === 1), false);
            }
        },
        {
            id: 'error-is-text',
            text: 'Web page code inside an error message is shown as text and never runs',
            async run(t) {
                await draw(t, 'oops <img src=x onerror=window.ran=1>');
                await failure(t, /<img src=x/);
                await t.page.waitForTimeout(200);
                t.is('pictures made from it', await preview(t).locator('img').count(), 0);
                t.is('code ran', await t.page.evaluate(() => window.ran === 1), false);
            }
        },
        {
            id: 'clear-while-drawing',
            text: 'Pressing Clear while a diagram is still being drawn keeps the page empty',
            change: 'The diagram appeared, and was saved, after Clear before',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                await t.page.evaluate(() => {
                    const menu = document.querySelector('#examples');
                    menu.value = [...menu.options].find(option => option.text === 'Pie Chart').value;
                    menu.dispatchEvent(new Event('change', { bubbles: true }));
                    [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Clear').click();
                });
                await t.page.waitForTimeout(1500);
                t.is('source', await input(t).inputValue(), '');
                t.is('diagrams', await preview(t).locator('svg').count(), 0);
                t.is('saved work', [await t.storage(), await t.storage(OLD_KEY)], [null, null]);
            }
        },
        {
            id: 'dark-mode',
            text: 'In dark mode the lines and arrows between shapes are easy to see, as soon as Dark is chosen',
            change: 'There was no dark mode before',
            async run(t) {
                await draw(t, 'graph TD\n    Alpha --> Beta', 'Alpha', 'Beta');
                await t.page.getByLabel('Light or dark').selectOption('dark');
                await t.until(async () => await lineContrast(t) >= 3, 'lines with a contrast of at least 3:1');
                t.ok('lines stand out from the background', true);
            }
        },
        {
            id: 'wide-fits',
            text: 'A very wide diagram or a long error does not make the page scroll sideways',
            async run(t) {
                const fits = async what => {
                    const wide = await t.page.evaluate(() => document.documentElement.scrollWidth);
                    t.ok(`${what}: page is ${wide}px wide`, wide <= t.page.viewportSize().width);
                };
                await draw(t, 'graph LR\n    ' + Array.from({ length: 20 }, (_, i) => 'Step' + i).join(' --> '), 'Step0', 'Step19');
                await fits('wide diagram');
                await input(t).fill('w'.repeat(400));
                await failure(t, /No diagram type/);
                await fits('error');
            }
        },
        {
            id: 'pinned',
            text: 'The drawing library is loaded at one exact version, so an outside release cannot break the tool',
            change: 'It loaded whatever version 11 was newest before',
            async run(t) {
                const urls = [];
                t.page.on('request', request => urls.push(request.url()));
                await t.open();
                await shows(t, 'Save to DB');
                const library = urls.filter(url => url.includes('/npm/mermaid@'));
                t.ok('the library was requested', library.length > 0);
                t.is('requests without an exact version', library.filter(url => !/mermaid@\d+\.\d+\.\d+\//.test(url)), []);
            }
        },
        {
            id: 'example-again',
            text: 'The example menu goes back to its prompt, so the same example can be loaded again after editing',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                await t.page.locator('#examples').selectOption({ label: 'Pie Chart' });
                await shows(t, 'Browser Market Share');
                t.is('menu', await t.page.locator('#examples').inputValue(), '');
                await input(t).fill('graph TD\n    Xray');
                await shows(t, 'Xray');
                await t.page.locator('#examples').selectOption({ label: 'Pie Chart' });
                await shows(t, 'Browser Market Share');
            }
        },
        {
            id: 'live',
            text: 'The diagram redraws by itself shortly after typing stops',
            async run(t) {
                await draw(t, 'graph LR\n    Left -->|goes to| Right', 'Left', 'Right', 'goes to');
                t.is('shapes', await preview(t).locator('svg g.node').count(), 2);
            }
        },
        {
            id: 'render-button',
            text: 'The Render button draws the current source',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                // Changes the text without the page noticing, so only the button can draw it.
                await input(t).evaluate(el => { el.value = 'graph TD\n    Pressed'; });
                await press(t, 'Render');
                await shows(t, 'Pressed');
            }
        },
        {
            id: 'tab-key',
            text: 'Tab in the editor inserts four spaces at the cursor and keeps typing there',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                await input(t).fill('ab');
                await input(t).press('Home');
                await input(t).press('ArrowRight');
                await input(t).press('Tab');
                await t.page.keyboard.type('c');
                t.is('source', await input(t).inputValue(), 'a    cb');
            }
        },
        {
            id: 'tab-replaces',
            text: 'Tab replaces selected text, and the diagram follows',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                await input(t).fill('graph TD\nXXXXTabbed');
                await input(t).evaluate(el => el.setSelectionRange(9, 13));
                await input(t).press('Tab');
                t.is('source', await input(t).inputValue(), 'graph TD\n    Tabbed');
                await shows(t, 'Tabbed');
            }
        },
        {
            id: 'keyboard-exit',
            text: 'Shift+Tab leaves the editor, so a keyboard user is not trapped in it',
            change: 'Both Tab and Shift+Tab only typed spaces before',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                await input(t).focus();
                await input(t).press('Shift+Tab');
                t.is('source', await input(t).inputValue(), 'graph TD\n    Xray');
                t.ok('the cursor has left the editor', await t.page.evaluate(() => document.activeElement.id !== 'mermaid-input'));
            }
        },
        {
            id: 'copy-source',
            text: 'Copy Source copies the source exactly',
            async run(t) {
                const source = 'graph TD\n    Alpha --> Beta\n    %% a note, 100% "ok"\n';
                await draw(t, source, 'Alpha', 'Beta');
                await press(t, 'Copy Source');
                await says(t, /copied to clipboard/i);
                t.is('clipboard', await t.clipboard(), source);
            }
        },
        {
            id: 'copy-svg',
            text: 'Copy SVG copies the drawing as a complete SVG file',
            async run(t) {
                await draw(t, 'graph TD\n    First --> Second', 'First', 'Second');
                await press(t, 'Copy SVG');
                await says(t, /copied to clipboard/i);
                const svg = await t.clipboard();
                t.ok('it is a well-formed SVG', await isSvg(t, svg));
                t.has('clipboard', svg, />\s*First\s*</);
                t.has('clipboard', svg, />\s*Second\s*</);
            }
        },
        {
            id: 'copy-source-fails',
            text: 'If the browser refuses the clipboard, Copy Source says it failed',
            change: 'Copy used to claim success',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                await t.refuseClipboard();
                await press(t, 'Copy Source');
                await says(t, /failed/);
                t.is('message', await t.status(), 'Copy failed — select and copy manually');
            }
        },
        {
            id: 'copy-svg-fails',
            text: 'If the browser refuses the clipboard, Copy SVG says it failed',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                await t.refuseClipboard();
                await press(t, 'Copy SVG');
                await says(t, /failed/i);
                t.has('message', await t.status(), /failed/i);
            }
        },
        {
            id: 'nothing-to-copy',
            text: 'With no source or no diagram, the copy and download buttons say there is nothing to use',
            async run(t) {
                await draw(t, '');
                await t.until(async () => await preview(t).locator('svg').count() === 0, 'the diagram to go');
                for (const [name, message] of [['Copy Source', /^Nothing to copy/], ['Copy SVG', /^(No diagram|Nothing) to copy/], ['Download SVG', /^(No diagram|Nothing) to download/], ['Download PNG', /^(No diagram|Nothing) to download/]]) {
                    await press(t, name);
                    await says(t, message);
                    t.has(name, await t.status(), message);
                }
            }
        },
        {
            id: 'download-svg',
            text: 'Download SVG saves diagram.svg, holding the drawing on screen',
            async run(t) {
                await draw(t, 'graph TD\n    First --> Second', 'First', 'Second');
                const file = await download(t, 'Download SVG');
                t.is('file name', file.name, 'diagram.svg');
                t.ok('it is a well-formed SVG', await isSvg(t, file.bytes.toString()));
                t.has('file', file.bytes.toString(), />\s*Second\s*</);
                await says(t, /downloaded/i);
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same diagram',
            async run(t) {
                const source = 'graph TD\n    Alpha["this & that + 1?"] --> Beta';
                await draw(t, source, 'this & that + 1?', 'Beta');
                const link = await t.share();
                await says(t, /copied to clipboard/);
                t.is('address', t.params().get('src'), source);
                await t.visit(link);
                await shows(t, 'this & that + 1?', 'Beta');
                t.is('source from the link', await input(t).inputValue(), source);
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share says to copy the link from the address bar',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                await t.refuseClipboard();
                await press(t, 'Share URL');
                await says(t, /^URL updated/);
                t.is('address', t.params().get('src'), 'graph TD\n    Xray');
            }
        },
        {
            id: 'share-empty',
            text: 'Sharing with no source says there is nothing to share',
            async run(t) {
                await draw(t, '');
                await press(t, 'Share URL');
                await says(t, /^Nothing to share/);
                t.is('address', search(t), '');
            }
        },
        {
            id: 'share-long',
            text: 'A diagram too long for a link is refused with a message',
            async run(t) {
                await draw(t, `graph TD\n    Xray\n    %% ${'x'.repeat(2100)}`, 'Xray');
                await press(t, 'Share URL');
                await says(t, /too l(ong|arge)/);
                t.is('address', search(t), '');
            }
        },
        {
            id: 'old-link',
            text: 'An old bookmark opens, even one longer than the new link limit',
            async run(t) {
                const source = `graph TD\n    Old --> Link\n    Old --> L2[${'word '.repeat(220)}]`; // today's limit is 2,000 characters
                await t.open('src=' + encodeURIComponent(source));
                await shows(t, 'Old', 'Link');
                t.is('source', await input(t).inputValue(), source);
                t.ok('the link is longer than the new limit', encodeURIComponent(source).length > 1500 && encodeURIComponent(source).length <= 2000);
            }
        },
        {
            id: 'link-message',
            text: 'Opening a shared link says that it was loaded from the URL',
            change: 'The message was wiped before anyone could read it',
            async run(t) {
                await t.open({ src: 'graph TD\n    Xray' });
                await shows(t, 'Xray');
                t.is('message', await t.status(), 'Loaded from URL');
            }
        },
        {
            id: 'bad-link',
            text: 'A link holding a broken diagram shows the error and does not break the page',
            async run(t) {
                await t.open({ src: 'graph TD\n    A -->' });
                await failure(t, /Parse error/);
                t.is('source', await input(t).inputValue(), 'graph TD\n    A -->');
                await input(t).fill('graph TD\n    Okay');
                await shows(t, 'Okay');
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows the source, so a bookmark holds what is on screen',
            change: 'The address changed only on Share before',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                await t.until(() => t.params().get('src') === 'graph TD\n    Xray', 'the address to update');
                await t.page.locator('#examples').selectOption({ label: 'Pie Chart' });
                await t.until(() => /^pie/.test(t.params().get('src')), 'the address after an example');
                t.has('address', t.params().get('src'), '"Chrome" : 62.5');
            }
        },
        {
            id: 'saved',
            text: 'The diagram is still there after closing and reopening the page, even a long one',
            async run(t) {
                const source = `graph TD\n    Kept\n    %% ${'x'.repeat(3000)}`;
                await draw(t, source, 'Kept');
                await t.open('', 'index');
                await t.open();
                await shows(t, 'Kept');
                t.is('source', await input(t).inputValue(), source);
            }
        },
        {
            id: 'saved-old',
            text: 'A diagram saved before the refresh still loads',
            async run(t) {
                await t.page.goto(t.base + '/robots.txt');
                await t.page.evaluate(key => localStorage.setItem(key, 'graph TD\n    A["Old 100%"]'), OLD_KEY);
                await t.open();
                await shows(t, 'Old 100%');
            }
        },
        {
            id: 'saved-new-wins',
            text: 'After an old saved diagram has been edited, the edited one returns, not the old one',
            async run(t) {
                await t.page.goto(t.base + '/robots.txt');
                await t.page.evaluate(key => localStorage.setItem(key, 'graph TD\n    Older'), OLD_KEY);
                await t.open();
                await shows(t, 'Older');
                await input(t).fill('graph TD\n    Newer');
                await shows(t, 'Newer');
                await t.open('', 'index');
                await t.open();
                await shows(t, 'Newer');
            }
        },
        {
            id: 'link-wins',
            text: 'A shared link wins over saved work',
            async run(t) {
                await draw(t, 'graph TD\n    Saved', 'Saved');
                await t.open('', 'index');
                await t.open({ src: 'graph TD\n    Linked' });
                await shows(t, 'Linked');
            }
        },
        {
            id: 'clear',
            text: 'Clear empties the source, the diagram, the address and the saved work, including work saved before the refresh',
            async run(t) {
                await t.page.goto(t.base + '/robots.txt');
                await t.page.evaluate(key => localStorage.setItem(key, 'graph TD\n    Older'), OLD_KEY);
                await t.open({ src: 'graph TD\n    Linked' });
                await shows(t, 'Linked');
                await press(t, 'Clear');
                t.is('source', await input(t).inputValue(), '');
                t.is('diagrams', await preview(t).locator('svg').count(), 0);
                t.is('address', search(t), '');
                t.is('saved work', [await t.storage(), await t.storage(OLD_KEY)], [null, null]);
                await t.open();
                await shows(t, 'Save to DB');
            }
        },
        {
            id: 'resize',
            text: 'On a computer the divider can be dragged to resize the two halves, and neither can be squeezed away; a phone has no divider',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                const handle = t.page.locator('#resize-handle');
                if (t.mobile) return t.is('divider shown', await handle.isVisible(), false);
                const width = async () => Math.round((await input(t).boundingBox()).width);
                const drag = async x => {
                    const box = await handle.boundingBox();
                    await t.page.mouse.move(box.x + box.width / 2, box.y + 50);
                    await t.page.mouse.down();
                    await t.page.mouse.move(x, box.y + 60, { steps: 4 });
                    await t.page.mouse.up();
                };
                const before = await width();
                const start = (await handle.boundingBox()).x;
                await drag(start + 200);
                const after = await width();
                t.ok(`the editor grew from ${before} to ${after}`, Math.abs(after - before - 200) < 25);
                await t.page.mouse.move(start - 100, 300);
                t.is('width after letting go', await width(), after);
                await drag(5);
                t.ok('the editor keeps some width', await width() >= 150);
                await drag(1275);
                t.ok('the preview keeps some width', (await preview(t).boundingBox()).width >= 150);
            }
        },
        {
            id: 'layout',
            text: 'The preview sits beside the editor on a computer, and below it at full width on a phone',
            async run(t) {
                await draw(t, 'graph TD\n    Xray', 'Xray');
                const [a, b] = [await input(t).boundingBox(), await preview(t).boundingBox()];
                if (t.mobile) t.ok('the preview is below, and both use the width', b.y >= a.y + a.height && a.width > 280 && b.width > 280);
                else t.ok('the preview is to the right', b.x >= a.x + a.width);
            }
        },
        {
            id: 'library-missing',
            text: 'If the drawing library cannot be downloaded, the page says so and keeps the source',
            change: 'The preview stayed blank with no explanation before',
            async run(t) {
                await t.mock('https://cdn.jsdelivr.net/**', route => route.abort());
                await t.open({ src: 'graph TD\n    Xray' });
                await t.until(async () => /(fail|could ?n.t|could not|unable|did ?n.t|did not).*load/i.test(await preview(t).innerText() + ' ' + await t.status()), 'a message about loading');
                t.is('source', await input(t).inputValue(), 'graph TD\n    Xray');
            }
        }
    ]
};
