<#
.SYNOPSIS
  Builds the Veno web app, syncs Capacitor Android, and produces a signed
  Google Play Android App Bundle (.aab) and release APK (.apk).
#>
$ErrorActionPreference = 'Stop'

# Ensure JAVA_HOME and ANDROID_HOME are configured for this session
if (-not $env:JAVA_HOME) {
    $env:JAVA_HOME = [Environment]::GetEnvironmentVariable("JAVA_HOME", "User")
}
if (-not $env:JAVA_HOME) {
    $detectedJdk = Get-ChildItem "$env:LOCALAPPDATA\Java" -Directory -ErrorAction SilentlyContinue | Where-Object { $_.Name -like "jdk*21*" } | Select-Object -First 1 -ExpandProperty FullName
    if ($detectedJdk) { $env:JAVA_HOME = $detectedJdk }
}
if (-not $env:ANDROID_HOME) {
    $env:ANDROID_HOME = [Environment]::GetEnvironmentVariable("ANDROID_HOME", "User")
}
if (-not $env:ANDROID_HOME -and (Test-Path "$env:LOCALAPPDATA\Android\Sdk")) {
    $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
}

if (-not $env:JAVA_HOME -or -not (Test-Path "$env:JAVA_HOME\bin\java.exe")) {
    throw "JAVA_HOME is not set or invalid. Install JDK 21 and set JAVA_HOME."
}
if (-not $env:ANDROID_HOME -or -not (Test-Path $env:ANDROID_HOME)) {
    throw "ANDROID_HOME is not set or invalid. Install Android SDK and set ANDROID_HOME."
}

$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\cmdline-tools\latest\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"

Write-Host "1/4 Building web production bundle..." -ForegroundColor Cyan
& npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw "Web build failed." }

Write-Host "2/4 Syncing Capacitor Android project..." -ForegroundColor Cyan
& npx.cmd cap sync android
if ($LASTEXITCODE -ne 0) { throw "Capacitor sync failed." }

Write-Host "3/4 Building signed Play Store Android App Bundle (.aab) and release APK..." -ForegroundColor Cyan
Push-Location "$PSScriptRoot\android"
try {
    $localGradle = "$env:LOCALAPPDATA\Gradle\gradle-8.14.3\bin\gradle.bat"
    if (Test-Path $localGradle) {
        & $localGradle :app:bundleRelease :app:assembleRelease --no-parallel --no-daemon
    } else {
        & .\gradlew.bat :app:bundleRelease :app:assembleRelease --no-parallel --no-daemon
    }
    if ($LASTEXITCODE -ne 0) { throw "Gradle release build failed." }
} finally {
    Pop-Location
}

Write-Host "4/4 Copying release artifacts to play-store-assets\builds..." -ForegroundColor Cyan
$outDir = "$PSScriptRoot\play-store-assets\builds"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$aabSrc = "$PSScriptRoot\android\app\build\outputs\bundle\release\app-release.aab"
$apkSrc = "$PSScriptRoot\android\app\build\outputs\apk\release\app-release.apk"

if (Test-Path $aabSrc) {
    Copy-Item $aabSrc "$outDir\veno-release.aab" -Force
    Write-Host "  AAB ready: $outDir\veno-release.aab" -ForegroundColor Green
}
if (Test-Path $apkSrc) {
    Copy-Item $apkSrc "$outDir\veno-release.apk" -Force
    Write-Host "  APK ready: $outDir\veno-release.apk" -ForegroundColor Green
}

Write-Host "Done! Upload play-store-assets\builds\veno-release.aab to Google Play Console." -ForegroundColor Green
