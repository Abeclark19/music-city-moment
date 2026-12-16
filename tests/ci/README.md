# Turning on the automatic test run on GitHub

`test.yml` in this folder runs the whole suite on GitHub after every push and
puts a tick or a cross next to each commit.

It lives here rather than in `.github/workflows/` because GitHub only accepts
workflow files from a credential with the **workflow** permission, and the one
used to build this site does not have it. That is a sensible GitHub rule —
a workflow can run code with access to the repository — so it is worth you
switching this on yourself rather than widening that credential.

**To switch it on (about a minute, in the browser):**

1. Open the repository on github.com → **Add file** → **Create new file**.
2. Name it exactly `.github/workflows/test.yml`
3. Paste in the contents of `tests/ci/test.yml`.
4. **Commit changes.**

The first run starts immediately. Look for the **Actions** tab, or the dot next
to the latest commit.

It does **not** stop Vercel deploying a broken change — Vercel deploys every
push regardless. It makes the breakage visible within minutes.
