# Berserk Mode 6.1 — Clean Build

A clean, private, mobile-first rebuild of Berserk Mode designed for **GitHub + Netlify + Supabase**. This version keeps the existing `berserk:*` key names and the existing `bm5_kv` table so old Berserk 5.x data can be imported or reused without rewriting every record.

The main goals of this rebuild are reliability, recoverability, fast startup, safer data handling, simpler deployment and proper multi-image support.

## What is fixed / changed

- **Local-first data writes.** Every change is cached on the device immediately. If Supabase/Netlify is temporarily unavailable, the write is queued locally and retried later. A temporary `/api/storage` failure therefore does not automatically mean lost training data.
- **Supabase remains the durable source of truth.** Data synchronises to the existing `bm5_kv` table.
- **Images no longer belong inside the KV JSON.** Progress photos, meal photos and screenshots go into a **private Supabase Storage bucket**. The daily record stores only image metadata/path references, preventing giant rows and storage-function failures.
- **Multi-image picker.** The Media tab accepts multiple photos/screenshots in one selection with `multiple` + `accept="image/*"`.
- **Share from other apps on supported installed Android PWAs.** The web manifest declares Berserk as a Web Share Target. When supported by the browser/OS, Share → Berserk can hand one or more images to the installed app. Normal Photos/Files selection remains available on all supported browsers.
- **Private API access token.** `/api/storage`, `/api/analyze`, `/api/image-upload`, `/api/image-url` and `/api/health` require `APP_ACCESS_TOKEN`. The token is entered at runtime and stored only in `sessionStorage`, not built into public JavaScript.
- **Push endpoint uses a separate `PUSH_SECRET`.** GitHub Actions calls the Netlify function directly at `/.netlify/functions/push-send`, removing redirect ambiguity.
- **DST-safe Malta daily push.** GitHub runs at both 18:00 and 19:00 UTC. The function sends only when `Europe/Malta` local time is 20:00. Manual workflow runs use `?force=1` for testing.
- **Health check.** Settings → Run connection test verifies required environment variables, the `bm5_kv` table and the image bucket without exposing secret values.
- **Full JSON backup/restore.** Settings can export every `berserk:*` key and restore old/new backup objects.
- **PWA/offline shell.** The service worker caches the basic shell and handles push/share-target events.

---

# 1. Prerequisites

You need:

1. A GitHub account.
2. A Netlify account connected to GitHub.
3. A Supabase project.
4. Node.js 20+ on your computer only if you want to test locally. Netlify itself will use Node 20.
5. Optional: an Anthropic API key if you want screenshot/photo AI extraction.

Do **not** place Supabase service-role keys, Anthropic keys, VAPID private keys or app secrets inside GitHub source files.

---

# 2. Create / prepare Supabase

Open your Supabase project.

## 2.1 Run the SQL setup

Go to:

**Supabase → SQL Editor → New query**

Copy the complete contents of:

`supabase/setup.sql`

Run it once.

It creates/ensures:

- table `public.bm5_kv`
- private storage bucket `berserk-images`

The KV table deliberately uses the same schema as Berserk 5.x:

```sql
create table public.bm5_kv (
  key text primary key,
  value text not null,
  updated_at timestamptz default now()
);
```

If `bm5_kv` already contains your old data, **do not delete or recreate the table manually**. `CREATE TABLE IF NOT EXISTS` preserves existing rows.

## 2.2 Get the Supabase values for Netlify

Go to your Supabase project settings and obtain:

- Project URL → used as `SUPABASE_URL`
- Service-role key → used as `SUPABASE_SERVICE_KEY`

The service-role key is highly privileged. It belongs **only in Netlify Environment Variables**, never in frontend code and never in GitHub source.

---

# 3. Create the GitHub repository

Create a new repository, for example:

`berserk-mode-6-clean`

Upload/push **all files and folders in this project**, keeping the structure exactly as supplied.

Important root structure:

```text
berserk-mode-6-clean/
├── .github/
│   └── workflows/
│       └── daily-push.yml
├── netlify/
│   └── functions/
├── public/
├── scripts/
├── src/
├── supabase/
├── index.html
├── netlify.toml
├── package.json
└── README.md
```

`netlify.toml` must remain in the repository root.

---

# 4. Optional local validation before Netlify

