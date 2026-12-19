# Music City Moment

On-the-spot photo magnets and portraits for weddings, parties and corporate
events. A static website plus one small server function for taking payment.

| | |
|---|---|
| **Site** | `https://music-city-moment.vercel.app` — served by Vercel from this repo |
| **Preview mirror** | `https://abeclark19.github.io/music-city-moment/` — GitHub Pages. Everything works except checkout |
| **Checkout** | `api/checkout.js`, deployed with the site |
| **Domain** | None yet. `musiccitymoment.com` is registered and is the intended address — see "Adding the real domain" below |

> ### Not finished, so hidden from search
>
> While the content is still placeholder, **every response carries
> `x-robots-tag: noindex, nofollow`** and `robots.txt` disallows everything. An
> unfinished page that gets indexed stays in search results long after it is
> fixed.
>
> **At launch, delete `robots.txt` and remove the `x-robots-tag` block from
> `vercel.json`.** Leaving either in place makes the finished site invisible
> to search — a slow and very quiet failure.
>
> Until then, use a **Stripe test key**, not a live one. Test keys begin
> `sk_test_`. With a live key, a real card on an unfinished site takes real
> money and you own the refund.

---

## Everything in it is a placeholder

No real package, price, photo, date or policy has been written in. Every page
shows an orange banner across the top while placeholder content remains, so
this cannot be put in front of a couple by accident. The banner clears itself.

---

## The two files you edit

### `data/site.js` — who you are

Name, tagline, description, contact email, service area, social links, and the
checkout endpoint. **No prices live here.**

### `data/catalog.json` — packages, products and prices

Everything with a number attached. This is the file the shop reads *and* the
file the Worker reads. There is deliberately no second copy.

> **Why that matters.** If the website kept its own price list and the server
> kept another, the day they drift apart is the day a customer is shown one
> price and charged a different one. That is not a bug you find in testing; it
> is one a customer finds on their statement. One file cannot disagree with
> itself.
>
> The consequence to remember: **changing a price means redeploying the Worker
> as well as pushing the site.** `cd worker && npm run deploy`.

**All money is in whole cents.** $24.00 is `2400`. Browsers cannot represent
`16.50` exactly, and a shop that rounds differently from its payment provider
is a shop with a dispute. Integers do not drift.

`null` means "not set" and prints **"Quoted per event"** or **"Price on
request"**. It never prints `$0.00`. Unknown is not zero.

Get it wrong and the page tells you, naming both readings:

> Product "placeholder-magnet-set" costs 24 cents, which prints as $0.24.
> Prices are in CENTS — if you meant $24.00, write 2400.

---

## Before you take a single order: set shipping

`shipping.mode` in `data/catalog.json` starts as `null`, and while it is null
**the Worker refuses to create a checkout** and says why.

That is deliberate. The alternative is shipping parcels and charging nothing
for postage — a loss taken silently on every order — or defaulting to some
number nobody chose. Pick one:

| mode | meaning |
|---|---|
| `"pickup"` | Handed over at the event. No address collected, no postage charged. |
| `"flat"` | `flat_cents` on every order. |
| `"free_over"` | `flat_cents`, waived once the subtotal reaches `free_over_cents`. |

For an events business `"pickup"` is often the honest answer.

---

## When something is wrong, the page says so

Break a comma and you get a panel at the top of the page naming the file and
the item — not a blank grid and a silent console. JSON is stricter than
JavaScript: no trailing commas, no comments outside the `_comment` fields.

| Check | Why |
|---|---|
| `catalog.json` loaded at all | One stray comma stops everything |
| Unique product and package ids | Duplicates make the cart charge for the wrong thing |
| Every product has a name | A nameless card is unclickable |
| Prices are whole cents, not dollars, not negative | See above |
| `stock` is a whole number or `null` | `null` means made-to-order |
| `max_per_order` is a whole number ≥ 1 | |
| `shipping.mode` is one of the three valid values | |

All faults on one item are reported together, so the file gets fixed in one
pass rather than one reload at a time.

---

## The look

Black, gold and white. White page, black type, gold accents — and black
carries the frame on every page (header, footer, and the closing panel), so all
three colours run through the whole site rather than gold being a garnish.

**The values in `assets/css/site.css` that change everything:**

| Token | What it is |
|---|---|
| `--gold` `#d4af37` | Metallic gold. Buttons, rules, borders, bulbs — and text **only on black** |
| `--gold-deep` `#7a5c0e` | The gold used for **text and links on white** |
| `--black` `#0b0b0b` | Header, footer, closing panels, step numbers |
| `--bg` `#ffffff` | The page |
| `--ink` `#111111` | Body text |

