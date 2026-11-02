// Settings for the public Selasar Sunaryo website pages.
// Read-only data (exhibitions, programs, search, ticket price, payment methods)
// always comes live from the official public API.
export const API = 'https://api.selasarsunaryo.org';
export const OFFICIAL = 'https://selasarsunaryo.org';

// Form submissions (group/educational visit, library research) create real
// requests in SSAS's system. Keep this false until the SSAS team has agreed to
// receive requests from this site; while false, forms validate and show a clearly
// labelled demo confirmation and send nothing.
export const LIVE_SUBMISSIONS = false;
