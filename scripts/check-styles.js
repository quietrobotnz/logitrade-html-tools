#!/usr/bin/env node
// ABOUTME: Fails the build if a theme is hard to read or a tool sets its own fixed colours.
// ABOUTME: Checks the tokens in tools.css and the inline <style> of every page that links it.

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(ROOT, 'tools.css'), 'utf8');
const problems = [];

// ---- Contrast ----

// Text on its background, and the lowest ratio allowed (WCAG AA).
const PAIRS = [
    ['ink', 'surface'], ['ink', 'surface-alt'], ['ink', 'surface-hover'], ['ink', 'bar'],
    ['muted', 'surface'], ['muted', 'surface-alt'],
    ['link', 'surface'], ['link', 'surface-alt'],
    ['on-primary', 'primary'], ['on-primary', 'primary-dark'],
    ['selected-ink', 'selected-bg'],
    ['ok-ink', 'ok-bg'], ['warn-ink', 'warn-bg'], ['err-ink', 'err-bg'], ['info-ink', 'info-bg']
];
const MIN_CONTRAST = 4.5;

function tokens(selector) {
    const found = {};
    const pattern = /([^{}]+)\{([^{}]*)\}/g;
    for (const [, name, body] of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(pattern)) {
        if (name.trim() !== selector) continue;
        for (const [, token, value] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) found[token] = value.trim();
    }
    return found;
}

function hexFor(values, token, mode) {
    const value = values[token] || '';
    const pair = value.match(/^light-dark\((#\w+),\s*(#\w+)\)$/);
    const hex = pair ? pair[mode === 'light' ? 1 : 2] : value;
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) throw new Error(`tools.css: --${token} must be a hex colour or light-dark(#…, #…), not "${value}"`);
    return hex;
}

function luminance(hex) {
    const digits = hex.length === 4 ? [...hex.slice(1)].map(c => c + c) : hex.slice(1).match(/../g);
    const [r, g, b] = digits.map(d => parseInt(d, 16) / 255)
        .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high + 0.05) / (low + 0.05);
}

const base = tokens(':root');
const themes = { spec: base };
for (const [, name] of css.matchAll(/:root\[data-theme="(\w+)"\]/g)) {
    themes[name] = { ...base, ...tokens(`:root[data-theme="${name}"]`) };
}

for (const [name, values] of Object.entries(themes)) {
    for (const mode of ['light', 'dark']) {
        for (const [text, background] of PAIRS) {
            const ratio = contrast(hexFor(values, text, mode), hexFor(values, background, mode));
            if (ratio < MIN_CONTRAST) {
                problems.push(`tools.css: ${name} ${mode}: --${text} on --${background} is ${ratio.toFixed(2)}:1, needs ${MIN_CONTRAST}:1`);
            }
        }
    }
}

// ---- Fixed colours in tools ----

// A colour is fine inside light-dark(), or on a line marked "fixed:" with the reason.
const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(|:\s*(?:white|black)\b/i;
const waiting = [];

for (const { slug } of JSON.parse(fs.readFileSync(path.join(ROOT, 'tools.json'), 'utf8')).tools) {
    const file = `${slug}.html`;
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
    if (!html.includes('href="tools.css"')) {
        waiting.push(slug);
        continue;
    }
    if (!html.includes('<script src="tools.js"></script>')) problems.push(`${file}: links tools.css but not tools.js`);

    let inStyle = false;
    html.split('\n').forEach((line, i) => {
        if (line.includes('<style>')) inStyle = true;
        if (line.includes('</style>')) inStyle = false;
        if (inStyle && !/light-dark\(|fixed:/.test(line) && COLOUR.test(line)) {
            problems.push(`${file}:${i + 1}: fixed colour, use a token or light-dark(): ${line.trim()}`);
        }
    });
}

if (waiting.length) console.log(`Not on the shared styles yet (${waiting.length}): ${waiting.join(', ')}`);
if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
}
console.log(`Checked ${Object.keys(themes).length} themes in light and dark`);
