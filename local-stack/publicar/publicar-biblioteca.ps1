# Sube al sitio la biblioteca automática que deja el rag-service en
# %USERPROFILE%\.pablo-abdenur\publicacion. Corre como tarea programada de
# Windows. Trabaja sobre un clon propio (no toca la copia de trabajo), solo
# puede modificar la carpeta biblioteca/ de la rama main y solo sube archivos
# autorizados con autorizar-documentos.ps1.
#   -Base y -Origen son para pruebas.
param(
  [switch]$Sincronizar,
  [string]$Base = (Join-Path $env:USERPROFILE '.pablo-abdenur'),
  [string]$Origen = 'https://github.com/pabdenur239/pablo-abdenur-web.git'
)
$ErrorActionPreference = 'Stop'
$salida = Join-Path $base 'publicacion'
$clon = Join-Path $base 'repo-publicacion'
$registro = Join-Path $base 'registro-publicacion.log'
$autorizadosArchivo = Join-Path $base 'autorizacion\autorizados.json'
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'never'

function Write-Registro($texto) {
  Add-Content -Path $registro -Value "$(Get-Date -Format 's') $texto" -Encoding utf8
}

# git escribe avisos en stderr: se decide por el código de salida.
function Invoke-Git {
  $previo = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $resultado = & git -C $clon @args 2>&1
  $codigo = $LASTEXITCODE
  $ErrorActionPreference = $previo
  if ($codigo -ne 0) { throw "git $($args[0]) falló: $resultado" }
  $resultado | ForEach-Object { "$_" }
}

try {
  $manifiesto = Join-Path $salida 'documentos.json'
  # Si la sincronización de las 4:00 no corrió (equipo apagado), se hace ahora.
  if ($Sincronizar -or -not (Test-Path $manifiesto) -or (Get-Item $manifiesto).LastWriteTime -lt (Get-Date).AddHours(-20)) {
    Write-Registro 'Sin sincronización reciente: se ejecuta ahora.'
    $previo = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    docker exec local-stack-rag-service-1 node -e "const q=require('http').request({host:'localhost',port:3210,path:'/sync-drive',method:'POST'},r=>{r.resume();r.on('end',()=>process.exit(r.statusCode===200?0:1))});q.end()" 2>&1 | Out-Null
    $codigo = $LASTEXITCODE
    $ErrorActionPreference = $previo
    if ($codigo -ne 0) { throw 'La sincronización falló; no se publica nada.' }
  }
  if (-not (Test-Path $manifiesto) -or (Get-Item $manifiesto).LastWriteTime -lt (Get-Date).AddHours(-20)) {
    throw 'No hay un manifiesto actualizado; no se publica nada.'
  }

  $datos = Get-Content $manifiesto -Raw -Encoding utf8 | ConvertFrom-Json
  $documentos = @($datos.documentos | Where-Object { $_ })
  # Segunda comprobación, fuera del servicio: cada archivo debe estar autorizado.
  $autorizados = @()
  if (Test-Path $autorizadosArchivo) {
    $lista = Get-Content $autorizadosArchivo -Raw -Encoding utf8 | ConvertFrom-Json
    $rechazados = @($lista.rechazados | Where-Object { $_ } | ForEach-Object { "$($_.md5)".ToLower() })
    # Las entradas limitadas al asistente no habilitan la publicación en la web.
    $autorizados = @($lista.documentos | Where-Object { $_ -and $_.uso -ne 'asistente' } |
      ForEach-Object { "$($_.md5)".ToLower() } | Where-Object { $rechazados -notcontains $_ })
  }
  foreach ($d in $documentos) {
    if ($d.archivo -cnotmatch '^biblioteca/docs/[a-z0-9-]+-[0-9a-f]{8}\.(pdf|docx)$') { throw "Ruta no permitida: $($d.archivo)" }
    $local = Join-Path $salida ($d.archivo -replace '^biblioteca/', '')
    if (-not (Test-Path $local)) { throw "Falta el archivo $($d.archivo)" }
    $md5 = (Get-FileHash $local -Algorithm MD5).Hash.ToLower()
    if ($autorizados -notcontains $md5) { throw "Archivo sin autorización: $($d.archivo)" }
  }

  if (-not (Test-Path (Join-Path $clon '.git'))) {
    $ErrorActionPreference = 'Continue'
    git clone --quiet --branch main $Origen $clon 2>&1 | Out-Null
    $ErrorActionPreference = 'Stop'
    if (-not (Test-Path (Join-Path $clon '.git'))) { throw 'No se pudo clonar el repositorio.' }
    Invoke-Git config user.name 'Biblioteca automatica' | Out-Null
    Invoke-Git config user.email 'biblioteca@pabloabdenur.com.ar' | Out-Null
    Invoke-Git config core.autocrlf false | Out-Null
  }
  Invoke-Git fetch --quiet origin main | Out-Null
  Invoke-Git checkout --quiet main | Out-Null
  Invoke-Git reset --quiet --hard origin/main | Out-Null

  $destino = Join-Path $clon 'biblioteca'
  $docs = Join-Path $destino 'docs'
  if (Test-Path $docs) { Remove-Item $docs -Recurse -Force }
  New-Item -ItemType Directory -Force $destino | Out-Null
  Copy-Item $manifiesto (Join-Path $destino 'documentos.json') -Force
  if ($documentos.Count) {
    New-Item -ItemType Directory -Force $docs | Out-Null
    foreach ($d in $documentos) {
      Copy-Item (Join-Path $salida ($d.archivo -replace '^biblioteca/', '')) (Join-Path $clon $d.archivo)
    }
  }

  Invoke-Git add -A -- biblioteca | Out-Null
  $cambios = @(Invoke-Git diff --cached --name-only | Where-Object { $_ -and $_ -notmatch '^warning' })
  if (-not $cambios.Count) { Write-Registro "Sin cambios ($($documentos.Count) documentos)."; exit 0 }
  if ($cambios | Where-Object { $_ -notlike 'biblioteca/*' }) { throw 'Hay cambios fuera de biblioteca/; no se publica.' }
  Invoke-Git commit --quiet -m "Biblioteca automática: actualizar documentos ($($documentos.Count))" | Out-Null
  Invoke-Git push --quiet origin main | Out-Null
  Write-Registro "Publicado: $($documentos.Count) documentos; archivos modificados: $($cambios -join ', ')"
} catch {
  Write-Registro "ERROR: $($_.Exception.Message)"
  exit 1
}
