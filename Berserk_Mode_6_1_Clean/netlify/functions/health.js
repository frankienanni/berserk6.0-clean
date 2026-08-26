const { json, requireAppAuth, supabaseEnv, sbHeaders } = require("./lib/_lib");
exports.handler = async (event) => {
  if (event.httpMethod !== "GET") return json(405, { error: "Method not allowed" });
  const auth = requireAppAuth(event); if (!auth.ok) return auth.response;
  const env = {
    SUPABASE_URL: !!process.env.SUPABASE_URL,
    SUPABASE_SERVICE_KEY: !!process.env.SUPABASE_SERVICE_KEY,
    APP_ACCESS_TOKEN: !!process.env.APP_ACCESS_TOKEN,
    ANTHROPIC_API_KEY: !!process.env.ANTHROPIC_API_KEY,
    VAPID_PUBLIC_KEY: !!process.env.VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: !!process.env.VAPID_PRIVATE_KEY,
    PUSH_SECRET: !!process.env.PUSH_SECRET,
  };
  try {
    const sb = supabaseEnv();
    const r = await fetch(`${sb.url}/rest/v1/bm5_kv?select=key&limit=1`, { headers: sbHeaders(sb.key) });
    const tableOk = r.ok;
    const bucket = process.env.SUPABASE_IMAGE_BUCKET || "berserk-images";
    const br = await fetch(`${sb.url}/storage/v1/bucket/${encodeURIComponent(bucket)}`, { headers: sbHeaders(sb.key) });
    return json(200, { ok: tableOk && br.ok, env, supabaseTable: { ok: tableOk, status: r.status }, imageBucket: { name: bucket, ok: br.ok, status: br.status }, time: new Date().toISOString() });
  } catch (e) { return json(200, { ok: false, env, error: e.message }); }
};
