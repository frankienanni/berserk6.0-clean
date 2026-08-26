const { json } = require("./lib/_lib");
exports.handler = async (event) => {
  if (event.httpMethod !== "GET") return json(405, { error: "Method not allowed" });
  const key = String(process.env.VAPID_PUBLIC_KEY || "");
  if (!key) return json(500, { error: "VAPID_PUBLIC_KEY is not configured." });
  return json(200, { vapidPublicKey: key });
};
