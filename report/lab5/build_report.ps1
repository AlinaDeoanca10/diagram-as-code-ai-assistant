param(
    [string]$Tectonic = 'tectonic',
    [string]$Poppler = '',
    [switch]$AllowDownloads
)
$ErrorActionPreference = 'Stop'
$reportRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$figureRoot = Join-Path $PSScriptRoot 'figures'
$renderRoot = Join-Path $PSScriptRoot 'verification/final'
New-Item -ItemType Directory -Force -Path $figureRoot,$renderRoot | Out-Null
$texArgs = @('--keep-logs','--keep-intermediates')
if (-not $AllowDownloads) { $texArgs += '--only-cached' }
Push-Location $PSScriptRoot
try {
    & $Tectonic @texArgs --outdir $figureRoot 'graphical-abstract.tex'
    if ($LASTEXITCODE -ne 0) { throw 'Graphical abstract compilation failed.' }
} finally { Pop-Location }
Push-Location $reportRoot
try {
    & $Tectonic @texArgs 'main.tex'
    if ($LASTEXITCODE -ne 0) { throw 'Report compilation failed.' }
} finally { Pop-Location }
$renderer = if ($Poppler) { Join-Path $Poppler 'pdftoppm.exe' } else { 'pdftoppm' }
$info = if ($Poppler) { Join-Path $Poppler 'pdfinfo.exe' } else { 'pdfinfo' }
& $renderer -r 600 -singlefile -png (Join-Path $figureRoot 'graphical-abstract.pdf') (Join-Path $figureRoot 'graphical-abstract')
if ($LASTEXITCODE -ne 0) { throw 'Graphical abstract rendering failed.' }
& $renderer -r 110 -png (Join-Path $reportRoot 'main.pdf') (Join-Path $renderRoot 'page')
if ($LASTEXITCODE -ne 0) { throw 'Report rendering failed.' }
& $info (Join-Path $reportRoot 'main.pdf')
