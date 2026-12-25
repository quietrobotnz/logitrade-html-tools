// ABOUTME: Acceptance criteria for JSON Diff, runnable against the tool before and after the refresh.
// ABOUTME: Reads the diff as text (symbol, path, value), so the rows may be laid out in any way.

const original = t => t.page.locator('#original');
const modified = t => t.page.locator('#modified');
const press = (t, name) => t.page.getByRole('button', { name, exact: true }).click();
const says = (t, pattern) => t.until(async () => pattern.test(await t.status()), `a message like ${pattern}`);
const search = t => new URL(t.page.url()).search;

// The diff output on one line, such as '+ $.b 2 - $.a 1'.
const diff = async t => (await t.page.locator('#diff-content').innerText()).replace(/\s+/g, ' ').trim();

// The three counts, such as ['+1 added', '-0 removed', '~2 modified'].
const counts = t => Promise.all(['added', 'removed', 'modified'].map(async name => (await t.page.locator('#stat-' + name).innerText()).trim()));

async function fill(t, left, right) {
    await original(t).fill(typeof left === 'string' ? left : JSON.stringify(left));
    await modified(t).fill(typeof right === 'string' ? right : JSON.stringify(right));
}

async function compare(t, left, right) {
    await fill(t, left, right);
    await press(t, 'Compare JSON');
}

const dataLink = (left, right) => 'data=' + encodeURIComponent(JSON.stringify({ original: left, modified: right }));

