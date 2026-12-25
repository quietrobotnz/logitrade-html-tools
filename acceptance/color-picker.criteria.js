// ABOUTME: Acceptance criteria for Color Picker, runnable against the tool before and after the refresh.
// ABOUTME: Expected colours come from the CSS colour formulas; test images are small PNGs built here in code.

const zlib = require('zlib');

const DEFAULT = '#0066cc';
const field = (t, id) => t.page.locator('#' + id);
const button = (t, name) => t.page.getByRole('button', { name });
const square = t => t.page.getByRole('slider', { name: 'Saturation and brightness' });
const hue = t => t.page.getByRole('slider', { name: 'Hue' });
const shown = t => field(t, 'preview-hex').innerText();
const values = async (t, ids) => (await Promise.all(ids.map(id => field(t, id).inputValue()))).join(' ');
const rgb = t => values(t, ['rgb-r', 'rgb-g', 'rgb-b']);
const hsl = t => values(t, ['hsl-h', 'hsl-s', 'hsl-l']);

// Recent colours, newest first, read from the names of their buttons ("Select #rrggbb").
const recents = t => field(t, 'recents-row').getByRole('button').evaluateAll(all => all.map(b => b.getAttribute('aria-label').replace('Select ', '')));
const untilRecents = (t, list) => t.until(async () => (await recents(t)).join() === list.join(), `recent colours ${list}`);

async function typeHex(t, value) {
    await field(t, 'hex-input').fill(value);
    await field(t, 'hex-input').press('Enter');
}

// Presses at one point of an element, moves through others and lets go: finger on a phone, mouse elsewhere.
// Points are fractions of the element's width and height, and may lie outside it.
async function drag(t, target, points) {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    const at = points.map(([x, y]) => ({ x: box.x + x * box.width, y: box.y + y * box.height }));
    if (!t.mobile) {
        await t.page.mouse.move(at[0].x, at[0].y);
        await t.page.mouse.down();
        for (const p of at.slice(1)) await t.page.mouse.move(p.x, p.y, { steps: 4 });
        await t.page.mouse.up();
        return;
    }
    const cdp = await t.context.newCDPSession(t.page);
    const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await touch('touchStart', [at[0]]);
    for (const p of at.slice(1)) await touch('touchMove', [p]);
    await touch('touchEnd', []);
}

// The checksum PNG uses (CRC-32).
function crc32(bytes) {
    let crc = ~0;
    for (const byte of bytes) {
        crc ^= byte;
        for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return ~crc >>> 0;
}

// A PNG file whose pixels come from colour(x, y) => [r, g, b, a].
function png(width, height, colour) {
    const chunk = (type, data) => {
        const body = Buffer.concat([Buffer.from(type), data]);
        const out = Buffer.alloc(body.length + 8);
        out.writeUInt32BE(data.length, 0);
        body.copy(out, 4);
        out.writeUInt32BE(crc32(body), body.length + 4);
        return out;
    };
    const head = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 6, 0, 0, 0]); // 8 bits per channel, RGBA
    head.writeUInt32BE(width, 0);
    head.writeUInt32BE(height, 4);
    const rows = Buffer.alloc((width * 4 + 1) * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) rows.set(colour(x, y), y * (width * 4 + 1) + 1 + x * 4);
    }
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const ORANGE = [255, 128, 0, 255];
const NAVY = [32, 64, 96, 255];
const halves = (width, height) => png(width, height, x => x < width / 2 ? ORANGE : NAVY); // orange left, navy right

const canvas = t => t.page.locator('#image-canvas');

async function openImage(t, buffer, name = 'test.png', mimeType = 'image/png') {
    const chooser = t.page.waitForEvent('filechooser');
    await button(t, 'Pick from image').click();
    await (await chooser).setFiles({ name, mimeType, buffer });
}

