// ABOUTME: Acceptance criteria for URL Decoder, runnable against the tool before and after the refresh.
// ABOUTME: Reads the result by its visible labels, so rows may be laid out in any way.

const FULL = 'https://shop.example.com:8443/cart/items?name=J%C3%BCrgen+M%26M&tag=a&tag=b#top';

const input = t => t.page.locator('#url-input');
const verdict = async t => (await t.page.locator('#badge').innerText()).trim();
const says = (t, pattern) => t.until(async () => pattern.test(await t.status()), `a message like ${pattern}`);

// The visible pieces of text in one part of the result, without the Copy buttons.
async function pieces(t, id) {
    const text = await t.page.locator(id).innerText();
    return text.split(/[\n\t]+/).map(s => s.trim()).filter(s => s && s !== 'Copy');
}

// Reads one component, such as Port, from its label.
async function part(t, label) {
    const all = await pieces(t, '#components');
    return all[all.indexOf(label) + 1];
}

// Query parameters as a flat list: name, value, name, value…
const parameters = async t => (await pieces(t, '#params')).filter(s => !/^(Key|Value):?$/.test(s));

// The Copy button on the same row as a label.
const copyOf = (t, label) => t.page.locator('#components').getByText(label, { exact: true })
    .locator('xpath=ancestor::*[.//button][1]').getByRole('button', { name: /copy/i }).first();

async function decode(t, url) {
    await t.open();
    await input(t).fill(url);
}

async function press(t, copyButton, expected, what) {
    await t.page.evaluate(() => navigator.clipboard.writeText('before'));
    await copyButton.click();
    await t.until(async () => await t.clipboard() !== 'before', what + ' on the clipboard');
    t.is(what, await t.clipboard(), expected);
}

