// Biblioteca automática: toma los archivos de "SITIO WEB/PUBLICAR EN LA WEB"
// y deja en PUBLICACION_DIR los archivos y el manifiesto que el script del
// equipo (publicar-biblioteca.ps1) sube al sitio.
// Estar en la carpeta NO alcanza (otras cuentas pueden escribir en ella): solo
// se publica un archivo cuyo contenido exacto (md5) autorizó Pablo Abdenur en
// AUTORIZADOS_FILE, un archivo de su equipo montado en solo lectura.
// Además se retiene lo que parezca privado, borrador o ilegible.
//
// Título, fecha, expediente y autoría salen solo de datos explícitos del
// nombre del archivo (o del número de ingreso escrito en el texto). Lo que no
// se puede verificar queda "pendiente de revisión". Nunca se deduce un estado.

import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdir, writeFile, readdir, rm, rename, readFile, appendFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { extraerConCache, MIME_PDF, MIME_DOCX } from './extraer.js';

const run = promisify(execFile);
const DIR = process.env.PUBLICACION_DIR || '';
const AUTORIZADOS = process.env.AUTORIZADOS_FILE || '';

// Sin archivo (o ilegible) no hay nada autorizado.
async function leerAutorizados() {
  try {
    const datos = JSON.parse((await readFile(AUTORIZADOS, 'utf-8')).replace(/^\uFEFF/, ''));
    return new Set((datos.documentos ?? []).map(d => String(d.md5).toLowerCase()));
  } catch {
    return new Set();
  }
}
export const CARPETA_PUBLICAR = 'SITIO WEB/PUBLICAR EN LA WEB';
const MAXIMO_BYTES = 40 * 1024 * 1024;

export const CATEGORIAS = [
  'Proyectos de ordenanza', 'Pedidos de comunicación', 'Pedidos de informes', 'Dictámenes de comisión',
  'Sesiones ordinarias', 'Ordenanzas impositivas', 'Decretos y resoluciones', 'Actividades institucionales',
];

const normalizar = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// DNI, o CUIL/CUIT de persona física (20, 23, 24, 27). Los CUIT de
// organismos (30, 33) figuran en membretes oficiales.
export function tieneDatosPersonales(texto) {
  return /\bD\.?\s?N\.?\s?I\.?(\s*(N[°º.o]*)?\s*:?\s*)\d{1,2}[.\s]?\d{3}[.\s]?\d{3}/i.test(texto)
    || /\bCUI[LT]\.?(\s*(N[°º.o*]*)?\s*:?\s*)2[0347][-\s.]?\d{7,8}/i.test(texto);
}

export function leerMetadatos(nombre, texto) {
  const base = nombre.replace(/\.(pdf|docx)$/i, '').trim();
  const iso = base.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/);
  const dmy = base.match(/\b(\d{1,2})-(\d{1,2})-(20\d\d)\b/);
  const fecha = iso ? `${iso[3]}/${iso[2]}/${iso[1]}`
    : dmy ? `${dmy[1].padStart(2, '0')}/${dmy[2].padStart(2, '0')}/${dmy[3]}` : null;
  const expediente = base.match(/\b(?:ingreso|expte?\.?|expediente)\s*(?:n[°º.o]*)?\s*(\d{1,6}(?:-\d{2,4})?)/i)?.[1]
    ?? base.match(/\((\d{2,4})\)\s*$/)?.[1]
    ?? texto.match(/\bingreso\s*N[°º]\s*:?\s*(\d{2,4})\b/i)?.[1] ?? null;
  const autoria = base.match(/\bautor(?:es|a)?\s*:?\s+([^()–]+?)(?:\s+-\s+|\(|$)/i)?.[1]?.trim() ?? null;
  const titulo = base
    .replace(/^\d{1,3}\s*\.\s*/, '')
    .replace(/\b20\d\d-\d\d-\d\d\b|\b\d{1,2}-\d{1,2}-20\d\d\b/g, '')
    .replace(/\s+-\s+autor(es|a)?\b.*$/i, '')
    .replace(/\(\d{2,4}\)\s*$/, '')
    .replace(/^[\s\-_]+|[\s\-_]+$/g, '')
    .replace(/\s+/g, ' ') || base;
  return { titulo, fecha, expediente: expediente ? `Nº${expediente}` : null, autoria };
}

