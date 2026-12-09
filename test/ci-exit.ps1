# Run each real workflow command with a stand-in node process. A failing suite
# must fail the step even when every later suite would succeed.
$ErrorActionPreference = 'Stop'
$workflow = Get-Content -LiteralPath "$PSScriptRoot/../.github/workflows/ci.yml" -Raw
$step = [regex]::Match($workflow, '(?ms)^      - name: Run Playwright E2E and accessibility suites\r?\n        run: \|\r?\n(?<body>(?:          [^\r\n]+\r?\n?)+)')
if (-not $step.Success) { throw 'E2E workflow step missing' }
$body = $step.Groups['body'].Value
$suites = [regex]::Matches($body, '(?m)^\s*node (\S+\.js)\s*$')
if ($suites.Count -lt 2) { throw 'Expected multiple E2E suites' }
$nodePath = (Get-Command node -CommandType Application | Select-Object -First 1).Source
foreach ($case in @($suites[0].Groups[1].Value, $suites[-1].Groups[1].Value, 'no-failure')) {
    function node($suite) {
        $exitCode = [int]($suite -eq $case)
        & $nodePath -e "process.exit($exitCode)"
    }
    $observed = 0
    try {
        & ([scriptblock]::Create($body))
        $observed = $LASTEXITCODE
    } catch [System.Management.Automation.NativeCommandExitException] {
        $observed = $_.Exception.ExitCode
    }
    if (($observed -ne 0) -ne ($case -ne 'no-failure')) {
        throw "Wrong E2E step outcome when injected failure is '$case' (exit $observed)"
    }
}
