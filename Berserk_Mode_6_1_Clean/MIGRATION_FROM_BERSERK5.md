# Migrating from Berserk 5.x to Berserk 6.1

Berserk 6.1 intentionally keeps the `bm5_kv` table and `berserk:*` key namespace. This allows you to point the new deployment at the same Supabase project without destroying the existing data.

## Safest migration order

1. In the old app, create/download the most recent JSON backup you can obtain.
2. In Supabase, inspect `Table Editor → bm5_kv` and confirm rows exist before changing anything.
3. Do not delete the old Netlify site until the new site is validated.
4. Deploy Berserk 6.1 as a **new Netlify site** first.
5. Configure it against the same Supabase project if you want to reuse the existing rows.
6. Run Berserk 6.1 Settings → System health.
7. Confirm a known historical day loads.
8. Make one harmless test edit, reload, and confirm it persists.
9. Test a two-image batch upload. The new image files should appear in Supabase Storage → `berserk-images`.
10. Configure and manually test GitHub push only after storage is healthy.
11. Download a new Berserk 6.1 backup.
12. Only then decide whether to retire the old deployment.

## Legacy browser data

If an older standalone Berserk version stored data in `localStorage` under `bm5_...` keys, open Berserk 6.1 on the **same browser + same origin where those keys still exist** and use:

Settings → Backup & restore → **Recover old browser data**

The button reports how many `bm5_` keys it can see. It converts the prefix back to normal `berserk:*` keys and saves them using the new local-first/Supabase path.

Browser localStorage is origin-specific. If the old data belonged to a different Netlify hostname, the new hostname cannot read it directly; use the old site's recovery/export page or a JSON backup instead.

## Old image-heavy records

Old records that already contain base64 `photo` fields can still be read as JSON, but new uploads are deliberately stored in Supabase Storage instead. This prevents future day records from growing dramatically.

This clean build does not automatically delete old embedded photos. Keep the backup until you have verified all important historical information.

## Push secrets

Berserk 6.1 separates:

- `APP_ACCESS_TOKEN`: browser → protected app functions.
- `PUSH_SECRET`: GitHub Actions → push-send function.

Do not reuse the Supabase service-role key for either purpose.