**The one rule about gold.** Metallic gold reads at 9.4:1 on black but only
**2.1:1 on white** — fine for a fill or a rule, illegible as text. So any gold
*text* on a white surface uses `--gold-deep`, which passes WCAG AA on white and
on the pale gold tint. Every text/background pair in the stylesheet was checked
numerically and all pass AA; if you change a colour, check it the same way.
This is how a gold-and-white site ends up elegant *and* readable.

`color-scheme: light` is declared so form controls and scrollbars match. A
forced higher-contrast preference darkens the secondary text and deepens the
gold rather than being ignored.

**The marquee bulbs are CSS** — a repeating radial gradient — so there is
nothing to load and they recolour with `--gold`.

### One glowing phrase in the headline

The hero headline comes from `tagline` in `data/site.js`, so it stays editable
without opening a page. Wrap one phrase in asterisks and it is set in gold with a gold underline (bright gold on the black panels):

```js
tagline: "Photo magnets and portraits, made *while your guests wait*",
```

The value is escaped first and only the markers become markup, so the data file
still cannot inject HTML. Everywhere the same string is used plainly — the
footer, the meta description — the markers are stripped rather than shown.

### Fonts are self-hosted

`assets/fonts/` holds two variable fonts: **Oswald** for the condensed signage
headings and **Inter** for body text. 72KB for both, because one variable file
covers the whole weight range.

They are not loaded from Google. Doing that reports every visitor's IP to a
third party on every page view, and a commercial site has no business doing
that quietly. Both faces are open-licensed, declared `font-display: swap`, and
have real fallback stacks so nothing is unreadable while they load.

---

## Pages

| File | What it is |
|---|---|
| `index.html` | Hero, package summary, how the day runs, coverage |
| `packages.html` | One section per package, from the catalog |
| `gallery.html` | The work. Placeholder panels until you add photos |
| `shop.html` | Things orderable without an event |
| `product.html` | One item, as `product.html?id=the-id` |
| `cart.html` | Cart and the payment handoff |
| `book.html` | Event enquiry with a date |
| `about.html` | Story, coverage, deposits and the practical terms |
| `thanks.html` | Where Stripe returns a customer after paying |

Header and footer are copied into all nine. No build step is why this needs
nothing installed; the trade is that a nav change is nine edits.

---

## Hosting: Vercel, from this repo

Vercel serves the pages and runs `api/checkout.js` in the same deploy, so there
is no second service to keep in step and no CORS round trip at all.

### What I have already done

- `api/checkout.js` and `api/health.js` — the checkout function and a health
  check, both on the Edge runtime
- `lib/checkout-core.js` — all the logic, shared with the Cloudflare Worker so
  the rules exist exactly once
- `vercel.json` — static config, security headers, and the noindex header
- `data/site.js` → `checkout.endpoint: "/api"`
- `robots.txt`

### What only you can do

The Vercel project already deploys from this repo on every push. What is left
needs your Vercel login:

1. **Set three environment variables** (Settings → Environment Variables):

   | Name | Value | Type |
   |---|---|---|
   | `STRIPE_SECRET_KEY` | your `sk_test_…` key | **Secret** |
   | `SITE_URL` | `https://music-city-moment.vercel.app` | Plain |
   | `ALLOWED_ORIGINS` | `https://music-city-moment.vercel.app` | Plain |

   Then redeploy — environment variables are read at deploy time, so one set
   before a deploy is not picked up by a deploy that already happened.

2. **Check it answers:** `https://music-city-moment.vercel.app/api/health` should return
   `{"ok":true,"products":3,...}`.

### Adding the real domain, when you are ready

`musiccitymoment.com` is registered at Namecheap and points nowhere yet. When
the content is real:

1. In Vercel, **Settings → Domains** → add `musiccitymoment.com` (and `www.`).
   Vercel shows the DNS records to create; add them at Namecheap.
2. Change `SITE_URL` and `ALLOWED_ORIGINS` to `https://musiccitymoment.com` and
   redeploy. **Get this wrong and payment still works, but the customer lands
   on the old address afterwards** — or checkout is refused as a bad origin.
3. Replace `https://music-city-moment.vercel.app` in the `og:` tags of every page, so shared links show the
   real address.
4. Delete `robots.txt` and the `x-robots-tag` block in `vercel.json`.

The `https://music-city-moment.vercel.app` address keeps working after a domain is added, so nothing breaks in
between.

### If you ever host the pages somewhere that cannot run code

`worker/` holds the same checkout as a Cloudflare Worker. Deploy that, and set
`checkout.endpoint` in `data/site.js` to its full URL instead of `/api`. You do
not need both. See [worker/README.md](worker/README.md).

---

## How checkout works, and what it never does

1. The browser sends **only `{ id, qty }`** to the Worker. No price, no total.
2. The Worker looks up every amount in `data/catalog.json` itself, checks
   stock and per-order limits, and computes the total.
3. It creates a Stripe Checkout Session and returns the URL.
4. The customer pays on Stripe's own page and comes back to `thanks.html`.

