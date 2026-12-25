// ABOUTME: Acceptance criteria for DNS Lookup, runnable against the tool before and after the refresh.
// ABOUTME: Cloudflare's DNS service is answered with fixtures here; the live criterion asks the real one.

const TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA', 'SRV', 'PTR'];
const CLOUDFLARE = /^https:\/\/(security\.|family\.)?cloudflare-dns\.com\//;

// What the pretend DNS service knows: a list of answers, or a function returning a whole reply.
const ZONE = {
    'example.com A': [{ name: 'example.com', type: 1, TTL: 3600, data: '93.184.216.34' }],
    'example.com MX': [
        { name: 'example.com', type: 15, TTL: 300, data: '10 mail1.example.com.' },
        { name: 'example.com', type: 15, TTL: 300, data: '20 mail2.example.com.' }
    ],
    'example.com TXT': [{ name: 'example.com', type: 16, TTL: 86400, data: '"v=spf1 include:_spf.example.com ~all"' }],
    'example.org A': [{ name: 'example.org', type: 1, TTL: 60, data: '198.51.100.7' }],
    'www.example.net A': [
        { name: 'www.example.net', type: 5, TTL: 300, data: 'edge.example.net.' },
        { name: 'edge.example.net', type: 1, TTL: 20, data: '203.0.113.9' }
    ],
    '8.8.8.8.in-addr.arpa PTR': [{ name: '8.8.8.8.in-addr.arpa', type: 12, TTL: 21600, data: 'dns.google.' }]
};

const input = t => t.page.locator('#domain');
const type = t => t.page.getByLabel('Record type');
const button = (t, name) => t.page.getByRole('button', { name, exact: true });
const resolver = (t, ip) => t.page.getByRole('button', { name: ip });
const cd = t => t.page.getByRole('checkbox', { name: /CD/ });
const dnssec = t => t.page.getByRole('checkbox', { name: /DO/ });
const results = t => t.page.locator('#results');
const recent = t => t.page.locator('#chips button').allInnerTexts();

// The records shown, each as [name, TTL, data].
const rows = t => results(t).locator('tr').evaluateAll(all => all
    .filter(row => row.querySelector('td'))
    .map(row => [...row.cells].slice(0, 3).map(cell => cell.innerText.trim())));

async function shows(t, text) {
    await t.until(async () => (await results(t).innerText()).includes(text), `"${text}" in the results`);
    t.ok(`"${text}" is shown`, true);
}

// Answers Cloudflare's three addresses from the zone, and keeps what was asked in t.asked.
async function answerFrom(t, zone) {
    t.asked = [];
    await t.mock(CLOUDFLARE, async route => {
        const url = new URL(route.request().url());
        const ask = Object.fromEntries(url.searchParams);
        t.asked.push({ host: url.host, path: url.pathname, accept: route.request().headers().accept, ...ask });
        const found = zone[`${ask.name.toLowerCase()} ${ask.type}`]; // names in DNS ignore case
        const reply = typeof found === 'function' ? await found(route) : { Status: 0, ...(found && { Answer: found }) };
        if (!reply) return; // the function dealt with the request itself
        await route.fulfill({
            contentType: 'application/dns-json',
            headers: { 'access-control-allow-origin': '*' },
            body: JSON.stringify({ TC: false, RD: true, RA: true, AD: false, CD: false, Question: [], ...reply })
        }).catch(() => {}); // the page may have cancelled the request
    });
}

async function lookUp(t, name, recordType) {
    if (recordType) await type(t).selectOption(recordType);
    await input(t).fill(name);
    await button(t, 'Look up').click();
}

// A reply that waits until release() is called.
function heldReply(answer) {
    let release;
    const wait = new Promise(done => { release = done; });
    return { release, reply: async () => { await wait; return { Status: 0, Answer: answer }; } };
}

