-- Artists choose the canvas format their artwork is presented in on the easel.
-- Additive: one new column with a default, so existing rows stay valid.
--   portrait 3:4 · tall 2:3 · landscape 4:3 · wide 16:9 · square 1:1
alter table public.cc_artworks
  add column format text not null default 'landscape'
  check (format in ('portrait','tall','landscape','wide','square'));
