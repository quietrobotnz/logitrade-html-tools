// ABOUTME: Acceptance criteria for the colophon, the page that gives each tool's description and history.
// ABOUTME: Compares the page with tools.json and the docs files it is built from; runs before and after the refresh.

const entry = (t, slug) => t.page.locator(`[id="${slug}"]`);
const get = (t, file) => t.page.request.get(new URL(file, t.page.url()).href);
const toolsJson = async t => (await (await get(t, 'tools.json')).json()).tools;

// Everything the page says about each tool.
const entries = (t, tools) => t.page.evaluate(slugs => slugs.map(slug => {
    const el = document.getElementById(slug);
    return el && {
        name: el.querySelector('h3 a').textContent.trim(),
        href: el.querySelector('h3 a').getAttribute('href'),
        paragraphs: [...el.querySelectorAll('p')].map(p => p.textContent.trim()),
        summary: el.querySelector('summary')?.textContent.trim(),
        commits: [...el.querySelectorAll('details li')].map(li => li.textContent.trim())
    };
}), tools.map(tool => tool.slug));

const FIRST_COMMITS = {
    'json-formatter': '6a37614 2026-01-18 - Initial setup: HTML tools repository with GitHub Pages',
    'subnet-calculator': '654706e 2026-01-24 - Add Subnet Calculator tool',
    'json-diff': 'ebf5773 2026-01-22 - Add JSON Diff Tool for comparing JSON documents'
};

