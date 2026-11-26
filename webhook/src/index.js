// Cloudflare Worker: receives Strava webhook events and triggers the GitHub
// "Refresh data and deploy" workflow, so the dashboard rebuilds within a minute
// of any activity being created, edited or deleted.
//
// Secrets (wrangler secret put): VERIFY_TOKEN, GITHUB_TOKEN
// Vars (wrangler.toml):           GITHUB_REPO, WORKFLOW_FILE, ATHLETE_ID

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // 1. Subscription handshake: Strava sends a GET with a challenge to echo back.
    if (request.method === 'GET') {
      const mode = url.searchParams.get('hub.mode');
      const token = url.searchParams.get('hub.verify_token');
      const challenge = url.searchParams.get('hub.challenge');
      if (mode === 'subscribe' && challenge && token === env.VERIFY_TOKEN) {
        return Response.json({ 'hub.challenge': challenge });
      }
      return new Response('ok');
    }

    // 2. Events: Strava POSTs JSON and expects a 200 within 2 seconds.
    if (request.method === 'POST') {
      let event;
      try { event = await request.json(); } catch { return new Response('bad json', { status: 400 }); }
      const mine = !env.ATHLETE_ID || String(event.owner_id) === String(env.ATHLETE_ID);
      if (event.object_type === 'activity' && mine) {
        ctx.waitUntil(triggerBuild(env, event));
      }
      return new Response('ok');
    }

    return new Response('method not allowed', { status: 405 });
  },
};

async function triggerBuild(env, event) {
  const res = await fetch(
    `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/${env.WORKFLOW_FILE}/dispatches`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'strava-dashboard-webhook',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ ref: 'main' }),
    },
  );
  console.log(`activity ${event.object_id} ${event.aspect_type} -> GitHub ${res.status}`);
  if (!res.ok) console.log(await res.text());
}
