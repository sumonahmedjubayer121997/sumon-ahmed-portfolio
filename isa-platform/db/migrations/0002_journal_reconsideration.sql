-- 0002_journal_reconsideration: what the Journal screen enforces (guide chapter 18).
--
-- A sale logged at emotional state 4 or 5 is held for seven days, after which the same questions are asked
-- again beside the original answers. The second answers are stored with the entry, never over the first.
-- Review completion is recorded per review, so finishing the 6-month review does not hide the 12-month one.

alter table journal
  add column reconsidered_at timestamptz,
  add column reconsideration jsonb,              -- { thesis, mustBeTrue, wouldProveWrong, decision }
  add column review_6m_done_at timestamptz,
  add column review_12m_done_at timestamptz,
  add constraint reconsideration_complete
    check ((reconsidered_at is null) = (reconsideration is null));
