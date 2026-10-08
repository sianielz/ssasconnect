# Selasar — Art in motion

Independent frontend design concept for Selasar Sunaryo Art Space. Buildless HTML/CSS/ES modules; serve `dist` over HTTP. The original site is https://selasarsunaryo.org.

## Features
- Original interactive Three.js sculpture using closed Catmull–Rom splines, with three material palettes and a global motion pause.
- On-demand Spline runtime demonstration using the example scene published in Spline's runtime documentation. This is not a Selasar artwork or a custom Spline project.
- Live public exhibition/program API, category filtering, details dialog, status based on event dates, and bundled snapshot fallback dated 8 October 2026.
- Official photography, responsive layout, reduced-motion preference support, keyboard focus states, native dialogs, and links to official visitor planning.

## Sources
- https://selasarsunaryo.org — hero, about, visit, library, shop photography and official site information.
- https://selasarsunaryo.org/about/history — organization history.
- https://selasarsunaryo.org/visit — visitor hours. The dedicated visit page is used because the general footer's days conflict with that page.
- https://api.selasarsunaryo.org/pamerans and /programs — public feeds, fetched without credentials.
- https://www.npmjs.com/package/@splinetool/runtime — runtime and official demonstration scene.

No forms submit personal data and no bookings/payments are simulated. Visit buttons lead to the original website. The public feed may be restricted by CORS or temporarily unavailable; the UI clearly labels snapshot mode.

The Three.js library and official images are bundled locally. Fonts and the on-demand Spline demo require network access. No Spline account credentials or user-owned `.splinecode` file were supplied.
