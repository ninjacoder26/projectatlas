-- Grand final reset support for double elimination.
alter table matches add column is_reset boolean not null default false;
