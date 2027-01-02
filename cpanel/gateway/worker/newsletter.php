<?php
/**
 * Sends an approved newsletter on time. Windows runs this every minute (WINDOWS-NEWSLETTER-SETUP.md), because
 * the website's own schedule runs only once a day.
 *
 * It only asks the website to check. The website decides what is due and sends nothing that isn't approved.
 *
 * Run:   php newsletter.php            check now; does nothing outside Monday UTC
 *        php newsletter.php --check    try the address and the secret on any day; an approved issue that is due is sent
 *
 * Config: newsletter-config.php beside the gateway's config.php, or the path in LC_NEWSLETTER_CONFIG.
 */
declare(strict_types=1);

function say(string $text): void
{
    echo gmdate('Y-m-d H:i:s') . 'Z ' . $text . PHP_EOL;
}

$check = in_array('--check', $argv, true);
// Monday in UTC: 5:30 am on Monday to 5:30 am on Tuesday in India.
if (!$check && gmdate('N') !== '1') {
    exit(0);
}

$path = getenv('LC_NEWSLETTER_CONFIG') ?: dirname(__DIR__) . DIRECTORY_SEPARATOR . 'newsletter-config.php';
if (!is_readable($path)) {
    say("Config not found at $path. Copy newsletter-config.sample.php there and fill it in.");
    exit(1);
}
$c = require $path;
$url = (string) ($c['url'] ?? '');
$secret = trim((string) ($c['secret'] ?? ''));
if ($secret === '' || !preg_match('~^https://[a-z0-9.-]+/~', $url)) {
    say('newsletter-config.php needs an https address and the secret.');
    exit(1);
}

$ch = curl_init($url);
curl_setopt_array($ch, [
    CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $secret, 'Accept: application/json'],
    CURLOPT_RETURNTRANSFER => true,
    // Never follow a redirect: it could carry the secret to another address.
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_CONNECTTIMEOUT => 15,
    CURLOPT_TIMEOUT => 290,
    CURLOPT_USERAGENT => 'LessonCloud-Newsletter/1.0',
]);
$body = curl_exec($ch);
$status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
$error = curl_error($ch);

if ($body === false) {
    say('The website could not be reached: ' . $error);
    exit(1);
}
if ($status === 404) {
    say('Refused (404). The secret is not the CRON_SECRET of the web service, or the address is wrong.');
    exit(1);
}
$answer = json_decode((string) $body, true);
if ($status !== 200 || !is_array($answer) || !isset($answer['sent'])) {
    say("The website answered $status. The next run tries again.");
    exit(1);
}
// Quiet when there was nothing to do, so the log stays short.
if ($check || (int) $answer['sent'] > 0) {
    say($check ? 'OK. The website accepted the secret. Copies sent: ' . (int) $answer['sent'] . '.' : (int) $answer['sent'] . ' copies sent.');
}
