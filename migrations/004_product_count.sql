-- Host-selected deck size for the game (15 / 20 / 25 / 30).
alter table rooms
  add column if not exists product_count integer not null default 20;
