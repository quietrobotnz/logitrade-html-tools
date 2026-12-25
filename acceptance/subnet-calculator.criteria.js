// ABOUTME: Acceptance criteria for Subnet Calculator, runnable against the tool before and after the refresh.
// ABOUTME: Addresses, ranges and host counts are worked out by hand from CIDR rules, not copied from the tool.

const button = (t, name) => t.page.getByRole('button', { name, exact: true });
const column = (t, name) => t.page.getByLabel(name, { exact: true });
const row = (t, index) => t.page.locator('#subnet-table tbody tr').nth(index);
const join = (t, index) => row(t, index).getByText(/^[↑↓] \/\d+$/);
const divide = (t, index) => row(t, index).getByText('Divide', { exact: true }).click();

// The table as a list of { heading: text }, one per subnet.
const table = t => t.page.locator('#subnet-table').evaluate(el => {
    const clean = cell => cell.textContent.replace(/\s+/g, ' ').trim();
    const heads = [...el.querySelectorAll('thead th')].map(clean);
    return [...el.querySelectorAll('tbody tr')].map(tr =>
        Object.fromEntries([...tr.children].map((cell, i) => [heads[i], clean(cell)])));
});
const subnets = async t => (await table(t)).map(r => r.Subnet);

// True when the frame that cuts off the content around an element can be scrolled by hand.
const scrollable = locator => locator.evaluate(el => {
    let area = el.parentElement;
    const cutsOff = e => getComputedStyle(e).overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1;
    while (area && !cutsOff(area)) area = area.parentElement;
    return !!area && /auto|scroll/.test(getComputedStyle(area).overflowX);
});

async function setNetwork(t, address, prefix) {
    await t.page.locator('#network').fill(address);
    await t.page.locator('#prefix').fill(String(prefix));
    await button(t, 'Update').click();
}

// The exact link today's tool writes for a list of subnets.
const oldLink = (network, prefix, list) => 'state=' + encodeURIComponent(JSON.stringify({ network, prefix, subnets: list }));

// The exact text today's tool saves in the browser.
const oldSave = (network, prefix, list, columns = {}) => JSON.stringify({
    network,
    prefix,
    subnets: list.map(s => ({ network: s.split('/')[0], prefix: Number(s.split('/')[1]) })),
    columns: { subnet: true, netmask: false, range: true, useable: true, hosts: true, ...columns }
});

// Opens the tool with this text already saved, as left by an earlier visit.
async function openWithSaved(t, text) {
    await t.page.goto(t.base + '/robots.txt'); // a blank page, so no open tool can save over it
    await t.page.evaluate(v => localStorage.setItem('subnet-calculator-state', v), text);
    await t.open();
}

const THREE = ['10.20.0.0/17', '10.20.128.0/18', '10.20.192.0/18'];

