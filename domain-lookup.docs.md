# Domain Lookup (RDAP, formerly WHOIS)

Look up who registered a domain, when, and how it is set up, using RDAP (the official successor to WHOIS), straight from your browser.

## Features

- **Plain-English summary**: a one-line headline ("Registered 25 years ago with MarkMonitor Inc. Expires in 3 weeks.") above a table of registrar, registered, expires and updated dates, status, nameservers and DNSSEC (whether the domain's DNS is cryptographically signed)
- **Expiry badge**: `Expires soon` when 30 days or fewer remain; `Expired` when the date has passed or the domain is in its redemption or pending-delete period (the last stages before a lapsed domain is released)
- **Readable status**: standard codes such as `clientTransferProhibited` are shown as "Transfer locked"; hover to see the original codes. Statuses are listed alphabetically and nameservers in natural order (ns1, ns2 … ns10), the same for every domain
- **Contacts**: registrant, administrative, technical, billing and abuse contacts. Each comes from the registrar's record when it has anything usable, otherwise the registry's; the two are combined field by field only for the abuse contact, or when both records name the same contact handle, so details of two different parties are never fused into one line. Only the domain's own top-level contacts are used (a registrar's own staff are never shown as the domain's contacts); only the abuse contact may sit inside the registrar's entry. Placeholders such as "REDACTED", "Data Protected" or "Withheld" are never shown as details, and contacts with nothing left after redaction read "Redacted for privacy". A name and organisation that are the same are shown once. The abuse line leaves out a name that only repeats the registrar shown above it
- **Registry and registrar records**: the tool asks the registry, then follows its link to the registrar, which usually holds the fuller record; both raw records are shown underneath, untouched, with Copy buttons
- **Subdomains**: `www.bbc.co.uk` is looked up as `bbc.co.uk`, and the page says "Showing bbc.co.uk, the registered domain for www.bbc.co.uk". When the Public Suffix List is available, the tab takes the registered domain's name whatever the outcome: registered, not registered, or a failed lookup. The Public Suffix List says where the registered part of a name begins (`co.uk`, `com.au` and `nsw.edu.au` are endings domains are registered under), so each lookup makes a single request to the registry. An ending typed on its own, such as `co.uk`, is reported as "an ending that domains are registered under, not a domain itself" without asking the registry
- **Paste anything**: a pasted URL, email address or subdomain is cut down to its registered domain in the box, so `https://www.shop.example.co.nz/page` becomes `example.co.nz`. Pasting a list does the same for each entry
- **Tabs**: hold up to 10 domains at once; paste several domains separated by spaces or commas to open a tab for each; looking up a domain that is already open looks it up again, in the single view and while comparing. Entries that are not valid domains, or past the tenth, are left out and the status line says so
- **Compare**: with two or more tabs open, show every domain side by side in one table; Copy table gives tab-separated text that pastes into a spreadsheet. Values never wrap mid-word: columns grow and the table scrolls sideways, with a fade at the edge while more columns are hidden. A column whose registrar record could not be loaded is marked **Partial**
- **Clear failure messages**: "Can't look up .de domains — no lookup service (RDAP) is listed for .de", "No registration found for …", being offline, a slow server, rate limiting, registry errors and unreachable servers are each named in plain words; "no registration found" never claims a domain is available. A failed lookup is shown in a marked error box with **Try again**, except when asking again cannot help
- **International names**: shown in their readable form (`münchen.de`), with the `xn--` form the registries use as secondary detail; links, storage and requests use the `xn--` form
- **DNS records link**: jumps to DNS Lookup for the same domain
- **Shareable URLs**: one link carries every open domain, the selected one, and whether you were comparing

## Usage

1. Enter a domain (e.g. `example.com`), a URL or an email address; the tool reduces it to the registered domain, straight away when you paste
2. Click **Look up** (or press Enter)
3. Read the summary; open **Raw registry record** or **Raw registrar record** for every detail
4. Look up more domains to add tabs; click a tab to switch, or `×` to close it. Left and Right arrow keys move between tabs; Home and End jump to the first and last
5. Click **Compare** to see all open domains in one table; click a column heading or a tab to go back to that domain. A domain looked up while comparing joins the table as a new column
6. Use **Share URL** to copy a link to the whole set; **Clear** closes every tab

## URL Parameters

- `?domains=` - comma-separated domains, in tab order (up to 10)
- `?active=` - the selected domain; must be one of `domains`, otherwise the first is selected
- `?view=compare` - open the compare view (needs at least two domains)

Example: `?domains=google.com,github.com&active=github.com`

Opening a link looks up only the selected domain (or every domain in compare view); the others load when you click them. Invalid names and duplicates are dropped, and the status line says how many were skipped; a link with no valid domain says "No valid domains in this link". **Share URL** writes the address bar the first time; after that, while the address bar carries a query, it is kept up to date as you open, close and switch tabs (it returns to the bare address if the set grows too long to share).

## Technical Notes

- Lookups go straight from your browser to four places and nowhere else: IANA (`data.iana.org`, for the official list of which server answers for each top-level domain), the Public Suffix List (`publicsuffix.org`, the list browsers use to know where the registered part of a name begins), the domain's registry, and the registrar the registry points to. No server of ours is involved.
- The registered domain is the name's public suffix (the longest matching rule of the list's ICANN section, honouring its `*` wildcards and `!` exceptions) plus one more label. The list's private section is not used, so `user.github.io` is looked up as `github.io`. A stored copy of the list is used straight away and refreshed in the background once it is a day old. If the list cannot be downloaded and no copy is stored, the tool stops trying until the browser comes back online or the page is reloaded, and falls back to guessing: it tries shorter and shorter names (at most three or four requests) and rejects a shared suffix such as `co.uk` by its missing registration date and category-style first label. On this path the tab is renamed only when a registered domain is found.
- Coverage depends on IANA's list. All generic top-level domains (`.com`, `.org`, `.dev`, `.ai` and so on) and many country domains (`.uk`, `.au`, `.fr`, `.nl`, `.ca`, `.br`, `.in`) are covered. `.io`, `.us`, `.ch`, `.me` and `.co` use their registries' own RDAP servers, because IANA's list does not include them yet. Several country domains, including `.de`, `.eu`, `.jp` and `.cn`, had no RDAP server in the list on 2026-12-05, so they show "Can't look up .de domains" (or the matching ending). A browser cannot use the old WHOIS protocol, so there is no fallback for them. The few registries that offer only plain `http://` are treated the same way, because a secure page cannot call them.
- Contact details are usually redacted by registries and registrars for privacy; the abuse contact is often the only one shown in full.
- "Registry data last refreshed" is the registry's own date; it is left out when the registry gives none.
- Only domain names are stored in your browser: the open tabs, the selected one and the view, in localStorage key `domain-lookup-state`. Lookup results are always fetched fresh. IANA's server list is kept for 24 hours in `domain-lookup-servers`, and the ICANN rules of the Public Suffix List for 24 hours in `domain-lookup-suffixes`; Clear leaves both in place.
- Each request gives up after 10 seconds. Compare runs at most three lookups at a time.
- Record values are rendered as text, so a malicious registry record cannot inject markup. Only `https:` links from a record are followed.

## Created

2026-12-05 - Initial implementation

## Updated

2026-12-05 - Finds the registered domain with the Public Suffix List; looks up .io, .us, .ch, .me and .co; says on the page that it uses RDAP; steadier compare table and clearer failed lookups

2026-12-06 - Renamed from WHOIS Lookup to Domain Lookup; the address is now domain-lookup.html

2026-12-24 - Pasting a URL or subdomain puts just the registered domain in the box; a comma inside a URL no longer splits it

2026-12-25 - Works in all three site themes, in light and dark
