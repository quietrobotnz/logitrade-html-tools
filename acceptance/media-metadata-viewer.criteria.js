// ABOUTME: Acceptance criteria for Media Metadata Viewer, runnable against the tool before and after the refresh.
// ABOUTME: The photos, sound and video are built here byte by byte, so every expected value is known in advance.

const zlib = require('zlib');

const button = (t, name) => t.page.getByRole('button', { name, exact: true });
const badge = t => t.page.locator('#kind-badge').innerText();

// The metadata table as { field: value }. Section headings are cells across both columns and are left out.
const table = t => t.page.locator('#meta-body').evaluate(body => Object.fromEntries(
    [...body.rows].filter(r => r.cells.length === 2).map(r => [...r.cells].map(c => c.textContent.trim()))));
const sections = t => t.page.locator('#meta-body').evaluate(body => [...body.rows].filter(r => r.cells.length === 1).map(r => r.textContent.trim()));

// Waits until the table is about the named file, then returns it.
const tableFor = (t, name) => t.until(async () => {
    const rows = await table(t);
    return rows['File name'] === name && rows;
}, `the details of ${name}`);

// Opens the tool on its sample, and waits for it: the sample is drawn a moment after the page opens.
async function start(t) {
    await t.open();
    return tableFor(t, 'sample.png');
}

const FILE = (name, mimeType, buffer) => ({ name, mimeType, buffer });

async function openFile(t, file) {
    await t.page.locator('#file').setInputFiles(file);
    return tableFor(t, file.name);
}

async function loadUrl(t, url) {
    await t.page.getByLabel('Media URL').fill(url);
    await button(t, 'Load').click();
}

// Answers every request for media.example with one response. Without cors, only pages on
// media.example may read the file; others may just show it.
const HOST = 'https://media.example/';
const serve = (t, { body = '', contentType = 'image/png', status = 200, cors = true, wait = 0 }) => t.mock(HOST + '**', async route => {
    await new Promise(done => setTimeout(done, wait));
    await route.fulfill({ status, contentType, body, headers: { 'access-control-allow-origin': cors ? '*' : 'https://media.example' } }).catch(() => {});
});

// ---- Files -----------------------------------------------------------

const u16 = n => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const zeros = n => Buffer.alloc(n);

// The checksum PNG uses (CRC-32).
function crc32(bytes) {
    let crc = ~0;
    for (const byte of bytes) {
        crc ^= byte;
        for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return ~crc >>> 0;
}

// A plain red PNG, 8 bits per channel, RGB, at 300 DPI (11,811 pixels per metre), with an Author text.
function png(width = 40, height = 30) {
    const chunk = (type, data) => {
        const body = Buffer.concat([Buffer.from(type), data]);
        return Buffer.concat([u32(data.length), body, u32(crc32(body))]);
    };
    const row = Buffer.concat([zeros(1), Buffer.alloc(width * 3, Buffer.from([255, 0, 0]))]);
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', Buffer.concat([u32(width), u32(height), Buffer.from([8, 2, 0, 0, 0])])),
        chunk('pHYs', Buffer.concat([u32(11811), u32(11811), Buffer.from([1])])),
        chunk('tEXt', Buffer.from('Author\0Zoë <b>Ngata</b>', 'latin1')),
        chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(height).fill(row)))),
        chunk('IEND', zeros(0))
    ]);
}

// 1.5 seconds of silence: PCM, one channel, 8,000 samples a second, 8 bits each.
function wav() {
    const head = Buffer.alloc(44);
    head.write('RIFF', 0);
    head.writeUInt32LE(36 + 12000, 4);
    head.write('WAVEfmt ', 8);
    head.writeUInt32LE(16, 16);
    head.writeUInt16LE(1, 20);
    head.writeUInt16LE(1, 22);
    head.writeUInt32LE(8000, 24);
    head.writeUInt32LE(8000, 28);
    head.writeUInt16LE(1, 32);
    head.writeUInt16LE(8, 34);
    head.write('data', 36);
    head.writeUInt32LE(12000, 40);
    return Buffer.concat([head, Buffer.alloc(12000, 128)]);
}

const box = (type, ...parts) => {
    const body = Buffer.concat(parts);
    return Buffer.concat([u32(body.length + 8), Buffer.from(type, 'latin1'), body]);
};
const ftyp = (major, ...brands) => box('ftyp', Buffer.from(major), u32(512), ...brands.map(b => Buffer.from(b)));

