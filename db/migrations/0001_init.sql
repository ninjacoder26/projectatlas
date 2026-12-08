-- AtlasHub initial schema.
-- Target: PostgreSQL 14+ (Neon, Supabase, RDS, local).
-- Only reference data is inserted here; community content is created by users.

create table members (
  id uuid primary key default gen_random_uuid(),
  discord_id text not null unique check (discord_id ~ '^[0-9]{15,25}$'),
  username text not null check (char_length(username) between 1 and 64),
  global_name text check (global_name is null or char_length(global_name) <= 64),
  avatar_hash text,
  headline text check (headline is null or char_length(headline) <= 120),
  bio text check (bio is null or char_length(bio) <= 2000),
  location text check (location is null or char_length(location) <= 80),
  website_url text check (website_url is null or char_length(website_url) <= 300),
  interests text[] not null default '{}',
  skills text[] not null default '{}',
  membership_state text not null default 'guest' check (membership_state in ('guest', 'member')),
  guild_checked_at timestamptz,
  show_discord boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table sessions (
  id text primary key,
  discord_id text not null references members (discord_id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now()
);
create index sessions_discord_idx on sessions (discord_id);
create index sessions_expiry_idx on sessions (expires_at);

create table roles (
  key text primary key check (key in ('owner', 'admin', 'moderator', 'event_manager', 'content_manager')),
  name text not null,
  description text not null,
  rank integer not null
);

insert into roles (key, name, description, rank) values
  ('owner', 'Owner', 'Full control, including role assignment, settings and audit history.', 100),
  ('admin', 'Administrator', 'Manages platform content, members and Iris configuration.', 80),
  ('moderator', 'Moderator', 'Reviews reported material and member submissions.', 60),
  ('event_manager', 'Event manager', 'Runs events and tournaments, including brackets, results and schedules.', 50),
  ('content_manager', 'Content manager', 'Publishes Atlas Dispatch announcements, resources and project reviews.', 40)
on conflict (key) do nothing;

create table member_roles (
  discord_id text not null references members (discord_id) on delete cascade,
  role_key text not null references roles (key) on delete cascade,
  source text not null default 'platform' check (source in ('platform', 'discord')),
  granted_by text,
  granted_at timestamptz not null default now(),
  primary key (discord_id, role_key, source)
);

create table discord_role_mappings (
  discord_role_id text primary key,
  role_key text not null references roles (key) on delete cascade,
  created_at timestamptz not null default now(),
  created_by text
);

create table platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

-- ---------------------------------------------------------------- dispatch --
create table announcements (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,120}$'),
  title text not null check (char_length(title) between 3 and 140),
  summary text check (summary is null or char_length(summary) <= 300),
  body text not null check (char_length(body) between 1 and 20000),
  category text not null check (category in ('platform', 'development', 'event', 'tournament', 'community')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  pinned boolean not null default false,
  author_discord_id text,
  author_name text not null,
  source text not null default 'hub' check (source in ('hub', 'iris')),
  discord_message_id text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index announcements_published_idx on announcements (status, published_at desc nulls last);
create index announcements_category_idx on announcements (category) where status = 'published';

-- ----------------------------------------------------------------- events ---
create table events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,120}$'),
  title text not null check (char_length(title) between 3 and 140),
  summary text check (summary is null or char_length(summary) <= 300),
  description text check (description is null or char_length(description) <= 20000),
  kind text not null default 'community' check (kind in ('community', 'game_night', 'workshop', 'meetup', 'competition')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  location text not null default 'Discord' check (char_length(location) between 1 and 120),
  capacity integer check (capacity is null or capacity > 0),
  registration_opens_at timestamptz,
  registration_closes_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'published', 'registration_open', 'registration_closed', 'live', 'completed', 'cancelled')),
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or ends_at >= starts_at)
);
create index events_starts_idx on events (starts_at);
create index events_status_idx on events (status);

