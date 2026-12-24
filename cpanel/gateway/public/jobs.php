<?php
/**
 * LessonCloud job endpoint for the worker PCs (Leo, and Mig through Leo).
 *
 * The web app never runs AI: it writes a `queued` row in `jobs` and returns. Leo polls this file to
 * claim that row, does the work, reports progress and posts the result. Results for a learning task
 * are copied onto its `learning_tasks` row, which is what the browser polls.
 *
 * Leo does not get the SQL gateway secret. This file has its own token per environment and only
 * the four actions below; it never runs SQL sent by the caller.
 *
 * Request:  POST, JSON body { "action": "...", ... }
 * Headers:
 *   X-Jobs-Env      prod | staging
 *   Authorization   Bearer <that env's jobs_token>
 *
 * Actions:
 *   claim     { "queues": ["learning"], "worker": "leo" }
 *             -> { "ok": true, "job": null }  or  { "ok": true, "job": { id, queue, ..., "task": {...} } }
 *             Also recovers jobs whose worker went silent for 10 minutes: send progress at least
 *             every 5 minutes while working, even an empty one.
 *   progress  { "id", "progress"?: {...}, "events"?: [{...}] }
 *             -> { "ok": true, "cancelled": false }   (true: the teacher stopped it; drop the work)
 *   complete  { "id", "result": {...} }
 *   fail      { "id", "error": "text", "retry"?: true }
 *             -> { "ok": true, "status": "queued" | "failed" }
 *
 * Upload to:   public_html/cenminds.com/lessoncloud/db/jobs.php  (next to index.php)
 * Config at:   the same config.php as index.php, with `jobs_token` set for each env
 */
declare(strict_types=1);

const JOBS_MAX_BODY_BYTES = 4 * 1024 * 1024;
const JOBS_MAX_EVENTS     = 100;
const JOBS_CLAIM_TRIES    = 5;
const JOBS_STALE_MINUTES  = 10;    // a worker silent this long has crashed or lost power
const JOBS_ERROR_LEN      = 191;   // `error` is VARCHAR(191) on jobs and learning_tasks
const JOBS_QUEUES         = ['learning', 'ai_enrichment', 'ipfs_pin', 'blender_optimize', 'chain_license', 'xr_publish', 'notify', 'skill_credential'];
// Task states in which the work is still wanted. Anything else (cancelled, expired, failed) is skipped.
const JOBS_LIVE_TASK      = ['queued', 'active', 'awaiting_approval'];

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function respond(int $status, array $payload): never
{
    http_response_code($status);
    echo json_encode(
        $payload,
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PRESERVE_ZERO_FRACTION
    );
    exit;
}

function fail(int $status, string $error, array $extra = []): never
{
    respond($status, ['ok' => false, 'error' => $error] + $extra);
}

// ── Transport checks ────────────────────────────────────────────────────────
$https = ($_SERVER['HTTPS'] ?? '') === 'on'
    || strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https'
    || ($_SERVER['SERVER_PORT'] ?? '') === '443';
// LC_GATEWAY_ALLOW_HTTP / LC_GATEWAY_CONFIG: server environment variables for local tests only.
if (!$https && getenv('LC_GATEWAY_ALLOW_HTTP') !== '1') {
    fail(403, 'https_required');
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    fail(405, 'method_not_allowed');
}

$configPath = getenv('LC_GATEWAY_CONFIG') ?: dirname(__DIR__, 4) . '/lessoncloud-gateway/config.php';
if (!is_readable($configPath)) {
    fail(500, 'gateway_not_configured');
}
$cfg = require $configPath;

// ── Authentication ─────────────────────────────────────────────────────────
$envName = $_SERVER['HTTP_X_JOBS_ENV'] ?? '';
$env = is_array($cfg['envs'] ?? null) ? ($cfg['envs'][$envName] ?? null) : null;
$token = (string)($env['jobs_token'] ?? '');
if (!is_array($env) || strlen($token) < 32) {
    fail(401, 'unknown_env');
}
$auth = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
if (!preg_match('/^Bearer\s+(\S+)$/', $auth, $m) || !hash_equals($token, $m[1])) {
    fail(401, 'bad_token');
}

$body = file_get_contents('php://input', false, null, 0, JOBS_MAX_BODY_BYTES + 1);
if ($body === false || strlen($body) > JOBS_MAX_BODY_BYTES) {
    fail(413, 'body_too_large');
}
$req = json_decode($body, true);
if (!is_array($req)) {
    fail(400, 'invalid_json');
}