From the repository directory:

```bash
npm install
npm run check
npm run build
```

Expected build output is the `dist/` folder.

To preview locally:

```bash
npm run dev
```

Netlify Functions will not behave exactly like production under plain Vite. Use `netlify dev` if you have the Netlify CLI and want to test serverless functions locally.

---

# 5. Create the Netlify site

In Netlify:

1. **Add new project / Import an existing project**.
2. Choose GitHub.
3. Select the new Berserk repository.
4. Netlify should read `netlify.toml` automatically.
5. Confirm:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Functions directory: `netlify/functions`
   - Node version: `20`
6. Base directory should normally be **blank** because `package.json` and `netlify.toml` are in the repository root.

Do not manually set a different Functions directory in the Netlify UI unless you intentionally override the repository config.

---

# 6. Create the Netlify environment variables

Open:

**Netlify → Project configuration → Environment variables**

Create the following variables.

## Required for core storage

### `SUPABASE_URL`
Your Supabase project URL, e.g.:

```text
https://xxxxxxxx.supabase.co
```

### `SUPABASE_SERVICE_KEY`
Your Supabase **service-role** key.

### `APP_ACCESS_TOKEN`
Create a long random private token. Example format only:

```text
berserk-app-8f4f...long-random-value...
```

Do not use the example literally.

This is the password the web app requests when it first calls a protected function in a browser session.

## Required for image storage

### `SUPABASE_IMAGE_BUCKET`

```text
berserk-images
```

This matches `supabase/setup.sql`.

## Optional AI image/screenshot analysis

### `ANTHROPIC_API_KEY`
Your Anthropic API key.

If it is absent, normal image upload still works; only **Analyse batch with AI** fails.

## Required for push notifications

### `VAPID_PUBLIC_KEY`
### `VAPID_PRIVATE_KEY`

Generate a pair locally after `npm install`:

```bash
npx web-push generate-vapid-keys
```

Copy the public and private values into the matching Netlify variables.

### `VAPID_SUBJECT`
Use a valid contact URI, normally:

```text
mailto:your-email@example.com
```

### `PUSH_SECRET`
Generate a second long random secret used **only** by the scheduled GitHub push trigger.

### `APP_TIMEZONE`

```text
Europe/Malta
```

After adding/changing environment variables, trigger a **fresh production deploy** in Netlify.

---

# 7. First production verification

After Netlify publishes successfully, open your live site.

The first protected request will prompt:

> Enter your private Berserk access token

Enter the **exact value of `APP_ACCESS_TOKEN`** from Netlify.

Then go to:

**Settings → Run connection test**

A healthy result should resemble:

```json
{
  "ok": true,
  "supabaseTable": { "ok": true, "status": 200 },
  "imageBucket": { "name": "berserk-images", "ok": true, "status": 200 }
}
```

The `env` object reports only true/false; it never returns secret values.

If `supabaseTable.ok` is false, verify the project URL, service-role key and `bm5_kv` table.

If `imageBucket.ok` is false, rerun `supabase/setup.sql` and verify `SUPABASE_IMAGE_BUCKET=berserk-images`.

---

# 8. Restore existing Berserk data

There are two safe routes.

## Route A — existing `bm5_kv` table

If the new Netlify site points to the same Supabase project and the same existing `bm5_kv` table, old `berserk:*` data remains available automatically.

This rebuild intentionally keeps those key names for compatibility.

## Route B — JSON backup

Open:

**Settings → Backup & restore → Restore JSON**

Supported backup shapes:

```json
{
  "berserk:currentProgram": { ... },
  "berserk:daily:2026-08-25": { ... }
}
```

or the new wrapper format:

```json
{
  "version": "6.1.0",
  "exportedAt": "...",
  "data": {
    "berserk:currentProgram": { ... }
  }
}
```

Only keys beginning with `berserk:` are imported.

Before major migrations, always download a fresh backup first.

---

# 9. Multi-photo and screenshot workflow

Open the **Media** tab.

Choose an image type:

- Third-party screenshot / fitness app
- Progress photo
- Meal / nutrition photo

Then press the file picker and select **one or multiple images**.

On mobile, the operating system may offer Photos, Gallery, Files, Drive or other installed providers depending on the browser/device.

