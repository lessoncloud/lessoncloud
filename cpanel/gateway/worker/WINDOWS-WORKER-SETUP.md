# Task: run the LessonCloud AI worker on this Windows PC

The LessonCloud web app no longer calls the AI service itself. It writes each AI request as a row in
the MySQL `jobs` table and waits. The AI worker on this PC claims those rows through `jobs.php`,
asks the AI service and posts the answer back. Your job is to install the worker and keep three
copies of it running, starting when Windows starts.

This PC already runs the database gateway: Apache from XAMPP on port 18765, serving
`D:\lessoncloud-gateway\public`, with its settings in `D:\lessoncloud-gateway\config.php`. If those
paths are different here, use the real ones and tell the user.

Work in PowerShell as Administrator. Check each step's result before moving on. If a step fails and
you cannot fix it, stop and report what failed, with the error text.

## Rules

- **Never print or echo a token or key** in your output or logs. Write them only into
  `worker-config.php`.
- The worker gets only two secrets: the environment's `jobs_token` and the AI service key. **Never
  copy the gateway `secret` or any database password into the worker's config.**
- Do not change `index.php`, `config.php`, MySQL or the tunnel.
- Do not open any firewall port. The worker only makes outgoing requests.

## Inputs you need

From the LessonCloud repository (ask the user where it is if it isn't on this PC):

- `cpanel/gateway/public/jobs.php` (an updated version: it now accepts calls from this PC itself)
- `cpanel/gateway/worker/worker.php`
- `cpanel/gateway/worker/worker-config.sample.php`

From the user:

- The AI service key (`lc_...`). Ask for it. It must be a new key, not one that has been pasted into
  a chat.

## Step 1: Update jobs.php

1. Back up the live copy: copy `D:\lessoncloud-gateway\public\jobs.php` to
   `D:\lessoncloud-gateway\jobs.php.bak`.
2. Copy the repository's `cpanel/gateway/public/jobs.php` over
   `D:\lessoncloud-gateway\public\jobs.php`.
3. Check: `D:\xampp\php\php.exe -l D:\lessoncloud-gateway\public\jobs.php` must say
   "No syntax errors detected".

## Step 2: Check PHP's curl extension

1. Run `D:\xampp\php\php.exe -m`. The list must include `curl`.
2. If it doesn't, open `D:\xampp\php\php.ini`, remove the `;` in front of `extension=curl`, save,
   and run the check again.

## Step 3: Install the worker

1. Create `D:\lessoncloud-gateway\worker` and copy `worker.php` into it.
2. Copy `worker-config.sample.php` to `D:\lessoncloud-gateway\worker-config.php` (next to
   `config.php`, **not** inside `public`).
3. Fill in `worker-config.php`:
   - `jobs_url`: `http://127.0.0.1:18765/jobs.php`
   - `jobs_env`: `staging`
   - `jobs_token`: copy the value of `envs` → `staging` → `jobs_token` from `config.php`. Read it
     with PHP so it is never shown:
     `D:\xampp\php\php.exe -r "$c = require 'D:/lessoncloud-gateway/config.php'; file_put_contents('D:/lessoncloud-gateway/jobs-token.tmp', $c['envs']['staging']['jobs_token']);"`
     then paste it into the file from `jobs-token.tmp`, and delete `jobs-token.tmp`.
   - `ai_url`: `https://llm-server.lessoncloud.app/v1`
   - `ai_key`: the key the user gave you.
   - `name`: `db-pc`
4. Restrict the file to Administrators and SYSTEM:
   `icacls D:\lessoncloud-gateway\worker-config.php /inheritance:r /grant:r Administrators:F SYSTEM:F`

## Step 4: Check it

Run `D:\xampp\php\php.exe D:\lessoncloud-gateway\worker\worker.php --check`.

It must print `AI service: OK, models: ...` and `Jobs endpoint: OK`.

- `Jobs endpoint: FAILED, HTTP 403 ... https_required`: Step 1 didn't take effect. Check the copied
  `jobs.php` is the new one (it contains `$fromThisPc`).
- `HTTP 401 ... bad_token` or `unknown_env`: `jobs_token` or `jobs_env` is wrong.
- `AI service: FAILED, HTTP 401`: the AI key is wrong.

## Step 5: Keep three copies running

Create `D:\lessoncloud-gateway\worker\run-worker.ps1`:

```powershell
# Restarts the worker if it ever exits, and keeps a log per copy.
param([int]$Copy = 1)
$log = "D:\lessoncloud-gateway\worker\worker-$Copy.log"
while ($true) {
    & "D:\xampp\php\php.exe" "D:\lessoncloud-gateway\worker\worker.php" *>> $log
    Start-Sleep -Seconds 5
}
```

Then register three scheduled tasks that start at boot, run whether or not anyone is signed in, and
restart if they stop:

```powershell
foreach ($n in 1..3) {
    $action = New-ScheduledTaskAction -Execute "powershell.exe" `
        -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File D:\lessoncloud-gateway\worker\run-worker.ps1 -Copy $n"
    $trigger = New-ScheduledTaskTrigger -AtStartup
    $settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
        -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName "LessonCloud AI worker $n" -Action $action -Trigger $trigger `
        -Settings $settings -User "SYSTEM" -RunLevel Highest -Force
    Start-ScheduledTask -TaskName "LessonCloud AI worker $n"
}
```

Check: `Get-ScheduledTask -TaskName "LessonCloud AI worker*" | Select TaskName, State` shows three
tasks `Running`, and each `worker-N.log` starts with `worker db-pc#... started`.

## Step 6: Report to the user

Tell the user:

- Whether `--check` passed.
- That three worker tasks are running, and where the logs are
  (`D:\lessoncloud-gateway\worker\worker-1.log` to `worker-3.log`).
- To try "Generate with AI" in the 3D editor or plan a lesson from Home; a line starting `done`
  should appear in one of the logs within a few seconds.

## Updating the worker later

1. Copy the repository's `cpanel/gateway/public/jobs.php` over `D:\lessoncloud-gateway\public\jobs.php`, and
   `cpanel/gateway/worker/worker.php` over `D:\lessoncloud-gateway\worker\worker.php`. Keep a copy of each old file outside
   `public`.
2. Check both with `D:\xampp\php\php.exe -l <file>`.
3. Restart the workers, because a running one keeps the old code. Choose a moment when nobody is building a lesson:
   `Get-ScheduledTask -TaskName "LessonCloud AI worker*" | Stop-ScheduledTask`, then
   `Get-CimInstance Win32_Process -Filter "Name='php.exe'" | Where-Object CommandLine -like '*worker.php*' | ForEach-Object { Stop-Process -Id $_.ProcessId }`,
   then `Get-ScheduledTask -TaskName "LessonCloud AI worker*" | Start-ScheduledTask`.
4. Run the check from Step 4 again.

To stop the workers later: `Stop-ScheduledTask` and `Disable-ScheduledTask` on the three
"LessonCloud AI worker" tasks.
