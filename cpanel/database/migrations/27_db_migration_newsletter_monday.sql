USE lc_staging;

-- Move only the existing draft. Preserve content and require fresh admin review.
UPDATE newsletter_issues
SET send_at = '2027-01-04 02:30:00', revision = revision + 1
WHERE id = '992ad28f-fee0-4556-a0c0-e419ad07228f'
  AND kind = 'weekly' AND status = 'draft'
  AND send_at = '2027-01-03 11:30:00';

SELECT send_at, status FROM newsletter_issues
WHERE id = '992ad28f-fee0-4556-a0c0-e419ad07228f';
