-- Rollback for 0002: drops the reconsideration and review-completion columns (their data is lost).
alter table journal
  drop constraint if exists reconsideration_complete,
  drop column if exists reconsidered_at,
  drop column if exists reconsideration,
  drop column if exists review_6m_done_at,
  drop column if exists review_12m_done_at;