create table event_registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  discord_id text not null references members (discord_id) on delete cascade,
  status text not null default 'registered' check (status in ('registered', 'waitlisted', 'cancelled', 'attended')),
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, discord_id)
);
create index event_registrations_member_idx on event_registrations (discord_id);

-- ------------------------------------------------------------ tournaments ---
create table tournaments (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,120}$'),
  title text not null check (char_length(title) between 3 and 140),
  game text not null check (char_length(game) between 1 and 80),
  format text not null default 'single_elimination' check (format in ('single_elimination', 'double_elimination', 'round_robin')),
  participation text not null default 'solo' check (participation in ('solo', 'team')),
  team_size integer not null default 1 check (team_size between 1 and 10),
  max_participants integer check (max_participants is null or max_participants between 2 and 512),
  best_of integer not null default 1 check (best_of between 1 and 9),
  grand_final_reset boolean not null default true,
  status text not null default 'draft' check (status in ('draft', 'registration', 'seeded', 'live', 'completed', 'cancelled')),
  summary text check (summary is null or char_length(summary) <= 300),
  rules text check (rules is null or char_length(rules) <= 20000),
  prize text check (prize is null or char_length(prize) <= 300),
  registration_opens_at timestamptz,
  registration_closes_at timestamptz,
  starts_at timestamptz,
  created_by text,
  bracket_generated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (participation <> 'team' or team_size >= 2)
);
create index tournaments_status_idx on tournaments (status);

create table teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  tournament_id uuid references tournaments (id) on delete cascade,
  hackathon_id uuid,
  created_by text,
  created_at timestamptz not null default now(),
  check (num_nonnulls(tournament_id, hackathon_id) = 1)
);
create index teams_tournament_idx on teams (tournament_id);
create index teams_hackathon_idx on teams (hackathon_id);

create table team_members (
  team_id uuid not null references teams (id) on delete cascade,
  discord_id text not null references members (discord_id) on delete cascade,
  role text not null default 'member' check (role in ('captain', 'member')),
  joined_at timestamptz not null default now(),
  primary key (team_id, discord_id)
);

create table tournament_entries (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments (id) on delete cascade,
  team_id uuid references teams (id) on delete cascade,
  discord_id text references members (discord_id) on delete cascade,
  seed integer check (seed is null or seed > 0),
  status text not null default 'registered' check (status in ('registered', 'checked_in', 'withdrawn', 'disqualified')),
  created_at timestamptz not null default now(),
  check (num_nonnulls(team_id, discord_id) = 1)
);
create unique index tournament_entries_team_uq on tournament_entries (tournament_id, team_id) where team_id is not null;
create unique index tournament_entries_solo_uq on tournament_entries (tournament_id, discord_id) where discord_id is not null;

create table matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references tournaments (id) on delete cascade,
  bracket text not null check (bracket in ('winners', 'losers', 'grand_final', 'round_robin')),
  round integer not null check (round >= 1),
  position integer not null check (position >= 1),
  label text not null default '',
  best_of integer not null default 1 check (best_of between 1 and 9),
  entry_a uuid references tournament_entries (id) on delete set null,
  entry_b uuid references tournament_entries (id) on delete set null,
  winner_entry uuid references tournament_entries (id) on delete set null,
  score_a integer check (score_a is null or score_a >= 0),
  score_b integer check (score_b is null or score_b >= 0),
  status text not null default 'pending' check (status in ('pending', 'ready', 'live', 'completed', 'cancelled')),
  scheduled_at timestamptz,
  winner_to_match uuid references matches (id) on delete set null,
  winner_to_slot smallint check (winner_to_slot in (1, 2)),
  loser_to_match uuid references matches (id) on delete set null,
  loser_to_slot smallint check (loser_to_slot in (1, 2)),
  reported_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tournament_id, bracket, round, position),
  check (score_a is null or score_b is null or score_a <> score_b)
);
create index matches_tournament_idx on matches (tournament_id, bracket, round, position);

