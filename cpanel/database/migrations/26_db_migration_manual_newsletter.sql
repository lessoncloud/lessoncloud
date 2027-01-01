USE lc_staging;

-- Run only for the current group with confirmed weekly permission outside the app.
-- No timestamp is inferred for consent given outside LessonCloud.
ALTER TABLE newsletter_subscribers
  MODIFY source ENUM('signup','settings','email','manual') NOT NULL,
  MODIFY consented_at DATETIME(3) NULL;

INSERT INTO newsletter_subscribers
  (user_id, weekly, token, source, policy_version, consented_at)
SELECT u.id, 1, REPLACE(REPLACE(LEFT(TO_BASE64(RANDOM_BYTES(32)),43),'+','-'),'/','_'),
       'manual', '1.3', NULL
FROM users u JOIN tenants t ON t.id=u.tenant_id
LEFT JOIN (SELECT DISTINCT x.email FROM newsletter_subscribers s
           JOIN users x ON x.id=s.user_id) existing_list ON existing_list.email=u.email
WHERE existing_list.email IS NULL AND u.created_at <= '2027-01-01 13:44:03.099'
  AND u.status='active' AND t.status='active'
  AND u.email NOT LIKE '%@example.com' AND u.email NOT LIKE '%.invalid'
  AND (JSON_UNQUOTE(JSON_EXTRACT(u.learning_profile,'$.ageGroup'))='18_plus'
    OR (JSON_EXTRACT(u.learning_profile,'$.ageGroup') IS NULL
      AND JSON_EXTRACT(u.learning_profile,'$.guardianConsent') IS NULL
      AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id
                  WHERE ur.user_id=u.id AND r.name <> 'Learner')));

SELECT source, weekly, COUNT(*) AS accounts
FROM newsletter_subscribers GROUP BY source, weekly;