Berserk compresses each selected image in the browser before uploading it, then uploads the images individually to the private `berserk-images` bucket. The KV daily record stores only paths and metadata.

The maximum batch in this build is 12 images and each compressed upload must remain below the server limit.

## Sharing directly from another app

The PWA manifest includes a Web Share Target. On platforms that support file share targets for installed PWAs—most notably compatible Android/Chromium combinations—install Berserk to the device, then in a third-party app try:

**Share → Berserk**

Shared images are placed in an IndexedDB inbox by the service worker and displayed in the Media tab ready for upload.

Important: Web Share Target support varies by OS/browser. On unsupported devices, use the normal multi-file picker; this is the reliable cross-platform path.

---

# 10. AI analysis of multiple screenshots

In the Media tab, after selecting images, press:

**Analyse batch with AI**

Berserk sends compressed image data through the protected Netlify `analyze` function; the Anthropic API key never reaches the browser.

Current modes:

- meal image extraction
- progress-photo descriptive tracking
- third-party fitness screenshot extraction

If `ANTHROPIC_API_KEY` is missing or invalid, uploads and normal tracking still continue to work.

---

# 11. Enable push notifications in the app

After the VAPID variables are configured and the latest Netlify deploy is live:

1. Open Berserk in the browser/PWA.
2. Go to **Settings → Push notifications**.
3. Press **Enable / refresh push subscription**.
4. Allow notifications when the browser asks.
5. Berserk stores the subscription under:

```text
berserk:pushSubscription
```

in `bm5_kv`.

---

# 12. Configure GitHub Actions daily push

In the GitHub repository open:

**Settings → Secrets and variables → Actions → Repository secrets**

Create exactly these two repository secrets:

## `SITE_URL`
Use only the production origin, for example:

```text
https://your-berserk-site.netlify.app
```

Do not append `/api/push-send`.

## `PUSH_SECRET`
Paste the **exact same raw value** stored in Netlify as `PUSH_SECRET`.

Do not add `Bearer`, quotes or labels. The workflow adds the Bearer prefix itself.

The supplied workflow calls:

```text
https://YOUR-SITE/.netlify/functions/push-send
```

directly, avoiding the previous `/api/*` redirect ambiguity.

## Test it immediately

Open:

**GitHub → Actions → Berserk daily push → Run workflow**

A manual `workflow_dispatch` run adds `?force=1`, so it can send a test regardless of the current Malta hour.

A successful job should return JSON similar to:

```json
{
  "ok": true,
  "sent": true,
  "message": "..."
}
```

If there is no browser subscription yet, it returns HTTP 200 with `sent:false`, not a fake 500.

## Malta daylight-saving handling

The workflow runs at both:

```text
18:00 UTC
19:00 UTC
```

The Netlify function calculates the current `Europe/Malta` hour and only sends when local hour is exactly 20. This prevents the notification from shifting by one hour when Malta changes between CET and CEST.

---

# 13. Understanding the local-first storage behaviour

Every app write follows this order:

1. update the React UI immediately;
2. store the value in browser `localStorage` cache;
3. attempt to write the same value to Supabase through `/api/storage`;
4. if the remote write fails, add it to a local retry queue;
5. retry queued writes when the browser comes online or when you press **Sync queued writes**.

The header can show:

- `saved` — Supabase confirmed the write;
- `queued` — the device has a local copy but Supabase did not confirm yet;
- `N queued` — there are pending writes to synchronise.

This architecture is specifically intended to prevent a temporary server error from making the app unusable or silently discarding a workout log.

A browser cache is **not** a substitute for backups. Use both Supabase and the downloadable JSON backup.

---

# 14. Why images use Supabase Storage instead of `bm5_kv`

Base64 images dramatically increase JSON size. Putting multiple screenshots inside a single `value text` field can cause large requests, slow startup, function limits and repeated 500 errors.

Berserk 6.1 stores the actual image binary in:

```text
Supabase Storage → berserk-images
```

and writes a small object into the day record, such as:

```json
{
  "path": "2026-08-26/thirdparty/....jpg",
  "name": "Screenshot_....jpg",
  "kind": "thirdparty",
  "uploadedAt": "..."
}
```

The private image is displayed via a short-lived signed URL requested from `/api/image-url`.

---

# 15. Security model