module.exports = {
    async setup(t) {
        await answerFrom(t, ZONE);
    },
    criteria: [
        {
            id: 'first-visit',
            text: 'A first visit shows an empty box ready for a domain, record type A and no recent lookups, and asks nothing of Cloudflare',
            async run(t) {
                await t.open();
                t.is('domain', await input(t).inputValue(), '');
                t.is('record type', await type(t).inputValue(), 'A');
                t.is('recent lookups shown', await t.page.locator('#history').isVisible(), false);
                if (!t.mobile) t.ok('cursor is in the box', await input(t).evaluate(el => el === document.activeElement));
                await t.page.waitForTimeout(400);
                t.is('requests', t.asked.length, 0);
            }
        },
        {
            id: 'lookup',
            text: 'Look up asks for the chosen domain and shows each record with its name, lifetime and value',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com', 'MX');
                await shows(t, 'mail2');
                t.is('records', await rows(t), [
                    ['example.com', '300 (5m)', '10 mail1.example.com.'],
                    ['example.com', '300 (5m)', '20 mail2.example.com.']
                ]);
                t.has('result', await results(t).innerText(), 'NOERROR');
                t.is('request', t.asked, [{ host: 'cloudflare-dns.com', path: '/dns-query', accept: 'application/dns-json', name: 'example.com', type: 'MX' }]);
            }
        },
        {
            id: 'enter',
            text: 'Pressing Enter in the box looks the domain up, ignoring spaces around it',
            async run(t) {
                await t.open();
                await input(t).fill('  example.com ');
                await input(t).press('Enter');
                await shows(t, '93.184.216.34');
                t.is('name asked for', t.asked.map(a => a.name), ['example.com']);
            }
        },
        {
            id: 'empty-input',
            text: 'Look up and Query all types with an empty box ask for a domain instead of sending a request',
            async run(t) {
                await t.open();
                await input(t).fill('   ');
                await button(t, 'Look up').click();
                t.is('message', await t.status(), 'Enter a domain or IP address');
                await button(t, 'Query all types').click();
                t.is('message', await t.status(), 'Enter a domain or IP address');
                t.is('requests', t.asked.length, 0);
            }
        },
        {
            id: 'types',
            text: 'All ten record types can be chosen, and the chosen one is what gets looked up',
            async run(t) {
                await t.open();
                t.is('types offered', await type(t).locator('option').allTextContents(), TYPES);
                for (const each of TYPES) {
                    await lookUp(t, 'nothing.example', each);
                    await shows(t, `No ${each} records found for this name.`);
                }
                t.is('types asked for', t.asked.map(a => a.type), TYPES);
            }
        },
        {
            id: 'resolvers',
            text: 'Each of the three resolvers sends the lookup to its own Cloudflare address: unfiltered, malware blocking, and malware and adult blocking',
            async run(t) {
                await t.open();
                for (const ip of ['1.1.1.3', '1.1.1.2', '1.1.1.1']) {
                    await resolver(t, ip).click();
                    await lookUp(t, 'example.com', 'A');
                    await shows(t, ip);
                    await shows(t, '93.184.216.34');
                }
                t.is('addresses asked', t.asked.map(a => a.host), ['family.cloudflare-dns.com', 'security.cloudflare-dns.com', 'cloudflare-dns.com']);
                t.has('1.1.1.1', await resolver(t, '1.1.1.1').innerText(), 'No filtering');
                t.has('1.1.1.2', await resolver(t, '1.1.1.2').innerText(), 'Blocks malware');
                t.has('1.1.1.3', await resolver(t, '1.1.1.3').innerText(), 'Blocks malware + adult');
            }
        },
        {
            id: 'resolver-announced',
            text: 'The chosen resolver is announced to screen readers as pressed',
            change: 'Only its colour showed which one was chosen before',
            async run(t) {
                await t.open();
                await resolver(t, '1.1.1.2').click();
                t.is('1.1.1.2 pressed', await resolver(t, '1.1.1.2').getAttribute('aria-pressed'), 'true');
                t.is('1.1.1.1 pressed', await resolver(t, '1.1.1.1').getAttribute('aria-pressed'), 'false');
            }
        },
        {
            id: 'dnssec-options',
            text: 'CD and DO are sent only when ticked',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com', 'A');
                await shows(t, '93.184.216.34');
                await cd(t).check();
                await dnssec(t).check();
                await button(t, 'Look up').click();
                await t.until(() => t.asked.length === 2, 'the second request');
                t.is('options sent', t.asked.map(a => [a.cd || '', a.do || '']), [['', ''], ['1', '1']]);
            }
        },
        {
            id: 'dnssec-badge',
            text: 'A reply that Cloudflare verified shows a DNSSEC badge, and one it did not verify shows none',
            async run(t) {
                await answerFrom(t, { ...ZONE, 'signed.example A': () => ({ Status: 0, AD: true, Answer: [{ name: 'signed.example', type: 1, TTL: 60, data: '192.0.2.1' }] }) });
                await t.open();
                await lookUp(t, 'signed.example', 'A');
                await shows(t, '192.0.2.1');
                t.has('signed result', await results(t).innerText(), 'DNSSEC');
                await lookUp(t, 'example.com', 'A');
                await shows(t, '93.184.216.34');
                t.is('badge on an unsigned result', (await results(t).innerText()).includes('DNSSEC'), false);
            }
        },
        {
            id: 'lifetimes',
            text: 'Record lifetimes are shown in seconds and in readable units',
            async run(t) {
                const seconds = [0, 45, 60, 3600, 5400, 86400, 90061, 604800];
                await answerFrom(t, { 'ttl.example A': seconds.map((TTL, i) => ({ name: 'ttl.example', type: 1, TTL, data: `192.0.2.${i}` })) });
                await t.open();
                await lookUp(t, 'ttl.example', 'A');
                await shows(t, '192.0.2.7');
                t.is('lifetimes', (await rows(t)).map(row => row[1]),
                    ['0 (0s)', '45 (45s)', '60 (1m)', '3600 (1h)', '5400 (1h 30m)', '86400 (1d)', '90061 (1d 1h)', '604800 (7d)']);
            }
        },
        {
            id: 'alias',
            text: 'When a name is an alias, the CNAME step is shown and labelled, followed by the address',
            async run(t) {
                await t.open();
                await lookUp(t, 'www.example.net', 'A');
                await shows(t, '203.0.113.9');
                const [alias, address] = await rows(t);
                t.has('first record', alias[2], /^CNAME\s*edge\.example\.net\.$/);
                t.is('second record', address, ['edge.example.net', '20 (20s)', '203.0.113.9']);
            }
        },
        {
            id: 'txt',
            text: 'TXT records are shown without the quotes around them, and quotes inside them are kept',
            async run(t) {
                await answerFrom(t, { 'txt.example TXT': [
                    { name: 'txt.example', type: 16, TTL: 60, data: '"v=spf1 -all"' },
                    { name: 'txt.example', type: 16, TTL: 60, data: '"say \\"hi\\""' }
                ] });
                await t.open();
                await lookUp(t, 'txt.example', 'TXT');
                await shows(t, 'spf1');
                t.is('values', (await rows(t)).map(row => row[2]), ['v=spf1 -all', 'say "hi"']);
            }
        },
        {
            id: 'txt-long',
            text: 'A long TXT record that DNS splits into pieces is joined back into one value',
            change: 'The quotes between the pieces were left in the middle of the value before',
            async run(t) {
                await answerFrom(t, { 'key.example TXT': [{ name: 'key.example', type: 16, TTL: 60, data: '"v=DKIM1; k=rsa; p=MIIB" "IjANBgkq" "hkiG9w0B"' }] });
                await t.open();
                await lookUp(t, 'key.example', 'TXT');
                await shows(t, 'DKIM1');
                t.is('value', (await rows(t))[0][2], 'v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0B');
            }
        },
        {
            id: 'reverse-ipv4',
            text: 'An IPv4 address is looked up in reverse: the record type becomes PTR and the page shows the name it asked for',
            async run(t) {
                await t.open();
                await lookUp(t, '8.8.8.8', 'A');
                await shows(t, 'dns.google.');
                t.is('request', t.asked.map(a => [a.name, a.type]), [['8.8.8.8.in-addr.arpa', 'PTR']]);
                t.is('record type', await type(t).inputValue(), 'PTR');
                t.has('page', await t.page.locator('body').innerText(), 'Reverse lookup: 8.8.8.8 → 8.8.8.8.in-addr.arpa');
            }
        },
        {
            id: 'reverse-ipv6',
            text: 'An IPv6 address is looked up in reverse, however it is shortened',
            async run(t) {
                const name = '1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2.ip6.arpa';
                await answerFrom(t, { [`${name} PTR`]: [{ name, type: 12, TTL: 60, data: 'host.example.' }] });
                await t.open();
                for (const address of ['2001:db8::1', '2001:0DB8:0:0:0:0:0:1']) {
                    await lookUp(t, address);
                    await shows(t, 'host.example.');
                }
                t.is('names asked for', t.asked.map(a => a.name.toLowerCase()), [name, name]);
            }
        },
        {
            id: 'not-an-address',
            text: 'Something that only looks like an IP address is looked up as a name, not in reverse',
            async run(t) {
                await t.open();
                await lookUp(t, '999.1.1.1', 'A');
                await shows(t, 'No A records');
                t.is('request', t.asked.map(a => [a.name, a.type]), [['999.1.1.1', 'A']]);
            }
        },
        {
            id: 'all-types',
            text: 'Query all types asks for the nine forward types at once and shows only those that have records',
            async run(t) {
                await t.open();
                await input(t).fill('example.com');
                await button(t, 'Query all types').click();
                await shows(t, 'spf1');
                t.is('types asked for', t.asked.map(a => a.type).sort(), TYPES.filter(each => each !== 'PTR').sort());
                t.is('records', (await rows(t)).map(row => row[2]), ['93.184.216.34', '10 mail1.example.com.', '20 mail2.example.com.', 'v=spf1 include:_spf.example.com ~all']);
                t.is('empty types mentioned', /No \w+ records/.test(await results(t).innerText()), false);
            }
        },
        {
            id: 'all-types-none',
            text: 'Query all types on a name with no records says that none were found',
            async run(t) {
                await t.open();
                await input(t).fill('nothing.example');
                await button(t, 'Query all types').click();
                await t.until(async () => /No records found/.test(await t.status()), 'the message');
                t.is('message', await t.status(), 'No records found for any type.');
                t.is('records', await rows(t), []);
            }
        },
        {
            id: 'all-types-ip',
            text: 'Query all types on an IP address does one reverse lookup',
            async run(t) {
                await t.open();
                await input(t).fill('8.8.8.8');
                await button(t, 'Query all types').click();
                await shows(t, 'dns.google.');
                t.is('request', t.asked.map(a => [a.name, a.type]), [['8.8.8.8.in-addr.arpa', 'PTR']]);
            }
        },
        {
            id: 'all-types-partial',
            text: 'If one type fails during Query all types, the others are still shown and the failure is named',
            async run(t) {
                await answerFrom(t, { ...ZONE, 'example.com CAA': route => { route.abort(); } });
                await t.open();
                await input(t).fill('example.com');
                await button(t, 'Query all types').click();
                await shows(t, 'Request failed');
                await shows(t, '93.184.216.34');
                t.has('failure', (await results(t).innerText()).replace(/\s+/g, ' '), /CAA ERROR Request failed/);
            }
        },
        {
            id: 'reply-codes',
            text: 'A name that does not exist, or a server failure, is named as such instead of showing an empty table',
            async run(t) {
                await answerFrom(t, {
                    'missing.example A': () => ({ Status: 3, Authority: [{ name: 'example', type: 6, TTL: 60, data: 'ns. host. 1 2 3 4 5' }] }),
                    'broken.example A': () => ({ Status: 2 })
                });
                await t.open();
                await lookUp(t, 'missing.example', 'A');
                await shows(t, 'No records — resolver returned NXDOMAIN.');
                await lookUp(t, 'broken.example', 'A');
                await shows(t, 'No records — resolver returned SERVFAIL.');
                t.is('earlier result still shown', (await results(t).innerText()).includes('NXDOMAIN'), false);
            }
        },
        {
            id: 'request-fails',
            text: 'If Cloudflare cannot be reached or refuses, the page says so with a likely cause, and the next lookup works',
            async run(t) {
                await answerFrom(t, {
                    ...ZONE,
                    'blocked.example A': route => { route.abort(); },
                    'refused.example A': route => { route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' } }); }
                });
                await t.open();
                await lookUp(t, 'blocked.example', 'A');
                await shows(t, 'Request failed');
                t.has('result', await results(t).innerText(), 'blocked by a browser extension, or you may be offline');
                await lookUp(t, 'refused.example', 'A');
                await shows(t, 'HTTP 400');
                await lookUp(t, 'example.com', 'A');
                await shows(t, '93.184.216.34');
                t.is('failure still shown', (await results(t).innerText()).includes('Request failed'), false);
            }
        },
        {
            id: 'busy',
            text: 'While a lookup runs the page says so and both lookup buttons are off; they come back afterwards',
            async run(t) {
                const slow = heldReply([{ name: 'slow.example', type: 1, TTL: 60, data: '192.0.2.50' }]);
                await answerFrom(t, { 'slow.example A': slow.reply });
                await t.open();
                await lookUp(t, 'slow.example', 'A');
                t.has('message', await t.status(), 'Looking up slow.example');
                t.is('buttons on', [await button(t, 'Look up').isEnabled(), await button(t, 'Query all types').isEnabled()], [false, false]);
                slow.release();
                await shows(t, '192.0.2.50');
                await t.until(async () => await button(t, 'Look up').isEnabled() && await button(t, 'Query all types').isEnabled(), 'the buttons to come back');
                t.is('message afterwards', await t.status(), '');
            }
        },
        {
            id: 'overlapping',
            text: 'Starting a second lookup with Enter before the first has finished shows only the second',
            change: 'Both results were shown together before, which was a fault',
            async run(t) {
                const slow = heldReply([{ name: 'slow.example', type: 1, TTL: 60, data: '192.0.2.50' }]);
                await answerFrom(t, { ...ZONE, 'slow.example A': slow.reply });
                await t.open();
                await lookUp(t, 'slow.example', 'A');
                await input(t).fill('example.com');
                await input(t).press('Enter');
                // A tool may instead ignore Enter until the first lookup ends; then try again.
                await t.page.waitForTimeout(300);
                slow.release();
                await t.page.waitForTimeout(300);
                if (!t.asked.some(a => a.name === 'example.com')) await input(t).press('Enter');
                await shows(t, '93.184.216.34');
                t.is('records', (await rows(t)).map(row => row[2]), ['93.184.216.34']);
            }
        },
        {
            id: 'copy',
            text: "Each record's Copy button copies that record's value exactly",
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com', 'MX');
                await shows(t, 'mail2');
                await results(t).getByRole('button', { name: /^Copy/ }).nth(1).click();
                await t.until(async () => /^Copied/.test(await t.status()), 'the message');
                t.is('clipboard', await t.clipboard(), '20 mail2.example.com.');
            }
        },
        {
            id: 'copy-fails',
            text: 'If the browser refuses the clipboard, Copy says it failed',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com', 'A');
                await shows(t, '93.184.216.34');
                await t.refuseClipboard();
                await results(t).getByRole('button', { name: /^Copy/ }).click();
                await t.until(async () => /^Copy failed/.test(await t.status()), 'the message');
                t.has('message', await t.status(), 'Copy failed');
            }
        },
        {
            id: 'safe',
            text: 'A record containing HTML is shown as plain text and never runs',
            async run(t) {
                const nasty = '<img src=x onerror="window.hacked=1">';
                await answerFrom(t, { 'evil.example TXT': [{ name: 'evil.example', type: 16, TTL: 60, data: nasty }] });
                await t.open();
                await lookUp(t, 'evil.example', 'TXT');
                await shows(t, 'onerror');
                t.is('value', (await rows(t))[0][2], nasty);
                t.is('script ran', await t.page.evaluate(() => Boolean(window.hacked)), false);
            }
        },
        {
            id: 'recent',
            text: 'Lookups are kept as recent buttons, newest first and without repeats, and return after reopening the page',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com', 'A');
                await shows(t, '93.184.216.34');
                await lookUp(t, 'example.org', 'A');
                await shows(t, '198.51.100.7');
                await lookUp(t, 'example.com', 'A');
                await shows(t, '93.184.216.34');
                await button(t, 'Query all types').click();
                await shows(t, 'spf1');
                const expected = ['example.com · ALL', 'example.com · A', 'example.org · A'];
                t.is('recent lookups', await recent(t), expected);
                await t.open();
                // Reopening may repeat the last lookup, which moves it to the front.
                t.is('after reopening', (await recent(t)).sort(), [...expected].sort());
            }
        },
        {
            id: 'recent-again',
            text: 'Pressing a recent lookup repeats it with the same domain, record type and resolver',
            async run(t) {
                await t.open();
                await resolver(t, '1.1.1.2').click();
                await lookUp(t, 'example.com', 'MX');
                await shows(t, 'mail2');
                await resolver(t, '1.1.1.1').click();
                await lookUp(t, 'example.org', 'A');
                await shows(t, '198.51.100.7');
                await button(t, 'example.com · MX').click();
                await shows(t, 'mail2');
                t.is('domain', await input(t).inputValue(), 'example.com');
                t.is('record type', await type(t).inputValue(), 'MX');
                t.is('request', [t.asked[2].host, t.asked[2].name, t.asked[2].type], ['security.cloudflare-dns.com', 'example.com', 'MX']);
            }
        },
        {
            id: 'recent-all',
            text: 'A recent lookup of all types queries all types again',
            async run(t) {
                await t.open();
                await t.page.evaluate(() => localStorage.setItem('dns-lookup-history', JSON.stringify([{ domain: 'example.com', type: 'ALL', resolver: '1.1.1.3' }])));
                await t.open();
                await button(t, 'example.com · ALL').click();
                await shows(t, 'spf1');
                t.is('types asked for', t.asked.length, 9);
                t.is('address asked', [...new Set(t.asked.map(a => a.host))], ['family.cloudflare-dns.com']);
            }
        },
        {
            id: 'recent-limit',
            text: 'Only the ten most recent lookups are kept, and ones saved before the refresh still load',
            async run(t) {
                await t.open();
                await t.page.evaluate(() => localStorage.setItem('dns-lookup-history', JSON.stringify(
                    Array.from({ length: 10 }, (_, i) => ({ domain: `old${i}.example`, type: 'A', resolver: '1.1.1.1' })))));
                await t.open();
                t.is('oldest saved lookup', (await recent(t))[9], 'old9.example · A');
                await lookUp(t, 'example.com', 'A');
                await shows(t, '93.184.216.34');
                const now = await recent(t);
                t.is('count', now.length, 10);
                t.is('first and last', [now[0], now[9]], ['example.com · A', 'old8.example · A']);
            }
        },
        {
            id: 'recent-damaged',
            text: 'Damaged saved lookups are ignored and the tool still works',
            change: 'Some kinds of damage stopped the page from opening links before',
            async run(t) {
                await t.open();
                for (const damaged of ['{oops', '{}', 'null', '[null,5]']) {
                    await t.page.evaluate(text => localStorage.setItem('dns-lookup-history', text), damaged);
                    await t.open({ domain: 'example.com', type: 'A' });
                    await shows(t, '93.184.216.34');
                }
                t.is('recent lookups', await recent(t), ['example.com · A']);
            }
        },
        {
            id: 'link-old',
            text: 'An old link restores the domain, record type, resolver and both DNSSEC options, and looks it up at once',
            async run(t) {
                await t.open('domain=example.com&type=MX&resolver=1.1.1.2&cd=1&do=1');
                await shows(t, 'mail2');
                t.is('request', t.asked, [{ host: 'security.cloudflare-dns.com', path: '/dns-query', accept: 'application/dns-json', name: 'example.com', type: 'MX', cd: '1', do: '1' }]);
                t.is('domain', await input(t).inputValue(), 'example.com');
                t.is('record type', await type(t).inputValue(), 'MX');
                t.is('options ticked', [await cd(t).isChecked(), await dnssec(t).isChecked()], [true, true]);
            }
        },
        {
            id: 'link-domain-only',
            text: 'A link with only a domain looks up its A record on 1.1.1.1, as links from Domain Lookup do',
            async run(t) {
                await t.open('domain=example.com');
                await shows(t, '93.184.216.34');
                t.is('request', t.asked.map(a => [a.host, a.type, a.cd || '', a.do || '']), [['cloudflare-dns.com', 'A', '', '']]);
            }
        },
        {
            id: 'link-malformed',
            text: 'A link with an unknown record type, resolver or option falls back to the usual settings',
            async run(t) {
                await t.open('domain=example.com&type=BOGUS&resolver=9.9.9.9&cd=yes&do=2');
                await shows(t, '93.184.216.34');
                t.is('request', t.asked.map(a => [a.host, a.type, a.cd || '', a.do || '']), [['cloudflare-dns.com', 'A', '', '']]);
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that repeats the same lookup for someone else',
            async run(t) {
                await t.open();
                await resolver(t, '1.1.1.3').click();
                await dnssec(t).check();
                await lookUp(t, 'example.com', 'MX');
                await shows(t, 'mail2');
                const link = await t.share();
                t.is('message', await t.status(), 'URL copied to clipboard');
                t.is('address bar', t.page.url(), link);
                await t.visit(link);
                await shows(t, 'mail2');
                const last = t.asked[t.asked.length - 1];
                t.is('request from the link', [last.host, last.name, last.type, last.cd || '', last.do], ['family.cloudflare-dns.com', 'example.com', 'MX', '', '1']);
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share URL puts the link in the address bar and says to copy it from there',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com', 'MX');
                await shows(t, 'mail2');
                await t.refuseClipboard();
                await button(t, 'Share URL').click();
                await t.until(async () => /^URL updated/.test(await t.status()), 'the message');
                t.has('message', await t.status(), 'copy from address bar');
                t.is('address', [t.params().get('domain'), t.params().get('type')], ['example.com', 'MX']);
            }
        },
        {
            id: 'share-empty',
            text: 'Sharing with an empty box says there is nothing to share',
            async run(t) {
                await t.open();
                await button(t, 'Share URL').click();
                t.is('message', await t.status(), 'Nothing to share');
                t.is('address', new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'share-long',
            text: 'Text too long for a link is refused with a message',
            change: 'It was put in a link of any length before',
            async run(t) {
                await t.open();
                await input(t).fill('x'.repeat(1600) + '.example');
                await button(t, 'Share URL').click();
                t.is('message', await t.status(), 'URL too long to share');
                t.is('address', new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows the lookup, so a bookmark holds what is on screen',
            change: 'The address changed only on Share before',
            async run(t) {
                await t.open();
                await resolver(t, '1.1.1.2').click();
                await cd(t).check();
                await lookUp(t, 'example.com', 'MX');
                await t.until(() => t.params().get('domain') === 'example.com', 'the address to update');
                t.is('address', ['type', 'resolver', 'cd'].map(name => t.params().get(name)), ['MX', '1.1.1.2', '1']);
                await button(t, 'Clear').click();
                await t.page.evaluate(() => localStorage.clear());
                await lookUp(t, '8.8.8.8', 'A');
                await t.until(() => t.params().get('domain') === '8.8.8.8', 'the address to follow the next lookup');
            }
        },
        {
            id: 'bookmark-settings',
            text: 'Changing the record type, resolver or an option updates the address too',
            change: 'The address changed only on Share before',
            async run(t) {
                await t.open('domain=example.com&type=A&resolver=1.1.1.1');
                await shows(t, '93.184.216.34');
                await type(t).selectOption('TXT');
                await t.until(() => t.params().get('type') === 'TXT', 'the record type in the address');
                await resolver(t, '1.1.1.3').click();
                await t.until(() => t.params().get('resolver') === '1.1.1.3', 'the resolver in the address');
                await dnssec(t).check();
                await t.until(() => t.params().get('do') === '1', 'DO in the address');
                t.is('domain in the address', t.params().get('domain'), 'example.com');
            }
        },
        {
            id: 'saved',
            text: 'The last lookup, with its settings, is still there after closing and reopening the page',
            change: 'Only the list of recent lookups was kept before',
            async run(t) {
                await t.open();
                await resolver(t, '1.1.1.2').click();
                await dnssec(t).check();
                await lookUp(t, 'example.com', 'MX');
                await shows(t, 'mail2');
                await t.open('', 'index');
                await t.open();
                t.is('domain', await input(t).inputValue(), 'example.com');
                t.is('record type', await type(t).inputValue(), 'MX');
                t.is('options', [await cd(t).isChecked(), await dnssec(t).isChecked()], [false, true]);
                t.asked.length = 0;
                await button(t, 'Look up').click();
                await t.until(() => t.asked.length > 0, 'a request');
                t.is('resolver asked', t.asked[0].host, 'security.cloudflare-dns.com');
            }
        },
        {
            id: 'link-wins',
            text: 'A link wins over saved work',
            change: 'Work was not saved before',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.org', 'A');
                await shows(t, '198.51.100.7');
                await t.open('', 'index');
                await t.open('domain=example.com&type=MX');
                await shows(t, 'mail2');
                t.is('domain', await input(t).inputValue(), 'example.com');
            }
        },
        {
            id: 'clear',
            text: 'Clear empties the box, results, DNSSEC options and address, puts the cursor back in the box, and keeps the recent lookups',
            async run(t) {
                await t.open('domain=8.8.8.8&cd=1&do=1');
                await shows(t, 'dns.google.');
                await button(t, 'Clear').click();
                t.is('domain', await input(t).inputValue(), '');
                t.is('results', await results(t).innerText(), '');
                t.is('options', [await cd(t).isChecked(), await dnssec(t).isChecked()], [false, false]);
                t.is('reverse lookup note', (await t.page.locator('body').innerText()).includes('Reverse lookup'), false);
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
                t.ok('cursor is in the box', await input(t).evaluate(el => el === document.activeElement));
                t.is('recent lookups', await recent(t), ['8.8.8.8 · PTR']);
            }
        },
        {
            id: 'clear-settings',
            text: 'Clear also puts the record type back to A and the resolver back to 1.1.1.1',
            change: 'Clear left both as they were before',
            async run(t) {
                await t.open('domain=example.com&type=MX&resolver=1.1.1.3');
                await shows(t, 'mail2');
                await button(t, 'Clear').click();
                t.is('record type', await type(t).inputValue(), 'A');
                t.asked.length = 0;
                await lookUp(t, 'example.com');
                await shows(t, '93.184.216.34');
                t.is('address asked', t.asked.map(a => a.host), ['cloudflare-dns.com']);
            }
        },
        {
            id: 'clear-busy',
            text: 'Clear during a lookup drops it, so its result does not appear afterwards',
            change: 'The result appeared on the cleared page before, which was a fault',
            async run(t) {
                const slow = heldReply([{ name: 'slow.example', type: 1, TTL: 60, data: '192.0.2.50' }]);
                await answerFrom(t, { ...ZONE, 'slow.example A': slow.reply });
                await t.open();
                await lookUp(t, 'slow.example', 'A');
                await button(t, 'Clear').click();
                slow.release();
                await t.page.waitForTimeout(500);
                t.is('results', await results(t).innerText(), '');
                await lookUp(t, 'example.com', 'A');
                await shows(t, '93.184.216.34');
                t.is('records', (await rows(t)).length, 1);
            }
        },
        {
            id: 'long-values',
            text: 'Long names and values can be read and copied in full, on a phone too',
            change: 'On a phone the ends of long values and their Copy buttons were cut off before',
            async run(t) {
                const name = '1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2.ip6.arpa';
                await answerFrom(t, { [`${name} PTR`]: [{ name, type: 12, TTL: 86400, data: 'a-very-long-host-name-for-a-server.in-some-data-centre.example.net.' }] });
                await t.open();
                await lookUp(t, '2001:db8::1');
                await shows(t, 'data-centre');
                // Cut off means outside a box that hides its overflow and offers no way to scroll.
                const cutOff = await results(t).locator('td').evaluateAll(cells => cells.filter(cell => {
                    const box = cell.getBoundingClientRect();
                    for (let el = cell.parentElement; el && el !== document.documentElement; el = el.parentElement) {
                        const overflow = getComputedStyle(el).overflowX;
                        if (overflow === 'auto' || overflow === 'scroll') return false;
                        const outer = el.getBoundingClientRect();
                        if (/hidden|clip/.test(overflow) && (box.right > outer.right + 1 || box.left < outer.left - 1)) return true;
                    }
                    return box.right > innerWidth + 1;
                }).map(cell => cell.innerText.slice(0, 30)));
                t.is('cells cut off', cutOff, []);
                const width = await t.page.evaluate(() => document.documentElement.scrollWidth);
                t.ok('page does not scroll sideways', width <= t.page.viewportSize().width);
            }
        },
        {
            id: 'live',
            text: "A real lookup at Cloudflare finds one.one.one.one's address, and all three resolvers answer",
            async run(t) {
                await t.needsLive('https://cloudflare-dns.com/dns-query?name=one.one.one.one&type=A&ct=application/dns-json');
                await t.context.unroute(CLOUDFLARE);
                await t.open('domain=one.one.one.one&type=A');
                for (const ip of ['1.1.1.1', '1.1.1.2', '1.1.1.3']) {
                    await resolver(t, ip).click();
                    await button(t, 'Look up').click();
                    await t.page.waitForTimeout(100);
                    await results(t).getByText(ip, { exact: true }).first().waitFor({ timeout: 15000 });
                    const found = await t.until(async () => { const r = await rows(t); return r.length && r; }, 'records');
                    t.ok(`1.1.1.1 found through ${ip}`, found.some(row => row[2] === '1.1.1.1'));
                }
            }
        }
    ]
};
