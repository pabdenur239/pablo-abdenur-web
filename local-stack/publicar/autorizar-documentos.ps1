# Autorización de documentos, solo para Pablo Abdenur. Una sola decisión vale
# para la biblioteca web y para el Secretario Virtual, sobre el contenido exacto
# del archivo (md5). Se abre con "Autorizar documentos.cmd".
#   -Base y -SinPublicar son para pruebas (no sincronizan ni publican).
param(
  [ValidateSet('menu', 'revisar', 'retirar', 'restituir')][string]$Accion = 'menu',
  [string]$Base = (Join-Path $env:USERPROFILE '.pablo-abdenur'),
  [switch]$SinPublicar
)
$ErrorActionPreference = 'Stop'
$pendientesArchivo = Join-Path $Base 'publicacion\pendientes.json'
$autorizadosArchivo = Join-Path $Base 'autorizacion\autorizados.json'

function Read-Lista($datos, $nombre) { @($datos.$nombre | Where-Object { $_ }) }

function Read-Autorizaciones {
  if (-not (Test-Path $autorizadosArchivo)) { return @{ documentos = @(); rechazados = @() } }
  # Si el archivo está dañado se corta acá, sin sobrescribirlo.
  $datos = Get-Content $autorizadosArchivo -Raw -Encoding utf8 | ConvertFrom-Json
  @{ documentos = @(Read-Lista $datos 'documentos'); rechazados = @(Read-Lista $datos 'rechazados') }
}

function Save-Autorizaciones($datos) {
  New-Item -ItemType Directory -Force (Split-Path $autorizadosArchivo) | Out-Null
  $json = ConvertTo-Json @{ documentos = @($datos.documentos); rechazados = @($datos.rechazados) } -Depth 4
  [IO.File]::WriteAllText("$autorizadosArchivo.tmp", $json)
  Move-Item "$autorizadosArchivo.tmp" $autorizadosArchivo -Force
}

# Lee Drive, aplica las decisiones y actualiza la web.
function Update-Sitio($mensaje) {
  if ($SinPublicar) { return }
  Write-Host $mensaje
  & (Join-Path $PSScriptRoot 'publicar-biblioteca.ps1') -Sincronizar
  $ultima = Get-Content (Join-Path $Base 'registro-publicacion.log') -Tail 1 -Encoding utf8
  Write-Host $ultima
  if ($ultima -match 'ERROR') {
    Write-Host 'No se pudo completar. Revisá que Docker esté en marcha y volvé a intentar.' -ForegroundColor Red
    exit 1
  }
}

function Invoke-Revisar {
  Update-Sitio 'Buscando documentos nuevos o modificados en Drive (puede tardar unos minutos)...'
  if (-not (Test-Path $pendientesArchivo)) { Write-Host 'Todavía no hay una lista de pendientes.'; return }
  $datos = Read-Autorizaciones
  $decididos = @($datos.rechazados | ForEach-Object { $_.md5 })
  $pendientes = @(Read-Lista (Get-Content $pendientesArchivo -Raw -Encoding utf8 | ConvertFrom-Json) 'documentos' |
    Where-Object { $decididos -notcontains $_.md5 })
  if (-not $pendientes.Count) { Write-Host 'No hay documentos pendientes de autorización.'; return }

  Write-Host "Hay $($pendientes.Count) documento(s) pendiente(s). Abrí el enlace y leelo antes de decidir."
  $cambios = 0
  foreach ($d in $pendientes) {
    Write-Host ''
    Write-Host "Archivo: $($d.nombre)"
    Write-Host "Destino: $($d.categoria)"
    if ($d.id) { Write-Host "Ver:     https://drive.google.com/file/d/$($d.id)/view" }
    $respuesta = "$(Read-Host '[s] autorizar   [r] rechazar   [Enter] dejar pendiente')".Trim().ToLower()
    $entrada = [pscustomobject]@{ md5 = $d.md5; nombre = $d.nombre; fecha = (Get-Date -Format 's') }
    if ($respuesta -eq 's') {
      # Reemplaza una autorización anterior limitada al asistente.
      $datos.documentos = @($datos.documentos | Where-Object { $_.md5 -ne $d.md5 }) + $entrada
    } elseif ($respuesta -eq 'r') {
      $datos.documentos = @($datos.documentos | Where-Object { $_.md5 -ne $d.md5 })
      $datos.rechazados = @($datos.rechazados) + $entrada
    } else { continue }
    $cambios++
  }
  if (-not $cambios) { Write-Host 'No se hicieron cambios.'; return }
  Save-Autorizaciones $datos
  Update-Sitio 'Aplicando las decisiones...'
  Write-Host 'Listo.'
}

# Muestra una lista numerada, filtrada por nombre, y devuelve el elegido.
function Select-Documento($lista) {
  if (-not $lista.Count) { Write-Host 'No hay documentos en esa lista.'; return $null }
  $filtro = "$(Read-Host 'Parte del nombre a buscar (Enter muestra todos)')".Trim()
  $vista = @($lista | Where-Object { -not $filtro -or $_.nombre -like "*$filtro*" } | Sort-Object nombre)
  if (-not $vista.Count) { Write-Host 'Ningún documento coincide.'; return $null }
  for ($i = 0; $i -lt $vista.Count; $i++) { Write-Host "$($i + 1). $($vista[$i].nombre)" }
  $n = 0
  if (-not [int]::TryParse("$(Read-Host 'Número (Enter cancela)')", [ref]$n) -or $n -lt 1 -or $n -gt $vista.Count) { return $null }
  $vista[$n - 1]
}

function Invoke-Retirar {
  $datos = Read-Autorizaciones
  $elegido = Select-Documento $datos.documentos
  if (-not $elegido) { return }
  if ("$(Read-Host "¿Retirar '$($elegido.nombre)' de la web y del asistente? (s/N)")".Trim().ToLower() -ne 's') { return }
  $datos.documentos = @($datos.documentos | Where-Object { $_.md5 -ne $elegido.md5 })
  $datos.rechazados = @($datos.rechazados) + [pscustomobject]@{ md5 = $elegido.md5; nombre = $elegido.nombre; fecha = (Get-Date -Format 's') }
  Save-Autorizaciones $datos
  Update-Sitio 'Retirando (puede tardar unos minutos)...'
  Write-Host 'Retirado.'
}

# Quita un rechazo: el documento vuelve a quedar pendiente de autorización.
function Invoke-Restituir {
  $datos = Read-Autorizaciones
  $elegido = Select-Documento $datos.rechazados
  if (-not $elegido) { return }
  $datos.rechazados = @($datos.rechazados | Where-Object { $_.md5 -ne $elegido.md5 })
  Save-Autorizaciones $datos
  Write-Host 'Vuelve a estar pendiente: elegí "Revisar" para autorizarlo.'
}

if ($Accion -eq 'menu') {
  Write-Host 'Documentos de pabloabdenur.com.ar'
  Write-Host '1. Revisar y autorizar documentos nuevos o modificados'
  Write-Host '2. Retirar un documento autorizado'
  Write-Host '3. Volver a considerar un documento rechazado o retirado'
  $Accion = @{ '1' = 'revisar'; '2' = 'retirar'; '3' = 'restituir' }["$(Read-Host 'Opción')".Trim()]
}
switch ($Accion) {
  'revisar' { Invoke-Revisar }
  'retirar' { Invoke-Retirar }
  'restituir' { Invoke-Restituir }
}
