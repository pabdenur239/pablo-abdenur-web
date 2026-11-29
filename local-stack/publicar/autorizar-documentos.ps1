# Autorización de publicación, solo para Pablo Abdenur. Muestra los documentos
# de "PUBLICAR EN LA WEB" que esperan aprobación y publica los que él acepte.
# La autorización queda en este equipo y vale para el contenido exacto (md5).
$ErrorActionPreference = 'Stop'
$base = Join-Path $env:USERPROFILE '.pablo-abdenur'
$pendientesArchivo = Join-Path $base 'publicacion\pendientes.json'
$autorizadosArchivo = Join-Path $base 'autorizacion\autorizados.json'

if (-not (Test-Path $pendientesArchivo)) { Write-Host 'Todavía no hay una lista de pendientes.'; exit 0 }
$pendientes = @((Get-Content $pendientesArchivo -Raw -Encoding utf8 | ConvertFrom-Json).documentos | Where-Object { $_ })
if (-not $pendientes.Count) { Write-Host 'No hay documentos pendientes de autorización.'; exit 0 }

$autorizados = @()
if (Test-Path $autorizadosArchivo) {
  $autorizados = @((Get-Content $autorizadosArchivo -Raw -Encoding utf8 | ConvertFrom-Json).documentos | Where-Object { $_ })
}
$nuevos = 0
foreach ($d in $pendientes) {
  Write-Host ""
  Write-Host "Archivo:   $($d.nombre)"
  Write-Host "Categoría: $($d.categoria)"
  if ((Read-Host '¿Autorizás publicarlo en pabloabdenur.com.ar? (s/N)') -ne 's') { continue }
  $autorizados += [pscustomobject]@{ md5 = $d.md5; nombre = $d.nombre; autorizado = (Get-Date -Format 's') }
  $nuevos++
}
if (-not $nuevos) { Write-Host 'No se autorizó ningún documento.'; exit 0 }

New-Item -ItemType Directory -Force (Split-Path $autorizadosArchivo) | Out-Null
[IO.File]::WriteAllText($autorizadosArchivo, (ConvertTo-Json @{ documentos = @($autorizados) } -Depth 4))
Write-Host 'Publicando (puede tardar unos minutos)...'
& (Join-Path $PSScriptRoot 'publicar-biblioteca.ps1') -Sincronizar
Get-Content (Join-Path $base 'registro-publicacion.log') -Tail 1 -Encoding utf8