module.exports = {
    criteria: [
        {
            id: 'default',
            text: 'A first visit shows 192.168.0.0/16 as one undivided subnet, with its range, useable addresses and host count',
            async run(t) {
                await t.open();
                t.is('network', await t.page.locator('#network').inputValue(), '192.168.0.0');
                t.is('prefix', await t.page.locator('#prefix').inputValue(), '16');
                const rows = await table(t);
                t.is('rows', rows.length, 1);
                t.is('subnet', rows[0].Subnet, '192.168.0.0/16');
                t.is('range', rows[0].Range, '192.168.0.0 - 192.168.255.255');
                t.is('useable', rows[0]['Useable IPs'], '192.168.0.1 - 192.168.255.254');
                t.is('hosts', rows[0].Hosts, '65,534');
            }
        },
        {
            id: 'update',
            text: 'Update shows the network you typed',
            async run(t) {
                await t.open();
                await setNetwork(t, '172.16.4.0', 22);
                const [r] = await table(t);
                t.is('subnet', r.Subnet, '172.16.4.0/22');
                t.is('range', r.Range, '172.16.4.0 - 172.16.7.255');
                t.is('useable', r['Useable IPs'], '172.16.4.1 - 172.16.7.254');
                t.is('hosts', r.Hosts, '1,022');
                t.has('message', await t.status(), /updated/i);
            }
        },
        {
            id: 'normalise',
            text: 'An address in the middle of a network is corrected to the start of that network',
            async run(t) {
                await t.open();
                await setNetwork(t, '10.77.200.9', 20);
                t.is('subnet', await subnets(t), ['10.77.192.0/20']);
                t.is('address field', await t.page.locator('#network').inputValue(), '10.77.192.0');
            }
        },
        {
            id: 'smallest',
            text: 'The smallest network, /30 at the very top of the address space, has 2 hosts and offers no Divide',
            async run(t) {
                await t.open();
                await setNetwork(t, '255.255.255.255', 30);
                const [r] = await table(t);
                t.is('range', r.Range, '255.255.255.252 - 255.255.255.255');
                t.is('useable', r['Useable IPs'], '255.255.255.253 - 255.255.255.254');
                t.is('hosts', r.Hosts, '2');
                t.is('Divide offered', await row(t, 0).getByText('Divide', { exact: true }).count(), 0);
            }
        },
        {
            id: 'largest',
            text: 'The largest network, /8, has 16,777,214 hosts',
            async run(t) {
                await t.open();
                await setNetwork(t, '10.0.0.0', 8);
                const [r] = await table(t);
                t.is('range', r.Range, '10.0.0.0 - 10.255.255.255');
                t.is('hosts', r.Hosts, '16,777,214');
            }
        },
        {
            id: 'bad-address',
            text: 'An impossible address is refused with a message, and the table stays as it was',
            async run(t) {
                await t.open();
                for (const bad of ['256.1.1.1', '10.0.0', '10.0.0.0.0', 'ten.0.0.0', '-1.0.0.0', '']) {
                    await setNetwork(t, '172.16.0.0', 24);
                    await setNetwork(t, bad, 16);
                    t.has(`message for "${bad}"`, await t.status(), /invalid/i);
                    t.is('table', await subnets(t), ['172.16.0.0/24']);
                }
            }
        },
        {
            id: 'incomplete-address',
            text: 'An address with a missing part, such as 10..0.1, is refused',
            change: 'A missing part was read as 0 before',
            async run(t) {
                await t.open();
                await setNetwork(t, '10..0.1', 24);
                t.has('message', await t.status(), /invalid/i);
                t.is('table', await subnets(t), ['192.168.0.0/16']);
            }
        },
        {
            id: 'bad-prefix',
            text: 'A prefix outside 8 to 30 is refused with a message, and the table stays as it was',
            async run(t) {
                await t.open();
                for (const bad of ['7', '31', '']) {
                    await setNetwork(t, '172.16.0.0', 24);
                    await setNetwork(t, '10.0.0.0', bad);
                    t.has(`message for "${bad}"`, await t.status(), /between 8 and 30/);
                    t.is('table', await subnets(t), ['172.16.0.0/24']);
                }
            }
        },
        {
            id: 'enter',
            text: 'Pressing Enter in the address or the prefix does the same as Update',
            change: 'Enter did nothing before',
            async run(t) {
                await t.open();
                await t.page.locator('#network').fill('10.0.0.0');
                await t.page.locator('#network').press('Enter');
                t.is('after Enter in the address', await subnets(t), ['10.0.0.0/16']);
                await t.page.locator('#prefix').fill('24');
                await t.page.locator('#prefix').press('Enter');
                t.is('after Enter in the prefix', await subnets(t), ['10.0.0.0/24']);
            }
        },
        {
            id: 'divide',
            text: 'Divide splits just that subnet into two equal halves',
            async run(t) {
                await t.open();
                await divide(t, 0);
                await divide(t, 1);
                const rows = await table(t);
                t.is('subnets', rows.map(r => r.Subnet), ['192.168.0.0/17', '192.168.128.0/18', '192.168.192.0/18']);
                t.is('ranges', rows.map(r => r.Range), ['192.168.0.0 - 192.168.127.255', '192.168.128.0 - 192.168.191.255', '192.168.192.0 - 192.168.255.255']);
                t.is('hosts', rows.map(r => r.Hosts), ['32,766', '16,382', '16,382']);
            }
        },
        {
            id: 'divide-to-limit',
            text: 'Dividing works down to /30 and stops there',
            async run(t) {
                await t.open();
                await setNetwork(t, '192.168.1.0', 29);
                await divide(t, 0);
                t.is('subnets', await subnets(t), ['192.168.1.0/30', '192.168.1.4/30']);
                t.is('Divide offered', await t.page.locator('#subnet-table tbody').getByText('Divide', { exact: true }).count(), 0);
            }
        },
        {
            id: 'join-down',
            text: 'The down arrow on the first half joins it with the half below',
            async run(t) {
                await t.open();
                await divide(t, 0);
                t.is('offer', await join(t, 0).innerText(), '↓ /16');
                await join(t, 0).click();
                t.is('subnets', await subnets(t), ['192.168.0.0/16']);
            }
        },
        {
            id: 'join-up',
            text: 'The up arrow on the second half joins it with the half above',
            async run(t) {
                await t.open();
                await divide(t, 0);
                await divide(t, 1);
                t.is('offer', await join(t, 2).innerText(), '↑ /17');
                await join(t, 2).click();
                t.is('subnets', await subnets(t), ['192.168.0.0/17', '192.168.128.0/17']);
            }
        },
        {
            id: 'join-pairs-only',
            text: 'Join is offered only between two halves of the same subnet, not between any two neighbours, and never past the starting network',
            async run(t) {
                await t.open();
                t.is('offers on the undivided network', await join(t, 0).count(), 0);
                await divide(t, 0);
                await divide(t, 1);
                t.is('offers on a /17 above two /18s', await join(t, 0).count(), 0);
                await divide(t, 0);
                const offers = [];
                for (let i = 0; i < 4; i++) offers.push((await join(t, i).allInnerTexts()).join());
                t.is('offers on four /18s', offers, ['↓ /17', '↑ /17', '↓ /17', '↑ /17']);
            }
        },
        {
            id: 'update-restarts',
            text: 'Update starts again from one undivided network',
            async run(t) {
                await t.open();
                await divide(t, 0);
                await setNetwork(t, '10.1.0.0', 16);
                t.is('subnets', await subnets(t), ['10.1.0.0/16']);
            }
        },
        {
            id: 'columns',
            text: 'Each Show columns box shows or hides its own column; Netmask starts hidden',
            async run(t) {
                await t.open();
                const headings = async () => Object.keys((await table(t))[0]);
                t.is('at first', await headings(), ['Subnet', 'Range', 'Useable IPs', 'Hosts', 'Divide', 'Join']);
                await column(t, 'Netmask').check();
                t.is('netmask of a /16', (await table(t))[0].Netmask, '255.255.0.0');
                await setNetwork(t, '10.0.0.0', 27);
                t.is('netmask of a /27', (await table(t))[0].Netmask, '255.255.255.224');
                for (const name of ['Subnet', 'Range', 'Useable IPs', 'Hosts']) {
                    await column(t, name).uncheck();
                    t.ok(`${name} hidden`, !(await headings()).includes(name));
                }
                t.is('columns left', await headings(), ['Netmask', 'Divide', 'Join']);
                await column(t, 'Hosts').check();
                t.is('hosts of a /27', (await table(t))[0].Hosts, '30');
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same divided network for someone else',
            async run(t) {
                await t.open();
                await setNetwork(t, '10.20.0.0', 16);
                await divide(t, 0);
                await divide(t, 1);
                const link = await t.share();
                await t.until(async () => await t.status() === 'URL copied to clipboard', 'the message');
                await t.visit(link);
                t.is('subnets', await subnets(t), THREE);
                t.is('network', await t.page.locator('#network').inputValue(), '10.20.0.0');
                t.is('prefix', await t.page.locator('#prefix').inputValue(), '16');
                await join(t, 1).click();
                t.is('joining still works', await subnets(t), ['10.20.0.0/17', '10.20.128.0/17']);
            }
        },
        {
            id: 'old-link',
            text: 'A link made before the refresh opens the same network, and says it was loaded from the URL',
            async run(t) {
                await t.open(oldLink('10.20.0.0', 16, THREE));
                t.is('message', await t.status(), 'Loaded from URL');
                t.is('subnets', await subnets(t), THREE);
                t.is('network', await t.page.locator('#network').inputValue(), '10.20.0.0');
                t.is('prefix', await t.page.locator('#prefix').inputValue(), '16');
            }
        },
        {
            id: 'link-over-saved',
            text: 'A link wins over the work saved in the browser',
            async run(t) {
                await t.open();
                await setNetwork(t, '172.16.0.0', 12);
                await t.open(oldLink('10.20.0.0', 16, THREE));
                t.is('subnets', await subnets(t), THREE);
            }
        },
        {
            id: 'link-columns',
            text: 'A bookmark or shared link keeps the chosen columns',
            change: 'Links did not carry the columns before',
            async run(t) {
                await t.open();
                await column(t, 'Netmask').check();
                await column(t, 'Range').uncheck();
                await t.visit(await t.share());
                t.is('Netmask', await column(t, 'Netmask').isChecked(), true);
                t.is('Range', await column(t, 'Range').isChecked(), false);
                t.is('columns', Object.keys((await table(t))[0]), ['Subnet', 'Netmask', 'Useable IPs', 'Hosts', 'Divide', 'Join']);
            }
        },
        {
            id: 'unreadable-link',
            text: 'A damaged link opens the default network instead of a broken page',
            async run(t) {
                for (const query of ['state=oops', 'state=%7B%22network%22', 'state=%25', 'state=null', 'state={}']) {
                    await t.open(query);
                    t.is(query, await subnets(t), ['192.168.0.0/16']);
                }
            }
        },
        {
            id: 'impossible-link',
            text: 'A link holding an impossible address, prefix or subnet still shows a sensible table',
            change: 'These links showed an empty table or NaN before',
            async run(t) {
                for (const query of [oldLink('999.0.0.0', 16, []), oldLink('10.0.0.0', 40, []), oldLink('10.0.0.0', 16, [])]) {
                    await t.open(query);
                    t.is('rows', (await table(t)).length, 1);
                }
                await t.open(oldLink('10.0.0.0', 16, ['10.0.0.0/x', '10.0.128.0/99']));
                const rows = await subnets(t);
                t.ok('has a row', rows.length > 0);
                t.ok(`every prefix is real: ${rows}`, rows.every(s => /^[\d.]+\/([89]|[12]\d|30)$/.test(s)));
            }
        },
        {
            id: 'share-long',
            text: 'A network cut into too many pieces for a link is refused with a message, and the work is kept',
            async run(t) {
                const pieces = Array.from({ length: 256 }, (_, i) => `10.0.${i}.0/24`);
                await openWithSaved(t, oldSave('10.0.0.0', 16, pieces));
                t.is('rows', (await subnets(t)).length, 256);
                await button(t, 'Share URL').click();
                await t.until(async () => /too l(ong|arge)/.test(await t.status()), 'the message');
                t.is('address', new URL(t.page.url()).search, '');
                await t.open();
                t.is('rows after reopening', (await subnets(t)).length, 256);
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share says to copy from the address bar, which holds the link',
            async run(t) {
                await t.open();
                await divide(t, 0);
                await t.refuseClipboard();
                await button(t, 'Share URL').click();
                await t.until(async () => /URL updated . copy from address bar/.test(await t.status()), 'the message');
                await t.visit(t.page.url());
                t.is('subnets from the address', await subnets(t), ['192.168.0.0/17', '192.168.128.0/17']);
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows every divide and join, so a bookmark holds what is on screen',
            change: 'The address changed only on Share before',
            async run(t) {
                await t.open();
                await divide(t, 0);
                await t.until(() => new URL(t.page.url()).search, 'the address to update');
                await t.visit(t.page.url());
                t.is('after Divide', await subnets(t), ['192.168.0.0/17', '192.168.128.0/17']);
                const before = t.page.url();
                await join(t, 0).click();
                await t.until(() => t.page.url() !== before, 'the address to update');
                await t.visit(t.page.url());
                t.is('after Join', await subnets(t), ['192.168.0.0/16']);
            }
        },
        {
            id: 'saved',
            text: 'The divided network and chosen columns are still there after closing and reopening the page',
            async run(t) {
                await t.open();
                await setNetwork(t, '10.20.0.0', 16);
                await divide(t, 0);
                await column(t, 'Netmask').check();
                await column(t, 'Hosts').uncheck();
                await t.open('', 'index');
                await t.open();
                t.is('subnets', await subnets(t), ['10.20.0.0/17', '10.20.128.0/17']);
                t.is('columns', Object.keys((await table(t))[0]), ['Subnet', 'Netmask', 'Range', 'Useable IPs', 'Divide', 'Join']);
            }
        },
        {
            id: 'saved-old',
            text: 'Work saved before the refresh still loads, columns included',
            async run(t) {
                await openWithSaved(t, oldSave('10.20.0.0', 16, THREE, { netmask: true, range: false }));
                const rows = await table(t);
                t.is('subnets', rows.map(r => r.Subnet), THREE);
                t.is('netmasks', rows.map(r => r.Netmask), ['255.255.128.0', '255.255.192.0', '255.255.192.0']);
                t.is('Range shown', 'Range' in rows[0], false);
                t.is('prefix', await t.page.locator('#prefix').inputValue(), '16');
            }
        },
        {
            id: 'saved-damaged',
            text: 'Damaged saved work is ignored and the default network opens',
            async run(t) {
                await openWithSaved(t, '{"network":');
                t.is('subnets', await subnets(t), ['192.168.0.0/16']);
            }
        },
        {
            id: 'reset',
            text: 'Reset goes back to 192.168.0.0/16, undivided',
            async run(t) {
                await t.open();
                await setNetwork(t, '10.20.0.0', 20);
                await divide(t, 0);
                await t.page.getByRole('button', { name: /^(Reset|Clear)$/ }).click();
                t.is('subnets', await subnets(t), ['192.168.0.0/16']);
                t.is('network', await t.page.locator('#network').inputValue(), '192.168.0.0');
                t.is('prefix', await t.page.locator('#prefix').inputValue(), '16');
                t.has('message', await t.status(), /Reset|Cleared/);
                await t.open();
                t.is('after reopening', await subnets(t), ['192.168.0.0/16']);
            }
        },
        {
            id: 'reset-address',
            text: 'Reset also empties the address and the saved work',
            change: 'Reset left the old link in the address bar before',
            async run(t) {
                await t.open(oldLink('10.20.0.0', 16, THREE));
                await t.page.getByRole('button', { name: /^(Reset|Clear)$/ }).click();
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
            }
        },
        {
            id: 'keyboard',
            text: 'Divide and Join work from the keyboard',
            change: 'They could only be clicked before',
            async run(t) {
                await t.open();
                const tabTo = async label => {
                    for (let i = 0; i < 40; i++) {
                        await t.page.keyboard.press('Tab');
                        if (label.test(await t.page.evaluate(() => document.activeElement.textContent.trim()))) return;
                    }
                    throw new Error(`Tab never reached ${label}`);
                };
                await tabTo(/^Divide$/);
                await t.page.keyboard.press('Enter');
                t.is('after Divide', await subnets(t), ['192.168.0.0/17', '192.168.128.0/17']);
                await t.page.locator('#network').focus();
                await tabTo(/^↓ \/16$/);
                await t.page.keyboard.press('Enter');
                t.is('after Join', await subnets(t), ['192.168.0.0/16']);
            }
        },
        {
            id: 'wide-table',
            text: 'With every column on, the table scrolls inside its own area and Join can still be reached',
            async run(t) {
                await t.open();
                await column(t, 'Netmask').check();
                await divide(t, 0);
                t.ok('the page itself does not scroll sideways', await t.page.evaluate(() => document.documentElement.scrollWidth) <= t.page.viewportSize().width);
                if (t.mobile) t.ok('the table can be scrolled', await scrollable(join(t, 1)));
                await join(t, 1).scrollIntoViewIfNeeded();
                const box = await join(t, 1).boundingBox();
                t.ok('Join is on screen', box.x >= 0 && box.x + box.width <= t.page.viewportSize().width);
                await join(t, 1).click();
                t.is('subnets', await subnets(t), ['192.168.0.0/16']);
            }
        }
    ]
};