module.exports = {
    criteria: [
        {
            id: 'first-visit',
            text: 'A first visit shows a decoded sample, or puts the cursor in the URL box ready to paste',
            change: 'The page used to open blank with no cursor in the box',
            async run(t) {
                await t.open();
                if (await input(t).inputValue()) t.is('sample is', await verdict(t), 'Valid URL');
                else t.is('cursor is in', await t.page.evaluate(() => document.activeElement.id), 'url-input');
            }
        },
        {
            id: 'components',
            text: 'A URL is split into protocol, domain, port, path and hash',
            async run(t) {
                await decode(t, FULL);
                t.is('verdict', await verdict(t), 'Valid URL');
                t.is('protocol', await part(t, 'Protocol'), 'https:');
                t.is('domain', await part(t, 'Domain'), 'shop.example.com');
                t.is('port', await part(t, 'Port'), '8443');
                t.is('path', await part(t, 'Path'), '/cart/items');
                t.is('hash', await part(t, 'Hash'), '#top');
            }
        },
        {
            id: 'live',
            text: 'The result follows the URL as it is edited',
            async run(t) {
                await decode(t, 'https://one.example/');
                t.is('domain', await part(t, 'Domain'), 'one.example');
                await input(t).fill('https://two.example/x?k=v');
                t.is('domain after editing', await part(t, 'Domain'), 'two.example');
                t.is('parameters after editing', await parameters(t), ['k', 'v']);
            }
        },
        {
            id: 'default-ports',
            text: 'When a URL names no port, the usual one is shown: 443 for https, 80 for http, 21 for ftp',
            async run(t) {
                await t.open();
                for (const [url, port] of [['https://a.example', '443'], ['http://a.example', '80'], ['ftp://a.example/f', '21'], ['http://a.example:443', '443']]) {
                    await input(t).fill(url);
                    t.is(url, await part(t, 'Port'), port);
                }
            }
        },
        {
            id: 'websocket-ports',
            text: 'Web socket URLs show their usual ports: 80 for ws and 443 for wss',
            change: 'Their port was shown as Unknown before, even when the URL named it',
            async run(t) {
                await t.open();
                for (const [url, port] of [['ws://a.example/s', '80'], ['wss://a.example:443/s', '443']]) {
                    await input(t).fill(url);
                    t.is(url, await part(t, 'Port'), port);
                }
            }
        },
        {
            id: 'other-schemes',
            text: 'App links with their own scheme decode, with the port shown as Unknown',
            async run(t) {
                await decode(t, 'myapp://open/item?id=7');
                t.is('verdict', await verdict(t), 'Valid URL');
                t.is('protocol', await part(t, 'Protocol'), 'myapp:');
                t.is('domain', await part(t, 'Domain'), 'open');
                t.is('port', await part(t, 'Port'), 'Unknown');
                t.is('parameters', await parameters(t), ['id', '7']);
            }
        },
        {
            id: 'mailto',
            text: 'An email link, which has no domain, decodes too',
            async run(t) {
                await decode(t, 'mailto:jo@example.com?subject=Hi%20there');
                t.is('verdict', await verdict(t), 'Valid URL');
                t.is('path', await part(t, 'Path'), 'jo@example.com');
                t.is('parameters', await parameters(t), ['subject', 'Hi there']);
            }
        },
        {
            id: 'normal-form',
            text: 'Capitals in the domain are lowered, a missing path becomes /, and an IPv6 address is kept whole',
            async run(t) {
                await decode(t, 'HTTPS://EXAMPLE.Com');
                t.is('domain', await part(t, 'Domain'), 'example.com');
                t.is('path', await part(t, 'Path'), '/');
                await input(t).fill('http://[2001:db8::1]:8080/');
                t.is('IPv6 domain', await part(t, 'Domain'), '[2001:db8::1]');
                t.is('IPv6 port', await part(t, 'Port'), '8080');
            }
        },
        {
            id: 'parameters',
            text: 'Query parameters are decoded and listed in order, including repeated names',
            async run(t) {
                await decode(t, FULL);
                t.is('parameters', await parameters(t), ['name', 'Jürgen M&M', 'tag', 'a', 'tag', 'b']);
            }
        },
        {
            id: 'parameters-nested',
            text: 'A whole URL inside a parameter is decoded once, not twice',
            async run(t) {
                await decode(t, 'https://a.example/login?next=https%3A%2F%2Fb.example%2F%3Fq%3D50%2525&%C3%A9t%C3%A9=1');
                t.is('parameters', await parameters(t), ['next', 'https://b.example/?q=50%25', 'été', '1']);
            }
        },
        {
            id: 'parameters-empty',
            text: 'Parameters with no value are still listed',
            async run(t) {
                await decode(t, 'https://a.example/?empty=&flag&last=1');
                t.is('parameters', await parameters(t), ['empty', 'flag', 'last', '1']);
            }
        },
        {
            id: 'parameters-bad-percent',
            text: 'A stray % in a parameter is shown as it is and does not break the page',
            async run(t) {
                await decode(t, 'https://a.example/?q=100%&b=%zz');
                t.is('parameters', await parameters(t), ['q', '100%', 'b', '%zz']);
            }
        },
        {
            id: 'nothing-there',
            text: 'A URL with no hash and no parameters says so',
            async run(t) {
                await decode(t, 'https://a.example/x');
                t.is('hash', await part(t, 'Hash'), 'No hash');
                t.has('parameters', await t.page.locator('#params').innerText(), 'No query parameters');
                t.is('copy buttons', await t.page.locator('#components').getByRole('button', { name: /copy/i }).count(), 4);
            }
        },
        {
            id: 'spaces',
            text: 'Spaces around a pasted URL are ignored',
            async run(t) {
                await decode(t, '   https://a.example/x   ');
                t.is('verdict', await verdict(t), 'Valid URL');
                t.is('path', await part(t, 'Path'), '/x');
            }
        },
        {
            id: 'invalid',
            text: 'Text that is not a full URL says Invalid URL and shows no result, and fixing it brings the result back',
            async run(t) {
                await decode(t, FULL);
                for (const bad of ['example.com/page', 'https://', 'http://a.example:99999/']) {
                    await input(t).fill(bad);
                    t.is(bad, await verdict(t), 'Invalid URL');
                    t.is('result shown', await t.page.locator('#components').isVisible(), false);
                }
                await input(t).fill('https://fixed.example/');
                t.is('after fixing', await verdict(t), 'Valid URL');
                t.is('domain', await part(t, 'Domain'), 'fixed.example');
            }
        },
        {
            id: 'emptied',
            text: 'Deleting the URL removes the verdict and the result',
            async run(t) {
                await decode(t, FULL);
                await input(t).fill('');
                t.is('verdict', await verdict(t), '');
                t.is('result shown', await t.page.locator('#components').isVisible(), false);
            }
        },
        {
            id: 'code-is-text',
            text: 'Web page code inside a URL is shown as text and never runs',
            async run(t) {
                const code = '<img src=x onerror="window.ran=1">';
                await decode(t, 'https://a.example/?q=' + encodeURIComponent(code));
                t.is('parameters', await parameters(t), ['q', code]);
                await t.page.waitForTimeout(200);
                t.is('code ran', await t.page.evaluate(() => window.ran === 1), false);
            }
        },
        {
            id: 'copy-components',
            text: 'Each component has a Copy button that copies exactly that component',
            async run(t) {
                await decode(t, FULL);
                for (const [label, value] of [['Protocol', 'https:'], ['Domain', 'shop.example.com'], ['Port', '8443'], ['Path', '/cart/items'], ['Hash', '#top']]) {
                    await press(t, copyOf(t, label), value, label);
                }
            }
        },
        {
            id: 'copy-parameters',
            text: 'Each parameter has a Copy button for its name and one for its decoded value, line breaks included',
            async run(t) {
                await decode(t, 'https://a.example/?first=one%20two&note=line1%0Aline2');
                const copies = t.page.locator('#params').getByRole('button', { name: /copy/i });
                for (const [i, value] of ['first', 'one two', 'note', 'line1\nline2'].entries()) await press(t, copies.nth(i), value, `button ${i + 1}`);
            }
        },
        {
            id: 'copy-message',
            text: 'Copy says that it copied',
            change: 'The button only changed its picture before',
            async run(t) {
                await decode(t, FULL);
                await copyOf(t, 'Domain').click();
                await says(t, /copied/i);
                t.is('message', await t.status(), 'Copied to clipboard');
            }
        },
        {
            id: 'copy-fails',
            text: 'If the browser refuses the clipboard, Copy says it failed',
            async run(t) {
                await decode(t, FULL);
                await t.refuseClipboard();
                await copyOf(t, 'Domain').click();
                await says(t, /^Copy failed/);
                t.has('message', await t.status(), 'Copy failed');
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same URL, with its own ?, &, + and # intact',
            async run(t) {
                await decode(t, FULL);
                const link = await t.share();
                await says(t, /copied to clipboard/);
                t.is('address', t.params().get('url'), FULL);
                await t.visit(link);
                t.is('URL from the link', await input(t).inputValue(), FULL);
                t.is('parameters', await parameters(t), ['name', 'Jürgen M&M', 'tag', 'a', 'tag', 'b']);
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share says to copy the link from the address bar',
            async run(t) {
                await decode(t, FULL);
                await t.refuseClipboard();
                await t.page.getByRole('button', { name: 'Share URL' }).click();
                await says(t, /^URL updated/);
                t.is('address', t.params().get('url'), FULL);
            }
        },
        {
            id: 'share-empty',
            text: 'Sharing with no URL says there is nothing to share',
            async run(t) {
                await t.open();
                await input(t).fill('');
                await t.page.getByRole('button', { name: 'Share URL' }).click();
                await says(t, /^Nothing to share/);
                t.is('address', new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'share-long',
            text: 'A URL too long for a link is refused with a message, but still decodes',
            async run(t) {
                await decode(t, 'https://a.example/?q=' + 'x'.repeat(2100));
                await t.page.getByRole('button', { name: 'Share URL' }).click();
                await says(t, /too l(ong|arge)/);
                t.is('address', new URL(t.page.url()).search, '');
                t.is('verdict', await verdict(t), 'Valid URL');
            }
        },
        {
            id: 'old-link',
            text: 'An old bookmark opens, even one longer than the new link limit',
            async run(t) {
                const url = 'https://a.example/?done=100%25&q=' + 'x'.repeat(1800); // today's limit is 2,000 characters
                await t.open('url=' + encodeURIComponent(url));
                t.is('URL', await input(t).inputValue(), url);
                t.is('parameters', await parameters(t), ['done', '100%', 'q', 'x'.repeat(1800)]);
                await says(t, /^Loaded from URL/);
            }
        },
        {
            id: 'bad-link',
            text: 'A damaged link says Invalid URL and does not break the page',
            async run(t) {
                await t.open('url=%E0%A4%A+nope');
                t.is('verdict', await verdict(t), 'Invalid URL');
                await input(t).fill('https://ok.example/');
                t.is('domain on a good URL', await part(t, 'Domain'), 'ok.example');
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows the input, so a bookmark holds what is on screen',
            change: 'The address changed only on Share before',
            async run(t) {
                await decode(t, FULL);
                await t.until(() => t.params().get('url') === FULL, 'the address to update');
                t.is('address', t.params().get('url'), FULL);
            }
        },
        {
            id: 'saved',
            text: 'The URL is still there, decoded, after closing and reopening the page',
            async run(t) {
                await decode(t, 'https://kept.example/a?b=c');
                await t.open('', 'index');
                await t.open();
                t.is('URL', await input(t).inputValue(), 'https://kept.example/a?b=c');
                t.is('domain', await part(t, 'Domain'), 'kept.example');
            }
        },
        {
            id: 'saved-old',
            text: 'A URL saved before the refresh still loads',
            async run(t) {
                await t.page.goto(t.base + '/robots.txt');
                await t.page.evaluate(() => localStorage.setItem('url-decoder-state', 'https://old.example/?n=100%25'));
                await t.open();
                t.is('URL', await input(t).inputValue(), 'https://old.example/?n=100%25');
                t.is('parameters', await parameters(t), ['n', '100%']);
            }
        },
        {
            id: 'link-wins',
            text: 'A shared link wins over saved work',
            async run(t) {
                await decode(t, 'https://saved.example/');
                await t.open('', 'index');
                await t.open({ url: 'https://link.example/' });
                t.is('domain', await part(t, 'Domain'), 'link.example');
            }
        },
        {
            id: 'clear',
            text: 'Clear empties the URL, the result, the address and the saved work',
            async run(t) {
                await t.open({ url: FULL });
                await t.page.getByRole('button', { name: 'Clear', exact: true }).click();
                t.is('URL', await input(t).inputValue(), '');
                t.is('verdict', await verdict(t), '');
                t.is('result shown', await t.page.locator('#components').isVisible(), false);
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
                t.is('message', await t.status(), 'Cleared');
                await t.open();
                t.ok('the URL is gone after reopening', await input(t).inputValue() !== FULL);
            }
        },
        {
            id: 'long-fits',
            text: 'A long value or parameter name wraps in place, without making the page scroll sideways',
            async run(t) {
                await decode(t, `https://${'sub.'.repeat(30)}example.com/${'p'.repeat(300)}?${'k'.repeat(200)}=${'v'.repeat(400)}#${'h'.repeat(200)}`);
                t.is('verdict', await verdict(t), 'Valid URL');
                const wide = await t.page.evaluate(() => document.documentElement.scrollWidth);
                t.ok(`page is ${wide}px wide`, wide <= t.page.viewportSize().width);
                for (const label of ['Domain', 'Path', 'Hash']) {
                    const box = await copyOf(t, label).boundingBox();
                    t.ok(`${label} Copy button is on screen`, box.x >= 0 && box.x + box.width <= t.page.viewportSize().width);
                }
            }
        }
    ]
};
