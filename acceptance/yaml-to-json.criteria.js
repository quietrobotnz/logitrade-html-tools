// ABOUTME: Acceptance criteria for YAML to JSON, runnable against the tool before and after the refresh.
// ABOUTME: Expected JSON follows the YAML 1.2 core rules (yes is text, 0o14 is octal, ~ is null).

const input = t => t.page.locator('#yaml-input');
const output = t => t.page.locator('#json-output');
const pretty = t => t.page.locator('#pretty-toggle');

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

// Types YAML and checks the JSON that appears. Use it before a button whose message matters:
// the old page wipes messages when it converts, a moment after typing.
async function converts(t, yaml, json, what = 'JSON') {
    await input(t).fill(yaml);
    await settles(t, what, () => output(t).inputValue(), json);
}

const DOC = 'name: demo\nlist:\n  - 1\n  - two\n';
const PRETTY = '{\n  "name": "demo",\n  "list": [\n    1,\n    "two"\n  ]\n}';
const COMPACT = '{"name":"demo","list":[1,"two"]}';

module.exports = {
    criteria: [
        {
            id: 'sample',
            text: 'A first visit shows a sample, already converted',
            async run(t) {
                await t.open();
                t.has('YAML', await input(t).inputValue(), 'host: localhost');
                t.is('JSON', JSON.parse(await output(t).inputValue()), {
                    server: { host: 'localhost', port: 8080, debug: true },
                    database: { url: 'postgres://localhost:5432/mydb', pool_size: 5, ssl: false },
                    features: ['auth', 'logging', 'rate-limit'],
                    version: '2.1.0',
                    maintainer: null
                });
            }
        },
        {
            id: 'live',
            text: 'The JSON updates as you type, one key press at a time',
            async run(t) {
                await t.open();
                await input(t).fill('');
                await input(t).pressSequentially('a: 12');
                await settles(t, 'JSON', () => output(t).inputValue(), '{\n  "a": 12\n}');
            }
        },
        {
            id: 'pretty',
            text: 'Pretty is on at first and indents the JSON by two spaces a level',
            async run(t) {
                await t.open();
                t.is('Pretty is ticked', await pretty(t).isChecked(), true);
                await converts(t, DOC, PRETTY);
            }
        },
        {
            id: 'compact',
            text: 'Unticking Pretty, by its label, puts the JSON on one line, and ticking it brings the lines back',
            async run(t) {
                await t.open();
                await converts(t, DOC, PRETTY);
                await t.page.getByText('Pretty', { exact: true }).click();
                await settles(t, 'JSON without Pretty', () => output(t).inputValue(), COMPACT);
                await converts(t, 'b: 2', '{"b":2}', 'JSON typed without Pretty');
                await t.page.getByText('Pretty', { exact: true }).click();
                await settles(t, 'JSON with Pretty', () => output(t).inputValue(), '{\n  "b": 2\n}');
            }
        },
        {
            id: 'types',
            text: 'Numbers, true and false, empty values and text each become the right kind of JSON value',
            async run(t) {
                await t.open();
                await pretty(t).uncheck();
                await converts(t, 'i: 42\nf: -1.5\nhex: 0x1F\nt: true\nn: null\ntilde: ~\nblank:\nq: "42"\nyes_is_text: yes\ns: \'it\'\'s\'',
                    '{"i":42,"f":-1.5,"hex":31,"t":true,"n":null,"tilde":null,"blank":null,"q":"42","yes_is_text":"yes","s":"it\'s"}');
            }
        },
        {
            id: 'text-blocks',
            text: 'Multi-line text keeps its line breaks after |, and joins into one line after >',
            async run(t) {
                await t.open();
                await pretty(t).uncheck();
                await converts(t, 'keep: |\n  one\n  two\nfold: >\n  one\n  two\n', '{"keep":"one\\ntwo\\n","fold":"one two\\n"}');
            }
        },
        {
            id: 'reuse',
            text: 'Anchors, aliases and merged keys are written out in full',
            async run(t) {
                await t.open();
                await pretty(t).uncheck();
                await converts(t, 'base: &b\n  x: 1\ncopy: *b\nmore:\n  <<: *b\n  y: 2', '{"base":{"x":1},"copy":{"x":1},"more":{"x":1,"y":2}}');
            }
        },
        {
            id: 'inline',
            text: 'Inline lists and objects, comments, a list at the top level and emoji all convert',
            async run(t) {
                await t.open();
                await pretty(t).uncheck();
                await converts(t, '# note\n- {a: 1, b: [x, y]} # end\n- héllo 😀', '[{"a":1,"b":["x","y"]},"héllo 😀"]');
            }
        },
        {
            id: 'invalid',
            text: 'Invalid YAML shows an error with the line number and no JSON, and fixing it clears the error',
            async run(t) {
                await t.open();
                await input(t).fill('ok: 1\nbad: [1, 2');
                await message(t, /^Invalid YAML: .*\(\d+:\d+\)/);
                t.is('JSON', await output(t).inputValue(), '');
                await converts(t, 'a: 1', '{\n  "a": 1\n}', 'JSON after fixing');
                t.is('message after fixing', await t.status(), '');
            }
        },
        {
            id: 'invalid-kinds',
            text: 'A key used twice, a tab as indentation, and more than one document are each refused with an error',
            async run(t) {
                await t.open();
                for (const [yaml, reason] of [['a: 1\na: 2', /duplicated/], ['a:\n\t- b', /tab/], ['a: 1\n---\nb: 2', /single document/]]) {
                    await converts(t, 'fine: 1', '{\n  "fine": 1\n}');
                    await input(t).fill(yaml);
                    await message(t, /^Invalid YAML/);
                    t.has('reason', await t.status(), reason);
                    t.is('JSON', await output(t).inputValue(), '');
                }
            }
        },
        {
            id: 'emptied',
            text: 'Emptying the input empties the JSON without an error',
            async run(t) {
                await t.open();
                await converts(t, '', '');
                await converts(t, 'a: 1', '{\n  "a": 1\n}');
                await converts(t, ' \n ', '');
                t.is('message', await t.status(), '');
            }
        },
        {
            id: 'readonly',
            text: 'The JSON can be selected but not typed over',
            async run(t) {
                await t.open();
                t.is('JSON box can be edited', await output(t).isEditable(), false);
            }
        },
        {
            id: 'layout',
            text: 'The result sits beside the input on a desktop, and below it at full width on a phone',
            async run(t) {
                await t.open();
                const a = await input(t).boundingBox();
                const b = await output(t).boundingBox();
                if (t.mobile) {
                    t.ok('the result is below the input', b.y >= a.y + a.height);
                    t.ok('both use most of the screen width', a.width > 300 && b.width > 300);
                } else {
                    t.ok('the result is to the right of the input', b.x >= a.x + a.width);
                    t.ok('they are level', Math.abs(a.y - b.y) < 20);
                }
            }
        },
        {
            id: 'copy',
            text: 'Copy puts the JSON on the clipboard and says so',
            async run(t) {
                await t.open();
                await converts(t, DOC, PRETTY);
                await press(t, 'Copy');
                await message(t, /^Copied to clipboard$/);
                t.is('clipboard', await t.clipboard(), PRETTY);
            }
        },
        {
            id: 'copy-empty',
            text: 'Copy with no JSON says there is nothing to copy',
            async run(t) {
                await t.open();
                await converts(t, '', '');
                await press(t, 'Copy');
                await message(t, /^Nothing to copy$/);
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
            id: 'share',
            text: 'Share URL copies a link that opens the same YAML, already converted, for someone else',
            async run(t) {
                await t.open();
                await converts(t, 'shared: yes & no + é\nnext: "#1"', '{\n  "shared": "yes & no + é",\n  "next": "#1"\n}');
                const link = await t.share();
                await message(t, /^URL copied to clipboard$/);
                await t.visit(link);
                t.is('YAML from the link', await input(t).inputValue(), 'shared: yes & no + é\nnext: "#1"');
                await settles(t, 'JSON', () => output(t).inputValue(), '{\n  "shared": "yes & no + é",\n  "next": "#1"\n}');
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share URL still puts the link in the address bar and says to copy it from there',
            async run(t) {
                await t.open();
                await converts(t, 'a: 7', '{\n  "a": 7\n}');
                await t.refuseClipboard();
                await press(t, 'Share URL');
                await message(t, /^URL updated . copy from address bar/);
                t.is('address', t.params().get('yaml'), 'a: 7');
            }
        },
        {
            id: 'share-indented',
            text: 'YAML whose first line is indented can be shared, and opens as valid YAML',
            change: 'The indentation of the first line was dropped, so sharing was refused or gave other data, before',
            async run(t) {
                await t.open();
                await input(t).fill('  a: 1\n  b: 2');
                await t.visit(await t.share());
                await settles(t, 'JSON', () => output(t).inputValue(), '{\n  "a": 1,\n  "b": 2\n}');
            }
        },
        {
            id: 'share-pretty',
            text: 'A shared link keeps Pretty switched off',
            change: 'Pretty is now part of the link',
            async run(t) {
                await t.open();
                await input(t).fill('a: 1');
                await pretty(t).uncheck();
                await t.visit(await t.share());
                t.is('Pretty is ticked', await pretty(t).isChecked(), false);
                t.is('JSON', await output(t).inputValue(), '{"a":1}');
            }
        },
        {
            id: 'share-near-limit',
            text: 'YAML of 1,400 characters still fits in a link',
            async run(t) {
                await t.open();
                const yaml = 'a: ' + 'x'.repeat(1397);
                await input(t).fill(yaml);
                await t.visit(await t.share());
                t.is('YAML from the link', await input(t).inputValue(), yaml);
            }
        },
        {
            id: 'share-long',
            text: 'YAML too long for a link is refused with a message, and no link is copied',
            async run(t) {
                await t.open();
                await t.page.evaluate(() => navigator.clipboard.writeText('precious'));
                await converts(t, 'long: ' + 'x'.repeat(2000), `{\n  "long": "${'x'.repeat(2000)}"\n}`);
                await press(t, 'Share URL');
                await message(t, /too l(ong|arge)/);
                t.is('clipboard', await t.clipboard(), 'precious');
            }
        },
        {
            id: 'share-empty',
            text: 'Sharing an empty input, or one with only spaces, says there is nothing to share',
            async run(t) {
                for (const blank of ['', '  \n ']) {
                    await t.open();
                    await converts(t, blank, '');
                    await press(t, 'Share URL');
                    await message(t, /^Nothing to share$/);
                }
            }
        },
        {
            id: 'share-invalid',
            text: 'Sharing invalid YAML never loses or alters it: the old tool refuses with a reason, the new one makes a link that opens the same text and its error',
            async run(t) {
                await t.open();
                await input(t).fill('a: [1');
                await message(t, /^Invalid YAML/);
                if (t.refreshed) {
                    await t.visit(await t.share());
                    await message(t, /^Invalid YAML/);
                } else {
                    await press(t, 'Share URL');
                    await message(t, /^Cannot share invalid YAML: .{5,}/);
                }
                t.is('YAML', await input(t).inputValue(), 'a: [1');
            }
        },
        {
            id: 'old-link',
            text: 'A link made by the tool before the refresh opens its YAML, already converted',
            async run(t) {
                await t.open('yaml=name%3A%20Zo%C3%AB%0Atags%3A%0A%20%20-%20a%2Bb%0A%20%20-%20%22c%20%26%20d%22');
                t.is('YAML', await input(t).inputValue(), 'name: Zoë\ntags:\n  - a+b\n  - "c & d"');
                await settles(t, 'JSON', () => output(t).inputValue(), '{\n  "name": "Zoë",\n  "tags": [\n    "a+b",\n    "c & d"\n  ]\n}');
            }
        },
        {
            id: 'link-message',
            text: 'Opening a shared link says it was loaded from the URL',
            change: 'The message was wiped before anyone could see it',
            async run(t) {
                await t.open({ yaml: 'a: 1' });
                await message(t, /^Loaded from URL$/);
            }
        },
        {
            id: 'share-percent',
            text: 'Shared links containing % open with the text unchanged',
            change: 'These links failed to open, or opened with different text, before',
            async run(t) {
                for (const [yaml, json] of [['done: 100%', '{\n  "done": "100%"\n}'], ['code: "%41%20b"', '{\n  "code": "%41%20b"\n}']]) {
                    await t.open({ yaml });
                    t.is('YAML', await input(t).inputValue(), yaml);
                    await settles(t, 'JSON', () => output(t).inputValue(), json);
                }
            }
        },
        {
            id: 'bad-link',
            text: 'A link holding invalid YAML shows that text and an error, and the page still works',
            async run(t) {
                await t.open({ yaml: 'a: [1' });
                await message(t, /^Invalid YAML/);
                t.is('YAML', await input(t).inputValue(), 'a: [1');
                await converts(t, 'a: [1]', '{\n  "a": [\n    1\n  ]\n}');
            }
        },
        {
            id: 'empty-link',
            text: 'A link with an empty yaml value opens the sample',
            async run(t) {
                await t.open('yaml=');
                t.has('YAML', await input(t).inputValue(), 'host: localhost');
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows the input, so a bookmark holds what is on screen',
            change: 'The address changed only on Share before',
            async run(t) {
                await t.open();
                await input(t).fill('a: 2');
                await settles(t, 'address', () => t.params().get('yaml'), 'a: 2');
                await input(t).fill('a: ' + 'x'.repeat(2000));
                await settles(t, 'address when too long', () => new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'saved',
            text: 'The YAML is still there, and converted, after closing and reopening the page',
            async run(t) {
                await t.open();
                await input(t).fill('kept: 1');
                await t.open('', 'index');
                await t.open();
                t.is('YAML', await input(t).inputValue(), 'kept: 1');
                await settles(t, 'JSON', () => output(t).inputValue(), '{\n  "kept": 1\n}');
            }
        },
        {
            id: 'saved-pretty',
            text: 'Pretty stays switched off after closing and reopening the page',
            change: 'Only the YAML was saved before',
            async run(t) {
                await t.open();
                await input(t).fill('kept: 1');
                await pretty(t).uncheck();
                await t.open('', 'index');
                await t.open();
                t.is('Pretty is ticked', await pretty(t).isChecked(), false);
                t.is('JSON', await output(t).inputValue(), '{"kept":1}');
            }
        },
        {
            id: 'saved-old',
            text: 'Work saved before the refresh still loads, also when it looks like JSON',
            async run(t) {
                for (const yaml of ['old: 1\nlist: [a]', '{"old": 1}']) {
                    await t.open('', 'index');
                    await t.page.evaluate(text => localStorage.setItem('yaml-to-json-state', text), yaml);
                    await t.open();
                    t.is('YAML', await input(t).inputValue(), yaml);
                }
            }
        },
        {
            id: 'link-wins',
            text: 'A shared link wins over saved work',
            async run(t) {
                await t.open();
                await input(t).fill('mine: 1');
                await t.open('', 'index');
                await t.open({ yaml: 'theirs: 1' });
                t.is('YAML', await input(t).inputValue(), 'theirs: 1');
            }
        },
        {
            id: 'clear',
            text: 'Clear empties the YAML, the JSON, the address and the saved work, and the sample is back on the next visit',
            async run(t) {
                await t.open({ yaml: 'a: 1' });
                await converts(t, 'a: 2', '{\n  "a": 2\n}');
                await press(t, 'Clear');
                t.is('YAML', await input(t).inputValue(), '');
                t.is('JSON', await output(t).inputValue(), '');
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
                await t.open('', 'index');
                await t.open();
                t.has('YAML on the next visit', await input(t).inputValue(), 'host: localhost');
            }
        },
        {
            id: 'sister-tool',
            text: 'The footer link opens JSON to YAML, the tool for the other direction',
            async run(t) {
                await t.open();
                await t.page.locator('footer').getByRole('link', { name: 'JSON to YAML' }).click();
                await t.until(() => t.page.url().endsWith('/json-to-yaml.html'), 'JSON to YAML to open');
                t.is('heading', await t.page.locator('h1').innerText(), 'JSON to YAML');
            }
        },
        {
            id: 'pinned',
            text: 'The YAML library is fixed to one exact version, so an outside release cannot break the tool',
            change: 'Any 4.x version was loaded before',
            async run(t) {
                await t.open();
                const sources = await t.page.evaluate(() => [...document.scripts].map(s => s.src).filter(src => src.includes('js-yaml')));
                t.is('YAML libraries loaded', sources.length, 1);
                t.has('library address', sources[0], /js-yaml@\d+\.\d+\.\d+\//);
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