// ── Database ───────────────────────────────────────────────────────────────
// A narrower MySQL user (e.g. lc_jobs) may be set as jobs_db_user / jobs_db_password; otherwise the
// gateway's user is used.
try {
    $pdo = new PDO(
        sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
            $cfg['db_host'] ?? 'localhost',
            (int)($cfg['db_port'] ?? 3306),
            $env['db_name']
        ),
        $env['jobs_db_user'] ?? $env['db_user'],
        $env['jobs_db_password'] ?? $env['db_password'],
        [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
            PDO::ATTR_STRINGIFY_FETCHES  => false,
            PDO::MYSQL_ATTR_INIT_COMMAND => "SET time_zone = '+00:00'",
        ]
    );
} catch (PDOException $e) {
    error_log('lessoncloud jobs: db connect failed: ' . $e->getMessage());
    fail(503, 'database_unavailable');
}

function run(PDO $pdo, string $sql, array $params = []): PDOStatement
{
    $st = $pdo->prepare($sql);
    $st->execute($params);
    return $st;
}

function jsonText(mixed $v): string
{
    return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
}

function decodeJson(mixed $v): mixed
{
    return is_string($v) ? json_decode($v, true) : $v;
}

function clip(string $s): string
{
    return mb_substr($s, 0, JOBS_ERROR_LEN);
}

function jobId(array $req): string
{
    $id = $req['id'] ?? null;
    if (!is_string($id) || !preg_match('/^[0-9a-f-]{36}$/i', $id)) {
        fail(400, 'invalid_id');
    }
    return $id;
}

/** The learning task behind a job, or null when the job is for something else. */
function taskOf(PDO $pdo, array $job): ?array
{
    if (($job['entity_type'] ?? null) !== 'learning_task' || !$job['entity_id']) {
        return null;
    }
    $t = run(
        $pdo,
        'SELECT `id`, `owner_id`, `kind`, `status`, `input` FROM `learning_tasks` WHERE `id` = ? AND `tenant_id` = ?',
        [$job['entity_id'], $job['tenant_id']]
    )->fetch();
    return $t ?: null;
}

/** An active job, or a 404/409 the worker can act on. */
function activeJob(PDO $pdo, string $id): array
{
    $job = run($pdo, 'SELECT `id`, `tenant_id`, `entity_type`, `entity_id`, `status`, `attempts`, `max_attempts` FROM `jobs` WHERE `id` = ?', [$id])->fetch();
    if (!$job) {
        fail(404, 'job_not_found');
    }
    if ($job['status'] !== 'active') {
        fail(409, 'job_not_active', ['status' => $job['status']]);
    }
    return $job;
}

function finishTask(PDO $pdo, array $job, string $status, ?array $result, ?string $error): void
{
    if (($job['entity_type'] ?? null) !== 'learning_task' || !$job['entity_id']) {
        return;
    }
    // Only a task still in progress is updated: a teacher's cancel stays a cancel.
    $live = implode(',', array_fill(0, count(JOBS_LIVE_TASK), '?'));
    run(
        $pdo,
        "UPDATE `learning_tasks` SET `status` = ?, `result` = ?, `error` = ?, `updated_at` = UTC_TIMESTAMP(3)
          WHERE `id` = ? AND `tenant_id` = ? AND `status` IN ($live)",
        [$status, $result === null ? null : jsonText($result), $error, $job['entity_id'], $job['tenant_id'], ...JOBS_LIVE_TASK]
    );
}

/** Gives a silent worker's jobs back to the queue, or fails them when no attempts are left. */
function recoverStaleJobs(PDO $pdo, array $queues): void
{
    $in = implode(',', array_fill(0, count($queues), '?'));
    $stale = "`status` = 'active' AND `updated_at` < UTC_TIMESTAMP(3) - INTERVAL " . JOBS_STALE_MINUTES . ' MINUTE';
    $jobs = run(
        $pdo,
        "SELECT `id`, `tenant_id`, `entity_type`, `entity_id`, `attempts`, `max_attempts` FROM `jobs`
          WHERE $stale AND `queue` IN ($in) LIMIT 20",
        $queues
    )->fetchAll();
    foreach ($jobs as $job) {
        $retry = (int)$job['attempts'] < (int)$job['max_attempts'];
        $error = 'The AI worker stopped before it finished. Try again.';
        $pdo->beginTransaction();
        // Checked again here: the worker may have reported since the SELECT.
        $won = run(
            $pdo,
            $retry
                ? "UPDATE `jobs` SET `status` = 'queued', `error` = ?, `started_at` = NULL, `updated_at` = UTC_TIMESTAMP(3) WHERE `id` = ? AND $stale"
                : "UPDATE `jobs` SET `status` = 'failed', `error` = ?, `finished_at` = UTC_TIMESTAMP(3), `updated_at` = UTC_TIMESTAMP(3) WHERE `id` = ? AND $stale",
            [$error, $job['id']]
        )->rowCount() === 1;
        if ($won && !$retry) {
            finishTask($pdo, $job, 'failed', null, $error);
        }
        $pdo->commit();
    }
}

