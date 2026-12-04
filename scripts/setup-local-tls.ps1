[CmdletBinding()]
param()
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$directory=Join-Path $root '.data/tls'
New-Item -ItemType Directory -Force -Path $directory|Out-Null
$cert=Join-Path $directory 'localhost.crt'
$key=Join-Path $directory 'localhost.key'
if ((Test-Path $cert) -or (Test-Path $key)) {
    if ((Test-Path $cert) -and (Test-Path $key)) { Write-Output $cert; return }
    throw 'Existing certificate and key must be a matching pair'
}
$openssl=(Get-Command openssl.exe -ErrorAction SilentlyContinue).Source
if (-not $openssl) {
    $git=(Get-Command git.exe -ErrorAction Stop).Source
    $openssl=Join-Path (Split-Path -Parent (Split-Path -Parent $git)) 'usr/bin/openssl.exe'
}
if (-not (Test-Path $openssl)) {throw 'OpenSSL from Git for Windows or PATH is required'}
& $openssl req -x509 -newkey rsa:2048 -sha256 -noenc -days 30 -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' -keyout $key -out $cert
if ($LASTEXITCODE) {throw 'Local TLS certificate creation failed'}
Write-Output $cert

