<?php
/**
 * LessonCloud database backup. Run once a day on the database PC (WINDOWS-BACKUP-SETUP.md).
 *
 * Writes one compressed file for each database, checks that each is complete, copies them to a second
 * place, removes old ones, and records the run in `backup_runs`, which the admin portal shows.
 *
 * Run:   php backup.php            make a backup
 *        php backup.php --check    check the settings and the login, and change nothing
 *
 * Config: backup-config.php beside the gateway's config.php, or the path in LC_BACKUP_CONFIG.
 */
declare(strict_types=1);

const KEEP_AT_LEAST = 3;
const FILE_PATTERN = '/^lessoncloud-[A-Za-z0-9_]+-(\d{8}-\d{6})\.sql\.gz$/';

function say(string $text): void
{
    echo gmdate('Y-m-d H:i:s') . 'Z ' . $text . PHP_EOL;
}

function uuid(): string
{
    $b = random_bytes(16);
    $b[6] = chr(ord($b[6]) & 0x0f | 0x40);
    $b[8] = chr(ord($b[8]) & 0x3f | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
}

/** Dumps one database into $target. Returns how many tables the file creates. */
function dump(array $c, string $optionFile, string $database, string $target): int
{
    $command = [
        $c['mysqldump'], '--defaults-extra-file=' . $optionFile, '--single-transaction', '--quick', '--triggers',
        '--no-tablespaces', '--hex-blob', '--loose-set-gtid-purged=OFF', '--default-character-set=utf8mb4', $database,
    ];
    $errors = tempnam(sys_get_temp_dir(), 'lcb');
    $process = proc_open($command, [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['file', $errors, 'w']], $pipes, null, null, ['bypass_shell' => true]);
    if (!is_resource($process)) {
        throw new RuntimeException('mysqldump did not start. Check the mysqldump path.');
    }
    fclose($pipes[0]);
    $gz = gzopen($target, 'wb6');
    if (!$gz) {
        throw new RuntimeException('The backup file could not be created.');
    }
    $written = true;
    while (!feof($pipes[1])) {
        $chunk = fread($pipes[1], 1 << 20);
        if ($chunk !== false && $chunk !== '' && gzwrite($gz, $chunk) !== strlen($chunk)) {
            $written = false;
            break;
        }
    }
    fclose($pipes[1]);
    $closed = gzclose($gz);
    $code = proc_close($process);
    $said = trim((string) file_get_contents($errors));
    @unlink($errors);
    if (!$written || !$closed) {
        throw new RuntimeException('The backup could not be written. Is the disk full?');
    }
    if ($code !== 0) {
        throw new RuntimeException("mysqldump failed ($code): " . substr($said, 0, 300));
    }
    // Read the file back: this checks the compression, that the end is there, and counts the tables.
    $gz = gzopen($target, 'rb');
    $tables = 0;
    $last = '';
    $lineStart = true;
    while (($line = gzgets($gz, 65536)) !== false) {
        if ($lineStart && str_starts_with($line, 'CREATE TABLE ')) {
            $tables++;
        }
        $lineStart = str_ends_with($line, "\n");
        if (trim($line) !== '') {
            $last = $line;
        }
    }
    gzclose($gz);
    if (!str_contains($last, 'Dump completed')) {
        throw new RuntimeException("The backup of $database is incomplete.");
    }
    return $tables;
}

/** Removes backups older than the limit, but never the newest few. */
function clean(string $folder, int $keepDays): void
{
    $runs = [];
    foreach (scandir($folder) ?: [] as $name) {
        if (preg_match(FILE_PATTERN, $name, $m)) {
            $runs[$m[1]][] = $name;
        }
    }
    krsort($runs);
    $limit = gmdate('Ymd-His', time() - $keepDays * 86400);
    foreach (array_slice($runs, KEEP_AT_LEAST, null, true) as $stamp => $names) {
        if (strcmp((string) $stamp, $limit) < 0) {
            foreach ($names as $name) {
                @unlink($folder . DIRECTORY_SEPARATOR . $name);
            }
        }
    }
}

$path = getenv('LC_BACKUP_CONFIG') ?: dirname(__DIR__) . DIRECTORY_SEPARATOR . 'backup-config.php';
if (!is_file($path)) {
    say("No settings file at $path");
    exit(1);
}
$c = require $path;
$checking = in_array('--check', $argv, true);
$pdo = null;
$id = uuid();
$made = [];
$names = [];
$optionFile = null;
try {
    $pdo = new PDO(
        "mysql:host={$c['db_host']};port={$c['db_port']};dbname={$c['databases'][0]};charset=utf8mb4",
        $c['db_user'],
        $c['db_password'],
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 10],
    );
    // A missing second folder must not stop the backup itself; that is recorded further down.
    foreach (array_filter([$c['folder'], $checking ? $c['second_copy'] ?? '' : '']) as $folder) {
        if (!is_dir($folder) || !is_writable($folder)) {
            throw new RuntimeException("The folder $folder is missing or can't be written to.");
        }
    }
    if (!is_file($c['mysqldump'])) {
        throw new RuntimeException('mysqldump was not found. Check its path in the settings.');
    }
    $expected = [];
    $count = $pdo->prepare("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = ? AND table_type = 'BASE TABLE'");
    foreach ($c['databases'] as $database) {
        $count->execute([$database]);
        $expected[$database] = (int) $count->fetchColumn();
        if (!$expected[$database]) {
            throw new RuntimeException("The database $database has no tables this login can see.");
        }
    }
    if ($checking) {
        $pdo->query('SELECT COUNT(*) FROM backup_runs');
        foreach ($expected as $database => $n) {
            say("$database: OK, $n tables");
        }
        say(($c['second_copy'] ?? '') !== '' ? 'Second copy: ' . $c['second_copy'] : 'WARNING: no second copy is set. One broken disk would lose the data and its backups.');
        exit(0);
    }
    $pdo->prepare("INSERT INTO backup_runs (id, status, started_at) VALUES (?, 'running', UTC_TIMESTAMP(3))")->execute([$id]);

    // In a file of its own, because a password on the command line can be seen by other programs.
    $optionFile = tempnam(sys_get_temp_dir(), 'lcb');
    chmod($optionFile, 0600);
    $quote = fn (string $v): string => '"' . addcslashes($v, "\\\"") . '"';
    file_put_contents($optionFile, "[client]\nhost={$c['db_host']}\nport={$c['db_port']}\nuser={$quote($c['db_user'])}\npassword={$quote($c['db_password'])}\n");

    $stamp = gmdate('Ymd-His');
    $tables = 0;
    $bytes = 0;
    foreach ($c['databases'] as $database) {
        $name = "lessoncloud-$database-$stamp.sql.gz";
        // Named as finished only once it has been checked.
        $partial = $c['folder'] . DIRECTORY_SEPARATOR . "$name.partial";
        $made[] = $partial;
        $found = dump($c, $optionFile, $database, $partial);
        if ($found < $expected[$database]) {
            throw new RuntimeException("The backup of $database has $found of {$expected[$database]} tables.");
        }
        $final = $c['folder'] . DIRECTORY_SEPARATOR . $name;
        if (!rename($partial, $final)) {
            throw new RuntimeException('The finished backup could not be renamed.');
        }
        $tables += $found;
        $bytes += (int) filesize($final);
        $names[] = $name;
        say("$name: $found tables, " . number_format(filesize($final)) . ' bytes');
    }
    $copied = 0;
    $problem = null;
    if (($c['second_copy'] ?? '') !== '') {
        try {
            foreach ($names as $name) {
                $from = $c['folder'] . DIRECTORY_SEPARATOR . $name;
                $to = $c['second_copy'] . DIRECTORY_SEPARATOR . $name;
                $made[] = "$to.partial";
                if (!@copy($from, "$to.partial") || hash_file('sha256', $from) !== hash_file('sha256', "$to.partial") || !rename("$to.partial", $to)) {
                    throw new RuntimeException('The backup is done, but its second copy failed.');
                }
            }
            $copied = 1;
        } catch (Throwable $e) {
            $problem = $e->getMessage();
        }
    }
    $pdo = new PDO(
        "mysql:host={$c['db_host']};port={$c['db_port']};dbname={$c['databases'][0]};charset=utf8mb4",
        $c['db_user'],
        $c['db_password'],
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION],
    );
    $pdo->prepare("UPDATE backup_runs SET status = 'done', finished_at = UTC_TIMESTAMP(3), file_name = ?, bytes = ?, table_count = ?, second_copy = ?, error = ? WHERE id = ?")
        ->execute([implode(', ', $names), $bytes, $tables, $copied, $problem, $id]);
    clean($c['folder'], (int) $c['keep_days']);
    if ($copied) {
        clean($c['second_copy'], (int) $c['keep_days']);
    }
    say($problem ?? 'Backup finished.');
    $exit = $problem ? 1 : 0;
} catch (Throwable $e) {
    say('FAILED: ' . $e->getMessage());
    $exit = 1;
    if ($pdo && !$checking) {
        try {
            $pdo->prepare("INSERT INTO backup_runs (id, status, started_at, finished_at, error) VALUES (?, 'failed', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3), ?)
                ON DUPLICATE KEY UPDATE status = 'failed', finished_at = UTC_TIMESTAMP(3), error = ?")
                ->execute([$id, substr($e->getMessage(), 0, 500), substr($e->getMessage(), 0, 500)]);
        } catch (Throwable) {
            say('The failure could not be recorded in the database.');
        }
    }
} finally {
    if ($optionFile) {
        @unlink($optionFile);
    }
    foreach ($made as $file) {
        if (is_file($file)) {
            @unlink($file);
        }
    }
}
exit($exit);
