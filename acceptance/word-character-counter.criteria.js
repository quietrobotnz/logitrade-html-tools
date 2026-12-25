// ABOUTME: Acceptance criteria for Word & Character Counter, runnable before and after the refresh.
// ABOUTME: Counts are read from the "N words · N characters" line that each section shows.

const boxes = t => t.page.locator('#sections textarea');
const texts = t => boxes(t).evaluateAll(all => all.map(box => box.value));
const newlines = t => t.page.locator('#includeNewlines');
const toggleNewlines = t => t.page.getByText('Include newlines in character count', { exact: true }).click();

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

// [words, characters] for each section.
const counts = t => t.page.locator('#sections > *').evaluateAll(all => all.map(section => {
    const line = /(\d+)\s+words?\s*·\s*(\d+)\s+characters?/.exec(section.innerText);
    return line ? [Number(line[1]), Number(line[2])] : section.innerText;
}));

async function counted(t, text, words, characters) {
    await boxes(t).first().fill(text);
    await settles(t, `words and characters in ${JSON.stringify(text)}`, async () => (await counts(t))[0], [words, characters]);
}

// The link for a list of sections, in the form the tool has always written.
const link = sections => 'sections=' + encodeURIComponent(JSON.stringify(sections));
const inAddress = t => JSON.parse(t.params().get('sections') || 'null');

async function pressIn(t, section, name) {
    const button = t.page.locator('#sections > *').nth(section).getByRole('button', { name });
    await (t.mobile ? button.tap() : button.click());
}

