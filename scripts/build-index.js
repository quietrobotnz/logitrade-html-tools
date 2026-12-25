#!/usr/bin/env node
// ABOUTME: Generates index.html from tools.json metadata
// ABOUTME: Groups tools by category into a searchable listing page styled by tools.css

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TOOLS_JSON = path.join(ROOT, 'tools.json');
const SEARCH_JS = path.join(__dirname, 'index-search.js');
const OUTPUT = path.join(ROOT, 'index.html');

function escapeHtml(text) {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function loadTools() {
    const data = JSON.parse(fs.readFileSync(TOOLS_JSON, 'utf8'));
    for (const tool of data.tools) {
        const ok = Array.isArray(tool.tags) && tool.tags.length > 0
            && tool.tags.every(t => typeof t === 'string' && /^[a-z0-9]+( [a-z0-9]+)*$/.test(t));
        if (!ok) throw new Error(`tools.json: "${tool.slug}" needs a "tags" array of lowercase words or phrases`);
    }
    return data;
}

// True of every tool, so it says nothing on a page that lists them all.
function indexDescription(tool) {
    return tool.description.replace(/ Shareable via URL\.$/, '');
}

function groupByCategory(tools, categories) {
    const grouped = {};

    // Initialize all categories
    for (const [key, cat] of Object.entries(categories)) {
        grouped[key] = { ...cat, key, tools: [] };
    }

    // Add tools to their categories
    for (const tool of tools) {
        const cat = tool.category || 'misc';
        if (!grouped[cat]) {
            grouped[cat] = { name: cat, order: 50, key: cat, tools: [] };
        }
        grouped[cat].tools.push(tool);
    }

    // Sort and filter empty categories
    return Object.values(grouped)
        .filter(cat => cat.tools.length > 0)
        .sort((a, b) => a.order - b.order);
}

function generateHTML(categories, searchScript) {
    const toolsList = categories.map(cat => {
        const toolItems = cat.tools.map(tool => `
            <li class="index-row" data-tags="${escapeHtml(tool.tags.join(','))}">
                <a href="${tool.slug}.html">${escapeHtml(tool.name)}</a>
                <p>${escapeHtml(indexDescription(tool))}</p>
            </li>`).join('');

        return `
        <section class="index-group">
            <h2>${escapeHtml(cat.name)}</h2>
            <ul class="index-list">${toolItems}
            </ul>
        </section>`;
    }).join('\n');

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>tools.julianwyngaard.dev</title>
    <link rel="stylesheet" href="tools.css">
    <script src="tools.js"></script>
    <noscript><style>.finder { display: none; }</style></noscript>
</head>
<body>
    <site-header></site-header>
    <h1>Developer tools that run in your browser</h1>

    <div class="finder" role="search">
        <input type="search" id="q" aria-label="Search tools" placeholder="Search tools" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go">
        <div class="finder-hint" id="hint" aria-hidden="true"></div>
    </div>
    <div id="announce" class="visually-hidden" role="status" aria-live="polite"></div>

    <main>
        <div id="results" hidden></div>
        <div id="browse">${toolsList}
        </div>
    </main>

    <p class="lede index-about">These are utility and experimental low-stakes tools written predominantly by LLMs. The <a href="colophon.html">colophon</a> lists commit messages and transcripts for every tool.</p>

    <footer>
        <a href="https://github.com/quietrobotnz/logitrade-html-tools">Source on GitHub</a> |
        <a href="colophon.html">Colophon</a>
    </footer>

    <script>
${searchScript.trimEnd()}
    </script>
</body>
</html>
`;
}

function main() {
    const data = loadTools();
    const categories = groupByCategory(data.tools, data.categories);
    const html = generateHTML(categories, fs.readFileSync(SEARCH_JS, 'utf8'));

    fs.writeFileSync(OUTPUT, html);
    console.log(`Generated index.html with ${data.tools.length} tools in ${categories.length} categories`);
}

main();
