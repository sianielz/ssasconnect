// Public client settings for SSAS Creative Canvas.
// The Supabase anon key is designed to be public: access is enforced by the
// row-level security policies in supabase/migrations, not by hiding this key.
// Never put the service_role key here.
export const SUPABASE_URL = '';       // e.g. https://abcdxyz.supabase.co
export const SUPABASE_ANON_KEY = '';  // Project settings → API → anon public
export const TIMEZONE = 'Asia/Jakarta'; // Website timezone used for every date shown
