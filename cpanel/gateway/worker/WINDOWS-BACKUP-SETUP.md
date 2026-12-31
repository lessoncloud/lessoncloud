# Task: back up the LessonCloud database every day on this Windows PC

`backup.php` writes a compressed copy of `lc_staging` (the live site's data) and `lc_audit` once a day, checks that it is
complete, copies it to a second place and removes old ones. The admin portal shows each run on its System page.

Work in PowerShell **as Administrator**. Check each step's result before moving on. If a step fails and you cannot fix it, stop
and report what failed, with the error text.

## Rules

- **Never print a password** in your output or logs. Write it only into `backup-config.php`.
- Backups hold everyone's personal data. Never put them in a web folder, a public share or an unencrypted cloud folder.
- Ask the user for the MySQL `root` password. Do not guess it and do not reset it.

## Before you start

- Migration 21 must have been run (it creates `backup_runs`).
- Ask the user where the **second copy** goes: another physical drive, or a folder on another computer that is always on. One on the
  same disk doesn't help when that disk breaks. If it is a network folder, the task in Step 4 needs a Windows account that can write to it
  instead of `SYSTEM`; ask the user for one.

## Step 1: Create the backup login

Generate a password: `D:\xampp\php\php.exe -r "echo bin2hex(random_bytes(24));"`. Keep it in a variable and don't print it. As `root` in MySQL:

```sql
CREATE USER IF NOT EXISTS 'lc_backup'@'localhost' IDENTIFIED BY '<generated password>';
GRANT SELECT, SHOW VIEW, TRIGGER, LOCK TABLES ON lc_staging.* TO 'lc_backup'@'localhost';
GRANT SELECT, SHOW VIEW, TRIGGER, LOCK TABLES ON lc_audit.* TO 'lc_backup'@'localhost';
GRANT INSERT, UPDATE ON lc_staging.backup_runs TO 'lc_backup'@'localhost';
```

If MySQL sees this PC as `127.0.0.1` and refuses the login in Step 3, create the same user for `'127.0.0.1'` too.

## Step 2: Install the files

1. Copy `backup.php` to `D:\lessoncloud-gateway\worker\backup.php`.
2. Copy `backup-config.sample.php` to `D:\lessoncloud-gateway\backup-config.php` (next to `config.php`, **not** inside `public`).
3. Create the backup folder, for example `D:\lessoncloud-backups`, and the folder for the second copy.
4. Fill in `backup-config.php`: the password, the real path of `mysqldump.exe`
   (`(Get-ChildItem "C:\Program Files\MySQL\MySQL Server*\bin\mysqldump.exe")[0].FullName`), `folder` and `second_copy`.
5. Limit all three to Administrators and SYSTEM:
   `icacls D:\lessoncloud-gateway\backup-config.php /inheritance:r /grant:r Administrators:F SYSTEM:F`, and for each folder
   `icacls <folder> /inheritance:r /grant:r "Administrators:(OI)(CI)F" "SYSTEM:(OI)(CI)F"`

## Step 3: Check it, then make the first backup

```powershell
D:\xampp\php\php.exe D:\lessoncloud-gateway\worker\backup.php --check
D:\xampp\php\php.exe D:\lessoncloud-gateway\worker\backup.php
```

The first must print `OK` and a number of tables for each database. The second must end with `Backup finished.`

## Step 4: Run it every day

```powershell
$action = New-ScheduledTaskAction -Execute "cmd.exe" `
    -Argument '/c D:\xampp\php\php.exe D:\lessoncloud-gateway\worker\backup.php >> D:\lessoncloud-gateway\worker\backup.log 2>&1'
$trigger = New-ScheduledTaskTrigger -Daily -At 2:30am
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 3) `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "LessonCloud backup" -Action $action -Trigger $trigger -Settings $settings `
    -User "SYSTEM" -RunLevel Highest -Force
Start-ScheduledTask -TaskName "LessonCloud backup"
```

Check: after a minute the admin portal's System page shows two finished runs.

## Step 5: Prove that it restores

A backup counts only once it has been restored. Do this now, and again every few months. It uses a separate database and doesn't touch the live one:

```powershell
$mysql = (Get-ChildItem "C:\Program Files\MySQL\MySQL Server*\bin\mysql.exe")[0].FullName
$file = (Get-ChildItem D:\lessoncloud-backups\lessoncloud-lc_staging-*.sql.gz | Sort-Object Name)[-1].FullName
D:\xampp\php\php.exe -r "copy('compress.zlib://' . `$argv[1], 'D:/lessoncloud-backups/restore-test.sql');" $file
# The triggers write to the audit copy of the live site, so they are left out of the test.
D:\xampp\php\php.exe -r "`$t = file_get_contents('D:/lessoncloud-backups/restore-test.sql'); file_put_contents('D:/lessoncloud-backups/restore-test.sql', preg_replace('~/\*!50003 CREATE\*/.*?;;~s', ';;', `$t));"
& $mysql -u root -p -e "CREATE DATABASE lc_restore_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
cmd /c "`"$mysql`" -u root -p lc_restore_test < D:\lessoncloud-backups\restore-test.sql"
& $mysql -u root -p -e "SELECT (SELECT COUNT(*) FROM lc_restore_test.users) AS restored, (SELECT COUNT(*) FROM lc_staging.users) AS live"
& $mysql -u root -p -e "DROP DATABASE lc_restore_test"
Remove-Item D:\lessoncloud-backups\restore-test.sql
```

`restored` must be the same as `live`, or slightly lower.

## Report to the user

- Whether both runs and the restore test worked, and where the two copies are.
- That a real restore should be done with maintenance mode on and the AI workers stopped. Afterwards, check the admin portal's Privacy requests: an account
  erased after the backup was made is back, and must be erased again.
