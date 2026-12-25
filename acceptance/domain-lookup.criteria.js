// ABOUTME: Acceptance criteria for Domain Lookup, runnable against the tool before and after the refresh.
// ABOUTME: IANA, the Public Suffix List, registries and registrars are answered with fixtures; live criteria ask the real ones.

const NOW = '2026-06-15T12:00:00Z'; // every criterion runs on this date, so "in 3 weeks" can be checked

const IANA = 'https://data.iana.org/rdap/dns.json';
const SUFFIXES = 'https://publicsuffix.org/list/public_suffix_list.dat';
const COM = 'https://rdap.verisign.com/com/v1/domain/';
const UK = 'https://rdap.nominet.uk/uk/domain/';
const REGISTRAR = 'https://rdap.registrar.example/domain/';

const SERVERS = {
    version: '1.0',
    services: [
        [['com', 'net'], ['https://rdap.verisign.com/com/v1/']],
        [['uk'], ['https://rdap.nominet.uk/uk/']],
        [['ck'], ['http://rdap.nic.ck/', 'https://rdap.nic.ck']],
        [['plain'], ['http://rdap.nic.plain/']]
    ]
};

// The shape of the real list, padded to a believable length: the tool rejects a list that is too short.
const SUFFIX_LIST = [
    '// This Source Code Form is subject to the terms of the Mozilla Public License',
    '// ===BEGIN ICANN DOMAINS===',
    '', '// com', 'com', 'net', 'io', 'de', 'uk', 'co.uk', 'org.uk', '*.ck', '!www.ck',
    ...Array.from({ length: 7000 }, (_, i) => `filler${i}.example`),
    '// ===END ICANN DOMAINS===',
    '// ===BEGIN PRIVATE DOMAINS===', 'github.io', 'blogspot.com', '// ===END PRIVATE DOMAINS==='
].join('\n');

const CORS = { 'access-control-allow-origin': '*' };
const rdap = record => ({ status: 200, contentType: 'application/rdap+json', headers: CORS, body: JSON.stringify(record) });
const missing = { status: 404, contentType: 'application/rdap+json', headers: CORS, body: '{"errorCode":404}' };
const failing = status => ({ status, headers: CORS, body: '' });

// ---- Records, in the form registries send them ----

const vcard = fields => ['vcard', [['version', {}, 'text', '4.0'], ...Object.entries(fields).map(([key, value]) => [key, {}, key === 'tel' ? 'uri' : 'text', value])]];
const contact = (role, fields, more = {}) => ({ objectClassName: 'entity', roles: [role], vcardArray: vcard(fields), ...more });
const event = (eventAction, eventDate) => ({ eventAction, eventDate });
const registrarEntity = (name = 'Fine Names Ltd.', more = {}) => contact('registrar', { fn: name }, { publicIds: [{ type: 'IANA Registrar ID', identifier: '292' }], ...more });

function record(name, more = {}) {
    return {
        objectClassName: 'domain',
        ldhName: name.toUpperCase(),
        status: ['client transfer prohibited'],
        events: [event('registration', '2001-01-13T20:04:05Z'), event('expiration', '2028-03-15T00:00:00Z'), event('last changed', '2026-06-01T09:00:00Z'), event('last update of RDAP database', '2026-06-15T11:58:00Z')],
        nameservers: [{ ldhName: 'NS1.EXAMPLE.NET' }, { ldhName: 'NS2.EXAMPLE.NET' }],
        secureDNS: { delegationSigned: false },
        entities: [registrarEntity()],
        ...more
    };
}

const link = name => [{ rel: 'related', type: 'application/rdap+json', href: REGISTRAR + name }];

// The fullest case: a registry record that points to the registrar's own.
const REGISTRY_RECORD = record('example.com', {
    links: link('example.com'),
    status: ['server transfer prohibited', 'client transfer prohibited', 'client delete prohibited', 'active'],
    nameservers: [{ ldhName: 'NS10.EXAMPLE.NET' }, { ldhName: 'ns2.example.net.' }, { ldhName: 'NS1.EXAMPLE.NET' }],
    secureDNS: { delegationSigned: true }
});
const REGISTRAR_RECORD = record('example.com', {
    entities: [
        contact('registrant', { fn: 'REDACTED FOR PRIVACY', org: 'Example Holdings', adr: ['', '', '', 'London', '', '', 'GB'] }),
        contact('administrative', { fn: 'Data Protected', email: 'Withheld' }),
        registrarEntity('Fine Names Ltd.', { entities: [
            contact('abuse', { fn: 'Fine Names, Ltd', email: 'abuse@finenames.example', tel: 'tel:+44.2055501234' }),
            contact('technical', { fn: 'Registrar Staff', email: 'staff@finenames.example' })
        ] })
    ]
});
const EXAMPLE = { [COM + 'example.com']: rdap(REGISTRY_RECORD), [REGISTRAR + 'example.com']: rdap(REGISTRAR_RECORD) };

// ---- The pretend services ----

// Answers every outside address from `replies`: a reply, or a function given the route. Keeps the addresses asked in t.asked.
async function answerFrom(t, replies) {
    t.asked = [];
    t.accepts = {};
    const known = { [IANA]: rdap(SERVERS), [SUFFIXES]: { status: 200, contentType: 'text/plain', headers: CORS, body: SUFFIX_LIST }, ...replies };
    await t.mock(url => ![new URL(t.base).hostname, 'cdn.jsdelivr.net'].includes(url.hostname), async route => {
        const url = route.request().url();
        t.asked.push(url);
        t.accepts[url] = route.request().headers().accept;
        const reply = known[url] || missing;
        await (typeof reply === 'function' ? reply(route) : route.fulfill(reply)).catch(() => {}); // the page may have given up on it
    });
}

const lookups = t => t.asked.filter(url => url !== IANA && url !== SUFFIXES);
const unreachable = route => route.abort();

// ---- The page ----

const input = t => t.page.getByLabel('Domain', { exact: true });
const button = (t, name) => t.page.getByRole('button', { name, exact: true });
const tabRow = t => t.page.getByRole('group', { name: 'Open domains' });
const tab = (t, name) => tabRow(t).getByRole('button', { name: new RegExp('^' + name.replace(/\./g, '\\.') + '(,|$)') });
const result = t => t.page.locator('#result');
const text = async t => (await result(t).innerText()).replace(/\s+/g, ' ');
const row = (t, label) => result(t).locator(`[data-row="${label}"] dd`);
const value = async (t, label) => (await row(t, label).innerText()).replace(/\s+/g, ' ').trim();

// The names of the open tabs, and of the one that is selected.
const tabs = t => tabRow(t).locator('[data-name]').evaluateAll(all => all.map(el => el.dataset.name));
const selected = t => tabRow(t).locator('[data-name]').evaluateAll(all => all.filter(el => el.querySelector('[aria-pressed="true"]')).map(el => el.dataset.name));

// Waits for a text in the result. Capitals are ignored, because a theme may draw labels in them.
async function shows(t, part) {
    await t.until(async () => (await text(t)).toLowerCase().includes(part.toLowerCase()), `"${part}" in the result`);
    t.ok(`"${part}" is shown`, true);
}

async function lookUp(t, name) {
    await input(t).fill(name);
    await button(t, 'Look up').click();
}

// Pastes into the empty box. As in a browser, the text goes in as it is unless the page handles the paste itself.
async function paste(t, content) {
    await input(t).fill('');
    await input(t).focus();
    const left = await input(t).evaluate((el, pasted) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData('text/plain', pasted);
        return el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    }, content);
    if (left) await t.page.keyboard.insertText(content);
}

// The compare table: { row label: [cell text, …] }, with '' for the names row.
const table = t => result(t).locator('table tr').evaluateAll(rows => Object.fromEntries(rows.map(r => {
    const [label, ...cells] = [...r.cells].map(cell => cell.textContent.trim());
    return [label, cells];
})));

