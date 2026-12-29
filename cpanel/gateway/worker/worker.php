<?php
/**
 * LessonCloud AI worker.
 *
 * The web app never runs AI and never holds the AI key (AGENTS.md). It writes a queued row on the
 * `ai_enrichment` queue and waits. This worker claims those rows through jobs.php, asks the
 * LessonCloud AI service (API.md at the repository root) and posts the answer back with jobs.php.
 * It does not get the SQL gateway secret: only the jobs token and the AI key.
 *
 * Run:   php worker.php            keep claiming work until stopped (Ctrl+C)
 *        php worker.php --once     handle at most one job, then exit (for testing)
 *        php worker.php --check    check the jobs endpoint and the AI service, then exit
 *
 * Config: worker-config.php beside the gateway's config.php, or the path in LC_WORKER_CONFIG.
 * Start two or three copies to answer several teachers at once; each claims its own jobs.
 *
 * Job payloads the web app sends (apps/web/server/api/lib/ai.ts):
 *   { "type": "chat", "messages": [...], "json": bool, "maxTokens"?: int, "temperature"?: float,
 *     "timeoutSeconds"?: int,
 *     "progress"?: bool,   post the answer while it is written
 *     "library"?: {"query", "class", "board"?, "country"?, "subject"?, "limit"} }   textbook passages (API.md of the AI service)
 *   -> result { "text": "...", "usage"?: { "input": int, "output": int },
 *               "books"?: [{ "title", "pages" }] ([] when nothing fitted) or "refused" }
 *   { "type": "image", "prompt": "...", "size"?: "1024x1024" }
 *   -> result { "mime": "image/png", "base64": "...", "bytes": int, "size": "WxH" }
 *   { "type": "speech", "text": "...", "voice"?: "Mary" }
 *   -> result { "mime": "audio/wav", "base64": "...", "bytes": int, "voice": string|null }
 *   Files come back inline because jobs.php accepts at most 4 MB per request; larger ones fail.
 */
declare(strict_types=1);

const WORKER_QUEUES = ['ai_enrichment'];
const IDLE_SLEEP_US = 900_000;      // between empty claims
const ERROR_SLEEP_S = 5;            // after the jobs endpoint itself failed
const PROGRESS_EVERY_S = 1.2;       // between posts of an answer that is still being written
const MAX_FILE_BASE64 = 3_000_000;  // stays under jobs.php's 4 MB request limit

$once = in_array('--once', $argv, true);
$checkOnly = in_array('--check', $argv, true);

$configPath = getenv('LC_WORKER_CONFIG') ?: dirname(__DIR__) . DIRECTORY_SEPARATOR . 'worker-config.php';
if (!is_readable($configPath)) {
    fwrite(STDERR, "Worker config not found at {$configPath}. Copy worker-config.sample.php there and fill it in.\n");
    exit(1);
}
$cfg = require $configPath;
foreach (['jobs_url', 'jobs_env', 'jobs_token', 'ai_url', 'ai_key'] as $key) {
    if (!is_string($cfg[$key] ?? null) || $cfg[$key] === '') {
        fwrite(STDERR, "worker-config.php is missing '{$key}'.\n");
        exit(1);
    }
}
if (!function_exists('curl_init')) {
    fwrite(STDERR, "PHP's curl extension is off. Enable extension=curl in php.ini.\n");
    exit(1);
}
$workerName = substr((string)($cfg['name'] ?? gethostname() ?: 'worker'), 0, 30) . '#' . getmypid();
$aiBase = preg_replace('#/v1/?$#', '', rtrim($cfg['ai_url'], '/'));

function logLine(string $text): void
{
    fwrite(STDOUT, gmdate('Y-m-d H:i:s') . "Z  {$text}\n");
}

/** POST/GET JSON. Returns [status, decoded body or null, error text, books used or null]. Never throws. */
function http(string $method, string $url, array $headers, ?array $body, int $timeout): array
{
    $ch = curl_init($url);
    $h = ['Accept: application/json'];
    foreach ($headers as $k => $v) {
        $h[] = "{$k}: {$v}";
    }
    if ($body !== null) {
        $h[] = 'Content-Type: application/json';
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }
    $books = null;
    curl_setopt($ch, CURLOPT_HEADERFUNCTION, static function ($ch, string $line) use (&$books): int {
        // The AI service lists the textbook pages it gave the model in this header.
        if (stripos($line, 'X-LessonCloud-Sources:') === 0) {
            $books = json_decode(trim(substr($line, 22)), true);
        }
        return strlen($line);
    });
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST  => $method,
        CURLOPT_HTTPHEADER     => $h,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT        => $timeout,
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    $raw = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $error = $raw === false ? curl_error($ch) : '';
    $data = is_string($raw) ? json_decode($raw, true) : null;
    return [$status, is_array($data) ? $data : null, $error, is_array($books) ? array_slice($books, 0, 20) : null];
}

