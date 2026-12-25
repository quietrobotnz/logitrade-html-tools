// ABOUTME: Acceptance criteria for JSON Formatter, runnable against the tool before and after the refresh.
// ABOUTME: One box holds both the input and the result; Format and Minify rewrite it in place.

const box = t => t.page.locator('#json-input');
const text = t => box(t).inputValue();

// Presses a button: a tap on the phone, a click on the desktop.
async function press(t, name) {
    const button = t.page.getByRole('button', { name, exact: true }).first();
    await (t.mobile ? button.tap() : button.click());
}

// Gives the page a moment to catch up, then checks the value whatever happened.
async function settles(t, what, read, expected) {
    await t.until(async () => JSON.stringify(await read()) === JSON.stringify(expected), what).catch(() => {});
    t.is(what, await read(), expected);
}

async function message(t, pattern) {
    await t.until(async () => pattern.test(await t.status()), `a message like ${pattern}`);
    t.has('message', await t.status(), pattern);
}

const MIXED = '{ "a":[1, {"b":null}],"c" : "x y", "d":true, "e":-1.5 }';
const FORMATTED = '{\n  "a": [\n    1,\n    {\n      "b": null\n    }\n  ],\n  "c": "x y",\n  "d": true,\n  "e": -1.5\n}';
const MINIFIED = '{"a":[1,{"b":null}],"c":"x y","d":true,"e":-1.5}';

