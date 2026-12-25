// ABOUTME: Acceptance criteria for JWT Decoder, runnable against the tool before and after the refresh.
// ABOUTME: Tokens are credentials: most intended changes are about keeping them out of the address and storage.

const encode = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
const make = (header, payload, signature = 'c2lnbmF0dXJl') => [encode(header), encode(payload), signature].join('.');

// The well-known example token from jwt.io.
const PARTS = ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9', 'eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ', 'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'];
const TOKEN = PARTS.join('.');
const HEADER = '{\n  "alg": "HS256",\n  "typ": "JWT"\n}';
const PAYLOAD = '{\n  "sub": "1234567890",\n  "name": "John Doe",\n  "iat": 1516239022\n}';

const input = t => t.page.locator('#jwt-input');
const button = (t, name) => t.page.getByRole('button', { name, exact: true }).or(t.page.getByRole('tab', { name, exact: true }));
const squash = text => text.replace(/\s+/g, ' ').trim();

// Switches to a view (JSON, Decoded or Encoded) and returns its text on one line.
async function view(t, name) {
    await button(t, name).click();
    return squash(await t.page.locator('#tab-' + name.toLowerCase()).innerText());
}

const says = (t, pattern) => t.until(async () => pattern.test(await t.status()), `a message like ${pattern}`);
const badge = async t => (await t.page.locator('#badge').innerText()).trim();

// Everything the browser keeps for this site, as text.
const kept = t => t.page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));

async function decode(t, token) {
    await t.open();
    await input(t).fill(token);
}

