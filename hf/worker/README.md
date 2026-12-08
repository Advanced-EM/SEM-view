# SEM-view session collector: Cloudflare Worker

A free, always-on alternative to the Docker Space (`../space`), which needs a paid Hugging Face plan. It
receives the sessions visitors chose to share. It then:
- validates them with the same rules as `../space/schema.py`
- commits each one to the dataset as `raw/<scenario>/<session id>.json` through the Hub commit API

The Hugging Face token is a Cloudflare secret and never reaches the browser.

## Deploy (once)

```bash
cd hf/worker
npm install
npx wrangler login
npx wrangler secret put HF_TOKEN
npx wrangler deploy
```

- `npx wrangler login` opens the browser for a free Cloudflare account.
- At the `secret put` prompt, paste a fine-grained token with write access to the dataset only.
- `deploy` prints the URL, e.g. `https://sem-view-collector.<your-subdomain>.workers.dev`.

Open that URL. It should show `"dry_run": false`. Then set `url: '<that URL>/submit'` in `js/config.js`, run
`node tools/stamp.mjs`, and deploy the exhibit.

`wrangler.toml` holds `DATASET_REPO` and `ALLOWED_ORIGINS` (the exhibit's site and localhost for testing). It
also holds a rate limit of 10 sessions per minute per visitor, keyed on a daily salted hash, and nothing is
stored. The free plan allows 100,000 requests per day.

## Mailing list

*Subscribe for news* in the exhibit posts `{ email, name, institution, role }` to `POST /subscribe`. SEM-view keeps its
own list, separate from TEM-view's: one record per address in the `SUBSCRIBERS` KV namespace (name and role required,
institution optional, a honeypot field for bots, same origin check and rate limit as `/submit`). Set it up once:

```bash
npx wrangler kv namespace create sem-view-subscribers
```

Put the id it prints in the `[[kv_namespaces]]` block at the end of `wrangler.toml` (keep `binding = "SUBSCRIBERS"`) and `npx wrangler deploy` from this folder. (Done: the id of `sem-view-subscribers` is already there.)
The status page (`GET /`) then shows `"mailing_list": true`; until then `/subscribe` answers 503.

Export the list as CSV (it holds personal data: keep it private; `subscribers*.csv` is git-ignored):

```bash
node export-subscribers.mjs > subscribers.csv
```

## Test

```bash
node test.mjs
```

This runs offline, with the Hub mocked. `npx wrangler dev` runs the Worker locally on port 8787.
