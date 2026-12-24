<?php
// Copy to worker-config.php next to the gateway's config.php (outside the web folder) and fill in.
// Never commit the filled-in copy.
return [
    // jobs.php on this PC. Loopback plain HTTP is accepted only from this machine.
    'jobs_url'   => 'http://127.0.0.1:18765/jobs.php',
    // The environment in config.php whose jobs_token is below: 'staging' or 'prod'.
    'jobs_env'   => 'staging',
    // That environment's jobs_token from config.php. Not the gateway `secret`.
    'jobs_token' => '',
    // The LessonCloud AI service and its key (lc_...).
    'ai_url'     => 'https://llm-server.lessoncloud.app/v1',
    'ai_key'     => '',
    // Shown in jobs.php's log when this worker claims a job.
    'name'       => 'db-pc',
];
