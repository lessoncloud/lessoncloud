<?php
/**
 * LessonCloud database gateway.
 *
 * Runs on the GoDaddy cPanel host next to MySQL/MariaDB. GoDaddy blocks port 3306 from outside,
 * so the Next.js app on Railway sends its SQL here over HTTPS instead. This is not a backend: it
 * holds no app logic, it only runs the prepared statements Prisma sends and returns the rows.
 *
 * Same pattern as the ApexDevs gateway, with LessonCloud's own secrets and config, plus column
 * types in every result set (Prisma needs them to read values correctly).
 *
 * Request:  POST, JSON body
 *   { "statements": [ { "sql": "SELECT ... WHERE id = ?", "params": ["..."] } ],
 *     "transaction": false }
 * Headers:
 *   X-Gateway-Env        prod | staging   (picks the database and the secret)
 *   X-Gateway-Timestamp  unix seconds
 *   X-Gateway-Nonce      16-64 chars of [A-Za-z0-9_-], never reused
 *   X-Gateway-Signature  hex HMAC-SHA256 of "<env>\n<timestamp>\n<nonce>\n<sha256 hex of body>"
 *
 * Response:
 *   { "ok": true, "results": [ { "columns": [ {"name","type","flags"} ], "rows": [[...]],
 *                                "affectedRows": n, "insertId": "..." } ] }
 *   { "ok": false, "error": "...", ... }
 *
 * Upload to:   public_html/cenminds.com/lessoncloud/db/index.php  (with .htaccess)
 * Config at:   /home/<cpanel-user>/lessoncloud-gateway/config.php  (outside public_html)
 */
declare(strict_types=1);

const MAX_BODY_BYTES     = 8 * 1024 * 1024;
const MAX_STATEMENTS     = 100;
const MAX_CLOCK_SKEW_SEC = 60;
const NONCE_TTL_SEC      = 300;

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
// LC_GATEWAY_ALLOW_HTTP / LC_GATEWAY_CONFIG are server environment variables for local tests only;
// a request cannot set them. Leave them unset on cPanel.
if (!$https && getenv('LC_GATEWAY_ALLOW_HTTP') !== '1') {
    fail(403, 'https_required');
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    fail(405, 'method_not_allowed');
}

// Config lives outside public_html. Change this line if you put it elsewhere.
$configPath = getenv('LC_GATEWAY_CONFIG') ?: dirname(__DIR__, 4) . '/lessoncloud-gateway/config.php';
if (!is_readable($configPath)) {
    fail(500, 'gateway_not_configured');
}
$cfg = require $configPath;

$envName = $_SERVER['HTTP_X_GATEWAY_ENV'] ?? '';
$env = is_array($cfg['envs'] ?? null) ? ($cfg['envs'][$envName] ?? null) : null;
if (!is_array($env) || strlen((string)($env['secret'] ?? '')) < 32) {
    fail(401, 'unknown_env');
}

$body = file_get_contents('php://input', false, null, 0, MAX_BODY_BYTES + 1);
if ($body === false || strlen($body) > MAX_BODY_BYTES) {
    fail(413, 'body_too_large');
}

// ── Authentication ─────────────────────────────────────────────────────────
$ts    = $_SERVER['HTTP_X_GATEWAY_TIMESTAMP'] ?? '';
$nonce = $_SERVER['HTTP_X_GATEWAY_NONCE'] ?? '';
$sig   = strtolower($_SERVER['HTTP_X_GATEWAY_SIGNATURE'] ?? '');

if (!ctype_digit($ts) || abs(time() - (int)$ts) > MAX_CLOCK_SKEW_SEC) {
    fail(401, 'stale_or_missing_timestamp', ['serverTime' => time()]);
}
if (!preg_match('/^[A-Za-z0-9_-]{16,64}$/', $nonce)) {
    fail(401, 'bad_nonce');
}
$expected = hash_hmac('sha256', $envName . "\n" . $ts . "\n" . $nonce . "\n" . hash('sha256', $body), (string)$env['secret']);
if (!hash_equals($expected, $sig)) {
    fail(401, 'bad_signature');
}

// ── Database ───────────────────────────────────────────────────────────────
try {
    $pdo = new PDO(
        sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',
            $cfg['db_host'] ?? 'localhost',
            (int)($cfg['db_port'] ?? 3306),
            $env['db_name']
        ),
        $env['db_user'],
        $env['db_password'],
        [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_NUM,
            PDO::ATTR_EMULATE_PREPARES   => false,   // real prepares: one statement per call, typed results
            PDO::ATTR_STRINGIFY_FETCHES  => false,
            PDO::MYSQL_ATTR_INIT_COMMAND => "SET time_zone = '+00:00'",
        ]
    );
} catch (PDOException $e) {
    error_log('lessoncloud gateway: db connect failed: ' . $e->getMessage());
    fail(503, 'database_unavailable');
}

