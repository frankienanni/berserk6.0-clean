const { json, requireAppAuth, supabaseEnv, sbHeaders } = require("./lib/_lib");

const TABLE = "bm5_kv"; // Kept intentionally for backward compatibility with Berserk 5.x data.
const MAX_VALUE_BYTES = 900_000;

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" }, { Allow: "POST" });
  const auth = requireAppAuth(event); if (!auth.ok) return auth.response;

  let body; try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "Invalid JSON body" }); }
  const op = String(body.op || ""); const key = body.key == null ? "" : String(body.key); const prefix = body.prefix == null ? "" : String(body.prefix);
  if (key.length > 300 || prefix.length > 300) return json(400, { error: "Key/prefix too long" });

  let sb; try { sb = supabaseEnv(); } catch (e) { return json(500, { error: e.message }); }
  const headers = sbHeaders(sb.key, { "content-type": "application/json" });

  try {
    if (op === "get") {
      if (!key) return json(400, { error: "Missing key" });
      const r = await fetch(`${sb.url}/rest/v1/${TABLE}?key=eq.${encodeURIComponent(key)}&select=key,value`, { headers });
      const data = await r.json().catch(() => null);
      if (!r.ok) return json(502, { error: data?.message || `Supabase read failed (${r.status})` });
      return json(200, { result: data?.[0] || null });
    }
    if (op === "set") {
      if (!key) return json(400, { error: "Missing key" });
      const value = typeof body.value === "string" ? body.value : JSON.stringify(body.value);
      if (Buffer.byteLength(value, "utf8") > MAX_VALUE_BYTES) return json(413, { error: "Storage value too large. Images must be stored in Supabase Storage, not bm5_kv." });
      const r = await fetch(`${sb.url}/rest/v1/${TABLE}?on_conflict=key`, {
        method: "POST", headers: { ...headers, Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify([{ key, value, updated_at: new Date().toISOString() }]),
      });
      const data = await r.json().catch(() => null);
      if (!r.ok) return json(502, { error: data?.message || `Supabase write failed (${r.status})` });
      if (!Array.isArray(data) || !data.length) return json(502, { error: "Supabase did not confirm the write." });
      return json(200, { result: { key, value } });
    }
    if (op === "delete") {
      if (!key) return json(400, { error: "Missing key" });
      const r = await fetch(`${sb.url}/rest/v1/${TABLE}?key=eq.${encodeURIComponent(key)}`, { method: "DELETE", headers });
      if (!r.ok) return json(502, { error: `Supabase delete failed (${r.status})` });
      return json(200, { result: { key, deleted: true } });
    }
    if (op === "list") {
      const url = prefix ? `${sb.url}/rest/v1/${TABLE}?key=like.${encodeURIComponent(prefix + "*")}&select=key&order=key.asc` : `${sb.url}/rest/v1/${TABLE}?select=key&order=key.asc`;
      const r = await fetch(url, { headers }); const data = await r.json().catch(() => null);
      if (!r.ok) return json(502, { error: data?.message || `Supabase list failed (${r.status})` });
      return json(200, { result: { keys: (data || []).map((x) => x.key) } });
    }
    return json(400, { error: "Unknown storage operation" });
  } catch (e) { return json(500, { error: e.message || String(e) }); }
};
