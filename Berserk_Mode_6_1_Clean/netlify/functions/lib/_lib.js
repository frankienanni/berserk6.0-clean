const crypto = require("crypto");

function json(statusCode, payload, extraHeaders = {}) {
  return {
    statusCode,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extraHeaders },
    body: JSON.stringify(payload),
  };
}

function bearer(event) {
  return String(event.headers?.authorization || event.headers?.Authorization || "").replace(/^Bearer\s+/i, "").trim();
}

function safeEqual(a, b) {
  const aa = Buffer.from(String(a || ""));
  const bb = Buffer.from(String(b || ""));
  return aa.length === bb.length && aa.length > 0 && crypto.timingSafeEqual(aa, bb);
}

function requireAppAuth(event) {
  const expected = String(process.env.APP_ACCESS_TOKEN || "").trim();
  if (!expected) return { ok: false, response: json(500, { error: "APP_ACCESS_TOKEN is not configured in Netlify." }) };
  const provided = bearer(event);
  if (!safeEqual(provided, expected)) return { ok: false, response: json(401, { error: "Unauthorized" }) };
  return { ok: true };
}

function supabaseEnv() {
  const url = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
  const key = String(process.env.SUPABASE_SERVICE_KEY || "");
  if (!url || !key) throw new Error("SUPABASE_URL or SUPABASE_SERVICE_KEY is not configured.");
  return { url, key };
}

function sbHeaders(key, extra = {}) {
  return { apikey: key, Authorization: `Bearer ${key}`, ...extra };
}

module.exports = { json, bearer, safeEqual, requireAppAuth, supabaseEnv, sbHeaders };
