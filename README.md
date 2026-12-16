# Music City Moment

On-the-spot photo magnets and portraits for weddings, parties and corporate
events. A static website plus one small server for taking payment.

- **Site:** `https://abeclark19.github.io/music-city-moment/`
- **Checkout Worker:** `worker/` — see [worker/README.md](worker/README.md)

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

Until `checkout.endpoint` is set in `data/site.js`, the cart still works and
the Pay button is **disabled with a reason**. A buy button that fails when
pressed is worse than one that is honestly switched off.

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
- [ ] Worker deployed, `STRIPE_SECRET_KEY` set, endpoint pasted into `site.js`
- [ ] A real test order placed with a Stripe test card, end to end
- [ ] Real photos in `assets/img/` and listed in the catalog
- [ ] Deposit and cancellation terms written on `about.html`
- [ ] `<meta name="description">` edited in each page, not only in `site.js`
- [ ] Checked on a phone
- [ ] Contact email is one you read, and is not your personal address
