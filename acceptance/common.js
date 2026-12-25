// ABOUTME: Acceptance criteria that every page must meet; run.js adds them to each tool's own list.
// ABOUTME: Criteria marked change are intended results of the shared themes and script.

const THEMES = ['spec', 'clean', 'workbench'];
const MODES = ['light', 'dark'];

// Runs in the page: visible text whose contrast is under WCAG AA (4.5:1, or 3:1 when large).
function faintText() {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = colour => {
        canvas.clearRect(0, 0, 1, 1);
        canvas.fillStyle = colour;
        canvas.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
    };
    const over = (top, under) => top.slice(0, 3).map((c, i) => c * top[3] + under[i] * (1 - top[3]));
    const luminance = c => {
        const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const background = el => {
        const layers = [];
        for (let e = el; e; e = e.parentElement) {
            const style = getComputedStyle(e);
            if (/url\(|gradient/.test(style.backgroundImage)) return null; // can't be computed
            layers.push(rgba(style.backgroundColor));
        }
        return layers.reverse().reduce((under, layer) => over(layer, under), [255, 255, 255]);
    };
    const faint = [];
    for (const el of document.querySelectorAll('body *')) {
        if (el.closest('[aria-hidden="true"], svg, canvas, dialog:not([open]), :disabled, option')) continue;
        const own = [...el.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.value && !/^(checkbox|radio|range|color|file)$/.test(el.type));
        if (!own || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const style = getComputedStyle(el);
        const under = background(el);
        if (!under) continue;
        const [a, b] = [luminance(over(rgba(style.color), under)), luminance(under)].sort((x, y) => y - x);
        const ratio = (a + 0.05) / (b + 0.05);
        const size = parseFloat(style.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
        if (ratio < (large ? 3 : 4.5)) faint.push(`"${(el.value || el.textContent).trim().slice(0, 30)}" ${ratio.toFixed(1)}:1`);
    }
    return faint;
}

module.exports = [
    {
        id: 'c-loads',
        text: 'The page opens without script errors, with its title and heading',
        async run(t) {
            await t.open();
            await t.page.waitForTimeout(300);
            t.ok('heading is shown', await t.page.locator('h1').isVisible());
            t.has('page title', await t.page.title(), 'tools.julianwyngaard.dev');
        }
    },
    {
        id: 'c-fits',
        text: 'Nothing makes the page scroll sideways',
        async run(t) {
            await t.open();
            await t.page.waitForTimeout(300);
            const [content, screen] = await t.page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
            t.ok(`content ${content}px fits a ${t.page.viewportSize().width}px screen`, content <= t.page.viewportSize().width && screen <= t.page.viewportSize().width);
        }
    },
    {
        id: 'c-looks',
        text: 'Every theme, light and dark, applies, fits the screen and has readable text',
        change: 'Three themes, each in light and dark',
        needs: 'tools.js',
        async run(t) {
            const problems = [];
            const grounds = new Set();
            for (const theme of THEMES) {
                for (const mode of MODES) {
                    await t.open();
                    await t.page.evaluate(([a, b]) => { localStorage.setItem('tools-theme', a); localStorage.setItem('tools-mode', b); }, [theme, mode]);
                    await t.page.reload();
                    await t.page.waitForTimeout(350);
                    const wide = await t.page.evaluate(() => document.documentElement.scrollWidth);
                    if (wide > t.page.viewportSize().width) problems.push(`${theme} ${mode} is ${wide}px wide`);
                    for (const text of await t.page.evaluate(faintText)) problems.push(`${theme} ${mode}: ${text}`);
                    grounds.add(await t.page.evaluate(() => document.documentElement.dataset.theme + getComputedStyle(document.body).backgroundColor));
                }
            }
            t.is('faint text or overflow', problems.slice(0, 6), []);
            t.is('different looks', grounds.size, 6);
        }
    },
    {
        id: 'c-theme-remembered',
        text: 'The chosen theme and light or dark setting are remembered on the next visit',
        change: 'Theme menu in the header',
        needs: 'tools.js',
        async run(t) {
            await t.open();
            t.is('default theme', await t.page.evaluate(() => document.documentElement.dataset.theme), 'spec');
            await t.page.getByLabel('Theme', { exact: true }).selectOption('workbench');
            await t.page.getByLabel('Light or dark').selectOption('dark');
            await t.open();
            t.is('after reopening', await t.page.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.mode]), ['workbench', 'dark']);
        }
    },
    {
        id: 'c-tools-menu',
        text: 'The Tools button lists every tool, and a link in it opens that tool',
        change: 'Tools menu in the header',
        needs: 'tools.js',
        async run(t) {
            await t.open();
            await t.page.getByRole('button', { name: 'Tools', exact: true }).click();
            const links = t.page.locator('dialog li a');
            await links.first().waitFor();
            t.is('tools listed', await links.count(), 18);
            await links.filter({ hasText: 'URL Decoder' }).click();
            await t.until(() => t.page.url().endsWith('/url-decoder.html'), 'URL Decoder to open');
            t.ok('URL Decoder opened', true);
        }
    },
    {
        id: 'c-named',
        text: 'Every control has a name for screen readers',
        change: 'Labels on all controls',
        needs: 'tools.js',
        async run(t) {
            await t.open();
            await t.page.waitForTimeout(300);
            const nameless = await t.page.evaluate(() => [...document.querySelectorAll('button, input, select, textarea, a[href]')]
                .filter(el => el.checkVisibility() && !(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.title || el.labels?.[0]?.textContent.trim() || (/^(BUTTON|A)$/.test(el.tagName) && el.textContent.trim())))
                .map(el => el.outerHTML.slice(0, 80)));
            t.is('controls without a name', nameless, []);
        }
    },
    {
        id: 'c-touch',
        text: 'Buttons and fields are big enough to press: 44px tall on a phone, 24px on a desktop',
        change: 'One size rule for every tool',
        needs: 'tools.js',
        async run(t) {
            await t.open();
            await t.page.waitForTimeout(300);
            const least = t.mobile ? 44 : 24;
            const small = await t.page.evaluate(least => [...document.querySelectorAll('button, select, textarea, input:not([type=checkbox], [type=radio], [type=range], [type=file])')]
                .filter(el => el.checkVisibility() && el.getBoundingClientRect().height < least - 0.5)
                .map(el => `${el.id || el.textContent.trim().slice(0, 20)} ${Math.round(el.getBoundingClientRect().height)}px`), least);
            t.is(`controls under ${least}px`, [...new Set(small)].slice(0, 8), []);
        }
    },
    {
        id: 'c-keyboard',
        text: 'Every control can be reached with Tab and shows where the focus is',
        async run(t) {
            await t.open();
            await t.page.waitForTimeout(300);
            const hidden = [];
            let steps = 0;
            for (; steps < 25; steps++) {
                await t.page.keyboard.press('Tab');
                await t.page.waitForTimeout(150); // rings fade in
                const state = await t.page.evaluate(() => {
                    const el = document.activeElement;
                    if (!el || el === document.body) return null;
                    const look = e => { const s = getComputedStyle(e); return [s.outlineStyle !== 'none' && s.outlineWidth !== '0px' ? s.outline : '', s.boxShadow, s.borderColor, getComputedStyle(e, '::after').outline].join('|'); };
                    const focused = look(el);
                    el.blur();
                    const all = getComputedStyle(el).transition;
                    el.style.transition = 'none';
                    const plain = look(el);
                    el.focus({ focusVisible: true });
                    el.style.transition = '';
                    return { name: (el.id || el.textContent || el.tagName).trim().slice(0, 30), visible: focused !== plain, all };
                });
                if (!state) break;
                if (!state.visible) hidden.push(state.name);
            }
            t.ok(`${steps} controls reached`, steps > 2);
            t.is('controls with no visible focus', hidden, []);
        }
    }
];