-- ------------------------------------------------------------- hackathons ---
create table hackathons (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,120}$'),
  title text not null check (char_length(title) between 3 and 140),
  theme text check (theme is null or char_length(theme) <= 120),
  summary text check (summary is null or char_length(summary) <= 300),
  description text check (description is null or char_length(description) <= 20000),
  status text not null default 'draft' check (status in ('draft', 'registration', 'active', 'judging', 'completed', 'cancelled')),
  registration_opens_at timestamptz,
  registration_closes_at timestamptz,
  submission_deadline timestamptz,
  judging_starts_at timestamptz,
  results_at timestamptz,
  rules text check (rules is null or char_length(rules) <= 20000),
  prizes text check (prizes is null or char_length(prizes) <= 2000),
  judging_criteria jsonb not null default '[]'::jsonb check (jsonb_typeof(judging_criteria) = 'array'),
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hackathons_status_idx on hackathons (status);

alter table teams
  add constraint teams_hackathon_fk foreign key (hackathon_id) references hackathons (id) on delete cascade;

create table hackathon_submissions (
  id uuid primary key default gen_random_uuid(),
  hackathon_id uuid not null references hackathons (id) on delete cascade,
  team_id uuid references teams (id) on delete cascade,
  discord_id text references members (discord_id) on delete cascade,
  project_id uuid,
  title text not null check (char_length(title) between 3 and 140),
  summary text not null check (char_length(summary) between 10 and 4000),
  repo_url text check (repo_url is null or char_length(repo_url) <= 300),
  demo_url text check (demo_url is null or char_length(demo_url) <= 300),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'under_review', 'scored', 'finalist', 'winner', 'rejected')),
  submitted_by text not null,
  submitted_at timestamptz,
  reviewed_by text,
  review_note text check (review_note is null or char_length(review_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(team_id, discord_id) = 1)
);
create unique index hackathon_submission_team_uq on hackathon_submissions (hackathon_id, team_id) where team_id is not null;
create unique index hackathon_submission_solo_uq on hackathon_submissions (hackathon_id, discord_id) where discord_id is not null;

create table submission_scores (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references hackathon_submissions (id) on delete cascade,
  judge_discord_id text not null references members (discord_id) on delete cascade,
  criteria jsonb not null default '{}'::jsonb check (jsonb_typeof(criteria) = 'object'),
  total numeric(5, 2) not null check (total >= 0),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (submission_id, judge_discord_id)
);

-- ---------------------------------------------------------------- workshop --
create table projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,120}$'),
  title text not null check (char_length(title) between 2 and 120),
  tagline text not null check (char_length(tagline) between 3 and 160),
  description text not null check (char_length(description) between 10 and 20000),
  category text not null default 'other' check (category in ('game', 'tool', 'bot', 'mod', 'art', 'hardware', 'experiment', 'other')),
  dev_status text not null default 'concept' check (dev_status in ('concept', 'in_development', 'beta', 'released', 'archived')),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'rejected', 'archived')),
  technologies text[] not null default '{}',
  repo_url text check (repo_url is null or char_length(repo_url) <= 300),
  demo_url text check (demo_url is null or char_length(demo_url) <= 300),
  image_url text check (image_url is null or char_length(image_url) <= 500),
  creator_discord_id text not null references members (discord_id) on delete cascade,
  featured boolean not null default false,
  featured_at timestamptz,
  moderator_note text check (moderator_note is null or char_length(moderator_note) <= 1000),
  reviewed_by text,
  submitted_at timestamptz,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_status_idx on projects (status, updated_at desc);
create index projects_featured_idx on projects (featured) where status = 'approved';
create index projects_tags_idx on projects using gin (technologies);

alter table hackathon_submissions
  add constraint hackathon_submissions_project_fk foreign key (project_id) references projects (id) on delete set null;

create table project_contributors (
  project_id uuid not null references projects (id) on delete cascade,
  discord_id text not null references members (discord_id) on delete cascade,
  role text not null default 'contributor' check (char_length(role) <= 60),
  primary key (project_id, discord_id)
);

