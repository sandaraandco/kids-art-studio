@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "DEV_QUERY="
if /I "%~1"=="--dev" set "DEV_QUERY=?dev=1"

:: Pick a free ephemeral port on 127.0.0.1 using PowerShell
for /f %%P in ('powershell -NoProfile -Command "$l=[System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback,0);$l.Start();$l.LocalEndpoint.Port;$l.Stop()"') do set "PORT=%%P"

if "%PORT%"=="" set "PORT=8765"
set "URL=http://127.0.0.1:%PORT%/%DEV_QUERY%"

:: Start background static server (prefers Python if available, else PowerShell HttpListener)
where python >nul 2>&1
if %errorlevel%==0 (
  start "KidsArtStudioServer" /B /MIN python -m http.server %PORT% --bind 127.0.0.1 >nul 2>&1
) else (
  start "KidsArtStudioServer" /B /MIN powershell -NoProfile -ExecutionPolicy Bypass -Command ^
    "$root=(Get-Location).Path; $h=[System.Net.HttpListener]::new(); $h.Prefixes.Add('http://127.0.0.1:%PORT%/'); $h.Start(); " ^
    "$mime=@{'.html'='text/html; charset=utf-8';'.js'='application/javascript; charset=utf-8';'.css'='text/css; charset=utf-8';'.json'='application/json; charset=utf-8';'.svg'='image/svg+xml';'.png'='image/png';'.webp'='image/webp'}; " ^
    "while($h.IsListening){ $ctx=$h.GetContext(); $rel=$ctx.Request.Url.AbsolutePath.TrimStart('/'); if([string]::IsNullOrEmpty($rel)){$rel='index.html'}; " ^
    "$fp=Join-Path $root ($rel -replace '/','\'); if(Test-Path $fp -PathType Leaf){ $ext=[IO.Path]::GetExtension($fp).ToLowerInvariant(); " ^
    "$ctx.Response.ContentType=($mime[$ext] ?? 'application/octet-stream'); $b=[IO.File]::ReadAllBytes($fp); $ctx.Response.ContentLength64=$b.Length; $ctx.Response.OutputStream.Write($b,0,$b.Length) } else { $ctx.Response.StatusCode=404 }; $ctx.Response.Close() }"
)

timeout /t 1 /nobreak >nul

set "PROFILE_DIR=%LOCALAPPDATA%\KidsArtStudio\EdgeProfile"
if not exist "%PROFILE_DIR%" mkdir "%PROFILE_DIR%"

set "BROWSER_EXE="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if "%BROWSER_EXE%"=="" if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if "%BROWSER_EXE%"=="" if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if "%BROWSER_EXE%"=="" if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"

if not "%BROWSER_EXE%"=="" (
  "%BROWSER_EXE%" --app="%URL%" --user-data-dir="%PROFILE_DIR%" --no-first-run
) else (
  start "" "%URL%"
  pause
)

:: Clean up python server if still running on this port
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort %PORT% -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }" >nul 2>&1
endlocal
