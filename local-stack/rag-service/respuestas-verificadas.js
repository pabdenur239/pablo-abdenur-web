// Respuestas fijas para preguntas frecuentes donde el modelo local se
// equivoca o no responde (resultados de votaciones, vigencia de ordenanzas,
// estado de proyectos). El texto sale de lo publicado en
// actividad-legislativa.html, ejesa.html y prodecom.html: si cambia allí,
// hay que actualizarlo acá. Se evalúan en orden; gana la primera.

const LEGIS = 'pabloabdenur.com.ar/actividad-legislativa.html';
const ESTADO = /aprob|aprueb|vot|ratific|rechaz|sancion|vigente|vigencia|estado|resultado|presentad|presento|que paso/;

const VERIFICADAS = [
  {
    titulo: 'Decreto Acuerdo Nº053728/2026', ruta: `${LEGIS}#decreto-053728`,
    coincide: t => /53[.\s]?728/.test(t)
      || (/nocturn|boliche|bailable/.test(t) && /decreto|aprob|aprueb|vot|ratific|rechaz|dictamen|suspen/.test(t)),
    respuesta: 'El Concejo Deliberante no ratificó el Decreto Acuerdo Nº053728/2026 sobre actividades nocturnas, '
      + 'que suspendía de forma excepcional y transitoria nuevas prefactibilidades y habilitaciones para boliches. '
      + 'En la Sesión Ordinaria Nº14 del 29/10/2026 aprobó, por 7 votos contra 1, el dictamen Nº148, '
      + 'que dictamina en contra del decreto y recomienda no ratificarlo. El concejal Pablo Abdenur firmó ese dictamen '
      + 'y votó a favor de su aprobación. El dictamen Nº152, del concejal Luis Marcelo Soruco, obtuvo 1 voto a favor y 7 en contra.',
  },
  {
    titulo: 'PRODECOM', ruta: 'pabloabdenur.com.ar/prodecom.html',
    // Toda consulta sobre PRODECOM: el modelo lo presenta como norma sancionada.
    coincide: t => /prodecom/.test(t),
    respuesta: 'PRODECOM es el Programa Municipal de Desarrollo Comercial, Emprendedor y Productivo. '
      + 'Es un proyecto de ordenanza redactado en su totalidad, pendiente de presentación formal ante la Comisión de Legislación: '
      + 'todavía no fue presentado ni aprobado, y no es un programa vigente. '
      + 'Propone simplificar las habilitaciones comerciales, modernizar la gestión municipal vinculada al sector productivo, '
      + 'acompañar a comerciantes y emprendedores, desarrollar capacidades laborales y promover empleo privado formal. '
      + 'El detalle está en la sección PRODECOM del sitio.',
  },
  {
    titulo: 'Ordenanzas impositivas municipales', ruta: `${LEGIS}#impositivas`,
    coincide: t => /ordenanzas? impositivas?|normativa impositiva|impositivas? (vigente|municipal)/.test(t)
      || (/\b(1257|2860|3091|3195|3239|3341|3381|3383)\b/.test(t) && /vigent|vigencia|derog|sin efecto|rige|que es/.test(t)),
    respuesta: 'La Ordenanza Impositiva Nº3341/2023 está vigente con modificaciones, entre ellas la Nº3383/2025; '
      + 'la Nº3381/2025 modificó la Unidad Tributaria, pero su texto oficial no fue localizado. '
      + 'Son históricas las ordenanzas 1257/1994, 2860/2006, 3091/2012, 3195/2015 y 3239/2017; '
      + 'el artículo 117 de la Nº3341/2023 dejó sin efecto las ordenanzas 1257, 2860, 3195 y 3239. '
      + 'Puede haber modificaciones todavía no encontradas: antes de aplicar un importe, confirmalo en el Concejo Deliberante o en Rentas Municipal. '
      + 'Los PDF disponibles están en la sección Actividad Legislativa del sitio.',
  },
  {
    titulo: 'Pedido de informe sobre reempadronamiento (Nº156)', ruta: `${LEGIS}#ingreso-156`,
    coincide: t => /reempadron/.test(t),
    respuesta: 'El pedido de informe sobre el reempadronamiento y las habilitaciones comerciales (Ingreso Nº156), '
      + 'de autoría del concejal Pablo Abdenur, fue aprobado en la Sesión Ordinaria del 26/11/2026, '
      + 'con dictamen favorable de la Comisión de Hacienda (Nº175). Pide al Departamento Ejecutivo que informe el fundamento '
      + 'y alcance del reempadronamiento comercial, si es obligatorio y qué sanciones puede originar, las multas o intimaciones '
      + 'de 2025 y 2026, sus efectos sobre habilitaciones ya otorgadas y el uso de los datos de superficie.',
  },
  {
    titulo: 'Habilitación Comercial Simplificada o Express (Nº160)', ruta: `${LEGIS}#ingreso-160`,
    coincide: t => !/prodecom/.test(t) && /habilit/.test(t) && /express?\b|simplificad/.test(t) && (ESTADO.test(t) || /autor|quien/.test(t)),
    respuesta: 'El Régimen de Habilitación Comercial Simplificada o Express (Ingreso Nº160) es un proyecto de la concejal Florencia Rubio. '
      + 'Fue aprobado en la Sesión Ordinaria del 26/11/2026. El concejal Pablo Abdenur no es su autor: '
      + 'acompañó el dictamen favorable de la Comisión de Legislación General (Nº178).',
  },
  {
    titulo: 'Exención para vehículos híbridos y eléctricos (Nº061)', ruta: `${LEGIS}#ingreso-061`,
    coincide: t => /hibrid|(vehiculo|auto)s? electric/.test(t) && ESTADO.test(t),
    respuesta: 'Sí. El proyecto de los concejales Pablo Abdenur y Ramón Jorge Ale para eximir del impuesto automotor municipal '
      + 'a vehículos híbridos y eléctricos (Ingreso Nº061) figura como APROBADO.',
  },
  {
    titulo: 'Tasa por Servicio Urbano de Limpieza (Nº073)', ruta: `${LEGIS}#ingreso-073`,
    coincide: t => /tasa.*limpieza|\b073\b/.test(t) && ESTADO.test(t),
    respuesta: 'La modificación de la Tasa por Servicio Urbano de Limpieza (Ingreso Nº073), de los concejales Pablo Abdenur y Dolly Céspedes, '
      + 'tiene un dictamen favorable de la Comisión de Hacienda y también un dictamen de rechazo (Nº086). '
      + 'No tengo información oficial sobre el resultado de la votación en el recinto.',
  },
  {
    titulo: 'Actividad Legislativa', ruta: LEGIS,
    coincide: t => !/electric|hibrid|ejesa|tarifa|prodecom|reempadron|habilit|tasa|limpieza|personal|nocturn/.test(t)
      && (/actividad legislativa/.test(t)
        || (/proyectos|iniciativas|pedidos/.test(t) && /abdenur|pablo|presento|impulso/.test(t))),
    respuesta: 'Entre las iniciativas del concejal Pablo Abdenur están: el pedido de comunicación sobre tarifas de EJESA (Nº112, con Ramón Jorge Ale); '
      + 'el pedido de informe sobre reempadronamiento comercial (Nº156, propio, aprobado); el pedido sobre planta de personal y jubilaciones '
      + '(Nº176, con Dolly Céspedes y Florencia Rubio, aprobado); la exención para vehículos híbridos y eléctricos (Nº061, con Ale, aprobado); '
      + 'la modificación de la Tasa por Servicio Urbano de Limpieza (Nº073, con Céspedes) y el pedido de informe sobre incremento de tasas (Nº037, propio). '
      + 'El detalle y los dictámenes están en la sección Actividad Legislativa del sitio.',
  },
  {
    titulo: 'Pedido de comunicación sobre EJESA (Nº112)', ruta: LEGIS,
    coincide: t => /pedido de comunicacion/.test(t) && /ejesa|tarifa|electric/.test(t),
    respuesta: 'El Pedido de Comunicación Nº112, de los concejales Pablo Abdenur y Ramón Jorge Ale, solicita al Poder Ejecutivo Provincial, '
      + 'la Secretaría de Energía, la SUSEPU y EJESA un informe documentado sobre el cumplimiento en Libertador General San Martín de la '
      + 'Emergencia Energética y Tarifaria y de la Resolución Nº918-ISPTYV/2026: cumplimiento del contrato de concesión, metodología y '
      + 'evolución del Valor Agregado de Distribución, y funcionamiento de la Tarifa Social Eléctrica, con respuesta dentro de los 15 días hábiles. '
      + 'No tengo información oficial sobre el estado de su dictamen.',
  },
  {
    titulo: 'EJESA — tarifas eléctricas', ruta: 'pabloabdenur.com.ar/ejesa.html',
    coincide: t => (/ejesa|tarifas? electric/.test(t) && /encontr|hallazg|informe|analisis|conclu|investig|aument|subi|que (paso|dice|hizo)/.test(t))
      || (/alumbrado/.test(t) && /cargo|tasa|cobr|pag|factura|aument|subi|que pasa/.test(t)),
    respuesta: 'El análisis de las tarifas de EJESA (2023–2026) encontró que el costo técnico por kWh subió de forma sostenida, '
      + 'sobre todo en el componente que fija la Provincia; que en febrero de 2024 la SUSEPU aplicó un aumento del 73% en ese componente '
      + 'sin nueva audiencia pública, lo que fue impugnado judicialmente y sigue sin resolución firme; que el alumbrado público también subió '
      + 'significativamente; y que la factura no distingue con claridad qué parte del aumento corresponde a Nación o a Provincia. '
      + 'El análisis no constituye una declaración de ilegalidad de las tarifas. Más detalle en la sección EJESA del sitio.',
  },
];

export function respuestaVerificada(mensaje) {
  const texto = mensaje.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const v = VERIFICADAS.find(r => r.coincide(texto));
  return v ? { respuesta: v.respuesta, fuente: { titulo: v.titulo, rutaCarpeta: v.ruta, similitud: 1 } } : null;
}
