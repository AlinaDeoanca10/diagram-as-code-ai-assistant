param(
    [ValidateRange(1,65535)][int]$Port = 5174,
    [string]$BackendUrl = 'http://127.0.0.1:8000',
    [string]$LogDirectory = (Join-Path $PSScriptRoot '../backend/.local/deberta')
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
. (Join-Path $root 'scripts/start-local-service.ps1')
Assert-LocalPortFree $Port
Remove-StaleLocalPid frontend $Port $LogDirectory
$BackendUrl = $BackendUrl.Trim().TrimEnd('/')
$url = $null
if (![uri]::TryCreate($BackendUrl, [UriKind]::Absolute, [ref]$url) -or $url.Scheme -notin @('http', 'https') -or
    $url.UserInfo -or $url.Query -or $url.Fragment) {
    throw 'Set -BackendUrl to the full HTTP or HTTPS FastAPI address, such as http://127.0.0.1:8000.'
}
try { $health = Invoke-RestMethod -Uri "$BackendUrl/api/health" -TimeoutSec 3 }
catch { throw "FastAPI is unavailable at $BackendUrl. Start backend/start-backend.ps1 first and check /api/health." }
if ($health.status -ne 'ok') { throw "FastAPI did not return status ok at $BackendUrl/api/health." }
if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules/vite/bin/vite.js') -PathType Leaf)) {
    throw 'From frontend, run npm ci with a supported Node.js version before starting the editor.'
}
$env:VITE_API_BASE_URL = $BackendUrl
$node = Get-Command node -ErrorAction SilentlyContinue
if (!$node) { throw 'Install Node.js and add node to PATH.' }
Start-LocalService -Name frontend -Port $Port -Executable $node.Source -Arguments @(
    'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', $Port, '--strictPort'
) -Directory $PSScriptRoot -LogDirectory $LogDirectory -ReadyUrl "http://127.0.0.1:$Port/"