module.exports = {
    criteria: [
        {
            id: 'lists',
            text: 'All 18 tools are listed once, by name, in the order they were added',
            async run(t) {
                await t.open();
                const tools = await toolsJson(t);
                t.is('entries', await t.page.getByRole('heading', { level: 3 }).count(), 18);
                t.is('names', (await entries(t, tools)).map(e => e && e.name), tools.map(tool => tool.name));
                t.is('order on the page', await t.page.locator('h3 a:first-child').allTextContents(), tools.map(tool => tool.name));
            }
        },
        {
            id: 'links',
            text: "Every tool's name links to a page that exists",
            async run(t) {
                await t.open();
                const tools = await toolsJson(t);
                const list = await entries(t, tools);
                t.is('links', list.map(e => e.href), tools.map(tool => tool.slug + '.html'));
                const missing = [];
                for (const { href } of list) if ((await get(t, href)).status() !== 200) missing.push(href);
                t.is('pages that do not exist', missing, []);
            }
        },
        {
            id: 'open',
            text: "Pressing a tool's name opens it",
            async run(t) {
                await t.open();
                await t.page.getByRole('link', { name: 'URL Cleaner', exact: true }).click();
                await t.until(() => t.page.url().endsWith('/url-cleaner.html'), 'URL Cleaner to open');
                t.is('heading', await t.page.locator('h1').innerText(), 'URL Cleaner');
            }
        },
        {
            id: 'descriptions',
            text: 'Each tool shows the one-line description from its documentation',
            async run(t) {
                await t.open();
                const tools = await toolsJson(t);
                const list = await entries(t, tools);
                const wrong = [];
                for (const [i, tool] of tools.entries()) {
                    const docs = await (await get(t, tool.slug + '.docs.md')).text();
                    const line = docs.split('\n').slice(1).find(text => text.trim()).trim();
                    if (line !== list[i].paragraphs[0]) wrong.push(tool.name);
                }
                t.is('descriptions that differ', wrong, []);
                t.has('URL Cleaner', list[tools.findIndex(tool => tool.slug === 'url-cleaner')].paragraphs[0], 'Remove click-tracking and UTM parameters');
            }
        },
        {
            id: 'dates',
            text: 'Each tool shows when it was created, and when it was updated if that was later',
            async run(t) {
                await t.open();
                const tools = await toolsJson(t);
                const list = await entries(t, tools);
                t.is('dates', list.map(e => e.paragraphs[1]), tools.map(tool => `Created: ${tool.created}` + (tool.updated === tool.created ? '' : ` | Updated: ${tool.updated}`)));
                t.has('Domain Lookup', await entry(t, 'domain-lookup').innerText(), 'Created: 2026-12-05 | Updated: 2026-12-');
            }
        },
        {
            id: 'history',
            text: "Every tool has a commit history, newest first, with each commit's id, date and message, and the right total",
            async run(t) {
                await t.open();
                const tools = await toolsJson(t);
                const wrong = [];
                for (const [i, e] of (await entries(t, tools)).entries()) {
                    const name = tools[i].slug;
                    if (!e.commits.length) wrong.push(name + ' has none');
                    if (e.summary !== `Commit history (${e.commits.length})`) wrong.push(`${name} says "${e.summary}" but lists ${e.commits.length}`);
                    if (!e.commits.every(text => /^[0-9a-f]{7} \d{4}-\d\d-\d\d - \S/.test(text))) wrong.push(name + ' has an incomplete commit');
                    const dates = e.commits.map(text => text.slice(8, 18));
                    if (dates.join() !== [...dates].sort().reverse().join()) wrong.push(name + ' is out of order');
                }
                t.is('histories that go wrong', wrong, []);
            }
        },
        {
            id: 'history-first',
            text: 'The histories go back to the commit that added the tool',
            async run(t) {
                await t.open();
                for (const [slug, commit] of Object.entries(FIRST_COMMITS)) {
                    t.is(slug, (await entry(t, slug).locator('details li').last().textContent()).trim(), commit);
                }
            }
        },
        {
            id: 'history-opens',
            text: 'A history is folded away until you press it, and pressing again folds it back; Enter does the same',
            async run(t) {
                await t.open();
                const summary = entry(t, 'color-picker').getByText(/^Commit history/);
                const first = entry(t, 'color-picker').locator('details li').first();
                t.is('commits shown at first', await t.page.locator('details li:visible').count(), 0);
                await (t.mobile ? summary.tap() : summary.click());
                t.is('shown after pressing', await first.isVisible(), true);
                t.is('other histories shown', await entry(t, 'json-diff').locator('details li').first().isVisible(), false);
                await summary.click();
                t.is('shown after pressing again', await first.isVisible(), false);
                await summary.focus();
                await t.page.keyboard.press('Enter');
                t.is('shown after Enter', await first.isVisible(), true);
            }
        },
        {
            id: 'history-fits',
            text: 'With every history open, long commit messages wrap instead of running off the screen',
            async run(t) {
                await t.open();
                await t.page.evaluate(() => document.querySelectorAll('details').forEach(el => { el.open = true; }));
                t.ok('histories are open', await entry(t, 'json-formatter').locator('details li').first().isVisible());
                const width = t.page.viewportSize().width;
                t.ok('page does not scroll sideways', await t.page.evaluate(() => document.documentElement.scrollWidth) <= width);
                t.is('commits cut off', await t.page.locator('details li').evaluateAll((all, w) => all.filter(li => li.getBoundingClientRect().right > w || li.scrollWidth > li.clientWidth + 1).length, width), 0);
            }
        },
        {
            id: 'anchors',
            text: 'The # beside a tool gives a link straight to that entry, and such a link opens there',
            async run(t) {
                await t.open();
                const tools = await toolsJson(t);
                t.is('# links', await t.page.getByRole('link', { name: '#', exact: true }).evaluateAll(all => all.map(a => a.getAttribute('href'))), tools.map(tool => '#' + tool.slug));
                await entry(t, 'dns-lookup').getByRole('link', { name: '#', exact: true }).click();
                t.is('address', new URL(t.page.url()).hash, '#dns-lookup');
                await t.visit(t.page.url());
                const top = await t.until(async () => { const y = (await entry(t, 'dns-lookup').boundingBox()).y; return Math.abs(y) < 100 && { y }; }, 'the entry at the top of the screen');
                t.ok(`entry is at the top of the screen (${Math.round(top.y)}px)`, true);
            }
        },
        {
            id: 'home',
            text: 'The All Tools link opens the homepage, and the source link goes to the GitHub repository',
            async run(t) {
                await t.open();
                t.is('source', await t.page.getByRole('link', { name: 'Source on GitHub' }).getAttribute('href'), 'https://github.com/quietrobotnz/logitrade-html-tools');
                await t.page.getByRole('link', { name: /All Tools$/ }).last().click();
                await t.page.waitForURL('**/index.html');
                t.is('tools listed there', await t.page.locator('#browse li').count(), 18);
            }
        },
        {
            id: 'header-home',
            text: 'The site name in the header opens the homepage',
            change: 'The header is new',
            needs: 'tools.js',
            async run(t) {
                await t.open();
                await t.page.getByRole('banner').getByRole('link', { name: 'tools.julianwyngaard.dev' }).click();
                await t.page.waitForURL('**/index.html');
                t.is('title', await t.page.title(), 'tools.julianwyngaard.dev');
            }
        },
        {
            id: 'without-scripts',
            text: 'With JavaScript off, every entry and its history can still be read',
            context: { javaScriptEnabled: false },
            async run(t) {
                await t.open();
                t.is('entries', await t.page.getByRole('heading', { level: 3 }).count(), 18);
                await entry(t, 'color-picker').getByText(/^Commit history/).click();
                t.ok('history opens', await entry(t, 'color-picker').locator('details li').first().isVisible());
            }
        }
    ]
};
