// Pruebas de personas/dominio.js.
//   node pruebas/personas/dominio.mjs                    -> casos armados
//   node pruebas/personas/dominio.mjs backup.json        -> además, contra datos reales (sólo conteos)
import assert from 'assert';
import fs from 'fs';
import * as D from '../../personas/dominio.js';
import * as P from '../../personas/logica.js';

// ---- turnos y calendario ----
const fer = new Set(['2026-11-23']); // lunes feriado
const lunes = '2026-11-16', sabado = '2026-11-21', viernes = '2026-11-20';
assert.deepStrictEqual([...D.turnosQueTrabajan(1, lunes, fer)].sort(), ['Turno Mañana', 'Turno Noche', 'Turno Tarde']);
assert.deepStrictEqual([...D.turnosQueTrabajan(6, sabado, fer)].sort(), ['SADOFE Diurno', 'SADOFE Noche']);
assert.deepStrictEqual([...D.turnosQueTrabajan(1, '2026-11-23', fer)].sort(), ['SADOFE Diurno', 'Turno Noche']); // feriado: diurno como finde, noche sigue por día
assert.strictEqual(D.trabajaHoy({ turno: 'Administrativo' }, viernes, fer), true);
assert.strictEqual(D.trabajaHoy({ turno: 'Administrativo' }, sabado, fer), false);
assert.strictEqual(D.trabajaHoy({ turno: 'Administrativo' }, '2026-11-23', fer), false);
assert.strictEqual(D.trabajaHoy({ turno: 'SADOFE Noche' }, lunes, fer), false);
assert.strictEqual(D.trabajaHoy({ turno: 'SADOFE Noche' }, viernes, fer), true);

// ---- ausencias y estado ----
const lic = { tipo: 'Licencia Médica', fecha: '2026-11-02', licIni: '2026-11-02', licFin: '2026-11-06', estadoLic: 'Aprobada' };
assert.strictEqual(D.personaAusenteEnFecha([lic], '2026-11-04'), true);
assert.strictEqual(D.personaAusenteEnFecha([lic], '2026-11-09'), false);
assert.strictEqual(D.personaAusenteEnFecha([{ ...lic, estadoLic: 'Rechazada' }], '2026-11-04'), false);
assert.strictEqual(D.personaAusenteEnFecha([{ tipo: 'Compensatorio', fecha: '2026-11-04', compMovimiento: 'otorgado' }], '2026-11-04'), false); // sólo saldo
assert.strictEqual(D.personaAusenteEnFecha([{ tipo: 'Compensatorio', fecha: '2026-11-04' }], '2026-11-04'), true);                           // tomado
assert.strictEqual(D.estadoPersonaEnFecha({ estado: 'Activo' }, '2026-11-04', [lic]), 'Licencia');
assert.strictEqual(D.estadoPersonaEnFecha({ estado: 'Baja', fechaBaja: '2026-11-10' }, '2026-11-04', []), 'Activo');
assert.strictEqual(D.estadoPersonaEnFecha({ estado: 'Baja', fechaBaja: '2026-11-10' }, '2026-11-12', []), 'Baja');

// ---- saldo de compensatorios ----
const comp = [
  { id: 'a', dni: '1', tipo: 'Compensatorio', fecha: '2026-01-05', compMovimiento: 'otorgado', compDias: 3 },
  { id: 'b', dni: '1', tipo: 'Compensatorio', fecha: '2026-02-05', compMovimiento: 'descontado' },
  { id: 'c', dni: '1', tipo: 'Compensatorio', fecha: '2026-03-05', compMovimiento: 'vencido', compDias: 0.5 },
  { id: 'd', dni: '1', tipo: 'Compensatorio', fecha: '2026-03-06', compMovimiento: 'otorgado', estadoLic: 'Pendiente' },
  { id: 'e', dni: '2', tipo: 'Compensatorio', fecha: '2026-02-05' },                                  // sin origen: saldo 0
];
const s = Object.fromEntries(D.saldoCompensatorios(comp).map(x => [x.dni, x]));
assert.strictEqual(s['1'].favor, 3); assert.strictEqual(s['1'].tomados, 1); assert.strictEqual(s['1'].vencidos, 0.5);
assert.strictEqual(s['1'].saldo, 1.5); assert.strictEqual(s['1'].pendFavor, 1);
assert.strictEqual(s['2'].sinOrigen, true); assert.strictEqual(s['2'].saldo, 0);
// la planilla importada manda hasta su corte: lo cargado por fuera antes del corte no se descuenta de nuevo
const conPlanilla = [
  { id: 'compimp_1_x', dni: '9', tipo: 'Compensatorio', fecha: '2026-06-01', compMovimiento: 'otorgado', compDias: 5, impCorte: '2026-06-10T12:00:00.000Z' },
  { id: 'compimp_1_t', dni: '9', tipo: 'Compensatorio', fecha: '2026-06-02', compMovimiento: 'descontado', compDias: 1, impCorte: '2026-06-10T12:00:00.000Z' },
  { id: 'z1', dni: '9', tipo: 'Compensatorio', fecha: '2026-06-02', creadoEn: '2026-06-02T10:00:00.000Z' }, // anterior al corte: ya incluido
  { id: 'z2', dni: '9', tipo: 'Compensatorio', fecha: '2026-06-20', creadoEn: '2026-06-20T10:00:00.000Z' }, // posterior: cuenta
];
assert.strictEqual(D.saldoCompensatorios(conPlanilla)[0].saldo, 5 - 1 - 1);

