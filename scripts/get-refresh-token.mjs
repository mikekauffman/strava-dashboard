// One-time helper: swaps the code from Strava's authorize page for a refresh token.
// Usage: node scripts/get-refresh-token.mjs <client_id> <client_secret> <code>
const [clientId, clientSecret, code] = process.argv.slice(2);
if (!clientId || !clientSecret || !code) {
  console.log('Usage: node scripts/get-refresh-token.mjs <client_id> <client_secret> <code>\n');
  console.log('Get the code by opening this URL, approving, and copying "code=..." from the address bar of the page it redirects to:');
  console.log(`https://www.strava.com/oauth/authorize?client_id=${clientId || '<client_id>'}&response_type=code&redirect_uri=http://localhost&approval_prompt=force&scope=read,activity:read,profile:read_all`);
  process.exit(1);
}
const res = await fetch('https://www.strava.com/oauth/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, grant_type: 'authorization_code' }),
});
const body = await res.json();
if (!res.ok) { console.error('Strava said:', body); process.exit(1); }
console.log('Scopes granted:', body.scope ?? '(see Strava)');
console.log('\nSTRAVA_REFRESH_TOKEN =', body.refresh_token);
