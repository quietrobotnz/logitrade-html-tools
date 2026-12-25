// ABOUTME: Acceptance criteria for the homepage: the list of tools, its links and its search.
// ABOUTME: Runnable against the page before and after the refresh; the header is an intended change.

const LISTED = {
    'Data & Text': { 'json-formatter': 'JSON Formatter', 'word-character-counter': 'Word & Character Counter', 'json-diff': 'JSON Diff Tool', 'lorem-ipsum-generator': 'Lorem Ipsum Generator', 'json-to-yaml': 'JSON to YAML', 'yaml-to-json': 'YAML to JSON', 'base64-encoder-decoder': 'Base64 Encoder / Decoder' },
    'Networking': { 'subnet-calculator': 'Subnet Calculator', 'dns-lookup': 'DNS Lookup', 'domain-lookup': 'Domain Lookup (RDAP, formerly WHOIS)' },
    'Image & Media': { 'color-picker': 'Color Picker', 'media-metadata-viewer': 'Media Metadata Viewer' },
    'Development': { 'jwt-decoder': 'JWT Decoder', 'url-decoder': 'URL Decoder', 'diagram-visualiser': 'Diagram Visualiser', 'mermaid-diagram-visualiser': 'Mermaid Diagram Visualiser', 'url-cleaner': 'URL Cleaner' },
    'Miscellaneous': { 'timezone-comparison': 'Timezone Comparison' }
};
const TOOLS = Object.assign({}, ...Object.values(LISTED));

const box = t => t.page.getByRole('searchbox', { name: 'Search tools' });
const browse = t => t.page.locator('#browse');
const results = t => t.page.locator('#results');
const found = t => results(t).getByRole('link').allInnerTexts();
const announced = t => t.page.locator('#announce').textContent();
const openedTool = t => new URL(t.page.url()).pathname.replace(/^\/|\.html$/g, '');

// Waits for a tool's page to open and names it.
async function opens(t, slug) {
    await t.until(() => openedTool(t) === slug, slug + ' to open');
    await t.page.locator('h1').waitFor();
    t.is('page opened', openedTool(t), slug);
}

async function finds(t, query, names) {
    await box(t).fill(query);
    t.is(`"${query}"`, await found(t), names);
}

