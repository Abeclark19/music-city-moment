# Checkout Worker

The only part of this project that runs code on a server. A static site cannot
hold a payment key, and it cannot be trusted to say what something costs.

## What it does

`POST /checkout` with `{ "items": [{ "id": "...", "qty": 2 }] }` →
`{ "url": "https://checkout.stripe.com/..." }`

`GET /health` → product count and whether shipping is configured. It says
nothing about the Stripe key: a health check that reports on a secret is a
health check that leaks.

## The rule it enforces

**The browser never sends a price, and this Worker never reads one.** Every
amount is looked up here, from `../data/catalog.json`, on the server.

Anyone can open dev tools, change a number, and press buy. If the server
trusted it, the charge would be whatever the buyer typed and the order would
look completely normal in Stripe. A request carrying `price`, `amount`,
`total` or similar is **refused**, not ignored — silently dropping it would
leave the sender believing it was honoured.

## Setting it up

```sh
cd worker
npm install
npx wrangler login

# The Stripe key is a SECRET. Never a var, never in wrangler.toml, never in
# the website. Paste the live or test key when prompted.
npm run secret           # wrangler secret put STRIPE_SECRET_KEY

npm run deploy
```

Then take the deployed URL and paste it into `data/site.js` as
`checkout.endpoint`, and push the site.

### Two values in `wrangler.toml` you must check

| Variable | What it is |
|---|---|
| `ALLOWED_ORIGINS` | Comma-separated origins allowed to create a checkout. Anything else gets a 403. Add your custom domain when you have one. |
| `SITE_URL` | Where Stripe returns the customer. Must match where the site is served, **including the subfolder**. |

Get `SITE_URL` wrong and payment still works — the customer just lands on a
404 afterwards, which looks exactly like a failed order.

## Testing it without charging anyone

Use a Stripe **test** key and card `4242 4242 4242 4242` with any future expiry
and any CVC. Place one real end-to-end order before launch: everything up to
Stripe can be verified locally, but only a live run proves `SITE_URL`,
`ALLOWED_ORIGINS` and the key are all right together.

```sh
npm run dev   # then POST to http://127.0.0.1:8787/checkout
```

## Remember when prices change

The catalog is compiled into this Worker at deploy time. **Changing a price in
`data/catalog.json` means redeploying this Worker as well as pushing the
site.** That is the cost of having one price list instead of two, and it is the
cheaper of the two problems.

## What is deliberately not here

- **No card handling.** Card details are typed on Stripe's page, never ours.
- **No stored customer data.** This Worker has no database and keeps nothing.
- **No webhook handling yet.** Stripe confirms payment to the customer and to
  your dashboard. If you later need orders recorded automatically, that is a
  `/webhook` route with signature verification — worth adding before volume
  gets high enough that reconciling by hand hurts.
- **No rate limiting.** Cloudflare's own protections sit in front of it. If it
  ever gets abused, add a Rate Limiting rule rather than code here.