module.exports = {
    criteria: [
        {
            id: 'first-visit',
            text: 'A first visit shows a compared sample, or puts the cursor in the first box ready to paste',
            change: 'The page used to open blank with no cursor in a box',
            async run(t) {
                await t.open();
                if (await original(t).inputValue()) t.has('sample diff', await diff(t), '$');
                else t.is('cursor is in', await t.page.evaluate(() => document.activeElement.id), 'original');
            }
        },
        {
            id: 'sample',
            text: 'Sample Data fills both boxes and compares them, listing 3 additions and 6 changes with their paths',
            async run(t) {
                await t.open();
                await press(t, 'Sample Data');
                t.is('original name', JSON.parse(await original(t).inputValue()).name, 'John Doe');
                t.is('modified age', JSON.parse(await modified(t).inputValue()).age, 31);
                // Worked out by hand from the two samples.
                t.is('counts', await counts(t), ['+3 added', '-0 removed', '~6 modified']);
                const text = await diff(t);
                for (const row of ['~ $.age 30 → 31', '+ $.phone "+1-555-0123"', '+ $.address.state "NY"', '~ $.skills[2] "SQL" → "Go"', '+ $.skills[3] "Rust"']) t.has('diff', text, row);
            }
        },
        {
            id: 'added-removed',
            text: 'A new property is marked + with its value, and a missing one is marked -',
            async run(t) {
                await t.open();
                await compare(t, { same: 1, gone: 'x' }, { same: 1, fresh: true });
                const text = await diff(t);
                t.has('diff', text, '+ $.fresh true');
                t.has('diff', text, '- $.gone "x"');
                t.ok('unchanged values are not listed', !text.includes('$.same'));
                t.is('counts', await counts(t), ['+1 added', '-1 removed', '~0 modified']);
            }
        },
        {
            id: 'modified',
            text: 'A changed value is marked ~ and shows the old value, then the new one',
            async run(t) {
                await t.open();
                await compare(t, { a: 'old', n: 1.5, ok: true }, { a: 'new', n: -2, ok: false });
                const text = await diff(t);
                for (const row of ['~ $.a "old" → "new"', '~ $.n 1.5 → -2', '~ $.ok true → false']) t.has('diff', text, row);
                t.is('counts', await counts(t), ['+0 added', '-0 removed', '~3 modified']);
            }
        },
        {
            id: 'type-change',
            text: 'When a value changes type, the old and new types are named',
            async run(t) {
                await t.open();
                await compare(t, { a: '30', b: null, c: [1] }, { a: 30, b: { x: 1, y: 2 }, c: { 0: 1, 1: 2 } });
                const text = await diff(t);
                for (const row of [/string → number/i, '"30" → 30', /null → object/i, 'null → {Object: 2 keys}', /array → object/i]) t.has('diff', text, row);
                t.is('counts', await counts(t), ['+0 added', '-0 removed', '~3 modified']);
            }
        },
        {
            id: 'type-not-named',
            text: 'No type is named when only the value changes',
            async run(t) {
                await t.open();
                await compare(t, { a: 1 }, { a: 2 });
                const text = await diff(t);
                t.has('diff', text, '~ $.a 1 → 2');
                t.ok('no type is named', !/number/i.test(text));
            }
        },
        {
            id: 'nested',
            text: 'Changes deep inside objects and lists show the exact path',
            async run(t) {
                await t.open();
                await compare(t, { a: { b: [{ c: 1 }, { c: 2 }] } }, { a: { b: [{ c: 1 }, { c: 3, d: 4 }] } });
                const text = await diff(t);
                t.has('diff', text, '~ $.a.b[1].c 2 → 3');
                t.has('diff', text, '+ $.a.b[1].d 4');
                t.is('counts', await counts(t), ['+1 added', '-0 removed', '~1 modified']);
            }
        },
        {
            id: 'lists',
            text: 'Lists are compared position by position, and extra or missing items at the end are added or removed',
            async run(t) {
                await t.open();
                await compare(t, [1, 2], [1, 9, [5, 6]]);
                t.has('longer', await diff(t), '~ $[1] 2 → 9');
                t.has('longer', await diff(t), '+ $[2] [Array: 2 items]');
                await compare(t, [1, 2, null], [1]);
                t.has('shorter', await diff(t), '- $[1] 2 - $[2] null');
                t.is('counts', await counts(t), ['+0 added', '-2 removed', '~0 modified']);
            }
        },
        {
            id: 'whole-document',
            text: 'Documents that are a single value can be compared too',
            async run(t) {
                await t.open();
                await compare(t, '1', '"1"');
                t.has('diff', await diff(t), /number → string/i);
                t.has('diff', await diff(t), '1 → "1"');
            }
        },
        {
            id: 'identical',
            text: 'Documents that differ only in spacing and key order are reported as identical',
            async run(t) {
                await t.open();
                await compare(t, '{"a":1,"b":[1,2]}', '{\n  "b": [1, 2],\n  "a": 1\n}');
                t.has('diff', await diff(t), /No differences found/);
                t.is('counts', await counts(t), ['+0 added', '-0 removed', '~0 modified']);
            }
        },
        {
            id: 'builtin-names',
            text: 'A new property with a name like "constructor" is counted as added',
            change: 'It was reported as modified before',
            async run(t) {
                await t.open();
                await compare(t, { a: 1 }, { a: 1, constructor: 'acme', toString: 'x' });
                t.has('diff', await diff(t), '+ $.constructor "acme"');
                t.is('counts', await counts(t), ['+2 added', '-0 removed', '~0 modified']);
            }
        },
        {
            id: 'code-is-text',
            text: 'Web page code inside the JSON is shown as text and never runs',
            async run(t) {
                const code = '<img src=x onerror=window.ran=1>';
                await t.open();
                await compare(t, {}, { [code]: code });
                t.has('diff', await diff(t), `+ $.${code} "${code}"`);
                await t.page.waitForTimeout(200);
                t.is('code ran', await t.page.evaluate(() => window.ran === 1), false);
            }
        },
        {
            id: 'keyboard',
            text: 'Ctrl+Enter or Cmd+Enter compares',
            async run(t) {
                await t.open();
                await fill(t, { a: 1 }, { a: 2 });
                await modified(t).press('Control+Enter');
                await t.until(async () => (await diff(t)).includes('~ $.a 1 → 2'), 'the diff after Ctrl+Enter');
                await fill(t, { b: 3 }, { b: 4 });
                await original(t).press('Meta+Enter');
                await t.until(async () => (await diff(t)).includes('~ $.b 3 → 4'), 'the diff after Cmd+Enter');
                t.has('diff', await diff(t), '~ $.b 3 → 4');
            }
        },
        {
            id: 'one-empty',
            text: 'Comparing with an empty box asks for JSON in both',
            async run(t) {
                await t.open();
                await compare(t, { a: 1 }, '');
                t.has('output', await diff(t), /enter JSON in both/i);
            }
        },
        {
            id: 'syntax-error',
            text: 'Broken JSON is reported under its own box with the line and column, and no diff is shown',
            async run(t) {
                await t.open();
                await compare(t, '{\n  "a": 1\n  "b": 2\n}', '{"a":1}');
                t.has('message', await t.page.locator('#original-error').innerText(), /line 3, column 3/);
                t.is('message under the other box', await t.page.locator('#modified-error').isVisible(), false);
                t.has('output', await diff(t), /fix JSON syntax errors/i);
                await compare(t, '{"a":1}', '{"a" 1}');
                t.has('message for the second box', await t.page.locator('#modified-error').innerText(), /line 1, column 6/);
                t.is('first message after fixing', await t.page.locator('#original-error').isVisible(), false);
            }
        },
        {
            id: 'syntax-error-word',
            text: 'A stray word in short JSON is also reported with its line and column',
            change: 'The line and column were missing for this kind of mistake before',
            async run(t) {
                await t.open();
                await compare(t, '{\n  "a": oops\n}', '{}');
                t.has('message', await t.page.locator('#original-error').innerText(), /line 2,? column 8/);
            }
        },
        {
            id: 'syntax-error-blank-lines',
            text: 'The reported line is right when the box starts with blank lines',
            change: 'Blank lines at the top were not counted before',
            async run(t) {
                await t.open();
                await compare(t, '\n\n{"a" 1}', '{}');
                t.has('message', await t.page.locator('#original-error').innerText(), /line 3,? column 6/);
            }
        },
        {
            id: 'stale-counts',
            text: 'The counts go back to zero when a comparison cannot be made',
            change: 'The counts of the previous comparison stayed on screen before',
            async run(t) {
                await t.open();
                await compare(t, {}, { a: 1 });
                t.is('counts', await counts(t), ['+1 added', '-0 removed', '~0 modified']);
                await compare(t, '{', { a: 1 });
                t.is('counts with broken JSON', await counts(t), ['+0 added', '-0 removed', '~0 modified']);
            }
        },
        {
            id: 'format',
            text: 'Each Format button indents its own box by two spaces and leaves the other alone',
            async run(t) {
                await t.open();
                await fill(t, '{"a":[1]}', '{"b":2}');
                const formats = t.page.getByRole('button', { name: /^format/i });
                await formats.nth(0).click();
                t.is('original', await original(t).inputValue(), '{\n  "a": [\n    1\n  ]\n}');
                t.is('modified untouched', await modified(t).inputValue(), '{"b":2}');
                await formats.nth(1).click();
                t.is('modified', await modified(t).inputValue(), '{\n  "b": 2\n}');
            }
        },
        {
            id: 'format-invalid',
            text: 'Format on broken JSON shows the error and leaves the text as it was',
            async run(t) {
                await t.open();
                await fill(t, '{}', '{"a" 1}');
                await t.page.getByRole('button', { name: /^format/i }).nth(1).click();
                t.has('message', await t.page.locator('#modified-error').innerText(), /line 1, column 6/);
                t.is('text', await modified(t).inputValue(), '{"a" 1}');
            }
        },
        {
            id: 'swap',
            text: 'Swap exchanges the two boxes and hides old error messages',
            async run(t) {
                await t.open();
                await compare(t, '{"a" 1}', '{"b":2}');
                t.ok('an error is showing', await t.page.locator('#original-error').isVisible());
                await press(t, 'Swap');
                t.is('original', await original(t).inputValue(), '{"b":2}');
                t.is('modified', await modified(t).inputValue(), '{"a" 1}');
                t.is('old error still under the first box', await t.page.locator('#original-error').isVisible(), false);
            }
        },
        {
            id: 'swap-diff',
            text: 'After Swap the diff matches the swapped boxes: what was added is now removed',
            change: 'The diff kept showing the old direction before',
            async run(t) {
                await t.open();
                await compare(t, {}, { a: 1 });
                t.has('diff', await diff(t), '+ $.a 1');
                await press(t, 'Swap');
                await t.until(async () => (await diff(t)).includes('- $.a 1'), 'the diff to turn around');
                t.is('counts', await counts(t), ['+0 added', '-1 removed', '~0 modified']);
            }
        },
        {
            id: 'copy',
            text: 'A Copy button copies the list of changes as text, with the symbol, path and values',
            change: 'The diff could not be copied before',
            async run(t) {
                await t.open();
                await compare(t, { a: 1, gone: 'x' }, { a: 2, fresh: true });
                await t.page.getByRole('button', { name: /^copy/i }).first().click();
                await says(t, /^Copied to clipboard$/);
                const lines = (await t.clipboard()).replace(/[ \t]+/g, ' ');
                for (const line of [/~ \$\.a:? 1 (→|->) 2/, /- \$\.gone:? "x"/, /\+ \$\.fresh:? true/]) t.has('clipboard', lines, line);
            }
        },
        {
            id: 'copy-fails',
            text: 'If the browser refuses the clipboard, Copy says it failed',
            change: 'The diff could not be copied before',
            async run(t) {
                await t.open();
                await compare(t, { a: 1 }, { a: 2 });
                await t.refuseClipboard();
                await t.page.getByRole('button', { name: /^copy/i }).first().click();
                await says(t, /failed/);
                t.is('message', await t.status(), 'Copy failed — select and copy manually');
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens both documents, already compared',
            async run(t) {
                await t.open();
                await fill(t, '{"q":"yes & no + more"}', '{"q":"été #1?"}');
                const link = await t.share();
                await says(t, /copied to clipboard/);
                await t.visit(link);
                t.is('original', await original(t).inputValue(), '{"q":"yes & no + more"}');
                t.is('modified', await modified(t).inputValue(), '{"q":"été #1?"}');
                t.has('diff', await diff(t), '~ $.q "yes & no + more" → "été #1?"');
            }
        },
        {
            id: 'share-one',
            text: 'A link can hold just one document',
            async run(t) {
                await t.open();
                await fill(t, '', '{"only":1}');
                await t.visit(await t.share());
                t.is('original', await original(t).inputValue(), '');
                t.is('modified', await modified(t).inputValue(), '{"only":1}');
            }
        },
        {
            id: 'share-percent',
            text: 'A shared link containing % opens, and text like %41 is not altered',
            change: 'These links failed to open, or changed the text, before',
            async run(t) {
                await t.open(dataLink('{"done":"100%"}', '{"done":"%41"}'));
                t.is('original', await original(t).inputValue(), '{"done":"100%"}');
                t.is('modified', await modified(t).inputValue(), '{"done":"%41"}');
                t.has('diff', await diff(t), '~ $.done "100%" → "%41"');
            }
        },
        {
            id: 'share-5000',
            text: 'Two documents that make a link of about 5,000 characters can still be shared',
            async run(t) {
                const big = JSON.stringify({ long: 'x'.repeat(4800) });
                await t.open();
                await fill(t, big, '{"long":""}');
                const link = await t.share();
                t.ok(`the link has ${link.length} characters`, link.length > 4800 && link.length < 8000);
                await t.visit(link);
                t.is('original', await original(t).inputValue(), big);
            }
        },
        {
            id: 'share-long',
            text: 'Documents that need a link over 8,000 characters are refused with a message',
            async run(t) {
                await t.open();
                await fill(t, { long: 'x'.repeat(8100) }, {});
                await press(t, 'Share URL');
                await says(t, /too l(ong|arge)/);
                t.is('address', search(t), '');
            }
        },
        {
            id: 'share-empty',
            text: 'Sharing with both boxes empty says there is nothing to share',
            async run(t) {
                await t.open();
                await fill(t, '', '');
                await press(t, 'Share URL');
                await says(t, /^Nothing to share/);
                t.is('address', search(t), '');
            }
        },
        {
            id: 'share-invalid',
            text: 'Broken JSON is never shared silently: Share refuses it, or the link opens with the error shown',
            async run(t) {
                await t.open();
                await fill(t, '{"a" 1}', '{"a":1}');
                await press(t, 'Share URL');
                await t.until(() => t.status(), 'a message');
                if (/fix|invalid|syntax/i.test(await t.status())) return t.is('address after refusing', search(t), '');
                await t.visit(await t.clipboard());
                t.is('original', await original(t).inputValue(), '{"a" 1}');
                t.has('message', await t.page.locator('#original-error').innerText(), /line 1, column 6/);
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share says to copy the link from the address bar',
            async run(t) {
                await t.open();
                await fill(t, '{"a":1}', '{"a":2}');
                await t.refuseClipboard();
                await press(t, 'Share URL');
                await says(t, /^URL updated/);
                t.is('address', JSON.parse(t.params().get('data')), { original: '{"a":1}', modified: '{"a":2}' });
            }
        },
        {
            id: 'old-link',
            text: 'An old bookmark opens with both documents, already compared, and says so',
            async run(t) {
                await t.open(dataLink('{"v":1}', '{"v":2}'));
                t.is('original', await original(t).inputValue(), '{"v":1}');
                t.has('diff', await diff(t), '~ $.v 1 → 2');
                await says(t, /^Loaded.*URL/);
            }
        },
        {
            id: 'bad-link',
            text: 'A damaged link does not break the page or put rubbish in the boxes',
            async run(t) {
                for (const query of ['data=%7Boops', 'data=5', 'data=null', 'data=' + encodeURIComponent('{"original":5,"modified":[1]}')]) {
                    await t.open(query);
                    const text = await original(t).inputValue() + await modified(t).inputValue();
                    t.ok(`${query}: no rubbish`, !/oops|^5|null1|\[object/.test(text) && text !== '51');
                    await compare(t, '{"a":1}', '{"a":2}');
                    t.has('comparing still works', await diff(t), '~ $.a 1 → 2');
                }
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows both boxes, so a bookmark holds what is on screen',
            change: 'The address changed only on Share before',
            async run(t) {
                await t.open();
                await fill(t, '{"a":1}', '{"a":2}');
                const holds = data => { try { return JSON.parse(data).modified === '{"a":2}'; } catch (e) { return false; } };
                await t.until(() => holds(t.params().get('data')), 'the address to update');
                t.is('address', JSON.parse(t.params().get('data')), { original: '{"a":1}', modified: '{"a":2}' });
                await press(t, 'Swap');
                await t.until(() => JSON.parse(t.params().get('data')).original === '{"a":2}', 'the address after Swap');
                t.ok('the address follows Swap', true);
            }
        },
        {
            id: 'bookmark-5000',
            text: 'The address bar also holds larger documents, up to 8,000 characters',
            change: 'The address changed only on Share before',
            async run(t) {
                const big = JSON.stringify({ long: 'x'.repeat(4800) });
                await t.open();
                await fill(t, big, '{}');
                await t.until(() => (t.params().get('data') || '').length > 4800, 'the address to update');
                t.is('original in the address', JSON.parse(t.params().get('data')).original, big);
            }
        },
        {
            id: 'saved',
            text: 'Both documents are still there, compared, after closing and reopening the page',
            async run(t) {
                await t.open();
                await fill(t, '{"kept":1}', '{"kept":2}');
                await t.open('', 'index');
                await t.open();
                t.is('original', await original(t).inputValue(), '{"kept":1}');
                t.is('modified', await modified(t).inputValue(), '{"kept":2}');
                t.has('diff', await diff(t), '~ $.kept 1 → 2');
            }
        },
        {
            id: 'saved-buttons',
            text: 'What Sample Data, Format and Swap put in the boxes is saved too',
            async run(t) {
                await t.open();
                await press(t, 'Sample Data');
                await t.open('', 'index');
                await t.open();
                t.is('sample age', JSON.parse(await original(t).inputValue()).age, 30);
                await fill(t, '{"a":1}', '{"b":2}');
                await t.page.getByRole('button', { name: /^format/i }).nth(0).click();
                await press(t, 'Swap');
                await t.open('', 'index');
                await t.open();
                t.is('original', await original(t).inputValue(), '{"b":2}');
                t.is('modified', await modified(t).inputValue(), '{\n  "a": 1\n}');
            }
        },
        {
            id: 'saved-old',
            text: 'Documents saved before the refresh still load',
            async run(t) {
                await t.page.goto(t.base + '/robots.txt');
                await t.page.evaluate(() => localStorage.setItem('json-diff-state', JSON.stringify({ original: '{"old":"100%"}', modified: '{"old":2}' })));
                await t.open();
                t.is('original', await original(t).inputValue(), '{"old":"100%"}');
                t.is('modified', await modified(t).inputValue(), '{"old":2}');
                t.has('diff', await diff(t), '"100%" → 2');
            }
        },
        {
            id: 'saved-damaged',
            text: 'Damaged saved work is ignored and the page still works',
            async run(t) {
                await t.page.goto(t.base + '/robots.txt');
                await t.page.evaluate(() => localStorage.setItem('json-diff-state', '{broken'));
                await t.open();
                t.ok('the damaged text is not shown', !(await original(t).inputValue()).includes('broken'));
                await compare(t, '{"a":1}', '{"a":2}');
                t.has('diff', await diff(t), '~ $.a 1 → 2');
            }
        },
        {
            id: 'link-wins',
            text: 'A shared link wins over saved work',
            async run(t) {
                await t.open();
                await fill(t, '{"saved":1}', '{"saved":2}');
                await t.open('', 'index');
                await t.open(dataLink('{"link":1}', '{"link":2}'));
                t.is('original', await original(t).inputValue(), '{"link":1}');
                t.has('diff', await diff(t), '~ $.link 1 → 2');
            }
        },
        {
            id: 'clear',
            text: 'Clear empties both boxes, the diff, the counts, any error and the saved work',
            async run(t) {
                await t.open();
                await compare(t, { a: 1 }, { a: 2 });
                await fill(t, '{', '{"a":2}');
                await press(t, 'Compare JSON');
                await press(t, 'Clear');
                t.is('original', await original(t).inputValue(), '');
                t.is('modified', await modified(t).inputValue(), '');
                t.ok('no diff left', !(await diff(t)).includes('$'));
                t.is('counts', await counts(t), ['+0 added', '-0 removed', '~0 modified']);
                t.is('error showing', await t.page.locator('#original-error').isVisible(), false);
                t.is('saved work', await t.storage(), null);
            }
        },
        {
            id: 'clear-address',
            text: 'Clear also empties the address, so reloading does not bring the documents back',
            change: 'The address kept the documents before',
            async run(t) {
                await t.open(dataLink('{"v":1}', '{"v":2}'));
                await press(t, 'Clear');
                t.is('address', search(t), '');
                await t.page.reload();
                t.ok('the documents are gone', await original(t).inputValue() !== '{"v":1}');
            }
        },
        {
            id: 'layout',
            text: 'The two boxes sit side by side on a computer and one above the other on a phone',
            async run(t) {
                await t.open();
                const [a, b] = [await original(t).boundingBox(), await modified(t).boundingBox()];
                if (t.mobile) t.ok('the second box is below the first, and both use the width', b.y >= a.y + a.height && a.width > 280 && b.width > 280);
                else t.ok('the second box is beside the first', b.x >= a.x + a.width && Math.abs(a.y - b.y) < 5);
            }
        },
        {
            id: 'long-fits',
            text: 'Long paths and values stay readable without making the page scroll sideways',
            async run(t) {
                await t.open();
                await compare(t, { ['k'.repeat(120)]: { deep: 'x'.repeat(300) } }, { ['k'.repeat(120)]: { deep: 'y'.repeat(300) } });
                t.has('diff', await diff(t), 'y'.repeat(300));
                const wide = await t.page.evaluate(() => document.documentElement.scrollWidth);
                t.ok(`page is ${wide}px wide`, wide <= t.page.viewportSize().width);
            }
        }
    ]
};
