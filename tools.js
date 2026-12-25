// ABOUTME: Shared script for every page: theme and mode, the site header, and createTool(), which
// ABOUTME: gives a tool its shareable URL, saved state, status messages, Copy and Clear.

// Load it in <head>, straight after tools.css and without defer: it sets the theme before
// the page draws, so the wrong one never flashes up.

(() => {
    'use strict';

    const ROOT = new URL('.', document.currentScript.src);
    const THEMES = { spec: 'Spec sheet', clean: 'Clean sheet', workbench: 'Workbench' };
    const MODES = { auto: 'Auto', light: 'Light', dark: 'Dark' };
    const KEYS = { theme: 'tools-theme', mode: 'tools-mode' };
    const MAX_URL_LENGTH = 1500;
    const SAVE_DELAY = 300;

    // ---- Storage ---------------------------------------------------------
    // Storage can be blocked or full. A tool still works then, it just doesn't remember.
    function readStorage(key) {
        try { return localStorage.getItem(key); } catch (e) { return null; }
    }

    function writeStorage(key, value) {
        try { localStorage.setItem(key, value); } catch (e) { /* not worth reporting */ }
    }

    function removeStorage(key) {
        try { localStorage.removeItem(key); } catch (e) { /* not worth reporting */ }
    }

    // ---- Theme and mode --------------------------------------------------
    // docs/looks.html shows a tool in every look at once. It names each frame
    // "look:theme:mode", which wins over the saved choice and is never saved.
    const forced = /^look:(\w+):(\w+)$/.exec(window.name);

    function currentLook() {
        const theme = forced ? forced[1] : readStorage(KEYS.theme);
        const mode = forced ? forced[2] : readStorage(KEYS.mode);
        return {
            theme: Object.hasOwn(THEMES, theme) ? theme : 'spec',
            mode: Object.hasOwn(MODES, mode) ? mode : 'auto'
        };
    }

    function applyLook() {
        const look = currentLook();
        document.documentElement.dataset.theme = look.theme;
        document.documentElement.dataset.mode = look.mode;
        document.querySelectorAll('site-header select').forEach(select => {
            select.value = look[select.dataset.setting];
        });
        // For the few tools that draw in JavaScript, such as diagrams.
        document.dispatchEvent(new CustomEvent('lookchange', { detail: look }));
    }

    applyLook();

    // Another tab changed the theme, or the browser restored this page from its back cache.
    addEventListener('storage', e => {
        if (e.key === null || Object.values(KEYS).includes(e.key)) applyLook();
    });
    addEventListener('pageshow', e => { if (e.persisted) applyLook(); });

    // ---- Site header -----------------------------------------------------
    function element(tag, props, ...children) {
        const el = Object.assign(document.createElement(tag), props);
        el.append(...children);
        return el;
    }

    function settingSelect(setting, label, options) {
        const select = element('select', {}, ...Object.entries(options)
            .map(([value, text]) => element('option', { value }, text)));
        select.dataset.setting = setting;
        select.setAttribute('aria-label', label);
        select.value = currentLook()[setting];
        select.addEventListener('change', () => {
            if (forced) return;
            writeStorage(KEYS[setting], select.value);
            document.documentElement.dataset[setting] = select.value;
            document.dispatchEvent(new CustomEvent('lookchange', {
                detail: { ...document.documentElement.dataset }
            }));
        });
        return select;
    }

    async function toolList() {
        const response = await fetch(new URL('tools.json', ROOT));
        if (!response.ok) throw new Error('tools.json: ' + response.status);
        const { tools, categories } = await response.json();
        return Object.entries(categories)
            .sort(([, a], [, b]) => a.order - b.order)
            .map(([key, category]) => ({
                name: category.name,
                tools: tools.filter(tool => tool.category === key)
            }))
            .filter(group => group.tools.length);
    }

    function toolLink(tool) {
        const link = element('a', { href: new URL(tool.slug + '.html', ROOT) }, tool.name);
        if (link.pathname === location.pathname) link.setAttribute('aria-current', 'page');
        return element('li', {}, link);
    }

    function toolsMenu() {
        const list = element('div');
        const close = element('button', { className: 'small', type: 'button' }, 'Close');
        const menu = element('dialog', { className: 'site-menu' },
            element('div', { className: 'site-menu-top' }, 'Tools', close), list);
        menu.setAttribute('aria-label', 'Tools');
        close.addEventListener('click', () => menu.close());
        menu.addEventListener('click', e => { if (e.target === menu) menu.close(); });

        const open = element('button', { type: 'button' }, 'Tools');
        open.setAttribute('aria-haspopup', 'dialog');
        open.addEventListener('click', async () => {
            menu.showModal();
            if (list.childElementCount) return;
            try {
                const groups = await toolList();
                list.replaceChildren(...groups.flatMap(group => [
                    element('h2', {}, group.name),
                    element('ul', {}, ...group.tools.map(toolLink))
                ]));
            } catch (e) {
                // Leave a way out, and try again the next time it opens.
                list.textContent = 'The list did not load. Use the site name to go to the homepage.';
            }
        });
        return [open, menu];
    }

    // A custom element, so the header is there as the page is parsed and nothing jumps.
    customElements.define('site-header', class extends HTMLElement {
        connectedCallback() {
            if (this.childElementCount) return;
            this.setAttribute('role', 'banner');
            const [open, menu] = toolsMenu();
            this.append(
                element('a', { className: 'site-name', href: new URL('index.html', ROOT) }, 'tools.julianwyngaard.dev'),
                open,
                settingSelect('theme', 'Theme', THEMES),
                settingSelect('mode', 'Light or dark', MODES),
                menu
            );
        }
    });

    // ---- Status ----------------------------------------------------------
    const COPY_FAILED = 'Copy failed — select and copy manually';
    const TOO_LONG = 'URL too long to share';
    let statusTimer = null;

    function showStatus(message, type = 'info') {
        const status = document.getElementById('status');
        clearTimeout(statusTimer);
        status.textContent = message;
        status.className = message ? 'status ' + type : 'status';
        // Errors stay up; everything else clears itself.
        if (message && type !== 'error') statusTimer = setTimeout(() => showStatus(''), 3000);
    }

    // A failed Copy or Share is about the work as it was, so it goes once the work changes.
    function clearStaleError() {
        if ([COPY_FAILED, TOO_LONG].includes(document.getElementById('status').textContent)) showStatus('');
    }

    // ---- Clipboard -------------------------------------------------------
    async function copyText(text, done = 'Copied to clipboard',
        failed = [COPY_FAILED, 'error']) {
        if (!text) {
            showStatus('Nothing to copy');
            return;
        }
        try {
            await navigator.clipboard.writeText(text);
            showStatus(done, 'success');
        } catch (e) {
            // Never claim success we cannot confirm.
            showStatus(...failed);
        }
    }

    // ---- Tool state ------------------------------------------------------
    // Keeps one state object in step with the address bar and localStorage, and wires
    // the #share and #clear buttons. STYLE.md has the full description of the options.
    function createTool(options) {
        const {
            slug,
            sample,                 // state to show on a first visit
            empty,                  // state that Clear goes back to
            getState,               // () => state, read from the page
            setState,               // state => void, puts it on the page and runs the tool
            toParams,               // state => { name: value }; empty values are left out
            fromParams,             // URLSearchParams => state, or null if there is none or it is malformed
            validate = state => state, // saved state => state, or null to ignore it
            fromLegacy = () => null, // string saved before this script => state, or null
            maxUrlLength = MAX_URL_LENGTH,
            liveUrl = true,         // false keeps secrets out of the address bar until Share
            save: remember = true,  // false keeps secrets out of localStorage, and deletes any saved before
            shareWarning = ''       // added to the message after Share
        } = options;
        const key = slug + '-state';
        let timer = null;

        function query(state) {
            const params = new URLSearchParams();
            for (const [name, value] of Object.entries(toParams(state))) {
                if (value !== '' && value !== null && value !== undefined) params.set(name, value);
            }
            // Commas are safe in a query, and links with lists read better with them.
            return params.toString().replace(/%2C/g, ',');
        }

        function setURL(qs) {
            history.replaceState({}, '', qs ? '?' + qs : location.pathname);
        }

        function save() {
            clearTimeout(timer);
            timer = null;
            const state = getState();
            if (remember) writeStorage(key, JSON.stringify({ v: 2, state }));
            if (!liveUrl) {
                setURL(''); // a link shared earlier holds a secret the user has since changed
                return;
            }
            // Past the limit, a clean address is better than one holding older work.
            const qs = query(state);
            setURL(qs.length <= maxUrlLength ? qs : '');
        }

        // Call after every change the user makes.
        function changed() {
            clearStaleError();
            clearTimeout(timer);
            timer = setTimeout(save, SAVE_DELAY);
        }

        function readSaved() {
            const raw = readStorage(key);
            if (raw === null) return null;
            try {
                const saved = JSON.parse(raw);
                if (saved && saved.v === 2) return saved.state ? validate(saved.state) : null;
            } catch (e) { /* not this script's format */ }
            return fromLegacy(raw);
        }

        async function share() {
            if (timer !== null) save(); // or it would run later and undo setURL
            const qs = query(getState());
            if (!qs) {
                showStatus('Nothing to share');
                return;
            }
            if (qs.length > maxUrlLength) {
                showStatus(TOO_LONG, 'error');
                return;
            }
            setURL(qs);
            await copyText(location.origin + location.pathname + '?' + qs, 'URL copied to clipboard',
                ['URL updated — copy from address bar', 'info']);
            if (shareWarning) showStatus(document.getElementById('status').textContent + '. ' + shareWarning, 'warning');
        }

        function clear() {
            setState(empty);
            clearTimeout(timer);
            timer = null;
            removeStorage(key);
            setURL('');
            showStatus('Cleared', 'success');
        }

        if (!remember) removeStorage(key);

        // Precedence: URL, then saved work, then the sample.
        const fromURL = fromParams(new URLSearchParams(location.search));
        const saved = fromURL ? null : readSaved();
        setState(fromURL || saved || sample);
        // An error from running the tool matters more than where the state came from.
        if (fromURL && !document.getElementById('status').textContent) showStatus('Loaded from URL');
        if (saved) save();

        document.getElementById('share').addEventListener('click', share);
        document.getElementById('clear').addEventListener('click', clear);
        // Don't lose the last few keystrokes when the page closes.
        addEventListener('pagehide', () => { if (timer !== null) save(); });

        return { changed };
    }

    window.Tools = { createTool, showStatus, copyText };
})();
