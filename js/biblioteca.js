// Biblioteca automática: lista los documentos de biblioteca/documentos.json.
(async () => {
  const seccion = document.getElementById('biblioteca-automatica');
  if (!seccion) return;
  let documentos = [];
  try {
    const res = await fetch('biblioteca/documentos.json', { cache: 'no-cache' });
    ({ documentos } = await res.json());
  } catch {
    return;
  }
  if (!documentos.length) return;

  const crear = (etiqueta, texto, clase) => {
    const el = document.createElement(etiqueta);
    if (texto) el.textContent = texto;
    if (clase) el.className = clase;
    return el;
  };
  const enlace = (href, texto, descarga) => {
    const a = crear('a', texto);
    a.href = href;
    if (descarga) a.download = '';
    else { a.target = '_blank'; a.rel = 'noopener'; }
    return a;
  };

  const lista = document.getElementById('bibliotecaLista');
  for (const categoria of [...new Set(documentos.map(d => d.categoria))]) {
    const grupo = crear('details', '', 'legis-doclist');
    grupo.open = true;
    const propios = documentos.filter(d => d.categoria === categoria);
    grupo.append(crear('summary', `${categoria} (${propios.length})`));
    for (const d of propios) {
      const ficha = crear('div', '', 'legis-ficha');
      const meta = crear('div', '', 'legis-ficha-meta');
      [`Fecha: ${d.fecha || 'pendiente de revisión'}`,
        `Expediente: ${d.expediente || 'pendiente de revisión'}`,
        `Autoría: ${d.autoria || 'pendiente de revisión'}`].forEach(t => meta.append(crear('span', t)));
      const estado = crear('p', 'Estado legislativo: pendiente de revisión. ', 'legis-ficha-status');
      const pdf = crear('span', '', 'legis-pdf');
      const tipo = d.archivo.endsWith('.pdf') ? 'PDF' : 'Word';
      const peso = (d.bytes / 1048576).toFixed(1).replace('.', ',');
      pdf.append(enlace(d.archivo, `Ver ${tipo}`), ' · ', enlace(d.archivo, `Descargar (${peso} MB)`, true));
      estado.append(pdf);
      ficha.append(crear('b', d.titulo), meta, estado);
      grupo.append(ficha);
    }
    lista.append(grupo);
  }
  seccion.hidden = false;
})();
