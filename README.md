# Strava dashboard

A static, no-login dashboard of every Strava activity: a daily heatmap since day one, miles per year by sport, a time-of-day plot, a grid of every GPS route, a ride Eddington number, monthly climbing, bike mileage, records and top days.

- `site/index.html`: the page. It draws everything from `site/data.json`.
- `scripts/fetch-strava.mjs`: pulls all activities and bikes from the Strava API and writes `site/data.json`.
- `.github/workflows/deploy.yml`: runs the fetch every night (and on every push or a manual run), then publishes `site/` to GitHub Pages.

`data.json` is built inside the Action and is never committed. Your activity data lives only on the published site, not in the repo or its history.

## One-time setup (about 10 minutes)

### 1. Create a Strava API app
1. Go to <https://www.strava.com/settings/api>.
2. Fill it in with any name (e.g. "My dashboard"), category "Data Importer", website `https://mikekauffman.github.io`, and **Authorization Callback Domain** `localhost`.
3. Note the **Client ID** and **Client Secret**.

### 2. Get a refresh token
1. Open this URL, replacing `CLIENT_ID`, and click **Authorize**:
   ```
   https://www.strava.com/oauth/authorize?client_id=CLIENT_ID&response_type=code&redirect_uri=http://localhost&approval_prompt=force&scope=read,activity:read,profile:read_all
   ```
2. The browser goes to a `localhost` page that won't load. That's expected. Copy the `code=...` value from the address bar.
3. Run this within a few minutes, because the code expires:
   ```
   node scripts/get-refresh-token.mjs CLIENT_ID CLIENT_SECRET CODE
   ```
   It prints `STRAVA_REFRESH_TOKEN = ...`.

### 3. Add three repository secrets
Repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Name | Value |
|---|---|
| `STRAVA_CLIENT_ID` | from step 1 |
| `STRAVA_CLIENT_SECRET` | from step 1 |
| `STRAVA_REFRESH_TOKEN` | from step 2 |

Optional: Strava sometimes issues a new refresh token. To have the Action save it automatically, add a `GH_PAT` secret holding a fine-grained personal access token for this repo with **Secrets: read and write**. Without it, if the nightly run ever fails with a token error, repeat step 2.

### 4. Turn on Pages and run it
1. Repo → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Repo → **Actions → Refresh data and deploy → Run workflow**.
3. In about a minute the site is live at `https://mikekauffman.github.io/strava-dashboard/`.

## Run locally
```
STRAVA_CLIENT_ID=… STRAVA_CLIENT_SECRET=… STRAVA_REFRESH_TOKEN=… node scripts/fetch-strava.mjs
npx serve site
```

## Notes
- Everything in `data.json` is public to anyone with the site's link: activity names, dates, distances, times, elevation, kudos, route lines and bike mileage.
- With the `activity:read` scope in step 2, the site includes only activities that are visible to Everyone or Followers on Strava, and it respects your Strava privacy zones. To include "Only You" activities and untrimmed routes too, use `activity:read_all` instead.
- The footer carries the "Powered by Strava" credit that Strava's API brand guidelines ask for.

## Instant updates (Strava webhook)
`webhook/` holds a Cloudflare Worker. When Strava sends it an activity event (an activity created, edited or deleted), it triggers the deploy workflow, so the site updates within about a minute of an upload. The nightly run stays on as a backup.

Setup, once:
1. Create a fine-grained GitHub token at <https://github.com/settings/personal-access-tokens/new>. Limit it to this repo, and give it **Actions: Read and write** and **Secrets: Read and write**.
2. From the repo root, run `bash webhook/setup.sh` and paste the token and your Strava client secret when asked. The script deploys the Worker, stores its secrets, saves the token as `GH_PAT`, and registers the Worker with Strava.

To see events arrive, run `cd webhook && npx wrangler tail`.
