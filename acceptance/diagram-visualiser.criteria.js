// ABOUTME: Acceptance criteria for Diagram Visualiser (Graphviz), runnable before and after the refresh.
// ABOUTME: Counts the boxes and arrows Graphviz draws, using the class names Graphviz itself puts in its SVG.

const fs = require('fs');

const OLD_KEY = 'diagram-visualiser-dot';
const input = t => t.page.locator('#dot-input');
const preview = t => t.page.locator('#preview');
const press = (t, name) => t.page.getByRole('button', { name, exact: true }).click();
const says = (t, pattern) => t.until(async () => pattern.test(await t.status()), `a message like ${pattern}`);
const search = t => new URL(t.page.url()).search;

// What is drawn: the names of the shapes, the arrows and every visible label.
const drawn = t => t.page.evaluate(() => {
    const titles = kind => [...document.querySelectorAll(`#preview svg g.${kind} > title`)].map(e => e.textContent).sort();
    return { nodes: titles('node'), edges: titles('edge'), groups: titles('cluster'), labels: [...document.querySelectorAll('#preview svg text')].map(e => e.textContent.trim()) };
});

// Waits until the drawing has exactly these shapes, and returns it.
async function shows(t, ...nodes) {
    const want = JSON.stringify([...nodes].sort());
    await t.until(async () => JSON.stringify((await drawn(t)).nodes) === want, 'a drawing of ' + nodes.join(', '));
    const now = await drawn(t);
    t.is('shapes', now.nodes, [...nodes].sort());
    return now;
}

async function draw(t, dot, ...nodes) {
    await t.open();
    await shows(t, 'decision', 'end', 'process1', 'process2', 'start'); // the sample, so the engine is ready
    await input(t).fill(dot);
    return nodes.length ? shows(t, ...nodes) : null;
}

const failure = (t, pattern) => t.until(async () => pattern.test(await preview(t).innerText()), `an error like ${pattern} in the preview`);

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

const EXAMPLES = {
    'Simple Graph': { nodes: ['a', 'b', 'c', 'd'], edges: ['a->b', 'b->c', 'b->d'], groups: 0, labels: [] },
    Flowchart: { nodes: ['decision', 'end', 'process1', 'process2', 'start'], edges: ['decision->process1', 'decision->process2', 'process1->end', 'process2->end', 'start->decision'], groups: 0, labels: ['yes', 'no'] },
    'State Machine': { nodes: ['error', 'idle', 'loading', 'success'], edges: ['error->loading', 'idle->loading', 'loading->error', 'loading->success', 'success->idle'], groups: 0, labels: ['fetch', '200 OK', 'fail', 'retry', 'reset'] },
    Clustered: { nodes: ['api_client', 'api_server', 'cache', 'database', 'ui'], edges: ['api_client->api_server', 'api_server->cache', 'api_server->database', 'ui->api_client'], groups: 2, labels: ['Frontend', 'Backend'] }
};

