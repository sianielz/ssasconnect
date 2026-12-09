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

### Setup (about 10 minutes, one time)
1. Create a project at supabase.com (any region; Singapore is closest, Paris also works).
2. **SQL Editor → paste all of [`supabase/setup.sql`](supabase/setup.sql) → Run.** One paste sets up everything (tables, security rules, voting, image buckets, admin tools). It is rebuilt from `supabase/migrations/` with `node supabase/build-setup.mjs`.
3. **Authentication → Providers → Email.** For an easy start turn **Confirm email OFF** (people can sign up and use the site immediately). For public launch keep it ON and add your own SMTP under Authentication → SMTP Settings; Supabase's built-in email is heavily rate-limited. Also set **Authentication → URL Configuration → Site URL** to the deployed website address.
4. **Project Settings → API:** put the *Project URL* and the *anon/publishable* key in `dist/cc/config.js` (never the service_role key).
5. Deploy `dist`. Then everything else happens **on the website**:
   - Anyone creates an account and artist profile at `/studio.html` (sign up, profile, submit artwork, see review status).
   - **You become admin from the site:** open `/admin.html`, sign in, and click **Become the first admin**. Do this yourself before sharing the link; the button disappears once an admin exists.
   - Add or remove other admins in `/admin.html → Admins` (by username). Approve artwork, create competitions and publish results from the same page.

### Community (comments, likes, chat)
- **Likes and comments** on every approved artwork (`/artwork.html`): one like per member, comments with one level of replies, delete your own, report anyone's. Counts show on the gallery cards; who liked stays private.
- **Chat rooms** (`/community.html`): Community Lounge, Feedback Corner and a read-only Announcements room. Signed-in members only (read and write), realtime with a polling fallback. **There are no private/direct messages**, on purpose: the platform welcomes artists of any age.
- **Safety**: rate limits on comments (4 s apart, 30/hour) and chat (1.5 s apart, 20/minute), mute/ban by username (1 h, 24 h, 7 d or permanent), reports on comments and messages, admin hide/delete. Admins handle everything in `/admin.html -> Community`.
- Database: `supabase/migrations/0004_community.sql` (included in `supabase/setup.sql`). If your project already has 0001-0003, run only `0004` in the SQL Editor. To get instant chat, check Database -> Replication that `cc_chat_messages` is in the `supabase_realtime` publication (the migration adds it automatically when that publication exists).
- Before the first Art of the Week is chosen, the 3D easel shows the newest approved artwork labelled "Featured artwork".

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
