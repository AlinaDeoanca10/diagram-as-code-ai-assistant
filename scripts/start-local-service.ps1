# Shared by the Windows development launchers.
function Assert-LocalPortFree([int]$Port) {
    $listeners = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    # Both launchers bind IPv4 loopback. A separate IPv6 loopback listener can coexist.
    if ($listeners | Where-Object { $_.Port -eq $Port -and $_.Address -ne [System.Net.IPAddress]::IPv6Loopback }) {
        throw "Port $Port already has a listener. Leave it running and choose a different port or stop it yourself if appropriate."
    }
}

function Remove-StaleLocalPid([string]$Name, [int]$Port, [string]$LogDirectory) {
    $pidPath = Join-Path $LogDirectory "$Name-$Port.pid"
    if (Test-Path -LiteralPath $pidPath -PathType Leaf) { Remove-Item -LiteralPath $pidPath }
}

function Start-LocalService {
    param([string]$Name, [int]$Port, [string]$Executable, [string[]]$Arguments,
          [string]$Directory, [string]$LogDirectory, [string]$ReadyUrl,
          [int]$TimeoutSeconds = 30)
    Assert-LocalPortFree $Port
    New-Item -ItemType Directory -Force -Path $LogDirectory | Out-Null
    $pidPath = Join-Path $LogDirectory "$Name-$Port.pid"
    $run = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
    $stdout = Join-Path $LogDirectory "$Name-$Port-$run.stdout.log"
    $stderr = Join-Path $LogDirectory "$Name-$Port-$run.stderr.log"
    $process = Start-Process -FilePath $Executable -ArgumentList $Arguments -WorkingDirectory $Directory -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput $stdout -RedirectStandardError $stderr
    try {
        $deadline = [Diagnostics.Stopwatch]::StartNew()
        while ($deadline.Elapsed.TotalSeconds -lt $TimeoutSeconds) {
            $process.Refresh()
            if ($process.HasExited) { throw "$Name exited during startup (code $($process.ExitCode))." }
            $ready = $false
            try {
                if ($Name -eq 'backend') {
                    $ready = (Invoke-RestMethod -Uri $ReadyUrl -TimeoutSec 2).status -eq 'ok'
                } else {
                    $ready = (Invoke-WebRequest -UseBasicParsing -Uri $ReadyUrl -TimeoutSec 2).StatusCode -eq 200
                }
            } catch {}
            if ($ready) {
                $process.Refresh()
                if ($process.HasExited) { throw "$Name exited during startup (code $($process.ExitCode))." }
                Set-Content -LiteralPath $pidPath -Value $process.Id
                Write-Output "$Name ready at $ReadyUrl (PID $($process.Id))."
                Write-Output "Logs: $stdout and $stderr"
                return
            }
            Start-Sleep -Milliseconds 250
        }
        throw "$Name did not become ready within $TimeoutSeconds seconds."
    } catch {
        $process.Refresh()
        if (!$process.HasExited) { $process.Kill(); $process.WaitForExit() }
        $tail = if (Test-Path -LiteralPath $stderr) { Get-Content -LiteralPath $stderr -Tail 25 | Out-String }
        throw "$($_.Exception.Message)`nLogs: $stdout and $stderr`n$tail"
    }
}
