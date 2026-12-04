# Gestión de personal v2 — centrada en la persona

**Fecha:** 2026-12-04
**Se apoya en:** módulo Personas (`personas/`, PR #22): ficha única por DNI.
**Regla de convivencia:** se arma **en paralelo**. Los módulos actuales (Gestión de
Personal, Novedades de Personal, Asignación de Zonas) no se tocan ni se leen en vivo:
el módulo nuevo tiene sus propias colecciones y una importación repetible desde las actuales.

## Objetivo

Que todo lo que tiene que ver con una persona (datos, categoría y vehículo, licencias,
compensatorios, asistencia, zona de cada día, talonarios de actas) se vea y se edite desde su
ficha, con el **DNI como clave única**, y que las pantallas de gestión (carga del día, licencias,
zonas, calendario, ranking) trabajen sobre esa misma base.

## Qué se midió (backup del 26/11/2026)

| Dato | Valor | Consecuencia |
|---|---|---|
| Novedades actuales | 28.170 registros (7,3 MB) | Se leen enteras (~57 documentos) en cada módulo de personal |
| De esas, **"Presente"** | **16.847 (60%)** | Asistencia guardada como un registro por persona y por día |
| Compensatorios | 4.012 (1.610 a favor, 1.161 tomados, 297 cortes de planilla, 24 vencidos, 6 ajustes) | El saldo depende de una regla delicada (ver abajo) |
| Licencias/rangos | 2.086 con inicio y fin | Alimentan "ausente ese día" y el estado Licencia |
| Fechas dudosas | 67 (2028, 2029 y un "206") | Se importan marcadas para revisar, no se descartan |
| Distribución por zona | 146 días, ~133 personas por día, 30 zonas | Ya es una hoja por día: se conserva el criterio |
| Personas con novedades | 379 | |

## Modelo de datos nuevo

- **Persona** — ya existe (`personas_chunks`), clave DNI, con `legacyIds` para puentear a la nómina anterior.
- **Novedad** — todo lo que *no* es "Presente": licencias, ausencias, compensatorios, llegadas tarde, etc.
  `{id, dni, tipo, fecha, detalle, licIni, licFin, estadoLic, compMovimiento, compDias, impCorte, impUsa, creado*/modificado*, legacyId, revisar?}`.
  Colección en chunks `personas_nov` (500 por documento). El `id` se conserva (los de la planilla de
  compensatorios llevan el prefijo `compimp_`, del que depende el saldo).
- **Hoja del día** — `personas_dia/{AAAA-MM-DD}` = `{ asis: {dni: 'P'}, zonas: {dni: zona} }`.
  La **asistencia deja de ser un registro por persona y por día**: es una marca dentro de la hoja del día,
  que además guarda la zona asignada. Una lectura por día en vez de ~130 registros.
- **Configuración** — `personas_config/{tipos, zonas, feriados}` (listas editables por el admin, importadas de las actuales).
- **Saldo de compensatorios** — se calcula al leer, no se guarda (mismo criterio que hoy).

Medido con la conversión real (`pruebas/personas/dominio.mjs`):

| | Hoy | Nuevo |
|---|---|---|
| Registros | 28.170 | 11.303 novedades + 135 hojas de día |
| Tamaño | 7,3 MB | 3,3 MB + 0,25 MB |
| Lecturas al abrir (todo el histórico) | ~57 | ~23 |
| Saldo de compensatorios (favor / saldo) | 2.478 / 1.059 | **2.478 / 1.059** (idéntico) |

Lo único que no pasa es lo de las 2 personas de la nómina sin DNI ni CUIL (20 registros): hay que
completarles el DNI primero. Los "Presente" no pierden texto (ninguno tiene detalle).

## Reglas de negocio (se portan sin cambiar el criterio)

Están en `personas/dominio.js`, con pruebas, y reproducen las de `personal-dominio.js` y
`novedades_personal.html`:

- Qué turnos trabajan cada día: el feriado sólo afecta al diurno (SADOFE Diurno); la noche depende del día
  de la semana (Lun–Jue Turno Noche, Vie–Dom SADOFE Noche). Administrativo y Gerencia, lunes a viernes no feriado.
- "Ausente ese día": licencia, ausencia, compensatorio o artículo con ese día dentro de su rango, salvo rechazadas
  y salvo los movimientos que sólo mueven el saldo (a favor, corte, vencido, ajuste).
- Estado Activo / Licencia / Baja en una fecha (la baja con fecha sigue Activo para fechas anteriores).
- Saldo de compensatorios: la planilla importada manda hasta su corte; lo cargado por fuera antes del corte no se descuenta dos veces;
  sin planilla ni días a favor el saldo es 0 por criterio de gerencia.

## Etapas

1. **Licencias y novedades** (esta etapa): importación desde las novedades actuales (repetible, por id),
   sección "Licencias y compensatorios" en la ficha de la persona (lista, alta, edición, aprobación, saldo),
   y una pestaña con filtros por tipo, estado y fechas para aprobar pendientes.
2. **El día**: hoja del día con asistencia y zona por persona, que marca sola licencias, bajas y quién no trabaja ese turno;
   feriados y zonas como configuración. Reemplaza a "Carga diaria" y a "Asignación".
3. **Reportes**: resumen por zona, calendario de ausencias, compensatorios, ranking, exportaciones a Excel.
4. **Importaciones por archivo**: asistencia y planilla de compensatorios (las que hoy se hacen a mano).

Cada etapa se entrega sola, sin tocar lo existente, y se puede usar mientras las siguientes se arman.

## Convivencia y corte

- Mientras convivan los dos sistemas, **se sigue cargando en el actual** y la importación al nuevo se repite
  cuando se quiera actualizar (por id: no duplica). Los cambios hechos a mano en el nuevo sobre registros ya importados
  se conservan.
- El corte (cargar sólo en el nuevo) lo decide la gerencia cuando las etapas 1 y 2 estén en uso. Recién entonces se
  pasan a sólo lectura las colecciones actuales (cambio de reglas, fuera de este diseño).

## Decisiones tomadas por defecto (a revisar)

- La asistencia pasa a hoja del día; "Presente" deja de existir como novedad.
- Una sola colección de novedades (no una por año): son ~3 MB y el saldo necesita todo el histórico.
- Los tipos de novedad siguen siendo una lista editable por nombre (hay variantes: "Licencia Médica", "Enfermedad",
  "Lic. Largo Tratamiento"); unificarlas es un paso posterior, con criterio de RRHH.

## Fuera de alcance

Descarga automática desde Urbetrack o la Grilla (queda en segundo plano), el informe de Venta Ilegal y las actas.
