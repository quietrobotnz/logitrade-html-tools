#!/usr/bin/env node
// ABOUTME: Runs each tool's acceptance criteria in a real browser, at desktop and phone size.
// ABOUTME: Needs Playwright on the machine; writes results.json, results.md and screenshots to --out.

// node acceptance/run.js [slug …] [--root dir] [--url site] [--out dir] [--vendor dir] [--jobs n]
//   --root    the site to test (default: this repo). Point it at an older checkout to compare.
//   --url     tests a site that is already online instead, such as https://tools.julianwyngaard.dev.
//             --root must still hold the same version.
//   --vendor  serves https://cdn.jsdelivr.net/npm/<path> from a folder, for machines without the CDN.

const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const args = process.argv.slice(2);
const option = (name, fallback) => {
    const at = args.indexOf('--' + name);
    return at < 0 ? fallback : args.splice(at, 2)[1];
};
const ROOT = path.resolve(option('root', path.join(__dirname, '..')));
const OUT = path.resolve(option('out', path.join(require('os').tmpdir(), 'acceptance')));
const VENDOR = option('vendor', '');
const LIVE = option('url', '').replace(/\/$/, '');
const JOBS = Number(option('jobs', 4));

const SIZES = {
    desktop: { viewport: { width: 1280, height: 800 } },
    mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.wasm': 'application/wasm' };

function serve() {
    const server = http.createServer((req, res) => {
        const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
        if (req.url === '/robots.txt') return res.writeHead(200, { 'content-type': 'text/html' }).end(); // a blank page on this origin
        if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end();
        res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
        fs.createReadStream(file).pipe(res);
    });
    return new Promise(done => server.listen(0, '127.0.0.1', () => done(server)));
}

class NotVerified extends Error {}

// What a criterion's run(t) gets. page is a normal Playwright page.
class Harness {
    constructor({ context, base, slug, size, refreshed }) {
        Object.assign(this, { context, base, slug, size, refreshed, errors: [], seen: [] });
        this.mobile = size === 'mobile';
    }

    // Opens the tool. query is a string ('a=b') or an object of params.
    async open(query = '', slug = this.slug) {
        const qs = typeof query === 'string' ? query : new URLSearchParams(query).toString();
        await this.page.goto(`${this.base}/${slug}.html${qs ? '?' + qs : ''}`);
    }

    async newPage() {
        const page = await this.context.newPage();
        page.on('pageerror', e => this.errors.push(e.message));
        return page;
    }

    // Answers requests to a pattern with a fixture instead of the live service.
    mock(pattern, handler) { return this.context.route(pattern, handler); }

    params() { return new URL(this.page.url()).searchParams; }
    clipboard() { return this.page.evaluate(() => navigator.clipboard.readText()); }
    status() { return this.page.locator('#status').innerText(); }
    storage(key = this.slug + '-state') { return this.page.evaluate(k => localStorage.getItem(k), key); }

    // Presses Share URL and returns the link that lands on the clipboard.
    async share() {
        await this.page.evaluate(() => navigator.clipboard.writeText(''));
        await this.page.getByRole('button', { name: /share/i }).first().click();
        return this.until(() => this.clipboard(), 'a link on the clipboard');
    }

    // Opens a link the way someone else would: with nothing saved in the browser.
    async visit(link) {
        await this.page.goto(`${this.base}/robots.txt`);
        await this.page.evaluate(() => localStorage.clear());
        await this.page.goto(link);
    }

    // Makes the browser refuse clipboard writes, as it does without permission.
    refuseClipboard() {
        return this.page.evaluate(() => {
            navigator.clipboard.writeText = () => Promise.reject(new Error('denied'));
            document.execCommand = () => false;
        });
    }

    // Skips the criterion as not verified when a live service can't be reached from here.
    async needsLive(url) {
        const reached = await fetch(url, { signal: AbortSignal.timeout(5000) }).then(() => true, () => false);
        if (!reached) this.notVerified(`${new URL(url).host} can't be reached from the machine that ran this`);
    }

    // Waits up to 3 s for fn() to return something truthy, and returns it.
    async until(fn, what = 'condition') {
        const end = Date.now() + 3000;
        for (;;) {
            const value = await fn();
            if (value) return value;
            if (Date.now() > end) throw new Error('Timed out waiting for ' + what);
            await this.page.waitForTimeout(40);
        }
    }

    // Records what was seen as evidence, and fails the criterion if it is not what was expected.
    is(what, actual, expected) {
        const show = v => { const s = typeof v === 'string' ? v : String(JSON.stringify(v)); return s.length > 160 ? s.slice(0, 157) + '…' : s; };
        const same = JSON.stringify(actual) === JSON.stringify(expected);
        if (!same) throw new Error(`${what}: expected ${show(expected)}, got ${show(actual)}`);
        this.seen.push(`${what}: ${show(actual)}`);
    }

    has(what, actual, part) {
        const ok = part instanceof RegExp ? part.test(actual) : String(actual).includes(part);
        if (!ok) throw new Error(`${what}: expected to contain ${part}, got ${String(actual).slice(0, 200)}`);
        this.seen.push(`${what} contains ${part}`);
    }

    ok(what, value) {
        if (!value) throw new Error(what + ': no');
        this.seen.push(what);
    }

    notVerified(reason) { throw new NotVerified(reason); }
}

async function newContext(browser, size, options = {}) {
    const context = await browser.newContext({ ...SIZES[size], permissions: ['clipboard-read', 'clipboard-write'], locale: 'en-US', timezoneId: 'UTC', ...options });
    context.setDefaultTimeout(5000);
    // Criteria run side by side but the machine has one clipboard, so each page reads back its own copy.
    await context.addInitScript(() => {
        const write = navigator.clipboard.writeText.bind(navigator.clipboard);
        let copied = '';
        navigator.clipboard.writeText = async text => { await write(text); copied = String(text); };
        navigator.clipboard.readText = async () => copied;
    });
    if (VENDOR) {
        await context.route('https://cdn.jsdelivr.net/npm/**', route => {
            const file = path.join(VENDOR, new URL(route.request().url()).pathname.replace(/^\/npm\//, ''));
            return fs.existsSync(file)
                ? route.fulfill({ path: file, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } })
                : route.abort();
        });
    }
    return context;
}

async function runOne(browser, base, spec, criterion, size) {
    const html = fs.readFileSync(path.join(ROOT, spec.slug + '.html'), 'utf8');
    const refreshed = html.includes('createTool(');
    const result = { slug: spec.slug, id: criterion.id, text: criterion.text, change: criterion.change || '', size, status: 'pass', evidence: '' };
    // An intended change of the refresh can only be true once the tool is converted.
    if (criterion.change && !html.includes(criterion.needs || 'createTool(')) return { ...result, status: 'not built yet' };

    const context = await newContext(browser, size, criterion.context);
    const t = new Harness({ context, base, slug: spec.slug, size, refreshed });
    t.page = await t.newPage();
    try {
        if (spec.setup) await spec.setup(t);
        await criterion.run(t);
        if (t.errors.length) throw new Error('Script error: ' + t.errors[0]);
        if (!t.seen.length) throw new Error('The criterion checked nothing');
    } catch (e) {
        result.status = e instanceof NotVerified ? 'not verified' : 'fail';
        result.evidence = e.message.split('\n').slice(0, 3).join(' ');
    }
    if (t.seen.length && result.status !== 'fail') result.evidence = [...t.seen, result.evidence].filter(Boolean).join('; ');
    const shot = `${spec.slug}/${criterion.id}-${size}.png`;
    await t.page.screenshot({ path: path.join(OUT, shot), scale: 'css', timeout: 10000 }).then(() => { result.shot = shot; }, () => {});
    await context.close();
    return result;
}

function report(results) {
    const count = (list, status) => list.filter(r => r.status === status).length;
    const cell = text => String(text).replace(/\|/g, '\\|').replace(/\s+/g, ' ');
    const slugs = [...new Set(results.map(r => r.slug))];
    const line = list => `${count(list, 'pass')} | ${count(list, 'fail')} | ${count(list, 'not verified')} | ${count(list, 'not built yet')}`;
    const out = ['# Acceptance results', '', '| Tool | Pass | Fail | Not verified | Not built yet |', '|---|---|---|---|---|',
        ...slugs.map(s => `| ${s} | ${line(results.filter(r => r.slug === s))} |`), `| **Total** | ${line(results)} |`];
    for (const slug of slugs) {
        out.push('', `## ${slug}`, '', '| Criterion | Desktop | Mobile | Evidence |', '|---|---|---|---|');
        const mine = results.filter(r => r.slug === slug);
        for (const id of [...new Set(mine.map(r => r.id))]) {
            const [d, m] = ['desktop', 'mobile'].map(size => mine.find(r => r.id === id && r.size === size));
            const evidence = d.status === m.status ? d.evidence : `Desktop: ${d.evidence} Mobile: ${m.evidence}`;
            out.push(`| ${cell(d.text)}${d.change ? ' *(intended change)*' : ''} | ${d.status} | ${m.status} | ${cell(evidence)} |`);
        }
    }
    return out.join('\n') + '\n';
}

async function main() {
    const common = require('./common.js');
    const all = fs.readdirSync(__dirname).filter(f => /\.criteria\.js$/.test(f)).map(f => f.replace('.criteria.js', ''));
    const slugs = args.length ? args : all;
    const specs = slugs.map(slug => {
        const spec = require(`./${slug}.criteria.js`);
        return { ...spec, slug, criteria: [...spec.criteria, ...common.filter(c => !(spec.skipCommon || []).includes(c.id))] };
    });
    const server = await serve();
    const base = LIVE || `http://127.0.0.1:${server.address().port}`;
    const browser = await chromium.launch(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {});
    const queue = specs.flatMap(spec => spec.criteria.flatMap(c => Object.keys(SIZES).map(size => ({ spec, c, size }))));
    const results = new Array(queue.length);
    let next = 0;
    await Promise.all(Array.from({ length: JOBS }, async () => {
        while (next < queue.length) {
            const i = next++;
            const { spec, c, size } = queue[i];
            results[i] = await runOne(browser, base, spec, c, size);
        }
    }));
    await browser.close();
    server.close();

    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1));
    fs.writeFileSync(path.join(OUT, 'results.md'), report(results));
    for (const r of results) if (r.status === 'fail') console.log(`FAIL ${r.slug} ${r.id} ${r.size}: ${r.evidence}`);
    const tally = {};
    for (const r of results) tally[r.status] = (tally[r.status] || 0) + 1;
    console.log(JSON.stringify(tally), '→', path.join(OUT, 'results.md'));
    process.exitCode = tally.fail ? 1 : 0;
}

main();
