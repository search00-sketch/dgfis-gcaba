// ============================================================
//  DOMINIO DE GESTIÓN DE PERSONAL — lógica pura (sin Firebase ni DOM).
//  Es el port, sin cambios de criterio, de las reglas que hoy viven en
//  personal-dominio.js y novedades_personal.html (turnos, licencias,
//  compensatorios), pero con la persona identificada por DNI y recibiendo
//  los datos por parámetro en vez de leer variables globales.
//  El código actual no se toca: esto convive en paralelo.
// ============================================================

export const TURNOS = ['Turno Mañana', 'Turno Tarde', 'Turno Noche', 'SADOFE Diurno', 'SADOFE Noche', 'Administrativo', 'Gerencia'];
export const HORARIOS = { 'Turno Mañana': 'Lun–Vie 07:00–14:00', 'Turno Tarde': 'Lun–Vie 13:00–20:00', 'Turno Noche': 'Lun–Jue 19:00–01:00',
  'SADOFE Diurno': 'Sáb–Dom–Feriados 07:00–19:00', 'SADOFE Noche': 'Vie–Sáb–Dom 19:00–01:00', 'Administrativo': 'Administrativo', 'Gerencia': 'Gerencia' };
export const ESTADOS_LIC = ['Pendiente', 'Aprobada', 'A la espera de más información', 'Rechazada'];
export const TIPOS_NOVEDAD_DEFAULT = ['Licencia Médica', 'Licencia Ordinaria', 'Llegada tarde', 'Retiro anticipado', 'Ausencia', 'Otro', 'Compensatorio', 'Articulo', 'Entrada demorada'];
export const COMP_MOV_LABEL = { otorgado: 'A favor', descontado: 'Tomado', debe: 'Tomado sin saldo', corte: 'Planilla importada', vencido: 'Vencido', quita: 'Ajuste (−)' };
export const COMPIMP_PREFIX = 'compimp_';

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const esFechaISO = s => ISO.test(String(s || ''));
export function hoyISO() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const diaSemana = f => new Date(f + 'T12:00:00').getDay(); // 0=Dom … 6=Sáb

// ---------- calendario y turnos ----------
export const esFeriado = (fecha, feriados) => !!feriados && (feriados instanceof Set ? feriados.has(fecha) : feriados.includes(fecha));

// Qué turnos de patrulla trabajan ese día. El feriado sólo afecta al DIURNO
// (se cubre como fin de semana, con SADOFE Diurno); la noche depende sólo del
// día de la semana: Lun–Jue Turno Noche, Vie–Dom SADOFE Noche.
export function turnosQueTrabajan(dia, fecha, feriados) {
  const noLaboral = dia === 0 || dia === 6 || (fecha ? esFeriado(fecha, feriados) : false);
  const r = new Set();
  if (noLaboral) r.add('SADOFE Diurno'); else { r.add('Turno Mañana'); r.add('Turno Tarde'); }
  r.add(dia >= 1 && dia <= 4 ? 'Turno Noche' : 'SADOFE Noche');
  return r;
}
// Administrativo y Gerencia trabajan de lunes a viernes no feriado.
export function trabajaHoy(persona, fecha, feriados) {
  const dia = diaSemana(fecha);
  if (persona.turno === 'Administrativo' || persona.turno === 'Gerencia') return dia >= 1 && dia <= 5 && !esFeriado(fecha, feriados);
  return turnosQueTrabajan(dia, fecha, feriados).has(persona.turno);
}

// ---------- novedades ----------
export const esCompensatorio = tipo => (tipo || '').toLowerCase().includes('compensatorio');
export const compMovimientoDe = n => n.compMovimiento || 'descontado';
export function compDiasDe(n) { if (n.compMovimiento === 'corte') return 0; const d = parseFloat(n.compDias); return d > 0 ? d : 1; }
export const esAjustePlanilla = n => { const id = String(n.id || ''); return id.startsWith(COMPIMP_PREFIX) && id.includes('_ajuste_'); };
// Movimientos que sólo mueven el saldo: ese día la persona NO está ausente.
export const esMovimientoSoloSaldo = n => !!n && esCompensatorio(n.tipo) && (['otorgado', 'corte', 'vencido', 'quita'].includes(n.compMovimiento) || esAjustePlanilla(n));
export function esNovedadAusencia(tipo) {
  const t = (tipo || '').toLowerCase();
  return t.includes('licencia') || t.includes('ausencia') || t.includes('compensatorio') || t.includes('articulo') || t.includes('artículo');
}
export const novedadCubreFecha = (n, fecha) => n.fecha === fecha || !!(n.licIni && n.licFin && fecha >= n.licIni && fecha <= n.licFin);
export const personaAusenteEnFecha = (novsDePersona, fecha) =>
  novsDePersona.some(n => esNovedadAusencia(n.tipo) && !esMovimientoSoloSaldo(n) && n.estadoLic !== 'Rechazada' && novedadCubreFecha(n, fecha));

// Activo / Licencia / Baja de una persona en una fecha (la baja con fecha
// sigue "Activo" para fechas anteriores).
export function estadoPersonaEnFecha(persona, hoy, novsDePersona) {
  if (persona.estado === 'Baja') return persona.fechaBaja && hoy < persona.fechaBaja ? 'Activo' : 'Baja';
  const hay = (novsDePersona || []).some(n => (n.tipo || '').toLowerCase().includes('licencia') && n.licIni && n.licFin && n.estadoLic !== 'Rechazada' && hoy >= n.licIni && hoy <= n.licFin);
  return hay ? 'Licencia' : 'Activo';
}