**No card field appears anywhere on this site, and none ever should.** Card
details are typed on Stripe's page, not yours. A static site cannot hold a
secret — anything in this repository is readable by every visitor — which is
exactly why the key lives on the Worker and nowhere else.

The Worker refuses a request that carries a price-shaped field rather than
ignoring it, so anyone sending one is told plainly it was not honoured.

`checkout.endpoint` is `/api`, which is a claim about the host. On a host that
only serves files — the GitHub Pages mirror — that claim is false, so the cart
**asks** before enabling anything: one `GET /api/health`, and if nothing
answers, the Pay button is disabled and says this copy is a preview. A buy
button that fails when pressed is worse than one honestly switched off, and
checking beats hardcoding a list of hostnames.

---

## Bookings

GitHub Pages runs no code, so a form has nowhere to POST. Pressing *Send
enquiry* opens the visitor's own mail app with every field filled in, and the
form says so above the button. Nothing is silently dropped, and the date field
refuses dates in the past.

Paste a scheduling link into `booking_url` and every "Check your date" button
points there instead.

---

## Security headers, and what they will block

`vercel.json` sends a Content-Security-Policy that lets the browser run **only
scripts served from this site**. There are no inline scripts anywhere — the
last two were moved into `assets/js/` so the policy could forbid them — which
means an injected `<script>` has nowhere to run.

The consequence to know about: **if you add a third-party script later** — an
analytics tag, a chat widget, an embedded Calendly — the browser will refuse
it until its domain is added to `script-src` (and usually `connect-src` and
`frame-src`) in `vercel.json`. That is the policy working, not a bug. A plain
*link* to Calendly or Stripe needs no change; only embeds do.

**Analytics** is Vercel Web Analytics, loaded by `assets/js/analytics.js`. It
needed no policy change: the script and the visit counts it sends both live on
this site's own address, and it sets no cookies, so there is no cookie banner.
It does nothing until switched on in the Vercel dashboard (project →
**Analytics** → **Enable**), and it skips the GitHub Pages copy and local
servers, where `/_vercel/` does not exist. There is deliberately no chat widget.

The checkout pages also refuse to be framed by other sites, the browser is
told the site never needs the camera, microphone or location, and HSTS keeps
every visit on HTTPS.

## Link previews and icons

Every page carries Open Graph tags, so a link shared by text, Instagram or
Facebook shows the branded card in `assets/img/og.jpg` instead of a bare URL.
Crawlers do not run JavaScript, so these — and each page's `<title>` — are
written into the HTML itself rather than filled in from `data/site.js`.

**The preview URLs are absolute and currently point at
`https://music-city-moment.vercel.app`.** That address keeps working after a
custom domain is added, so previews will not break when the domain moves. At
launch on the real domain, find-and-replace it across the `.html` files so
shared links show the real address.

`404.html` is the page for a mistyped address. It uses root-absolute paths
(`/assets/...`) because a missing page can be requested at any depth; it is
styled on Vercel, and plain on the GitHub Pages preview, which serves from a
subfolder.

---

## Tests

`cd tests && npm install && npm test` runs every check — the checkout rules,
every page on both hosts, real-browser layout and security policy, and a
sanity check of your real content. They also run on GitHub after every push
([.github/workflows/test.yml](.github/workflows/test.yml)).
See [tests/README.md](tests/README.md), including why most of them use sample
content rather than yours, so editing `data/` will not break them.

---

## Running it locally

```sh
python3 -m http.server 8000
```

Then `http://127.0.0.1:8000/`. Opening the HTML files directly with `file://`
will not work — browsers block the catalog from loading that way, and the page
will tell you so rather than appearing empty.

---

## Pre-launch checklist

- [ ] Name, description, email and service area set — orange banner gone
- [ ] Packages describe what a guest actually gets, with real prices or "quoted"
- [ ] `shipping.mode` chosen — checkout refuses until it is
- [ ] Vercel project pointed at this repo, domain attached, three env vars set
- [ ] `/api/health` answers on the live domain
- [ ] A real test order placed with a Stripe **test** card, end to end
- [ ] **On the real domain only:** `robots.txt` deleted and the `x-robots-tag`
      block removed from `vercel.json`
- [ ] Stripe key swapped from `sk_test_` to live, and one more real order tested
- [ ] Real photos in `assets/img/` and listed in the catalog
- [ ] Deposit and cancellation terms written on `about.html`
- [ ] `<meta name="description">` edited in each page, not only in `site.js`
- [ ] Checked on a phone
- [ ] **On the real domain:** `music-city-moment.vercel.app` replaced in the
      `og:` tags of every page, so shared links show the real address
- [ ] Analytics switched on in the Vercel dashboard (project → Analytics → Enable)
- [ ] Any *further* third-party script or widget added to `script-src` in `vercel.json`
- [ ] Contact email is one you read, and is not your personal address
