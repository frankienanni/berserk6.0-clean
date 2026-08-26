const path = require("path");
const crypto = require("crypto");
const { json, requireAppAuth, supabaseEnv, sbHeaders } = require("./lib/_lib");

function cleanPart(s, fallback) {
  const v = String(s || fallback || "").toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return v.slice(0, 80) || fallback;
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });
  const auth = requireAppAuth(event); if (!auth.ok) return auth.response;
  let body; try { body = JSON.parse(event.body || "{}"); } catch { return json(400, { error: "Invalid JSON body" }); }
  const match = String(body.dataUrl || "").match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/s);
  if (!match) return json(400, { error: "Expected a base64 image data URL" });
  const contentType = match[1];
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > 4_500_000) return json(413, { error: "Image must be smaller than 4.5 MB after compression" });
  let sb; try { sb = supabaseEnv(); } catch (e) { return json(500, { error: e.message }); }
  const bucket = process.env.SUPABASE_IMAGE_BUCKET || "berserk-images";
  const kind = cleanPart(body.kind, "image"); const date = cleanPart(body.date, "unknown");
  const ext = contentType.includes("png") ? ".png" : contentType.includes("webp") ? ".webp" : ".jpg";
  const base = cleanPart(path.parse(String(body.name || "image")).name, "image");
  const objectPath = `${date}/${kind}/${Date.now()}-${crypto.randomBytes(5).toString("hex")}-${base}${ext}`;
  try {
    const r = await fetch(`${sb.url}/storage/v1/object/${bucket}/${objectPath}`, {
      method: "POST",
      headers: sbHeaders(sb.key, { "content-type": contentType, "x-upsert": "false" }),
      body: buffer,
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) return json(502, { error: data?.message || data?.error || `Supabase Storage upload failed (${r.status})` });
    return json(200, { path: objectPath, name: body.name || "image", contentType, bytes: buffer.length });
  } catch (e) { return json(500, { error: e.message }); }
};
