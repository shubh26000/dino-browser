param(
    [Parameter(Mandatory)] [string] $Serial,
    [Parameter(Mandatory)] [string] $Adb,
    [string] $Output = (Join-Path $PSScriptRoot 'build/evidence'),
    [ValidateSet('all', 'scroll', 'static', 'layout', 'cycles')] [string] $Suite = 'all'
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$package = 'com.shubh26000.dinobrowser.glassprobe'
$apks = @(Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'build/outputs/apk/debug') -Filter '*.apk' -File)
if ($apks.Count -ne 1) { throw 'Build the standalone debug probe before running cases.' }
[string]$apk = $apks[0].FullName
[void](New-Item -ItemType Directory -Path $Output -Force)
& $Adb -s $Serial install -r $apk | Out-Host

function Invoke-Case($run, $method, $source, $fixture, $layout) {
    $name = "$run-$method-$source-$fixture-$layout"
    $extras = @('--es', 'run', $run, '--es', 'method', $method, '--es', 'source', $source,
        '--es', 'fixture', $fixture, '--es', 'layout', $layout)
    & $Adb -s $Serial shell am start -W -S -n "$package/.ProbeActivity" @extras | Out-Null
    $deadline = [DateTime]::UtcNow.AddSeconds(35)
    $records = @()
    do {
        $process = ("$(& $Adb -s $Serial shell pidof $package)").Trim()
        if ($process) {
            $records = @(& $Adb -s $Serial logcat -d "--pid=$process" -v brief -s 'DinoGlassProbe:I' '*:S')
        }
        if ($records -match 'RESULT ') { break }
        Start-Sleep -Milliseconds 450
    } while ([DateTime]::UtcNow -lt $deadline)

    if ($process) {
        $records = @(& $Adb -s $Serial logcat -d "--pid=$process" -v brief -s 'DinoGlassProbe:I' '*:S')
    }
    $records | Set-Content -LiteralPath (Join-Path $Output "$name.log") -Encoding utf8
    if (-not ($records -match 'RESULT ')) {
        throw "Probe did not finish $name. Check the emulator log and $Output."
    }
    if ($run -in @('static', 'layout')) {
        & $Adb -s $Serial exec-out screencap -p > (Join-Path $Output "$name.png")
    }
    Write-Output $name
    $records | Where-Object { $_ -match 'RESULT|STATIC_CAPTURE|WINDOW_BLUR|LAYOUT ' } | Write-Output
}

if ($Suite -in @('all', 'static')) {
    foreach ($method in @('Baseline', 'Backdrop', 'HazeSources', 'HazeBackdrop', 'DrawStrip', 'CopyStrip', 'Frozen', 'WindowBlur')) {
        Invoke-Case 'static' $method 'web' 'light' 'Edge'
    }
    foreach ($method in @('Baseline', 'Backdrop', 'HazeSources', 'HazeBackdrop')) {
        Invoke-Case 'static' $method 'compose' 'light' 'Edge'
    }
    foreach ($fixture in @('dark', 'checker', 'video')) {
        Invoke-Case 'static' 'Baseline' 'web' $fixture 'Edge'
        Invoke-Case 'static' 'Backdrop' 'web' $fixture 'Edge'
        Invoke-Case 'static' 'Frozen' 'web' $fixture 'Edge'
    }
}
if ($Suite -in @('all', 'scroll')) {
    foreach ($method in @('Baseline', 'Backdrop', 'HazeSources', 'HazeBackdrop', 'DrawStrip', 'CopyStrip')) {
        Invoke-Case 'scroll' $method 'web' 'checker' 'Edge'
    }
    foreach ($method in @('Baseline', 'Backdrop', 'HazeSources', 'HazeBackdrop')) {
        Invoke-Case 'scroll' $method 'compose' 'light' 'Edge'
    }
}
if ($Suite -in @('all', 'layout')) {
    foreach ($layout in @('Edge', 'Spacer', 'Settled', 'TopReserved')) {
        Invoke-Case 'layout' 'Baseline' 'web' 'light' $layout
    }
}
if ($Suite -in @('all', 'cycles')) {
    Invoke-Case 'cycles' 'Frozen' 'web' 'checker' 'Edge'
}
