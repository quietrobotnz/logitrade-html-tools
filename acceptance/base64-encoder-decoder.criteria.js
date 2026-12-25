// ABOUTME: Acceptance criteria for Base64 Encoder / Decoder, runnable before and after the refresh.
// ABOUTME: Expected values are the RFC 4648 test vectors, or worked out from the UTF-8 bytes.

const input = t => t.page.locator('#input');
const output = t => t.page.locator('#output');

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

// Types text and checks the result that appears. Use it before a button whose message matters:
// the old page wipes messages when it converts, a moment after typing.
async function converts(t, from, to, what = 'result') {
    await input(t).fill(from);
    await settles(t, what, () => output(t).inputValue(), to);
}

async function shows(t, from, to) {
    await settles(t, 'input', () => input(t).inputValue(), from);
    await settles(t, 'result', () => output(t).inputValue(), to);
}

const HELLO = 'SGVsbG8sIFdvcmxkIQ==';
const save = (t, text) => t.page.evaluate(s => localStorage.setItem('base64-encoder-decoder-state', s), text);

module.exports = {
    criteria: [
        {
            id: 'sample',
            text: 'A first visit shows "Hello, World!" already encoded',
            async run(t) {
                await t.open();
                await shows(t, 'Hello, World!', HELLO);
            }
        },
        {
            id: 'encode',
            text: 'Encode gives the published test values, with the right = signs at the end',
            async run(t) {
                await t.open();
                for (const [from, to] of [['f', 'Zg=='], ['fo', 'Zm8='], ['foo', 'Zm9v'], ['foobar', 'Zm9vYmFy']]) await converts(t, from, to);
            }
        },
        {
            id: 'decode',
            text: 'Decode turns the published test values back into text',
            async run(t) {
                await t.open();
                await press(t, 'Decode');
                for (const [from, to] of [['Zg==', 'f'], ['Zm8=', 'fo'], ['Zm9v', 'foo'], ['Zm9vYmFy', 'foobar']]) await converts(t, from, to);
            }
        },
        {
            id: 'live',
            text: 'The result updates as you type, without pressing Convert',
            async run(t) {
                await t.open();
                await input(t).fill('');
                await input(t).pressSequentially('foo');
                await settles(t, 'result', () => output(t).inputValue(), 'Zm9v');
            }
        },
        {
            id: 'unicode',
            text: 'Accents, emoji, symbols and line breaks encode as UTF-8 and decode back',
            async run(t) {
                await t.open();
                const pairs = [['é', 'w6k='], ['😀', '8J+YgA=='], ['100% + ü', 'MTAwJSArIMO8'], ['a\nb', 'YQpi']];
                for (const [text, base64] of pairs) await converts(t, text, base64, 'encoded');
                await press(t, 'Decode');
                for (const [text, base64] of pairs) await converts(t, base64, text, 'decoded');
            }
        },
        {
            id: 'loose-base64',
            text: 'Decode accepts Base64 split over lines, with spaces around it, or without its = signs',
            async run(t) {
                await t.open();
                await press(t, 'Decode');
                await converts(t, '  Zm9v\nYmFy \n', 'foobar');
                await converts(t, 'Zm8', 'fo');
            }
        },
        {
            id: 'invalid',
            text: 'Text that is not Base64 shows an error and no result, and fixing it clears the error',
            async run(t) {
                await t.open();
                await press(t, 'Decode');
                await converts(t, 'Zm9v', 'foo');
                await input(t).fill('not*base64');
                await message(t, /^Invalid Base64/);
                t.is('result', await output(t).inputValue(), '');
                await converts(t, 'Zm9v', 'foo', 'result after fixing');
                t.is('message after fixing', await t.status(), '');
            }
        },
        {
            id: 'not-text',
            text: 'Base64 that holds binary data rather than text shows an error instead of garbage',
            async run(t) {
                await t.open();
                await press(t, 'Decode');
                await input(t).fill('/9j/4A=='); // the first bytes of a JPEG
                await message(t, /^Invalid Base64/);
                t.is('result', await output(t).inputValue(), '');
            }
        },
        {
            id: 'broken-character',
            text: 'Text holding half an emoji, which cannot be encoded, shows an error and no result',
            async run(t) {
                await t.open();
                await input(t).evaluate(el => {
                    el.value = 'a\ud83d';
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                });
                await message(t, /^Encoding error/);
                t.is('result', await output(t).inputValue(), '');
            }
        },
        {
            id: 'convert-button',
            text: 'The Convert button converts what is in the input',
            async run(t) {
                await t.open();
                await converts(t, 'foo', 'Zm9v');
                await input(t).evaluate(el => { el.value = 'foobar'; }); // changed without typing, so only the button can convert it
                await press(t, 'Convert');
                await settles(t, 'result', () => output(t).inputValue(), 'Zm9vYmFy');
            }
        },
        {
            id: 'emptied',
            text: 'Emptying the input empties the result without an error',
            async run(t) {
                await t.open();
                await converts(t, 'foo', 'Zm9v');
                await converts(t, '', '');
                await press(t, 'Convert');
                t.is('message', await t.status(), '');
            }
        },
        {
            id: 'switch-carries',
            text: 'Switching to Decode for the first time brings the result across, so it decodes back to the original',
            async run(t) {
                await t.open();
                await converts(t, 'foobar', 'Zm9vYmFy');
                await press(t, 'Decode');
                await shows(t, 'Zm9vYmFy', 'foobar');
            }
        },
        {
            id: 'switch-keeps',
            text: 'Encode and Decode each remember their own input when you switch between them',
            async run(t) {
                await t.open();
                await converts(t, 'foo', 'Zm9v');
                await press(t, 'Decode');
                await converts(t, 'YmFy', 'bar');
                await press(t, 'Encode');
                await shows(t, 'foo', 'Zm9v');
                await press(t, 'Decode');
                await shows(t, 'YmFy', 'bar');
            }
        },
        {
            id: 'switch-same',
            text: 'Pressing the mode that is already on changes nothing',
            async run(t) {
                await t.open();
                await converts(t, 'foo', 'Zm9v');
                await press(t, 'Encode');
                await shows(t, 'foo', 'Zm9v');
            }
        },
        {
            id: 'labels',
            text: 'The names above the two boxes say what goes in and what comes out in each mode',
            async run(t) {
                await t.open();
                const named = async (yes, no) => {
                    for (const name of yes) t.ok(`"${name}" is shown`, await t.page.getByText(name, { exact: true }).isVisible());
                    for (const name of no) t.is(`"${name}" on the page`, await t.page.getByText(name, { exact: true }).count(), 0);
                };
                await named(['Text Input', 'Base64 Output'], ['Base64 Input', 'Decoded Text']);
                await press(t, 'Decode');
                await named(['Base64 Input', 'Decoded Text'], ['Text Input', 'Base64 Output']);
                await press(t, 'Encode');
                await named(['Text Input', 'Base64 Output'], ['Base64 Input', 'Decoded Text']);
            }
        },
        {
            id: 'mode-announced',
            text: 'Screen readers are told which of Encode and Decode is on',
            change: 'Only the colour showed it before',
            async run(t) {
                const pressed = () => t.page.evaluate(() => ['btn-encode', 'btn-decode'].map(id => document.getElementById(id).getAttribute('aria-pressed')));
                await t.open();
                t.is('Encode, Decode', await pressed(), ['true', 'false']);
                await press(t, 'Decode');
                t.is('Encode, Decode', await pressed(), ['false', 'true']);
            }
        },
        {
            id: 'readonly',
            text: 'The result can be selected but not typed over',
            async run(t) {
                await t.open();
                t.is('result box can be edited', await output(t).isEditable(), false);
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
            text: 'Copy puts the result on the clipboard and says so, in both modes',
            async run(t) {
                await t.open();
                await converts(t, 'foobar', 'Zm9vYmFy');
                await press(t, 'Copy');
                await message(t, /^Copied to clipboard$/);
                t.is('clipboard', await t.clipboard(), 'Zm9vYmFy');
                await press(t, 'Decode');
                await converts(t, 'YQpi', 'a\nb');
                await press(t, 'Copy');
                await message(t, /^Copied to clipboard$/);
                t.is('clipboard', await t.clipboard(), 'a\nb');
            }
        },
        {
            id: 'copy-empty',
            text: 'Copy with no result says there is nothing to copy',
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
            text: 'Share URL copies a link that opens the same text for someone else',
            async run(t) {
                await t.open();
                await converts(t, '50% & é + more', 'NTAlICYgw6kgKyBtb3Jl');
                const link = await t.share();
                await message(t, /^URL copied to clipboard$/);
                await t.visit(link);
                await shows(t, '50% & é + more', 'NTAlICYgw6kgKyBtb3Jl');
            }
        },
        {
            id: 'share-decode',
            text: 'A link shared from Decode opens in Decode, with + and = signs intact',
            async run(t) {
                await t.open();
                await press(t, 'Decode');
                await converts(t, '8J+YgA==', '😀');
                await t.visit(await t.share());
                await shows(t, '8J+YgA==', '😀');
                t.ok('Decode is on', await t.page.getByText('Decoded Text', { exact: true }).isVisible());
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share URL still puts the link in the address bar and says to copy it from there',
            async run(t) {
                await t.open();
                await converts(t, 'seven', 'c2V2ZW4=');
                await t.refuseClipboard();
                await press(t, 'Share URL');
                await message(t, /^URL updated . copy from address bar/);
                t.is('address', [t.params().get('input'), t.params().get('mode') || 'encode'], ['seven', 'encode']);
            }
        },
        {
            id: 'share-spaces',
            text: 'Spaces and line breaks at the start or end of the text are kept in a shared link, so the Base64 is the same',
            change: 'They were dropped, which gave the other person different Base64, before',
            async run(t) {
                await t.open();
                await converts(t, ' hi \n', 'IGhpIAo=');
                await t.visit(await t.share());
                await shows(t, ' hi \n', 'IGhpIAo=');
            }
        },
        {
            id: 'share-near-limit',
            text: 'Text of 1,400 characters still fits in a link',
            async run(t) {
                await t.open();
                await input(t).fill('x'.repeat(1400));
                await t.visit(await t.share());
                t.is('text from the link', await input(t).inputValue(), 'x'.repeat(1400));
            }
        },
        {
            id: 'share-long',
            text: 'Text too long for a link is refused with a message, and no link is copied',
            async run(t) {
                await t.open();
                await t.page.evaluate(() => navigator.clipboard.writeText('precious'));
                await converts(t, 'x'.repeat(2000), Buffer.from('x'.repeat(2000)).toString('base64'));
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
                    await converts(t, 'foo', 'Zm9v');
                    await converts(t, blank, '');
                    await press(t, 'Share URL');
                    await message(t, /^Nothing to share$/);
                }
            }
        },
        {
            id: 'old-link',
            text: 'Links made by the tool before the refresh open in the right mode, already converted',
            async run(t) {
                await t.open('mode=encode&input=caf%C3%A9+%26+tea');
                await shows(t, 'café & tea', 'Y2Fmw6kgJiB0ZWE=');
                await t.open('mode=decode&input=8J%2BYgA%3D%3D');
                await shows(t, '8J+YgA==', '😀');
            }
        },
        {
            id: 'link-message',
            text: 'Opening a shared link says it was loaded from the URL',
            change: 'The message was wiped before anyone could see it',
            async run(t) {
                await t.open({ mode: 'encode', input: 'foo' });
                await message(t, /^Loaded from URL$/);
            }
        },
        {
            id: 'odd-links',
            text: 'A link with no mode or an unknown mode encodes, and one with no text opens the sample',
            async run(t) {
                for (const query of ['input=foo', 'mode=nonsense&input=foo']) {
                    await t.open(query);
                    await shows(t, 'foo', 'Zm9v');
                }
                await t.open('', 'index');
                await t.page.evaluate(() => localStorage.clear());
                await t.open('mode=encode&input=');
                await shows(t, 'Hello, World!', HELLO);
            }
        },
        {
            id: 'bad-link',
            text: 'A Decode link that does not hold Base64 shows that text and an error',
            async run(t) {
                await t.open({ mode: 'decode', input: '***' });
                await message(t, /^Invalid Base64/);
                await shows(t, '***', '');
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows the text and the mode, so a bookmark holds what is on screen',
            change: 'The address changed only on Share before',
            async run(t) {
                await t.open();
                await input(t).fill('foo');
                await settles(t, 'address', () => t.params().get('input'), 'foo');
                await press(t, 'Decode');
                await settles(t, 'address after switching', () => [t.params().get('mode'), t.params().get('input')], ['decode', 'Zm9v']);
                await input(t).fill('x'.repeat(2000));
                await settles(t, 'address when too long', () => new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'saved',
            text: 'The mode and both inputs are still there after closing and reopening the page',
            async run(t) {
                await t.open();
                await converts(t, 'foo', 'Zm9v');
                await press(t, 'Decode');
                await converts(t, 'YmFy', 'bar');
                await t.open('', 'index');
                await t.open();
                await shows(t, 'YmFy', 'bar');
                await press(t, 'Encode');
                await shows(t, 'foo', 'Zm9v');
            }
        },
        {
            id: 'saved-old',
            text: 'Work saved before the refresh still loads, with its mode and both inputs',
            async run(t) {
                await t.open('', 'index');
                await save(t, '{"mode":"decode","encodeInput":"plain","decodeInput":"YmFy"}');
                await t.open();
                await shows(t, 'YmFy', 'bar');
                await press(t, 'Encode');
                await shows(t, 'plain', 'cGxhaW4=');
            }
        },
        {
            id: 'saved-older',
            text: 'Work saved by the very first version, which kept a single input, still loads',
            async run(t) {
                await t.open('', 'index');
                await save(t, '{"mode":"decode","input":"YmFy"}');
                await t.open();
                await shows(t, 'YmFy', 'bar');
            }
        },
        {
            id: 'saved-damaged',
            text: 'Damaged saved work is ignored and the sample is shown',
            async run(t) {
                await t.open('', 'index');
                await save(t, '{"mode":');
                await t.open();
                await shows(t, 'Hello, World!', HELLO);
            }
        },
        {
            id: 'link-wins',
            text: 'A shared link wins over saved work',
            async run(t) {
                await t.open();
                await input(t).fill('mine');
                await t.open('', 'index');
                await t.open({ mode: 'encode', input: 'foo' });
                await shows(t, 'foo', 'Zm9v');
            }
        },
        {
            id: 'clear',
            text: 'Clear empties both modes, the result, the address and the saved work, and the sample is back on the next visit',
            async run(t) {
                await t.open({ mode: 'encode', input: 'foo' });
                await press(t, 'Decode');
                await converts(t, 'YmFy', 'bar');
                await press(t, 'Clear');
                await shows(t, '', '');
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
                for (const mode of ['Encode', 'Decode']) {
                    await press(t, mode);
                    await shows(t, '', '');
                }
                await converts(t, 'YmFy', 'bar'); // now clear from the other mode
                await press(t, 'Encode');
                await converts(t, 'foo', 'Zm9v');
                await press(t, 'Clear');
                for (const mode of ['Decode', 'Encode']) {
                    await press(t, mode);
                    await shows(t, '', '');
                }
                await press(t, 'Clear');
                await t.open('', 'index');
                await t.open();
                await shows(t, 'Hello, World!', HELLO);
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