// Clicks or taps the image at a fraction of its width and height.
async function pickAt(t, x, y) {
    await canvas(t).waitFor();
    await t.page.waitForTimeout(400); // the page scrolls smoothly to a new image
    await canvas(t).scrollIntoViewIfNeeded();
    const box = await canvas(t).boundingBox();
    const position = { x: x * box.width, y: y * box.height };
    await (t.mobile ? canvas(t).tap({ position }) : canvas(t).click({ position }));
}

// Drops or pastes a file, as the browser would hand it to the page.
function give(t, kind, buffer) {
    return t.page.evaluate(([event, bytes]) => {
        const data = new DataTransfer();
        data.items.add(new File([new Uint8Array(bytes)], 'test.png', { type: 'image/png' }));
        const init = { bubbles: true, cancelable: true };
        document.body.dispatchEvent(event === 'drop'
            ? new DragEvent('drop', { ...init, dataTransfer: data })
            : new ClipboardEvent('paste', { ...init, clipboardData: data }));
    }, [kind, [...buffer]]);
}

// Headless browsers can't show the real screen eyedropper, so stand in for the person using it.
const fakeEyedropper = (t, result) => t.page.addInitScript(colour => {
    window.EyeDropper = class {
        open() { return colour ? Promise.resolve({ sRGBHex: colour }) : Promise.reject(new DOMException('Cancelled', 'AbortError')); }
    };
}, result);

// Opens the tool with this text already saved, as left by an earlier visit.
async function openWithSaved(t, text, query) {
    await t.page.goto(t.base + '/robots.txt'); // a blank page, so no open tool can save over it
    await t.page.evaluate(v => localStorage.setItem('color-picker-state', v), text);
    await t.open(query);
}

