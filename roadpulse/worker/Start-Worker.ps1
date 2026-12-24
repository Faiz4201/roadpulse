$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:LOCALAPPDATA 'RoadPulseWorker'
$file = Join-Path $dir 'pairing.dpapi'
if (!(Test-Path $file)) {
    Write-Host 'Open https://roadpulse-orpin.vercel.app/admin and click Generate worker key.'
    $key = Read-Host 'Paste worker key (hidden)' -AsSecureString
    if ($key.Length -lt 40) { throw 'Invalid worker key.' }
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    $key | ConvertFrom-SecureString | Set-Content -Path $file
} else { $key = Get-Content $file | ConvertTo-SecureString }
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($key)
try {
    $env:ROADPULSE_WORKER_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    & node (Join-Path $PSScriptRoot 'worker.mjs')
} finally {
    Remove-Item Env:ROADPULSE_WORKER_KEY -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
}