// An MP4 that lists a 1920 × 1080 video track and an English sound track, both 75.5 seconds long.
// It holds no pictures, so the browser can't play it, but its description is complete.
function mp4({ filler = 0 } = {}) {
    const language = [...'eng'].reduce((sum, c) => sum * 32 + c.charCodeAt(0) - 96, 0);
    const track = (handler, codec, timescale, width, height, lang) => box('trak',
        box('tkhd', zeros(76), u32(width * 65536), u32(height * 65536)),
        box('mdia',
            box('mdhd', zeros(12), u32(timescale), u32(timescale * 75.5), u16(lang), u16(0)),
            box('hdlr', zeros(8), Buffer.from(handler), zeros(13)),
            box('minf', box('stbl', box('stsd', u32(0), u32(1), box(codec, zeros(78)))))));
    return Buffer.concat([
        ftyp('isom', 'isom', 'avc1'),
        box('mdat', zeros(filler)),
        box('moov',
            box('mvhd', zeros(12), u32(1000), u32(75500), zeros(80)),
            track('vide', 'avc1', 30000, 1920, 1080, 21956), // 21956 spells "und": no language given
            track('soun', 'mp4a', 48000, 0, 0, language))
    ]);
}

// Tags for a photo taken at 41°17'12"S 174°46'34"E, as a camera writes them (TIFF, big-endian).
function exif({ artist = 'Zoe' } = {}) {
    const text = s => ({ type: 2, count: s.length + 1, data: Buffer.from(s + '\0') });
    const fractions = (...list) => ({ type: 5, count: list.length, data: Buffer.concat(list.map(([a, b]) => Buffer.concat([u32(a), u32(b)]))) });
    const pointer = at => ({ type: 4, count: 1, data: u32(at) });
    const directory = (at, entries) => {
        let extra = zeros(0);
        const dataAt = at + 2 + entries.length * 12 + 4;
        const rows = entries.map(([tag, { type, count, data }]) => {
            let value = Buffer.concat([data, zeros(4)]).subarray(0, 4);
            if (data.length > 4) {
                value = u32(dataAt + extra.length);
                extra = Buffer.concat([extra, data, zeros(data.length % 2)]);
            }
            return Buffer.concat([u16(tag), u16(type), u32(count), value]);
        });
        return Buffer.concat([u16(entries.length), ...rows, u32(0), extra]);
    };
    const camera = directory(1000, [
        [0x829a, fractions([1, 250])], // ExposureTime
        [0x829d, fractions([28, 10])], // FNumber
        [0x9003, text('2024:05:17 10:20:30')] // DateTimeOriginal
    ]);
    const gps = directory(2000, [
        [1, text('S')], [2, fractions([41, 1], [17, 1], [12, 1])],
        [3, text('E')], [4, fractions([174, 1], [46, 1], [34, 1])]
    ]);
    const main = directory(8, [
        [0x010f, text('Acme Optics')], [0x0110, text('Model Seven')], [0x013b, text(artist)],
        [0x8769, pointer(1000)], [0x8825, pointer(2000)]
    ]);
    const tiff = Buffer.alloc(2000 + gps.length);
    tiff.write('MM\0*', 0, 'latin1');
    tiff.writeUInt32BE(8, 4);
    main.copy(tiff, 8);
    camera.copy(tiff, 1000);
    gps.copy(tiff, 2000);
    return Buffer.concat([Buffer.from('Exif\0\0'), tiff]);
}

const xmp = () => Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
    + '<rdf:Description rdf:about="" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" photoshop:Credit="Harbour Agency"/></rdf:RDF></x:xmpmeta>');

function iptc() {
    const headline = 'Ferry at dusk';
    const data = Buffer.concat([Buffer.from([0x1c, 2, 105]), u16(headline.length), Buffer.from(headline)]);
    return Buffer.concat([Buffer.from('Photoshop 3.0\x008BIM'), u16(0x0404), u16(0), u32(data.length), data, zeros(data.length % 2)]);
}

// A real 1200 × 800 JPEG, drawn by the browser, with camera tags put in the way a camera does.
async function photo(t, options) {
    const plain = Buffer.from(await t.page.evaluate(() => {
        const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 800 });
        canvas.getContext('2d').fillRect(0, 0, 600, 800);
        return canvas.toDataURL('image/jpeg').split(',')[1];
    }), 'base64');
    const segment = (marker, data) => Buffer.concat([Buffer.from([0xff, marker]), u16(data.length + 2), data]);
    return Buffer.concat([plain.subarray(0, 2), segment(0xe1, exif(options)), segment(0xe1, xmp()), segment(0xed, iptc()), plain.subarray(2)]);
}

