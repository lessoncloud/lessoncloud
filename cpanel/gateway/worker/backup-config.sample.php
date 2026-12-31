<?php
// Copy to backup-config.php next to the gateway's config.php (outside the web folder) and fill in.
// Never commit the filled-in copy.
return [
    'db_host'     => '127.0.0.1',
    'db_port'     => 3306,
    // The login from WINDOWS-BACKUP-SETUP.md. Not root, and not the gateway's lc_stage_rw.
    'db_user'     => 'lc_backup',
    'db_password' => '',
    // The first one also holds the record of backups (backup_runs).
    'databases'   => ['lc_staging', 'lc_audit'],
    'mysqldump'   => 'C:\Program Files\MySQL\MySQL Server 26.10\bin\mysqldump.exe',
    'folder'      => 'D:\lessoncloud-backups',
    // A folder on another drive or machine. Without it, one broken disk loses the data and its backups.
    'second_copy' => '',
    'keep_days'   => 14,
];
