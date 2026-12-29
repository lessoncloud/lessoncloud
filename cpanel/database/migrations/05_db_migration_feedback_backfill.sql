-- Copies feedback sent before Pioneer Voice (kept as audit rows, action 'feedback.submitted')
-- into the new feedback table. Run after 04. Rerunnable: an audit row is copied once, under its
-- own id. The audit rows themselves are left untouched.
USE lc_staging;
SET NAMES utf8mb4;

INSERT INTO feedback (id, user_id, tenant_id, kind, message, page, status, created_at)
SELECT a.id,
       u.id,
       a.tenant_id,
       CASE JSON_UNQUOTE(JSON_EXTRACT(a.after_state, '$.mood'))
         WHEN 'problem' THEN 'problem'
         WHEN 'idea' THEN 'idea'
         WHEN 'love' THEN 'love'
         ELSE 'question'
       END,
       JSON_UNQUOTE(JSON_EXTRACT(a.after_state, '$.message')),
       NULLIF(JSON_UNQUOTE(JSON_EXTRACT(a.after_state, '$.page')), 'null'),
       'seen',
       a.created_at
  FROM audit_logs a
  LEFT JOIN users u ON u.id = a.actor_id
 WHERE a.action = 'feedback.submitted'
   AND NOT EXISTS (SELECT 1 FROM feedback f WHERE f.id = a.id);

-- Read-only check: the two counts should match.
SELECT (SELECT COUNT(*) FROM audit_logs WHERE action = 'feedback.submitted') AS audit_feedback,
       (SELECT COUNT(*) FROM feedback f JOIN audit_logs a ON a.id = f.id) AS copied;
