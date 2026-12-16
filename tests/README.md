# Tests

One command runs everything:

```sh
cd tests
npm install
npm test
```

Takes two or three minutes. Nothing here touches the network, Stripe, or the
live site: it builds what it needs into a temporary folder and starts its own
local servers. It can also run on GitHub after every push — that needs switching on
once, by hand; see [ci/README.md](ci/README.md).

## What runs

| Suite | What it proves |
|---|---|
| Checkout, as a Cloudflare Worker | The checkout prices every line itself and refuses a price sent from the browser; rejects unknown items, bad quantities, sold-out stock and per-order limits; handles all four shipping set-ups; never leaks Stripe's error text |
| Checkout, as Vercel functions | The same rules on the host the site actually uses, plus same-origin requests and `/api/health` |
| Pages, served like Vercel | Every page, the cart, add-to-cart limits, the booking form, money formatting, the error panel on broken data, link previews, and that the page and the checkout agree on every price |
| Pages, served like GitHub Pages | The same, on a host with no checkout — where the Pay button must be honestly disabled, never live |
| Layout and security policy, in real Chrome | Side margins on a phone, no sideways scrolling, and every page running under the real security policy from `vercel.json` with nothing blocked |
| Real content in `data/` | Your actual packages and products load with no errors, nothing shows as `NaN` or `undefined`, and every product has a working page |

## Why most tests use sample content, not yours

Everything except the last suite runs against the frozen sample content in
`tests/fixtures/`, not `data/catalog.json` and `data/site.js`. Those tests
check how the site *works*, so they need known items and known prices to check
against. If they read your real content, filling in your packages would fail
half of them — not because anything broke, but because the items changed.

So: **change `data/` freely.** Only the last suite reads it, and it checks
only that the content is well-formed, never what it says.

Change `tests/fixtures/` only when the site gains a new feature that the
sample content needs to exercise.

## Checked that it can fail

A suite that has only ever passed proves little. These three real bugs were
put back on purpose, and every one was caught:

- the phone-margin bug (`padding` shorthand on `.section`) — caught on every
  page at phone width, and by the CSS rule check
- the empty home-page packages — caught as "got 0, want 3"
- the checkout accepting a price from the browser — caught for every price field

## Needs

Node 20 or newer. The real-browser suite needs Google Chrome; it finds it
automatically on a Mac or Linux, or set `CHROME_PATH`. Without Chrome that one
suite is reported as **skipped**, never as passed.