module.exports = {
    criteria: [
        {
            id: 'first-visit',
            text: 'A first visit shows one section, with counts that match its text',
            async run(t) {
                await t.open();
                const all = await texts(t);
                t.is('sections', all.length, 1);
                const text = all[0];
                const words = (text.match(/\S+/g) || []).length;
                t.is('words and characters', await counts(t), [[words, [...new Intl.Segmenter().segment(text.replace(/\n/g, ''))].length]]);
            }
        },
        {
            id: 'words',
            text: 'Words are counted between spaces and line breaks, however many there are',
            async run(t) {
                await t.open();
                await counted(t, 'one', 1, 3);
                await counted(t, '  two   words  ', 2, 15);
                await counted(t, "Don't stop, it's well-known.", 4, 28);
                await counted(t, 'tab\tand\nnew line', 4, 15);
            }
        },
        {
            id: 'live',
            text: 'The counts update with every key press',
            async run(t) {
                await t.open();
                await boxes(t).first().fill('');
                await boxes(t).first().pressSequentially('hi yo');
                await settles(t, 'counts', () => counts(t), [[2, 5]]);
                await t.page.keyboard.press('Backspace');
                await settles(t, 'counts after Backspace', () => counts(t), [[2, 4]]);
            }
        },
        {
            id: 'blank',
            text: 'Empty text counts as nothing, and spaces alone count as characters but not words',
            async run(t) {
                await t.open();
                await counted(t, 'x', 1, 1);
                await counted(t, '', 0, 0);
                await counted(t, '   ', 0, 3);
            }
        },
        {
            id: 'emoji',
            text: 'An emoji or accented letter counts as one character, as a person would count it',
            async run(t) {
                await t.open();
                await counted(t, '😀', 1, 1);
                await counted(t, '👨‍👩‍👧 🇳🇿', 2, 3);
                await counted(t, 'cafe\u0301', 1, 4); // e followed by a separate accent
            }
        },
        {
            id: 'newlines',
            text: 'Line breaks are left out of the character count until "Include newlines" is on, in every section',
            async run(t) {
                await t.open(link(['a\nb\n\nc', 'd\ne']));
                t.is('option at first', await newlines(t).isChecked(), false);
                await settles(t, 'counts without line breaks', () => counts(t), [[3, 3], [2, 2]]);
                await toggleNewlines(t);
                await settles(t, 'counts with line breaks', () => counts(t), [[3, 6], [2, 3]]);
                await toggleNewlines(t);
                await settles(t, 'counts without again', () => counts(t), [[3, 3], [2, 2]]);
            }
        },
        {
            id: 'newlines-typed',
            text: 'With "Include newlines" on, text typed afterwards counts its line breaks too',
            async run(t) {
                await t.open();
                await toggleNewlines(t);
                await counted(t, 'a\nb', 2, 3);
            }
        },
        {
            id: 'newlines-kept',
            text: '"Include newlines" is kept in a shared link and after reopening the page',
            change: 'The option was forgotten before',
            async run(t) {
                await t.open();
                await boxes(t).first().fill('a\nb');
                await toggleNewlines(t);
                const shared = await t.share();
                await t.open('', 'index');
                await t.open();
                t.is('option after reopening', await newlines(t).isChecked(), true);
                t.is('counts after reopening', await counts(t), [[2, 3]]);
                await t.visit(shared);
                t.is('option from the link', await newlines(t).isChecked(), true);
                t.is('counts from the link', await counts(t), [[2, 3]]);
            }
        },
        {
            id: 'add',
            text: 'Add Section adds an empty section at the end, puts the cursor in it, and counts it separately',
            async run(t) {
                await t.open();
                await boxes(t).first().fill('one two');
                await press(t, 'Add Section');
                await settles(t, 'sections', () => texts(t), ['one two', '']);
                t.is('counts', await counts(t), [[2, 7], [0, 0]]);
                await t.page.keyboard.type('next');
                await settles(t, 'sections after typing', () => texts(t), ['one two', 'next']);
                await settles(t, 'counts after typing', () => counts(t), [[2, 7], [1, 4]]);
            }
        },
        {
            id: 'remove',
            text: 'Remove takes away that section only, and the address follows',
            async run(t) {
                await t.open(link(['first', 'second one', 'third']));
                await pressIn(t, 1, 'Remove');
                await settles(t, 'sections', () => texts(t), ['first', 'third']);
                await settles(t, 'address', () => inAddress(t), ['first', 'third']);
            }
        },
        {
            id: 'remove-last',
            text: 'Remove on the only section empties it instead, so there is always one',
            async run(t) {
                await t.open(link(['only one']));
                await pressIn(t, 0, 'Remove');
                await settles(t, 'sections', () => texts(t), ['']);
                t.is('counts', await counts(t), [[0, 0]]);
                await settles(t, 'address', () => new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'copy',
            text: 'Copy puts the text of its own section on the clipboard and says so',
            async run(t) {
                await t.open(link(['first', 'second\nline 😀']));
                await pressIn(t, 1, /^Copy/);
                await t.until(async () => await t.page.getByText('Copied!', { exact: true }).count() || /^Copied/.test(await t.status()), 'a sign that it was copied');
                t.is('clipboard', await t.clipboard(), 'second\nline 😀');
            }
        },
        {
            id: 'copy-fails',
            text: 'If the browser refuses the clipboard, Copy says it failed',
            async run(t) {
                await t.open(link(['text']));
                await t.refuseClipboard();
                await pressIn(t, 0, /^Copy/);
                await message(t, t.refreshed ? /^Copy failed — select and copy manually$/ : /failed/i);
            }
        },
        {
            id: 'copy-empty',
            text: 'Copy on an empty section says there is nothing to copy, and leaves the clipboard alone',
            change: 'Copy wiped the clipboard and claimed success before',
            async run(t) {
                await t.open();
                await boxes(t).first().fill('');
                await t.page.evaluate(() => navigator.clipboard.writeText('precious'));
                await pressIn(t, 0, /^Copy/);
                await message(t, /^Nothing to copy$/);
                t.is('clipboard', await t.clipboard(), 'precious');
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same sections, in order and counted, for someone else',
            async run(t) {
                await t.open(link(['a & b + c', 'x']));
                await boxes(t).nth(1).fill('"quoted"\né 😀');
                const shared = await t.share();
                await message(t, /URL copied to clipboard/);
                await t.visit(shared);
                await settles(t, 'sections from the link', () => texts(t), ['a & b + c', '"quoted"\né 😀']);
                t.is('counts', await counts(t), [[5, 9], [3, 11]]);
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share URL still puts the link in the address bar and says to copy it from there',
            async run(t) {
                await t.open();
                await boxes(t).first().fill('seven');
                await t.refuseClipboard();
                await press(t, 'Share URL');
                await message(t, /^URL updated . copy from address bar/);
                t.is('address', inAddress(t), ['seven']);
            }
        },
        {
            id: 'share-near-limit',
            text: 'Text of 1,300 characters still fits in a link',
            async run(t) {
                await t.open();
                await boxes(t).first().fill('x'.repeat(1300));
                await t.visit(await t.share());
                t.is('text from the link', await texts(t), ['x'.repeat(1300)]);
            }
        },
        {
            id: 'share-long',
            text: 'Text too long for a link is refused with a message, and no link is copied',
            async run(t) {
                await t.open();
                await t.page.evaluate(() => navigator.clipboard.writeText('precious'));
                await boxes(t).first().fill('x'.repeat(2000));
                await press(t, 'Share URL');
                await message(t, /too l(ong|arge)/);
                t.is('clipboard', await t.clipboard(), 'precious');
            }
        },
        {
            id: 'share-limit',
            text: 'The link limit is 1,500 characters, the same as in every other tool',
            change: 'It was 1,800 characters here before',
            async run(t) {
                await t.open();
                await boxes(t).first().fill('x'.repeat(1550));
                await press(t, 'Share URL');
                await message(t, /^URL too long to share$/);
            }
        },
        {
            id: 'share-empty',
            text: 'Sharing with only empty sections says there is nothing to share',
            async run(t) {
                for (const blank of ['', '  \n ']) {
                    await t.open();
                    await boxes(t).first().fill(blank);
                    await press(t, 'Add Section');
                    await press(t, 'Share URL');
                    await message(t, /^Nothing to share/);
                }
            }
        },
        {
            id: 'old-link',
            text: 'A link made by the tool before the refresh opens its sections, counted, and says it was loaded',
            async run(t) {
                await t.open('sections=%5B%22Hello%20big%20world%22%2C%22%22%2C%22Zo%C3%AB%20%26%20I%5Cnagain%22%5D');
                await message(t, /^Loaded.*from URL$/);
                t.is('sections', await texts(t), ['Hello big world', '', 'Zoë & I\nagain']);
                t.is('counts', await counts(t), [[3, 15], [0, 0], [4, 12]]);
            }
        },
        {
            id: 'old-link-long',
            text: 'An old bookmark longer than the new limit still opens in full',
            async run(t) {
                await t.open(link(['x'.repeat(1700)]));
                t.is('text', await texts(t), ['x'.repeat(1700)]);
            }
        },
        {
            id: 'share-percent',
            text: 'Shared links containing % open with the text unchanged',
            change: 'These links failed to open, or opened with different text, before',
            async run(t) {
                for (const text of ['100% done', '%41%20b']) {
                    await t.open(link([text]));
                    t.is('text', await texts(t), [text]);
                }
            }
        },
        {
            id: 'bad-link',
            text: 'A damaged link opens a normal page with one working section',
            async run(t) {
                for (const query of ['sections=oops', 'sections=%7B%22a%22%3A1%7D', 'sections=%5B%5D', 'sections=%5B1%2Cnull%5D', 'sections=null']) {
                    await t.open(query);
                    t.is(`sections for ?${query}`, (await texts(t)).length, 1);
                    await counted(t, 'still works', 2, 11);
                }
            }
        },
        {
            id: 'mixed-link',
            text: 'Anything in a link that is not text is skipped, and the text is kept',
            async run(t) {
                await t.open(link(['a', 5, null, { b: 1 }, 'c']));
                t.is('sections', await texts(t), ['a', 'c']);
            }
        },
        {
            id: 'many-sections',
            text: 'A link with 25 sections opens at least the first 20',
            async run(t) {
                const many = Array.from({ length: 25 }, (_, i) => `section ${i + 1}`);
                await t.open(link(many));
                t.is('first 20 sections', (await texts(t)).slice(0, 20), many.slice(0, 20));
            }
        },
        {
            id: 'safe-link',
            text: 'Web code hidden in a link is shown as plain text and never runs',
            async run(t) {
                const text = '</textarea><img src=x onerror="window.hacked = true">';
                await t.open(link([text]));
                await t.page.waitForTimeout(200);
                t.is('text', await texts(t), [text]);
                t.is('images added', await t.page.locator('#sections img').count(), 0);
                t.is('code ran', await t.page.evaluate(() => window.hacked === true), false);
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows typing in every section, so a bookmark holds what is on screen',
            async run(t) {
                await t.open();
                await boxes(t).first().fill('one');
                await settles(t, 'address', () => inAddress(t), ['one']);
                await press(t, 'Add Section');
                await boxes(t).nth(1).fill('two');
                await settles(t, 'address with two sections', () => inAddress(t), ['one', 'two']);
                await t.open(new URL(t.page.url()).search.slice(1));
                t.is('sections from the bookmark', await texts(t), ['one', 'two']);
            }
        },
        {
            id: 'bookmark-bare',
            text: 'The address goes back to the bare page when the text is deleted or too long for a link',
            async run(t) {
                await t.open();
                for (const text of ['', 'x'.repeat(2000)]) {
                    await boxes(t).first().fill('one');
                    await settles(t, 'address', () => inAddress(t), ['one']);
                    await boxes(t).first().fill(text);
                    await settles(t, `address with ${text.length} characters`, () => new URL(t.page.url()).search, '');
                }
            }
        },
        {
            id: 'saved',
            text: 'All sections are still there and counted after closing and reopening the page, even text too long for a link',
            change: 'Nothing was saved before',
            async run(t) {
                await t.open();
                await boxes(t).first().fill('kept text');
                await press(t, 'Add Section');
                await boxes(t).nth(1).fill('y'.repeat(3000));
                await t.open('', 'index');
                await t.open();
                t.is('sections', await texts(t), ['kept text', 'y'.repeat(3000)]);
                t.is('counts', await counts(t), [[2, 9], [1, 3000]]);
            }
        },
        {
            id: 'saved-removed',
            text: 'A removed section stays removed after reopening the page',
            change: 'Nothing was saved before',
            async run(t) {
                await t.open(link(['stay', 'go']));
                await pressIn(t, 1, 'Remove');
                await t.open('', 'index');
                await t.open();
                t.is('sections', await texts(t), ['stay']);
            }
        },
        {
            id: 'link-wins',
            text: 'A shared link wins over saved work',
            change: 'Nothing was saved before',
            async run(t) {
                await t.open();
                await boxes(t).first().fill('mine');
                await t.open('', 'index');
                await t.open(link(['theirs']));
                t.is('sections', await texts(t), ['theirs']);
            }
        },
        {
            id: 'clear',
            text: 'Clear leaves one empty section, and empties the address and the saved work',
            change: 'There was no Clear button before',
            async run(t) {
                await t.open(link(['one', 'two']));
                await boxes(t).first().fill('three');
                await press(t, 'Clear');
                t.is('sections', await texts(t), ['']);
                t.is('counts', await counts(t), [[0, 0]]);
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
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
