# Selasar Sunaryo Art Space — website

Static site (HTML/CSS/ES modules, no build step; serve `dist`). It mirrors the structure, copy and features of https://selasarsunaryo.org, with **SSAS Creative Canvas** and an interactive **Playground** as extras.

## Public site (parity with selasarsunaryo.org)
Same routes as the official site, in Indonesian (default) and English (EN/ID toggle in the header). All copy comes from the official site's own locale files (`dist/i18n/id.json`, `en.json`).

| Area | Routes |
| --- | --- |
| Home | `/` |
| Exhibitions & Programs | `/exhibitions-and-programs/`, `/pamerans/`, `/programs/`, detail pages `/pamerans/view/?slug=…`, `/programs/view/?slug=…` (rich content rendered from the CMS blocks) |
| Visit | `/visit/`, `/visit/location/`, `/visit/tips/`, `/visit/plan/`, `/visit/library/` (research request), `/visit/accessibility/` |
| Plan your visit | `/visit/plan/group/`, `/visit/plan/educational/`, `/visit/plan/personal/` (live ticket price + payment methods), `/tickets/check/` |
| Facilities | `/facilities/kopi-selasar/`, `/facilities/shop/`, `/facilities/library/` |
| About | `/about/history/`, `/about/team/` |
| Join | `/join/support/`, `/join/internship/`, `/join/volunteer/`, `/join/host/` |
| Also | header search (⌕ or Ctrl/⌘+K), accessibility widget (text size, contrast), skip link |

Live data (exhibitions, programs, search, ticket price, payment methods, ticket status) is read from the official public API (`https://api.selasarsunaryo.org`). Settings are in `dist/site/config.js`:
- `LIVE_SUBMISSIONS = false` (default): group/educational visit and library-research forms validate exactly like the official ones but **send nothing** and show a clearly labelled demo confirmation. Set it to `true` only after the SSAS team agrees to receive requests from this site (it POSTs to `/public/visit-requests` and `/public/library-requests`). Letter attachments are not uploaded by this site.
- Personal-visit payment is completed on selasarsunaryo.org; this site shows the live price and payment methods, then hands over with a link.

Known differences from the official site: its footer says "Selasa – Senin" for opening days, but its Visit page says Tuesday–Sunday; this site shows Tuesday–Sunday. Internship, Volunteer and Accessibility are "coming soon" pages there too.

## Extras
- **SSAS Creative Canvas** (`/creative-canvas.html`, studio, admin): community gallery, weekly vote, 3D Virtual Easel — see the section below.
- **Playground** (`/playground.html`): the earlier playful concept page (3D sculpture, Spline demo, local reservation demo).

## Playground details
- Playful gradient-led art direction, animated stickers, a surprise-color interaction, and responsive collage-style content cards.
- Original interactive Three.js sculpture using closed Catmull–Rom splines, with three material palettes, shape controls, rotation, speed control, and a global motion pause.
- On-demand Spline runtime demonstration using the example scene published in Spline's runtime documentation. This is not a Selasar artwork or a custom Spline project.
- Live public exhibition/program API, category filtering, details dialogs, status based on event dates, and bundled snapshot fallback.
- An entirely in-site, four-step reservation demo: experience, date/time and guests, contact details, review, local demo confirmation, and a downloadable text summary.
- Official photography, responsive layout, reduced-motion preference support, keyboard focus states, and native dialogs.

## Sources
- https://selasarsunaryo.org — hero, about, visit, library, shop photography and official site information.
- https://selasarsunaryo.org/about/history — organization history.
- https://selasarsunaryo.org/visit — visitor hours. The dedicated visit page is used because the general footer's days conflict with that page.
- https://api.selasarsunaryo.org/pamerans and /programs — public feeds, fetched without credentials.
- https://www.npmjs.com/package/@splinetool/runtime — runtime and official demonstration scene.

The reservation experience is explicitly a local demonstration: it sends no personal data, processes no payment, and does not create a booking with Selasar. The public feed may be restricted by CORS or temporarily unavailable; the UI clearly labels snapshot mode.

The Three.js library and official images are bundled locally. Fonts and the on-demand Spline demo require network access. No Spline account credentials or user-owned `.splinecode` file were supplied.

## SSAS Creative Canvas (community art platform)
Pages: `creative-canvas.html` (gallery, Virtual Easel, voting, winner archive, guidelines), `artwork.html`, `artist.html`, `studio.html` (sign-in, profile, submissions), `admin.html` (moderation + competitions). `dist/vercel.json` enables clean URLs, so `/creative-canvas` works on Vercel.

Backend: Supabase (Auth, Postgres with RLS, Storage). The site stays static; `dist/cc/*.js` talks to Supabase with the public anon key.

### Setup
1. Create a Supabase project. Apply `supabase/migrations/0001_creative_canvas.sql` then `0002_artwork_format.sql`, in order (SQL editor or `supabase db push`). It is additive: it creates `cc_*` tables, functions, policies and the `cc-artworks` (private) / `cc-avatars` (public) buckets.
2. Put the project URL and **anon** key in `dist/cc/config.js`. Never use the service_role key there. Set the timezone there too (default `Asia/Jakarta`).
3. Auth → URL configuration: add the deployed site URL. Keep "Confirm email" on; voting requires a verified email.
4. Make yourself an admin (SQL editor, after signing up once): `insert into public.cc_admins (user_id) select id from auth.users where email = 'you@example.com';`
5. Deploy `dist` as before.

### How it works
- Artwork states: draft → pending → approved / rejected / changes_requested (→ resubmit); approved can be unpublished and republished. Artists cannot change status; only `cc_submit_artwork` and admin-only `cc_moderate_artwork` can, and every change is logged with a timestamp and reason.
- Competitions: draft → scheduled → voting open → voting closed → results published. A scheduled competition opens at its start time and closes at its end time automatically (the server computes `effective_status`). Entries lock once voting starts.
- Voting: `cc_cast_vote` requires sign-in and a verified email, an open window, an eligible approved entry, and not your own work. `UNIQUE (competition_id, voter_id)` blocks duplicates. Totals are never exposed publicly and are hidden from admins until voting closes.
- Tie-break (set per competition): `earliest_entry` = the artwork added to the competition first wins; `admin_choice` = the admin picks among tied artworks when publishing, and if none is picked it falls back to `earliest_entry`. The outcome is recorded in `tie_note`.
- Virtual Easel: a real 3D scene (Three.js r170, already bundled with the site) in `dist/cc/easel3d.js`. The artwork is a texture on a framed canvas, drag or arrow keys rotate it, "Flat view" shows the undistorted 2D version, and it falls back to the CSS easel when WebGL is unavailable. Idle sway is disabled under reduced-motion.
- Canvas format: artists choose Portrait 3:4, Tall 2:3, Landscape 4:3, Wide 16:9 or Square 1:1 when submitting (pre-selected from the photo's shape). The easel shows that canvas shape and the photo is fitted inside it whole, never cropped or stretched.
- Images: validated by signature, re-encoded client-side (max 2400px, EXIF removed), 5 MB / JPEG-PNG-WebP limit enforced by the bucket. Originals are private; approved works are served through signed URLs.
- Abuse prevention without extra personal data: verified email, one vote per account, no self-votes, unique open report per user/artwork/kind.

### Tests
`cd supabase/tests && npm install && npm test` applies the migration to an in-memory Postgres (PGlite) with Supabase stubs and checks RLS, moderation, deadlines, duplicate votes, tie-break and storage policies.