module.exports = {
    criteria: [
        {
            id: 'sample',
            text: 'A first visit shows a sample flowchart, already drawn',
            async run(t) {
                await t.open();
                await shows(t, ...EXAMPLES.Flowchart.nodes);
                t.has('source', await input(t).inputValue(), 'digraph flowchart');
            }
        },
        {
            id: 'examples',
            text: 'Each of the four examples loads and draws every shape, arrow, group and label',
            async run(t) {
                await draw(t, 'digraph{x}', 'x');
                for (const [name, want] of Object.entries(EXAMPLES)) {
                    await t.page.locator('#examples').selectOption({ label: name });
                    const now = await shows(t, ...want.nodes);
                    t.is(name + ' arrows', now.edges, want.edges);
                    t.is(name + ' groups', now.groups.length, want.groups);
                    t.is(name + ' missing labels', want.labels.filter(label => !now.labels.includes(label)), []);
                }
            }
        },
        {
            id: 'example-again',
            text: 'The example menu goes back to its prompt, so the same example can be loaded again after editing',
            async run(t) {
                await draw(t, 'digraph{x}', 'x');
                await t.page.locator('#examples').selectOption({ label: 'Simple Graph' });
                await shows(t, 'a', 'b', 'c', 'd');
                t.is('menu', await t.page.locator('#examples').inputValue(), '');
                await input(t).fill('digraph{x}');
                await shows(t, 'x');
                await t.page.locator('#examples').selectOption({ label: 'Simple Graph' });
                await shows(t, 'a', 'b', 'c', 'd');
            }
        },
        {
            id: 'live',
            text: 'The diagram redraws by itself shortly after typing stops',
            async run(t) {
                const now = await draw(t, 'digraph { left -> right [label="goes to"] }', 'left', 'right');
                t.is('arrows', now.edges, ['left->right']);
                t.ok('the arrow is labelled', now.labels.includes('goes to'));
            }
        },
        {
            id: 'render-button',
            text: 'The Render button draws the current source',
            async run(t) {
                await draw(t, 'digraph{x}', 'x');
                // Changes the text without the page noticing, so only the button can draw it.
                await input(t).evaluate(el => { el.value = 'digraph{pressed}'; });
                await press(t, 'Render');
                await shows(t, 'pressed');
            }
        },
        {
            id: 'undirected',
            text: 'Undirected graphs draw plain lines without arrowheads',
            async run(t) {
                const now = await draw(t, 'graph { a -- b }', 'a', 'b');
                t.is('lines', now.edges, ['a--b']);
                t.is('arrowheads', await preview(t).locator('g.edge polygon').count(), 0);
                await input(t).fill('digraph { a -> c }');
                await shows(t, 'a', 'c');
                t.is('arrowheads when directed', await preview(t).locator('g.edge polygon').count(), 1);
            }
        },
        {
            id: 'shapes',
            text: 'Shapes, colours, table-like records and accented labels are drawn as written',
            async run(t) {
                const now = await draw(t, 'digraph { a [shape=box, style=filled, fillcolor="#ff0000", label="Zoë & Søn"]; b [shape=circle]; c [shape=record, label="one|two"] }', 'a', 'b', 'c');
                t.is('red boxes', await preview(t).locator('g.node polygon[fill="#ff0000"], g.node polygon[fill="red"]').count(), 1);
                t.is('round shapes', await preview(t).locator('g.node ellipse').count(), 1);
                t.is('missing labels', ['Zoë & Søn', 'one', 'two'].filter(label => !now.labels.includes(label)), []);
            }
        },
        {
            id: 'layout-engine',
            text: 'A layout named in the source is used: here two shapes are placed level by hand',
            async run(t) {
                await draw(t, 'digraph { layout=neato; a [pos="0,0!"]; b [pos="2,0!"]; a -> b }', 'a', 'b');
                const place = name => preview(t).locator('g.node', { hasText: name }).locator('ellipse').boundingBox();
                const [a, b] = [await place('a'), await place('b')];
                t.ok('b is level with a and to its right', Math.abs(a.y - b.y) < 2 && b.x > a.x + a.width);
            }
        },
        {
            id: 'error',
            text: 'A mistake in the source shows what is wrong and where, and fixing it brings the diagram back',
            async run(t) {
                await draw(t, 'digraph {\n  a ->\n}');
                await failure(t, /syntax error in line 3/);
                t.has('message', await preview(t).innerText(), /syntax error in line 3/);
                t.is('diagrams left', await preview(t).locator('svg').count(), 0);
                await input(t).fill('digraph {\n  a -> fixed\n}');
                await shows(t, 'a', 'fixed');
                t.ok('the error is gone', !/syntax error/.test(await preview(t).innerText()));
            }
        },
        {
            id: 'emptied',
            text: 'Deleting the source removes the diagram and asks for some',
            async run(t) {
                await draw(t, '');
                await t.until(async () => await preview(t).locator('svg').count() === 0, 'the diagram to go');
                t.has('preview', await preview(t).innerText(), /enter DOT/i);
            }
        },
        {
            id: 'tab-key',
            text: 'Tab in the editor inserts four spaces at the cursor and keeps typing there',
            async run(t) {
                await draw(t, 'digraph{x}', 'x');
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
                await draw(t, 'digraph{x}', 'x');
                await input(t).fill('XXXXdigraph{tabbed}');
                await input(t).evaluate(el => el.setSelectionRange(0, 4));
                await input(t).press('Tab');
                t.is('source', await input(t).inputValue(), '    digraph{tabbed}');
                await shows(t, 'tabbed');
            }
        },
        {
            id: 'keyboard-exit',
            text: 'Shift+Tab leaves the editor, so a keyboard user is not trapped in it',
            change: 'Both Tab and Shift+Tab only typed spaces before',
            async run(t) {
                await draw(t, 'digraph{x}', 'x');
                await input(t).focus();
                await input(t).press('Shift+Tab');
                t.is('source', await input(t).inputValue(), 'digraph{x}');
                t.ok('the cursor has left the editor', await t.page.evaluate(() => document.activeElement.id !== 'dot-input'));
            }
        },
        {
            id: 'copy-dot',
            text: 'Copy DOT copies the source exactly',
            async run(t) {
                const dot = 'digraph {\n    a -> b; // 100% "ok"\n}\n';
                await draw(t, dot, 'a', 'b');
                await press(t, 'Copy DOT');
                await says(t, /copied to clipboard/i);
                t.is('clipboard', await t.clipboard(), dot);
            }
        },
        {
            id: 'copy-svg',
            text: 'Copy SVG copies the drawing as a complete SVG file',
            async run(t) {
                await draw(t, 'digraph { first -> second }', 'first', 'second');
                await press(t, 'Copy SVG');
                await says(t, /copied to clipboard/i);
                const svg = await t.clipboard();
                t.ok('it is a well-formed SVG', await isSvg(t, svg));
                t.has('clipboard', svg, />first<\/text>/);
                t.has('clipboard', svg, />second<\/text>/);
            }
        },
        {
            id: 'copy-dot-fails',
            text: 'If the browser refuses the clipboard, Copy DOT says it failed',
            change: 'Copy used to claim success',
            async run(t) {
                await draw(t, 'digraph{x}', 'x');
                await t.refuseClipboard();
                await press(t, 'Copy DOT');
                await says(t, /failed/);
                t.is('message', await t.status(), 'Copy failed — select and copy manually');
            }
        },
        {
            id: 'copy-svg-fails',
            text: 'If the browser refuses the clipboard, Copy SVG says it failed',
            async run(t) {
                await draw(t, 'digraph{x}', 'x');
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
                for (const [name, message] of [['Copy DOT', /^Nothing to copy/], ['Copy SVG', /^(No diagram|Nothing) to copy/], ['Download SVG', /^(No diagram|Nothing) to download/], ['Download PNG', /^(No diagram|Nothing) to download/]]) {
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
                await draw(t, 'digraph { first -> second }', 'first', 'second');
                const file = await download(t, 'Download SVG');
                t.is('file name', file.name, 'diagram.svg');
                t.ok('it is a well-formed SVG', await isSvg(t, file.bytes.toString()));
                t.has('file', file.bytes.toString(), />second<\/text>/);
                await says(t, /downloaded/i);
            }
        },
        {
            id: 'download-png',
            text: 'Download PNG saves diagram.png at twice the size of the drawing, on a white background',
            async run(t) {
                await draw(t, 'digraph{a}', 'a');
                const file = await download(t, 'Download PNG');
                t.is('file name', file.name, 'diagram.png');
                const png = await measure(t, file.bytes);
                // One default shape is 54 × 36 points plus a margin of 4: 62 × 44 points, or 82.7 × 58.7 pixels.
                t.ok(`${png.width} × ${png.height} is about 165 × 117`, Math.abs(png.width - 165) <= 4 && Math.abs(png.height - 117) <= 4);
                t.is('corner colour', png.corner, [255, 255, 255, 255]);
                t.ok(`${png.dark} dark pixels, so something is drawn`, png.dark > 100);
                await says(t, /downloaded/i);
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same diagram',
            async run(t) {
                const dot = 'digraph {\n    a -> b [label="this & that + #1?"];\n}';
                await draw(t, dot, 'a', 'b');
                const link = await t.share();
                await says(t, /copied to clipboard/);
                t.is('address', t.params().get('dot'), dot);
                await t.visit(link);
                const now = await shows(t, 'a', 'b');
                t.is('source from the link', await input(t).inputValue(), dot);
                t.ok('the label is intact', now.labels.includes('this & that + #1?'));
            }
        },
        {
            id: 'share-percent',
            text: 'A shared link containing % opens, and text like %41 is not altered',
            change: 'These links failed to open, or changed the text, before',
            async run(t) {
                await t.open({ dot: 'digraph { a [label="100%"]; b [label="%41"] }' });
                const now = await shows(t, 'a', 'b');
                t.is('labels', now.labels, ['100%', '%41']);
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share says to copy the link from the address bar',
            async run(t) {
                await draw(t, 'digraph{x}', 'x');
                await t.refuseClipboard();
                await press(t, 'Share URL');
                await says(t, /^URL updated/);
                t.is('address', t.params().get('dot'), 'digraph{x}');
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
                await draw(t, `digraph { /* ${'x'.repeat(2100)} */ x }`, 'x');
                await press(t, 'Share URL');
                await says(t, /too l(ong|arge)/);
                t.is('address', search(t), '');
            }
        },
        {
            id: 'old-link',
            text: 'An old bookmark opens, even one longer than the new link limit',
            async run(t) {
                const dot = `digraph { old -> link /* ${'x'.repeat(1700)} */ }`; // today's limit is 2,000 characters
                await t.open('dot=' + encodeURIComponent(dot));
                await shows(t, 'old', 'link');
                t.is('source', await input(t).inputValue(), dot);
            }
        },
        {
            id: 'link-message',
            text: 'Opening a shared link says that it was loaded from the URL',
            change: 'The message was wiped before anyone could read it',
            async run(t) {
                await t.open({ dot: 'digraph{x}' });
                await shows(t, 'x');
                t.is('message', await t.status(), 'Loaded from URL');
            }
        },
        {
            id: 'bad-link',
            text: 'A link holding a broken diagram shows the error and does not break the page',
            async run(t) {
                await t.open({ dot: 'digraph { a -> }' });
                await failure(t, /syntax error/);
                t.is('source', await input(t).inputValue(), 'digraph { a -> }');
                await input(t).fill('digraph{ok}');
                await shows(t, 'ok');
            }
        },
        {
            id: 'link-no-code',
            text: 'A diagram from a stranger cannot run code on this site when a shape in it is clicked',
            change: 'A shared diagram could run code when clicked before',
            async run(t) {
                await t.open({ dot: 'digraph { trap [URL="javascript:window.ran=1", target="_self"] }' });
                await shows(t, 'trap');
                await preview(t).locator('svg text').click();
                await t.page.waitForTimeout(300);
                t.is('code ran', await t.page.evaluate(() => window.ran === 1), false);
            }
        },
        {
            id: 'code-is-text',
            text: 'Web page code inside a label or an error is shown as text and never runs',
            async run(t) {
                const code = '<img src=x onerror=window.ran=1>';
                const now = await draw(t, `digraph { a [label="${code}"] }`, 'a');
                t.ok('the label shows the code', now.labels.includes(code));
                await input(t).fill(`digraph { a [label=${code} ] ] }`);
                await failure(t, /syntax error/);
                await t.page.waitForTimeout(200);
                t.is('pictures made from it', await preview(t).locator('img').count(), 0);
                t.is('code ran', await t.page.evaluate(() => window.ran === 1), false);
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows the source, so a bookmark holds what is on screen',
            change: 'The address changed only on Share before',
            async run(t) {
                await draw(t, 'digraph{x}', 'x');
                await t.until(() => t.params().get('dot') === 'digraph{x}', 'the address to update');
                await t.page.locator('#examples').selectOption({ label: 'Simple Graph' });
                await t.until(() => /rankdir=LR/.test(t.params().get('dot')), 'the address after an example');
                t.has('address', t.params().get('dot'), 'a -> b -> c;');
            }
        },
        {
            id: 'saved',
            text: 'The diagram is still there after closing and reopening the page, even a long one',
            async run(t) {
                const dot = `digraph { kept /* ${'x'.repeat(3000)} */ }`;
                await draw(t, dot, 'kept');
                await t.open('', 'index');
                await t.open();
                await shows(t, 'kept');
                t.is('source', await input(t).inputValue(), dot);
            }
        },
        {
            id: 'saved-old',
            text: 'A diagram saved before the refresh still loads',
            async run(t) {
                await t.page.goto(t.base + '/robots.txt');
                await t.page.evaluate(key => localStorage.setItem(key, 'digraph { old [label="100%"] }'), OLD_KEY);
                await t.open();
                const now = await shows(t, 'old');
                t.is('label', now.labels, ['100%']);
            }
        },
        {
            id: 'saved-new-wins',
            text: 'After an old saved diagram has been edited, the edited one returns, not the old one',
            async run(t) {
                await t.page.goto(t.base + '/robots.txt');
                await t.page.evaluate(key => localStorage.setItem(key, 'digraph{old}'), OLD_KEY);
                await t.open();
                await shows(t, 'old');
                await input(t).fill('digraph{newer}');
                await shows(t, 'newer');
                await t.open('', 'index');
                await t.open();
                await shows(t, 'newer');
            }
        },
        {
            id: 'link-wins',
            text: 'A shared link wins over saved work',
            async run(t) {
                await draw(t, 'digraph{saved}', 'saved');
                await t.open('', 'index');
                await t.open({ dot: 'digraph{link}' });
                await shows(t, 'link');
            }
        },
        {
            id: 'clear',
            text: 'Clear empties the source, the diagram, the address and the saved work, including work saved before the refresh',
            async run(t) {
                await t.page.goto(t.base + '/robots.txt');
                await t.page.evaluate(key => localStorage.setItem(key, 'digraph{old}'), OLD_KEY);
                await t.open({ dot: 'digraph{link}' });
                await shows(t, 'link');
                await press(t, 'Clear');
                t.is('source', await input(t).inputValue(), '');
                t.is('diagrams', await preview(t).locator('svg').count(), 0);
                t.is('address', search(t), '');
                t.is('saved work', [await t.storage(), await t.storage(OLD_KEY)], [null, null]);
                await t.open();
                await shows(t, ...EXAMPLES.Flowchart.nodes);
            }
        },
        {
            id: 'resize',
            text: 'On a computer the divider can be dragged to resize the two halves, and neither can be squeezed away; a phone has no divider',
            async run(t) {
                await draw(t, 'digraph{x}', 'x');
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
                await draw(t, 'digraph{x}', 'x');
                const [a, b] = [await input(t).boundingBox(), await preview(t).boundingBox()];
                if (t.mobile) t.ok('the preview is below, and both use the width', b.y >= a.y + a.height && a.width > 280 && b.width > 280);
                else t.ok('the preview is to the right', b.x >= a.x + a.width);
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
                const names = Array.from({ length: 30 }, (_, i) => 'step' + i);
                await draw(t, `digraph { rankdir=LR; ${names.join(' -> ')} }`, ...names);
                await fits('wide diagram');
                await input(t).fill(`digraph { a [label=b ${'w'.repeat(300)} ] ] }`);
                await failure(t, /syntax error/);
                await fits('error');
            }
        },
        {
            id: 'pinned',
            text: 'The drawing library is loaded at one exact version, so an outside release cannot break the tool',
            async run(t) {
                const urls = [];
                t.page.on('request', request => urls.push(request.url()));
                await t.open();
                await shows(t, ...EXAMPLES.Flowchart.nodes);
                const viz = urls.filter(url => url.includes('@viz-js/viz'));
                t.ok('the library was requested', viz.length > 0);
                t.is('requests without an exact version', viz.filter(url => !/@viz-js\/viz@\d+\.\d+\.\d+\//.test(url)), []);
            }
        },
        {
            id: 'library-missing',
            text: 'If the drawing library cannot be downloaded, the page says so and keeps the source',
            change: 'The preview stayed blank with no explanation before',
            async run(t) {
                await t.mock('https://cdn.jsdelivr.net/**', route => route.abort());
                await t.open({ dot: 'digraph{x}' });
                await t.until(async () => /(fail|could ?n.t|could not|unable|did ?n.t|did not).*load/i.test(await preview(t).innerText() + ' ' + await t.status()), 'a message about loading');
                t.is('source', await input(t).inputValue(), 'digraph{x}');
            }
        }
    ]
};
