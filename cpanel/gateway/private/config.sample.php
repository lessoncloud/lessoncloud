<?php
/*
 * LessonCloud database gateway: settings.
 *
 * Copy to /home/uyiye584ggwi/lessoncloud-gateway/config.php (outside public_html) and fill in.
 * Never put real values in this sample: it is committed. config.php is git-ignored.
 * Make each secret with:  php -r 'echo bin2hex(random_bytes(32)), "\n";'   (or: openssl rand -hex 32)
 * The same secret goes into Vercel as DB_GATEWAY_SECRET for that environment.
 * jobs_token is what Leo sends to jobs.php (Authorization: Bearer ...). Make it the same way, keep it
 * different from the secret, and give it only to the worker PCs: it cannot run arbitrary SQL.
 * Do not reuse another project's secret.
 */
return [
    'db_host' => 'localhost',
    'db_port' => 3306,

    'envs' => [
        // Vercel Production
        'prod' => [
            'secret'      => 'REPLACE_WITH_64_HEX_CHARS',
            'db_name'     => 'lc_app',
            'db_user'     => 'lc_app_rw',
            'db_password' => 'REPLACE_WITH_LC_APP_RW_PASSWORD',
            'jobs_token'  => 'REPLACE_WITH_ANOTHER_64_HEX_CHARS',
        ],
        // Vercel Preview and local development
        'staging' => [
            'secret'      => 'REPLACE_WITH_A_DIFFERENT_64_HEX_CHARS',
            'db_name'     => 'lc_staging',
            'db_user'     => 'lc_stage_rw',
            'db_password' => 'REPLACE_WITH_LC_STAGE_RW_PASSWORD',
            'jobs_token'  => 'REPLACE_WITH_YET_ANOTHER_64_HEX_CHARS',
        ],
    ],
];