async function docxConRevisiones(bytes) {
  const dir = await mkdtemp(join(tmpdir(), 'rev-'));
  try {
    const ruta = join(dir, 'a.docx');
    await writeFile(ruta, bytes);
    const lista = (await run('unzip', ['-l', ruta])).stdout;
    if (/word\/comments\.xml/.test(lista)) return true;
    const xml = (await run('unzip', ['-p', ruta, 'word/document.xml'], { maxBuffer: 64 * 1024 * 1024 })).stdout;
    return /<w:(ins|del)\b/.test(xml);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const slug = s => normalizar(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'documento';

// `descargar(file)` devuelve los bytes (los documentos de Google se exportan a
// PDF). `yaPublicados` son los md5 de los PDF que el sitio ya ofrece.
export async function publicarBiblioteca(archivos, descargar, yaPublicados = new Map()) {
  const resultado = { publicados: [], pendientes: [], retenidos: [], duplicados: [], retirados: [], aceptados: new Set() };
  if (!DIR) return resultado;
  const candidatos = archivos.filter(f => `${f.ruta}/`.startsWith(`${CARPETA_PUBLICAR}/`));
  await mkdir(join(DIR, 'docs'), { recursive: true });
  const documentos = [];
  const vistos = new Map();
  const autorizados = await leerAutorizados();
  const porAutorizar = [];
  const anteriores = await readFile(join(DIR, 'documentos.json'), 'utf-8').then(JSON.parse).catch(() => ({ documentos: [] }));

  for (const file of candidatos.sort((a, b) => `${a.ruta}/${a.name}`.localeCompare(`${b.ruta}/${b.name}`))) {
    const nombre = `${file.ruta.slice(CARPETA_PUBLICAR.length + 1)}/${file.name}`;
    const retener = motivo => resultado.retenidos.push({ archivo: nombre, motivo });
    try {
      const carpeta = file.ruta.slice(CARPETA_PUBLICAR.length + 1).split('/')[0];
      const categoria = CATEGORIAS.find(c => normalizar(c) === normalizar(carpeta));
      if (!categoria) { retener('No está dentro de una de las subcarpetas de categoría.'); continue; }
      // Un documento de Google cambia de contenido en cada exportación: no se puede fijar su autorización.
      if (file.mimeType !== MIME_PDF && file.mimeType !== MIME_DOCX) { retener('Tipo de archivo no admitido (solo PDF o Word).'); continue; }
      if (/borrador|draft|temporal|copia de|privado|confidencial|interno/i.test(file.name)) { retener('El nombre indica borrador o material interno.'); continue; }
      if (Number(file.size ?? 0) > MAXIMO_BYTES) { retener('Supera 40 MB.'); continue; }

      const bytes = await descargar(file);
      if (bytes.length > MAXIMO_BYTES) { retener('Supera 40 MB.'); continue; }
      const mimeType = file.mimeType;
      const md5 = crypto.createHash('md5').update(bytes).digest('hex');
      if (vistos.has(md5)) { resultado.duplicados.push({ archivo: nombre, duplicaA: vistos.get(md5) }); continue; }
      if (yaPublicados.has(md5)) { resultado.duplicados.push({ archivo: nombre, duplicaA: yaPublicados.get(md5) }); continue; }
      vistos.set(md5, nombre);

      const texto = await extraerConCache({ id: file.id, mimeType, md5Checksum: file.md5Checksum || md5 }, async () => bytes);
      if (!texto || texto.replace(/\s/g, '').length < 100) { retener('No se pudo leer el texto: pendiente de revisión.'); continue; }
      if (tieneDatosPersonales(texto)) { retener('Posibles datos personales (DNI o CUIL).'); continue; }
      if (mimeType === MIME_DOCX && await docxConRevisiones(bytes)) { retener('El Word tiene comentarios o control de cambios.'); continue; }

      const datos = leerMetadatos(file.name, texto);
      if (!autorizados.has(md5)) {
        porAutorizar.push({ md5, nombre, categoria, titulo: datos.titulo });
        resultado.pendientes.push(nombre);
        continue;
      }
      const archivo = `${slug(datos.titulo)}-${md5.slice(0, 8)}.${mimeType === MIME_PDF ? 'pdf' : 'docx'}`;
      await writeFile(join(DIR, 'docs', archivo), bytes);
      documentos.push({
        ...datos, categoria, archivo: `biblioteca/docs/${archivo}`, bytes: bytes.length,
        revision: [!datos.fecha && 'fecha', !datos.expediente && 'expediente', !datos.autoria && 'autoría', 'estado legislativo'].filter(Boolean),
      });
      resultado.publicados.push(nombre);
      resultado.aceptados.add(file.id);
    } catch (error) {
      retener(`Error al procesar: ${error.message}`);
      // Un fallo puntual (por ejemplo, de red) no retira lo ya publicado.
      throw new Error(`Biblioteca sin cambios: falló "${nombre}": ${error.message}`);
    }
  }

  const vigentes = new Set(documentos.map(d => d.archivo));
  resultado.retirados = anteriores.documentos.filter(d => !vigentes.has(d.archivo)).map(d => d.titulo);
  for (const archivo of await readdir(join(DIR, 'docs'))) {
    if (!vigentes.has(`biblioteca/docs/${archivo}`)) await rm(join(DIR, 'docs', archivo));
  }
  await writeFile(join(DIR, 'documentos.tmp'), `${JSON.stringify({ documentos }, null, 2)}\n`);
  await rename(join(DIR, 'documentos.tmp'), join(DIR, 'documentos.json'));
  await writeFile(join(DIR, 'pendientes.json'), `${JSON.stringify({ documentos: porAutorizar }, null, 2)}\n`);
  await appendFile(join(DIR, 'registro.jsonl'), `${JSON.stringify({
    fecha: new Date().toISOString(), publicados: resultado.publicados, pendientes: resultado.pendientes, retenidos: resultado.retenidos,
    duplicados: resultado.duplicados, retirados: resultado.retirados,
  })}\n`);
  return resultado;
}