function jobs(string $action, array $fields = []): array
{
    global $cfg;
    return http('POST', $cfg['jobs_url'], [
        'X-Jobs-Env'    => $cfg['jobs_env'],
        'Authorization' => 'Bearer ' . $cfg['jobs_token'],
    ], ['action' => $action] + $fields, 30);
}

function ai(string $method, string $path, ?array $body, int $timeout): array
{
    global $cfg, $aiBase;
    return http($method, $aiBase . $path, ['Authorization' => 'Bearer ' . $cfg['ai_key']], $body, $timeout);
}

/** POST JSON, read the raw answer (a WAV file). Returns [status, body, content type, error]. */
function aiRaw(string $path, array $body, int $timeout): array
{
    global $cfg, $aiBase;
    $ch = curl_init($aiBase . $path);
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_HTTPHEADER     => ['Authorization: Bearer ' . $cfg['ai_key'], 'Content-Type: application/json'],
        CURLOPT_POSTFIELDS     => json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT        => $timeout,
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    $raw = curl_exec($ch);
    return [
        (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE),
        is_string($raw) ? $raw : '',
        (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE),
        $raw === false ? curl_error($ch) : '',
    ];
}

/**
 * POST a chat request and read the answer as it is written (server-sent events). `$onText` gets the
 * whole text so far and returns false to stop. Returns [status, text, usage, error body, error text].
 */
function aiStream(array $body, int $timeout, callable $onText): array
{
    global $cfg, $aiBase;
    $text = '';
    $usage = null;
    $raw = '';
    $buffer = '';
    $broken = null;
    $ch = curl_init($aiBase . '/v1/chat/completions');
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_HTTPHEADER     => ['Authorization: Bearer ' . $cfg['ai_key'], 'Content-Type: application/json', 'Accept: text/event-stream'],
        CURLOPT_POSTFIELDS     => json_encode(
            $body + ['stream' => true, 'stream_options' => ['include_usage' => true]],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
        ),
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT        => $timeout,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_WRITEFUNCTION  => function ($ch, string $chunk) use (&$text, &$usage, &$raw, &$buffer, &$broken, $onText): int {
            if ((int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE) !== 200) {
                $raw .= $chunk;
                return strlen($chunk);
            }
            $buffer .= $chunk;
            $before = strlen($text);
            while (($end = strpos($buffer, "\n")) !== false) {
                $line = trim(substr($buffer, 0, $end));
                $buffer = substr($buffer, $end + 1);
                if (!str_starts_with($line, 'data:')) {
                    continue;
                }
                $data = json_decode(trim(substr($line, 5)), true);
                if (!is_array($data)) {
                    continue;   // "[DONE]"
                }
                if (isset($data['error'])) {
                    $broken = is_array($data['error']) ? (string)($data['error']['message'] ?? '') : (string)$data['error'];
                    return 0;
                }
                $piece = $data['choices'][0]['delta']['content'] ?? '';
                $text .= is_string($piece) ? $piece : '';
                $usage = is_array($data['usage'] ?? null) ? $data['usage'] : $usage;
            }
            return strlen($text) > $before && $onText($text) === false ? 0 : strlen($chunk);
        },
    ]);
    $ok = curl_exec($ch);
    $error = $broken ?? ($ok === false ? curl_error($ch) : '');
    return [(int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE), $text, $usage, $raw, $error];
}

/** A failure the worker reports; `retry` puts the job back in the queue if attempts remain. */
final class JobFailure extends Exception
{
    public function __construct(string $message, public readonly bool $retry)
    {
        parent::__construct($message);
    }
}

function aiFailure(int $status, ?array $data, string $error): JobFailure
{
    if ($status === 0) {
        return new JobFailure('The AI service could not be reached: ' . substr($error, 0, 120), true);
    }
    $message = is_array($data['error'] ?? null) ? (string)($data['error']['message'] ?? '') : '';
    $text = 'The AI service answered ' . $status . ($message !== '' ? ': ' . substr($message, 0, 140) : '.');
    // Busy, offline or rate-limited: worth another attempt. A bad request is not.
    return new JobFailure($text, $status === 429 || $status >= 500);
}

/** Token counts, when the service reports them, let the app charge credits exactly. */
function chatResult(string $text, mixed $usage): array
{
    $result = ['text' => $text];
    if (is_array($usage) && is_int($usage['prompt_tokens'] ?? null) && is_int($usage['completion_tokens'] ?? null)) {
        $result['usage'] = ['input' => $usage['prompt_tokens'], 'output' => $usage['completion_tokens']];
    }
    return $result;
}

