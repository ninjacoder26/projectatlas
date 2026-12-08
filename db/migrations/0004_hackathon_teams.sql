-- Team size limit for hackathon teams (tournaments already carry team_size).
alter table hackathons add column max_team_size integer not null default 4
  check (max_team_size between 1 and 12);