// ---------- saldo de compensatorios ----------
// Misma regla que calcularCompensatorios() de novedades_personal.html. La
// planilla importada es la verdad de cada persona hasta su "corte": lo cargado
// por fuera antes del corte no suma al saldo (si no, se descuenta dos veces).
const isoLocalDe = ts => { const d = new Date(ts); return isNaN(d) ? '' : d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const estadoComp = n => n.estadoLic || 'Aprobada';

export function cortesDeCompensatorios(novs) {
  const c = {}, usa = new Set();
  novs.forEach(n => {
    if (!String(n.id).startsWith(COMPIMP_PREFIX)) return;
    let ts = n.impCorte || n.modificadoEn || n.creadoEn || '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(ts)) ts = new Date(ts + 'T23:59:59').toISOString();
    if (ts && (!c[n.dni] || ts > c[n.dni])) c[n.dni] = ts;
    (n.impUsa || []).forEach(id => usa.add(id));
  });
  return { corte: c, usa };
}
function incluidoEnPlanilla(n, cortes) {
  const corte = cortes.corte[n.dni];
  if (!corte || String(n.id).startsWith(COMPIMP_PREFIX) || cortes.usa.has(n.id)) return false;
  if (!esCompensatorio(n.tipo) || (n.fecha || '') > isoLocalDe(corte)) return false;
  return !n.creadoEn || n.creadoEn <= corte;
}
// Devuelve [{dni, favor, tomados, sinSaldo, vencidos, pendientes, pendFavor, movs, sinOrigen, saldo}]
export function saldoCompensatorios(novs, { desde, hasta } = {}) {
  const cortes = cortesDeCompensatorios(novs), por = {};
  novs.filter(n => esCompensatorio(n.tipo) && (!desde || n.fecha >= desde) && (!hasta || n.fecha <= hasta)).forEach(n => {
    const c = por[n.dni] || (por[n.dni] = { favor: 0, tomados: 0, sinSaldo: 0, vencidos: 0, pendientes: 0, movs: 0, pendFavor: 0 });
    c.movs++;
    if (incluidoEnPlanilla(n, cortes)) return;
    const est = estadoComp(n);
    if (est === 'Rechazada') return;
    if (est !== 'Aprobada') { c.pendientes += compDiasDe(n); if (compMovimientoDe(n) === 'otorgado') c.pendFavor++; return; }
    const mov = compMovimientoDe(n), d = compDiasDe(n);
    if (mov === 'corte') return;
    if (mov === 'otorgado') c.favor += d;
    else if (mov === 'vencido' || mov === 'quita' || (esAjustePlanilla(n) && mov === 'descontado')) c.vencidos += d;
    else { c.tomados += d; if (mov === 'debe') c.sinSaldo += d; }
  });
  return Object.entries(por).map(([dni, c]) => {
    // Sin planilla ni días a favor (p. ej. SADOFE) no se "debe" nada: saldo 0 por criterio de la gerencia.
    const sinOrigen = !cortes.corte[dni] && c.favor === 0 && !c.pendFavor;
    return { dni, ...c, sinOrigen, saldo: sinOrigen ? 0 : c.favor - c.tomados - c.vencidos };
  });
}

// ---------- conversión desde las novedades actuales ----------
// Modelo nuevo:
//  · una NOVEDAD es todo lo que no es un "Presente" (licencias, ausencias,
//    compensatorios, llegadas tarde…), con el DNI en vez de personaId;
//  · la ASISTENCIA ("Presente") deja de ser un registro por persona y por día:
//    pasa a una marca dentro de la hoja del día {fecha: {dni: 'P'}} (una lectura
//    por día en vez de ~130 documentos-registro).
// legacyADni: Map(id de la nómina anterior -> dni).
const CAMPOS_NOV = ['tipo', 'fecha', 'detalle', 'licIni', 'licFin', 'estadoLic', 'compMovimiento', 'compDias', 'impCorte', 'impUsa',
  'creadoPor', 'creadoEn', 'modificadoPor', 'modificadoEn'];
export function convertirNovedades(viejas, legacyADni) {
  const novedades = [], asistencia = {}, sinPersona = {}, fechaMala = [];
  let presentes = 0, presentesConDetalle = 0, repetidosPresente = 0;
  viejas.forEach(n => {
    const dni = legacyADni.get(String(n.personaId));
    if (!dni) { sinPersona[n.personaId] = (sinPersona[n.personaId] || 0) + 1; return; }
    if (n.tipo === 'Presente') {
      if (!esFechaISO(n.fecha)) { fechaMala.push({ id: String(n.id), fecha: n.fecha }); return; }
      presentes++; if (n.detalle) presentesConDetalle++;
      const dia = asistencia[n.fecha] || (asistencia[n.fecha] = {});
      if (dia[dni]) repetidosPresente++;
      dia[dni] = 'P';
      return;
    }
    const r = { id: String(n.id), dni };
    CAMPOS_NOV.forEach(k => { if (n[k] !== undefined && n[k] !== null && n[k] !== '') r[k] = n[k]; });
    r.fecha = r.fecha || '';
    if (!esFechaISO(r.fecha)) { r.revisar = 'fecha'; fechaMala.push({ id: r.id, fecha: n.fecha }); }
    else if (r.fecha < '2023-01-01' || r.fecha > '2027-12-31') { r.revisar = 'fecha'; fechaMala.push({ id: r.id, fecha: n.fecha }); }
    r.legacyId = String(n.id);
    novedades.push(r);
  });
  return { novedades, asistencia, sinPersona, fechaMala, resumen: { presentes, presentesConDetalle, repetidosPresente, dias: Object.keys(asistencia).length } };
}
