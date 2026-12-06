# AL SAFA Studio Pro

Production domain: https://alsafa.online/. Source: rrtn. Existing static GitHub Pages architecture; Supabase Auth, database and Storage; ElevenLabs text assistant retained.

Review branch: safa-studio-pro-review. Backup source branch: backup-before-studio-pro. Do not merge until preview and QA have been reviewed. No credentials belong in the repository; the browser uses only the Supabase publishable key. Dashboard: /admin/; not linked from public navigation. Admin RLS, not path secrecy, enforces authorization.

Public routes: /, /work/, /videos/, /project/?id=<published UUID>, /blog/, /services.html. CMS supports bilingual content, featured work, project ordering, drafts, media uploads and library, contact and brand settings, assigned roles and real database counts. The existing owner account is preserved. Auth accounts are created in Supabase Auth; roles are assigned by the owner. Public media URLs are public even if the record is a draft; never upload private client material to site-media. Public listing is restricted to CMS staff. Video files are not transcoded; image uploads are converted to WebP when smaller, up to 2400px.

The original logo SVG is white and #F5B900; the site uses true black/white modes, system preference and saved override. Existing Pexels illustrations are explicitly not portfolio work (https://www.pexels.com/license/); only published company CMS projects appear in the work gallery. Portfolio image files are stored in Supabase Storage. Existing third-party illustration links have not been localized.

QA: qa/smoke.mjs uses isolated browser mock data (no writes to live Supabase). No production publication from this review branch. Use the read-only security checks and a real owner session before production promotion. Live traffic analytics are not configured.
