import fs from "node:fs";
import path from "node:path";

const required = [
  "package.json", "netlify.toml", "index.html", "src/App.jsx", "src/main.jsx",
  "netlify/functions/storage.js", "netlify/functions/health.js", "netlify/functions/config.js",
  "netlify/functions/image-upload.js", "netlify/functions/image-url.js", "netlify/functions/push-send.js",
  "public/sw.js", "public/manifest.webmanifest", "supabase/setup.sql", ".github/workflows/daily-push.yml"
];
let bad = false;
for (const f of required) {
  if (!fs.existsSync(path.resolve(f))) { console.error(`MISSING: ${f}`); bad = true; }
  else console.log(`OK: ${f}`);
}
if (bad) process.exit(1);
console.log("\nProject structure OK.");
