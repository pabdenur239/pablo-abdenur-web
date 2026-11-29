// Autorización única de Pablo Abdenur para la biblioteca web y el Secretario
// Virtual. Se identifica el contenido exacto (md5): un documento nuevo o
// modificado no se publica ni se indexa hasta que Pablo lo autorice con
// publicar/autorizar-documentos.ps1. El archivo se monta en solo lectura.
//
// Entradas con uso "asistente": documentos que el asistente ya usaba al
// incorporar este control; no habilitan la publicación en la web.

import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { evaluarPorNombre } from './filtros.js';
import { MIME_PDF, MIME_DOCX } from './extraer.js';

const GOOGLE_DOC = 'application/vnd.google-apps.document';
export const md5 = datos => crypto.createHash('md5').update(datos).digest('hex');
const clave = d => String(d.md5).toLowerCase();

// Si el archivo falta o está dañado se lanza el error: la sincronización se
// corta sin publicar, retirar ni indexar nada.
export async function leerAutorizacion(archivo = process.env.AUTORIZADOS_FILE) {
  let datos;
  try {
    datos = JSON.parse((await readFile(archivo, 'utf-8')).replace(/^﻿/, ''));
  } catch {
    throw new Error('No se pudo leer el archivo de autorizaciones. No se modificó nada.');
  }
  const rechazados = new Set((datos.rechazados ?? []).map(clave));
  const vigentes = (datos.documentos ?? []).filter(d => !rechazados.has(clave(d)));
  return {
    asistente: new Set(vigentes.map(clave)),
    web: new Set(vigentes.filter(d => d.uso !== 'asistente').map(clave)),
    rechazados,
  };
}

// Separa lo que el asistente puede indexar. Los archivos de la carpeta de
// publicación ya llegan decididos por la biblioteca (`aceptados`).
export async function filtrarParaAsistente(archivos, { autorizacion, carpetaPublicar, aceptados, exportarDocumento }) {
  const permitidos = [];
  const pendientes = [];
  const rechazados = [];
  const errores = [];
  for (const file of archivos) {
    const nombre = `${file.ruta}/${file.name}`;
    // PDF ya publicados en el sitio (su publicación fue aprobada).
    if (file.url) {
      if (autorizacion.rechazados.has(file.md5Checksum)) rechazados.push(nombre);
      else permitidos.push(file);
      continue;
    }
    if (`${file.ruta}/`.startsWith(`${carpetaPublicar}/`)) {
      if (aceptados.has(file.id)) permitidos.push(file);
      continue;
    }
    // Lo que no es público o no se puede leer lo descarta la indexación.
    if (!evaluarPorNombre(file, file.ruta).indexar || ![MIME_PDF, MIME_DOCX, GOOGLE_DOC].includes(file.mimeType)) {
      permitidos.push(file);
      continue;
    }
    let version = file.md5Checksum;
    let actual = file;
    if (file.mimeType === GOOGLE_DOC) {
      try {
        const texto = await exportarDocumento(file);
        if (!texto) throw new Error('exportación vacía');
        version = md5(texto);
        actual = { ...file, texto };
      } catch (error) {
        errores.push(`${file.name}: ${error.message}`);
        continue;
      }
    }
    if (autorizacion.rechazados.has(version)) rechazados.push(nombre);
    else if (!autorizacion.asistente.has(version)) pendientes.push({ md5: version, id: file.id, nombre, categoria: 'Solo Secretario Virtual' });
    else permitidos.push(actual);
  }
  return { permitidos, pendientes, rechazados, errores };
}
