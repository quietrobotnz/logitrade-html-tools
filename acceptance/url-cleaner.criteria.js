// ABOUTME: Acceptance criteria for URL Cleaner, runnable against the tool before and after the refresh.
// ABOUTME: Covers each family of tracking tags, the switches for them, sharing, saving and Clear.

const FAMILIES = ['UTM', 'Google', 'Social', 'Email', 'Other'];

const input = t => t.page.locator('#input');
const family = (t, name) => t.page.getByRole('checkbox', { name: new RegExp('^' + name) });
const button = (t, name) => t.page.getByRole('button', { name, exact: true });
const cleaned = t => t.page.locator('#output').evaluate(el => 'value' in el ? el.value : el.textContent);
const removed = t => t.page.locator('#removed > *').allInnerTexts();
const count = t => t.page.locator('#removed-count').innerText();
const ticked = async t => {
    const states = await Promise.all(FAMILIES.map(name => family(t, name).isChecked()));
    return FAMILIES.filter((name, i) => states[i]);
};

// One tag from every family, and one parameter to keep.
const MIXED = 'https://shop.example/p?utm_source=a&gclid=b&fbclid=c&mc_cid=d&msclkid=e&id=7';

// Checks what is left of a link, and what was taken out of it.
async function cleans(t, link, left, taken) {
    await input(t).fill(link);
    t.is('cleaned', await cleaned(t), left);
    t.is('removed', await removed(t), taken);
}

