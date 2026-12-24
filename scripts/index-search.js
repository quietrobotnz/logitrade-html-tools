// ABOUTME: Search for the homepage: filters and ranks tools by name and tags as you type.
// ABOUTME: build-index.js inlines this file into index.html; it reads the tools from the page's own list.

const input = document.getElementById('q');
const hintBox = document.getElementById('hint');
const announce = document.getElementById('announce');
const resultsBox = document.getElementById('results');
const browse = document.getElementById('browse');

const tools = [...browse.querySelectorAll('.index-row')].map(row => ({
    name: row.querySelector('a').textContent,
    href: row.querySelector('a').getAttribute('href'),
    description: row.querySelector('p').textContent,
    category: row.closest('section').querySelector('h2').textContent,
    tags: row.dataset.tags.split(',')
}));

let results = [];
let selected = 0;

// ---- Matching ----

const words = text => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const squash = text => words(text).join('');

// Every typed word must hit the name or a tag. Whole words beat word starts, and names beat tags.
// Descriptions are left out on purpose: they match far too much.
function scoreTool(tool, query) {
    const tokens = words(query);
    const whole = tokens.join('');
    if (!whole) return null;

    const nameWords = words(tool.name);
    const viaTags = new Set();
    let sum = 0;
    let missed = false;

    for (const token of tokens) {
        const exactTag = tool.tags.find(tag => words(tag).includes(token));
        const prefixTag = tool.tags.find(tag => words(tag).some(word => word.startsWith(token)));
        if (nameWords.includes(token)) {
            sum += 5;
        } else if (exactTag) {
            sum += 4;
            viaTags.add(exactTag);
        } else if (nameWords.some(word => word.startsWith(token))) {
            sum += 3;
        } else if (prefixTag) {
            sum += 2;
            viaTags.add(prefixTag);
        } else if (token.length > 2 && squash(tool.name).includes(token)) {
            sum += 1;
        } else {
            missed = true;
        }
    }

    let score = missed ? 0 : sum / tokens.length;

    // Compare without spaces too, so "time zone" finds Timezone and "yml to json" finds that exact tag.
    const phraseTag = tool.tags.find(tag => squash(tag).startsWith(whole));
    if (squash(tool.name).startsWith(whole) && (whole.length > 2 || !score)) {
        score = 6;
        viaTags.clear();
    } else if (tokens.length > 1 && phraseTag) {
        score = Math.max(score, 5.5);
        viaTags.clear();
        viaTags.add(phraseTag);
    }

    return score ? { tool, score, viaTags: [...viaTags] } : null;
}

function search(query) {
    return tools
        .map(tool => scoreTool(tool, query))
        .filter(Boolean)
        .sort((a, b) => b.score - a.score);
}

// ---- Rendering ----

function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
}

// Append the name to the link with the typed words wrapped in <mark>.
function appendMarkedName(link, name, tokens) {
    const lower = name.toLowerCase();
    const marked = new Array(name.length).fill(false);
    for (const token of tokens) {
        const wordStart = lower.search(new RegExp('\\b' + token));
        const at = wordStart >= 0 ? wordStart : token.length > 2 ? lower.indexOf(token) : -1;
        if (at >= 0) marked.fill(true, at, at + token.length);
    }
    for (let i = 0; i < name.length;) {
        let end = i + 1;
        while (end < name.length && marked[end] === marked[i]) end++;
        const text = name.slice(i, end);
        link.append(marked[i] ? element('mark', '', text) : text);
        i = end;
    }
}

function resultRow({ tool, viaTags }, tokens) {
    const row = element('li', 'index-row');
    const link = element('a');
    link.href = tool.href;
    appendMarkedName(link, tool.name, tokens);
    const description = element('p');
    description.append(...viaTags.map(tag => element('span', 'badge', tag)), tool.description);
    row.append(element('span', 'index-cat', tool.category), link, description);
    return row;
}

function showHint() {
    const hit = results[selected];
    if (hit) {
        hintBox.replaceChildren(element('kbd', '', 'Enter'), 'opens', element('b', '', hit.tool.name));
    } else if (!input.value && document.activeElement !== input) {
        hintBox.replaceChildren('Press', element('kbd', '', '/'), 'to search');
    } else {
        hintBox.replaceChildren();
    }
}

function select(index) {
    selected = index;
    resultsBox.querySelectorAll('.index-row').forEach((row, i) => {
        row.classList.toggle('selected', i === index);
        if (i === index) row.scrollIntoView({ block: 'nearest' });
    });
    showHint();
}

function render() {
    const query = input.value.trim();
    results = search(query);
    browse.hidden = Boolean(query);
    resultsBox.hidden = !query;
    resultsBox.replaceChildren();

    if (!query) {
        announce.textContent = '';
        showHint();
    } else if (results.length) {
        const list = element('ul', 'index-list index-results');
        list.append(...results.map(result => resultRow(result, words(query))));
        resultsBox.append(list);
        announce.textContent = `${results.length} ${results.length === 1 ? 'tool' : 'tools'}. Enter opens ${results[0].tool.name}.`;
        select(0);
    } else {
        const empty = element('div', 'index-results index-empty');
        const showAll = element('button', '', `Show all ${tools.length} tools`);
        showAll.addEventListener('click', clearSearch);
        empty.append(element('p', '', `No tool matches “${query}”. Try a shorter word, or go back to the full list.`), showAll);
        resultsBox.append(empty);
        announce.textContent = 'No matching tools';
        showHint();
    }
}

// ---- Events ----

function update() {
    render();
    const query = input.value.trim();
    history.replaceState({}, '', location.pathname + (query ? '?' + new URLSearchParams({ q: query }) : ''));
}

function clearSearch() {
    input.value = '';
    input.focus();
    update();
}

input.addEventListener('input', update);
input.addEventListener('focus', showHint);
input.addEventListener('blur', showHint);

input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Escape' && input.value) {
        e.preventDefault();
        clearSearch();
    } else if (!results.length) {
        return;
    } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        select((selected + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        select((selected - 1 + results.length) % results.length);
    } else if (e.key === 'Enter') {
        e.preventDefault();
        location.href = results[selected].tool.href;
    }
});

document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.target === input) return;
    e.preventDefault();
    input.focus();
    input.select();
});

input.value = new URLSearchParams(location.search).get('q') || '';
// On a phone, focusing would open the keyboard over the list.
if (matchMedia('(hover: hover) and (pointer: fine)').matches) input.focus({ preventScroll: true });
render();
