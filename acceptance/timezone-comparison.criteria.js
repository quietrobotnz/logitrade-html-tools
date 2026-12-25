// ABOUTME: Acceptance criteria for Timezone Comparison, runnable against the tool before and after the refresh.
// ABOUTME: The clock is fixed at 10:30 UTC on Wednesday 15 July 2026; expected times come from published daylight-saving dates.

const NOW = new Date('2026-07-15T10:30:00Z');

const LONDON = 'London, UK';
const NEW_YORK = 'New York, USA';
const AUCKLAND = 'Auckland, New Zealand';

const button = (t, name) => t.page.getByRole('button', { name, exact: true });
const banner = async t => (await t.page.locator('#selected-banner').innerText()).replace(/\s+/g, ' ').trim();

// Every place has a button titled "Remove <place>"; the box around it is that place's label.
const removeButton = (t, place) => t.page.getByTitle('Remove ' + place, { exact: true });
const places = t => t.page.locator('#planner').evaluate(el => [...el.querySelectorAll('[title^="Remove "]')].map(b => b.title.slice(7)));
const label = async (t, place) => (await removeButton(t, place).locator('..').innerText()).replace(/\s+/g, ' ').replace(/ ?×/, '').trim();

// The hour cells of one place, in order. Each is titled "15:00 Wed 15 Jul GMT+1 — London, UK".
const cells = (t, place) => t.page.locator(`#planner [title$=" — ${place}"]`);
const cell = (t, place, time) => cells(t, place).and(t.page.locator(`[title^="${time} "]`));
const hours = (t, place) => cells(t, place).evaluateAll(all => all.map(c => c.title.slice(0, 5)));

// The Overlap bar: one button per hour, named "15:00 Wed 15 Jul", and "… — everyone is within working hours" when so.
const overlapBar = t => t.page.locator('#planner').getByRole('button', { name: /^\d\d:\d\d \w{3} \d+ \w{3}/ });
const overlap = t => overlapBar(t).evaluateAll(all => all.map(c => c.getAttribute('aria-label')).filter(n => /everyone is within/.test(n)).map(n => n.slice(0, 5)));

// The hours of a place whose cell has the same background as the named entry of the key under the planner.
async function hoursLike(t, place, name) {
    await t.page.waitForTimeout(250); // colours fade in
    return cells(t, place).evaluateAll((all, wanted) => {
        const entry = [...document.querySelectorAll('span')].find(s => s.firstElementChild && s.textContent.trim().startsWith(wanted));
        const colour = getComputedStyle(entry.firstElementChild).backgroundColor;
        return all.filter(c => getComputedStyle(c).backgroundColor === colour).map(c => c.title.slice(0, 5));
    }, name);
}

// The hours of a place carrying the "Right now" line on their left edge.
const hoursNow = (t, place) => cells(t, place).evaluateAll(all => {
    const entry = [...document.querySelectorAll('span')].find(s => s.firstElementChild && s.textContent.trim() === 'Right now');
    const colour = getComputedStyle(entry.firstElementChild).borderLeftColor;
    return all.filter(c => getComputedStyle(c).borderLeftColor === colour).map(c => c.title.slice(0, 5));
});

// True when the frame that cuts off the content around an element can be scrolled by hand.
const scrollable = locator => locator.evaluate(el => {
    let area = el.parentElement;
    const cutsOff = e => getComputedStyle(e).overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1;
    while (area && !cutsOff(area)) area = area.parentElement;
    return !!area && /auto|scroll/.test(getComputedStyle(area).overflowX);
});

const range = (from, to) => Array.from({ length: to - from }, (_, i) => String(from + i).padStart(2, '0') + ':00');

// The exact link today's tool writes.
const link = (zones, names, date, t, w) => new URLSearchParams({ zones, names, date, t, w }).toString();
const compare = (zones, date, t = 9, w = '9-17') => link(zones, '', date, t, w);

async function setDate(t, date) {
    await t.page.getByLabel('Meeting date').fill(date);
}
const setHours = async (t, start, end) => {
    if (start) await t.page.locator('#work-start').selectOption({ label: start });
    if (end) await t.page.locator('#work-end').selectOption({ label: end });
};
const workingHours = t => t.page.evaluate(() => ['work-start', 'work-end'].map(id => document.getElementById(id).selectedOptions[0].text));

const search = t => t.page.getByLabel('Add a place');
const suggestions = async t => (await t.page.locator('#suggestions li').allInnerTexts()).map(s => s.split('\n')[0]);
async function add(t, text, name) {
    await search(t).fill(text);
    await t.page.locator('#suggestions').getByText(name, { exact: true }).click();
}

// Opens the tool with this text already saved, as left by an earlier visit.
async function openWithSaved(t, text) {
    await t.page.goto(t.base + '/robots.txt'); // a blank page, so no open tool can save over it
    await t.page.evaluate(v => localStorage.setItem('timezone-comparison-state', v), text);
    await t.open();
}

