// Runs the Creative Canvas migration against an in-memory Postgres (PGlite) with
// minimal Supabase stubs, then exercises permissions, moderation and voting.
// Usage: npm install && npm test
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';

const db = new PGlite();
const dir = new URL('../migrations/', import.meta.url);
const migration = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()
  .map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');

const ID = {
  alice: '00000000-0000-0000-0000-00000000000a',
  bob: '00000000-0000-0000-0000-00000000000b',
  carol: '00000000-0000-0000-0000-00000000000c',
  dave: '00000000-0000-0000-0000-00000000000d',
  admin: '00000000-0000-0000-0000-0000000000ad',
};

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid default gen_random_uuid() primary key, bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema auth, storage to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant execute on function storage.foldername(text) to anon, authenticated;
  grant select on auth.users to authenticated;
  grant all on storage.objects to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
`);
for (const [k, v] of Object.entries(ID)) {
  await db.query('insert into auth.users values ($1,$2,$3)', [v, `${k}@example.com`, k === 'dave' ? null : new Date()]);
}
await db.exec(migration);
await db.exec(`grant usage on schema public to anon, authenticated`);
await db.query('insert into public.cc_admins values ($1)', [ID.admin]);

let passed = 0, failed = 0;
async function as(who) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [who ? ID[who] : '']);
  await db.exec(`set role ${who ? 'authenticated' : 'anon'}`);
}
async function su() { await db.exec('reset role'); }
async function ok(name, fn) {
  try { await fn(); passed++; console.log('  ok  ', name); }
  catch (e) { failed++; console.log('  FAIL', name, '\n       ', e.message); }
}
async function denied(name, fn, match) {
  try { await fn(); failed++; console.log('  FAIL', name, '(expected an error)'); }
  catch (e) {
    if (match && !new RegExp(match, 'i').test(e.message)) { failed++; console.log('  FAIL', name, 'wrong error:', e.message); }
    else { passed++; console.log('  ok  ', name, '→', e.message.slice(0, 70)); }
  }
}
const q = (sql, p) => db.query(sql, p).then((r) => r.rows);
const eq = (a, b, msg) => { if (a !== b) throw new Error(`${msg || 'assert'}: got ${a}, expected ${b}`); };

// ---- fixtures: three artists with artworks -------------------------------
await su();
for (const [k, n] of [['alice', 'Alice'], ['bob', 'Bob'], ['carol', 'Carol'], ['dave', 'Dave']]) {
  await as(k);
  await q('insert into cc_artist_profiles (id, username, display_name) values ($1,$2,$3)', [ID[k], k, n]);
}
const art = {};
async function addArt(k, title, status = 'draft') {
  await as(k);
  const r = await q(
    `insert into cc_artworks (artist_id,title,image_path,description,medium,year_created,
       declared_original,accepted_guidelines,consent_display)
     values ($1,$2,$3,'A long enough description.','painting',2024,true,true,true) returning id`,
    [ID[k], title, `${ID[k]}/${title}.webp`]);
  art[title] = r[0].id;
}
console.log('\nProfiles');
await ok('profile username format enforced', async () => {
  await as('alice');
  await denied('bad username', () => q("insert into cc_artist_profiles (id,username,display_name) values (gen_random_uuid(),'Bad Name!','x')"));
});
await ok('profile links must be http(s)', async () => {
  await as('alice');
  await denied('js link', () => q("update cc_artist_profiles set links = array['javascript:alert(1)'] where id = $1", [ID.alice]));
});

console.log('\nSubmission and moderation');
await ok('canvas format: owner can choose one; invalid format rejected', async () => {
  await as('alice');
  const r = await q(`insert into cc_artworks (artist_id,title,image_path,description,medium,year_created,format)
    values ($1,'tall one',$2,'A long enough description.','painting',2024,'tall') returning id, format`, [ID.alice, `${ID.alice}/tall.webp`]);
  eq(r[0].format, 'tall');
  await denied('bad format', () => q(`insert into cc_artworks (artist_id,title,image_path,description,medium,year_created,format)
    values ($1,'bad',$2,'A long enough description.','painting',2024,'circle')`, [ID.alice, `${ID.alice}/bad.webp`]), 'format');
  await q('update cc_artworks set format=$2 where id=$1', [r[0].id, 'square']);
  eq((await q('select format from cc_artworks where id=$1', [r[0].id]))[0].format, 'square');
  await q('delete from cc_artworks where id=$1', [r[0].id]);
});
await ok('format defaults to landscape', async () => {
  await as('alice');
  const r = await q(`insert into cc_artworks (artist_id,title,image_path,description,medium,year_created)
    values ($1,'dflt',$2,'A long enough description.','painting',2024) returning id, format`, [ID.alice, `${ID.alice}/dflt.webp`]);
  eq(r[0].format, 'landscape'); await q('delete from cc_artworks where id=$1', [r[0].id]);
});
await addArt('alice', 'sunrise'); await addArt('bob', 'harbor'); await addArt('carol', 'forest');
await ok('draft is private to anon and other users', async () => {
  await as(null); eq((await q('select * from cc_artworks')).length, 0);
  await as('bob'); eq((await q("select * from cc_artworks where title='sunrise'")).length, 0);
  await as('alice'); eq((await q("select * from cc_artworks where title='sunrise'")).length, 1);
});
await ok('owner cannot self-approve via update (status locked by trigger)', async () => {
  await as('alice');
  await q("update cc_artworks set status='approved', review_note='ok' where id=$1", [art.sunrise]);
  const r = await q('select status, review_note from cc_artworks where id=$1', [art.sunrise]);
  eq(r[0].status, 'draft'); eq(r[0].review_note, null);
});
await ok('insert with status=approved is forced to draft', async () => {
  await as('alice');
  const r = await q(`insert into cc_artworks (artist_id,title,image_path,description,medium,year_created,status)
    values ($1,'sneaky',$2,'A long enough description.','painting',2024,'approved') returning status`,
    [ID.alice, `${ID.alice}/sneaky.webp`]);
  eq(r[0].status, 'draft');
});
await denied('image path outside own folder rejected', async () => {
  await as('alice');
  await q(`insert into cc_artworks (artist_id,title,image_path,description,medium,year_created)
    values ($1,'steal',$2,'A long enough description.','painting',2024)`, [ID.alice, `${ID.bob}/x.webp`]);
});
await denied('cannot submit without consents', async () => {
  await as('alice');
  const r = await q(`insert into cc_artworks (artist_id,title,image_path,description,medium,year_created)
    values ($1,'noconsent',$2,'A long enough description.','painting',2024) returning id`, [ID.alice, `${ID.alice}/nc.webp`]);
  await q('select cc_submit_artwork($1)', [r[0].id]);
}, 'declarations');
for (const [k, t] of [['alice', 'sunrise'], ['bob', 'harbor'], ['carol', 'forest']]) {
  await as(k); await q('select cc_submit_artwork($1)', [art[t]]);
}
await ok('pending is still not public', async () => { await as(null); eq((await q('select * from cc_artworks')).length, 0); });
await denied('regular user cannot moderate', async () => { await as('alice'); await q("select cc_moderate_artwork($1,'approve')", [art.sunrise]); }, 'admin');
await denied('anon cannot call rpc', async () => { await as(null); await q("select cc_moderate_artwork($1,'approve')", [art.sunrise]); });
await denied('reject requires a reason', async () => { await as('admin'); await q("select cc_moderate_artwork($1,'reject')", [art.harbor]); }, 'reason');
await ok('admin requests changes, artist sees explanation, edits and resubmits', async () => {
  await as('admin'); await q("select cc_moderate_artwork($1,'request_changes','Please upload a sharper photo')", [art.harbor]);
  await as('bob');
  const r = await q('select status, review_note from cc_artworks where id=$1', [art.harbor]);
  eq(r[0].status, 'changes_requested'); eq(r[0].review_note, 'Please upload a sharper photo');
  await q("update cc_artworks set description='Updated description of the harbour.' where id=$1", [art.harbor]);
  await q('select cc_submit_artwork($1)', [art.harbor]);
  eq((await q('select status from cc_artworks where id=$1', [art.harbor]))[0].status, 'pending');
});
await ok('admin approves all three', async () => {
  await as('admin');
  for (const t of ['sunrise', 'harbor', 'forest']) await q("select cc_moderate_artwork($1,'approve')", [art[t]]);
});
await ok('approved artwork is public', async () => { await as(null); eq((await q('select * from cc_artworks')).length, 3); });
await ok('owner cannot edit approved artwork (RLS makes the update a no-op)', async () => {
  await as('alice'); await q("update cc_artworks set title='Changed' where id=$1", [art.sunrise]);
  eq((await q('select title from cc_artworks where id=$1', [art.sunrise]))[0].title, 'sunrise');
});
await ok('moderation log visible to owner, with timestamps', async () => {
  await as('bob'); const r = await q('select action, created_at from cc_artwork_moderation_logs where artwork_id=$1 order by id', [art.harbor]);
  eq(r.map((x) => x.action).join(','), 'submit,request_changes,resubmit,approve');
});
await denied('user cannot insert moderation log', async () => {
  await as('alice'); await q("insert into cc_artwork_moderation_logs (artwork_id,action,from_status,to_status) values ($1,'approve','pending','approved')", [art.sunrise]);
});

console.log('\nCompetition');
let comp;
await denied('regular user cannot create competition', async () => {
  await as('alice'); await q("insert into cc_competitions (title,starts_at,ends_at) values ('x y z', now(), now()+interval '1 day')");
});
await ok('admin creates competition (draft hidden from public)', async () => {
  await as('admin');
  comp = (await q(`insert into cc_competitions (title,starts_at,ends_at,status)
    values ('Week 1', now() - interval '1 hour', now() + interval '2 days', 'draft') returning id`))[0].id;
  await as(null); eq((await q('select * from cc_competitions')).length, 0);
});
await denied('direct results_published blocked', async () => {
  await as('admin'); await q("update cc_competitions set status='results_published' where id=$1", [comp]);
}, 'cc_publish_result');
await ok('pending artwork cannot be an entry', async () => {
  await as('alice');
  await db.exec('reset role');
  const r = (await q(`insert into cc_artworks (artist_id,title,image_path,description,medium,year_created,
      declared_original,accepted_guidelines,consent_display)
      values ($1,'wip',$2,'A long enough description.','painting',2024,true,true,true) returning id`, [ID.dave, `${ID.dave}/wip.webp`]))[0].id;
  await as('admin');
  await denied('entry', () => q('insert into cc_competition_entries (competition_id,artwork_id,added_by) values ($1,$2,$3)', [comp, r, ID.admin]), 'approved');
});
await ok('admin adds approved entries in a fixed order', async () => {
  await as('admin');
  for (const t of ['sunrise', 'harbor', 'forest']) {
    await q('insert into cc_competition_entries (competition_id,artwork_id,added_by) values ($1,$2,$3)', [comp, art[t], ID.admin]);
    await db.exec('select pg_sleep(0.01)');
  }
});
await denied('cannot vote while competition is draft/scheduled', async () => {
  await as('bob'); await q('select cc_cast_vote($1,$2)', [comp, art.sunrise]);
}, 'not open');
await ok('admin schedules; starts_at already passed → effective voting_open', async () => {
  await as('admin'); await q("update cc_competitions set status='scheduled' where id=$1", [comp]);
  await as(null); eq((await q('select effective_status from cc_competitions_v where id=$1', [comp]))[0].effective_status, 'voting_open');
});
await ok('entries locked once voting started (RLS makes the delete a no-op)', async () => {
  await as('admin'); await q('delete from cc_competition_entries where competition_id=$1 and artwork_id=$2', [comp, art.forest]);
  eq((await q('select * from cc_competition_entries where competition_id=$1', [comp])).length, 3);
});

console.log('\nVoting');
await denied('anon cannot vote', async () => { await as(null); await q('select cc_cast_vote($1,$2)', [comp, art.sunrise]); });
await denied('unverified email cannot vote', async () => { await as('dave'); await q('select cc_cast_vote($1,$2)', [comp, art.sunrise]); }, 'verify');
await denied('cannot vote for own artwork', async () => { await as('alice'); await q('select cc_cast_vote($1,$2)', [comp, art.sunrise]); }, 'own');
await denied('cannot vote for non-entry artwork', async () => {
  await as('bob'); await q('select cc_cast_vote($1,$2)', [comp, '00000000-0000-0000-0000-000000000999']);
}, 'eligible');
await ok('bob votes once', async () => { await as('bob'); await q('select cc_cast_vote($1,$2)', [comp, art.sunrise]); });
await denied('bob cannot vote twice', async () => { await as('bob'); await q('select cc_cast_vote($1,$2)', [comp, art.forest]); }, 'already voted');
await denied('direct insert into votes blocked', async () => {
  await as('carol'); await q('insert into cc_competition_votes (competition_id,artwork_id,voter_id) values ($1,$2,$3)', [comp, art.sunrise, ID.carol]);
});
await ok('carol and alice vote', async () => {
  await as('carol'); await q('select cc_cast_vote($1,$2)', [comp, art.harbor]);
  await as('alice'); await q('select cc_cast_vote($1,$2)', [comp, art.harbor]);
});
await ok('DB unique constraint blocks duplicates even for a privileged writer', async () => {
  await su();
  await denied('dup', () => q('insert into cc_competition_votes (competition_id,artwork_id,voter_id) values ($1,$2,$3)', [comp, art.forest, ID.bob]), 'cc_one_vote');
});
await ok('voters only see their own vote; anon sees none', async () => {
  await as('bob'); eq((await q('select * from cc_competition_votes')).length, 1);
  await as(null); eq((await q('select * from cc_competition_votes')).length, 0);
});
await denied('totals hidden from admin while voting is open', async () => { await as('admin'); await q('select * from cc_tally($1)', [comp]); }, 'hidden');
await denied('cannot publish while voting open', async () => { await as('admin'); await q('select cc_publish_result($1)', [comp]); }, 'closed');

console.log('\nDeadline, tally, results');
await ok('deadline passes → voting closes automatically', async () => {
  await su(); await q("update cc_competitions set starts_at = now() - interval '3 days', ends_at = now() - interval '1 minute' where id=$1", [comp]);
  await as(null); eq((await q('select effective_status from cc_competitions_v where id=$1', [comp]))[0].effective_status, 'voting_closed');
});
await denied('vote after deadline rejected', async () => { await as('dave'); await su(); await q("update auth.users set email_confirmed_at = now() where id=$1", [ID.dave]); await as('dave'); await q('select cc_cast_vote($1,$2)', [comp, art.forest]); }, 'not open');
await denied('non-admin cannot tally', async () => { await as('bob'); await q('select * from cc_tally($1)', [comp]); }, 'admin');
await ok('admin tally: harbor leads with 2', async () => {
  await as('admin'); const r = await q('select * from cc_tally($1)', [comp]);
  eq(String(r[0].artwork_id), art.harbor); eq(Number(r[0].votes), 2);
});
await ok('results hidden until published', async () => { await as(null); eq((await q('select * from cc_competition_results')).length, 0); });
await ok('admin publishes; winner correct; competition final', async () => {
  await as('admin'); await q('select cc_publish_result($1)', [comp]);
  await as(null);
  const r = await q('select * from cc_competition_results'); eq(r.length, 1);
  eq(String(r[0].winning_artwork_id), art.harbor); eq(r[0].tie_broken, false);
  eq((await q('select status from cc_competitions where id=$1', [comp]))[0].status, 'results_published');
});
await denied('published competition cannot be edited', async () => { await as('admin'); await q("update cc_competitions set title='Changed title' where id=$1", [comp]); }, 'final');
await denied('cannot publish twice', async () => { await as('admin'); await q('select cc_publish_result($1)', [comp]); }, 'already');
await denied('previous winner cannot re-enter', async () => {
  await as('admin');
  const c2 = (await q("insert into cc_competitions (title,starts_at,ends_at) values ('Week 2', now()+interval '1 day', now()+interval '3 days') returning id"))[0].id;
  await q('insert into cc_competition_entries (competition_id,artwork_id,added_by) values ($1,$2,$3)', [c2, art.harbor, ID.admin]);
}, 'already won');

console.log('\nTie-break');
await ok('tie → earliest entry wins (fallback when admin_choice unused)', async () => {
  await as('admin');
  const c3 = (await q(`insert into cc_competitions (title,starts_at,ends_at,tie_break,status)
    values ('Week 3', now() + interval '1 day', now() + interval '3 days','admin_choice','scheduled') returning id`))[0].id;
  // sunrise first, forest second
  for (const t of ['sunrise', 'forest']) {
    await su();
    await q('insert into cc_competition_entries (competition_id,artwork_id,added_by) values ($1,$2,$3)', [c3, art[t], ID.admin]);
    await db.exec('select pg_sleep(0.01)');
  }
  await su(); await q("update cc_competitions set starts_at = now() - interval '1 day' where id=$1", [c3]);
  await as('bob'); await q('select cc_cast_vote($1,$2)', [c3, art.forest]);
  await as('dave'); await q('select cc_cast_vote($1,$2)', [c3, art.sunrise]);
  await su(); await q("update cc_competitions set ends_at = now() - interval '1 second' where id=$1", [c3]);
  await as('admin');
  await denied('choice outside tied set', () => q('select cc_publish_result($1,$2)', [c3, art.harbor]), 'top-voted');
  await q('select cc_publish_result($1)', [c3]);
  const r = await q('select winning_artwork_id, tie_broken, tie_note from cc_competition_results where competition_id=$1', [c3]);
  eq(String(r[0].winning_artwork_id), art.sunrise); eq(r[0].tie_broken, true);
  if (!/fallback/.test(r[0].tie_note)) throw new Error('tie note should mention fallback: ' + r[0].tie_note);
});

console.log('\nReports, takedown, stats, storage');
await ok('user files a copyright report; duplicates blocked; admin resolves', async () => {
  await as('bob'); await q("insert into cc_reports (artwork_id,reporter_id,kind,details) values ($1,$2,'copyright','This looks copied from my work.')", [art.sunrise, ID.bob]);
  await denied('dup report', () => q("insert into cc_reports (artwork_id,reporter_id,kind,details) values ($1,$2,'copyright','This looks copied from my work.')", [art.sunrise, ID.bob]));
  await as('carol'); eq((await q('select * from cc_reports')).length, 0);
  await as('admin'); const id = (await q('select id from cc_reports'))[0].id;
  await q("update cc_reports set status='resolved', admin_note='Checked' where id=$1", [id]);
  eq((await q('select resolved_by from cc_reports'))[0].resolved_by, ID.admin);
});
await ok('admin unpublish hides artwork from public; republish restores', async () => {
  await as('admin'); await q("select cc_moderate_artwork($1,'unpublish','Takedown after copyright report')", [art.sunrise]);
  await as(null); eq((await q("select * from cc_artworks where title='sunrise'")).length, 0);
  await as('admin'); await q("select cc_moderate_artwork($1,'republish')", [art.sunrise]);
  await as(null); eq((await q("select * from cc_artworks where title='sunrise'")).length, 1);
});
await ok('admin stats are real counts', async () => {
  await as('admin'); const s = (await q('select cc_admin_stats() s'))[0].s;
  eq(s.approved, 3); eq(s.featured_artists, 2); eq(s.total_votes, 5);
});
await denied('non-admin stats denied', async () => { await as('bob'); await q('select cc_admin_stats()'); }, 'admin');
await ok('storage: pending image not readable by others; approved image readable by anon', async () => {
  await su();
  await q('insert into storage.objects (bucket_id,name) values ($1,$2),($1,$3)', ['cc-artworks', `${ID.alice}/sunrise.webp`, `${ID.alice}/sneaky.webp`]);
  await as(null);
  const r = await q("select name from storage.objects where bucket_id='cc-artworks'");
  eq(r.length, 1); eq(r[0].name, `${ID.alice}/sunrise.webp`);
  await as('alice'); eq((await q("select name from storage.objects where bucket_id='cc-artworks'")).length, 2);
});
await denied('cannot upload into someone else\'s folder', async () => {
  await as('bob'); await q('insert into storage.objects (bucket_id,name) values ($1,$2)', ['cc-artworks', `${ID.alice}/evil.webp`]);
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
