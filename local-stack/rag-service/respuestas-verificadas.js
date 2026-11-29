// Respuestas fijas para hechos que el modelo local puede invertir (por
// ejemplo, el resultado de una votación). El texto sale de lo publicado en
// actividad-legislativa.html: si cambia allí, hay que actualizarlo acá.

const VERIFICADAS = [
  {
    // Decreto Acuerdo Nº053728/2026 (actividades nocturnas).
    coincide: t => /53[.\s]?728/.test(t)
      || (/nocturn|boliche|bailable/.test(t) && /decreto|aprob|aprueb|vot|ratific|rechaz|dictamen|suspen/.test(t)),
    respuesta: 'El Concejo Deliberante no ratificó el Decreto Acuerdo Nº053728/2026 sobre actividades nocturnas. '
      + 'En la Sesión Ordinaria Nº14 del 29/10/2026 aprobó, por 7 votos contra 1, el dictamen Nº148, '
      + 'que dictamina en contra del decreto y recomienda no ratificarlo. El concejal Pablo Abdenur firmó ese dictamen '
      + 'y votó a favor de su aprobación. El dictamen Nº152, del concejal Luis Marcelo Soruco, obtuvo 1 voto a favor y 7 en contra.',
    fuente: { titulo: 'Actividad Legislativa — Decreto Acuerdo Nº053728/2026', rutaCarpeta: 'pabloabdenur.com.ar/actividad-legislativa.html#decreto-053728', similitud: 1 },
  },
];

export function respuestaVerificada(mensaje) {
  const texto = mensaje.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return VERIFICADAS.find(v => v.coincide(texto)) ?? null;
}
