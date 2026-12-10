# Instala y prepara FreeLLMAPI en Windows para usarlo desde Puente Cientifico (app web o Android).
# Uso (PowerShell):
#   irm https://humanx123.github.io/puente-cientifico/instalar/freellmapi-pc.ps1 | iex
# Que hace:
#   1. Descarga el instalador oficial mas reciente de FreeLLMAPI (github.com/tashfeenahmed/freellmapi),
#      comprueba su SHA-256 con SHA256SUMS.txt y lo instala para tu usuario (sin permisos de administrador).
#   2. Autoriza la app web de Puente Cientifico (variable de usuario DASHBOARD_ORIGINS).
#   3. Activa el acceso desde la Wi-Fi para el telefono (lanAccess en %APPDATA%\FreeLLMAPI\config.json).
#      Para no activarlo: $env:PUENTE_SIN_LAN = '1' antes de ejecutar.
#   4. Arranca FreeLLMAPI y muestra la direccion que debes escribir en la app.
# No pide ni guarda contrasenas ni claves.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = 'tashfeenahmed/freellmapi'
$Origen = 'https://humanx123.github.io'
$Lan = -not $env:PUENTE_SIN_LAN

function Paso($t) { Write-Host "`n==> $t" -ForegroundColor Cyan }
function Exe-FreeLLMAPI {
  foreach ($c in "$env:LOCALAPPDATA\Programs\FreeLLMAPI\FreeLLMAPI.exe", "$env:LOCALAPPDATA\Programs\freellmapi-desktop\FreeLLMAPI.exe") {
    if (Test-Path $c) { return $c }
  }
  return $null
}
function Puerto {
  try { $p = (Get-Content "$env:APPDATA\FreeLLMAPI\config.json" -Raw | ConvertFrom-Json).port; if ($p) { return [int]$p } } catch {}
  return 31415
}

# 1. Instalar
$exe = Exe-FreeLLMAPI
if ($exe) {
  Paso "FreeLLMAPI ya esta instalado ($exe)"
} else {
  Paso '1/4 Buscando la ultima version de FreeLLMAPI'
  $rel = Invoke-RestMethod "https://api.github.com/repos/$Repo/releases/latest" -Headers @{ 'User-Agent' = 'PuenteCientifico' }
  $activo = $rel.assets | Where-Object { $_.name -match '^FreeLLMAPI-Setup-[\d.]+\.exe$' } | Select-Object -First 1
  $sumas = $rel.assets | Where-Object { $_.name -eq 'SHA256SUMS.txt' } | Select-Object -First 1
  if (-not $activo -or -not $sumas) { throw "La version $($rel.tag_name) no trae instalador de Windows con SHA256SUMS.txt." }
  $txt = (Invoke-WebRequest $sumas.browser_download_url -UseBasicParsing).Content
  if ($txt -is [byte[]]) { $txt = [Text.Encoding]::UTF8.GetString($txt) }
  $esperado = ($txt -split "`n" | Where-Object { $_.Trim().EndsWith($activo.name) } | Select-Object -First 1) -split '\s+' | Select-Object -First 1
  if (-not $esperado) { throw "SHA256SUMS.txt no incluye $($activo.name)." }

  Paso "Descargando $($activo.name) ($([math]::Round($activo.size / 1MB)) MB)"
  $destino = Join-Path $env:TEMP $activo.name
  Invoke-WebRequest $activo.browser_download_url -OutFile $destino -UseBasicParsing
  $real = (Get-FileHash $destino -Algorithm SHA256).Hash.ToLower()
  if ($real -ne $esperado.ToLower()) { Remove-Item $destino -Force; throw 'La descarga no coincide con el SHA-256 publicado; no se instala.' }
  Write-Host "SHA-256 verificado."

  Paso 'Instalando (sin ventanas)'
  $p = Start-Process $destino -ArgumentList '/S' -Wait -PassThru
  Remove-Item $destino -Force -ErrorAction SilentlyContinue
  $exe = Exe-FreeLLMAPI
  if ($p.ExitCode -ne 0 -or -not $exe) { throw "El instalador termino con codigo $($p.ExitCode)." }
  Write-Host "Instalado en $exe"
}

# 2. Autorizar la app web
Paso "2/4 Autorizando la app web ($Origen)"
$actual = [Environment]::GetEnvironmentVariable('DASHBOARD_ORIGINS', 'User')
$lista = @(($actual -split ',') | ForEach-Object { $_.Trim() } | Where-Object { $_ })
if ($lista -notcontains $Origen) { $lista += $Origen; [Environment]::SetEnvironmentVariable('DASHBOARD_ORIGINS', ($lista -join ','), 'User') }
$env:DASHBOARD_ORIGINS = ($lista -join ',')
Write-Host "DASHBOARD_ORIGINS = $env:DASHBOARD_ORIGINS"

# 3. Acceso desde la Wi-Fi
$dirCfg = "$env:APPDATA\FreeLLMAPI"
if ($Lan) {
  Paso '3/4 Activando el acceso desde la Wi-Fi (para el telefono)'
  New-Item -ItemType Directory -Force $dirCfg | Out-Null
  $f = Join-Path $dirCfg 'config.json'
  $cfg = [ordered]@{}
  if (Test-Path $f) { try { (Get-Content $f -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $cfg[$_.Name] = $_.Value } } catch {} }
  $cfg['lanAccess'] = $true
  [IO.File]::WriteAllText($f, ($cfg | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
  Write-Host 'lanAccess activado. Si Windows pregunta por el firewall, permite "Redes privadas".'
} else { Paso '3/4 Acceso desde la Wi-Fi: sin cambios' }

# 4. Arrancar
Paso '4/4 Arrancando FreeLLMAPI'
Get-Process FreeLLMAPI -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 800
Start-Process $exe -WorkingDirectory (Split-Path $exe)
$puerto = Puerto
$ok = $false
for ($i = 0; $i -lt 45 -and -not $ok; $i++) {
  Start-Sleep 1
  try { Invoke-RestMethod "http://127.0.0.1:$puerto/api/auth/status" -TimeoutSec 2 | Out-Null; $ok = $true } catch {}
}
if (-not $ok) { Write-Warning "FreeLLMAPI no respondio todavia en el puerto $puerto. Abrelo desde el menu Inicio." }

$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -match '^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)' -and $_.PrefixOrigin -ne 'WellKnown' } |
  Select-Object -ExpandProperty IPAddress
Write-Host "`nListo." -ForegroundColor Green
Write-Host "  App web en este PC:  localhost:$puerto"
if ($Lan) { foreach ($ip in $ips) { Write-Host "  App Android (Wi-Fi): ${ip}:$puerto" } }
Write-Host "`nEn Puente Cientifico > Ajustes > "FreeLLMAPI en el PC", escribe esa direccion y pulsa "Obtener clave con mi cuenta""
Write-Host '(la primera vez crea la cuenta) y luego "Configurar FreeLLMAPI" para anadir claves de proveedores.'
