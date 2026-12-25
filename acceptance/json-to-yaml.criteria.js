// ABOUTME: Acceptance criteria for JSON to YAML, runnable against the tool before and after the refresh.
// ABOUTME: Before it, the three styles were three output boxes; now one box follows a Block, Flow, Quoted toggle.

const input = t => t.page.locator(t.refreshed ? '#input' : '#json-input');

// Reads one style's YAML, wherever the version under test shows it.
async function yaml(t, style) {
    if (!t.refreshed) {
        await t.page.waitForTimeout(260); // the old page converts after a pause
        return t.page.locator(`#${style}-output`).inputValue();
    }
    await t.page.getByRole('button', { name: style, exact: false }).first().click();
    return t.page.locator('#output').inputValue();
}

const DOC = '{"a":{"b":[1,2]},"s":"text","t":true,"none":null}';

module.exports = {
    criteria: [
        {
            id: 'sample',
            text: 'A first visit shows a sample, already converted',
            async run(t) {
                await t.open();
                t.has('input', await input(t).inputValue(), '"localhost"');
                t.has('YAML', await yaml(t, 'block'), 'host: localhost');
            }
        },
        {
            id: 'block',
            text: 'Block style writes nested keys on their own lines, indented by two spaces',
            async run(t) {
                await t.open();
                await input(t).fill(DOC);
                t.is('YAML', await yaml(t, 'block'), 'a:\n  b:\n  - 1\n  - 2\ns: text\nt: true\nnone: null\n');
            }
        },
        {
            id: 'flow',
            text: 'Flow style writes nested values inline',
            async run(t) {
                await t.open();
                await input(t).fill(DOC);
                t.has('YAML', await yaml(t, 'flow'), 'a: {b: [1, 2]}');
            }
        },
        {
            id: 'quoted',
            text: 'Quoted style puts every string value in double quotes, and leaves numbers, true and null alone',
            change: 'Quoted gave the same output as Block before',
            async run(t) {
                await t.open();
                await input(t).fill(DOC);
                const out = await yaml(t, 'quoted');
                t.has('YAML', out, 's: "text"');
                t.has('YAML', out, 't: true\nnone: null');
            }
        },
        {
            id: 'invalid',
            text: 'Invalid JSON shows an error and no YAML, and fixing it clears the error',
            async run(t) {
                await t.open();
                await input(t).fill('{"a":');
                await t.until(async () => /^Invalid JSON/.test(await t.status()), 'the error');
                t.has('message', await t.status(), 'Invalid JSON');
                t.is('YAML', await yaml(t, 'block'), '');
                await input(t).fill('{"a":1}');
                t.is('YAML after fixing', await yaml(t, 'block'), 'a: 1\n');
                t.is('message after fixing', await t.status(), '');
            }
        },
        {
            id: 'copy',
            text: 'Copy puts the YAML on the clipboard and says so',
            async run(t) {
                await t.open();
                await input(t).fill('{"a":1}');
                await yaml(t, 'block');
                await t.page.getByRole('button', { name: 'Copy' }).first().click();
                await t.until(async () => await t.status() === 'Copied to clipboard', 'the message');
                t.is('clipboard', await t.clipboard(), 'a: 1\n');
            }
        },
        {
            id: 'copy-fails',
            text: 'If the browser refuses the clipboard, Copy says it failed',
            change: 'Copy used to claim success',
            async run(t) {
                await t.open();
                await t.refuseClipboard();
                await t.page.getByRole('button', { name: 'Copy' }).first().click();
                await t.until(async () => /failed/.test(await t.status()), 'the message');
                t.is('message', await t.status(), 'Copy failed — select and copy manually');
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same JSON',
            async run(t) {
                await t.open();
                await input(t).fill('{"shared":"yes & no + more"}');
                await t.visit(await t.share());
                t.is('input from the link', await input(t).inputValue(), '{"shared":"yes & no + more"}');
                t.has('YAML', await yaml(t, 'block'), 'shared: yes & no + more');
            }
        },
        {
            id: 'share-percent',
            text: 'A shared link containing % opens',
            change: 'These links failed to open before',
            async run(t) {
                await t.open({ json: '{"done":"100%"}' });
                t.is('input', await input(t).inputValue(), '{"done":"100%"}');
            }
        },
        {
            id: 'share-style',
            text: 'A shared link keeps the chosen style',
            change: 'Style is now part of the link',
            async run(t) {
                await t.open({ json: '{"a":{"b":1}}', style: 'flow' });
                t.is('YAML', await t.page.locator('#output').inputValue(), 'a: {b: 1}\n');
            }
        },
        {
            id: 'share-long',
            text: 'JSON too long for a link is refused with a message',
            async run(t) {
                await t.open();
                await input(t).fill(JSON.stringify({ long: 'x'.repeat(2000) }));
                await t.page.getByRole('button', { name: 'Share URL' }).click();
                await t.until(async () => /too l(ong|arge)/.test(await t.status()), 'the message');
                t.has('message', await t.status(), /too l(ong|arge)/);
            }
        },
        {
            id: 'share-empty',
            text: 'Sharing with no input says there is nothing to share',
            async run(t) {
                await t.open();
                await input(t).fill('');
                await t.page.getByRole('button', { name: 'Share URL' }).click();
                t.is('message', await t.status(), 'Nothing to share');
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows the input, so a bookmark holds what is on screen',
            change: 'The address changed only on Share before',
            async run(t) {
                await t.open();
                await input(t).fill('{"a":2}');
                await t.until(() => t.params().get('json') === '{"a":2}', 'the address to update');
                t.is('address', t.params().get('json'), '{"a":2}');
            }
        },
        {
            id: 'saved',
            text: 'The input is still there after closing and reopening the page',
            async run(t) {
                await t.open();
                await input(t).fill('{"kept":1}');
                await t.open('', 'index');
                await t.open();
                t.is('input', await input(t).inputValue(), '{"kept":1}');
            }
        },
        {
            id: 'saved-old',
            text: 'Work saved before the refresh still loads',
            async run(t) {
                await t.open();
                await t.page.evaluate(() => localStorage.setItem('json-to-yaml-state', '{"old":1}'));
                await t.open();
                t.is('input', await input(t).inputValue(), '{"old":1}');
            }
        },
        {
            id: 'bad-link',
            text: 'A link holding invalid JSON shows an error and does not break the page',
            async run(t) {
                await t.open({ json: '{oops' });
                await t.until(async () => /^Invalid JSON/.test(await t.status()), 'the error');
                t.is('input', await input(t).inputValue(), '{oops');
            }
        },
        {
            id: 'clear',
            text: 'Clear empties the input, the YAML, the address and the saved work',
            async run(t) {
                await t.open({ json: '{"a":1}' });
                await t.page.getByRole('button', { name: 'Clear' }).click();
                t.is('input', await input(t).inputValue(), '');
                t.is('YAML', await yaml(t, 'block'), '');
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
            }
        }
    ]
};