// Drops or pastes a file, as the browser would hand it to the page.
function give(t, kind, { name, mimeType, buffer }) {
    return t.page.evaluate(([event, fileName, type, bytes]) => {
        const data = new DataTransfer();
        data.items.add(new File([new Uint8Array(bytes)], fileName, { type }));
        const init = { bubbles: true, cancelable: true };
        document.body.dispatchEvent(event === 'drop'
            ? new DragEvent('drop', { ...init, dataTransfer: data })
            : new ClipboardEvent('paste', { ...init, clipboardData: data }));
    }, [kind, name, mimeType, [...buffer]]);
}

// Opens the tool with this text already saved, as left by an earlier visit.
async function openWithSaved(t, text, query) {
    await t.page.goto(t.base + '/robots.txt'); // a blank page, so no open tool can save over it
    await t.page.evaluate(v => localStorage.setItem('media-metadata-viewer-state', v), text);
    await t.open(query);
}

module.exports = {
    criteria: [
        {
            id: 'sample',
            text: 'A first visit previews a 640 × 360 sample image and lists its details',
            async run(t) {
                const rows = await start(t);
                t.is('dimensions', rows.Dimensions, '640 × 360 (16:9)');
                t.is('megapixels', rows.Megapixels, '0.23 MP');
                t.is('type', rows['MIME type'], 'image/png');
                t.is('badge', (await badge(t)).toLowerCase(), 'image');
                t.is('preview', await t.page.getByRole('img', { name: 'sample.png' }).evaluate(i => i.naturalWidth), 640);
            }
        },
        {
            id: 'open-button',
            text: 'Open file asks for a file and shows it',
            async run(t) {
                await start(t);
                const chooser = t.page.waitForEvent('filechooser');
                await button(t, 'Open file').click();
                await (await chooser).setFiles(FILE('red.png', 'image/png', png()));
                const rows = await tableFor(t, 'red.png');
                t.is('dimensions', rows.Dimensions, '40 × 30 (4:3)');
                t.ok('name shown in the drop area', await t.page.locator('#dropzone').getByText('red.png').isVisible());
            }
        },
        {
            id: 'drop-area',
            text: 'Clicking or tapping the drop area, or pressing Enter or Space on it, also asks for a file',
            async run(t) {
                await start(t);
                const area = t.page.locator('#dropzone');
                for (const [how, act] of [['click', () => t.mobile ? area.tap() : area.click()], ['Enter', () => area.press('Enter')], ['Space', () => area.press('Space')]]) {
                    const chooser = t.page.waitForEvent('filechooser');
                    await act();
                    t.ok(`${how} asks for a file`, await chooser);
                }
            }
        },
        {
            id: 'drop',
            text: 'A file dropped anywhere on the page opens',
            async run(t) {
                await start(t);
                await give(t, 'drop', FILE('dropped.png', 'image/png', png(50, 25)));
                t.is('dimensions', (await tableFor(t, 'dropped.png')).Dimensions, '50 × 25 (2:1)');
            }
        },
        {
            id: 'paste',
            text: 'A pasted image opens',
            async run(t) {
                await start(t);
                await give(t, 'paste', FILE('pasted.png', 'image/png', png(50, 25)));
                t.is('dimensions', (await tableFor(t, 'pasted.png')).Dimensions, '50 × 25 (2:1)');
            }
        },
        {
            id: 'file-details',
            text: 'File details show the name, the size in KB and bytes, the type and when the file last changed',
            async run(t) {
                await start(t);
                await t.page.evaluate(bytes => {
                    const input = document.getElementById('file');
                    const data = new DataTransfer();
                    data.items.add(new File([new Uint8Array(bytes)], 'silence.wav', { type: 'audio/wav', lastModified: Date.UTC(2025, 0, 31, 12, 30) }));
                    input.files = data.files;
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }, [...wav()]);
                const rows = await tableFor(t, 'silence.wav');
                t.is('size', rows['File size'], '11.8 KB (12044 bytes)');
                t.is('type', rows['MIME type'], 'audio/wav');
                t.is('last modified', rows['Last modified'], '2025-01-31T12:30:00.000Z');
            }
        },
        {
            id: 'png',
            text: 'A PNG lists its bit depth, colour type, interlacing, resolution and the text stored in it',
            async run(t) {
                await start(t);
                const rows = await openFile(t, FILE('red.png', 'image/png', png()));
                t.is('bit depth', rows['PNG bit depth'], '8');
                t.is('colour type', rows['PNG color type'], 'RGB');
                t.is('interlace', rows['PNG interlace'], 'none');
                t.is('pixels per metre', rows['Pixels per metre'], '11811 × 11811');
                t.is('DPI', rows.DPI, '300 × 300');
                t.is('author', rows['PNG text: Author'], 'Zoë <b>Ngata</b>');
            }
        },
        {
            id: 'photo',
            text: 'A photo lists the camera tags, caption tags and dimensions stored in it',
            async run(t) {
                await start(t);
                const rows = await openFile(t, FILE('ferry.jpg', 'image/jpeg', await photo(t)));
                t.is('dimensions', rows.Dimensions, '1200 × 800 (3:2)');
                t.is('megapixels', rows.Megapixels, '0.96 MP');
                t.is('make', rows.Make, 'Acme Optics');
                t.is('model', rows.Model, 'Model Seven');
                t.is('exposure', rows.ExposureTime, '0.004');
                t.is('aperture', rows.FNumber, '2.8');
                t.has('taken', rows.DateTimeOriginal, '10:20:30');
                t.is('credit (XMP)', rows.Credit, 'Harbour Agency');
                t.is('headline (IPTC)', rows.Headline, 'Ferry at dusk');
            }
        },
        {
            id: 'photo-time',
            text: 'The time a photo was taken is shown as the camera recorded it, whatever your own time zone',
            change: 'It was shifted by your time zone before',
            context: { timezoneId: 'Pacific/Auckland' },
            async run(t) {
                await start(t);
                const rows = await openFile(t, FILE('ferry.jpg', 'image/jpeg', await photo(t)));
                t.has('taken', rows.DateTimeOriginal, /2024.05.17.*10:20:30/);
            }
        },
        {
            id: 'gps',
            text: 'A photo with a location shows its coordinates and links to that place on OpenStreetMap',
            async run(t) {
                await start(t);
                const rows = await openFile(t, FILE('ferry.jpg', 'image/jpeg', await photo(t)));
                t.is('GPS', rows.GPS, '41.286667° S, 174.776111° E'); // 41 + 17/60 + 12/3600, 174 + 46/60 + 34/3600
                const link = t.page.getByRole('link', { name: /41\.286667/ });
                const url = new URL(await link.getAttribute('href'));
                t.is('map site', url.host, 'www.openstreetmap.org');
                t.ok('marker is at the place', Math.abs(url.searchParams.get('mlat') - -41.286667) < 1e-5 && Math.abs(url.searchParams.get('mlon') - 174.776111) < 1e-5);
                t.is('opens in a new tab', await link.getAttribute('target'), '_blank');
            }
        },
        {
            id: 'tags-as-text',
            text: 'Code hidden in a photo’s tags is shown as plain text and never runs',
            async run(t) {
                await start(t);
                const nasty = '<img src=x onerror="document.title=1">';
                const rows = await openFile(t, FILE('nasty.jpg', 'image/jpeg', await photo(t, { artist: nasty })));
                t.is('artist', rows.Artist, nasty);
                t.is('pictures in the table', await t.page.locator('#meta-body img').count(), 0);
            }
        },
        {
            id: 'no-exif-library',
            text: 'If the tag-reading library can’t be downloaded, the file’s basic details still show',
            async run(t) {
                await t.mock('https://cdn.jsdelivr.net/**', route => route.abort());
                await start(t);
                const rows = await openFile(t, FILE('red.png', 'image/png', png()));
                t.is('dimensions', rows.Dimensions, '40 × 30 (4:3)');
                t.is('DPI', rows.DPI, '300 × 300');
            }
        },
        {
            id: 'library-pinned',
            text: 'The tag-reading library is fixed to an exact version',
            async run(t) {
                await t.open();
                t.has('address', await t.page.locator('script[src*="exifr"]').first().getAttribute('src'), /exifr@\d+\.\d+\.\d+\//);
            }
        },
        {
            id: 'wav',
            text: 'A sound file gets a player, its length and its recording format',
            async run(t) {
                await start(t);
                const rows = await openFile(t, FILE('silence.wav', 'audio/wav', wav()));
                t.is('badge', (await badge(t)).toLowerCase(), 'audio');
                t.is('player', await t.page.locator('#preview audio').evaluate(a => a.controls && a.duration), 1.5);
                t.is('duration', rows.Duration, '0:01.500 (1.500 s)');
                t.is('format', rows['WAV format'], 'PCM');
                t.is('channels', rows.Channels, '1');
                t.is('sample rate', rows['Sample rate'], '8000 Hz');
                t.is('byte rate', rows['Byte rate'], '8000 bytes/s');
                t.is('bits', rows['Bits per sample'], '8');
            }
        },
        {
            id: 'video',
            text: 'A video gets a player and its dimensions',
            async run(t) {
                await start(t);
                // Records a real, short video of a 320 × 180 canvas in the browser itself.
                const bytes = await t.page.evaluate(async () => {
                    const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
                    const pen = canvas.getContext('2d');
                    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' });
                    const parts = [];
                    recorder.ondataavailable = e => parts.push(e.data);
                    const stopped = new Promise(done => { recorder.onstop = done; });
                    recorder.start();
                    for (let i = 0; i < 10; i++) {
                        pen.fillStyle = i % 2 ? 'red' : 'blue';
                        pen.fillRect(0, 0, 320, 180);
                        await new Promise(done => setTimeout(done, 40));
                    }
                    recorder.stop();
                    await stopped;
                    return [...new Uint8Array(await new Blob(parts).arrayBuffer())];
                });
                const rows = await openFile(t, FILE('clip.webm', 'video/webm', Buffer.from(bytes)));
                t.is('badge', (await badge(t)).toLowerCase(), 'video');
                t.is('player', await t.page.locator('#preview video').evaluate(v => v.controls && v.videoWidth), 320);
                t.is('dimensions', rows.Dimensions, '320 × 180 (16:9)');
            }
        },
        {
            id: 'mp4',
            text: 'An MP4 lists its format, length, and each track’s codec, size, sample rate and language, even if the browser can’t play it',
            async run(t) {
                await start(t);
                const rows = await openFile(t, FILE('film.mp4', 'video/mp4', mp4()));
                const wanted = {
                    'ISO major brand': 'isom',
                    'ISO compatible brands': 'isom, avc1',
                    'Movie duration': '1:15.500 (75.500 s)',
                    'Track 1 type': 'video',
                    'Track 1 codec': 'avc1',
                    'Track 1 size': '1920 × 1080 (16:9)',
                    'Track 1 duration': '1:15.500 (75.500 s)',
                    'Track 2 type': 'audio',
                    'Track 2 codec': 'mp4a',
                    'Track 2 sample rate': '48000 Hz',
                    'Track 2 language': 'eng'
                };
                for (const [name, value] of Object.entries(wanted)) t.is(name, rows[name], value);
                t.is('track 1 has a language', 'Track 1 language' in rows, false);
            }
        },
        {
            id: 'mp4-large',
            text: 'A large MP4 with its description at the end still lists its tracks',
            change: 'Over 4 MB, only the format was listed before',
            async run(t) {
                await start(t);
                const rows = await openFile(t, FILE('long.mp4', 'video/mp4', mp4({ filler: 5 * 1024 * 1024 })));
                t.is('tracks listed', 'Track 2 type' in rows, true);
                t.is('duration', rows['Movie duration'], '1:15.500 (75.500 s)');
                t.is('size of track 1', rows['Track 1 size'], '1920 × 1080 (16:9)');
                t.is('codec of track 2', rows['Track 2 codec'], 'mp4a');
            }
        },
        {
            id: 'heic',
            text: 'An iPhone photo (HEIC) the browser can’t show says so, and its details are still listed',
            async run(t) {
                await start(t);
                const rows = await openFile(t, FILE('IMG_1.HEIC', '', Buffer.concat([ftyp('heic', 'mif1', 'heic'), box('mdat', zeros(64))])));
                t.is('badge', (await badge(t)).toLowerCase(), 'image');
                await t.page.getByText(/Preview not available in this browser/).waitFor();
                t.is('brand', rows['ISO major brand'], 'heic');
                t.is('compatible brands', rows['ISO compatible brands'], 'mif1, heic');
            }
        },
        {
            id: 'nameless-type',
            text: 'A file with no type and no extension is recognised by its contents',
            async run(t) {
                await start(t);
                for (const [name, buffer, kind] of [['photo', png(), 'image'], ['sound', wav(), 'audio'], ['film', mp4(), 'video']]) {
                    await give(t, 'drop', FILE(name, '', buffer));
                    const rows = await tableFor(t, name);
                    t.is(name, (await badge(t)).toLowerCase(), kind);
                    t.is('type', rows['MIME type'], 'unknown');
                }
            }
        },
        {
            id: 'other-file',
            text: 'A file that is not media lists its name and size, and says there is no preview',
            async run(t) {
                await start(t);
                const rows = await openFile(t, FILE('notes.txt', 'text/plain', Buffer.from('hello')));
                t.is('badge', (await badge(t)).toLowerCase(), 'file');
                t.ok('no-preview note', await t.page.getByText('No visual preview for this file type.').isVisible());
                t.is('size', rows['File size'], '5 bytes');
                t.is('sections', (await sections(t)).map(s => s.toLowerCase()), ['file']);
            }
        },
        {
            id: 'replaced',
            text: 'Opening another file replaces the preview and every detail of the first',
            async run(t) {
                await start(t);
                await openFile(t, FILE('red.png', 'image/png', png()));
                const rows = await openFile(t, FILE('silence.wav', 'audio/wav', wav()));
                t.is('dimensions listed', 'Dimensions' in rows, false);
                t.is('DPI listed', 'DPI' in rows, false);
                t.is('previews', await t.page.locator('#preview').evaluate(p => [...p.children].map(c => c.tagName)), ['AUDIO']);
            }
        },
        {
            id: 'long-name',
            text: 'A file with a very long name does not make the page scroll sideways',
            change: 'The page grew wider than the screen before',
            async run(t) {
                await start(t);
                await openFile(t, FILE('IMG_' + '20240517'.repeat(20) + '.png', 'image/png', png()));
                const wide = await t.page.evaluate(() => document.documentElement.scrollWidth);
                t.ok(`content ${wide}px fits the screen`, wide <= t.page.viewportSize().width);
            }
        },
        {
            id: 'load-url',
            text: 'Load, or Enter in the address field, opens media from the web, with its source as a link',
            async run(t) {
                await serve(t, { body: png() });
                await start(t);
                await loadUrl(t, HOST + 'album/red%20wall.png?size=large&v=2');
                let rows = await tableFor(t, 'red wall.png');
                t.is('dimensions', rows.Dimensions, '40 × 30 (4:3)');
                t.is('type', rows['MIME type'], 'image/png');
                t.is('source', rows['Source URL'], HOST + 'album/red%20wall.png?size=large&v=2');
                t.is('source link', await t.page.locator('#meta-body').getByRole('link').first().getAttribute('href'), HOST + 'album/red%20wall.png?size=large&v=2');
                await t.page.getByLabel('Media URL').fill(HOST + 'second.png');
                await t.page.getByLabel('Media URL').press('Enter');
                rows = await tableFor(t, 'second.png');
                t.is('after Enter', rows['Source URL'], HOST + 'second.png');
            }
        },
        {
            id: 'load-url-wrong',
            text: 'Text that is not a web address is refused, and the current file stays',
            async run(t) {
                await start(t);
                for (const bad of ['photo.jpg', 'ftp://media.example/a.png', 'javascript:alert(1)', '']) {
                    await loadUrl(t, bad);
                    t.is(`message for "${bad}"`, await t.status(), 'Invalid URL');
                    t.is('file', (await table(t))['File name'], 'sample.png');
                }
            }
        },
        {
            id: 'load-url-blocked',
            text: 'When a site lets the image be shown but not read, it is previewed with its size, and a message explains why tags are missing',
            async run(t) {
                await serve(t, { body: png(), cors: false });
                await start(t);
                await loadUrl(t, HOST + 'red.png');
                await t.until(async () => /host blocked a full metadata read/.test(await t.status()), 'the message');
                const rows = await table(t);
                t.is('dimensions', rows.Dimensions, '40 × 30 (4:3)');
                t.is('source', rows['Source URL'], HOST + 'red.png');
                t.is('preview', await t.page.locator('#preview img').evaluate(i => i.naturalWidth), 40);
            }
        },
        {
            id: 'load-url-missing',
            text: 'An address with nothing behind it gives an error',
            async run(t) {
                await serve(t, { status: 404, contentType: 'text/plain', body: 'Not found' });
                await start(t);
                await loadUrl(t, HOST + 'gone.jpg');
                await t.until(async () => await t.status() === 'Could not load media from that URL', 'the message');
                t.is('message', await t.status(), 'Could not load media from that URL');
            }
        },
        {
            id: 'load-url-missing-details',
            text: 'After a failed load, the details of the previous file are no longer shown',
            change: 'The previous file’s details stayed up before',
            async run(t) {
                await serve(t, { status: 404, contentType: 'text/plain', body: 'Not found' });
                await start(t);
                await loadUrl(t, HOST + 'gone.jpg');
                await t.until(async () => await t.status() === 'Could not load media from that URL', 'the message');
                const rows = await table(t);
                t.is('file name listed', 'File name' in rows, false);
                t.is('dimensions listed', 'Dimensions' in rows, false);
            }
        },
        {
            id: 'load-video-missing',
            text: 'A video address with nothing behind it gives the same error as a missing image',
            change: 'It blamed the site for blocking the read before',
            async run(t) {
                await serve(t, { status: 404, contentType: 'text/plain', body: 'Not found' });
                await start(t);
                await loadUrl(t, HOST + 'gone.mp4');
                await t.until(async () => await t.status() === 'Could not load media from that URL', 'the message');
                t.is('message', await t.status(), 'Could not load media from that URL');
            }
        },
        {
            id: 'slow-load',
            text: 'A slow download never replaces a file opened after it, and never comes back after Clear',
            change: 'It took over the page when it arrived before',
            async run(t) {
                await serve(t, { body: png(50, 25), wait: 700 });
                await start(t);
                const answer = () => t.page.waitForResponse(HOST + '**');
                let arrived = answer();
                await loadUrl(t, HOST + 'slow.png');
                await openFile(t, FILE('mine.png', 'image/png', png()));
                await arrived;
                await t.page.waitForTimeout(400);
                t.is('file', (await table(t))['File name'], 'mine.png');
                arrived = answer();
                await loadUrl(t, HOST + 'slow2.png');
                await button(t, 'Clear').click();
                await arrived;
                await t.page.waitForTimeout(400);
                t.is('details after Clear', await t.page.locator('#meta-body').isVisible(), false);
                t.is('address after Clear', new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'live-photo',
            text: 'A real photo on the web, taken in Arezzo with a Nikon Coolpix, shows its camera and location',
            async run(t) {
                const url = 'https://raw.githubusercontent.com/ianare/exif-samples/master/jpg/gps/DSCN0010.jpg';
                await t.needsLive(url);
                await start(t);
                await loadUrl(t, url);
                const rows = await tableFor(t, 'DSCN0010.jpg');
                t.is('make', rows.Make, 'NIKON');
                t.is('model', rows.Model, 'COOLPIX P6000');
                t.has('GPS', rows.GPS, /^43\.46\d+° N, 11\.88\d+° E$/);
            }
        },
        {
            id: 'copy',
            text: 'Copy puts every row of the table on the clipboard, one per line',
            async run(t) {
                await start(t);
                const rows = await openFile(t, FILE('silence.wav', 'audio/wav', wav()));
                await button(t, 'Copy').click();
                await t.until(async () => await t.status() === 'Copied to clipboard', 'the message');
                const lines = (await t.clipboard()).split('\n');
                t.ok('has the file name', lines.includes('File name: silence.wav'));
                t.ok('has the duration', lines.includes('Duration: 0:01.500 (1.500 s)'));
                delete rows['Last modified']; // the desktop and phone runs share one clipboard and differ only in this
                t.is('rows missing', Object.entries(rows).map(([k, v]) => `${k}: ${v}`).filter(line => !lines.includes(line)), []);
            }
        },
        {
            id: 'copy-fails',
            text: 'If the browser refuses the clipboard, Copy says it failed',
            async run(t) {
                await start(t);
                await t.refuseClipboard();
                await button(t, 'Copy').click();
                await t.until(async () => /failed/.test(await t.status()), 'the message');
                t.is('message', await t.status(), 'Copy failed — select and copy manually');
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same media, even when its address contains &, ? or %',
            async run(t) {
                await serve(t, { body: png() });
                await start(t);
                const media = HOST + '100%25.png?size=large&crop=a+b';
                await loadUrl(t, media);
                await tableFor(t, '100%.png');
                const link = await t.share();
                await t.until(async () => await t.status() === 'URL copied to clipboard', 'the message');
                t.is('url in the link', new URL(link).searchParams.get('url'), media);
                await t.visit(link);
                t.is('source', (await tableFor(t, '100%.png'))['Source URL'], media);
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share says to copy from the address bar, which holds the link',
            async run(t) {
                await serve(t, { body: png() });
                await start(t);
                await loadUrl(t, HOST + 'red.png');
                await tableFor(t, 'red.png');
                await t.refuseClipboard();
                await button(t, 'Share URL').click();
                await t.until(async () => /URL updated . copy from address bar/.test(await t.status()), 'the message');
                t.is('address', t.params().get('url'), HOST + 'red.png');
            }
        },
        {
            id: 'share-local',
            text: 'The sample and files from your computer can’t be shared, and Share says so',
            async run(t) {
                await start(t);
                await button(t, 'Share URL').click();
                t.is('message for the sample', await t.status(), 'Nothing to share');
                await openFile(t, FILE('red.png', 'image/png', png()));
                await t.until(async () => await t.status() === '', 'the first message to clear').catch(() => {});
                await button(t, 'Share URL').click();
                t.is('message for a file', await t.status(), 'Nothing to share');
                t.is('address', new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'share-long',
            text: 'A media address too long for a link is refused with a message, but still opens',
            async run(t) {
                await serve(t, { body: png() });
                await start(t);
                await loadUrl(t, HOST + 'a/'.repeat(600) + 'deep.png'); // 1,230 characters, about 2,400 inside a link
                const rows = await tableFor(t, 'deep.png');
                t.is('dimensions', rows.Dimensions, '40 × 30 (4:3)');
                await button(t, 'Share URL').click();
                t.is('message', await t.status(), 'URL too long to share');
                t.is('address', new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'old-link',
            text: 'An existing link opens its media and says it was loaded from the URL',
            async run(t) {
                await serve(t, { body: png() });
                await t.open('url=https%3A%2F%2Fmedia.example%2Falbum%2Fred.png%3Fa%3D1%26b%3D2');
                const rows = await tableFor(t, 'red.png');
                t.is('source', rows['Source URL'], HOST + 'album/red.png?a=1&b=2');
                t.is('address field', await t.page.getByLabel('Media URL').inputValue(), HOST + 'album/red.png?a=1&b=2');
                await t.until(async () => await t.status() === 'Loaded from URL', 'the message');
            }
        },
        {
            id: 'bad-link',
            text: 'A link that does not hold a web address opens the sample',
            async run(t) {
                for (const query of ['url=oops', 'url=javascript%3Aalert(1)', 'url=file%3A%2F%2F%2Fetc%2Fpasswd', 'url=', 'url=%25']) {
                    await t.open(query);
                    t.is(query, (await tableFor(t, 'sample.png')).Dimensions, '640 × 360 (16:9)');
                }
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows the media: a web address goes into it, a file from your computer empties it',
            async run(t) {
                await serve(t, { body: png() });
                await start(t);
                await loadUrl(t, HOST + 'red.png');
                await t.until(() => t.params().get('url') === HOST + 'red.png', 'the address to update');
                await openFile(t, FILE('mine.png', 'image/png', png()));
                await t.until(() => !new URL(t.page.url()).search, 'the address to empty');
                t.is('address field', await t.page.getByLabel('Media URL').inputValue(), '');
            }
        },
        {
            id: 'saved',
            text: 'The last web address opens again when you come back; files from your computer are never kept',
            async run(t) {
                await serve(t, { body: png() });
                await start(t);
                await loadUrl(t, HOST + 'red.png');
                await tableFor(t, 'red.png');
                await t.open('', 'index');
                await t.open();
                t.is('source', (await tableFor(t, 'red.png'))['Source URL'], HOST + 'red.png');
                await openFile(t, FILE('private.png', 'image/png', png()));
                await t.open('', 'index');
                t.ok('private.png is not saved', !/private/.test(await t.page.evaluate(() => JSON.stringify(localStorage))));
                await t.open();
                t.is('after a file', (await tableFor(t, 'sample.png')).Dimensions, '640 × 360 (16:9)');
            }
        },
        {
            id: 'saved-old',
            text: 'An address saved before the refresh still loads, and damaged saved work opens the sample',
            async run(t) {
                await serve(t, { body: png() });
                await openWithSaved(t, '{"url":"https://media.example/old.png"}');
                t.is('source', (await tableFor(t, 'old.png'))['Source URL'], HOST + 'old.png');
                for (const damaged of ['{"url":', '{"url":"javascript:alert(1)"}', '7']) {
                    await openWithSaved(t, damaged);
                    t.is(damaged, (await tableFor(t, 'sample.png')).Dimensions, '640 × 360 (16:9)');
                }
            }
        },
        {
            id: 'link-over-saved',
            text: 'A link wins over the address saved in the browser',
            async run(t) {
                await serve(t, { body: png() });
                await openWithSaved(t, '{"url":"https://media.example/old.png"}', { url: HOST + 'linked.png' });
                t.is('source', (await tableFor(t, 'linked.png'))['Source URL'], HOST + 'linked.png');
            }
        },
        {
            id: 'clear',
            text: 'Clear removes the preview, the details, the address and the saved work, and Share then has nothing to share',
            async run(t) {
                await serve(t, { body: png() });
                await start(t);
                await loadUrl(t, HOST + 'red.png');
                await tableFor(t, 'red.png');
                await button(t, 'Clear').click();
                t.is('message', await t.status(), 'Cleared');
                t.is('preview shown', await t.page.locator('#preview').isVisible(), false);
                t.is('details shown', await t.page.locator('#meta-body').isVisible(), false);
                t.is('address field', await t.page.getByLabel('Media URL').inputValue(), '');
                t.ok('drop area asks for a file again', await t.page.getByText(/^Drop an image or video here/).isVisible());
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
                await button(t, 'Share URL').click();
                t.is('message on Share', await t.status(), 'Nothing to share');
                await openFile(t, FILE('after.png', 'image/png', png()));
                t.ok('a file still opens afterwards', await t.page.locator('#preview').isVisible());
            }
        }
    ]
};