// ── Actions ────────────────────────────────────────────────────────────────
try {
    switch ($req['action'] ?? '') {
        case 'claim': {
            $queues = $req['queues'] ?? ['learning'];
            if (
                !is_array($queues) || $queues === []
                || count(array_filter($queues, 'is_string')) !== count($queues)
                || array_diff($queues, JOBS_QUEUES)
            ) {
                fail(400, 'invalid_queues', ['allowed' => JOBS_QUEUES]);
            }
            $queues = array_values(array_unique($queues));
            recoverStaleJobs($pdo, $queues);
            $in = implode(',', array_fill(0, count($queues), '?'));
            for ($try = 0; $try < JOBS_CLAIM_TRIES; $try++) {
                $job = run(
                    $pdo,
                    "SELECT `id`, `tenant_id`, `queue`, `entity_type`, `entity_id`, `payload`, `attempts`, `max_attempts`, `created_at`
                       FROM `jobs`
                      WHERE `status` = 'queued' AND `queue` IN ($in) AND `attempts` < `max_attempts`
                      ORDER BY `created_at` ASC
                      LIMIT 1",
                    $queues
                )->fetch();
                if (!$job) {
                    respond(200, ['ok' => true, 'job' => null]);
                }
                // Optimistic claim: whoever flips it from queued first owns it; the loser looks again.
                $won = run(
                    $pdo,
                    "UPDATE `jobs` SET `status` = 'active', `attempts` = `attempts` + 1, `error` = NULL,
                            `started_at` = UTC_TIMESTAMP(3), `updated_at` = UTC_TIMESTAMP(3)
                      WHERE `id` = ? AND `status` = 'queued'",
                    [$job['id']]
                )->rowCount() === 1;
                if (!$won) {
                    continue;
                }
                $task = taskOf($pdo, $job);
                if ($job['entity_type'] === 'learning_task' && (!$task || !in_array($task['status'], JOBS_LIVE_TASK, true))) {
                    // The teacher cancelled it or it expired while waiting: close the job, look again.
                    run(
                        $pdo,
                        "UPDATE `jobs` SET `status` = 'completed', `result` = ?, `finished_at` = UTC_TIMESTAMP(3), `updated_at` = UTC_TIMESTAMP(3) WHERE `id` = ?",
                        [jsonText(['skipped' => true, 'taskStatus' => $task['status'] ?? null]), $job['id']]
                    );
                    $try--;   // a skipped row is not a lost race
                    continue;
                }
                if ($task && $task['status'] === 'queued') {
                    run(
                        $pdo,
                        "UPDATE `learning_tasks` SET `status` = 'active', `updated_at` = UTC_TIMESTAMP(3) WHERE `id` = ? AND `tenant_id` = ? AND `status` = 'queued'",
                        [$task['id'], $job['tenant_id']]
                    );
                }
                $worker = is_string($req['worker'] ?? null) ? substr($req['worker'], 0, 40) : 'worker';
                error_log("lessoncloud jobs: {$worker} claimed {$job['id']} ({$job['queue']})");
                respond(200, ['ok' => true, 'job' => [
                    'id'          => $job['id'],
                    'tenantId'    => $job['tenant_id'],
                    'queue'       => $job['queue'],
                    'entityType'  => $job['entity_type'],
                    'entityId'    => $job['entity_id'],
                    'payload'     => decodeJson($job['payload']),
                    'attempt'     => (int)$job['attempts'] + 1,
                    'maxAttempts' => (int)$job['max_attempts'],
                    'createdAt'   => $job['created_at'],
                    'task'        => $task ? [
                        'id'      => $task['id'],
                        'ownerId' => $task['owner_id'],
                        'kind'    => $task['kind'],
                        'input'   => decodeJson($task['input']),
                    ] : null,
                ]]);
            }
            respond(200, ['ok' => true, 'job' => null, 'busy' => true]);
        }

        case 'progress': {
            $job = activeJob($pdo, jobId($req));
            $progress = $req['progress'] ?? null;
            $events = $req['events'] ?? [];
            if ($progress !== null && !is_array($progress)) {
                fail(400, 'invalid_progress');
            }
            if (!is_array($events) || !array_is_list($events) || count($events) > JOBS_MAX_EVENTS) {
                fail(400, 'invalid_events', ['max' => JOBS_MAX_EVENTS]);
            }
            foreach ($events as $e) {
                if (!is_array($e)) {
                    fail(400, 'invalid_events');
                }
            }
            $pdo->beginTransaction();
            // Touching updated_at keeps the job and task from being expired as abandoned.
            run($pdo, 'UPDATE `jobs` SET `updated_at` = UTC_TIMESTAMP(3) WHERE `id` = ?', [$job['id']]);
            $cancelled = false;
            if ($job['entity_type'] === 'learning_task' && $job['entity_id']) {
                $task = taskOf($pdo, $job);
                $cancelled = !$task || !in_array($task['status'], JOBS_LIVE_TASK, true);
                if (!$cancelled) {
                    run(
                        $pdo,
                        $progress === null
                            ? 'UPDATE `learning_tasks` SET `updated_at` = UTC_TIMESTAMP(3) WHERE `id` = ? AND `tenant_id` = ?'
                            : 'UPDATE `learning_tasks` SET `progress` = ?, `updated_at` = UTC_TIMESTAMP(3) WHERE `id` = ? AND `tenant_id` = ?',
                        $progress === null
                            ? [$job['entity_id'], $job['tenant_id']]
                            : [jsonText($progress), $job['entity_id'], $job['tenant_id']]
                    );
                    if ($task['kind'] === 'agent_turn') {
                        $ins = $pdo->prepare('INSERT INTO `learning_agent_events` (`tenant_id`, `run_id`, `payload`) VALUES (?, ?, ?)');
                        foreach ($events as $e) {
                            $ins->execute([$job['tenant_id'], $job['entity_id'], jsonText($e)]);
                        }
                    }
                }
            }
            $pdo->commit();
            respond(200, ['ok' => true, 'cancelled' => $cancelled]);
        }

        case 'complete': {
            $job = activeJob($pdo, jobId($req));
            $result = $req['result'] ?? null;
            if (!is_array($result)) {
                fail(400, 'invalid_result');
            }
            $pdo->beginTransaction();
            run(
                $pdo,
                "UPDATE `jobs` SET `status` = 'completed', `result` = ?, `error` = NULL, `finished_at` = UTC_TIMESTAMP(3), `updated_at` = UTC_TIMESTAMP(3) WHERE `id` = ?",
                [jsonText($result), $job['id']]
            );
            finishTask($pdo, $job, 'completed', $result, null);
            $pdo->commit();
            respond(200, ['ok' => true, 'status' => 'completed']);
        }

        case 'fail': {
            $job = activeJob($pdo, jobId($req));
            $error = clip(is_string($req['error'] ?? null) && $req['error'] !== '' ? $req['error'] : 'The work failed.');
            $retry = !empty($req['retry']) && (int)$job['attempts'] < (int)$job['max_attempts'];
            $pdo->beginTransaction();
            if ($retry) {
                // Back in the queue; the task stays active so the browser keeps waiting.
                run(
                    $pdo,
                    "UPDATE `jobs` SET `status` = 'queued', `error` = ?, `started_at` = NULL, `updated_at` = UTC_TIMESTAMP(3) WHERE `id` = ?",
                    [$error, $job['id']]
                );
            } else {
                run(
                    $pdo,
                    "UPDATE `jobs` SET `status` = 'failed', `error` = ?, `finished_at` = UTC_TIMESTAMP(3), `updated_at` = UTC_TIMESTAMP(3) WHERE `id` = ?",
                    [$error, $job['id']]
                );
                finishTask($pdo, $job, 'failed', null, $error);
            }
            $pdo->commit();
            respond(200, ['ok' => true, 'status' => $retry ? 'queued' : 'failed']);
        }

        default:
            fail(400, 'unknown_action', ['actions' => ['claim', 'progress', 'complete', 'fail']]);
    }
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('lessoncloud jobs: ' . $e->getMessage());
    fail(500, 'query_failed', ['code' => $e->errorInfo[1] ?? null]);
}