module.exports = {
    criteria: [
        {
            id: 'lists',
            text: 'All 18 tools are listed under their five categories, in order',
            async run(t) {
                await t.open();
                const sections = await browse(t).locator('section').evaluateAll(all => all.map(section => [section.querySelector('h2').textContent, [...section.querySelectorAll('li a')].map(link => link.textContent)]));
                t.is('lists', sections, Object.entries(LISTED).map(([name, tools]) => [name, Object.values(tools)]));
                t.is('tools in all', sections.flatMap(section => section[1]).length, 18);
                t.ok('list is on screen', await browse(t).isVisible());
            }
        },
        {
            id: 'links',
            text: 'Every one of the 18 links opens a page that exists and is that tool',
            async run(t) {
                await t.open();
                const links = await browse(t).getByRole('link').evaluateAll(all => all.map(link => [link.textContent, link.href]));
                const wrong = [];
                for (const [name, href] of links) {
                    const response = await t.page.request.get(href);
                    const title = (/<title>(.*?) - tools\.julianwyngaard\.dev<\/title>/.exec(await response.text()) || [])[1] || '';
                    const same = title.replace('&amp;', '&').split(' (')[0].replace(/ Tool$/, '') === name.split(' (')[0].replace(/ Tool$/, '');
                    if (response.status() !== 200 || !same) wrong.push(`${name}: ${response.status()} "${title}"`);
                }
                t.is('links', links.length, 18);
                t.is('links that go wrong', wrong, []);
                t.is('files linked', links.map(([, href]) => new URL(href).pathname).sort(), Object.keys(TOOLS).map(slug => `/${slug}.html`).sort());
            }
        },
        {
            id: 'open',
            text: 'Pressing a tool in the list opens it',
            async run(t) {
                await t.open();
                const link = browse(t).getByRole('link', { name: 'Subnet Calculator' });
                await (t.mobile ? link.tap() : link.click());
                await opens(t, 'subnet-calculator');
            }
        },
        {
            id: 'descriptions',
            text: 'Each tool has the one-sentence description from tools.json, without the "Shareable via URL" that is true of them all',
            async run(t) {
                await t.open();
                const { tools } = await (await t.page.request.get(new URL('tools.json', t.page.url()).href)).json();
                const shown = await browse(t).locator('li').evaluateAll(all => Object.fromEntries(all.map(li => [li.querySelector('a').textContent, li.querySelector('p').textContent])));
                const wrong = tools.filter(tool => shown[tool.name] !== tool.description.replace(/ Shareable via URL\.$/, '')).map(tool => tool.name);
                t.is('descriptions that differ', wrong, []);
                t.is('JSON Formatter', shown['JSON Formatter'], 'Format, validate, and minify JSON.');
            }
        },
        {
            id: 'site-name',
            text: 'The page says which site it is, in its title and on the page',
            async run(t) {
                await t.open();
                t.is('title', await t.page.title(), 'tools.julianwyngaard.dev');
                t.ok('name is on screen', await t.page.getByText('tools.julianwyngaard.dev', { exact: true }).first().isVisible());
                t.is('main headings', await t.page.getByRole('heading', { level: 1 }).count(), 1);
            }
        },
        {
            id: 'colophon',
            text: 'Both colophon links open the colophon, and the source link goes to the GitHub repository',
            async run(t) {
                for (const which of [0, 1]) {
                    await t.open();
                    await t.page.getByRole('link', { name: /colophon/i }).nth(which).click();
                    await opens(t, 'colophon');
                    t.is('heading', await t.page.locator('h1').innerText(), 'Colophon');
                }
                await t.open();
                t.is('source', await t.page.getByRole('link', { name: 'Source on GitHub' }).getAttribute('href'), 'https://github.com/quietrobotnz/logitrade-html-tools');
            }
        },
        {
            id: 'focus',
            text: 'On a computer the cursor starts in the search box; on a phone it does not, so the keyboard stays out of the way',
            async run(t) {
                await t.open();
                const focused = await box(t).evaluate(el => el === document.activeElement);
                t.is('cursor in the search box', focused, !t.mobile);
            }
        },
        {
            id: 'search-name',
            text: 'Typing part of a name shows the matching tools in place of the full list, as you type',
            async run(t) {
                await t.open();
                await box(t).pressSequentially('subn');
                t.is('found', await found(t), ['Subnet Calculator']);
                t.is('full list shown', await browse(t).isVisible(), false);
                t.has('result', await results(t).innerText(), 'Visual subnet division and joining for IP address planning.');
                // A phone has no room for the category beside the name.
                if (!t.mobile) t.has('result', await results(t).innerText(), 'Networking');
            }
        },
        {
            id: 'search-order',
            text: 'Tools whose name matches come before tools that only have a matching tag',
            async run(t) {
                await t.open();
                await finds(t, 'json', ['JSON Formatter', 'JSON Diff Tool', 'JSON to YAML', 'YAML to JSON', 'JWT Decoder']);
                await finds(t, 'decoder', ['Base64 Encoder / Decoder', 'JWT Decoder', 'URL Decoder']);
            }
        },
        {
            id: 'search-tag',
            text: 'Tags find tools whose name does not contain the word, and the matching tag is shown on the result',
            async run(t) {
                await t.open();
                for (const [query, name, tag] of [['exif', 'Media Metadata Viewer', 'exif'], ['prettify', 'JSON Formatter', 'prettify'], ['graphviz', 'Diagram Visualiser', 'graphviz'], ['nslookup', 'DNS Lookup', 'nslookup'], ['gclid', 'URL Cleaner', 'gclid']]) {
                    await finds(t, query, [name]);
                    t.ok(`tag ${tag} is shown`, await results(t).getByText(tag, { exact: true }).isVisible());
                }
            }
        },
        {
            id: 'search-every-tool',
            text: 'Every tool can be found by its name and by each of its tags',
            async run(t) {
                await t.open();
                const { tools } = await (await t.page.request.get(new URL('tools.json', t.page.url()).href)).json();
                const missing = [];
                for (const tool of tools) {
                    await box(t).fill(tool.name);
                    if ((await found(t))[0] !== tool.name) missing.push(`${tool.name} is not first for its own name`);
                    for (const tag of tool.tags) {
                        await box(t).fill(tag);
                        if (!(await found(t)).includes(tool.name)) missing.push(`${tool.name} by "${tag}"`);
                    }
                }
                t.is('tools searched for', tools.length, 18);
                t.is('not found', missing, []);
            }
        },
        {
            id: 'search-words',
            text: 'Several words must all match, in any order, and capitals, punctuation and spacing do not matter',
            async run(t) {
                await t.open();
                await finds(t, 'yaml json', ['JSON to YAML', 'YAML to JSON']);
                await finds(t, 'DIFF json', ['JSON Diff Tool']);
                await finds(t, 'time zone', ['Timezone Comparison']);
                await finds(t, 'time-zone!', ['Timezone Comparison']);
                await box(t).fill('yml to json');
                t.is('first for "yml to json"', (await found(t))[0], 'YAML to JSON');
                await finds(t, 'json exif', []);
            }
        },
        {
            id: 'search-not-descriptions',
            text: 'Words that appear only in a description do not match',
            async run(t) {
                await t.open();
                await finds(t, 'visualization', []);
            }
        },
        {
            id: 'search-marks',
            text: 'The letters you typed are marked in the names found',
            async run(t) {
                await t.open();
                await box(t).fill('dec');
                const marks = await results(t).locator('mark').allTextContents();
                t.is('marked', marks, ['Dec', 'Dec', 'Dec']);
            }
        },
        {
            id: 'search-announced',
            text: 'The number of matches is announced to screen readers',
            async run(t) {
                await t.open();
                await box(t).fill('yaml');
                t.is('two matches', await announced(t), '2 tools. Enter opens YAML to JSON.');
                await box(t).fill('subnet');
                t.is('one match', await announced(t), '1 tool. Enter opens Subnet Calculator.');
                await box(t).fill('zzzz');
                t.is('no match', await announced(t), 'No matching tools');
                await box(t).fill('');
                t.is('no search', await announced(t), '');
            }
        },
        {
            id: 'result-opens',
            text: 'Pressing a result opens that tool, and going back returns to the same search',
            async run(t) {
                await t.open();
                await box(t).fill('yaml');
                const link = results(t).getByRole('link', { name: 'JSON to YAML' });
                await (t.mobile ? link.tap() : link.click());
                await opens(t, 'json-to-yaml');
                await t.page.goBack();
                await t.until(async () => (await found(t)).length, 'the results');
                t.is('search after going back', await box(t).inputValue(), 'yaml');
                t.is('results after going back', await found(t), ['YAML to JSON', 'JSON to YAML']);
            }
        },
        {
            id: 'enter',
            text: 'Enter opens the first match',
            async run(t) {
                await t.open();
                await box(t).fill('jwt');
                await box(t).press('Enter');
                await opens(t, 'jwt-decoder');
            }
        },
        {
            id: 'enter-hint',
            text: 'On a computer, a hint in the search box names the tool that Enter will open',
            async run(t) {
                await t.open();
                await box(t).fill('jwt');
                const hint = t.page.locator('#hint');
                t.is('hint is on screen', await hint.isVisible(), !t.mobile);
                t.is('hint', (await hint.textContent()).replace(/\s/g, ''), 'EnteropensJWTDecoder');
            }
        },
        {
            id: 'enter-nothing',
            text: 'Enter with an empty box or no match stays on the page',
            async run(t) {
                await t.open();
                await box(t).press('Enter');
                await box(t).fill('zzzz');
                await box(t).press('Enter');
                await t.page.waitForTimeout(300);
                t.is('page', openedTool(t), 'index');
                t.is('search', await box(t).inputValue(), 'zzzz');
            }
        },
        {
            id: 'arrows',
            text: 'The Down and Up arrows move through the matches, going round at the ends, and Enter opens the chosen one',
            async run(t) {
                const names = ['JSON Formatter', 'JSON Diff Tool', 'JSON to YAML', 'YAML to JSON', 'JWT Decoder'];
                const hint = async () => (await t.page.locator('#hint b').textContent());
                await t.open();
                await box(t).fill('json');
                t.is('chosen at first', await hint(), names[0]);
                await box(t).press('ArrowUp');
                t.is('after Up from the first', await hint(), names[4]);
                await box(t).press('ArrowDown');
                t.is('after Down from the last', await hint(), names[0]);
                await box(t).press('ArrowDown');
                await box(t).press('ArrowDown');
                t.is('after Down twice', await hint(), names[2]);
                await box(t).press('Enter');
                await opens(t, 'json-to-yaml');
            }
        },
        {
            id: 'arrow-visible',
            text: 'The match chosen with the arrows looks different from the others and is scrolled into view',
            async run(t) {
                await t.open();
                await box(t).fill('t'); // a long list of matches
                const rows = results(t).locator('li');
                const total = await rows.count();
                t.ok('there are several matches', total > 5);
                await box(t).press('ArrowUp');
                await t.page.waitForTimeout(300); // colours fade in
                const look = row => row.evaluate(el => { const s = getComputedStyle(el); return [s.backgroundColor, s.borderColor, s.boxShadow, s.outline].join(); });
                t.ok('last match looks different from the first', await look(rows.nth(total - 1)) !== await look(rows.nth(0)));
                const box_ = await rows.nth(total - 1).boundingBox();
                t.ok('last match is on screen', box_.y >= 0 && box_.y + box_.height <= t.page.viewportSize().height + 1);
            }
        },
        {
            id: 'escape',
            text: 'Escape clears the search and brings the full list back',
            async run(t) {
                await t.open('q=yaml');
                await box(t).press('Escape');
                t.is('search', await box(t).inputValue(), '');
                t.ok('full list is back', await browse(t).isVisible());
                t.is('results shown', await results(t).isVisible(), false);
                t.is('address', new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'slash',
            text: 'Pressing / anywhere on the page goes to the search box, and inside the box it types a /',
            async run(t) {
                await t.open('q=yaml');
                await t.page.getByRole('link', { name: 'Source on GitHub' }).focus();
                await t.page.keyboard.press('/');
                t.ok('cursor is in the search box', await box(t).evaluate(el => el === document.activeElement));
                t.is('search kept', await box(t).inputValue(), 'yaml');
                await t.page.keyboard.type('dns');
                t.is('typing replaces the old search', await box(t).inputValue(), 'dns');
                await t.page.keyboard.press('/');
                t.is('a / typed in the box', await box(t).inputValue(), 'dns/');
            }
        },
        {
            id: 'no-results',
            text: 'A search with no match says so, and its button brings all 18 tools back',
            async run(t) {
                await t.open();
                await box(t).fill('zzzz');
                t.is('found', await found(t), []);
                t.has('message', await results(t).innerText(), 'No tool matches “zzzz”');
                await t.page.getByRole('button', { name: 'Show all 18 tools' }).click();
                t.is('search', await box(t).inputValue(), '');
                t.ok('full list is back', await browse(t).isVisible());
                t.is('address', new URL(t.page.url()).search, '');
                t.ok('cursor is in the search box', await box(t).evaluate(el => el === document.activeElement));
            }
        },
        {
            id: 'blank-search',
            text: 'Spaces alone count as no search, and symbols alone match nothing without an error',
            async run(t) {
                await t.open();
                await box(t).fill('   ');
                t.ok('full list is shown', await browse(t).isVisible());
                t.is('address', new URL(t.page.url()).search, '');
                await box(t).fill('(*+[');
                t.has('message', await results(t).innerText(), 'No tool matches “(*+[”');
            }
        },
        {
            id: 'link',
            text: 'The address follows the search, and a link with ?q= opens with that search done',
            async run(t) {
                await t.open();
                await box(t).fill('time & zone');
                await t.until(() => t.params().get('q') === 'time & zone', 'the address to update');
                await t.visit(t.page.url());
                t.is('search', await box(t).inputValue(), 'time & zone');
                await t.open('q=mermaid');
                t.is('found', await found(t), ['Mermaid Diagram Visualiser']);
                t.is('full list shown', await browse(t).isVisible(), false);
            }
        },
        {
            id: 'link-malformed',
            text: 'A link with an empty, broken or hostile search still opens the page safely',
            async run(t) {
                await t.open('q=');
                t.ok('full list with an empty search', await browse(t).isVisible());
                await t.open('q=100%');
                t.is('search', await box(t).inputValue(), '100%');
                await t.open({ q: '<img src=x onerror=window.hacked=1>' });
                await t.page.waitForTimeout(200);
                t.has('message', await results(t).innerText(), '“<img src=x onerror=window.hacked=1>”');
                t.is('script ran', await t.page.evaluate(() => Boolean(window.hacked)), false);
            }
        },
        {
            id: 'without-scripts',
            text: 'With JavaScript off, the full list and its links are still there and the search box is hidden',
            context: { javaScriptEnabled: false },
            async run(t) {
                await t.open();
                t.is('links', await browse(t).getByRole('link').count(), 18);
                t.ok('list is on screen', await browse(t).getByRole('link').last().isVisible());
                t.is('search box shown', await t.page.locator('#q').isVisible(), false);
            }
        },
        {
            id: 'touch-rows',
            text: 'On a phone nothing in the results overlaps or runs off the screen',
            async run(t) {
                await t.open('q=lookup');
                const boxes = await results(t).locator('li').evaluateAll(all => all.map(li => li.getBoundingClientRect()).map(b => [b.left, b.right, b.top, b.bottom]));
                t.is('results', boxes.length, 2);
                t.ok('inside the screen', boxes.every(([left, right]) => left >= 0 && right <= t.page.viewportSize().width));
                t.ok('one below the other', boxes[1][2] >= boxes[0][3] - 1);
                const clipped = await results(t).locator('a, p, span').evaluateAll(all => all.filter(el => el.checkVisibility() && el.getBoundingClientRect().right > innerWidth + 1).length);
                t.is('text cut off', clipped, 0);
            }
        },
        {
            id: 'header',
            text: 'The header has the site name, the Tools button and the theme and light or dark menus, and choosing dark darkens the page',
            change: 'The header and themes are new',
            needs: 'tools.js',
            async run(t) {
                await t.open();
                const header = t.page.getByRole('banner');
                t.ok('site name', await header.getByRole('link', { name: 'tools.julianwyngaard.dev' }).isVisible());
                t.ok('Tools button', await header.getByRole('button', { name: 'Tools', exact: true }).isVisible());
                t.is('themes', await t.page.getByLabel('Theme', { exact: true }).locator('option').allTextContents(), ['Spec sheet', 'Clean sheet', 'Workbench']);
                const ground = () => t.page.evaluate(() => getComputedStyle(document.body).backgroundColor);
                await t.page.getByLabel('Light or dark').selectOption('light');
                const light = await ground();
                await t.page.getByLabel('Light or dark').selectOption('dark');
                t.ok('dark differs from light', await ground() !== light);
            }
        }
    ]
};
