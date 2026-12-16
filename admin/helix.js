// App-only Helix access. Never persist or return credentials to site code.
let app, acquiring;
async function acquire(env, t) {
  const response = await fetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.TWITCH_CLIENT_ID,
      client_secret: env.TWITCH_CLIENT_SECRET,
      grant_type: 'client_credentials',
    }),
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw Error('TWITCH');
  const result = await response.json();
  if (typeof result.access_token !== 'string' || !result.access_token || !(result.expires_in > 60))
    throw Error('TWITCH');
  return {
    client: env.TWITCH_CLIENT_ID,
    value: result.access_token,
    until: t + Math.min(3500, result.expires_in - 60),
  };
}
async function appToken(env, t) {
  const client = env.TWITCH_CLIENT_ID;
  if (!client || !env.TWITCH_CLIENT_SECRET) throw Error('TWITCH');
  if (app?.client === client && app.until > t) return app;
  if (acquiring?.client === client) return acquiring.promise;
  const task = { client, promise: acquire(env, t) };
  acquiring = task;
  try {
    app = await task.promise;
    return app;
  } finally {
    if (acquiring === task) acquiring = null;
  }
}
export async function helix(env, t, route, params) {
  const key = await appToken(env, t);
  const r = await fetch(
    'https://api.twitch.tv/helix/' + route + '?' + new URLSearchParams(params),
    {
      headers: { Authorization: 'Bearer ' + key.value, 'Client-Id': key.client },
      redirect: 'manual',
      signal: AbortSignal.timeout(4500),
    },
  );
  if (r.status === 401 && app === key) app = null;
  if (!r.ok) throw Error('TWITCH');
  const { data } = await r.json();
  if (!Array.isArray(data)) throw Error('TWITCH');
  return data;
}