The frontend contains no Supabase service-role key and no Anthropic key.

Protected browser functions require `APP_ACCESS_TOKEN`.

The scheduled push function requires the separate `PUSH_SECRET`.

The Supabase image bucket is private.

The `bm5_kv` table has RLS enabled and direct anon/authenticated table privileges revoked. Netlify uses the service role server-side.

For a single-user personal application this is materially safer than putting a service-role key in Vite environment variables or browser JavaScript.

If this application becomes multi-user in the future, replace the shared `APP_ACCESS_TOKEN` with proper Supabase Auth/user-specific RLS rather than extending the shared-token model.

---

# 16. Troubleshooting

## `/api/storage` returns 401

The browser token does not equal Netlify `APP_ACCESS_TOKEN`.

Close/reopen the tab or clear the Berserk session token, then enter the correct value when prompted.

## `/api/storage` returns 502

This build intentionally returns 502 when the Netlify function is alive but Supabase rejects/fails the operation. Run Settings → connection test and inspect the Supabase table status.

## `/api/storage` returns 500

Look at the JSON response body and Netlify Function logs. A 500 indicates an internal/configuration failure rather than a normal Supabase REST rejection.

## Images fail to upload

Verify:

- `SUPABASE_IMAGE_BUCKET=berserk-images`
- `supabase/setup.sql` ran successfully
- `SUPABASE_SERVICE_KEY` is the service-role key
- image is a supported JPEG/PNG/WebP and remains within limits after compression

## GitHub push returns 401

Verify GitHub repository secret `PUSH_SECRET` and Netlify `PUSH_SECRET` are exactly identical. The workflow now calls the direct function URL, so a 401 is an authentication mismatch rather than a SPA redirect.

## Push returns 200 but no notification appears

Read the JSON body. `sent:false` usually means no valid saved push subscription. Re-enable notifications from Settings.

## App shows queued writes

Your data is already in the local device cache, but remote confirmation failed. Run the health check, fix the remote issue and press Sync queued writes.

---

# 17. Deployment update workflow

For future changes:

1. edit files in GitHub or locally;
2. commit/push to the production branch;
3. Netlify automatically builds and deploys;
4. wait for **Published** status;
5. open Settings → Run connection test after backend/config changes;
6. create a JSON backup before any storage schema migration.

Do not edit the production `dist/` output manually. Always edit `src/`, `public/`, `netlify/functions/` or configuration sources and let Vite/Netlify build the deploy.

---

# 18. Recommended first-run checklist

- [ ] Run `supabase/setup.sql`.
- [ ] Confirm old `bm5_kv` rows are still present if reusing the old project.
- [ ] Push the complete project to GitHub.
- [ ] Import the repository into Netlify.
- [ ] Confirm Netlify base directory is blank.
- [ ] Add `SUPABASE_URL`.
- [ ] Add `SUPABASE_SERVICE_KEY`.
- [ ] Add a new `APP_ACCESS_TOKEN`.
- [ ] Add `SUPABASE_IMAGE_BUCKET=berserk-images`.
- [ ] Add `ANTHROPIC_API_KEY` if AI extraction is required.
- [ ] Generate/add VAPID public/private keys.
- [ ] Add `VAPID_SUBJECT`.
- [ ] Add a new `PUSH_SECRET` in Netlify.
- [ ] Trigger a fresh Netlify production deploy.
- [ ] Open Berserk and enter `APP_ACCESS_TOKEN` when asked.
- [ ] Run Settings → connection test and require `ok:true`.
- [ ] Restore an old JSON backup only if necessary.
- [ ] Test a normal daily metric save and reload the page.
- [ ] Test two or more image uploads in one batch.
- [ ] Enable/refresh browser push notifications.
- [ ] Add GitHub `SITE_URL` repository secret.
- [ ] Add the exact same `PUSH_SECRET` to GitHub repository secrets.
- [ ] Manually run the GitHub Actions workflow and require a green job.
- [ ] Download a fresh full JSON backup after validation.

---

## Version note

This is a clean rebuild, not a claim that any web application can be made literally incapable of future failure. The architecture is designed so that the known failure modes from the previous version are isolated, diagnosable and less likely to cause data loss: local-first writes, explicit health checks, private object storage for images, direct push-function calls and documented secret separation.
