-- Read-only. Run on the original 73-table schema with writes paused.
-- Review nonempty tables and back up the database before any manual cleanup.
-- Returns one row per retired table, children first. A separate DROP statement
-- is offered only when ALL 37 tables are empty. Foreign key checks stay on.
WITH retired AS (
  SELECT 1 AS seq, 'api_keys' AS table_name, COUNT(*) AS row_count FROM `api_keys`
  UNION ALL
  SELECT 2 AS seq, 'asset_comments' AS table_name, COUNT(*) AS row_count FROM `asset_comments`
  UNION ALL
  SELECT 3 AS seq, 'asset_likes' AS table_name, COUNT(*) AS row_count FROM `asset_likes`
  UNION ALL
  SELECT 4 AS seq, 'course_enrollments' AS table_name, COUNT(*) AS row_count FROM `course_enrollments`
  UNION ALL
  SELECT 5 AS seq, 'course_lessons' AS table_name, COUNT(*) AS row_count FROM `course_lessons`
  UNION ALL
  SELECT 6 AS seq, 'device_telemetry' AS table_name, COUNT(*) AS row_count FROM `device_telemetry`
  UNION ALL
  SELECT 7 AS seq, 'entitlements' AS table_name, COUNT(*) AS row_count FROM `entitlements`
  UNION ALL
  SELECT 8 AS seq, 'experience_events' AS table_name, COUNT(*) AS row_count FROM `experience_events`
  UNION ALL
  SELECT 9 AS seq, 'field_guide_runs' AS table_name, COUNT(*) AS row_count FROM `field_guide_runs`
  UNION ALL
  SELECT 10 AS seq, 'harness_approvals' AS table_name, COUNT(*) AS row_count FROM `harness_approvals`
  UNION ALL
  SELECT 11 AS seq, 'harness_feedback' AS table_name, COUNT(*) AS row_count FROM `harness_feedback`
  UNION ALL
  SELECT 12 AS seq, 'harness_governance' AS table_name, COUNT(*) AS row_count FROM `harness_governance`
  UNION ALL
  SELECT 13 AS seq, 'harness_outbox' AS table_name, COUNT(*) AS row_count FROM `harness_outbox`
  UNION ALL
  SELECT 14 AS seq, 'harness_usage' AS table_name, COUNT(*) AS row_count FROM `harness_usage`
  UNION ALL
  SELECT 15 AS seq, 'learning_assignments' AS table_name, COUNT(*) AS row_count FROM `learning_assignments`
  UNION ALL
  SELECT 16 AS seq, 'learning_class_members' AS table_name, COUNT(*) AS row_count FROM `learning_class_members`
  UNION ALL
  SELECT 17 AS seq, 'learning_program_units' AS table_name, COUNT(*) AS row_count FROM `learning_program_units`
  UNION ALL
  SELECT 18 AS seq, 'lesson_progress' AS table_name, COUNT(*) AS row_count FROM `lesson_progress`
  UNION ALL
  SELECT 19 AS seq, 'royalty_ledgers' AS table_name, COUNT(*) AS row_count FROM `royalty_ledgers`
  UNION ALL
  SELECT 20 AS seq, 'skill_credentials' AS table_name, COUNT(*) AS row_count FROM `skill_credentials`
  UNION ALL
  SELECT 21 AS seq, 'spatial_participants' AS table_name, COUNT(*) AS row_count FROM `spatial_participants`
  UNION ALL
  SELECT 22 AS seq, 'venture_plans' AS table_name, COUNT(*) AS row_count FROM `venture_plans`
  UNION ALL
  SELECT 23 AS seq, 'wallets' AS table_name, COUNT(*) AS row_count FROM `wallets`
  UNION ALL
  SELECT 24 AS seq, 'webhooks' AS table_name, COUNT(*) AS row_count FROM `webhooks`
  UNION ALL
  SELECT 25 AS seq, 'courses' AS table_name, COUNT(*) AS row_count FROM `courses`
  UNION ALL
  SELECT 26 AS seq, 'experience_runs' AS table_name, COUNT(*) AS row_count FROM `experience_runs`
  UNION ALL
  SELECT 27 AS seq, 'field_guides' AS table_name, COUNT(*) AS row_count FROM `field_guides`
  UNION ALL
  SELECT 28 AS seq, 'harness_artifacts' AS table_name, COUNT(*) AS row_count FROM `harness_artifacts`
  UNION ALL
  SELECT 29 AS seq, 'learning_classes' AS table_name, COUNT(*) AS row_count FROM `learning_classes`
  UNION ALL
  SELECT 30 AS seq, 'lesson_attempts' AS table_name, COUNT(*) AS row_count FROM `lesson_attempts`
  UNION ALL
  SELECT 31 AS seq, 'orders' AS table_name, COUNT(*) AS row_count FROM `orders`
  UNION ALL
  SELECT 32 AS seq, 'spatial_rooms' AS table_name, COUNT(*) AS row_count FROM `spatial_rooms`
  UNION ALL
  SELECT 33 AS seq, 'harness_steps' AS table_name, COUNT(*) AS row_count FROM `harness_steps`
  UNION ALL
  SELECT 34 AS seq, 'scenario_attempts' AS table_name, COUNT(*) AS row_count FROM `scenario_attempts`
  UNION ALL
  SELECT 35 AS seq, 'simulation_scenarios' AS table_name, COUNT(*) AS row_count FROM `simulation_scenarios`
  UNION ALL
  SELECT 36 AS seq, 'digital_twins' AS table_name, COUNT(*) AS row_count FROM `digital_twins`
  UNION ALL
  SELECT 37 AS seq, 'iot_devices' AS table_name, COUNT(*) AS row_count FROM `iot_devices`
)
SELECT table_name, row_count,
       CASE WHEN (SELECT SUM(row_count) FROM retired) = 0
            THEN CONCAT('DROP TABLE `', table_name, '`;')
       END AS reviewed_sql
FROM retired
ORDER BY seq;