// Names one.com, two.com, … with a plain record each.
const simple = (...names) => Object.fromEntries(names.map(name => [COM + name, rdap(record(name))]));
const TEN = Array.from({ length: 10 }, (_, i) => `site${i}.com`);

// Replies that wait until release() is called, counting how many wait at once.
function gate(names) {
    const g = { waiting: 0, most: 0 };
    const wait = new Promise(done => { g.release = done; });
    g.replies = Object.fromEntries(names.map(name => [COM + name, async route => {
        g.most = Math.max(g.most, ++g.waiting);
        await wait;
        await new Promise(done => setTimeout(done, 30));
        g.waiting--;
        await route.fulfill(rdap(record(name)));
    }]));
    return g;
}

module.exports = {
    async setup(t) {
        await t.page.clock.setFixedTime(new Date(NOW));
        await answerFrom(t, { ...EXAMPLE, ...simple('one.com', 'two.com', 'three.com', ...TEN) });
    },
    criteria: [
        {
            id: 'first-visit',
            text: 'A first visit shows an empty box ready for a domain, no tabs and no result, and asks nothing of anyone',
            async run(t) {
                await t.open();
                t.is('domain', await input(t).inputValue(), '');
                if (!t.mobile) t.ok('cursor is in the box', await input(t).evaluate(el => el === document.activeElement));
                t.is('tabs shown', await tabRow(t).isVisible(), false);
                t.is('result', await text(t), '');
                await t.page.waitForTimeout(400);
                t.is('requests', t.asked, []);
            }
        },
        {
            id: 'lookup',
            text: 'Look up asks the registry once, then the registrar it points to, and shows the main facts',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com');
                await shows(t, 'Registrar');
                t.is('requests', lookups(t), [COM + 'example.com', REGISTRAR + 'example.com']);
                t.is('format asked for', t.accepts[COM + 'example.com'], 'application/rdap+json');
                t.is('registrar', await value(t, 'Registrar'), 'Fine Names Ltd. · IANA ID 292');
                t.is('registered', await value(t, 'Registered'), '13 Jan 2001(25 years ago)');
                t.is('expires', await value(t, 'Expires'), '15 Mar 2028(in 1 year 9 months)');
                t.is('updated', await value(t, 'Updated'), '1 Jun 2026(2 weeks ago)');
                t.is('DNSSEC', await value(t, 'DNSSEC'), 'Signed');
                t.has('sources', await text(t), 'RDAP sources: rdap.verisign.com (registry) · rdap.registrar.example (registrar)');
                t.has('freshness', await text(t), 'Registry data last refreshed 15 Jun 2026, 11:58 UTC');
            }
        },
        {
            id: 'headline',
            text: 'The result opens with a plain sentence saying how old the domain is, who it is with and when it expires',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com');
                await shows(t, 'Registered 25 years ago with Fine Names Ltd. Expires in 1 year 9 months.');
                t.is('name', await result(t).getByRole('heading', { level: 2 }).innerText(), 'example.com');
                t.is('expiry badge', /Expires soon|Expired/i.test(await text(t)), false);
            }
        },
        {
            id: 'enter',
            text: 'Pressing Enter in the box looks the domain up',
            async run(t) {
                await t.open();
                await input(t).fill('one.com');
                await input(t).press('Enter');
                await shows(t, 'Fine Names');
                t.is('tabs', await tabs(t), ['one.com']);
            }
        },
        {
            id: 'relative-dates',
            text: 'Ages and expiry times are counted in days, weeks, months and years as people would say them',
            async run(t) {
                const dates = [
                    ['2026-06-15T23:00:00Z', 'today'], ['2026-06-16T00:30:00Z', 'in 1 day'], ['2026-06-28T00:00:00Z', 'in 13 days'],
                    ['2026-06-29T00:00:00Z', 'in 2 weeks'], ['2026-08-15T00:00:00Z', 'in 2 months'], ['2027-06-15T00:00:00Z', 'in 1 year'],
                    ['2029-06-14T00:00:00Z', 'in 2 years 11 months'], ['2029-06-15T00:00:00Z', 'in 3 years']
                ];
                await answerFrom(t, Object.fromEntries(dates.map(([date], i) => [COM + `d${i}.com`, rdap(record(`d${i}.com`, { events: [event('expiration', date)] }))])));
                await t.open();
                for (const [i, [, phrase]] of dates.entries()) {
                    await lookUp(t, `d${i}.com`);
                    await t.until(async () => (await selected(t))[0] === `d${i}.com` && await row(t, 'Expires').count(), 'the result');
                    t.has('expires', await value(t, 'Expires'), `(${phrase})`);
                }
            }
        },
        {
            id: 'expiry-badges',
            text: 'A domain with 30 days or fewer left is marked Expires soon, and one past its date is marked Expired',
            async run(t) {
                const expiring = (name, date) => ({ [COM + name]: rdap(record(name, { events: [event('expiration', date)] })) });
                await answerFrom(t, { ...expiring('soon.com', '2026-07-15T12:00:00Z'), ...expiring('later.com', '2026-07-16T12:00:00Z'), ...expiring('gone.com', '2026-06-10T00:00:00Z') });
                await t.open();
                await lookUp(t, 'soon.com');
                await shows(t, 'Expires soon');
                await lookUp(t, 'later.com');
                await shows(t, '16 Jul 2026');
                t.is('badge with 31 days left', /Expires soon|Expired/i.test(await text(t)), false);
                await lookUp(t, 'gone.com');
                await shows(t, 'Expired 5 days ago.');
                t.ok('Expired badge', await result(t).getByText('Expired', { exact: true }).isVisible());
            }
        },
        {
            id: 'lapsed',
            text: 'A domain in its redemption or pending-delete period is marked Expired even if its date is still ahead',
            async run(t) {
                await answerFrom(t, {
                    [COM + 'redeem.com']: rdap(record('redeem.com', { status: ['redemption period'] })),
                    [COM + 'delete.com']: rdap(record('delete.com', { status: ['pendingDelete'] }))
                });
                await t.open();
                for (const [name, status] of [['redeem.com', 'Redemption period'], ['delete.com', 'Pending deletion']]) {
                    await lookUp(t, name);
                    await shows(t, status);
                    t.has(name, await text(t), 'The registration has lapsed.');
                    t.ok('Expired badge', await result(t).getByText('Expired', { exact: true }).isVisible());
                }
            }
        },
        {
            id: 'status',
            text: 'Status codes are shown in plain words, in alphabetical order, with the original codes on hover',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com');
                await shows(t, 'Status');
                t.is('status', await value(t, 'Status'), 'Active · Delete locked · Transfer locked');
                t.is('codes on hover', await row(t, 'Status').getByText('Transfer locked').getAttribute('title'), 'server transfer prohibited, client transfer prohibited');
            }
        },
        {
            id: 'status-all',
            text: 'Every standard status code has its plain name, and an unknown one is shown as it is',
            async run(t) {
                const names = {
                    ok: 'Active', clientDeleteProhibited: 'Delete locked', inactive: 'Inactive (no nameservers)', 'locked by court': 'locked by court',
                    'server hold': 'On hold (not resolving)', autoRenewPeriod: 'Auto-renew grace period', 'pending transfer': 'Pending transfer',
                    clientRenewProhibited: 'Renewal locked', serverTransferProhibited: 'Transfer locked', 'server update prohibited': 'Update locked'
                };
                await answerFrom(t, { [COM + 'codes.com']: rdap(record('codes.com', { status: Object.keys(names) })) });
                await t.open();
                await lookUp(t, 'codes.com');
                await shows(t, 'Status');
                const shown = await row(t, 'Status').locator('[title]').evaluateAll(all => Object.fromEntries(all.map(el => [el.title, el.textContent])));
                t.is('names', Object.keys(names).map(code => shown[code]), Object.values(names));
            }
        },
        {
            id: 'nameservers',
            text: 'Nameservers are listed in natural order (ns1, ns2, ns10), and Copy puts them on the clipboard one per line',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com');
                await shows(t, 'Nameservers');
                const names = ['ns1.example.net', 'ns2.example.net', 'ns10.example.net'];
                t.is('nameservers', await row(t, 'Nameservers').locator('li').allInnerTexts(), names);
                await button(t, 'Copy nameservers').click();
                await t.until(async () => await t.status() === 'Copied to clipboard', 'the message');
                t.is('clipboard', await t.clipboard(), names.join('\n'));
            }
        },
        {
            id: 'contacts',
            text: 'Contacts show what the records really hold: withheld details say so, and the registrar\'s staff are not shown as the domain\'s contacts',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com');
                await shows(t, 'Contacts');
                t.is('registrant', await value(t, 'Registrant'), 'Example Holdings · London, GB');
                t.is('administrative', await value(t, 'Administrative'), 'Redacted for privacy');
                t.is('abuse, without repeating the registrar', await value(t, 'Abuse'), 'abuse@finenames.example · +44.2055501234');
                t.is('technical rows', await row(t, 'Technical').count(), 0);
                t.is('registrar staff shown', (await value(t, 'Abuse')).includes('staff@'), false);
            }
        },
        {
            id: 'contacts-apart',
            text: 'When registry and registrar name different people, their details are never mixed; when both name the same contact, they are combined',
            async run(t) {
                const pair = (name, handles) => ({
                    [COM + name]: rdap(record(name, { links: link(name), entities: [registrarEntity(), contact('registrant', { fn: 'Ann Registry', tel: 'tel:+1.111' }, { handle: handles[0] })] })),
                    [REGISTRAR + name]: rdap(record(name, { entities: [contact('registrant', { org: 'Bee Corp', email: 'bee@corp.example' }, { handle: handles[1] })] }))
                });
                await answerFrom(t, { ...pair('apart.com', ['H1', 'H2']), ...pair('same.com', ['H1', 'H1']) });
                await t.open();
                await lookUp(t, 'apart.com');
                await shows(t, 'Bee Corp');
                t.is('different contacts', await value(t, 'Registrant'), 'Bee Corp · bee@corp.example');
                await lookUp(t, 'same.com');
                await shows(t, 'Ann Registry');
                t.is('same contact', await value(t, 'Registrant'), 'Ann Registry · Bee Corp · bee@corp.example · +1.111');
            }
        },
        {
            id: 'raw',
            text: 'Both raw records can be opened and copied, exactly as they were sent',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com');
                await shows(t, 'Raw registrar record');
                for (const [title, sent] of [['Raw registry record', REGISTRY_RECORD], ['Raw registrar record', REGISTRAR_RECORD]]) {
                    const copy = button(t, 'Copy ' + title.toLowerCase());
                    t.is(`${title} open at first`, await copy.isVisible(), false);
                    await result(t).getByText(title, { exact: true }).click();
                    await t.page.evaluate(() => navigator.clipboard.writeText(''));
                    await copy.click();
                    const copied = await t.until(() => t.clipboard(), 'the clipboard');
                    t.is(`${title} copied`, copied === JSON.stringify(sent, null, 2), true);
                    t.has(`${title} on screen`, await result(t).locator('pre:visible').last().innerText(), '"objectClassName": "domain"');
                }
            }
        },
        {
            id: 'copy-summary',
            text: 'Copy summary puts the whole summary on the clipboard as plain text',
            async run(t) {
                await t.open();
                await lookUp(t, 'example.com');
                await shows(t, 'Contacts');
                await button(t, 'Copy summary').click();
                await t.until(async () => await t.status() === 'Copied to clipboard', 'the message');
                const copied = await t.clipboard();
                const expected = [
                    'example.com',
                    'Registered 25 years ago with Fine Names Ltd. Expires in 1 year 9 months.',
                    '',
                    'Registrar: Fine Names Ltd. · IANA ID 292',
                    'Registered: 13 Jan 2001',
                    'Expires: 15 Mar 2028',
                    'Updated: 1 Jun 2026',
                    'Status: Active · Delete locked · Transfer locked',
                    'Nameservers: ns1.example.net, ns2.example.net, ns10.example.net',
                    'DNSSEC: Signed',
                    '',
                    'Contacts',
                    'Registrant: Example Holdings · London, GB',
                    'Administrative: Redacted for privacy',
                    'Abuse: abuse@finenames.example · +44.2055501234',
                    '',
                    'RDAP sources: rdap.verisign.com (registry) · rdap.registrar.example (registrar)'
                ];
                t.is('lines', copied.split('\n'), expected);
            }
        },
        {
            id: 'copy-fails',
            text: 'If the browser refuses the clipboard, Copy says it failed',
            async run(t) {
                await t.open();
                await lookUp(t, 'one.com');
                await shows(t, 'Fine Names');
                await t.refuseClipboard();
                await button(t, 'Copy summary').click();
                await t.until(async () => /failed/.test(await t.status()), 'the message');
                t.is('message', await t.status(), 'Copy failed — select and copy manually');
            }
        },
        {
            id: 'subdomain',
            text: 'A subdomain is looked up as its registered domain with one request, and the page says so',
            async run(t) {
                await answerFrom(t, { [UK + 'bbc.co.uk']: rdap(record('bbc.co.uk')) });
                await t.open();
                await lookUp(t, 'www.bbc.co.uk');
                await shows(t, 'Showing bbc.co.uk, the registered domain for www.bbc.co.uk');
                t.is('requests', lookups(t), [UK + 'bbc.co.uk']);
                t.is('tabs', await tabs(t), ['bbc.co.uk']);
                t.is('box', await input(t).inputValue(), 'bbc.co.uk');
            }
        },
        {
            id: 'suffix-rules',
            text: 'Endings with special rules are respected: *.ck covers any label, www.ck is an exception, and services such as github.io are not endings',
            async run(t) {
                await answerFrom(t, {
                    'https://rdap.nic.ck/domain/shop.co.ck': rdap(record('shop.co.ck')),
                    'https://rdap.nic.ck/domain/www.ck': rdap(record('www.ck')),
                    'https://rdap.identitydigital.services/rdap/domain/github.io': rdap(record('github.io'))
                });
                await t.open();
                for (const [asked, name] of [['a.shop.co.ck', 'shop.co.ck'], ['a.www.ck', 'www.ck'], ['user.github.io', 'github.io']]) {
                    await lookUp(t, asked);
                    await shows(t, `Showing ${name}, the registered domain for ${asked}`);
                }
                t.is('requests', lookups(t).map(url => url.split('/').pop()), ['shop.co.ck', 'www.ck', 'github.io']);
            }
        },
        {
            id: 'ending',
            text: 'An ending typed on its own, such as co.uk, is explained without asking the registry',
            async run(t) {
                await t.open();
                await lookUp(t, 'co.uk');
                await shows(t, 'co.uk is an ending that domains are registered under, not a domain itself');
                t.is('requests', lookups(t), []);
                t.is('Try again shown', await button(t, 'Try again').count(), 0);
            }
        },
        {
            id: 'paste',
            text: 'A pasted web address, email address or subdomain is cut down to its registered domain in the box',
            async run(t) {
                await t.open();
                for (const [pasted, name] of [['https://www.shop.bbc.co.uk/news?x=1,2', 'bbc.co.uk'], ['someone@mail.Example.COM', 'example.com'], ['https://user:pw@example.com:8080/#a', 'example.com'], ['Example.com.', 'example.com']]) {
                    await paste(t, pasted);
                    await t.until(async () => await input(t).inputValue() === name, `${name} in the box`);
                    t.is(pasted, await input(t).inputValue(), name);
                }
            }
        },
        {
            id: 'paste-list',
            text: 'A pasted list becomes a tidy list of registered domains without repeats, and entries that are not domains stay as they were',
            async run(t) {
                await t.open();
                await paste(t, 'https://www.one.com/a,b\ntwo.com; oops one.com');
                await t.until(async () => await input(t).inputValue() === 'one.com, two.com, oops', 'the list');
                t.is('box', await input(t).inputValue(), 'one.com, two.com, oops');
                await paste(t, 'nothing here');
                t.is('text without a domain', await input(t).inputValue(), 'nothing here');
            }
        },
        {
            id: 'typed-forms',
            text: 'A typed web address or email address works too',
            async run(t) {
                await t.open();
                for (const typed of ['HTTPS://WWW.One.com/path?q=1', 'info@one.com', 'one.com:443']) {
                    t.asked.length = 0;
                    await lookUp(t, typed);
                    await t.until(async () => lookups(t).length && (await text(t)).includes('Fine Names'), 'the result');
                    t.is(typed, lookups(t), [COM + 'one.com']);
                }
                t.is('tabs', await tabs(t), ['one.com']);
            }
        },
        {
            id: 'invalid',
            text: 'Input that is not a domain gets a clear message, opens no tab and sends nothing',
            async run(t) {
                await t.open();
                for (const wrong of ['', '   ', 'localhost', 'bad_name.com', '-x.com']) {
                    await lookUp(t, wrong);
                    t.is(`"${wrong}"`, await t.status(), 'Enter a domain such as example.com');
                }
                for (const ip of ['8.8.8.8', '2001:db8::1', 'http://[2001:db8::1]/']) {
                    await lookUp(t, ip);
                    t.is(ip, await t.status(), "IP addresses aren't supported — enter a domain such as example.com");
                }
                t.is('tabs shown', await tabRow(t).isVisible(), false);
                t.is('requests', lookups(t), []);
            }
        },
        {
            id: 'several',
            text: 'Several domains at once open a tab each and look up only the last; the others load when pressed',
            async run(t) {
                await t.open();
                await lookUp(t, 'one.com, two.com three.com');
                await shows(t, 'Fine Names');
                t.is('tabs', await tabs(t), ['one.com', 'two.com', 'three.com']);
                t.is('selected', await selected(t), ['three.com']);
                t.is('requests', lookups(t), [COM + 'three.com']);
                await tab(t, 'one.com').click();
                await t.until(async () => (await selected(t))[0] === 'one.com' && (await text(t)).includes('Fine Names'), 'one.com');
                t.is('box', await input(t).inputValue(), 'one.com');
                await tab(t, 'three.com').click();
                t.has('result at once', await text(t), 'Fine Names');
                t.is('requests, with none repeated', lookups(t), [COM + 'three.com', COM + 'one.com']);
            }
        },
        {
            id: 'skipped',
            text: 'Entries in a list that are not domains are left out, and the message says how many',
            async run(t) {
                await t.open();
                await lookUp(t, 'one.com, oops, two.com');
                t.is('message', await t.status(), "Skipped 1 entry that isn't a valid domain");
                await lookUp(t, 'one.com, oops, nope');
                t.is('message', await t.status(), "Skipped 2 entries that aren't valid domains");
                t.is('tabs', await tabs(t), ['one.com', 'two.com']);
            }
        },
        {
            id: 'ten-tabs',
            text: 'At most ten domains can be open; more are refused with a message',
            async run(t) {
                await t.open();
                await lookUp(t, [...TEN, 'one.com'].join(' '));
                t.is('message for eleven', await t.status(), 'Only the first 10 domains were opened');
                t.is('tabs', await tabs(t), TEN);
                await lookUp(t, 'two.com');
                t.is('message for one more', await t.status(), '10 domains open — close one to add another');
                t.is('tabs', await tabs(t), TEN);
            }
        },
        {
            id: 'again',
            text: 'Looking up a domain that is already open looks it up afresh, without a second tab',
            async run(t) {
                await t.open();
                await lookUp(t, 'one.com');
                await shows(t, 'Fine Names');
                await answerFrom(t, { [COM + 'one.com']: rdap(record('one.com', { entities: [registrarEntity('New Names Inc.')] })) });
                await button(t, 'Look up').click();
                await shows(t, 'New Names Inc.');
                t.is('tabs', await tabs(t), ['one.com']);
            }
        },
        {
            id: 'close',
            text: 'The × closes a tab and moves to its neighbour; closing the last one empties the page',
            async run(t) {
                await t.open('domains=one.com,two.com,three.com&active=two.com');
                await shows(t, 'Fine Names');
                await button(t, 'Close two.com').click();
                t.is('tabs', await tabs(t), ['one.com', 'three.com']);
                t.is('selected', await selected(t), ['three.com']);
                await button(t, 'Close one.com').click();
                t.is('selected after closing another', await selected(t), ['three.com']);
                await button(t, 'Close three.com').click();
                t.is('tabs shown', await tabRow(t).isVisible(), false);
                t.is('result', await text(t), '');
                t.is('box', await input(t).inputValue(), '');
            }
        },
        {
            id: 'tab-keys',
            text: 'Left, Right, Home and End move between the tabs',
            async run(t) {
                await t.open('domains=one.com,two.com,three.com');
                await shows(t, 'Fine Names');
                await tab(t, 'one.com').focus();
                const at = () => t.page.evaluate(() => document.activeElement.closest('[data-name]').dataset.name);
                for (const [key, name] of [['ArrowRight', 'two.com'], ['End', 'three.com'], ['ArrowRight', 'one.com'], ['ArrowLeft', 'three.com'], ['Home', 'one.com']]) {
                    await t.page.keyboard.press(key);
                    t.is(`after ${key}`, await at(), name);
                }
            }
        },
        {
            id: 'tab-states',
            text: 'Each tab says in words whether it is waiting, loading or has failed',
            async run(t) {
                const slow = gate(['two.com']);
                await answerFrom(t, { [COM + 'one.com']: failing(500), ...slow.replies });
                await t.open('domains=one.com,two.com,three.com');
                await shows(t, 'error 500');
                await tab(t, 'two.com').click();
                await shows(t, 'Looking up two.com…');
                const names = await tabRow(t).locator('[data-name] > :first-child').evaluateAll(all => all.map(el => el.getAttribute('aria-label')));
                t.is('tabs', names, ['one.com, lookup failed', 'two.com, loading', 'three.com, not loaded yet']);
                slow.release();
                await shows(t, 'Fine Names');
                t.ok('two.com is plain once loaded', await button(t, 'two.com').isVisible());
            }
        },
        {
            id: 'compare',
            text: 'Compare shows every open domain side by side in one table',
            async run(t) {
                await t.open('domains=example.com,one.com');
                await shows(t, 'Contacts');
                await button(t, 'Compare').click();
                await t.until(async () => (await table(t)).DNSSEC?.length === 2, 'both columns');
                const shown = await table(t);
                t.is('names', shown[''], ['example.com', 'one.com']);
                t.is('registrar', shown.Registrar, ['Fine Names Ltd.', 'Fine Names Ltd.']);
                t.is('registered', shown.Registered, ['13 Jan 2001', '13 Jan 2001']);
                t.is('expires', shown.Expires, ['15 Mar 2028', '15 Mar 2028']);
                t.is('updated', shown.Updated, ['1 Jun 2026', '1 Jun 2026']);
                t.is('status', shown.Status, ['Active\nDelete locked\nTransfer locked', 'Transfer locked']);
                t.is('nameservers', shown.Nameservers, ['ns1.example.net\nns2.example.net\nns10.example.net', 'ns1.example.net\nns2.example.net']);
                t.is('DNSSEC', shown.DNSSEC, ['Signed', 'Not signed']);
                t.is('registrant', shown.Registrant, ['Example Holdings', '—']);
                t.is('Compare is pressed', await button(t, 'Compare').getAttribute('aria-pressed'), 'true');
                t.is('requests, with none repeated', lookups(t), [COM + 'example.com', REGISTRAR + 'example.com', COM + 'one.com']);
            }
        },
        {
            id: 'compare-needs-two',
            text: 'Compare is offered only with two or more domains open, and closing down to one returns to the single view',
            async run(t) {
                await t.open('domains=one.com');
                await shows(t, 'Fine Names');
                t.is('Compare with one domain', await button(t, 'Compare').isVisible(), false);
                await lookUp(t, 'two.com');
                await button(t, 'Compare').click();
                await result(t).locator('table').waitFor();
                await button(t, 'Close two.com').click();
                t.is('table shown', await result(t).locator('table').count(), 0);
                t.is('Compare after closing', await button(t, 'Compare').isVisible(), false);
                t.is('selected', await selected(t), ['one.com']);
            }
        },
        {
            id: 'compare-copy',
            text: 'Copy table gives tab-separated text that pastes into a spreadsheet as the same grid',
            async run(t) {
                await t.open('domains=example.com,one.com&view=compare');
                await t.until(async () => (await table(t)).DNSSEC?.length === 2, 'both columns');
                await button(t, 'Copy table').click();
                await t.until(async () => await t.status() === 'Copied to clipboard', 'the message');
                t.is('clipboard', (await t.clipboard()).split('\n').map(line => line.split('\t')), [
                    ['', 'example.com', 'one.com'],
                    ['Registrar', 'Fine Names Ltd.', 'Fine Names Ltd.'],
                    ['Registered', '13 Jan 2001', '13 Jan 2001'],
                    ['Expires', '15 Mar 2028', '15 Mar 2028'],
                    ['Updated', '1 Jun 2026', '1 Jun 2026'],
                    ['Status', 'Active, Delete locked, Transfer locked', 'Transfer locked'],
                    ['Nameservers', 'ns1.example.net, ns2.example.net, ns10.example.net', 'ns1.example.net, ns2.example.net'],
                    ['DNSSEC', 'Signed', 'Not signed'],
                    ['Registrant', 'Example Holdings', '']
                ]);
            }
        },
        {
            id: 'compare-leave',
            text: 'Pressing Compare again returns to the domain selected before; pressing a column heading or a tab opens that domain',
            async run(t) {
                await t.open('domains=one.com,two.com,three.com&active=two.com');
                await shows(t, 'Fine Names');
                await button(t, 'Compare').click();
                await result(t).locator('table').waitFor();
                t.is('selected while comparing', await selected(t), []);
                await button(t, 'Compare').click();
                t.is('after Compare again', await selected(t), ['two.com']);
                await button(t, 'Compare').click();
                await result(t).locator('th').getByRole('button', { name: 'one.com' }).click();
                t.is('after the column heading', await selected(t), ['one.com']);
                await button(t, 'Compare').click();
                await tab(t, 'three.com').click();
                t.is('after the tab', await selected(t), ['three.com']);
                t.is('table shown', await result(t).locator('table').count(), 0);
            }
        },
        {
            id: 'compare-add',
            text: 'A domain looked up while comparing joins the table as a new column and is scrolled into view',
            async run(t) {
                await t.open('domains=one.com,two.com,three.com&view=compare');
                await t.until(async () => (await table(t)).DNSSEC?.length === 3, 'three columns');
                await lookUp(t, 'example.com');
                await t.until(async () => (await table(t)).DNSSEC?.length === 4, 'four columns');
                t.is('names', (await table(t))[''], ['one.com', 'two.com', 'three.com', 'example.com']);
                const box = await result(t).locator('th').getByRole('button', { name: 'example.com' }).boundingBox();
                t.ok('new column is on screen', box.x >= 0 && box.x + box.width <= t.page.viewportSize().width);
            }
        },
        {
            id: 'compare-queue',
            text: 'Compare looks up at most three domains at a time, and gets through all of them',
            async run(t) {
                const slow = gate(TEN);
                await answerFrom(t, slow.replies);
                await t.open(`domains=${TEN.join(',')}&view=compare`);
                await t.until(() => slow.waiting === 3, 'three lookups');
                await t.page.waitForTimeout(200);
                const cells = Object.values(await table(t))[1];
                t.is('columns loading and waiting', [cells.filter(c => c === 'Loading…').length, cells.filter(c => c === 'Waiting…').length], [3, 7]);
                slow.release();
                await t.until(async () => (await table(t)).DNSSEC?.length === 10, 'all ten columns');
                t.is('most at once', slow.most, 3);
            }
        },
        {
            id: 'compare-failure',
            text: 'A failed column says why and has its own Try again, while the others are shown',
            async run(t) {
                let calls = 0;
                await answerFrom(t, { ...simple('one.com'), [COM + 'two.com']: route => route.fulfill(++calls === 1 ? failing(500) : rdap(record('two.com'))) });
                await t.open('domains=one.com,two.com&view=compare');
                await t.until(async () => (await result(t).innerText()).includes('The registry had a problem (error 500)'), 'the failure');
                t.has('other column', await text(t), 'Fine Names Ltd.');
                await button(t, 'Try again').click();
                await t.until(async () => (await table(t)).DNSSEC?.length === 2, 'both columns');
                t.is('registrar', (await table(t)).Registrar, ['Fine Names Ltd.', 'Fine Names Ltd.']);
            }
        },
        {
            id: 'compare-partial',
            text: "A column whose registrar's record could not be loaded is marked Partial, on screen and in the copied table",
            async run(t) {
                await answerFrom(t, { ...EXAMPLE, ...simple('one.com'), [REGISTRAR + 'example.com']: failing(503) });
                await t.open('domains=example.com,one.com&view=compare');
                await t.until(async () => (await table(t)).DNSSEC?.length === 2, 'both columns');
                const headings = (await table(t))[''];
                t.has('first heading', headings[0], /^example\.com\s*Partial$/);
                t.is('second heading', headings[1], 'one.com');
                await button(t, 'Copy table').click();
                await t.until(async () => await t.status() === 'Copied to clipboard', 'the message');
                t.is('copied names', (await t.clipboard()).split('\n')[0], '\texample.com (partial)\tone.com');
            }
        },
        {
            id: 'compare-scroll',
            text: 'A wide compare table scrolls sideways inside its frame, with the row names staying in view and the page itself still',
            async run(t) {
                await t.open(`domains=${TEN.join(',')}&view=compare`);
                await t.until(async () => (await table(t)).DNSSEC?.length === 10, 'all ten columns');
                const last = result(t).locator('th').getByRole('button', { name: 'site9.com' });
                const label = async () => Math.round((await result(t).locator('th').getByText('Registrar', { exact: true }).boundingBox()).x);
                const labelBefore = await label();
                t.ok('last column starts off screen', (await last.boundingBox()).x > t.page.viewportSize().width);
                const scrolled = await result(t).locator('table').evaluate(el => {
                    let box = el.parentElement;
                    while (box && !/auto|scroll/.test(getComputedStyle(box).overflowX)) box = box.parentElement;
                    if (box) box.scrollLeft = 99999;
                    return Boolean(box);
                });
                t.ok('table has its own scrolling', scrolled);
                const end = await last.boundingBox();
                t.ok('last column can be reached', end.x + end.width <= t.page.viewportSize().width + 1);
                t.ok('row names have not moved', Math.abs(await label() - labelBefore) <= 2);
                t.ok('page does not scroll sideways', await t.page.evaluate(() => document.documentElement.scrollWidth) <= t.page.viewportSize().width);
            }
        },
        {
            id: 'not-registered',
            text: 'A domain with no registration says so, and does not claim that it is available',
            async run(t) {
                await t.open();
                await lookUp(t, 'www.free-name.com');
                await shows(t, 'No registration found for free-name.com');
                t.has('caution', await text(t), 'This does not guarantee the domain is available.');
                t.is('requests', lookups(t), [COM + 'free-name.com']);
            }
        },
        {
            id: 'errors',
            text: 'Each way a registry can fail is named in plain words, with Try again only when it can help',
            async run(t) {
                await answerFrom(t, {
                    [COM + 'busy.com']: failing(429), [COM + 'down.com']: failing(503), [COM + 'rejected.com']: failing(400),
                    [COM + 'dead.com']: unreachable, [COM + 'garbled.com']: { status: 200, headers: CORS, body: '<html>' }
                });
                await t.open();
                for (const [name, message, retry] of [
                    ['busy.com', 'The registry is rate limiting requests — try again shortly', 1],
                    ['down.com', 'The registry had a problem (error 503) — try again shortly', 1],
                    ['rejected.com', 'The registry rejected rejected.com as not a valid domain', 0],
                    ['dead.com', 'Could not reach rdap.verisign.com', 1],
                    ['garbled.com', 'The registry sent a record that could not be read', 1]
                ]) {
                    await lookUp(t, name);
                    await shows(t, message);
                    t.ok('marked as an error in words', await result(t).getByText('Error', { exact: true }).isVisible());
                    t.is('Try again offered', await button(t, 'Try again').count(), retry);
                }
            }
        },
        {
            id: 'try-again',
            text: 'Try again repeats a failed lookup and shows the result',
            async run(t) {
                let calls = 0;
                await answerFrom(t, { [COM + 'one.com']: route => ++calls === 1 ? route.abort() : route.fulfill(rdap(record('one.com'))) });
                await t.open();
                await lookUp(t, 'one.com');
                await shows(t, 'Could not reach');
                await button(t, 'Try again').click();
                await shows(t, 'Fine Names');
                t.is('requests', lookups(t).length, 2);
            }
        },
        {
            id: 'timeout',
            text: 'A server that does not answer within ten seconds is given up on, with a message',
            async run(t) {
                await answerFrom(t, { [COM + 'one.com']: () => Promise.resolve() });
                await t.page.clock.install({ time: new Date(NOW) });
                await t.open();
                await lookUp(t, 'one.com');
                await t.until(() => lookups(t).length === 1, 'the request');
                await t.page.clock.runFor(9000);
                t.has('after 9 seconds', await text(t), 'Looking up one.com…');
                await t.page.clock.runFor(1500);
                await shows(t, 'rdap.verisign.com took too long to answer — try again');
                t.ok('Try again is offered', await button(t, 'Try again').isVisible());
            }
        },
        {
            id: 'offline',
            text: 'With no internet connection the page says you appear to be offline',
            async run(t) {
                await t.open();
                await answerFrom(t, { [IANA]: unreachable, [SUFFIXES]: unreachable });
                await t.context.setOffline(true);
                await lookUp(t, 'one.com');
                await shows(t, 'You appear to be offline — check your connection and try again');
            }
        },
        {
            id: 'no-server',
            text: 'An ending with no lookup service, or only an insecure one, says so without Try again',
            async run(t) {
                await t.open();
                for (const [name, ending] of [['example.de', 'de'], ['example.plain', 'plain']]) {
                    await lookUp(t, name);
                    await shows(t, `Can't look up .${ending} domains — no lookup service (RDAP) is listed for .${ending}`);
                    t.is('Try again shown', await button(t, 'Try again').count(), 0);
                }
                t.is('requests', lookups(t), []);
            }
        },
        {
            id: 'extra-servers',
            text: "The endings .io, .us, .ch, .me and .co are looked up at their registries although IANA's list lacks them",
            async run(t) {
                const servers = { io: 'https://rdap.identitydigital.services/rdap/', us: 'https://rdap.nic.us/', ch: 'https://rdap.nic.ch/', me: 'https://rdap.identitydigital.services/rdap/', co: 'https://rdap.registry.co/co/' };
                const urls = Object.entries(servers).map(([tld, url]) => `${url}domain/example.${tld}`);
                await answerFrom(t, Object.fromEntries(urls.map(url => [url, rdap(record(url.split('/').pop()))])));
                await t.open();
                for (const tld of Object.keys(servers)) {
                    await lookUp(t, 'example.' + tld);
                    await t.until(async () => (await selected(t))[0] === 'example.' + tld && (await text(t)).includes('Fine Names'), 'the result');
                }
                t.is('requests', lookups(t), urls);
            }
        },
        {
            id: 'registrar-fails',
            text: "If the registrar's record cannot be loaded, the registry's facts are still shown with a note",
            async run(t) {
                await answerFrom(t, { ...EXAMPLE, [REGISTRAR + 'example.com']: unreachable });
                await t.open();
                await lookUp(t, 'example.com');
                await shows(t, "The registrar's record could not be loaded");
                t.is('registrar', await value(t, 'Registrar'), 'Fine Names Ltd. · IANA ID 292');
                t.is('registrar raw record', await result(t).getByText('Raw registrar record').count(), 0);
            }
        },
        {
            id: 'insecure-link',
            text: "A registrar link that is not https is not followed",
            async run(t) {
                const links = href => ({ links: [{ rel: 'related', type: 'application/rdap+json', href }] });
                await answerFrom(t, { [COM + 'one.com']: rdap(record('one.com', links('http://rdap.registrar.example/domain/one.com'))), [COM + 'two.com']: rdap(record('two.com', links('javascript:window.hacked=1'))) });
                await t.open();
                for (const name of ['one.com', 'two.com']) {
                    await lookUp(t, name);
                    await t.until(async () => (await selected(t))[0] === name && (await text(t)).includes('Fine Names'), 'the result');
                }
                t.is('requests', lookups(t), [COM + 'one.com', COM + 'two.com']);
                t.is('script ran', await t.page.evaluate(() => Boolean(window.hacked)), false);
            }
        },
        {
            id: 'without-suffix-list',
            text: 'If the Public Suffix List cannot be loaded, a subdomain is still traced to its registered domain, and the list is not asked for again',
            async run(t) {
                await answerFrom(t, {
                    [SUFFIXES]: unreachable,
                    [UK + 'bbc.co.uk']: rdap(record('bbc.co.uk')),
                    [UK + 'co.uk']: rdap(record('co.uk', { events: [] }))
                });
                await t.open();
                await lookUp(t, 'www.bbc.co.uk');
                await shows(t, 'Showing bbc.co.uk, the registered domain for www.bbc.co.uk');
                t.is('requests', lookups(t), [UK + 'www.bbc.co.uk', UK + 'bbc.co.uk']);
                await lookUp(t, 'free-name.co.uk');
                await shows(t, 'No registration found for free-name.co.uk');
                t.is('tabs', await tabs(t), ['bbc.co.uk', 'free-name.co.uk']);
                t.is('times the list was asked for', t.asked.filter(url => url === SUFFIXES).length, 1);
            }
        },
        {
            id: 'server-list-fails',
            text: "If IANA's server list cannot be loaded, the page says which server failed, and Try again works once it is back",
            async run(t) {
                let calls = 0;
                await answerFrom(t, { ...simple('one.com'), [IANA]: route => ++calls === 1 ? route.abort() : route.fulfill(rdap(SERVERS)) });
                await t.open();
                await lookUp(t, 'one.com');
                await shows(t, 'Could not reach data.iana.org');
                await button(t, 'Try again').click();
                await shows(t, 'Fine Names');
                t.is('server list requests', calls, 2);
            }
        },
        {
            id: 'lists-kept',
            text: 'The two downloaded lists are kept for a day and then refreshed',
            async run(t) {
                const listRequests = () => t.asked.filter(url => url === IANA || url === SUFFIXES).sort();
                await t.open();
                await lookUp(t, 'one.com');
                await shows(t, 'Fine Names');
                t.is('first visit', listRequests(), [IANA, SUFFIXES]);
                t.asked.length = 0;
                await t.page.clock.setFixedTime(new Date('2026-06-16T11:00:00Z'));
                await t.open('domains=two.com');
                await shows(t, 'Fine Names');
                t.is('23 hours later', listRequests(), []);
                await t.page.clock.setFixedTime(new Date('2026-06-16T13:00:00Z'));
                await t.open('domains=two.com');
                await shows(t, 'Fine Names');
                await t.until(() => listRequests().length === 2, 'both lists');
                t.is('25 hours later', listRequests(), [IANA, SUFFIXES]);
            }
        },
        {
            id: 'international',
            text: 'An international name is shown in its own letters, with the xn-- form beside it and in requests and links',
            async run(t) {
                const ascii = 'xn--mnchen-3ya.com';
                await answerFrom(t, { [COM + ascii]: rdap(record(ascii)) });
                await t.open();
                await lookUp(t, 'www.München.com');
                await shows(t, 'Showing münchen.com');
                t.is('request', lookups(t), [COM + ascii]);
                t.is('box', await input(t).inputValue(), 'münchen.com');
                t.has('heading', await result(t).getByRole('heading', { level: 2 }).innerText(), /^münchen\.com\s*xn--mnchen-3ya\.com$/);
                t.ok('tab', await button(t, 'münchen.com').isVisible());
                t.is('shared link', new URL(await t.share()).searchParams.get('domains'), ascii);
            }
        },
        {
            id: 'dns-link',
            text: 'DNS records opens DNS Lookup for the same domain',
            async run(t) {
                await t.open();
                await lookUp(t, 'one.com');
                await shows(t, 'DNS records');
                await result(t).getByRole('link', { name: /DNS records/ }).click();
                await t.until(() => t.page.url().includes('/dns-lookup.html'), 'DNS Lookup');
                await t.page.locator('h1').waitFor();
                t.is('domain there', await t.page.locator('#domain').inputValue(), 'one.com');
            }
        },
        {
            id: 'safe',
            text: 'A record containing HTML is shown as plain text and never runs',
            async run(t) {
                const nasty = '<img src=x onerror="window.hacked=1">';
                await answerFrom(t, { [COM + 'one.com']: rdap(record('one.com', { entities: [registrarEntity(nasty)], status: [nasty], nameservers: [{ ldhName: nasty }] })) });
                await t.open();
                await lookUp(t, 'one.com');
                await shows(t, 'onerror');
                t.is('registrar', await value(t, 'Registrar'), nasty + ' · IANA ID 292');
                await t.page.waitForTimeout(200);
                t.is('script ran', await t.page.evaluate(() => Boolean(window.hacked)), false);
            }
        },
        {
            id: 'sparse-record',
            text: 'A record with almost nothing in it is still shown, without empty rows',
            async run(t) {
                await answerFrom(t, { [COM + 'one.com']: rdap({ objectClassName: 'domain', ldhName: 'one.com', events: 'none', entities: [null, 5], status: null }) });
                await t.open();
                await lookUp(t, 'one.com');
                await shows(t, 'Registered domain.');
                t.is('rows', await result(t).locator('[data-row]').count(), 0);
                t.has('raw record', await text(t), 'Raw registry record');
            }
        },
        {
            id: 'link-old',
            text: 'An old link opens every domain in order with the right one selected, and looks up only that one',
            async run(t) {
                await t.open('domains=one.com,two.com,three.com&active=two.com');
                t.is('message', await t.status(), 'Loaded from URL');
                await shows(t, 'Fine Names');
                t.is('tabs', await tabs(t), ['one.com', 'two.com', 'three.com']);
                t.is('selected', await selected(t), ['two.com']);
                t.is('box', await input(t).inputValue(), 'two.com');
                t.is('requests', lookups(t), [COM + 'two.com']);
            }
        },
        {
            id: 'link-compare',
            text: 'An old link to a comparison opens the comparison and looks up every domain',
            async run(t) {
                await t.open('domains=one.com,two.com,three.com&view=compare');
                await t.until(async () => (await table(t)).DNSSEC?.length === 3, 'three columns');
                t.is('names', (await table(t))[''], ['one.com', 'two.com', 'three.com']);
                t.is('requests', lookups(t).sort(), [COM + 'one.com', COM + 'three.com', COM + 'two.com']);
            }
        },
        {
            id: 'link-malformed',
            text: 'Bad names and repeats in a link are dropped and counted, and impossible settings fall back',
            async run(t) {
                await t.open('domains=one.com,bad_name,ONE.com,two.com&active=other.com&view=grid');
                t.is('message', await t.status(), "Skipped 1 entry that isn't a valid domain");
                t.is('tabs', await tabs(t), ['one.com', 'two.com']);
                t.is('selected', await selected(t), ['one.com']);
                await t.open('domains=one.com&view=compare');
                t.is('comparing one domain', await selected(t), ['one.com']);
                await t.open(`domains=${TEN.join(',')},one.com`);
                t.is('message for eleven', await t.status(), 'Only the first 10 domains were opened');
            }
        },
        {
            id: 'link-invalid',
            text: 'A link with no valid domain says so, tidies the address and opens your saved tabs',
            async run(t) {
                await t.open('domains=two.com');
                await shows(t, 'Fine Names');
                await t.open('domains=%25,bad_name');
                t.is('message', await t.status(), 'No valid domains in this link');
                t.is('tabs', await tabs(t), ['two.com']);
                const left = t.params().get('domains');
                t.ok('bad names are gone from the address', left === null || left === 'two.com');
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same tabs with the same one selected',
            async run(t) {
                await t.open();
                await lookUp(t, 'one.com two.com three.com');
                await tab(t, 'two.com').click();
                const shared = await t.share();
                t.is('message', await t.status(), 'URL copied to clipboard');
                t.is('address bar', t.page.url(), shared);
                await t.visit(shared);
                await shows(t, 'Fine Names');
                t.is('tabs', await tabs(t), ['one.com', 'two.com', 'three.com']);
                t.is('selected', await selected(t), ['two.com']);
            }
        },
        {
            id: 'share-compare',
            text: 'A link shared while comparing opens the comparison',
            async run(t) {
                await t.open();
                await lookUp(t, 'one.com two.com');
                await button(t, 'Compare').click();
                await t.visit(await t.share());
                await t.until(async () => (await table(t)).DNSSEC?.length === 2, 'the comparison');
                t.is('names', (await table(t))[''], ['one.com', 'two.com']);
            }
        },
        {
            id: 'share-empty',
            text: 'Sharing with no domain open says there is nothing to share',
            async run(t) {
                await t.open();
                await button(t, 'Share URL').click();
                t.is('message', await t.status(), 'Nothing to share');
                t.is('address', new URL(t.page.url()).search, '');
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share URL puts the link in the address bar and says to copy it from there',
            async run(t) {
                await t.open();
                await lookUp(t, 'one.com');
                await t.refuseClipboard();
                await button(t, 'Share URL').click();
                await t.until(async () => /^URL updated/.test(await t.status()), 'the message');
                t.is('message', await t.status(), 'URL updated — copy from address bar');
                t.is('address', t.params().get('domains'), 'one.com');
            }
        },
        {
            id: 'share-long',
            text: 'A set of names too long for a link is refused with a message, and still works and is saved',
            async run(t) {
                const long = TEN.map((_, i) => [`${i}`.padEnd(60, 'x'), 'y'.repeat(60), 'z'.repeat(60), 'com'].join('.'));
                await answerFrom(t, { [SUFFIXES]: unreachable });
                await t.open();
                await lookUp(t, long.join(' '));
                await button(t, 'Share URL').click();
                t.is('message', await t.status(), 'URL too long to share');
                await t.page.waitForTimeout(400); // the address may follow the tabs after a pause
                t.is('address', new URL(t.page.url()).search, '');
                await t.open('', 'index');
                await t.open();
                t.is('tabs after reopening', (await tabs(t)).length, 10);
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows the open tabs from the first lookup, so a bookmark holds what is on screen',
            change: 'The address changed only after Share was first pressed before',
            async run(t) {
                await t.open();
                await lookUp(t, 'one.com two.com');
                await t.until(() => t.params().get('domains') === 'one.com,two.com', 'the domains in the address');
                await tab(t, 'one.com').click();
                await t.until(() => t.params().get('active') === 'one.com', 'the selected domain in the address');
                await button(t, 'Compare').click();
                await t.until(() => t.params().get('view') === 'compare', 'the comparison in the address');
                await button(t, 'Close two.com').click();
                await t.until(() => t.params().get('domains') === 'one.com' && !t.params().has('view'), 'one domain in the address');
                t.is('domains in the address', t.params().get('domains'), 'one.com');
            }
        },
        {
            id: 'bookmark-shared',
            text: 'After opening a link, the address keeps following the tabs, including a subdomain renamed to its registered domain',
            async run(t) {
                await t.open('domains=www.one.com');
                await t.until(() => t.params().get('domains') === 'one.com', 'the registered domain in the address');
                await lookUp(t, 'two.com');
                await t.until(() => t.params().get('domains') === 'one.com,two.com', 'both domains in the address');
                await button(t, 'Close one.com').click();
                await t.until(() => t.params().get('domains') === 'two.com', 'the remaining domain in the address');
                t.is('domains in the address', t.params().get('domains'), 'two.com');
            }
        },
        {
            id: 'saved',
            text: 'The open tabs, the selected one and the comparison are still there after closing and reopening the page',
            async run(t) {
                await t.open();
                await lookUp(t, 'one.com two.com');
                await tab(t, 'one.com').click();
                await t.open('', 'index');
                await t.open();
                await shows(t, 'Fine Names');
                t.is('tabs', await tabs(t), ['one.com', 'two.com']);
                t.is('selected', await selected(t), ['one.com']);
                await button(t, 'Compare').click();
                await t.open('', 'index');
                await t.open();
                await t.until(async () => (await table(t)).DNSSEC?.length === 2, 'the comparison');
                t.is('names', (await table(t))[''], ['one.com', 'two.com']);
            }
        },
        {
            id: 'saved-old',
            text: 'Work saved before the refresh still loads, and damaged work is ignored',
            async run(t) {
                const save = async content => {
                    await t.open('', 'index');
                    await t.page.evaluate(c => localStorage.setItem('domain-lookup-state', c), content);
                    await t.open();
                };
                await save(JSON.stringify({ domains: ['one.com', 'two.com'], active: 'two.com', view: 'single' }));
                await shows(t, 'Fine Names');
                t.is('tabs', await tabs(t), ['one.com', 'two.com']);
                t.is('selected', await selected(t), ['two.com']);
                for (const damaged of ['{oops', 'null', '{"domains":"one.com"}', '{"domains":[5,null]}']) {
                    await save(damaged);
                    t.is(`tabs with ${damaged}`, await tabs(t), []);
                }
            }
        },
        {
            id: 'link-wins',
            text: 'A link wins over saved work',
            async run(t) {
                await t.open();
                await lookUp(t, 'one.com');
                await t.open('', 'index');
                await t.open('domains=two.com');
                await shows(t, 'Fine Names');
                t.is('tabs', await tabs(t), ['two.com']);
            }
        },
        {
            id: 'clear',
            text: 'Clear closes every tab, empties the box, the address and the saved work, and keeps the two downloaded lists',
            async run(t) {
                await t.open('domains=one.com,two.com');
                await shows(t, 'Fine Names');
                await button(t, 'Clear').click();
                t.is('message', await t.status(), 'Cleared');
                t.is('tabs shown', await tabRow(t).isVisible(), false);
                t.is('result', await text(t), '');
                t.is('box', await input(t).inputValue(), '');
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
                t.is('lists kept', [await t.storage('domain-lookup-servers') !== null, await t.storage('domain-lookup-suffixes') !== null], [true, true]);
                t.ok('cursor is in the box', await input(t).evaluate(el => el === document.activeElement));
            }
        },
        {
            id: 'clear-busy',
            text: 'Clear during a lookup drops it, so its result does not appear afterwards',
            async run(t) {
                const slow = gate(['one.com']);
                await answerFrom(t, slow.replies);
                await t.open();
                await lookUp(t, 'www.one.com');
                await t.until(() => slow.waiting === 1, 'the request');
                await button(t, 'Clear').click();
                slow.release();
                await t.page.waitForTimeout(500);
                t.is('result', await text(t), '');
                t.is('tabs shown', await tabRow(t).isVisible(), false);
                t.is('saved work', await t.storage(), null);
            }
        },
        {
            id: 'long-fits',
            text: 'Long names, contacts and an open raw record do not widen the page',
            async run(t) {
                const name = 'a-very-long-domain-name-that-somebody-really-did-register-once.com';
                await answerFrom(t, { [COM + name]: rdap(record(name, {
                    nameservers: [{ ldhName: 'primary-nameserver-in-some-far-away-data-centre.infrastructure.example.net' }],
                    entities: [registrarEntity(), contact('abuse', { email: 'the-very-long-abuse-desk-address-of-a-registrar@complaints.finenames.example' })]
                })) });
                await t.open('domains=' + name);
                await shows(t, 'Contacts');
                await result(t).getByText('Raw registry record').click();
                const width = t.page.viewportSize().width;
                t.ok('page does not scroll sideways', await t.page.evaluate(() => document.documentElement.scrollWidth) <= width);
                t.is('values off the screen', await result(t).locator('dd, h2').evaluateAll((all, w) => all.filter(el => el.getBoundingClientRect().right > w || el.scrollWidth > el.clientWidth + 1).length, width), 0);
            }
        },
        ...[
            ['live-iana', "IANA's real server list says where to look up .com", IANA],
            ['live-suffixes', 'The real Public Suffix List says that co.uk is an ending', SUFFIXES],
            ['live-registry', 'A real lookup of example.com at its registry finds when it was registered', COM + 'example.com']
        ].map(([id, sentence, service]) => ({
            id,
            text: sentence,
            async run(t) {
                await t.needsLive(service);
                // Only the service under test is real; the others keep their fixtures.
                await t.mock(service, route => { t.asked.push(service); return route.continue(); });
                if (id === 'live-suffixes') {
                    await t.open('domains=co.uk');
                    await t.page.getByText('co.uk is an ending that domains are registered under').waitFor({ timeout: 15000 });
                    const stored = JSON.parse(await t.storage('domain-lookup-suffixes'));
                    t.ok('the list holds com.au, which the fixture lacks', stored.rules.includes('com.au'));
                } else {
                    await t.open('domains=example.com');
                    await row(t, 'Registered').waitFor({ timeout: 15000 });
                    if (id === 'live-iana') {
                        const stored = JSON.parse(await t.storage('domain-lookup-servers'));
                        t.has('server for .com', stored.servers.com[0], 'https://rdap.verisign.com/com/v1');
                        t.ok('the list holds org, which the fixture lacks', stored.servers.org.length > 0);
                    } else {
                        t.has('registered', await value(t, 'Registered'), '14 Aug 1995');
                    }
                }
                t.ok('the real service was asked', t.asked.includes(service));
            }
        }))
    ]
};
