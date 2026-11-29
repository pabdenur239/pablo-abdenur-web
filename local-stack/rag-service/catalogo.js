// Catálogo documental: convierte las fichas ya publicadas en el sitio (y la
// biblioteca automática) en registros, y arma las respuestas citando esos
// registros tal cual. Autorías, votaciones y estados salen del documento
// publicado; el modelo de lenguaje no interviene.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export const SITIO_URL = (process.env.SITIO_URL || 'https://pabloabdenur.com.ar').replace(/\/$/, '');
const CACHE = join(process.env.CACHE_DIR || '/tmp', 'catalogo.json');

let registros = [];

const entidades = s => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const limpiar = h => entidades(h.replace(/<span class="legis-pdf">.*?<\/a><\/span>/gs, ' ').replace(/<[^>]+>/g, ' '))
  .replace(/\s+/g, ' ').replace(/ ([.,;:)])/g, '$1').trim();
const todos = (h, re) => [...h.matchAll(re)].map(m => limpiar(m[1])).filter(Boolean);

// Devuelve el bloque <div> completo que empieza en `inicio` (cuenta anidados).
function bloqueDiv(html, inicio) {
  const re = /<div\b|<\/div>/g;
  re.lastIndex = inicio;
  let nivel = 0, m;
  while ((m = re.exec(html))) {
    nivel += m[0] === '</div>' ? -1 : 1;
    if (nivel === 0) return html.slice(inicio, re.lastIndex);
  }
  return html.slice(inicio);
}

