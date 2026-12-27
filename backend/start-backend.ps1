param(
    [ValidateRange(1,65535)][int]$Port = 8000,
    [ValidateRange(1,65535)][int]$FrontendPort = 5174,
    [ValidateRange(1,600)][int]$StartupTimeoutSeconds = 30,
    [switch]$Static,
    [string]$Python = (Join-Path $PSScriptRoot '.venv/Scripts/python.exe'),
    [string]$LogDirectory = (Join-Path $PSScriptRoot '.local/deberta')
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
. (Join-Path $root 'scripts/start-local-service.ps1')
Assert-LocalPortFree $Port
Remove-StaleLocalPid backend $Port $LogDirectory
if (!(Test-Path -LiteralPath $Python -PathType Leaf)) {
    throw "Backend virtual environment missing at $Python. See backend/README.md to create it and install dependencies."
}
$Python = (Resolve-Path -LiteralPath $Python).Path
& $Python -c 'import fastapi, pydantic, uvicorn'
if ($LASTEXITCODE -ne 0) { throw 'Install backend/requirements.txt with this virtual environment Python, then retry.' }

if (!$env:DEBERTA_MODEL_ROOT) { $env:DEBERTA_MODEL_ROOT = Join-Path $root 'finetuning/deberta' }
if (!$env:HF_HUB_OFFLINE) { $env:HF_HUB_OFFLINE = '1' }
if (!$env:TRANSFORMERS_OFFLINE) { $env:TRANSFORMERS_OFFLINE = '1' }
if (!$env:TOKENIZERS_PARALLELISM) { $env:TOKENIZERS_PARALLELISM = 'false' }
if (!$env:OMP_NUM_THREADS) { $env:OMP_NUM_THREADS = '4' }
if (!$env:MKL_NUM_THREADS) { $env:MKL_NUM_THREADS = '4' }

$origins = @($env:DIAGRAM_WEB_ORIGINS -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$origins += @('http://localhost:5173', 'http://127.0.0.1:5173', "http://localhost:$FrontendPort", "http://127.0.0.1:$FrontendPort")
$env:DIAGRAM_WEB_ORIGINS = ($origins | Select-Object -Unique) -join ','

if (!$Static) {
    $env:DEBERTA_MODEL_ROOT = [IO.Path]::GetFullPath($env:DEBERTA_MODEL_ROOT)
    foreach ($file in @('c4_from_text.py', 'config/relation_threshold_balanced.json')) {
        if (!(Test-Path -LiteralPath (Join-Path $env:DEBERTA_MODEL_ROOT $file) -PathType Leaf)) {
            throw "DeBERTa setup is missing $file under DEBERTA_MODEL_ROOT. Check that the root includes the pipeline and configuration, or rerun with -Static."
        }
    }
    foreach ($directory in @('outputs/small_entities/best_model', 'outputs/small_relations_balanced/best_model')) {
        $checkpoint = Join-Path $env:DEBERTA_MODEL_ROOT $directory
        if (!(Test-Path -LiteralPath (Join-Path $checkpoint 'config.json') -PathType Leaf)) {
            throw "Local checkpoint missing or incomplete at $checkpoint. Supply the complete checkpoint or rerun with -Static for repository analysis and DSL editing."
        }
        $weights = Get-ChildItem -LiteralPath $checkpoint -File | Where-Object { $_.Name -match '^(model.*\.safetensors|pytorch_model.*\.bin)$' }
        if (!$weights) { throw "Model weights missing from $checkpoint. Supply the local weights or rerun with -Static." }
    }
    & $Python -c 'import torch, transformers, sentencepiece, safetensors; assert callable(getattr(torch.jit, "script", None)), "PyTorch torch.jit.script unavailable"'
    if ($LASTEXITCODE -ne 0) { throw 'Install the compatible CPU packages in backend/README.md, or rerun with -Static.' }
}

Start-LocalService -Name backend -Port $Port -Executable $Python -Arguments @(
    '-B', '-m', 'uvicorn', 'app.main:app', '--app-dir', 'backend', '--host', '127.0.0.1', '--port', $Port
) -Directory $root -LogDirectory $LogDirectory -ReadyUrl "http://127.0.0.1:$Port/api/health" -TimeoutSeconds $StartupTimeoutSeconds
if ($Static) { Write-Output 'Static startup skipped model checks. Select static repository analysis in VS Code.' }
else { Write-Output 'Checkpoint files and imports were checked. Model loading is deferred until the first inference request.' }
