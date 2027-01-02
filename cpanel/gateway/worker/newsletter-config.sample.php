<?php
/** Copy to newsletter-config.php beside the gateway's config.php (never inside `public`) and fill in the secret. */
return [
    'url' => 'https://lessoncloud.app/api/v1/internal/newsletter-delivery',
    // The same value as CRON_SECRET in the web service on Railway.
    'secret' => '',
];
