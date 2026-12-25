// ABOUTME: Acceptance criteria for Lorem Ipsum Generator, runnable before and after the refresh.
// ABOUTME: The text is random, so criteria check how much there is, its shape and its opening words.

const START = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit'; // 8 words, 55 characters
const output = t => t.page.locator('#output');
const text = t => output(t).inputValue();
const search = t => new URL(t.page.url()).search;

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

async function choose(t, amount, unit, lorem) {
    await t.page.locator('#amount').fill(String(amount));
    if (unit) await t.page.locator('#unit').selectOption(unit);
    if (lorem !== undefined) await t.page.locator('#startLorem').setChecked(lorem);
}

// Sets the controls, presses Generate and returns the new text.
async function generate(t, amount, unit, lorem) {
    await choose(t, amount, unit, lorem);
    await output(t).evaluate(el => { el.value = ''; });
    await press(t, 'Generate');
    return t.until(() => text(t), 'text to appear');
}

// The button is Copy Text today and may be just Copy after the refresh.
async function copy(t) {
    const button = t.page.getByRole('button', { name: /^Copy/ }).first();
    await (t.mobile ? button.tap() : button.click());
}

const settings = t => t.page.evaluate(() => [document.getElementById('amount').value, document.getElementById('unit').value, document.getElementById('startLorem').checked]);
const words = s => s.split(/\s+/).filter(Boolean);
const sentences = s => s.split(/(?<=\.) /);
const save = (t, value) => t.page.evaluate(s => localStorage.setItem('lorem-ipsum-generator-state', s), value);
const SENTENCE = /^[A-Z][a-z]*( [a-z]+){4,14}\.$/; // 5 to 15 words, a capital first, a full stop last

