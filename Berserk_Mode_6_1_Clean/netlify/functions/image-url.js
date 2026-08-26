const { json, requireAppAuth, supabaseEnv, sbHeaders } = require("./lib/_lib");
exports.handler = async (event) => {
  if (event.httpMethod !== "GET") return json(405, { error: "Method not allowed" });
  const auth = requireAppAuth(event); if (!auth.ok) return auth.response;
  const objectPath = String(event.queryStringParameters?.path || "");
  if (!objectPath || objectPath.includes("..")) return json(400, { error: "Invalid path" });
  let sb; try { sb = supabaseEnv(); } catch (e) { return json(500, { error: e.message }); }
  const bucket = process.env.SUPABASE_IMAGE_BUCKET || "berserk-images";
  try {
    const r = await fetch(`${sb.url}/storage/v1/object/sign/${bucket}/${objectPath}`, {
      method: "POST",
      headers: sbHeaders(sb.key, { "content-type": "application/json" }),
      body: JSON.stringify({ expiresIn: 3600 }),
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) return json(502, { error: data?.message || data?.error || `Could not sign image URL (${r.status})` });
    let signed = data?.signedURL || data?.signedUrl || data?.signedURL;
    if (!signed) return json(502, { error: "Supabase returned no signed URL" });
    if (signed.startsWith("/")) signed = sb.url + "/storage/v1" + signed;
    return json(200, { url: signed, expiresIn: 3600 });
  } catch (e) { return json(500, { error: e.message }); }
};