function runChat(array $p, string $jobId): array
{
    $messages = $p['messages'] ?? null;
    if (!is_array($messages) || $messages === [] || !array_is_list($messages)) {
        throw new JobFailure('The chat request has no messages.', false);
    }
    $body = ['messages' => $messages, 'reasoning_effort' => 'none'];
    if (!empty($p['json'])) {
        $body['response_format'] = ['type' => 'json_object'];
    }
    if (is_int($p['maxTokens'] ?? null) && $p['maxTokens'] > 0) {
        $body['max_tokens'] = min($p['maxTokens'], 16000);
    }
    if (is_int($p['temperature'] ?? null) || is_float($p['temperature'] ?? null)) {
        $body['temperature'] = max(0, min(2, (float)$p['temperature']));
    }
    $timeout = is_int($p['timeoutSeconds'] ?? null) ? max(10, min(300, $p['timeoutSeconds'])) : 90;
    $library = $p['library'] ?? null;
    if (is_array($library) && $library !== []) {
        $body['library'] = $library;
    }
    if (!empty($p['progress'])) {
        $posted = microtime(true);
        $wanted = true;
        [$status, $text, $usage, $raw, $error] = aiStream($body, $timeout, function (string $soFar) use ($jobId, &$posted, &$wanted): bool {
            if (microtime(true) - $posted >= PROGRESS_EVERY_S) {
                // Only a "no longer active" answer matters; a missed post is made up by the next one.
                [$answered] = jobs('progress', ['id' => $jobId, 'progress' => ['partial' => $soFar]]);
                $wanted = $answered !== 409;
                $posted = microtime(true);
            }
            return $wanted;
        });
        if (!$wanted) {
            throw new JobFailure('The app stopped waiting for this answer.', false);
        }
        if ($status === 200 && $error !== '') {
            throw new JobFailure('The AI answer stopped before it was finished: ' . substr($error, 0, 120), true);
        }
        if ($status === 200 && trim($text) !== '') {
            return chatResult($text, $usage);
        }
        if ($status === 0 || $status === 429 || $status >= 500) {
            $data = json_decode($raw, true);
            throw aiFailure($status, is_array($data) ? $data : null, $error);
        }
        // Streaming was refused or gave nothing: ask again the plain way.
    }
    [$status, $data, $error, $books] = ai('POST', '/v1/chat/completions', $body, $timeout);
    if (isset($body['library']) && ($status === 400 || $status === 403)) {
        // The textbooks were refused. A lesson without them is better than no lesson.
        logLine("textbooks not used: HTTP {$status} " . substr((string)($data['error']['message'] ?? ''), 0, 140));
        unset($body['library']);
        $books = 'refused';
        [$status, $data, $error] = ai('POST', '/v1/chat/completions', $body, $timeout);
    }
    if ($status !== 200 || !$data) {
        throw aiFailure($status, $data, $error);
    }
    $text = $data['choices'][0]['message']['content'] ?? '';
    if (!is_string($text) || trim($text) === '') {
        throw new JobFailure('The AI service returned an empty answer.', true);
    }
    $result = chatResult($text, $data['usage'] ?? null);
    if (is_array($library) && $library !== [] && $books !== null) {
        $result['books'] = $books;
    }
    return $result;
}

function fileResult(string $bytes, string $mime, array $extra): array
{
    $base64 = base64_encode($bytes);
    if (strlen($base64) > MAX_FILE_BASE64) {
        throw new JobFailure('The generated file is too large to return (' . strlen($bytes) . ' bytes).', false);
    }
    return ['mime' => $mime, 'base64' => $base64, 'bytes' => strlen($bytes)] + $extra;
}

function runImage(array $p): array
{
    $prompt = trim((string)($p['prompt'] ?? ''));
    if ($prompt === '' || mb_strlen($prompt) > 4000) {
        throw new JobFailure('The image request needs a prompt of 1 to 4000 characters.', false);
    }
    $size = (string)($p['size'] ?? '1024x1024');
    if (!preg_match('/^(\d{3,4})x(\d{3,4})$/', $size, $m) || $m[1] < 256 || $m[2] < 256 || $m[1] > 2048 || $m[2] > 2048) {
        throw new JobFailure('Image size must be WxH with each side 256 to 2048.', false);
    }
    [$status, $data, $error] = ai('POST', '/v1/images/generations', ['prompt' => $prompt, 'size' => $size, 'n' => 1], 180);
    if ($status !== 200 || !$data) {
        throw aiFailure($status, $data, $error);
    }
    $png = base64_decode((string)($data['data'][0]['b64_json'] ?? ''), true);
    if ($png === false || $png === '') {
        throw new JobFailure('The AI service returned no image.', true);
    }
    return fileResult($png, 'image/png', ['size' => $size]);
}