module.exports = {
    criteria: [
        {
            id: 'first-visit',
            text: 'A first visit shows a decoded sample token, or puts the cursor in the token box ready to paste',
            change: 'The page used to open blank with no cursor in the box',
            async run(t) {
                await t.open();
                const text = await input(t).inputValue();
                if (text) t.is('sample is', await badge(t), 'Valid JWT');
                else t.is('cursor is in', await t.page.evaluate(() => document.activeElement.id), 'jwt-input');
            }
        },
        {
            id: 'valid',
            text: 'Pasting a good token says Valid JWT and shows the result straight away',
            async run(t) {
                await decode(t, TOKEN);
                t.is('verdict', await badge(t), 'Valid JWT');
                t.has('result', await t.page.locator('#tab-json').innerText(), 'John Doe');
            }
        },
        {
            id: 'json-view',
            text: 'The JSON view shows the header and the payload, neatly indented',
            async run(t) {
                await decode(t, TOKEN);
                await view(t, 'JSON');
                const text = (await t.page.locator('#tab-json').innerText()).replace(/\r/g, '');
                t.has('header', text, HEADER);
                t.has('payload', text, PAYLOAD);
                t.ok('header comes first', text.indexOf(HEADER) < text.indexOf(PAYLOAD));
            }
        },
        {
            id: 'decoded-view',
            text: 'The Decoded view lists each claim with its plain-English name and value',
            async run(t) {
                await decode(t, TOKEN);
                const text = await view(t, 'Decoded');
                for (const row of ['alg Algorithm HS256', 'typ Type JWT', 'sub Subject 1234567890', 'name Name John Doe']) t.has('claims', text, row);
            }
        },
        {
            id: 'claim-names',
            text: 'Every standard claim is explained: issuer, audience, expiry, key ID and the rest',
            async run(t) {
                await decode(t, make(
                    { alg: 'RS256', kid: 'k1', jku: 'u1', x5u: 'u2', x5t: 'p1', cty: 'c1' },
                    { iss: 'i1', aud: 'a1', exp: 1, nbf: 2, jti: 'j1', email: 'e1', roles: 'r1', scope: 's1' }));
                const text = await view(t, 'Decoded');
                for (const row of ['kid Key ID k1', 'jku JWK Set URL u1', 'x5u X.509 URL u2', 'x5t X.509 Thumbprint p1', 'cty Content Type c1',
                    'iss Issuer i1', 'aud Audience a1', 'exp Expiration Time', 'nbf Not Before', 'jti JWT ID j1', 'email Email e1', 'roles Roles r1', 'scope Scope s1']) t.has('claims', text, row);
            }
        },
        {
            id: 'dates',
            text: 'Issued, not-before and expiry times are shown as UTC dates, with the original number beside them',
            async run(t) {
                await decode(t, make({ alg: 'HS256' }, { iat: 1516239022, nbf: 0, exp: 1735689600 }));
                const text = await view(t, 'Decoded');
                t.has('issued', text, 'iat Issued At 2018-01-18 01:30:22 UTC (1516239022)');
                t.has('not before', text, 'nbf Not Before 1970-01-01 00:00:00 UTC (0)');
                t.has('expires', text, 'exp Expiration Time 2025-01-01 00:00:00 UTC (1735689600)');
            }
        },
        {
            id: 'dates-odd',
            text: 'A time that is text, or too large to be a date, is shown as it is and breaks nothing',
            async run(t) {
                await decode(t, make({ alg: 'HS256' }, { exp: 'soon', iat: 99999999999999 }));
                const text = await view(t, 'Decoded');
                t.has('text time', text, 'exp Expiration Time soon');
                t.has('huge time', text, 'iat Issued At 99999999999999');
            }
        },
        {
            id: 'dates-fraction',
            text: 'A time with a fraction of a second is still shown as a UTC date',
            change: 'It was shown in a different format, without UTC, before',
            async run(t) {
                await decode(t, make({ alg: 'HS256' }, { iat: 1516239022.5 }));
                t.has('issued', await view(t, 'Decoded'), /2018-01-18 01:30:22(\.5\d*)? UTC/);
            }
        },
        {
            id: 'value-types',
            text: 'Lists, nested values, true and empty (null) values are shown in full',
            async run(t) {
                await decode(t, make({ alg: 'HS256' }, { aud: ['web', 'api'], address: { city: 'Oslo' }, admin: true, team: null, level: 3 }));
                const text = await view(t, 'Decoded');
                for (const row of ['aud Audience ["web","api"]', 'address {"city":"Oslo"}', 'admin true', 'team null', 'level 3']) t.has('claims', text, row);
            }
        },
        {
            id: 'claim-builtin-name',
            text: 'A custom claim named "constructor" shows only its name and value',
            change: 'It showed a stray piece of program code before',
            async run(t) {
                await decode(t, make({ alg: 'HS256' }, { constructor: 'acme' }));
                t.has('claims', await view(t, 'Decoded'), 'constructor acme');
            }
        },
        {
            id: 'encoded-view',
            text: 'The Encoded view shows the three raw parts of the token, labelled header, payload and signature',
            async run(t) {
                await decode(t, TOKEN);
                const text = (await view(t, 'Encoded')).replace(/ Copy\b/g, '');
                t.has('parts', text, new RegExp(`^header ${PARTS[0]} payload ${PARTS[1]} signature ${PARTS[2]}$`, 'i'));
            }
        },
        {
            id: 'one-view',
            text: 'Only the chosen view is on screen, and it stays chosen when another token is pasted',
            async run(t) {
                await decode(t, TOKEN);
                const shown = async () => {
                    const names = [];
                    for (const name of ['json', 'decoded', 'encoded']) if (await t.page.locator('#tab-' + name).isVisible()) names.push(name);
                    return names;
                };
                t.is('at first', await shown(), ['json']);
                await view(t, 'Encoded');
                t.is('after Encoded', await shown(), ['encoded']);
                await view(t, 'Decoded');
                await input(t).fill(make({ alg: 'none' }, { sub: 'second' }));
                t.is('after a new token', await shown(), ['decoded']);
                t.has('new token', await t.page.locator('#tab-decoded').innerText(), 'second');
            }
        },
        {
            id: 'unicode',
            text: 'Names with accents, other scripts and emoji decode correctly',
            async run(t) {
                await decode(t, make({ alg: 'HS256' }, { name: 'Zoë 東京 🎉', q: '>>>???' }));
                t.has('payload', await view(t, 'JSON'), '"name": "Zoë 東京 🎉"');
                t.has('claims', await view(t, 'Decoded'), 'name Name Zoë 東京 🎉');
            }
        },
        {
            id: 'code-is-text',
            text: 'Web page code inside a token is shown as text and never runs',
            async run(t) {
                const code = '<img src=x onerror="ran=1">'; // no dots, because a dot ends a part of the token
                await decode(t, make({ alg: 'HS256' }, { [code]: code }, code));
                t.has('claims', await view(t, 'Decoded'), `${code} ${code}`);
                t.has('signature', await view(t, 'Encoded'), code);
                await t.page.waitForTimeout(200);
                t.is('code ran', await t.page.evaluate(() => window.ran === 1), false);
            }
        },
        {
            id: 'spaces',
            text: 'Spaces and line breaks around a pasted token are ignored',
            async run(t) {
                await decode(t, `\n  ${TOKEN}  \n`);
                t.is('verdict', await badge(t), 'Valid JWT');
                t.has('signature', await view(t, 'Encoded'), PARTS[2]);
            }
        },
        {
            id: 'unsigned',
            text: 'An unsigned token, which ends in a dot, still decodes',
            async run(t) {
                await decode(t, make({ alg: 'none' }, { sub: 'nobody' }, ''));
                t.is('verdict', await badge(t), 'Valid JWT');
                t.has('claims', await view(t, 'Decoded'), 'sub Subject nobody');
            }
        },
        {
            id: 'invalid',
            text: 'Text that is not a token says Invalid JWT and shows no result: wrong number of parts, bad encoding, or not JSON',
            async run(t) {
                await t.open();
                for (const [what, bad] of [['plain text', 'hello'], ['two parts', PARTS.slice(0, 2).join('.')], ['four parts', TOKEN + '.x'],
                    ['bad encoding', `${PARTS[0]}.!!!.${PARTS[2]}`], ['not JSON', make('hi', { a: 1 })]]) {
                    await input(t).fill(TOKEN);
                    await input(t).fill(bad);
                    t.is(what, await badge(t), 'Invalid JWT');
                    t.is(what + ' shows a result', await t.page.locator('#tab-json').isVisible(), false);
                }
                await input(t).fill(TOKEN);
                t.is('after fixing', await badge(t), 'Valid JWT');
            }
        },
        {
            id: 'invalid-not-claims',
            text: 'A token whose payload is not a set of claims, such as null, says Invalid JWT',
            change: 'It said Valid JWT and the page hit a script error before',
            async run(t) {
                await t.open();
                for (const payload of [null, 5, [1]]) {
                    await input(t).fill(make({ alg: 'HS256' }, payload));
                    t.is(`payload ${JSON.stringify(payload)}`, await badge(t), 'Invalid JWT');
                }
            }
        },
        {
            id: 'emptied',
            text: 'Deleting the token removes the verdict and the result',
            async run(t) {
                await decode(t, TOKEN);
                await input(t).fill('');
                t.is('verdict', await badge(t), '');
                t.is('result shown', await t.page.locator('#tab-json').isVisible(), false);
            }
        },
        {
            id: 'copy',
            text: 'Each part has a Copy button: header and payload in JSON, and all three raw parts in Encoded',
            change: 'There were no Copy buttons before',
            async run(t) {
                await decode(t, TOKEN);
                for (const [name, parts] of [['JSON', [HEADER, PAYLOAD]], ['Encoded', PARTS]]) {
                    await view(t, name);
                    const copies = t.page.locator('#tab-' + name.toLowerCase()).getByRole('button', { name: /copy/i });
                    for (const [i, part] of parts.entries()) {
                        await copies.nth(i).click();
                        await t.until(async () => await t.clipboard() === part, `${name} part ${i + 1} on the clipboard`);
                        t.is(`${name} part ${i + 1}`, await t.clipboard(), part);
                    }
                }
                t.is('message', await t.status(), 'Copied to clipboard');
            }
        },
        {
            id: 'copy-fails',
            text: 'If the browser refuses the clipboard, Copy says it failed',
            change: 'There were no Copy buttons before',
            async run(t) {
                await decode(t, TOKEN);
                await t.refuseClipboard();
                await t.page.locator('#tab-json').getByRole('button', { name: /copy/i }).first().click();
                await says(t, /failed/);
                t.is('message', await t.status(), 'Copy failed — select and copy manually');
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same token, and only then puts it in the address',
            async run(t) {
                await decode(t, TOKEN);
                const link = await t.share();
                t.is('token in the link', new URL(link).searchParams.get('jwt'), TOKEN);
                t.is('token in the address', t.params().get('jwt'), TOKEN);
                await t.visit(link);
                t.is('token from the link', await input(t).inputValue(), TOKEN);
                t.is('verdict', await badge(t), 'Valid JWT');
            }
        },
        {
            id: 'share-warns',
            text: 'After Share, a message warns that the link contains the token',
            change: 'Share gave no warning before',
            async run(t) {
                await decode(t, TOKEN);
                await t.share();
                await says(t, /token/i);
                t.has('message', await t.status(), /(link|url)/i);
                t.has('message', await t.status(), /(contain|include|hold|carr)\w* (the|this|your) (whole |full )?token/i);
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share says to copy the link from the address bar',
            async run(t) {
                await decode(t, TOKEN);
                await t.refuseClipboard();
                await t.page.getByRole('button', { name: 'Share URL' }).click();
                await says(t, /URL updated/);
                t.is('address', t.params().get('jwt'), TOKEN);
            }
        },
        {
            id: 'share-empty',
            text: 'Sharing with no token says there is nothing to share',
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
            text: 'A token too long for a link is refused with a message, and stays out of the address',
            async run(t) {
                await decode(t, make({ alg: 'HS256' }, { long: 'x'.repeat(2000) }));
                await t.page.getByRole('button', { name: 'Share URL' }).click();
                await says(t, /too l(ong|arge)/);
                t.is('address', new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'share-long-cleared',
            text: 'The message about a token too long to share goes away once the token is changed',
            async run(t) {
                await decode(t, make({ alg: 'HS256' }, { long: 'x'.repeat(2000) }));
                await t.page.getByRole('button', { name: 'Share URL' }).click();
                await says(t, /too l(ong|arge)/);
                await input(t).fill(TOKEN);
                t.is('message', await t.status(), '');
            }
        },
        {
            id: 'share-then-edit',
            text: 'After Share or an opened link, changing or deleting the token takes the old one out of the address',
            change: 'The shared token used to stay in the address',
            async run(t) {
                const address = () => new URL(t.page.url()).search;
                await decode(t, TOKEN);
                const link = await t.share();
                await input(t).fill(make({ alg: 'HS256' }, { sub: 'someone-else' }));
                await t.until(() => address() === '', 'the shared token to leave the address');
                await t.visit(link);
                await input(t).fill('');
                await t.until(() => address() === '', 'the opened token to leave the address');
                t.is('address', address(), '');
            }
        },
        {
            id: 'share-at-once',
            text: 'Pressing Share straight after typing keeps the token in the address',
            async run(t) {
                await decode(t, TOKEN);
                await t.share();
                await t.page.waitForTimeout(700); // longer than the pause before an edit is dealt with
                t.is('address', t.params().get('jwt'), TOKEN);
            }
        },
        {
            id: 'old-link',
            text: 'An old bookmark opens, even one longer than the new link limit',
            async run(t) {
                const long = make({ alg: 'HS256' }, { note: 'x'.repeat(1300) }); // today's limit is 2,000 characters
                await t.open('jwt=' + encodeURIComponent(long));
                t.ok(`the link holds ${long.length} characters`, long.length > 1500 && long.length <= 2000);
                t.is('token', await input(t).inputValue(), long);
                t.is('verdict', await badge(t), 'Valid JWT');
            }
        },
        {
            id: 'bad-link',
            text: 'A damaged link does not break the page: it says Invalid JWT and a good token still decodes',
            async run(t) {
                await t.open('jwt=%E0%A4%A.nope');
                t.is('verdict', await badge(t), 'Invalid JWT');
                await input(t).fill(TOKEN);
                t.is('verdict on a good token', await badge(t), 'Valid JWT');
            }
        },
        {
            id: 'not-in-address',
            text: 'Typing or pasting a token never puts it in the address',
            async run(t) {
                await decode(t, TOKEN);
                await t.page.waitForTimeout(700); // longer than the pause before other tools update the address
                t.is('verdict', await badge(t), 'Valid JWT');
                t.is('address', new URL(t.page.url()).search + new URL(t.page.url()).hash, '');
            }
        },
        {
            id: 'not-saved',
            text: 'A token is never saved in the browser, whether pasted, shared or opened from a link',
            change: 'Tokens used to be saved and come back on the next visit',
            async run(t) {
                await decode(t, TOKEN);
                await view(t, 'Encoded');
                await t.page.waitForTimeout(700);
                t.is('saved after pasting', (await kept(t)).includes(PARTS[1]), false);
                const link = await t.share();
                await t.open('', 'index');
                t.is('saved after sharing and leaving', (await kept(t)).includes(PARTS[1]), false);
                await t.visit(link);
                await t.page.waitForTimeout(700);
                t.is('saved after opening a link', (await kept(t)).includes(PARTS[1]), false);
                await t.open();
                t.ok('the token is gone on the next visit', await input(t).inputValue() !== TOKEN);
            }
        },
        {
            id: 'old-token-removed',
            text: 'A token saved by the old version is deleted from the browser on the next visit, and not shown',
            change: 'The old version kept the last token in the browser',
            async run(t) {
                await t.page.goto(t.base + '/robots.txt');
                await t.page.evaluate(token => localStorage.setItem('jwt-decoder-state', token), TOKEN);
                await t.open();
                await t.until(async () => !(await kept(t)).includes(PARTS[1]), 'the old token to be deleted');
                t.ok('the old token is deleted', true);
                t.ok('the old token is not shown', await input(t).inputValue() !== TOKEN);
            }
        },
        {
            id: 'old-token-removed-by-link',
            text: 'The old saved token is also deleted when the visit starts from a shared link',
            change: 'The old version kept the last token in the browser',
            async run(t) {
                await t.page.goto(t.base + '/robots.txt');
                await t.page.evaluate(token => localStorage.setItem('jwt-decoder-state', token), TOKEN);
                await t.open({ jwt: make({ alg: 'none' }, { sub: 'from-link' }) });
                await t.until(async () => !(await kept(t)).includes(PARTS[1]), 'the old token to be deleted');
                t.has('payload from the link', await t.page.locator('#tab-json').innerText(), 'from-link');
            }
        },
        {
            id: 'clear',
            text: 'Clear empties the token, the result and the address, and nothing comes back on reopening',
            async run(t) {
                await t.open({ jwt: TOKEN });
                await t.page.getByRole('button', { name: 'Clear', exact: true }).click();
                t.is('token', await input(t).inputValue(), '');
                t.is('verdict', await badge(t), '');
                t.is('result shown', await t.page.locator('#tab-json').isVisible(), false);
                t.is('address', new URL(t.page.url()).search, '');
                t.is('token kept in the browser', (await kept(t)).includes(PARTS[1]), false);
                await t.open();
                t.ok('the token is gone after reopening', await input(t).inputValue() !== TOKEN);
            }
        },
        {
            id: 'long-fits',
            text: 'Long claim values and raw parts wrap or scroll in place, without making the page scroll sideways',
            async run(t) {
                await decode(t, make({ alg: 'HS256' }, { scope: 'x'.repeat(400), a_very_long_custom_claim_name_from_a_provider: 'y' }, 'z'.repeat(400)));
                for (const name of ['JSON', 'Decoded', 'Encoded']) {
                    await view(t, name);
                    const wide = await t.page.evaluate(() => document.documentElement.scrollWidth);
                    t.ok(`${name} is ${wide}px wide`, wide <= t.page.viewportSize().width);
                }
            }
        }
    ]
};