// ---- conversión de novedades ----
const legacy = new Map([['10', '111'], ['11', '111'], ['20', '222']]);
const viejas = [
  { id: 'n1', personaId: '10', tipo: 'Presente', fecha: '2026-11-02' },
  { id: 'n2', personaId: '11', tipo: 'Presente', fecha: '2026-11-02', detalle: 'x' },          // mismo DNI (registro viejo fusionado): una sola marca
  { id: 'n3', personaId: '20', tipo: 'Presente', fecha: '2026-11-02' },
  { id: 'n4', personaId: '10', tipo: 'Licencia Médica', fecha: '2026-11-03', licIni: '2026-11-03', licFin: '2026-11-05', estadoLic: 'Aprobada', detalle: '', creadoPor: 'u' },
  { id: 'n5', personaId: '99', tipo: 'Ausencia', fecha: '2026-11-03' },                          // persona inexistente
  { id: 'n6', personaId: '20', tipo: 'Ausencia', fecha: '2029-04-10' },                          // fecha dudosa: se importa y se marca
  { id: 'n7', personaId: '20', tipo: 'Presente', fecha: '206-04-10' },                           // fecha rota: no se puede ubicar el día
];
const c = D.convertirNovedades(viejas, legacy);
assert.deepStrictEqual(c.asistencia, { '2026-11-02': { 111: 'P', 222: 'P' } });
assert.strictEqual(c.novedades.length, 2);
assert.strictEqual(c.novedades[0].dni, '111'); assert.ok(!('detalle' in c.novedades[0])); assert.ok(!('personaId' in c.novedades[0]));
assert.strictEqual(c.novedades[1].revisar, 'fecha');
assert.deepStrictEqual(c.sinPersona, { 99: 1 });
assert.strictEqual(c.resumen.repetidosPresente, 1); assert.strictEqual(c.resumen.presentesConDetalle, 1);
assert.ok(!JSON.stringify(c.novedades).includes('undefined'));
console.log('dominio, casos armados: OK');

// ---- datos reales ----
if (process.argv[2]) {
  const d = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const { personas } = P.fusionarNomina(d.nomina);
  const legacyADni = new Map();
  personas.forEach(x => x.persona.legacyIds.forEach(id => legacyADni.set(String(id), x.persona.dni)));
  const r = D.convertirNovedades(d.novedades, legacyADni);
  const pers = Object.keys(r.sinPersona);
  console.log('novedades actuales:', d.novedades.length, '→ novedades', r.novedades.length, '+ marcas de asistencia', r.resumen.presentes, 'en', r.resumen.dias, 'hojas de día');
  console.log('sin persona en el modelo nuevo (nómina sin DNI/CUIL):', pers.length, 'personas,', Object.values(r.sinPersona).reduce((a, b) => a + b, 0), 'registros');
  console.log('a revisar por fecha:', r.fechaMala.length, '| "Presente" con detalle (se pierde el texto):', r.resumen.presentesConDetalle, '| marcas repetidas por fusión de DNI:', r.resumen.repetidosPresente);
  const diasConMarcas = Object.values(r.asistencia).map(x => Object.keys(x).length);
  console.log('personas por hoja de día (máx / promedio):', Math.max(...diasConMarcas), '/', Math.round(diasConMarcas.reduce((a, b) => a + b, 0) / diasConMarcas.length));
  console.log('tamaño: novedades', Math.round(JSON.stringify(r.novedades).length / 1024), 'KB (antes', Math.round(JSON.stringify(d.novedades).length / 1024), 'KB) | hojas de día', Math.round(JSON.stringify(r.asistencia).length / 1024), 'KB');
  // la conversión no cambia el saldo: mismo cálculo con la clave vieja (personaId) y con la nueva (dni)
  const viejoComo = d.novedades.filter(n => D.esCompensatorio(n.tipo)).map(n => ({ ...n, dni: String(n.personaId) }));
  const sv = D.saldoCompensatorios(viejoComo), sn = D.saldoCompensatorios(r.novedades);
  const sum = a => a.reduce((o, x) => ({ favor: o.favor + x.favor, tomados: o.tomados + x.tomados, saldo: o.saldo + x.saldo }), { favor: 0, tomados: 0, saldo: 0 });
  console.log('compensatorios, personas:', sv.length, '(actual) vs', sn.length, '(nuevo) | totales actual', sum(sv), '| nuevo', sum(sn));
  console.log('saldos negativos (nuevo):', sn.filter(x => x.saldo < 0).length, '| sin origen:', sn.filter(x => x.sinOrigen).length);
}
