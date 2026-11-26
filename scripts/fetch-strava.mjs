// Pulls every activity and bike from the Strava API and writes site/data.json.
// Needs STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET and STRAVA_REFRESH_TOKEN in the environment.
// Node 20+ (uses built-in fetch). No dependencies.
import { writeFile, mkdir } from 'node:fs/promises';

const { STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET, STRAVA_REFRESH_TOKEN } = process.env;
if (!STRAVA_CLIENT_ID || !STRAVA_CLIENT_SECRET || !STRAVA_REFRESH_TOKEN) {
  console.error('Missing STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET or STRAVA_REFRESH_TOKEN.');
  process.exit(1);
}

const API = 'https://www.strava.com/api/v3';
const M_PER_MI = 1609.344;
const FT_PER_M = 3.28084;

async function getAccessToken() {
  const res = await fetch('https://www.strava.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: STRAVA_CLIENT_ID,
      client_secret: STRAVA_CLIENT_SECRET,
      grant_type: 'refresh_token',
      refresh_token: STRAVA_REFRESH_TOKEN,
    }),
  });
  if (!res.ok) throw new Error(`Token refresh failed: ${res.status} ${await res.text()}`);
  const tok = await res.json();
  // Strava can rotate the refresh token. If it did, hand the new one to the workflow
  // (written to a file that is never published) so it can update the repo secret.
  if (tok.refresh_token && tok.refresh_token !== STRAVA_REFRESH_TOKEN) {
    await writeFile('.new_refresh_token', tok.refresh_token, { mode: 0o600 });
    console.log('Strava issued a new refresh token.');
  }
  return tok.access_token;
}

async function get(path, token) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(API + path, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 429) { await new Promise((r) => setTimeout(r, 60_000)); continue; }
    if (!res.ok) throw new Error(`GET ${path} failed: ${res.status} ${await res.text()}`);
    return res.json();
  }
  throw new Error(`GET ${path}: rate limited`);
}

const round = (x, d = 0) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);

async function main() {
  const token = await getAccessToken();
  const athlete = await get('/athlete', token);

  const activities = [];
  for (let page = 1; page < 100; page++) {
    const batch = await get(`/athlete/activities?per_page=200&page=${page}`, token);
    if (!batch.length) break;
    activities.push(...batch);
  }

  const bikes = [];
  for (const b of athlete.bikes || []) {
    let frame = null;
    try { const g = await get(`/gear/${b.id}`, token); frame = g.frame_type ?? null; } catch { /* optional */ }
    bikes.push({ id: b.id, name: b.name, miles: round(b.distance / M_PER_MI), retired: !!b.retired, frame_type: frame });
  }

  const rows = activities.map((a) => {
    const local = a.start_date_local || ''; // e.g. 2026-11-24T09:25:51Z (local clock time)
    const hour = Number(local.slice(11, 13)) + Number(local.slice(14, 16)) / 60;
    return {
      id: String(a.id),
      date: local.slice(0, 10),
      hour: round(hour, 3),
      type: a.sport_type || a.type,
      name: a.name,
      miles: round(a.distance / M_PER_MI, 2),
      moving_s: a.moving_time,
      elapsed_s: a.elapsed_time,
      elev_ft: round((a.total_elevation_gain || 0) * FT_PER_M),
      avg_mph: round((a.average_speed || 0) * 2.236936, 1),
      kudos: a.kudos_count ?? 0,
      prs: a.pr_count ?? 0,
      gear_id: a.gear_id || null,
      trainer: !!a.trainer,
      polyline: (a.map && a.map.summary_polyline) || null,
    };
  }).sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.hour - y.hour));

  const data = {
    generated_at: new Date().toISOString(),
    athlete: { firstname: athlete.firstname, city: athlete.city, state: athlete.state },
    bikes,
    activities: rows,
  };
  await mkdir('site', { recursive: true });
  await writeFile('site/data.json', JSON.stringify(data));
  console.log(`Wrote ${rows.length} activities and ${bikes.length} bikes to site/data.json`);
}

main().catch((e) => { console.error(e); process.exit(1); });
