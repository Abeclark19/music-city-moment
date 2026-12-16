# Music City Moment

On-the-spot photo magnets and portraits for weddings, parties and corporate
events. A static website plus one small server function for taking payment.

| | |
|---|---|
| **Test site** | `https://crewautomate.ai` — served by Vercel from this repo |
| **Preview mirror** | `https://abeclark19.github.io/music-city-moment/` — GitHub Pages. Everything works except checkout |
| **Checkout** | `api/checkout.js`, deployed with the site |

> ### This is a test deployment
>
> `crewautomate.ai` is being used to try the site out. It does not match the
> business, so **every response carries `x-robots-tag: noindex, nofollow`** and
> `robots.txt` disallows everything. Without that, Google would index wedding
> content under an unrelated domain, and those pages would still be in the
> index competing with the real address months later.
>
> **At launch on the real domain, delete `robots.txt` and remove the
> `x-robots-tag` block from `vercel.json`.** Leaving either in place makes the
> finished site invisible to search — a slow and very quiet failure.
>
> While testing, use a **Stripe test key**, not a live one. Test keys begin
> `sk_test_`. With a live key, a real card on a test site takes real money and
> you own the refund.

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

Broadway after dark. The structure borrows the modern landing-page formula —
one dark base, one saturated accent, soft radial glow washes, a glass header,
cards floating on big diffuse shadows with a hairline ring. The palette and
type are Nashville.

**Four values in `assets/css/site.css` change everything:**

| Token | What it is |
|---|---|
| `--neon` `#ff2d78` | Marquee pink. Buttons, links, focus rings, the glowing phrase |
| `--bulb` `#ffb341` | Bulb amber. The marquee rules, step numbers, list markers |
| `--bg` `#0b0708` | Brick at night |
| `--ink` `#f7f0ea` | Body text |

**This design commits to dark.** There is no light palette, because a
neon-sign look rendered on white is a different design wearing the same markup.
`color-scheme: dark` is declared so native form controls, scrollbars and
autofill follow — that is the part that actually breaks when a dark site
pretends it has not chosen. A forced-higher-contrast preference is honoured by
lifting the secondary text rather than ignored.

**The marquee bulbs are CSS**, not an image — a repeating radial gradient with
a drop shadow. Nothing to load, nothing to go missing, and they recolour with
`--bulb`.

### One glowing phrase in the headline

The hero headline comes from `tagline` in `data/site.js`, so it stays editable
without opening a page. Wrap one phrase in asterisks and it glows:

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

Vercel needs your login, so these four steps are yours:

1. **Point the Vercel project at this repo.** At vercel.com, either add a new
   project importing `Abeclark19/music-city-moment`, or open the existing
   crewautomate.ai project and change its Git source to this repo. Framework
   preset: **Other**. No build command, output directory `.`.

2. **Move the domain.** `crewautomate.ai` is currently attached to the project
   serving the old "AI Automation Society" page. Remove it there, then add it
   under **Settings → Domains** on this project. *This takes that page down —
   which is the point, but it is the irreversible-feeling step.*

3. **Set three environment variables** (Settings → Environment Variables):

   | Name | Value | Type |
   |---|---|---|
   | `STRIPE_SECRET_KEY` | your `sk_test_…` key | **Secret** |
   | `SITE_URL` | `https://crewautomate.ai` | Plain |
   | `ALLOWED_ORIGINS` | `https://crewautomate.ai` | Plain |

   Then redeploy — environment variables are read at deploy time, so one set
   before a deploy is not picked up by a deploy that already happened.

4. **Check it answers:** `https://crewautomate.ai/api/health` should return
   `{"ok":true,"products":3,...}`. If that 404s, the functions did not deploy.

### DNS probably needs no change at all

`crewautomate.ai` already resolves to Vercel's own IP addresses through
Cloudflare. Moving it between two projects in the same Vercel account usually
needs no record edits. If Vercel does ask for a record, set it in Cloudflare as
**DNS-only** (grey cloud) rather than proxied, or the certificate handshake
fails in a way that looks like the site is simply broken.

There are **no MX records** on the domain, so no email breaks.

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
- [ ] Contact email is one you read, and is not your personal address
