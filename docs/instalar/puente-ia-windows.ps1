# Puente Cientifico: tu propio servidor de IA (FreeLLMAPI) en Windows, en una terminal.
# Uso (PowerShell o cmd):
#   powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://humanx123.github.io/puente-cientifico/instalar/puente-ia-windows.ps1 | iex"
# La app de escritorio lo abre sola en una ventana de cmd con el boton "Instalar o activar".
# Que hace (sin permisos de administrador):
#   1. Usa tu Node 22.13+ o, si no hay, descarga Node LTS portable de nodejs.org (comprobado con SHASUMS256.txt)
#      en %LOCALAPPDATA%\PuenteCientifico\node.
#   2. Descarga el servidor (FreeLLMAPI ya empaquetado, ~4 MB), comprueba su huella y lo deja en %USERPROFILE%\.puente-ia.
#   3. Crea el comando "puente-ia" (%LOCALAPPDATA%\PuenteCientifico\bin, anadido a tu PATH de usuario).
#   4. Abre el asistente: enciende un servidor nuevo y unico para este equipo, pide tus claves y conecta la app.
# Variables opcionales: PUENTE_IA_SIN_ASISTENTE=1 (solo actualizar), PUENTE_IA_TGZ=<ruta de un servidor.tgz local>,
#   PUENTE_IA_SIN_PATH=1 (no tocar el PATH del usuario).
# Codigo: https://github.com/humanx123/puente-cientifico/tree/feat/app/servidor
$SHA256 = 'df47c24828f754020413674b73264ed49dc1b7aff6ea26a7e0fc464856d663f0'
$Sitio = 'https://humanx123.github.io/puente-cientifico/instalar'

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Paso($t) { Write-Host "> $t" -ForegroundColor Cyan }
function Fallo($t) { Write-Host "X $t" -ForegroundColor Red; throw $t }
function Node-Bueno($exe) {
  try { $v = & $exe -p 'process.versions.node' 2>$null } catch { return $false }
  if (-not $v) { return $false }
  $p = $v.Trim().Split('.') | ForEach-Object { [int]$_ }
  return ($p[0] -gt 22) -or ($p[0] -eq 22 -and $p[1] -ge 13)
}

$Raiz = Join-Path $env:LOCALAPPDATA 'PuenteCientifico'
$Bin = Join-Path $Raiz 'bin'
$Base = Join-Path $env:USERPROFILE '.puente-ia'
$Asistente = -not $env:PUENTE_IA_SIN_ASISTENTE
New-Item -ItemType Directory -Force $Raiz, $Bin, $Base | Out-Null

# 1. Node
$node = $null
$enPath = Get-Command node -ErrorAction SilentlyContinue
if ($enPath -and (Node-Bueno $enPath.Source)) { $node = $enPath.Source }
$propio = Join-Path $Raiz 'node\node.exe'
if (-not $node -and (Test-Path $propio) -and (Node-Bueno $propio)) { $node = $propio }
if (-not $node) {
  Paso 'Descargando Node LTS portable (unos 30 MB, solo la primera vez)...'
  $arq = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
  $lista = Invoke-RestMethod 'https://nodejs.org/dist/index.json'
  $rel = $lista | Where-Object { $_.lts -and $_.files -contains "win-$arq-zip" } | Select-Object -First 1
  if (-not $rel) { Fallo 'No encontre una version de Node para este equipo.' }
  $nombre = "node-$($rel.version)-win-$arq.zip"
  $tmp = Join-Path ([IO.Path]::GetTempPath()) ("puente-node-" + [guid]::NewGuid())
  New-Item -ItemType Directory $tmp | Out-Null
  try {
    $zip = Join-Path $tmp $nombre
    Invoke-WebRequest "https://nodejs.org/dist/$($rel.version)/$nombre" -OutFile $zip -UseBasicParsing
    $sumas = (Invoke-WebRequest "https://nodejs.org/dist/$($rel.version)/SHASUMS256.txt" -UseBasicParsing).Content
    $esperado = ($sumas -split "`n" | Where-Object { $_ -match "\s$([regex]::Escape($nombre))$" } | Select-Object -First 1) -replace '\s.*$', ''
    $real = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
    if (-not $esperado -or $real -ne $esperado.Trim().ToLower()) { Fallo 'La descarga de Node no coincide con su huella.' }
    Expand-Archive $zip -DestinationPath $tmp -Force
    $dir = Join-Path $Raiz 'node'
    if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
    Move-Item (Join-Path $tmp ($nombre -replace '\.zip$', '')) $dir
  } finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
  $node = $propio
  if (-not (Node-Bueno $node)) { Fallo 'Node no arranco en este equipo.' }
  Paso "Node $($rel.version) listo"
}

# 2. Servidor
$tmp = Join-Path ([IO.Path]::GetTempPath()) ("puente-ia-" + [guid]::NewGuid())
New-Item -ItemType Directory $tmp, (Join-Path $tmp 'app') | Out-Null
try {
  $tgz = Join-Path $tmp 's.tgz'
  if ($env:PUENTE_IA_TGZ -and (Test-Path $env:PUENTE_IA_TGZ)) {
    Paso 'Usando el servidor incluido en Puente Cientifico...'
    Copy-Item $env:PUENTE_IA_TGZ $tgz
  } else {
    Paso 'Descargando el servidor...'
    Invoke-WebRequest "$Sitio/servidor.tgz" -OutFile $tgz -UseBasicParsing
  }
  if ((Get-FileHash $tgz -Algorithm SHA256).Hash.ToLower() -ne $SHA256) { Fallo 'El servidor no coincide con su huella. Vuelve a intentarlo en unos minutos.' }
  & "$env:SystemRoot\System32\tar.exe" -xzf $tgz -C (Join-Path $tmp 'app')
  if ($LASTEXITCODE) { Fallo 'No se pudo descomprimir el servidor.' }

  $cli = Join-Path $Base 'app\puente-ia.mjs'
  $estaba = (Test-Path $cli) -and (Test-Path (Join-Path $Base 'servidor.pid'))
  if ($estaba) { & $node $cli detener | Out-Null }
  $app = Join-Path $Base 'app'
  if (Test-Path $app) { Remove-Item $app -Recurse -Force }
  Move-Item (Join-Path $tmp 'app') $app
} finally { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }

# 3. Comando
$cmd = Join-Path $Bin 'puente-ia.cmd'
Set-Content -Path $cmd -Encoding ASCII -Value "@echo off`r`n`"$node`" `"$Base\app\puente-ia.mjs`" %*"
$pathUsuario = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not $env:PUENTE_IA_SIN_PATH -and -not (($pathUsuario -split ';') -contains $Bin)) {
  $nuevo = if ($pathUsuario) { $pathUsuario.TrimEnd(';') + ';' + $Bin } else { $Bin }
  [Environment]::SetEnvironmentVariable('Path', $nuevo, 'User')
}
if (-not (($env:Path -split ';') -contains $Bin)) { $env:Path = "$env:Path;$Bin" }
Paso 'Instalado. Comando: puente-ia (en una ventana nueva de cmd o PowerShell)'

# 4. Asistente
if ($Asistente) {
  & $cmd asistente
} elseif ($estaba) {
  & $cmd iniciar
}