module.exports = {
    criteria: [
        {
            id: 'sample',
            text: 'A first visit shows a sample link, already cleaned, with its five tracking tags listed',
            async run(t) {
                await t.open();
                t.has('sample', await input(t).inputValue(), 'utm_source=');
                t.is('cleaned', await cleaned(t), 'https://example.com/pricing?plan=pro');
                t.is('removed', await removed(t), ['utm_source=newsletter', 'utm_medium=email', 'utm_campaign=summer-sale', 'gclid=AbC123', 'fbclid=IGwAz']);
                t.is('count', await count(t), '(5)');
                t.is('families ticked', await ticked(t), FAMILIES);
            }
        },
        {
            id: 'live',
            text: 'The result follows each keystroke, with no button to press',
            async run(t) {
                await t.open();
                await input(t).fill('');
                await input(t).pressSequentially('https://a.example/?x=1&gclid=2');
                t.is('cleaned', await cleaned(t), 'https://a.example/?x=1');
                t.is('removed', await removed(t), ['gclid=2']);
            }
        },
        {
            id: 'paste',
            text: 'A pasted link is cleaned at once, ignoring spaces around it',
            async run(t) {
                await t.open();
                await input(t).fill('');
                await t.page.keyboard.insertText('  https://a.example/?utm_id=1&x=2  '); // arrives in one go, as a paste does
                await t.until(async () => await cleaned(t) !== '', 'the result');
                t.is('cleaned', await cleaned(t), 'https://a.example/?x=2');
            }
        },
        {
            id: 'utm',
            text: 'Everything starting with utm_ is removed, including tags nobody has listed',
            async run(t) {
                await t.open();
                await cleans(t, 'https://a.example/?utm_source=1&utm_medium=2&utm_campaign=3&utm_term=4&utm_content=5&utm_id=6&utm_made_up=7&utmost=8',
                    'https://a.example/?utmost=8',
                    ['utm_source=1', 'utm_medium=2', 'utm_campaign=3', 'utm_term=4', 'utm_content=5', 'utm_id=6', 'utm_made_up=7']);
            }
        },
        {
            id: 'google',
            text: 'Google click tags are removed: gclid, gclsrc, gbraid and dclid',
            async run(t) {
                await t.open();
                await cleans(t, 'https://a.example/?gclid=1&gclsrc=2&gbraid=3&dclid=4&gclidx=5', 'https://a.example/?gclidx=5', ['gclid=1', 'gclsrc=2', 'gbraid=3', 'dclid=4']);
            }
        },
        {
            id: 'social',
            text: 'Social click tags are removed: fbclid, twclid, igsh, igshid and yclid',
            async run(t) {
                await t.open();
                await cleans(t, 'https://a.example/?fbclid=1&twclid=2&igsh=3&igshid=4&yclid=5&v=6', 'https://a.example/?v=6', ['fbclid=1', 'twclid=2', 'igsh=3', 'igshid=4', 'yclid=5']);
            }
        },
        {
            id: 'email',
            text: 'Email click tags are removed: mc_cid and mc_eid',
            async run(t) {
                await t.open();
                await cleans(t, 'https://a.example/?mc_cid=1&mc_eid=2&mc_other=3', 'https://a.example/?mc_other=3', ['mc_cid=1', 'mc_eid=2']);
            }
        },
        {
            id: 'other',
            text: 'Other click tags are removed: msclkid and the pk_ tags for source, medium, campaign, keyword and content',
            async run(t) {
                await t.open();
                await cleans(t, 'https://a.example/?msclkid=1&pk_source=2&pk_medium=3&pk_campaign=4&pk_keyword=5&pk_content=6&pkg=7', 'https://a.example/?pkg=7',
                    ['msclkid=1', 'pk_source=2', 'pk_medium=3', 'pk_campaign=4', 'pk_keyword=5', 'pk_content=6']);
            }
        },
        {
            id: 'other-prefix',
            text: 'Every tag starting with pk_ is removed, as the label "pk_*" promises',
            change: 'pk_kwd, pk_cid and others were left in before, despite the label',
            async run(t) {
                await t.open();
                await cleans(t, 'https://a.example/?pk_kwd=1&pk_cid=2&x=3', 'https://a.example/?x=3', ['pk_kwd=1', 'pk_cid=2']);
            }
        },
        {
            id: 'switches',
            text: 'Unticking a family keeps its tags in the link, and ticking it again removes them',
            async run(t) {
                await t.open();
                await input(t).fill(MIXED);
                t.is('all ticked', await cleaned(t), 'https://shop.example/p?id=7');
                const kept = { UTM: 'utm_source=a', Google: 'gclid=b', Social: 'fbclid=c', Email: 'mc_cid=d', Other: 'msclkid=e' };
                for (const name of FAMILIES) {
                    await family(t, name).uncheck();
                    t.is(`without ${name}`, await cleaned(t), `https://shop.example/p?${kept[name]}&id=7`);
                    t.is('count', await count(t), '(4)');
                    await family(t, name).check();
                }
                t.is('all ticked again', await cleaned(t), 'https://shop.example/p?id=7');
            }
        },
        {
            id: 'kept-exactly',
            text: 'Everything else in the link stays exactly as it was: order, repeats, empty values, encoding and capitals',
            async run(t) {
                await t.open();
                await cleans(t, 'HTTPS://User@A.example:8080/Some%20Path;v=1/?b=2&utm_source=x&a=1&b=3&q=caf%C3%A9+100%25&flag&empty=&eq=a=b#Part-2',
                    'HTTPS://User@A.example:8080/Some%20Path;v=1/?b=2&a=1&b=3&q=caf%C3%A9+100%25&flag&empty=&eq=a=b#Part-2', ['utm_source=x']);
            }
        },
        {
            id: 'only-tags',
            text: 'When every parameter is a tracking tag, the question mark goes too and the part after # stays',
            async run(t) {
                await t.open();
                await cleans(t, 'https://a.example/page?utm_source=x&gclid=y', 'https://a.example/page', ['utm_source=x', 'gclid=y']);
                await cleans(t, 'https://a.example/page?utm_source=x#top', 'https://a.example/page#top', ['utm_source=x']);
            }
        },
        {
            id: 'capitals',
            text: 'Tags are recognised in capitals and when percent-encoded',
            async run(t) {
                await t.open();
                await cleans(t, 'https://a.example/?UTM_Source=1&GCLID=2&utm%5Fmedium=3&x=4', 'https://a.example/?x=4', ['UTM_Source=1', 'GCLID=2', 'utm%5Fmedium=3']);
            }
        },
        {
            id: 'values-untouched',
            text: 'A tracking word in a value, in the path or after # is left alone',
            async run(t) {
                await t.open();
                const link = 'https://a.example/utm_source=1/gclid?next=utm_source&ref=fbclid#gclid=5';
                await cleans(t, link, link, ['No tracking parameters found']);
                t.is('count', await count(t), '(0)');
            }
        },
        {
            id: 'odd-input',
            text: 'Text that is not a proper web address, or holds broken encoding, is still handled',
            async run(t) {
                await t.open();
                await cleans(t, 'a.example/x?utm_source=1&y=2', 'a.example/x?y=2', ['utm_source=1']);
                await cleans(t, '/relative?&&%E0%A4%A=1&gclid&y=2', '/relative?%E0%A4%A=1&y=2', ['gclid']);
                await cleans(t, 'just words', 'just words', ['No tracking parameters found']);
            }
        },
        {
            id: 'empty',
            text: 'An empty box shows no result, no tags and no count',
            async run(t) {
                await t.open();
                await input(t).fill('');
                t.is('cleaned', await cleaned(t), '');
                t.is('removed', await removed(t), []);
                t.is('count', await count(t), '');
            }
        },
        {
            id: 'safe',
            text: 'HTML in a link is shown as plain text and never runs',
            async run(t) {
                await t.open();
                await input(t).fill('https://a.example/<img src=x onerror=window.hacked=1>?utm_source=<img src=x onerror=window.hacked=1>');
                t.is('removed', await removed(t), ['utm_source=<img src=x onerror=window.hacked=1>']);
                await t.page.waitForTimeout(200);
                t.is('script ran', await t.page.evaluate(() => Boolean(window.hacked)), false);
            }
        },
        {
            id: 'enter',
            text: 'Pressing Enter in the box does nothing unexpected: the link and the result stay',
            async run(t) {
                await t.open();
                await input(t).fill(MIXED);
                await input(t).press('Enter');
                await t.page.waitForTimeout(200);
                t.is('link', await input(t).inputValue(), MIXED);
                t.is('cleaned', await cleaned(t), 'https://shop.example/p?id=7');
            }
        },
        {
            id: 'copy',
            text: 'Copy puts the cleaned link on the clipboard and says so',
            async run(t) {
                await t.open();
                await input(t).fill(MIXED);
                await button(t, 'Copy').click();
                await t.until(async () => await t.status() === 'Copied to clipboard', 'the message');
                t.is('clipboard', await t.clipboard(), 'https://shop.example/p?id=7');
            }
        },
        {
            id: 'copy-empty',
            text: 'Copy with nothing to copy says so and leaves the clipboard alone',
            async run(t) {
                await t.open();
                await t.page.evaluate(() => navigator.clipboard.writeText('mine'));
                await input(t).fill('');
                await button(t, 'Copy').click();
                t.is('message', await t.status(), 'Nothing to copy');
                t.is('clipboard', await t.clipboard(), 'mine');
            }
        },
        {
            id: 'copy-fails',
            text: 'If the browser refuses the clipboard, Copy says it failed',
            async run(t) {
                await t.open();
                await t.refuseClipboard();
                await button(t, 'Copy').click();
                await t.until(async () => /failed/.test(await t.status()), 'the message');
                t.is('message', await t.status(), 'Copy failed — select and copy manually');
            }
        },
        {
            id: 'message-clears',
            text: 'A success message goes away by itself after about three seconds',
            async run(t) {
                await t.open();
                await button(t, 'Copy').click();
                await t.until(async () => await t.status() === 'Copied to clipboard', 'the message');
                await t.page.waitForTimeout(1500);
                t.is('after 1.5 seconds', await t.status(), 'Copied to clipboard');
                await t.until(async () => await t.status() === '', 'the message to clear');
            }
        },
        {
            id: 'link-old',
            text: 'An old link restores the address and the chosen families',
            async run(t) {
                await t.open('input=https%3A%2F%2Fshop.example%2Fp%3Futm_source%3Da%26gclid%3Db%26q%3D100%2525%2Boff%26id%3D7&fam=utm%2Cemail');
                t.is('link', await input(t).inputValue(), 'https://shop.example/p?utm_source=a&gclid=b&q=100%25+off&id=7');
                t.is('families ticked', await ticked(t), ['UTM', 'Email']);
                t.is('cleaned', await cleaned(t), 'https://shop.example/p?gclid=b&q=100%25+off&id=7');
                t.is('message', await t.status(), 'Loaded from URL');
            }
        },
        {
            id: 'link-no-families',
            text: 'A link without families in it has all five ticked',
            async run(t) {
                await t.open({ input: MIXED });
                t.is('families ticked', await ticked(t), FAMILIES);
                t.is('cleaned', await cleaned(t), 'https://shop.example/p?id=7');
            }
        },
        {
            id: 'link-none-ticked',
            text: 'An old link made with every family unticked opens with every family unticked',
            async run(t) {
                await t.open(new URLSearchParams({ input: MIXED, fam: '' }).toString());
                t.is('families ticked', await ticked(t), []);
                t.is('cleaned', await cleaned(t), MIXED);
            }
        },
        {
            id: 'link-families-win',
            text: 'A link without families has all five ticked even if you had unticked some yourself',
            change: 'Your own saved choice changed what a shared link showed before, which was a fault',
            async run(t) {
                await t.open();
                await input(t).fill('https://mine.example/?utm_source=1');
                await family(t, 'UTM').uncheck();
                await t.open('', 'index');
                await t.open({ input: MIXED });
                t.is('families ticked', await ticked(t), FAMILIES);
                t.is('cleaned', await cleaned(t), 'https://shop.example/p?id=7');
            }
        },
        {
            id: 'link-some-unknown',
            text: 'Unknown families in a link are ignored and the known ones are used',
            async run(t) {
                await t.open({ input: MIXED, fam: 'google, bogus,social' });
                t.is('families ticked', await ticked(t), ['Google', 'Social']);
            }
        },
        {
            id: 'link-all-unknown',
            text: 'A link with only unknown families falls back to all five',
            change: 'All five were switched off before',
            async run(t) {
                await t.open({ input: MIXED, fam: 'bogus' });
                t.is('families ticked', await ticked(t), FAMILIES);
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same address and families for someone else',
            async run(t) {
                await t.open();
                const link = 'https://shop.example/p?utm_source=a&gclid=b&q=100%25+a%26b&id=7#x';
                await input(t).fill(link);
                await family(t, 'Google').uncheck();
                const shared = await t.share();
                t.is('message', await t.status(), 'URL copied to clipboard');
                t.is('address bar', t.page.url(), shared);
                await t.visit(shared);
                t.is('link', await input(t).inputValue(), link);
                t.is('families ticked', await ticked(t), ['UTM', 'Social', 'Email', 'Other']);
                t.is('cleaned', await cleaned(t), 'https://shop.example/p?gclid=b&q=100%25+a%26b&id=7#x');
            }
        },
        {
            id: 'share-none-ticked',
            text: 'A link shared with every family unticked opens with every family unticked',
            async run(t) {
                await t.open();
                await input(t).fill(MIXED);
                for (const name of FAMILIES) await family(t, name).uncheck();
                t.is('cleaned', await cleaned(t), MIXED);
                await t.visit(await t.share());
                t.is('families ticked', await ticked(t), []);
                t.is('cleaned from the link', await cleaned(t), MIXED);
            }
        },
        {
            id: 'share-empty',
            text: 'Sharing with an empty box says there is nothing to share',
            async run(t) {
                await t.open();
                await input(t).fill('');
                await button(t, 'Share URL').click();
                t.is('message', await t.status(), 'Nothing to share');
                t.is('address', new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share URL puts the link in the address bar and says to copy it from there',
            async run(t) {
                await t.open();
                await input(t).fill(MIXED);
                await t.refuseClipboard();
                await button(t, 'Share URL').click();
                await t.until(async () => /^URL updated/.test(await t.status()), 'the message');
                t.is('message', await t.status(), 'URL updated — copy from address bar');
                t.is('address', t.params().get('input'), MIXED);
            }
        },
        {
            id: 'share-long',
            text: 'A link too long to share is still cleaned and saved, but Share URL refuses it with a message',
            async run(t) {
                await t.open();
                const long = 'https://a.example/?utm_source=1&x=' + 'y'.repeat(1600);
                await input(t).fill(long);
                t.is('cleaned', await cleaned(t), long.replace('utm_source=1&', ''));
                await button(t, 'Share URL').click();
                t.is('message', await t.status(), 'URL too long to share');
                await t.page.waitForTimeout(400); // the address may follow the box after a pause
                t.is('address', new URL(t.page.url()).search, '');
                await t.open('', 'index');
                await t.open();
                t.is('link after reopening', await input(t).inputValue(), long);
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows the link and the families, so a bookmark holds what is on screen',
            change: 'The address changed only on Share before',
            async run(t) {
                await t.open();
                await input(t).fill(MIXED);
                await t.until(() => t.params().get('input') === MIXED, 'the link in the address');
                await family(t, 'UTM').uncheck();
                await t.until(() => t.params().get('fam') === 'google,social,email,other', 'the families in the address');
                await t.visit(t.page.url());
                t.is('cleaned from the bookmark', await cleaned(t), 'https://shop.example/p?utm_source=a&id=7');
            }
        },
        {
            id: 'saved',
            text: 'The link and the families are still there after closing and reopening the page',
            async run(t) {
                await t.open();
                await input(t).fill(MIXED);
                await family(t, 'Email').uncheck();
                await t.open('', 'index');
                await t.open();
                t.is('link', await input(t).inputValue(), MIXED);
                t.is('families ticked', await ticked(t), ['UTM', 'Google', 'Social', 'Other']);
                t.is('cleaned', await cleaned(t), 'https://shop.example/p?mc_cid=d&id=7');
            }
        },
        {
            id: 'saved-old',
            text: 'Work saved before the refresh still loads, with its families',
            async run(t) {
                await t.open('', 'index');
                await t.page.evaluate(link => localStorage.setItem('url-cleaner-state', JSON.stringify({ input: link, families: ['utm', 'other'] })), MIXED);
                await t.open();
                t.is('link', await input(t).inputValue(), MIXED);
                t.is('families ticked', await ticked(t), ['UTM', 'Other']);
            }
        },
        {
            id: 'saved-damaged',
            text: 'Damaged saved work is ignored and the sample is shown',
            async run(t) {
                for (const damaged of ['{oops', 'null', '{"input":5,"families":"utm"}']) {
                    await t.open('', 'index');
                    await t.page.evaluate(text => localStorage.setItem('url-cleaner-state', text), damaged);
                    await t.open();
                    t.is('cleaned', await cleaned(t), 'https://example.com/pricing?plan=pro');
                    t.is('families ticked', await ticked(t), FAMILIES);
                }
            }
        },
        {
            id: 'link-wins',
            text: 'A link wins over saved work',
            async run(t) {
                await t.open();
                await input(t).fill('https://mine.example/');
                await t.open('', 'index');
                await t.open({ input: MIXED });
                t.is('link', await input(t).inputValue(), MIXED);
            }
        },
        {
            id: 'clear',
            text: 'Clear empties the link, the result, the address and the saved work, and ticks every family again',
            async run(t) {
                await t.open({ input: MIXED, fam: 'utm' });
                await button(t, 'Clear').click();
                t.is('message', await t.status(), 'Cleared');
                t.is('link', await input(t).inputValue(), '');
                t.is('cleaned', await cleaned(t), '');
                t.is('removed', await removed(t), []);
                t.is('families ticked', await ticked(t), FAMILIES);
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
            }
        },
        {
            id: 'long-fits',
            text: 'A long link and its long tags wrap instead of widening the page',
            async run(t) {
                await t.open();
                await input(t).fill('https://a.example/' + 'path'.repeat(80) + '?utm_source=' + 'tag'.repeat(80));
                const sizes = await t.page.evaluate(() => ['output', 'removed'].map(id => document.getElementById(id)).map(el => el.scrollWidth <= el.clientWidth + 1 || /auto|scroll/.test(getComputedStyle(el).overflowX)));
                t.is('result and tags fit', sizes, [true, true]);
                t.ok('page does not scroll sideways', await t.page.evaluate(() => document.documentElement.scrollWidth) <= t.page.viewportSize().width);
            }
        }
    ]
};