module.exports = {
    criteria: [
        {
            id: 'sample',
            text: 'A first visit shows 50 words that start with "Lorem ipsum"',
            async run(t) {
                await t.open();
                t.is('settings', await settings(t), ['50', 'words', true]);
                t.is('words', words(await text(t)).length, 50);
                t.ok('starts with Lorem ipsum', (await text(t)).startsWith(START + ' '));
            }
        },
        {
            id: 'words',
            text: 'Words gives exactly the number asked for, all plain Latin-looking words',
            async run(t) {
                await t.open();
                for (const n of [1, 7, 120]) {
                    const out = await generate(t, n, 'words', false);
                    t.is('words', words(out).length, n);
                    t.ok('only plain words', /^[a-z]+( [a-z]+)*$/.test(out));
                }
            }
        },
        {
            id: 'words-lorem',
            text: 'With "Start with Lorem ipsum", a short request gives just the first words of the classic line',
            async run(t) {
                await t.open();
                t.is('3 words', await generate(t, 3, 'words', true), 'Lorem ipsum dolor');
                t.is('8 words', await generate(t, 8, 'words', true), START);
                const ten = await generate(t, 10, 'words', true);
                t.ok('10 words start with the classic line', ten.startsWith(START + ' '));
                t.is('words', words(ten).length, 10);
            }
        },
        {
            id: 'characters-lorem',
            text: 'Characters cuts the classic line at the number asked for, and continues with sentences after it',
            async run(t) {
                await t.open();
                t.is('30 characters', await generate(t, 30, 'characters', true), 'Lorem ipsum dolor sit amet, co');
                t.is('55 characters', await generate(t, 55, 'characters', true), START);
                const long = await generate(t, 300, 'characters', true);
                t.has('300 characters', long, /^Lorem ipsum dolor sit amet, consectetur adipiscing elit\. [A-Z]/);
                t.ok('300 long, give or take a final space', long.length === 300 || long.length === 299);
            }
        },
        {
            id: 'characters-exact',
            text: 'Characters gives exactly the number asked for, every time',
            change: 'The text was often one character short before',
            async run(t) {
                await t.open();
                t.is('length for 57', (await generate(t, 57, 'characters', true)).length, 57);
                const wrong = [];
                for (let n = 100; n < 130; n++) {
                    const { length } = await generate(t, n, 'characters', false);
                    if (length !== n) wrong.push(`${n} gave ${length}`);
                }
                t.is('wrong lengths from 100 to 129', wrong, []);
            }
        },
        {
            id: 'sentences',
            text: 'Sentences gives exactly the number asked for, each with a capital, 5 to 15 words and a full stop',
            async run(t) {
                await t.open();
                const plain = sentences(await generate(t, 12, 'sentences', false));
                t.is('sentences', plain.length, 12);
                t.is('badly formed sentences', plain.filter(s => !SENTENCE.test(s)), []);
                const classic = sentences(await generate(t, 4, 'sentences', true));
                t.is('sentences with the classic start', classic.length, 4);
                t.is('first sentence', classic[0], START + '.');
                t.is('badly formed sentences after it', classic.slice(1).filter(s => !SENTENCE.test(s)), []);
            }
        },
        {
            id: 'paragraphs',
            text: 'Paragraphs gives exactly the number asked for, with an empty line between them and 4 to 8 sentences in each',
            async run(t) {
                await t.open();
                for (const lorem of [true, false]) {
                    const all = (await generate(t, 5, 'paragraphs', lorem)).split('\n\n');
                    t.is('paragraphs', all.length, 5);
                    t.is('paragraphs of the wrong length', all.map(p => sentences(p).length).filter(n => n < 4 || n > 8), []);
                    t.is('the first starts with the classic line', all[0].startsWith(START + '.'), lorem);
                }
            }
        },
        {
            id: 'different',
            text: 'Pressing Generate again gives different text',
            async run(t) {
                await t.open();
                const first = await generate(t, 40, 'words', false);
                t.ok('the second text is different', first !== await generate(t, 40, 'words', false));
            }
        },
        {
            id: 'counts',
            text: 'The word and character counts under the text match it',
            async run(t) {
                await t.open();
                const shown = () => t.page.evaluate(() => ['wordCount', 'charCount'].map(id => Number(document.getElementById(id).textContent)));
                t.is('counts on the first visit', await shown(), [50, (await text(t)).length]);
                await generate(t, 8, 'words', true);
                t.is('counts for the classic line', await shown(), [8, 55]);
                const long = await generate(t, 2, 'paragraphs', false);
                t.is('counts for two paragraphs', await shown(), [words(long).length, long.length]);
            }
        },
        {
            id: 'most',
            text: 'The largest amount, 10,000, works',
            async run(t) {
                await t.open();
                t.is('words', words(await generate(t, 10000, 'words', true)).length, 10000);
            }
        },
        {
            id: 'too-many',
            text: 'An amount over 10,000 or below zero is refused with the reason, and the text stays',
            async run(t) {
                await t.open();
                const before = await text(t);
                for (const [amount, reason] of [['10001', /cannot exceed 10,000/], ['-5', /at least 1/]]) {
                    await choose(t, amount);
                    await press(t, 'Generate');
                    await message(t, reason);
                    t.ok('the text is unchanged', await text(t) === before);
                }
            }
        },
        {
            id: 'zero',
            text: 'An amount of 0 is refused with the reason',
            change: '0 quietly gave 50 before',
            async run(t) {
                await t.open();
                const before = await text(t);
                await choose(t, 0);
                await press(t, 'Generate');
                await message(t, /at least 1/);
                t.ok('the text is unchanged', await text(t) === before);
            }
        },
        {
            id: 'error-goes',
            text: 'After a refused amount, generating with a good one removes the error',
            change: 'The error stayed on screen before',
            async run(t) {
                await t.open();
                await choose(t, 10001);
                await press(t, 'Generate');
                await message(t, /cannot exceed 10,000/);
                await generate(t, 5, 'words', true);
                await t.until(async () => !/cannot exceed/.test(await t.status()), 'the error to go');
                t.ok('the error is gone', true);
            }
        },
        {
            id: 'no-amount',
            text: 'An empty amount gives 50',
            async run(t) {
                await t.open();
                t.is('words', words(await generate(t, '', 'words', true)).length, 50);
            }
        },
        {
            id: 'enter',
            text: 'Pressing Enter in the amount box generates',
            change: 'Enter did nothing before',
            async run(t) {
                await t.open();
                await choose(t, 3, 'words', true);
                await t.page.locator('#amount').press('Enter');
                await settles(t, 'text', () => text(t), 'Lorem ipsum dolor');
            }
        },
        {
            id: 'names',
            text: 'The controls are named, and pressing the checkbox label switches it',
            async run(t) {
                await t.open();
                await t.page.getByLabel('Amount').fill('6');
                await t.page.getByLabel('Unit').selectOption({ label: 'Sentences' });
                await t.page.getByText('Start with "Lorem ipsum..."', { exact: true }).click();
                t.is('settings', await settings(t), ['6', 'sentences', false]);
                t.is('units offered', await t.page.locator('#unit option').allInnerTexts(), ['Words', 'Characters', 'Sentences', 'Paragraphs']);
            }
        },
        {
            id: 'readonly',
            text: 'The text can be selected but not typed over',
            async run(t) {
                await t.open();
                t.is('text box can be edited', await output(t).isEditable(), false);
            }
        },
        {
            id: 'copy',
            text: 'Copy puts the whole text on the clipboard and says so',
            async run(t) {
                await t.open();
                const out = await generate(t, 3, 'paragraphs', true);
                await copy(t);
                await message(t, /copied to clipboard/i);
                t.ok('the clipboard holds exactly the text', await t.clipboard() === out);
            }
        },
        {
            id: 'copy-fails',
            text: 'If the browser refuses the clipboard, Copy says to copy by hand',
            async run(t) {
                await t.open();
                await t.refuseClipboard();
                await copy(t);
                await message(t, t.refreshed ? /^Copy failed — select and copy manually$/ : /use Ctrl\+C/);
            }
        },
        {
            id: 'copy-empty',
            text: 'Copy with no text says there is nothing to copy',
            async run(t) {
                if (!t.refreshed) { // without a Clear button, only saved work could leave the box empty
                    await t.open('', 'index');
                    await save(t, '{"amount":50,"unit":"words","startWithLorem":true,"text":""}');
                }
                await t.open();
                if (t.refreshed) await t.page.locator('#clear').click();
                await copy(t);
                await message(t, /^Nothing to copy/);
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens with the same settings, and text made from them, for someone else',
            async run(t) {
                await t.open();
                await generate(t, 3, 'sentences', false);
                const link = await t.share();
                await message(t, /URL copied to clipboard/);
                await t.visit(link);
                t.is('settings', await settings(t), ['3', 'sentences', false]);
                t.is('sentences', sentences(await text(t)).length, 3);
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share URL still puts the link in the address bar and says to copy it from there',
            async run(t) {
                await t.open();
                await generate(t, 7, 'words', true);
                await t.refuseClipboard();
                await press(t, 'Share URL');
                await message(t, /^URL updated . copy from address bar/);
                t.is('address', t.params().get('amount'), '7');
            }
        },
        {
            id: 'share-bad-amount',
            text: 'An amount that is not allowed never ends up in a shared link',
            change: 'Sharing 20,000 gave a link that opened with 50 before',
            async run(t) {
                await t.open();
                await t.page.evaluate(() => navigator.clipboard.writeText(''));
                await choose(t, 20000);
                await press(t, 'Share URL');
                await message(t, /./);
                t.ok('no link with 20000 on the clipboard', !(await t.clipboard()).includes('20000'));
                t.ok('no 20000 in the address', !search(t).includes('20000'));
            }
        },
        {
            id: 'old-link',
            text: 'Links made by the tool before the refresh open with their settings and matching text, and say so',
            async run(t) {
                await t.open('amount=6&unit=paragraphs&lorem=0');
                await message(t, /from (shared )?URL/);
                t.is('settings', await settings(t), ['6', 'paragraphs', false]);
                t.is('paragraphs', (await text(t)).split('\n\n').length, 6);
                await t.open('amount=30&unit=characters&lorem=1');
                t.is('text', await text(t), 'Lorem ipsum dolor sit amet, co');
            }
        },
        {
            id: 'part-link',
            text: 'A link with only some of the settings uses the normal ones for the rest',
            async run(t) {
                for (const [query, expected] of [
                    ['amount=3', ['3', 'words', true]], ['unit=sentences', ['50', 'sentences', true]],
                    ['lorem=0', ['50', 'words', false]], ['lorem=false', ['50', 'words', false]], ['lorem=1&amount=4', ['4', 'words', true]]
                ]) {
                    await t.open('', 'index');
                    await t.page.evaluate(() => localStorage.clear());
                    await t.open(query);
                    t.is(`settings for ?${query}`, await settings(t), expected);
                }
            }
        },
        {
            id: 'bad-link',
            text: 'Values in a link that make no sense are ignored, and the good ones are used',
            async run(t) {
                for (const amount of ['abc', '0', '-5', '20000']) {
                    await t.open({ amount, unit: 'sentences', lorem: '1' });
                    t.is(`settings for amount ${amount}`, await settings(t), ['50', 'sentences', true]);
                    t.is('sentences', sentences(await text(t)).length, 50);
                }
                await t.open({ amount: '5', unit: 'novels' });
                t.is('settings for an unknown unit', (await settings(t)).slice(0, 2), ['5', 'words']);
                t.is('words', words(await text(t)).length, 5);
            }
        },
        {
            id: 'bookmark',
            text: 'After Generate the address bar holds the settings, so a bookmark brings them back',
            async run(t) {
                await t.open();
                await generate(t, 9, 'sentences', false);
                await settles(t, 'address', () => ['amount', 'unit', 'lorem'].map(name => t.params().get(name)), ['9', 'sentences', '0']);
                await t.open(search(t).slice(1));
                t.is('settings from the bookmark', await settings(t), ['9', 'sentences', false]);
            }
        },
        {
            id: 'saved',
            text: 'The settings and the very same text are still there after closing and reopening the page',
            async run(t) {
                await t.open();
                const out = await generate(t, 2, 'paragraphs', false);
                await t.open('', 'index');
                await t.open();
                t.is('settings', await settings(t), ['2', 'paragraphs', false]);
                t.ok('the text is the same', await text(t) === out);
            }
        },
        {
            id: 'saved-old',
            text: 'Work saved before the refresh still loads, with its settings, text and counts',
            async run(t) {
                await t.open('', 'index');
                await save(t, '{"amount":4,"unit":"words","startWithLorem":false,"text":"sed do magna elit"}');
                await t.open();
                t.is('settings', await settings(t), ['4', 'words', false]);
                t.is('text', await text(t), 'sed do magna elit');
                t.is('counts', await t.page.evaluate(() => [document.getElementById('wordCount').textContent, document.getElementById('charCount').textContent]), ['4', '17']);
            }
        },
        {
            id: 'saved-damaged',
            text: 'Damaged saved work is ignored and the normal first page is shown',
            async run(t) {
                await t.open('', 'index');
                await save(t, '{"amount":');
                await t.open();
                t.is('settings', await settings(t), ['50', 'words', true]);
                t.is('words', words(await text(t)).length, 50);
            }
        },
        {
            id: 'link-wins',
            text: 'A shared link wins over saved work',
            async run(t) {
                await t.open();
                await generate(t, 2, 'paragraphs', false);
                await t.open('', 'index');
                await t.open('amount=3&unit=words&lorem=1');
                t.is('settings', await settings(t), ['3', 'words', true]);
                t.is('text', await text(t), 'Lorem ipsum dolor');
            }
        },
        {
            id: 'clear',
            text: 'Clear empties the text, the counts, the address and the saved work, and Generate still works after it',
            change: 'There was no Clear button before',
            async run(t) {
                await t.open('amount=6&unit=sentences&lorem=0');
                await t.page.locator('#clear').click();
                t.is('text', await text(t), '');
                t.is('counts', await t.page.evaluate(() => [document.getElementById('wordCount').textContent, document.getElementById('charCount').textContent]), ['0', '0']);
                t.is('address', search(t), '');
                t.is('saved work', await t.storage(), null);
                t.is('text after Generate', await generate(t, 3, 'words', true), 'Lorem ipsum dolor');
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
