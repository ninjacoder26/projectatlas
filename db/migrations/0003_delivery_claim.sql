-- Outbox claiming, so two requests cannot post the same delivery twice.
alter table iris_deliveries drop constraint iris_deliveries_status_check;
alter table iris_deliveries
  add constraint iris_deliveries_status_check
  check (status in ('pending', 'sending', 'sent', 'failed', 'skipped'));
alter table iris_deliveries add column claimed_at timestamptz;