module.exports = {
    criteria: [
        {
            id: 'sample',
            text: 'A first visit shows a sample that is valid JSON',
            async run(t) {
                await t.open();
                t.is('sample', JSON.parse(await text(t)), { example: 'Paste your JSON here', nested: { value: 123, list: [1, 2, 3] } });
            }
        },
        {
            id: 'format',
            text: 'Format puts each value on its own line, indented by two spaces a level, and says it worked',
            async run(t) {
                await t.open();
                await box(t).fill(MIXED);
                await press(t, 'Format');
                await settles(t, 'JSON', () => text(t), FORMATTED);
                await message(t, /formatted/i);
            }
        },
        {
            id: 'minify',
            text: 'Minify puts the JSON on one line, removes spaces between values but not inside text, and says it worked',
            async run(t) {
                await t.open();
                await box(t).fill(FORMATTED);
                await press(t, 'Minify');
                await settles(t, 'JSON', () => text(t), MINIFIED);
                await message(t, /minified/i);
            }
        },
        {
            id: 'single-values',
            text: 'A single value or an empty list is valid JSON and formats as itself',
            async run(t) {
                await t.open();
                for (const value of ['42', '"text"', 'null', '[]', '{}']) {
                    await box(t).fill(`  ${value}\n`);
                    await press(t, 'Format');
                    await settles(t, 'JSON', () => text(t), value);
                }
            }
        },
        {
            id: 'characters',
            text: 'Accents, emoji, quotes and line breaks inside text survive formatting',
            async run(t) {
                await t.open();
                await box(t).fill('["Zoë 😀","say \\"hi\\"","two\\nlines","C:\\\\dir"]');
                await press(t, 'Format');
                await settles(t, 'JSON', () => text(t), '[\n  "Zoë 😀",\n  "say \\"hi\\"",\n  "two\\nlines",\n  "C:\\\\dir"\n]');
            }
        },
        {
            id: 'invalid',
            text: 'Format and Minify on invalid JSON show an error with the reason, and leave the text alone',
            async run(t) {
                await t.open();
                for (const button of ['Format', 'Minify']) {
                    await box(t).fill('{"a": 1,}');
                    await press(t, button);
                    await message(t, /^Invalid JSON: .{5,}/);
                    t.is(`text after ${button}`, await text(t), '{"a": 1,}');
                    await box(t).fill('[1]');
                    await press(t, button);
                    await message(t, /(formatted|minified)/i); // the error gives way
                }
            }
        },
        {
            id: 'invalid-empty',
            text: 'Format with nothing in the box shows an error',
            async run(t) {
                await t.open();
                await box(t).fill('');
                await press(t, 'Format');
                await message(t, /^Invalid JSON/);
                t.is('text', await text(t), '');
            }
        },
        {
            id: 'message-clears',
            text: 'A success message goes away by itself after a few seconds',
            async run(t) {
                await t.open();
                await press(t, 'Format');
                await message(t, /formatted/i);
                await t.page.waitForFunction(() => !document.getElementById('status').textContent);
                t.is('message', await t.status(), '');
            }
        },
        {
            id: 'error-stays',
            text: 'An error stays on screen until the next action, even right after a success message',
            change: 'The timer of an earlier message wiped the error before',
            async run(t) {
                await t.open();
                await press(t, 'Format');
                await message(t, /formatted/i);
                await box(t).fill('{oops');
                await press(t, 'Format');
                await message(t, /^Invalid JSON/);
                await t.page.waitForTimeout(3400);
                t.has('message 3.4 seconds later', await t.status(), 'Invalid JSON');
            }
        },
        {
            id: 'copy',
            text: 'Copy puts exactly what is in the box on the clipboard and says so',
            async run(t) {
                await t.open();
                await box(t).fill('[1,2]');
                await press(t, 'Format');
                await press(t, 'Copy');
                await message(t, /^Copied to clipboard$/);
                t.is('clipboard', await t.clipboard(), '[\n  1,\n  2\n]');
            }
        },
        {
            id: 'copy-fails',
            text: 'If the browser refuses the clipboard, Copy says it failed',
            change: 'Copy used to claim success',
            async run(t) {
                await t.open();
                await t.refuseClipboard();
                await press(t, 'Copy');
                await message(t, /^Copy failed — select and copy manually$/);
            }
        },
        {
            id: 'copy-empty',
            text: 'Copy with an empty box says there is nothing to copy, and leaves the clipboard alone',
            change: 'Copy wiped the clipboard and claimed success before',
            async run(t) {
                await t.open();
                await t.page.evaluate(() => navigator.clipboard.writeText('precious'));
                await box(t).fill('');
                await press(t, 'Copy');
                await message(t, /^Nothing to copy$/);
                t.is('clipboard', await t.clipboard(), 'precious');
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same JSON for someone else, and says so',
            async run(t) {
                await t.open();
                await box(t).fill('{"shared":"yes & no + more = é"}');
                const link = await t.share();
                await message(t, /^URL copied to clipboard$/);
                t.is('address', t.params().get('json'), '{"shared":"yes & no + more = é"}');
                await t.visit(link);
                t.is('JSON from the link', await text(t), '{"shared":"yes & no + more = é"}');
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share URL still puts the link in the address bar and says to copy it from there',
            async run(t) {
                await t.open();
                await box(t).fill('[7]');
                await t.refuseClipboard();
                await press(t, 'Share URL');
                await message(t, /^URL updated . copy from address bar/);
                t.is('address', t.params().get('json'), '[7]');
            }
        },
        {
            id: 'share-near-limit',
            text: 'JSON of 1,400 characters still fits in a link',
            async run(t) {
                await t.open();
                const json = JSON.stringify(['x'.repeat(1396)]);
                await box(t).fill(json);
                await t.visit(await t.share());
                t.is('JSON from the link', await text(t), json);
            }
        },
        {
            id: 'share-long',
            text: 'JSON too long for a link is refused with a message, and no link is copied',
            async run(t) {
                await t.open();
                await t.page.evaluate(() => navigator.clipboard.writeText('precious'));
                await box(t).fill(JSON.stringify({ long: 'x'.repeat(2000) }));
                await press(t, 'Share URL');
                await message(t, /too l(ong|arge)/);
                t.is('clipboard', await t.clipboard(), 'precious');
            }
        },
        {
            id: 'share-empty',
            text: 'Sharing an empty box, or one with only spaces, says there is nothing to share',
            async run(t) {
                for (const blank of ['', '  \n ']) {
                    await t.open();
                    await box(t).fill(blank);
                    await press(t, 'Share URL');
                    await message(t, /^Nothing to share$/);
                }
            }
        },
        {
            id: 'share-invalid',
            text: 'Sharing invalid JSON never loses or alters it: the old tool refuses with a reason, the new one makes a link that opens the same text',
            async run(t) {
                await t.open();
                await box(t).fill('{"a": oops}');
                if (t.refreshed) {
                    await t.visit(await t.share());
                } else {
                    await press(t, 'Share URL');
                    await message(t, /invalid JSON: .{5,}/i);
                }
                t.is('text', await text(t), '{"a": oops}');
            }
        },
        {
            id: 'old-link',
            text: 'A link made by the tool before the refresh opens its JSON and says it was loaded',
            async run(t) {
                await t.open('json=%7B%22name%22%3A%22Zo%C3%AB%22%2C%22tags%22%3A%5B%22a%20b%22%2C%22c%26d%2Be%22%5D%7D');
                await message(t, /^Loaded.* from URL$/);
                t.is('JSON', await text(t), '{"name":"Zoë","tags":["a b","c&d+e"]}');
                await press(t, 'Format');
                await settles(t, 'formatted', () => text(t), '{\n  "name": "Zoë",\n  "tags": [\n    "a b",\n    "c&d+e"\n  ]\n}');
            }
        },
        {
            id: 'share-percent',
            text: 'Shared links containing % open with the text unchanged',
            change: 'These links failed to open, or opened with different text, before',
            async run(t) {
                for (const json of ['{"done":"100%"}', '{"code":"%41%20b"}']) {
                    await t.open({ json });
                    t.is('JSON', await text(t), json);
                }
            }
        },
        {
            id: 'bad-link',
            text: 'A link holding invalid JSON shows that text without breaking, and Format explains the error',
            async run(t) {
                await t.open({ json: '{oops' });
                t.is('text', await text(t), '{oops');
                await press(t, 'Format');
                await message(t, /^Invalid JSON/);
            }
        },
        {
            id: 'empty-link',
            text: 'A link with an empty json value, or with unknown settings, opens the normal first page',
            async run(t) {
                for (const query of ['json=', 'nonsense=1']) {
                    await t.open(query);
                    t.has(`text for ?${query}`, await text(t), '"example": "Paste your JSON here"');
                }
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows typing, Format and Minify, so a bookmark holds what is on screen',
            change: 'The address changed only on Share before',
            async run(t) {
                await t.open();
                await box(t).fill('[1, 2]');
                await settles(t, 'address after typing', () => t.params().get('json'), '[1, 2]');
                await press(t, 'Minify');
                await settles(t, 'address after Minify', () => t.params().get('json'), '[1,2]');
                await press(t, 'Format');
                await settles(t, 'address after Format', () => t.params().get('json'), '[\n  1,\n  2\n]');
            }
        },
        {
            id: 'bookmark-long',
            text: 'When the JSON outgrows a link, the address goes back to the bare page, and the work is still saved',
            change: 'Work was not saved before',
            async run(t) {
                const json = JSON.stringify(['x'.repeat(3000)]);
                await t.open();
                await box(t).fill('[1]');
                await settles(t, 'address', () => t.params().get('json'), '[1]');
                await box(t).fill(json);
                await settles(t, 'address when too long', () => new URL(t.page.url()).search, '');
                await t.open('', 'index');
                await t.open();
                t.is('JSON after reopening', await text(t), json);
            }
        },
        {
            id: 'saved',
            text: 'The JSON is still there after closing and reopening the page, also when Format was the last thing done',
            change: 'Work was not saved before',
            async run(t) {
                await t.open();
                await box(t).fill('{"kept":1}');
                await t.open('', 'index');
                await t.open();
                t.is('JSON', await text(t), '{"kept":1}');
                await press(t, 'Format');
                await t.open('', 'index');
                await t.open();
                t.is('formatted JSON', await text(t), '{\n  "kept": 1\n}');
            }
        },
        {
            id: 'link-wins',
            text: 'A shared link wins over saved work',
            change: 'Work was not saved before',
            async run(t) {
                await t.open();
                await box(t).fill('["mine"]');
                await t.open('', 'index');
                await t.open({ json: '["theirs"]' });
                t.is('JSON', await text(t), '["theirs"]');
            }
        },
        {
            id: 'clear',
            text: 'Clear empties the box, the address and the saved work, and the sample is back on the next visit',
            async run(t) {
                await t.open({ json: '{"a":1}' });
                await press(t, 'Clear');
                t.is('text', await text(t), '');
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
                await t.open('', 'index');
                await t.open();
                t.has('text on the next visit', await text(t), '"example"');
            }
        },
        {
            id: 'phone-buttons',
            text: 'On a phone, every button is at least 44 pixels tall, so a finger can hit it',
            change: 'Buttons were smaller on a phone before',
            async run(t) {
                await t.open();
                const small = await t.page.evaluate(() => [...document.querySelectorAll('button')]
                    .filter(b => b.checkVisibility() && b.getBoundingClientRect().height < 43.5).map(b => b.textContent.trim()));
                t.is('buttons that are too small', t.mobile ? small : [], []);
            }
        }
    ]
};