const SAVED = {
    zones: ['America/Los_Angeles', 'Asia/Tokyo'],
    labels: { 'America/Los_Angeles': 'Portland, USA', 'Asia/Tokyo': 'Tokyo, Japan' },
    date: '2026-08-03', selCol: 17, workStart: 8, workEnd: 18
};

async function isSaved(t) {
    t.is('places', await places(t), ['Portland, USA', 'Tokyo, Japan']);
    t.is('meeting in Portland', await label(t, 'Portland, USA'), 'Portland, USA 17:00 Mon 3 Aug UTC-7');
    t.is('meeting in Tokyo', await label(t, 'Tokyo, Japan'), 'Tokyo, Japan 09:00 Tue 4 Aug +1 day UTC+9');
    t.is('date', await t.page.getByLabel('Meeting date').inputValue(), '2026-08-03');
    t.is('working hours', await workingHours(t), ['08:00', '18:00']);
}

async function isDefault(t, what = 'places') {
    t.is(what, await places(t), ['UTC', NEW_YORK, LONDON]);
    t.is('meeting', await banner(t), 'Meeting at 09:00 Wed 15 Jul in UTC (UTC)');
}

module.exports = {
    setup: t => t.page.clock.setFixedTime(NOW),
    criteria: [
        {
            id: 'default',
            text: 'A first visit compares your own time zone with New York and London, today at 09:00, for a 9 to 5 working day',
            async run(t) {
                await t.open();
                await isDefault(t);
                t.is('New York', await label(t, NEW_YORK), 'New York, USA 05:00 Wed 15 Jul UTC-4');
                t.is('London', await label(t, LONDON), 'London, UK 10:00 Wed 15 Jul UTC+1');
                t.is('date', await t.page.getByLabel('Meeting date').inputValue(), '2026-07-15');
                t.is('working hours', await workingHours(t), ['09:00', '17:00']);
            }
        },
        {
            id: 'home-zone',
            text: 'Someone in Auckland sees Auckland first, and today’s date there',
            context: { timezoneId: 'Pacific/Auckland' },
            async run(t) {
                await t.page.clock.setFixedTime(new Date('2026-07-15T13:00:00Z')); // already 01:00 on the 16th in Auckland
                await t.open();
                t.is('places', await places(t), [AUCKLAND, NEW_YORK, LONDON]);
                t.is('date', await t.page.getByLabel('Meeting date').inputValue(), '2026-07-16');
                t.is('meeting', await banner(t), 'Meeting at 09:00 Thu 16 Jul in Auckland, New Zealand (UTC+12)');
            }
        },
        {
            id: 'home-hub',
            text: 'Someone in New York sees New York once, not twice',
            context: { timezoneId: 'America/New_York' },
            async run(t) {
                await t.open();
                t.is('places', await places(t), [NEW_YORK, LONDON]);
                t.is('meeting', await banner(t), 'Meeting at 09:00 Wed 15 Jul in New York, USA (UTC-4, EDT)');
            }
        },
        {
            id: 'unknown-home',
            text: 'If the device can’t name its time zone, the page still works and starts from UTC',
            async run(t) {
                await t.page.addInitScript(() => {
                    const real = Intl.DateTimeFormat.prototype.resolvedOptions;
                    Intl.DateTimeFormat.prototype.resolvedOptions = function () { return { ...real.call(this), timeZone: 'Etc/Unknown' }; };
                });
                await t.open();
                await isDefault(t);
            }
        },
        {
            id: 'pick-hour',
            text: 'Clicking or tapping an hour in any row sets the meeting and shows its time and date everywhere',
            async run(t) {
                await t.open();
                await cell(t, LONDON, '15:00').click();
                t.is('meeting', await banner(t), 'Meeting at 14:00 Wed 15 Jul in UTC (UTC)');
                t.is('London', await label(t, LONDON), 'London, UK 15:00 Wed 15 Jul UTC+1');
                t.is('New York', await label(t, NEW_YORK), 'New York, USA 10:00 Wed 15 Jul UTC-4');
                for (const [place, time] of [['UTC', '14:00'], [LONDON, '15:00'], [NEW_YORK, '10:00']]) {
                    t.is(`marked in ${place}`, await hoursLike(t, place, 'Selected time'), [time]);
                }
            }
        },
        {
            id: 'pick-overlap',
            text: 'Clicking the Overlap bar sets the meeting too',
            async run(t) {
                await t.open();
                await overlapBar(t).nth(13).click();
                t.is('meeting', await banner(t), 'Meeting at 13:00 Wed 15 Jul in UTC (UTC)');
            }
        },
        {
            id: 'keys',
            text: 'From the keyboard, arrow keys, Home and End on the Overlap bar move the meeting and stop at the ends of the day',
            async run(t) {
                await t.open();
                await t.page.locator('#zone-search').focus();
                await t.page.keyboard.press('Tab');
                const focused = () => t.page.evaluate(() => document.activeElement.getAttribute('aria-label') || '');
                t.has('Tab lands on the chosen hour', await focused(), /^09:00 Wed 15 Jul/);
                for (const [key, time] of [['ArrowRight', '10:00'], ['ArrowLeft', '09:00'], ['End', '23:00'], ['ArrowRight', '23:00'], ['Home', '00:00'], ['ArrowLeft', '00:00']]) {
                    await t.page.keyboard.press(key);
                    t.has(key, await banner(t), `Meeting at ${time} Wed 15 Jul`);
                    t.has('focus', await focused(), time);
                }
            }
        },
        {
            id: 'preview',
            text: 'Pointing at an hour lights up the same moment in every row',
            async run(t) {
                await t.open();
                const colours = () => t.page.evaluate(names => names.map(n => getComputedStyle(document.querySelector(`#planner [title^="${n}"]`)).backgroundColor),
                    ['20:00 Wed 15 Jul UTC', '16:00 Wed 15 Jul EDT', '21:00 Wed 15 Jul GMT+1']);
                const before = await colours();
                await cell(t, 'UTC', '20:00').hover();
                await t.page.waitForTimeout(300);
                const during = await colours();
                t.is('rows lit', during.map((c, i) => c !== before[i]), [true, true, true]);
                await t.page.getByRole('heading', { level: 1 }).hover();
                await t.page.waitForTimeout(300);
                t.is('rows lit after moving away', (await colours()).map((c, i) => c !== before[i]), [false, false, false]);
            }
        },
        {
            id: 'shading',
            text: 'Hours are coloured as the key says: working hours, awake outside them, and night from 22:00 to 06:00',
            async run(t) {
                await t.open(compare('UTC', '2026-07-20', 0));
                t.is('working', await hoursLike(t, 'UTC', 'Working hours'), range(9, 17));
                t.is('awake', await hoursLike(t, 'UTC', 'Outside hours, still awake'), [...range(6, 9), ...range(17, 22)]);
                t.is('night (00:00 is the chosen hour)', await hoursLike(t, 'UTC', 'Night'), [...range(1, 6), ...range(22, 24)]);
            }
        },
        {
            id: 'overlap',
            text: 'The Overlap bar marks exactly the hours when everyone is at work',
            async run(t) {
                await t.open();
                // 9 to 5 is 13:00–21:00 UTC in New York and 08:00–16:00 UTC in London.
                t.is('hours', await overlap(t), ['13:00', '14:00', '15:00']);
                const marked = await overlapBar(t).evaluateAll(all => {
                    const entry = [...document.querySelectorAll('span')].find(s => s.firstElementChild && s.textContent.trim() === 'Everyone available');
                    const colour = getComputedStyle(entry.firstElementChild).backgroundColor;
                    return all.filter(c => getComputedStyle(c).backgroundColor === colour).map(c => c.getAttribute('aria-label').slice(0, 5));
                });
                t.is('coloured', marked, ['13:00', '14:00', '15:00']);
            }
        },
        {
            id: 'no-overlap',
            text: 'When no hour suits everyone the page says so, and the note goes once wider working hours leave an overlap',
            async run(t) {
                await t.open(compare('Europe/London,Pacific/Auckland', '2026-07-15'));
                const note = t.page.getByText(/^No hour works for everyone/);
                t.is('overlap', await overlap(t), []);
                t.has('note', await note.innerText(), '09:00–17:00');
                await setHours(t, '07:00', '21:00');
                // London 07:00–21:00 is 18:00–08:00 in Auckland (11 hours ahead), so 07:00–10:00 and 20:00–21:00 London time suit both.
                t.is('overlap from 07:00 to 21:00', await overlap(t), ['07:00', '08:00', '09:00', '20:00']);
                t.is('note shown', await note.isVisible(), false);
            }
        },
        {
            id: 'working-hours',
            text: 'Changing the working hours changes the shading, including a night shift from 22:00 to 06:00',
            async run(t) {
                await t.open(compare('UTC', '2026-07-20', 12));
                await setHours(t, '08:00', '18:00');
                t.is('08:00 to 18:00', await overlap(t), range(8, 18));
                await setHours(t, '22:00', '06:00');
                t.is('22:00 to 06:00', await overlap(t), [...range(0, 6), ...range(22, 24)]);
                t.is('coloured as working', await hoursLike(t, 'UTC', 'Working hours'), [...range(0, 6), ...range(22, 24)]);
                await setHours(t, null, '24:00');
                t.is('22:00 to 24:00', await overlap(t), range(22, 24));
            }
        },
        {
            id: 'working-hours-equal',
            text: 'A working day that starts and ends at the same hour is not accepted; the old value comes back',
            async run(t) {
                await t.open();
                await setHours(t, null, '09:00');
                t.is('after setting the end to 09:00', await workingHours(t), ['09:00', '17:00']);
                await setHours(t, '17:00');
                t.is('after setting the start to 17:00', await workingHours(t), ['09:00', '17:00']);
                t.is('overlap', await overlap(t), ['13:00', '14:00', '15:00']);
            }
        },
        {
            id: 'date',
            text: 'Changing the date uses that day’s clock offsets, and an emptied date returns to today',
            async run(t) {
                await t.open();
                await setDate(t, '2026-12-25');
                t.is('New York in winter', await label(t, NEW_YORK), 'New York, USA 04:00 Fri 25 Dec UTC-5');
                t.is('London in winter', await label(t, LONDON), 'London, UK 09:00 Fri 25 Dec UTC');
                await setDate(t, '');
                t.is('date', await t.page.getByLabel('Meeting date').inputValue(), '2026-07-15');
                t.is('meeting', await banner(t), 'Meeting at 09:00 Wed 15 Jul in UTC (UTC)');
            }
        },
        {
            id: 'clocks-forward',
            text: 'On the day New York’s clocks go forward (8 March 2026) its row has 23 hours, with no 02:00, and London is 4 hours ahead',
            async run(t) {
                await t.open(compare('America/New_York,Europe/London', '2026-03-08'));
                t.is('hours', await hours(t, NEW_YORK), [...range(0, 2), ...range(3, 24)]);
                await cell(t, NEW_YORK, '09:00').click();
                t.is('New York', await label(t, NEW_YORK), 'New York, USA 09:00 Sun 8 Mar UTC-4');
                t.is('London', await label(t, LONDON), 'London, UK 13:00 Sun 8 Mar UTC');
                await cell(t, NEW_YORK, '01:00').click();
                t.is('New York before the change', await label(t, NEW_YORK), 'New York, USA 01:00 Sun 8 Mar UTC-5');
                await setDate(t, '2026-03-07');
                t.is('hours the day before', await hours(t, NEW_YORK), range(0, 24));
            }
        },
        {
            id: 'clocks-back',
            text: 'On the day New York’s clocks go back (1 November 2026) its row has 25 hours, and the two 01:00s are told apart as EDT and EST',
            async run(t) {
                await t.open(compare('America/New_York,Europe/London', '2026-11-01'));
                t.is('hours', await hours(t, NEW_YORK), ['00:00', '01:00', ...range(1, 24)]);
                const twice = cell(t, NEW_YORK, '01:00');
                t.is('labels', (await twice.allInnerTexts()).map(s => s.replace(/\s+/g, ' ').trim()), ['1 EDT', '1 EST']);
                await twice.nth(0).click();
                t.is('London at the first 01:00', await label(t, LONDON), 'London, UK 05:00 Sun 1 Nov UTC');
                await twice.nth(1).click();
                t.is('London at the second 01:00', await label(t, LONDON), 'London, UK 06:00 Sun 1 Nov UTC');
                t.is('meeting', await banner(t), 'Meeting at 01:00 Sun 1 Nov in New York, USA (UTC-5, EST)');
            }
        },
        {
            id: 'clocks-other-row',
            text: 'Clock changes in a place that is not first show in its own row',
            async run(t) {
                await t.open(compare('UTC,Europe/London', '2026-03-29')); // London skips 01:00
                t.is('first hours in March', (await hours(t, LONDON)).slice(0, 4), ['00:00', '02:00', '03:00', '04:00']);
                await setDate(t, '2026-10-25'); // London repeats 01:00
                t.is('first hours in October', (await hours(t, LONDON)).slice(0, 4), ['01:00', '01:00', '02:00', '03:00']);
                const [first, second] = await cell(t, LONDON, '01:00').allInnerTexts();
                t.ok(`the two are told apart: ${first} / ${second}`.replace(/\s+/g, ' '), first !== second && /\+1/.test(first));
            }
        },
        {
            id: 'no-midnight',
            text: 'Where clocks go forward at midnight (Santiago, 6 September 2026) the day starts at 01:00',
            async run(t) {
                await t.open(compare('America/Santiago', '2026-09-06', 0));
                t.is('hours', await hours(t, 'Santiago, Chile'), range(1, 24));
                t.has('meeting', await banner(t), 'Meeting at 01:00 Sun 6 Sep');
            }
        },
        {
            id: 'half-hours',
            text: 'Places offset by 30 or 45 minutes show their real time, and are at work only when it really is working hours',
            async run(t) {
                await t.open(compare('UTC,Asia/Kolkata,Asia/Kathmandu', '2026-07-20'));
                t.is('Mumbai', await label(t, 'Mumbai, India'), 'Mumbai, India 14:30 Mon 20 Jul UTC+5:30');
                t.is('Kathmandu', await label(t, 'Kathmandu, Nepal'), 'Kathmandu, Nepal 14:45 Mon 20 Jul UTC+5:45');
                t.has('hour in the strip', await cell(t, 'Kathmandu, Nepal', '14:45').innerText(), '14:45');
                await cells(t, 'UTC').first().click(); // away from working hours
                t.is('Mumbai at work', await hoursLike(t, 'Mumbai, India', 'Working hours'), ['09:30', '10:30', '11:30', '12:30', '13:30', '14:30', '15:30', '16:30']);
            }
        },
        {
            id: 'day-chip',
            text: 'A place where it is already tomorrow, or still yesterday, is marked with how many days away it is',
            async run(t) {
                await t.open(compare('UTC,Pacific/Auckland,America/Los_Angeles', '2026-07-15', 14));
                t.is('Auckland', await label(t, AUCKLAND), 'Auckland, New Zealand 02:00 Thu 16 Jul +1 day UTC+12');
                t.is('Los Angeles', await label(t, 'Los Angeles, USA'), 'Los Angeles, USA 07:00 Wed 15 Jul UTC-7');
                await cell(t, 'UTC', '03:00').click();
                t.has('Los Angeles at 03:00 UTC', await label(t, 'Los Angeles, USA'), /^Los Angeles, USA 20:00 Tue 14 Jul [−-]1 day UTC-7$/);
                t.is('Auckland at 03:00 UTC', await label(t, AUCKLAND), 'Auckland, New Zealand 15:00 Wed 15 Jul UTC+12');
            }
        },
        {
            id: 'midnight-line',
            text: 'Each row has a line at its own midnight',
            async run(t) {
                await t.open(compare('UTC,America/New_York', '2026-07-20'));
                const lines = await cells(t, NEW_YORK).evaluateAll(all => all.filter(c => parseFloat(getComputedStyle(c).borderLeftWidth) > 0).map(c => c.title.slice(0, 5)));
                t.is('lines in the New York row', lines, ['00:00']);
            }
        },
        {
            id: 'now',
            text: 'A line marks the current hour, only when the chosen date is today',
            async run(t) {
                await t.open();
                t.is('marked in UTC', await hoursNow(t, 'UTC'), ['10:00']);
                t.is('marked in London', await hoursNow(t, LONDON), ['11:00']);
                await setDate(t, '2026-07-16');
                t.is('marked tomorrow', await hoursNow(t, 'UTC'), []);
            }
        },
        {
            id: 'now-moves',
            text: 'The current-hour line moves by itself while the page stays open',
            async run(t) {
                await t.page.clock.install({ time: NOW });
                await t.open();
                t.is('at 10:30', await hoursNow(t, 'UTC'), ['10:00']);
                await t.page.clock.fastForward('31:00');
                await t.until(async () => (await hoursNow(t, 'UTC')).join() === '11:00', 'the line to move');
                t.is('at 11:01', await hoursNow(t, 'UTC'), ['11:00']);
            }
        },
        {
            id: 'add',
            text: 'Searching for a city and choosing it adds it under the name you chose, even if it shares a time zone with a bigger city',
            async run(t) {
                await t.open();
                await add(t, 'portl', 'Portland, USA');
                t.is('places', await places(t), ['UTC', NEW_YORK, LONDON, 'Portland, USA']);
                t.is('Portland', await label(t, 'Portland, USA'), 'Portland, USA 02:00 Wed 15 Jul UTC-7');
                t.is('search field', await search(t).inputValue(), '');
                t.is('suggestions', await suggestions(t), []);
            }
        },
        {
            id: 'search',
            text: 'Search finds places by city, country or nearby city, best match first, with one suggestion per time zone and at most eight',
            async run(t) {
                await t.open();
                const first = async text => { await search(t).fill(text); return (await suggestions(t))[0]; };
                t.is('tokyo', await first('tokyo'), 'Tokyo, Japan');
                t.is('new york', await first(' New York '), NEW_YORK);
                t.is('nepal', await first('nepal'), 'Kathmandu, Nepal');
                t.is('bengaluru', await first('bengaluru'), 'Mumbai, India');
                t.is('chatham, from the full time zone list', await first('chatham'), 'Pacific/Chatham');
                await search(t).fill('usa');
                const zones = (await t.page.locator('#suggestions li').allInnerTexts()).map(s => s.split('\n').pop());
                t.is('suggestions for usa', zones.length, 8);
                t.is('different time zones among them', new Set(zones).size, 8);
                await search(t).fill('zzzz');
                t.is('suggestions for zzzz', await suggestions(t), []);
                await search(t).press('Enter');
                t.is('places after Enter on nothing', (await places(t)).length, 3);
            }
        },
        {
            id: 'search-keys',
            text: 'In the search, Enter adds the first suggestion, arrow keys choose another, and Esc or leaving the field closes the list',
            async run(t) {
                await t.open();
                await search(t).fill('tokyo');
                await search(t).press('Enter');
                await search(t).fill('australia');
                const list = await suggestions(t);
                for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Enter']) await search(t).press(key);
                t.is('places added', (await places(t)).slice(3), ['Tokyo, Japan', list[1]]);
                await search(t).fill('paris');
                t.is('suggestions', await suggestions(t), ['Paris, France']);
                await search(t).press('Escape');
                t.is('suggestions after Esc', await suggestions(t), []);
                await search(t).fill('paris');
                await search(t).blur();
                await t.until(async () => !(await suggestions(t)).length, 'the list to close');
                t.is('places at the end', (await places(t)).length, 5);
            }
        },
        {
            id: 'add-same-zone',
            text: 'Adding a place whose time zone is already listed says so and adds nothing',
            async run(t) {
                await t.open();
                await add(t, 'boston', 'Boston, USA');
                t.has('message', await t.status(), /New York, USA shares this timezone/);
                t.is('places', await places(t), ['UTC', NEW_YORK, LONDON]);
            }
        },
        {
            id: 'remove',
            text: 'Removing the first place keeps the meeting at the same moment',
            async run(t) {
                await t.open();
                await cell(t, 'UTC', '14:00').click();
                await removeButton(t, 'UTC').click();
                t.is('places', await places(t), [NEW_YORK, LONDON]);
                t.is('meeting', await banner(t), 'Meeting at 10:00 Wed 15 Jul in New York, USA (UTC-4, EDT)');
                t.is('London', await label(t, LONDON), 'London, UK 15:00 Wed 15 Jul UTC+1');
            }
        },
        {
            id: 'remove-other-day',
            text: 'Removing the first place keeps the meeting at the same moment even when it falls on another date in the next place',
            change: 'The meeting jumped to midnight before',
            async run(t) {
                await t.open(compare('UTC,America/New_York', '2026-07-15', 2));
                await removeButton(t, 'UTC').click();
                t.is('meeting', await banner(t), 'Meeting at 22:00 Tue 14 Jul in New York, USA (UTC-4, EDT)');
                t.is('date', await t.page.getByLabel('Meeting date').inputValue(), '2026-07-14');
            }
        },
        {
            id: 'remove-all',
            text: 'With every place removed the page invites you to add one, and adding one works',
            async run(t) {
                await t.open();
                for (const place of ['UTC', NEW_YORK, LONDON]) await removeButton(t, place).click();
                t.ok('invitation', await t.page.getByText(/^No places yet/).isVisible());
                t.is('meeting', await banner(t), '');
                await add(t, 'tokyo', 'Tokyo, Japan');
                t.is('places', await places(t), ['Tokyo, Japan']);
                t.has('meeting', await banner(t), 'in Tokyo, Japan (UTC+9)');
                t.is('invitation shown', await t.page.getByText(/^No places yet/).isVisible(), false);
            }
        },
        {
            id: 'remove-visible',
            text: 'The remove button appears on hover with a mouse, and is always visible on a phone',
            async run(t) {
                await t.open();
                const opacity = () => removeButton(t, LONDON).evaluate(el => Number(getComputedStyle(el).opacity));
                if (!t.mobile) await removeButton(t, LONDON).locator('..').hover();
                await t.until(async () => await opacity() === 1, 'the button to show');
                t.ok('button visible', await removeButton(t, LONDON).isVisible());
                await (t.mobile ? removeButton(t, LONDON).tap() : removeButton(t, LONDON).click());
                t.is('places', await places(t), ['UTC', NEW_YORK]);
            }
        },
        {
            id: 'pinned-names',
            text: 'On a narrow screen the hours scroll sideways while the place names stay in view',
            async run(t) {
                if (!t.mobile) await t.page.setViewportSize({ width: 700, height: 800 });
                await t.open();
                const left = async () => (await removeButton(t, LONDON).locator('..').boundingBox()).x;
                const before = await left();
                t.ok('the hours can be scrolled', await scrollable(cell(t, LONDON, '23:00')));
                await cell(t, LONDON, '23:00').scrollIntoViewIfNeeded();
                const box = await cell(t, LONDON, '23:00').boundingBox();
                t.ok('23:00 is in view', box.x >= 0 && box.x + box.width <= t.page.viewportSize().width);
                t.ok('the name stayed put', Math.abs(await left() - before) <= 2);
                t.ok('the page itself does not scroll sideways', await t.page.evaluate(() => document.documentElement.scrollWidth) <= t.page.viewportSize().width);
            }
        },
        {
            id: 'share',
            text: 'Share URL copies a link that opens the same places, names, date, meeting and working hours for someone else',
            async run(t) {
                await openWithSaved(t, JSON.stringify(SAVED));
                const shared = await t.share();
                await t.until(async () => await t.status() === 'URL copied to clipboard', 'the message');
                await t.visit(shared);
                await isSaved(t);
            }
        },
        {
            id: 'share-refused',
            text: 'If the browser refuses the clipboard, Share says to copy from the address bar, which holds the link',
            async run(t) {
                await openWithSaved(t, JSON.stringify(SAVED));
                await t.refuseClipboard();
                await button(t, 'Share URL').click();
                await t.until(async () => /URL updated . copy from address bar/.test(await t.status()), 'the message');
                await t.visit(t.page.url());
                await isSaved(t);
            }
        },
        {
            id: 'share-long',
            text: 'A comparison with too many places for a link is refused with a message, and stays saved',
            change: 'There was no limit before',
            async run(t) {
                await t.open();
                const zones = await t.page.evaluate(() => Intl.supportedValuesOf('timeZone').filter(z => z.startsWith('America/')).slice(0, 80));
                await openWithSaved(t, JSON.stringify({ ...SAVED, zones, labels: {} }));
                await button(t, 'Share URL').click();
                await t.until(async () => await t.status() === 'URL too long to share', 'the message');
                await t.open();
                t.is('places after reopening', (await places(t)).length, 80);
            }
        },
        {
            id: 'share-nothing',
            text: 'With every place removed, Share says there is nothing to share',
            change: 'It copied a link to an empty comparison before',
            async run(t) {
                await t.open(compare('UTC', '2026-07-15'));
                await removeButton(t, 'UTC').click();
                await button(t, 'Share URL').click();
                await t.until(async () => await t.status() === 'Nothing to share', 'the message');
                t.is('message', await t.status(), 'Nothing to share');
            }
        },
        {
            id: 'old-link',
            text: 'Existing links open the same comparison, with the names the sender chose',
            async run(t) {
                await t.open('zones=America%2FLos_Angeles%2CAsia%2FTokyo&names=Portland%2C+USA%7CTokyo%2C+Japan&date=2026-08-03&t=17&w=8-18');
                await isSaved(t);
                await t.open('zones=Europe/London,America/New_York&names=Leeds%2C%20UK|New%20York%2C%20USA&date=2026-08-03&t=14&w=22-6');
                t.is('places, in the form the docs give', await places(t), ['Leeds, UK', NEW_YORK]);
                t.is('meeting', await banner(t), 'Meeting at 14:00 Mon 3 Aug in Leeds, UK (UTC+1)');
                t.is('working hours', await workingHours(t), ['22:00', '06:00']);
            }
        },
        {
            id: 'old-link-clock-change',
            text: 'An existing link for a day when clocks change opens on the same moment as before',
            async run(t) {
                await t.open(compare('America/New_York', '2026-11-01', 14)); // column 14 of a 25-hour day
                t.has('clocks back', await banner(t), 'Meeting at 13:00 Sun 1 Nov');
                await t.open(compare('America/New_York', '2026-03-08', 14)); // column 14 of a 23-hour day
                t.has('clocks forward', await banner(t), 'Meeting at 15:00 Sun 8 Mar');
                await t.open(compare('America/New_York', '2026-11-01', 24));
                t.has('25th hour', await banner(t), 'Meeting at 23:00 Sun 1 Nov');
            }
        },
        {
            id: 'link-parts',
            text: 'A link with only some parts uses the usual defaults for the rest',
            async run(t) {
                await t.open('zones=Asia/Tokyo');
                t.is('meeting', await banner(t), 'Meeting at 09:00 Wed 15 Jul in Tokyo, Japan (UTC+9)');
                t.is('working hours', await workingHours(t), ['09:00', '17:00']);
            }
        },
        {
            id: 'bad-link-zones',
            text: 'Unknown and repeated time zones in a link are left out, and the other places keep their own names',
            async run(t) {
                await t.open(link('Mars/Base,Europe/London,Europe/London,Asia/Tokyo', 'Base|Leeds|Twin|Kyoto', '2026-07-15', '9', '9-17'));
                t.is('places', await places(t), ['Leeds', 'Kyoto']);
                await t.open('zones=Nowhere&date=2026-07-15&t=9&w=9-17');
                await isDefault(t, 'places when none is known');
            }
        },
        {
            id: 'bad-link-values',
            text: 'An impossible date, hour or working day in a link falls back to today, 09:00 and 9 to 5',
            async run(t) {
                for (const [date, hour, work] of [['2026-13-45', '99', '9-9'], ['2026-02-30', '-3', '30-40'], ['soon', 'abc', 'late'], ['', '', '']]) {
                    await t.open(compare('UTC', date, hour, work));
                    t.is(`${date}, ${hour}, ${work}`, await banner(t), 'Meeting at 09:00 Wed 15 Jul in UTC (UTC)');
                    t.is('working hours', await workingHours(t), ['09:00', '17:00']);
                }
            }
        },
        {
            id: 'names-as-text',
            text: 'Code hidden in a place name in a link never runs, and ordinary symbols show as typed',
            async run(t) {
                await t.open(link('UTC,Asia/Tokyo', '<img src=x onerror="document.title=1">|R&D 100% "A"', '2026-07-15', '9', '9-17'));
                t.is('pictures in the page', await t.page.locator('#planner img, #selected-banner img').count(), 0);
                t.has('title', await t.page.title(), 'Timezone Comparison');
                t.is('second name', (await places(t))[1], 'R&D 100% "A"');
                await removeButton(t, (await places(t))[0]).click();
                t.has('banner', await banner(t), 'in R&D 100% "A" (');
            }
        },
        {
            id: 'bookmark',
            text: 'The address bar follows every change, so a bookmark holds what is on screen',
            async run(t) {
                await t.open();
                await add(t, 'tokyo', 'Tokyo, Japan');
                await setDate(t, '2026-08-03');
                await setHours(t, '08:00', '18:00');
                await cell(t, 'UTC', '13:00').click();
                await t.until(() => t.params().get('t') === '13', 'the address to update');
                await t.visit(t.page.url());
                t.is('places', await places(t), ['UTC', NEW_YORK, LONDON, 'Tokyo, Japan']);
                t.is('meeting', await banner(t), 'Meeting at 13:00 Mon 3 Aug in UTC (UTC)');
                t.is('working hours', await workingHours(t), ['08:00', '18:00']);
                await removeButton(t, 'UTC').click();
                await t.until(() => !t.params().get('zones').includes('UTC'), 'the address to follow the removal');
                t.is('zones', t.params().get('zones'), 'America/New_York,Europe/London,Asia/Tokyo');
            }
        },
        {
            id: 'saved',
            text: 'The comparison is still there after closing and reopening the page',
            async run(t) {
                await t.open();
                await add(t, 'portland', 'Portland, USA');
                await setDate(t, '2026-08-03');
                await setHours(t, '07:00', '15:00');
                await cell(t, 'UTC', '16:00').click();
                await t.open('', 'index');
                await t.open();
                t.is('places', await places(t), ['UTC', NEW_YORK, LONDON, 'Portland, USA']);
                t.is('meeting', await banner(t), 'Meeting at 16:00 Mon 3 Aug in UTC (UTC)');
                t.is('working hours', await workingHours(t), ['07:00', '15:00']);
            }
        },
        {
            id: 'saved-old',
            text: 'Work saved before the refresh still loads, in both forms the tool has used',
            async run(t) {
                await openWithSaved(t, JSON.stringify(SAVED));
                await isSaved(t);
                const { selCol, ...rest } = SAVED;
                await openWithSaved(t, JSON.stringify({ ...rest, selHour: selCol }));
                await isSaved(t);
            }
        },
        {
            id: 'saved-damaged',
            text: 'Damaged saved work never breaks the page',
            async run(t) {
                for (const text of ['{"zones":', 'null', '{"zones":"UTC"}', '{"zones":["Nowhere"],"date":"2026-99-99","selCol":"x","workStart":5}']) {
                    await openWithSaved(t, text);
                    await isDefault(t, text);
                }
            }
        },
        {
            id: 'link-over-saved',
            text: 'A link wins over saved work, and your own names are used where the link gives none',
            async run(t) {
                await openWithSaved(t, JSON.stringify(SAVED));
                await t.open('zones=Europe/London,America/Los_Angeles&date=2026-07-15&t=10&w=9-17');
                t.is('places', await places(t), [LONDON, 'Portland, USA']);
                t.is('meeting', await banner(t), 'Meeting at 10:00 Wed 15 Jul in London, UK (UTC+1)');
            }
        },
        {
            id: 'reset',
            text: 'Reset leaves just your own time zone, today at 09:00, 9 to 5',
            async run(t) {
                await openWithSaved(t, JSON.stringify(SAVED));
                await search(t).fill('tok');
                await t.page.getByRole('button', { name: /^(Reset|Clear)$/ }).click();
                t.is('places', await places(t), ['UTC']);
                t.is('meeting', await banner(t), 'Meeting at 09:00 Wed 15 Jul in UTC (UTC)');
                t.is('date', await t.page.getByLabel('Meeting date').inputValue(), '2026-07-15');
                t.is('working hours', await workingHours(t), ['09:00', '17:00']);
                t.is('search field', await search(t).inputValue(), '');
                await t.page.waitForTimeout(250); // the open suggestions close a moment after leaving the field
                await add(t, 'portland', 'Portland, USA');
                t.is('adding a place still works', await places(t), ['UTC', 'Portland, USA']);
            }
        },
        {
            id: 'reset-address',
            text: 'Reset also empties the address and the saved work',
            change: 'The address and the saved work held the reset comparison before',
            async run(t) {
                await t.open(compare('Asia/Tokyo', '2026-08-03'));
                await cell(t, 'Tokyo, Japan', '12:00').click();
                await t.page.getByRole('button', { name: /^(Reset|Clear)$/ }).click();
                await t.page.waitForTimeout(500); // nothing left waiting may bring the old work back
                t.is('message', await t.status(), 'Cleared');
                t.is('address', new URL(t.page.url()).search, '');
                t.is('saved work', await t.storage(), null);
            }
        }
    ]
};
