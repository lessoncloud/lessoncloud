# Task: send the newsletter on time from this Windows PC

The website's own schedule runs only once a day. This PC asks the website every minute on Mondays (UTC) whether an
approved newsletter is due. The website still writes, checks and sends it; the PC only knocks on the door. If this PC is
off, the website's own daily check sends the issue later.

Work in PowerShell **as Administrator**. If a step fails and you cannot fix it, stop and report the error text.

## Rules

- **Never print the secret** in your output or logs. Write it only into `newsletter-config.php`.
- Ask the user for `CRON_SECRET` of the **web** service on Railway. Don't guess it and don't make a new one.

## Step 1: Install the files

1. Copy `newsletter.php` to `D:\lessoncloud-gateway\worker\newsletter.php`.
2. Copy `newsletter-config.sample.php` to `D:\lessoncloud-gateway\newsletter-config.php` (next to `config.php`, **not** inside `public`).
3. Open `newsletter-config.php` and put the secret between the quotes after `'secret' =>`.
4. Limit it to Administrators and SYSTEM:
   `icacls D:\lessoncloud-gateway\newsletter-config.php /inheritance:r /grant:r Administrators:F SYSTEM:F`

## Step 2: Check it

```powershell
D:\xampp\php\php.exe D:\lessoncloud-gateway\worker\newsletter.php --check
```

It must print `OK. The website accepted the secret.` If an approved issue is already due, this sends it.

- `Refused (404)`: the secret differs from the one in Railway, or the web service was not redeployed after it was set.
- `SSL certificate problem`: set `curl.cainfo` in `D:\xampp\php\php.ini` to a current `cacert.pem`.

## Step 3: Run it every minute

```powershell
$action = New-ScheduledTaskAction -Execute "cmd.exe" `
    -Argument '/c D:\xampp\php\php.exe D:\lessoncloud-gateway\worker\newsletter.php >> D:\lessoncloud-gateway\worker\newsletter.log 2>&1'
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Minutes 1)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 6) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "LessonCloud newsletter" -Action $action -Trigger $trigger -Settings $settings `
    -User "SYSTEM" -RunLevel Highest -Force
```

The script stops at once when it isn't Monday in UTC, so the PC's own time zone doesn't matter.

## Step 4: Confirm

```powershell
Start-Sleep 70
Get-ScheduledTaskInfo -TaskName "LessonCloud newsletter" | Select-Object LastRunTime, LastTaskResult, NextRunTime
```

`LastTaskResult` must be `0` and `NextRunTime` within a minute. `newsletter.log` stays empty until something is sent or fails.