// Replay protection: each nonce is accepted once.
try {
    $pdo->prepare('INSERT INTO `_gateway_nonces` (`nonce`, `expires_at`) VALUES (?, UTC_TIMESTAMP() + INTERVAL ? SECOND)')
        ->execute([$nonce, NONCE_TTL_SEC]);
} catch (PDOException $e) {
    if (($e->errorInfo[1] ?? 0) === 1062) {
        fail(401, 'replayed_request');
    }
    error_log('lessoncloud gateway: nonce store failed: ' . $e->getMessage());
    fail(503, 'database_unavailable');
}
if (random_int(1, 100) === 1) {
    $pdo->exec('DELETE FROM `_gateway_nonces` WHERE `expires_at` < UTC_TIMESTAMP()');
}

// ── Request ────────────────────────────────────────────────────────────────
$req = json_decode($body, true);
if (!is_array($req)) {
    fail(400, 'invalid_json');
}
$statements = $req['statements'] ?? [];
if (!is_array($statements) || !array_is_list($statements) || $statements === [] || count($statements) > MAX_STATEMENTS) {
    fail(400, 'invalid_statements');
}
$useTx = !empty($req['transaction']);

/** Column name, MySQL type and flags, so the client can convert values. */
function columnsOf(PDOStatement $st): array
{
    $cols = [];
    for ($i = 0, $n = $st->columnCount(); $i < $n; $i++) {
        $m = $st->getColumnMeta($i) ?: [];
        $cols[] = [
            'name'  => (string)($m['name'] ?? "col$i"),
            'type'  => (string)($m['native_type'] ?? 'VAR_STRING'),
            'flags' => array_values($m['flags'] ?? []),
            'len'   => (int)($m['len'] ?? 0),
        ];
    }
    return $cols;
}

$results = [];
$index = -1;
try {
    if ($useTx) {
        $pdo->beginTransaction();
    }
    foreach ($statements as $index => $s) {
        $sql = $s['sql'] ?? null;
        $params = $s['params'] ?? [];
        if (!is_string($sql) || $sql === '' || !is_array($params) || !array_is_list($params)) {
            throw new InvalidArgumentException('invalid_statement');
        }
        $st = $pdo->prepare($sql);
        foreach ($params as $i => $v) {
            if ($v === null) {
                $st->bindValue($i + 1, null, PDO::PARAM_NULL);
            } elseif (is_bool($v)) {
                $st->bindValue($i + 1, $v ? 1 : 0, PDO::PARAM_INT);
            } elseif (is_int($v)) {
                $st->bindValue($i + 1, $v, PDO::PARAM_INT);
            } elseif (is_array($v)) {
                // Objects/arrays go to JSON columns.
                $st->bindValue($i + 1, json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), PDO::PARAM_STR);
            } else {
                $st->bindValue($i + 1, (string)$v, PDO::PARAM_STR);
            }
        }
        $st->execute();
        $result = ['affectedRows' => 0, 'insertId' => null];
        if ($st->columnCount() > 0) {
            $cols = columnsOf($st);
            $rows = $st->fetchAll();
            // 64-bit integers go out as strings: JavaScript numbers lose precision past 2^53.
            $big = [];
            foreach ($cols as $c => $col) {
                if ($col['type'] === 'LONGLONG') {
                    $big[] = $c;
                }
            }
            if ($big) {
                foreach ($rows as &$row) {
                    foreach ($big as $c) {
                        if (is_int($row[$c])) {
                            $row[$c] = (string)$row[$c];
                        }
                    }
                }
                unset($row);
            }
            $result['columns'] = $cols;
            $result['rows'] = $rows;
        } else {
            $result['affectedRows'] = $st->rowCount();
            $id = $pdo->lastInsertId();
            $result['insertId'] = ($id === false || $id === '0') ? null : $id;
        }
        $results[] = $result;
        $st->closeCursor();
    }
    if ($useTx) {
        $pdo->commit();
    }
} catch (Throwable $e) {
    if ($useTx && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    if ($e instanceof PDOException) {
        fail(400, 'query_failed', [
            'statementIndex' => $index,
            'sqlState'       => $e->errorInfo[0] ?? (string)$e->getCode(),
            'code'           => $e->errorInfo[1] ?? null,
            'message'        => $e->errorInfo[2] ?? $e->getMessage(),
        ]);
    }
    fail(400, $e->getMessage() === 'invalid_statement' ? 'invalid_statement' : 'request_failed', ['statementIndex' => $index]);
}

respond(200, ['ok' => true, 'results' => $results]);