-- --------------------------------------------------------------- resources --
create table resources (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{1,120}$'),
  title text not null check (char_length(title) between 3 and 140),
  summary text not null check (char_length(summary) between 10 and 500),
  body text check (body is null or char_length(body) <= 20000),
  category text not null check (category in ('guide', 'reference', 'tool', 'recommendation', 'discord')),
  url text check (url is null or char_length(url) <= 500),
  discord_channel_id text,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  pinned boolean not null default false,
  author_discord_id text,
  author_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index resources_published_idx on resources (status, category);

-- ----------------------------------------------------------- notifications --
create table notifications (
  id uuid primary key default gen_random_uuid(),
  discord_id text not null references members (discord_id) on delete cascade,
  kind text not null check (kind in ('announcement', 'event', 'tournament', 'match', 'hackathon', 'submission', 'project', 'system')),
  title text not null check (char_length(title) <= 200),
  body text check (body is null or char_length(body) <= 1000),
  href text check (href is null or char_length(href) <= 300),
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (discord_id, dedupe_key)
);
create index notifications_inbox_idx on notifications (discord_id, created_at desc);
create index notifications_unread_idx on notifications (discord_id) where read_at is null;

create table notification_preferences (
  discord_id text not null references members (discord_id) on delete cascade,
  kind text not null check (kind in ('announcement', 'event', 'tournament', 'match', 'hackathon', 'submission', 'project', 'system')),
  in_app boolean not null default true,
  discord_dm boolean not null default false,
  primary key (discord_id, kind)
);

-- ---------------------------------------------------------------- reports --
create table reports (
  id uuid primary key default gen_random_uuid(),
  subject_type text not null check (subject_type in ('project', 'submission', 'member', 'resource')),
  subject_id text not null,
  subject_label text not null check (char_length(subject_label) <= 200),
  reason text not null check (char_length(reason) between 3 and 200),
  details text check (details is null or char_length(details) <= 2000),
  reported_by text not null,
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 1000),
  resolved_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reports_open_idx on reports (status, created_at desc);

-- ------------------------------------------------------------ audit trail --
create table audit_log (
  id bigint generated always as identity primary key,
  actor_discord_id text,
  actor_name text not null,
  action text not null check (char_length(action) <= 80),
  target_type text check (target_type is null or char_length(target_type) <= 40),
  target_id text,
  summary text not null check (char_length(summary) <= 500),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_recent_idx on audit_log (created_at desc);

-- ------------------------------------------------------- Iris integration --
create table iris_deliveries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('announcement', 'event', 'event_schedule', 'tournament', 'bracket', 'match_result', 'hackathon', 'results')),
  entity_type text not null,
  entity_id text not null,
  idempotency_key text not null unique,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  last_error text check (last_error is null or char_length(last_error) <= 1000),
  discord_channel_id text,
  discord_message_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index iris_deliveries_pending_idx on iris_deliveries (status, created_at);

create table iris_events (
  id bigint generated always as identity primary key,
  direction text not null check (direction in ('inbound', 'outbound')),
  operation text not null,
  ok boolean not null,
  status_code integer,
  detail text check (detail is null or char_length(detail) <= 500),
  created_at timestamptz not null default now()
);
create index iris_events_recent_idx on iris_events (created_at desc);

-- -------------------------------------------------------------- triggers ----
create or replace function atlashub_touch_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

do $$
declare
  t text;
begin
  foreach t in array array[
    'members', 'announcements', 'events', 'event_registrations', 'tournaments',
    'matches', 'hackathons', 'hackathon_submissions', 'submission_scores',
    'projects', 'resources', 'reports'
  ]
  loop
    execute format('drop trigger if exists %I_touch on %I', t, t);
    execute format(
      'create trigger %I_touch before update on %I for each row execute function atlashub_touch_updated_at()',
      t, t
    );
  end loop;
end;
$$;