function runSpeech(array $p): array
{
    $text = trim((string)($p['text'] ?? ''));
    if ($text === '' || mb_strlen($text) > 20000) {
        throw new JobFailure('The speech request needs text of 1 to 20000 characters.', false);
    }
    $voice = isset($p['voice']) && is_string($p['voice']) && $p['voice'] !== '' ? substr($p['voice'], 0, 40) : null;
    $body = ['input' => $text] + ($voice ? ['voice' => $voice] : []);
    [$status, $raw, $type, $error] = aiRaw('/v1/audio/speech', $body, 240);
    if ($status !== 200) {
        $data = json_decode($raw, true);
        throw aiFailure($status, is_array($data) ? $data : null, $error);
    }
    if (strncmp($raw, 'RIFF', 4) !== 0) {
        throw new JobFailure('The AI service did not return a WAV file' . ($type ? " ({$type})." : '.'), true);
    }
    return fileResult($raw, 'audio/wav', ['voice' => $voice]);
}

function handle(array $job): void
{
    $payload = is_array($job['payload'] ?? null) ? $job['payload'] : [];
    $type = (string)($payload['type'] ?? '');
    $started = microtime(true);
    try {
        $result = match ($type) {
            'chat'   => runChat($payload, (string)$job['id']),
            'image'  => runImage($payload),
            'speech' => runSpeech($payload),
            default => throw new JobFailure("This worker does not know the job type '{$type}'.", false),
        };
        [$status, $data] = jobs('complete', ['id' => $job['id'], 'result' => $result]);
        $took = round(microtime(true) - $started, 1);
        if ($status === 200) {
            logLine("done   {$job['id']}  {$type}  {$took}s");
        } elseif ($status === 409) {
            // The web app stopped waiting (it closes calls nobody is waiting for). Nothing to do.
            logLine("late   {$job['id']}  {$type}  {$took}s  (the app had stopped waiting)");
        } else {
            logLine("could not post the result for {$job['id']}: HTTP {$status} " . json_encode($data));
        }
    } catch (JobFailure $e) {
        [$status, $data] = jobs('fail', ['id' => $job['id'], 'error' => $e->getMessage(), 'retry' => $e->retry]);
        $state = $data['status'] ?? "HTTP {$status}";
        logLine("failed {$job['id']}  {$type}  {$e->getMessage()}  -> {$state}");
    }
}

// ── --check ────────────────────────────────────────────────────────────────
if ($checkOnly) {
    [$s1, $d1] = ai('GET', '/v1/models', null, 20);
    $models = array_map(fn ($m) => ($m['id'] ?? '?') . (($m['ready'] ?? false) ? '' : ' (not ready)'), $d1['data'] ?? []);
    echo $s1 === 200 ? 'AI service: OK, models: ' . implode(', ', $models) . "\n" : "AI service: FAILED, HTTP {$s1}\n";
    // Lessons still work without the textbooks, so this doesn't fail the check.
    [$s3] = ai('POST', '/v1/library/search', ['query' => 'irrigation', 'class' => 10, 'limit' => 1], 60);
    echo match ($s3) {
        200     => "Textbooks: OK\n",
        403     => "Textbooks: REFUSED. Give this key the permission Embeddings in the AI control panel.\n",
        default => "Textbooks: FAILED, HTTP {$s3}\n",
    };
    // An unknown action proves the token and env without touching any job.
    [$s2, $d2] = jobs('ping');
    $ok = $s2 === 400 && ($d2['error'] ?? '') === 'unknown_action';
    echo $ok ? "Jobs endpoint: OK\n" : "Jobs endpoint: FAILED, HTTP {$s2} " . json_encode($d2) . "\n";
    exit($s1 === 200 && $ok ? 0 : 1);
}

// ── Main loop ──────────────────────────────────────────────────────────────
logLine("worker {$workerName} started; queues " . implode(', ', WORKER_QUEUES));
while (true) {
    [$status, $data, $error] = jobs('claim', ['queues' => WORKER_QUEUES, 'worker' => $workerName]);
    if ($status !== 200 || !is_array($data)) {
        logLine("claim failed: HTTP {$status} " . ($error !== '' ? $error : json_encode($data)));
        sleep(ERROR_SLEEP_S);
        continue;
    }
    $job = $data['job'] ?? null;
    if (is_array($job)) {
        handle($job);
        if ($once) {
            break;
        }
        continue;
    }
    if ($once) {
        logLine('no work waiting');
        break;
    }
    usleep(IDLE_SLEEP_US);
}