export function parsearActividad(html) {
  const url = `${SITIO_URL}/actividad-legislativa.html`;
  const grupos = [...html.matchAll(/<details class="legis-doclist"[^>]*>\s*<summary>(.*?)<\/summary>/gs)]
    .map(m => ({ desde: m.index, seccion: limpiar(m[1]).replace(/\s*\(\d+\)$/, ''), id: m[0].match(/id="([^"]+)"/)?.[1] ?? null }));
  const impositivas = html.indexOf('id="impositivas"');
  const salida = [];
  for (const m of html.matchAll(/<div class="legis-ficha"[^>]*>/g)) {
    const bloque = bloqueDiv(html, m.index);
    const grupo = [...grupos].reverse().find(g => g.desde < m.index);
    const meta = bloque.match(/<div class="legis-ficha-meta">(.*?)<\/div>/s)?.[1] ?? '';
    const ancla = bloque.match(/id="([^"]+)"/)?.[1] ?? grupo?.id;
    salida.push({
      origen: 'actividad',
      titulo: limpiar(bloque.match(/<b[^>]*>(.*?)<\/b>/s)?.[1] ?? ''),
      seccion: grupo?.seccion ?? '',
      grupo: grupo?.id ?? null,
      impositiva: impositivas > 0 && m.index > impositivas,
      ancla,
      meta: todos(meta, /<span>(.*?)<\/span>/gs),
      texto: todos(bloque, /<p class="resumen">(.*?)<\/p>/gs),
      estado: todos(bloque, /<p class="legis-ficha-status">(.*?)<\/p>/gs),
      pdfs: [...bloque.matchAll(/href="(assets\/docs\/[^"]+\.pdf)" target/g)].map(x => x[1]),
      url: ancla ? `${url}#${ancla}` : url,
    });
  }
  const prep = html.match(/<ul class="legis-prep">(.*?)<\/ul>/s)?.[1] ?? '';
  for (const li of prep.matchAll(/<li>(.*?)<\/li>/gs)) {
    salida.push({
      origen: 'preparacion', titulo: limpiar(li[1].match(/<b>(.*?)<\/b>/s)?.[1] ?? ''), seccion: 'Proyectos en preparación',
      meta: [], texto: todos(li[1], /<span(?: class="[^"]*")?>(.*?)<\/span>/gs),
      estado: ['Todavía no presentado formalmente ante el Concejo Deliberante.'], pdfs: [], url: `${url}#preparacion`,
    });
  }
  return salida.filter(r => r.titulo);
}

export function parsearPagina(html, origen, archivo) {
  const principal = html.match(/<main[^>]*>(.*)<\/main>/s)?.[1] ?? html;
  return principal.split(/(?=<h2\b)/).slice(1).map(parte => ({
    origen,
    titulo: limpiar(parte.match(/<h2[^>]*>(.*?)<\/h2>/s)?.[1] ?? ''),
    seccion: origen,
    meta: [],
    texto: todos(parte.replace(/<h2[^>]*>.*?<\/h2>/s, ''), /<(?:p|li|h3|tr)\b[^>]*>(.*?)<\/(?:p|li|h3|tr)>/gs),
    estado: [], pdfs: [], url: `${SITIO_URL}/${archivo}`,
  })).filter(r => r.titulo && r.texto.length);
}

export function registrosDeBiblioteca(manifiesto) {
  return (manifiesto?.documentos ?? []).map(d => ({
    origen: 'biblioteca',
    titulo: d.titulo,
    seccion: d.categoria,
    meta: [d.categoria, `Fecha: ${d.fecha ?? 'pendiente de revisión'}`,
      `Expediente: ${d.expediente ?? 'pendiente de revisión'}`, `Autoría: ${d.autoria ?? 'pendiente de revisión'}`],
    texto: [], estado: ['Estado legislativo: pendiente de revisión.'], pdfs: [],
    url: `${SITIO_URL}/${d.archivo}`,
  }));
}

async function pedir(ruta) {
  const res = await fetch(`${SITIO_URL}/${ruta}`, { signal: AbortSignal.timeout(20_000), cache: 'no-store' });
  if (!res.ok) throw new Error(`${ruta}: ${res.status}`);
  return res.text();
}

export async function actualizarCatalogo() {
  try {
    const [actividad, ejesa, prodecom] = await Promise.all(
      ['actividad-legislativa.html', 'ejesa.html', 'prodecom.html'].map(pedir));
    const biblioteca = await pedir('biblioteca/documentos.json').then(JSON.parse).catch(() => null);
    const nuevos = [
      ...parsearActividad(actividad),
      ...parsearPagina(ejesa, 'ejesa', 'ejesa.html'),
      ...parsearPagina(prodecom, 'prodecom', 'prodecom.html'),
      ...registrosDeBiblioteca(biblioteca),
    ];
    if (nuevos.length < 10) throw new Error('El sitio devolvió muy pocas fichas.');
    registros = nuevos;
    await mkdir(join(CACHE, '..'), { recursive: true });
    await writeFile(CACHE, JSON.stringify(registros));
  } catch (error) {
    console.error('Catálogo: no se pudo actualizar:', error.message);
    if (!registros.length) {
      try { registros = JSON.parse(await readFile(CACHE, 'utf-8')); } catch { /* sin copia previa */ }
    }
  }
  return registros.length;
}

// ---------- Respuestas ----------

const normalizar = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const VACIAS = new Set(('que cual cuales como cuando donde quien quienes por para con sin sobre del las los una uno unos unas el la de en y o a al se su sus '
  + 'es son fue fueron esta estan hay tiene tienen pidio pide dice propone presento presentado aprobo aprobado aprobada voto votacion estado vigente '
  + 'proyecto proyectos ordenanza ordenanzas pedido pedidos informe dictamen dictamenes concejo concejal concejales deliberante municipal municipio '
  + 'pablo abdenur contame decime quiero saber informacion paso sigue todavia ya mi me lo le').split(' '));
const raices = s => [...new Set(normalizar(s).split(/[^a-z0-9]+/).filter(p => p.length > 2 && !VACIAS.has(p)).map(p => p.slice(0, 5)))];

const PRIMERA_PERSONA = /(^|\s)(impulsé|firmé|participé|acompañé|voté|presenté|impulso|mi |mis )/i;

function ficha(r, { corto = false } = {}) {
  const lineas = [r.titulo];
  if (r.meta.length) lineas.push(r.meta.join(' · '));
  if (!corto) {
    for (const t of r.texto) lineas.push(PRIMERA_PERSONA.test(t) ? `En palabras del concejal: «${t}»` : t);
  }
  const estado = r.estado.map(e => e.replace(/\s*PDF todavía no disponible\.?|\s*PDF en preparación para publicación\.?/g, '').trim()).filter(Boolean);
  lineas.push(...(corto ? estado.slice(0, 1) : estado));
  const legislativo = /Proyecto de|Pedido de/.test(r.meta.join(' '));
  if (legislativo && !/aprobad|ratificad|resultado/i.test([...r.meta, ...estado].join(' '))) {
    lineas.push('El sitio no informa el resultado de su votación.');
  }
  return lineas.join('\n');
}

const armar = (lista, opciones, intro = '', cierre = '') => ({
  respuesta: [intro, ...lista.map(r => ficha(r, opciones)), cierre].filter(Boolean).join('\n\n'),
  fuentes: lista.slice(0, 5).map(r => ({ titulo: r.titulo, rutaCarpeta: r.url, similitud: 1 })),
});

function puntuar(r, claves) {
  const titulo = new Set(raices(`${r.titulo} ${r.meta.join(' ')}`));
  const cuerpo = new Set(raices([...r.texto, ...r.estado].join(' ')));
  let enTitulo = 0, enCuerpo = 0;
  for (const c of claves) {
    if (titulo.has(c)) enTitulo++;
    else if (cuerpo.has(c)) enCuerpo++;
  }
  return { r, enTitulo, total: enTitulo + enCuerpo, puntos: enTitulo * 3 + enCuerpo };
}

const mejores = (lista, claves) => lista.map(r => puntuar(r, claves)).sort((a, b) => b.puntos - a.puntos);

const numeroDe = r => [
  ...r.titulo.matchAll(/N[º°]\s?0*(\d{2,6})/g),
  ...r.meta.join(' ').matchAll(/Ingreso N[º°]\s?0*(\d{2,6})/g),
].map(m => Number(m[1]));

// Otros dictámenes publicados sobre el mismo ingreso (por ejemplo, uno de rechazo).
function dictamenesDe(r, actividad, yaIncluidos) {
  const ingreso = r.meta.map(m => m.match(/^Ingreso N[º°]\s?0*(\d+)/)?.[1]).find(Boolean);
  if (!ingreso || !/Proyecto de|Pedido de/.test(r.meta.join(' '))) return [];
  const cita = new RegExp(`N[º°]\\s?0*${ingreso}(?![0-9/])`, 'i');
  return actividad.filter(d => !yaIncluidos.includes(d) && /Dictamen/.test(d.titulo)
    && cita.test([...d.meta, ...d.texto].join(' ')))
    .slice(0, 3)
    .map(d => ({ ...d, texto: d.texto.slice(0, 1) }));
}

export function responder(mensaje, lista = registros) {
  const t = normalizar(mensaje);
  const claves = raices(mensaje);
  const actividad = lista.filter(r => r.origen === 'actividad');
  const deOrigen = o => lista.filter(r => r.origen === o);

  if (/prodecom/.test(t)) {
    const estado = deOrigen('preparacion').find(r => /PRODECOM/i.test(r.titulo));
    const secciones = deOrigen('prodecom').filter(r => !/proxima|alcance de esta|^presentacion$|^tratamiento$|^aprobacion$|^implementacion$/.test(normalizar(r.titulo)));
    const detalle = mejores(secciones, claves.filter(c => c !== 'prode'))[0];
    const seccion = detalle?.puntos > 0 ? detalle.r : secciones.find(r => /qu[eé] es/i.test(r.titulo));
    if (!estado && !seccion) return null;
    const partes = ['PRODECOM es un proyecto de ordenanza pendiente de presentación formal ante el Concejo Deliberante: todavía no fue aprobado ni está vigente.'];
    if (seccion) partes.push(`${seccion.titulo}\n${seccion.texto.slice(0, 6).join('\n')}`);
    return { respuesta: partes.join('\n\n'), fuentes: [{ titulo: 'PRODECOM', rutaCarpeta: seccion?.url ?? estado.url, similitud: 1 }] };
  }

  if (/53[.\s]?728|actividad(es)? nocturn|boliche|bailable/.test(t) && !/laboral/.test(t)) {
    const grupo = actividad.filter(r => r.grupo === 'decreto-053728' || r.ancla === 'dictamen-148');
    const orden = r => (/^Resultado/.test(r.titulo) ? 0 : /^Decreto/.test(r.titulo) ? 1 : /^Dictamen/.test(r.titulo) ? 2 : 3);
    if (grupo.length) return armar(grupo.sort((a, b) => orden(a) - orden(b)).slice(0, /proyecto de ordenanza|ejecutivo remiti/.test(t) ? 4 : 3));
  }

  if (/ejesa|tarifas? electric|factura de (la )?luz|(cargo|cobro|tasa|aumento).*alumbrado|alumbrado.*(cargo|cobro|tasa|aumento|factura)/.test(t)) {
    if (/pedido de comunicacion/.test(t)) {
      const pedido = actividad.find(r => /EJESA/.test(r.titulo));
      if (pedido) return armar([pedido]);
    }
    const secciones = deOrigen('ejesa').filter(r => !/proxima/.test(normalizar(r.titulo)));
    const detalle = mejores(secciones, claves.filter(c => !['ejesa', 'tarif', 'elect'].includes(c)))[0];
    const seccion = detalle?.puntos >= 3 ? detalle.r : secciones.find(r => /hallazgos/i.test(r.titulo));
    if (seccion) {
      return {
        respuesta: `EJESA — ${seccion.titulo}\n${seccion.texto.slice(0, 7).join('\n')}\n\nEl análisis no constituye una declaración de ilegalidad de las tarifas.`,
        fuentes: [{ titulo: `EJESA — ${seccion.titulo}`, rutaCarpeta: seccion.url, similitud: 1 }],
      };
    }
  }

  // Número de ingreso, ordenanza o dictamen mencionado en la pregunta.
  const numeros = [...t.matchAll(/\b(\d{2,6})\b/g)].map(m => Number(m[1])).filter(n => n < 2020 || n > 2030);
  if (numeros.length) {
    const propios = actividad.filter(r => numeros.some(n => numeroDe(r)[0] === n || r.meta.some(m => new RegExp(`Ingreso N[º°]\\s?0*${n}\\b`).test(m))));
    const citados = actividad.filter(r => numeros.some(n => numeroDe(r).includes(n)));
    const hallados = propios.length ? propios : citados;
    // Archivos de la biblioteca automática con ese expediente.
    const archivos = deOrigen('biblioteca').filter(r => numeros.some(n => r.meta.some(m => new RegExp(`^Expediente: N[º°]0*${n}$`).test(m))));
    if (hallados.length || archivos.length) {
      const fichas = hallados.length ? [...hallados.slice(0, 3), ...dictamenesDe(hallados[0], actividad, hallados.slice(0, 3))] : [];
      const todas = [...fichas, ...archivos];
      const salida = armar(todas);
      if (archivos.length) salida.respuesta += `

Documento para consultar y descargar: ${archivos.map(r => r.url).join(' ')}`;
      return salida;
    }
  }

  if (/impositiv|ordenanza (de )?tasas vigente/.test(t) && !/proyecto|pedido|dictamen|hibrid|electric/.test(t)) {
    const normas = actividad.filter(r => r.impositiva && /^Ordenanza/.test(r.titulo));
    if (normas.length) {
      const linea = r => `• ${r.titulo} — ${r.meta.at(-1) ?? ''}`;
      return {
        respuesta: ['Ordenanzas impositivas publicadas:', normas.map(linea).join('\n'),
          'Puede haber modificaciones todavía no localizadas: antes de aplicar un importe o una vigencia, confirmalo en el Concejo Deliberante o en Rentas Municipal.'].join('\n\n'),
        fuentes: [{ titulo: 'Ordenanzas impositivas municipales', rutaCarpeta: `${SITIO_URL}/actividad-legislativa.html#impositivas`, similitud: 1 }],
      };
    }
  }

  if (/actividad legislativa/.test(t) || (/(proyectos|iniciativas|pedidos)\b/.test(t) && /abdenur|pablo|presento|impulso/.test(t) && claves.length === 0)) {
    const propios = actividad.filter(r => r.meta.some(m => /^(Autor|Autores|Autora):.*Abdenur/.test(m)));
    if (propios.length) {
      const linea = r => `• ${r.titulo} (${r.meta.filter(m => /^(Autor|Autora|Autores|Ingreso|Estado)/.test(m)).join('; ')})`;
      return {
        respuesta: ['Iniciativas publicadas en las que el concejal Pablo Abdenur figura como autor o coautor:', propios.map(linea).join('\n'),
          'Cuando no figura el estado, el sitio no informa el resultado de la votación.'].join('\n\n'),
        fuentes: [{ titulo: 'Actividad Legislativa', rutaCarpeta: `${SITIO_URL}/actividad-legislativa.html`, similitud: 1 }],
      };
    }
  }

  if (!claves.length) return null;
  let candidatos = [...actividad, ...deOrigen('biblioteca'), ...deOrigen('preparacion')];
  if (/dictamen/.test(t)) candidatos = candidatos.filter(r => /dictamen/i.test(`${r.titulo} ${r.meta.join(' ')}`));
  else if (/proyecto|pedido|autor|aprob/.test(t)) candidatos = candidatos.filter(r => !/^Dictamen/.test(r.titulo));
  const orden = mejores(candidatos, claves).filter(p => p.enTitulo >= 1 && (p.total >= 2 || claves.length === 1));
  if (!orden.length) return null;
  const empatados = orden.filter(p => p.puntos >= orden[0].puntos * 0.85).slice(0, 3).map(p => p.r);
  if (empatados.length > 1) return armar(empatados, { corto: true }, 'Estos documentos publicados tratan el tema:');
  return armar([empatados[0], ...dictamenesDe(empatados[0], actividad, empatados)]);
}

// Preguntas sobre autorías, votos o estados: si el catálogo no las responde,
// no se le pide al modelo que las deduzca.
export const ES_SENSIBLE = mensaje => /autor|quien (presento|firmo|voto|impulso)|\bvot|aprob|aprueb|rechaz|sancion|ratific|vigente|vigencia|derog|estado de/
  .test(normalizar(mensaje));

// ---------- Citas textuales ----------
// Cuando ninguna ficha cubre la pregunta no se redacta nada: se copia el
// pasaje de un documento autorizado que contiene los términos consultados.

const ANCHO_CITA = 350;

function pasaje(texto, claves) {
  const limpio = texto.normalize('NFC').replace(/\s+/g, ' ').trim();
  const halladas = [...limpio.matchAll(/[\p{L}\p{N}]+/gu)]
    .map(m => ({ i: m.index, raiz: normalizar(m[0]).slice(0, 5) }))
    .filter(p => claves.includes(p.raiz));
  let mejor = { cubiertas: 0, i: 0 };
  for (const { i } of halladas) {
    const cubiertas = new Set(halladas.filter(p => p.i >= i && p.i < i + ANCHO_CITA - 60).map(p => p.raiz)).size;
    if (cubiertas > mejor.cubiertas) mejor = { cubiertas, i };
  }
  const desde = Math.max(0, mejor.i - 60);
  const cita = limpio.slice(desde, desde + ANCHO_CITA).trim();
  return { cubiertas: mejor.cubiertas, cita: `${desde ? '…' : ''}${cita}${desde + ANCHO_CITA < limpio.length ? '…' : ''}` };
}

// `fragmentos`: [{ titulo, texto, estado }]. Devuelve null si no hay respaldo suficiente.
export function citarDocumentos(mensaje, fragmentos) {
  const claves = raices(mensaje);
  if (!claves.length) return null;
  const minimo = claves.length <= 2 ? claves.length : Math.ceil(claves.length * 0.6);
  const citas = [];
  for (const f of fragmentos) {
    const { cubiertas, cita } = pasaje(f.texto, claves);
    if (cubiertas >= minimo && !citas.some(c => c.titulo === f.titulo)) citas.push({ titulo: f.titulo, cita, estado: f.estado });
    if (citas.length === 2) break;
  }
  if (!citas.length) return null;
  const intro = 'No tengo una respuesta verificada para esa pregunta. Estas son citas textuales de documentos autorizados '
    + 'que mencionan los términos consultados (lectura automática: puede contener errores). Una cita no confirma que la norma o los importes estén vigentes.';
  return {
    respuesta: [intro, ...citas.map(c => `${c.titulo}:\n${c.estado ? `${c.estado}\n` : ''}«${c.cita}»`)].join('\n\n'),
    titulos: citas.map(c => c.titulo),
  };
}