module.exports = {
    criteria: [
        {
            id: 'default',
            text: 'A first visit shows the blue #0066cc in every format, with no recent colours',
            async run(t) {
                await t.open();
                t.is('colour', await shown(t), DEFAULT);
                t.is('HEX', await field(t, 'hex-input').inputValue(), DEFAULT);
                t.is('RGB', await rgb(t), '0 102 204');
                t.is('HSL', await hsl(t), '210 100 40');
                t.is('swatch', await field(t, 'swatch-fill').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(0, 102, 204)');
                t.is('hue slider', await hue(t).getAttribute('aria-valuenow'), '210');
                t.is('recent colours', await recents(t), []);
            }
        },
        {
            id: 'hex',
            text: 'Typing a hex colour updates the swatch, RGB, HSL and the picker as you type',
            async run(t) {
                await t.open();
                await field(t, 'hex-input').fill('#663399');
                t.is('RGB', await rgb(t), '102 51 153');
                t.is('HSL', await hsl(t), '270 50 40');
                t.is('swatch', await field(t, 'swatch-fill').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(102, 51, 153)');
                t.is('hue slider', await hue(t).getAttribute('aria-valuenow'), '270');
                t.is('square', await square(t).getAttribute('aria-valuetext'), 'Saturation 67%, brightness 60%');
            }
        },
        {
            id: 'hex-forms',
            text: 'The HEX field accepts any CSS colour: short hex, no #, capitals, names, rgb() and hsl()',
            async run(t) {
                await t.open();
                const forms = {
                    'f80': '#ff8800', '#0AF': '#00aaff', 'C0FFEE': '#c0ffee', ' #123456 ': '#123456', 'rebeccapurple': '#663399',
                    'rgb(255, 0, 128)': '#ff0080', 'hsl(120, 100%, 25%)': '#008000'
                };
                for (const [typed, hex] of Object.entries(forms)) {
                    await typeHex(t, typed);
                    t.is(typed, [await shown(t), await field(t, 'hex-input').inputValue()], [hex, hex]);
                }
            }
        },
        {
            id: 'see-through',
            text: 'A half-transparent colour is shown as it would look on white',
            async run(t) {
                await t.open();
                await typeHex(t, 'rgba(255, 0, 0, 0.2)'); // 0 × 0.2 + 255 × 0.8 = 204
                t.is('colour', await shown(t), '#ffcccc');
            }
        },
        {
            id: 'hex-invalid',
            text: 'Text that is not a colour is marked, changes nothing, and is replaced when you leave the field',
            async run(t) {
                await t.open();
                const look = () => field(t, 'hex-input').evaluate(el => { const s = getComputedStyle(el); return s.backgroundColor + s.borderColor; });
                await field(t, 'hex-input').fill('#ff0000');
                await t.page.waitForTimeout(300);
                const valid = await look();
                await field(t, 'hex-input').fill('blurple');
                await t.until(async () => await look() !== valid, 'the field to look different');
                t.is('colour', await shown(t), '#ff0000');
                await field(t, 'hex-input').blur();
                t.is('field after leaving', await field(t, 'hex-input').inputValue(), '#ff0000');
            }
        },
        {
            id: 'rgb',
            text: 'Editing R, G and B updates the other formats, and a number over 255 counts as 255',
            async run(t) {
                await t.open();
                await field(t, 'rgb-r').fill('255');
                await field(t, 'rgb-g').fill('99');
                await field(t, 'rgb-b').fill('71');
                t.is('hex', await field(t, 'hex-input').inputValue(), '#ff6347');
                t.is('HSL', await hsl(t), '9 100 64');
                await field(t, 'rgb-b').fill('300');
                await field(t, 'rgb-b').press('Enter');
                t.is('RGB', await rgb(t), '255 99 255');
            }
        },
        {
            id: 'hsl',
            text: 'Editing H, S and L updates the other formats, and numbers over the limit count as the limit',
            async run(t) {
                await t.open();
                await field(t, 'hsl-h').fill('120');
                await field(t, 'hsl-s').fill('50');
                await field(t, 'hsl-l').fill('50');
                t.is('hex', await field(t, 'hex-input').inputValue(), '#40bf40');
                t.is('RGB', await rgb(t), '64 191 64');
                await field(t, 'hsl-s').fill('150');
                await field(t, 'hsl-s').press('Enter');
                t.is('hex at full saturation', await shown(t), '#00ff00');
            }
        },
        {
            id: 'blank-number',
            text: 'Emptying a number field changes nothing, and the number returns when you leave the field',
            async run(t) {
                await t.open();
                await field(t, 'rgb-g').fill('');
                t.is('colour', await shown(t), DEFAULT);
                await field(t, 'rgb-g').blur();
                t.is('G', await field(t, 'rgb-g').inputValue(), '102');
            }
        },
        {
            id: 'grey-keeps-hue',
            text: 'Going to grey in the square and back to full colour keeps the hue',
            async run(t) {
                await t.open();
                await typeHex(t, '#808080');
                t.is('hue on grey', await hue(t).getAttribute('aria-valuenow'), '210');
                await drag(t, square(t), [[0.5, 0.5], [1.5, -0.5]]);
                t.is('full colour', await shown(t), '#0080ff');
            }
        },
        {
            id: 'grey-keeps-hue-hsl',
            text: 'Taking S% down to 0 and back up returns to the same colour',
            change: 'It came back red before',
            async run(t) {
                await t.open();
                await field(t, 'hsl-s').fill('0');
                t.is('without saturation', await shown(t), '#666666');
                await field(t, 'hsl-s').fill('100');
                t.is('colour', await shown(t), DEFAULT);
            }
        },
        {
            id: 'square',
            text: 'Dragging in the square, with mouse or finger, sets saturation and brightness, and stops at the edges',
            async run(t) {
                await t.open();
                const top = await t.page.evaluate(() => scrollY);
                await drag(t, square(t), [[0.5, 0.5], [0.3, 0.2], [-0.2, -0.2]]);
                t.is('past the top left corner', await shown(t), '#ffffff');
                await drag(t, square(t), [[0.5, 0.5], [1.2, -0.2]]);
                t.is('past the top right corner', await shown(t), '#0080ff');
                await drag(t, square(t), [[0.5, 0.5], [0.5, 1.2]]);
                t.is('past the bottom', await shown(t), '#000000');
                await drag(t, square(t), [[0.1, 0.1], [0.5, 0.5]]);
                t.has('halfway', await square(t).getAttribute('aria-valuetext'), /^Saturation (49|50|51)%, brightness (49|50|51)%$/);
                if (t.mobile) t.ok('the page did not scroll under the finger', await t.page.evaluate(() => scrollY) - top < 5);
            }
        },
        {
            id: 'hue-slider',
            text: 'Dragging the hue slider changes the hue and keeps saturation and brightness',
            async run(t) {
                await t.open();
                await drag(t, hue(t), [[0.2, 0.5], [0.5, 0.5]]);
                t.has('hue in the middle', await hue(t).getAttribute('aria-valuenow'), /^(179|180|181)$/);
                t.has('colour', await shown(t), /^#00c[9-d]c[9-d]$/);
                await drag(t, hue(t), [[0.5, 0.5], [-0.1, 0.5]]);
                t.is('past the left end', await shown(t), '#cc0000');
            }
        },
        {
            id: 'right-click',
            text: 'Right-clicking the square does not start a drag',
            async run(t) {
                await t.open();
                const box = await square(t).boundingBox();
                await t.page.mouse.move(box.x + 20, box.y + 20);
                await t.page.mouse.down({ button: 'right' });
                await t.page.mouse.move(box.x + 100, box.y + 100);
                await t.page.mouse.up({ button: 'right' });
                await t.page.mouse.move(box.x + 60, box.y + 60);
                t.is('colour', await shown(t), DEFAULT);
            }
        },
        {
            id: 'square-keys',
            text: 'Arrow keys move the square by 1%, or by 10% with Shift, and stop at the edge',
            async run(t) {
                await t.open();
                const now = () => square(t).getAttribute('aria-valuetext');
                await square(t).press('ArrowLeft');
                t.is('Left', await now(), 'Saturation 99%, brightness 80%');
                await square(t).press('ArrowRight');
                await square(t).press('ArrowRight');
                t.is('Right, past the edge', await now(), 'Saturation 100%, brightness 80%');
                await square(t).press('ArrowUp');
                t.is('Up', await now(), 'Saturation 100%, brightness 81%');
                await square(t).press('ArrowDown');
                await square(t).press('Shift+ArrowDown');
                t.is('Shift and Down', await now(), 'Saturation 100%, brightness 70%');
                await square(t).press('Shift+ArrowLeft');
                t.is('Shift and Left', await now(), 'Saturation 90%, brightness 70%');
                t.is('colour', await shown(t), '#1262b3');
            }
        },
        {
            id: 'hue-keys',
            text: 'Arrow keys move the hue by 1 degree, or by 10 with Shift, and stop at 0 and 360',
            async run(t) {
                await t.open();
                const now = () => hue(t).getAttribute('aria-valuenow');
                await hue(t).press('ArrowRight');
                t.is('Right', await now(), '211');
                await hue(t).press('Shift+ArrowLeft');
                t.is('Shift and Left', await now(), '201');
                for (let i = 0; i < 17; i++) await hue(t).press('Shift+ArrowUp');
                t.is('far right', await now(), '360');
                t.is('colour at 360', await shown(t), '#cc0000');
            }
        },
        {
            id: 'copy',
            text: 'The three Copy buttons copy the hex, rgb() and hsl() forms of the colour',
            async run(t) {
                await t.open();
                await typeHex(t, 'tomato');
                const expected = ['#ff6347', 'rgb(255, 99, 71)', 'hsl(9, 100%, 64%)'];
                for (let i = 0; i < 3; i++) {
                    await t.until(async () => { // presses again if another run wrote to the shared clipboard in between
                        await button(t, /copy/i).nth(i).click();
                        await t.page.waitForTimeout(50);
                        return await t.clipboard() === expected[i];
                    }, expected[i]);
                    t.ok(`copied ${expected[i]}`, true);
                }
                t.has('message', await t.status(), /^Copied/);
            }
        },
        {
            id: 'copy-fails',
            text: 'If the browser refuses the clipboard, Copy says it failed',
            async run(t) {
                await t.open();
                await t.refuseClipboard();
                await button(t, /copy/i).first().click();
                await t.until(async () => /^Copy failed/.test(await t.status()), 'the message');
                t.has('message', await t.status(), /^Copy failed . select and copy manually$/);
            }
        },
        {
            id: 'eyedropper',
            text: 'Pick from screen uses the colour picked with the browser’s eyedropper (stand-in used for the test)',
            async run(t) {
                await fakeEyedropper(t, '#336699');
                await t.open();
                await button(t, /Pick from screen/).click();
                await t.until(async () => await shown(t) === '#336699', 'the colour');
                await untilRecents(t, ['#336699']);
                t.is('RGB', await rgb(t), '51 102 153');
                t.has('message', await t.status(), '#336699');
            }
        },
        {
            id: 'eyedropper-cancelled',
            text: 'Cancelling the eyedropper changes nothing and shows no error',
            async run(t) {
                await fakeEyedropper(t, null);
                await t.open();
                await button(t, /Pick from screen/).click();
                await t.page.waitForTimeout(200);
                t.is('colour', await shown(t), DEFAULT);
                t.is('message', await t.status(), '');
            }
        },
        {
            id: 'no-eyedropper',
            text: 'In a browser without a screen eyedropper the button is hidden and a note suggests an image instead',
            async run(t) {
                await t.page.addInitScript(() => { delete window.EyeDropper; });
                await t.open();
                t.is('button shown', await button(t, /Pick from screen/).isVisible(), false);
                t.is('note shown', await t.page.getByText(/doesn.t support the screen eyedropper/).isVisible(), true);
            }
        },
        {
            id: 'image',
            text: 'Pick from image opens an image, and clicking or tapping it picks the colour there',
            async run(t) {
                await t.open();
                await openImage(t, halves(200, 100));
                await pickAt(t, 0.25, 0.5);
                t.is('left half', await shown(t), '#ff8000');
                t.is('message', await t.status(), 'Picked #ff8000');
                await pickAt(t, 0.75, 0.5);
                t.is('right half', await shown(t), '#204060');
                await untilRecents(t, ['#204060', '#ff8000']);
                t.ok('both are in the recent colours', true);
            }
        },
        {
            id: 'image-scaled',
            text: 'Picking is accurate in an image shrunk to fit the screen, even one over 4,096 pixels wide',
            async run(t) {
                await t.open();
                for (const width of [1500, 5000]) {
                    // Navy only in a narrow stripe from 80% to 84% of the width.
                    await openImage(t, png(width, width * 0.15, x => x >= width * 0.8 && x < width * 0.84 ? NAVY : ORANGE));
                    await t.until(async () => await canvas(t).evaluate(c => c.width) === Math.min(width, 4096), 'the image');
                    t.ok(`${width}px image fits the screen`, (await canvas(t).boundingBox()).width <= t.page.viewportSize().width);
                    await pickAt(t, 0.82, 0.5);
                    t.is(`stripe in the ${width}px image`, await shown(t), '#204060');
                    await pickAt(t, 0.77, 0.5);
                    t.is('just left of it', await shown(t), '#ff8000');
                    await pickAt(t, 0.87, 0.5);
                    t.is('just right of it', await shown(t), '#ff8000');
                }
            }
        },
        {
            id: 'image-see-through',
            text: 'A half-transparent pixel is picked as it would look on white',
            async run(t) {
                await t.open();
                await openImage(t, png(100, 100, () => [255, 0, 0, 51])); // 51 of 255 is 20%
                await pickAt(t, 0.5, 0.5);
                t.is('colour', await shown(t), '#ffcccc');
            }
        },
        {
            id: 'loupe',
            text: 'Moving over the image shows a magnifier and the colour under the pointer, without picking it',
            async run(t) {
                await t.open();
                await openImage(t, halves(200, 100));
                await canvas(t).waitFor();
                await t.page.waitForTimeout(400);
                t.is('magnifier at first', await field(t, 'loupe').isVisible(), false);
                const box = await canvas(t).boundingBox();
                await t.page.mouse.move(box.x + 150, box.y + 50);
                t.is('magnifier', await field(t, 'loupe').isVisible(), true);
                t.is('colour under the pointer', await field(t, 'image-pick-hex').innerText(), '#204060');
                t.is('middle of the magnifier', await field(t, 'loupe-canvas').evaluate(c => [...c.getContext('2d').getImageData(55, 55, 1, 1).data]), NAVY);
                t.is('chosen colour', await shown(t), DEFAULT);
                await t.page.mouse.move(box.x + 50, box.y - 30);
                t.is('magnifier after leaving', await field(t, 'loupe').isVisible(), false);
            }
        },
        {
            id: 'image-close',
            text: 'Close or Esc puts the image away',
            async run(t) {
                await t.open();
                await openImage(t, halves(200, 100));
                await canvas(t).waitFor();
                await button(t, 'Close').click();
                t.is('after Close', await canvas(t).isVisible(), false);
                await openImage(t, halves(200, 100));
                await canvas(t).waitFor();
                await t.page.keyboard.press('Escape');
                t.is('after Esc', await canvas(t).isVisible(), false);
            }
        },
        {
            id: 'image-drop',
            text: 'An image dropped anywhere on the page opens for picking',
            async run(t) {
                await t.open();
                await give(t, 'drop', halves(200, 100));
                await pickAt(t, 0.75, 0.5);
                t.is('colour', await shown(t), '#204060');
            }
        },
        {
            id: 'image-paste',
            text: 'A pasted image opens for picking',
            async run(t) {
                await t.open();
                await give(t, 'paste', halves(200, 100));
                await pickAt(t, 0.75, 0.5);
                t.is('colour', await shown(t), '#204060');
            }
        },
        {
            id: 'image-bad',
            text: 'A file that is not an image, or a damaged image, is refused with a message',
            async run(t) {
                await t.open();
                await openImage(t, Buffer.from('hello'), 'notes.txt', 'text/plain');
                await t.until(async () => await t.status() === 'That file is not an image', 'the message about a text file');
                await openImage(t, Buffer.from('not really a PNG'));
                await t.until(async () => await t.status() === 'Could not load that image', 'the message about a damaged image');
                t.is('image area shown', await canvas(t).isVisible(), false);
            }
        },
        {
            id: 'image-bad-cleared',
            text: 'The message about a bad image goes away once a colour is chosen another way',
            async run(t) {
                await t.open();
                await openImage(t, Buffer.from('hello'), 'notes.txt', 'text/plain');
                await t.until(async () => await t.status() === 'That file is not an image', 'the message about a text file');
                await typeHex(t, '#ff6347');
                t.is('message', await t.status(), '');
            }
        },
        {
            id: 'recents',
            text: 'The last eight colours are kept, newest first, and choosing one again moves it to the front',
            async run(t) {
                await t.open();
                const picked = ['#110000', '#220000', '#330000', '#440000', '#550000', '#660000', '#770000', '#880000', '#990000'];
                for (let i = 0; i < picked.length; i++) {
                    await typeHex(t, picked[i]);
                    await t.until(async () => (await recents(t))[0] === picked[i], picked[i] + ' in the recent colours');
                }
                const newest = picked.slice(1).reverse();
                t.is('recent colours', await recents(t), newest);
                await button(t, 'Select #550000').click();
                t.is('colour', await shown(t), '#550000');
                await untilRecents(t, ['#550000', ...newest.filter(c => c !== '#550000')]);
                t.is('still eight', (await recents(t)).length, 8);
            }
        },
        {
            id: 'recents-settled',
            text: 'Stepping quickly through values records only the colour you stop on',
            async run(t) {
                await t.open();
                await field(t, 'rgb-r').focus();
                for (let i = 0; i < 5; i++) await t.page.keyboard.press('ArrowUp');
                await untilRecents(t, ['#0566cc']);
                t.is('recent colours', await recents(t), ['#0566cc']);
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same colour, even straight after typing it',
            async run(t) {
                await t.open();
                await field(t, 'hex-input').fill('#c0ffee');
                const link = await t.share();
                await t.until(async () => await t.status() === 'URL copied to clipboard', 'the message');
                t.is('color in the link', new URL(link).searchParams.get('color').replace('#', ''), 'c0ffee');
                await t.visit(link);
                t.is('colour', await shown(t), '#c0ffee');
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share says to copy from the address bar, which holds the link',
            async run(t) {
                await t.open();
                await typeHex(t, '#c0ffee');
                await t.refuseClipboard();
                await button(t, 'Share URL').click();
                await t.until(async () => /URL updated . copy from address bar/.test(await t.status()), 'the message');
                t.is('address', t.params().get('color'), 'c0ffee');
            }
        },
        {
            id: 'old-link',
            text: 'Existing links open their colour: six digits, three digits, or with a #',
            async run(t) {
                for (const [query, hex] of [['color=663399', '#663399'], ['color=%23FF6347', '#ff6347'], ['color=f80', '#ff8800']]) {
                    await t.open(query);
                    t.is(query, await shown(t), hex);
                }
                t.is('message', await t.status(), 'Loaded from URL');
            }
        },
        {
            id: 'bad-link',
            text: 'A link with a bad colour opens the default colour',
            async run(t) {
                for (const query of ['color=zzzzzz', 'color=', 'color=12345', 'color=%25', 'colour=ff0000']) {
                    await t.open(query);
                    t.is(query, await shown(t), DEFAULT);
                }
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows the colour, so a bookmark holds what is on screen',
            async run(t) {
                await t.open();
                await typeHex(t, '#663399');
                await t.until(() => t.params().get('color') === '663399', 'the address to update');
                await drag(t, square(t), [[0.5, 0.5], [0.5, 1.2]]);
                await t.until(() => t.params().get('color') === '000000', 'the address to follow the square');
                t.is('address', t.params().get('color'), '000000');
            }
        },
        {
            id: 'saved',
            text: 'The colour and recent colours are still there after closing and reopening the page',
            async run(t) {
                await t.open();
                await typeHex(t, '#ff6347');
                await untilRecents(t, ['#ff6347']);
                await typeHex(t, '#663399');
                await untilRecents(t, ['#663399', '#ff6347']);
                await t.page.waitForTimeout(400);
                await t.open('', 'index');
                await t.open();
                t.is('colour', await shown(t), '#663399');
                t.is('recent colours', await recents(t), ['#663399', '#ff6347']);
            }
        },
        {
            id: 'saved-old',
            text: 'The colour and recent colours saved before the refresh still load, skipping any that are damaged',
            async run(t) {
                await openWithSaved(t, '{"hex":"#ff6347","recents":["#ff6347","#oops","#663399"]}');
                t.is('colour', await shown(t), '#ff6347');
                t.is('recent colours', await recents(t), ['#ff6347', '#663399']);
                await openWithSaved(t, '{"hex":');
                t.is('colour when all of it is damaged', await shown(t), DEFAULT);
            }
        },
        {
            id: 'link-keeps-recents',
            text: 'Opening a link shows its colour and keeps your own recent colours',
            async run(t) {
                await t.open();
                await typeHex(t, '#ff6347');
                await untilRecents(t, ['#ff6347']);
                await t.page.waitForTimeout(400);
                await t.open('color=663399');
                t.is('colour', await shown(t), '#663399');
                t.is('recent colours', await recents(t), ['#ff6347']);
                await typeHex(t, '#c0ffee');
                await untilRecents(t, ['#c0ffee', '#ff6347']);
            }
        },
        {
            id: 'reset',
            text: 'Reset goes back to #0066cc and empties the recent colours, the address and the saved work',
            change: 'There was no Reset before',
            async run(t) {
                await t.open('color=ff6347');
                await typeHex(t, '#663399');
                await untilRecents(t, ['#663399']);
                await button(t, /^(Reset|Clear)$/).click();
                t.is('colour', await shown(t), DEFAULT);
                t.is('recent colours', await recents(t), []);
                await t.page.waitForTimeout(1200); // nothing left waiting may bring the old work back
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
            }
        }
    ]
};
