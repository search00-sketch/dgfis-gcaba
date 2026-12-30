// ============================================================
//  LICENCIAS DE RRHH en las páginas del portal (Novedades, Asignación de zonas).
//  RRHH (Base DGFIS) es la fuente de verdad de las licencias. Este archivo trae las que RRHH publicó para la gerencia
//  (módulo compartido rrhh-envio.js, window.RrhhEnvio.licenciasDe) y arma window.novedadesRrhh con las licencias ACTIVAS
//  (validadas, pendientes u observadas) que el portal no tiene cargadas, para que personal-dominio.js las sume a sus índices:
//  la persona figura «de licencia» ese día (estado, novedades del día, carga diaria) y Asignación no la ofrece para una
//  zona. Nunca se guardan en el portal: son solo de consulta (id "rrhh-…", origenRrhh: true).
//
//  Uso:  RrhhLicencias.iniciar({ gerencia: "VENTA ILEGAL", alActualizar: renderAll })
//        RrhhLicencias.poner(vista)   // si la página ya leyó la vista (p. ej. la pestaña Licencias RRHH)
// ============================================================
(function () {
  "use strict";
  // Tipos de RRHH que son licencia (la persona no trabaja ese día) → tipo con el que se muestran en el portal.
  // personal-dominio.js trata como ausencia todo tipo que contenga «licencia».
  const TIPO_PORTAL = {
    "LICENCIA MEDICA": "Licencia Médica",
    "LICENCIA ORDINARIA": "Licencia Ordinaria",
    "LICENCIA ORDINARIA - INJUSTIFICADA": "Licencia",
    "LICENCIA EXTENDIDA": "Licencia",
    "LICENCIA VARIAS": "Licencia",
  };
  // Estados de RRHH que cuentan (las rechazadas no).
  const ESTADO_PORTAL = { VALIDADA: "Aprobada", PENDIENTE: "Pendiente", OBSERVADA: "A la espera de más información" };

  let vista = null, opciones = {};

  function armar() {
    if (!vista) return;
    const porCuil = {};
    for (const p of (window.nomina || [])) if (p.cuil) porCuil[String(p.cuil)] = p;
    // Licencias que el portal ya tiene (para no duplicarlas): cualquier novedad de tipo licencia con rango.
    const propias = {};
    for (const n of (window.novedades || [])) {
      if (n.licIni && (n.tipo || "").toLowerCase().includes("licencia")) (propias[n.personaId] = propias[n.personaId] || []).push(n);
    }
    const lista = [];
    for (const l of vista.licencias || []) {
      const tipo = TIPO_PORTAL[l.tipo], est = ESTADO_PORTAL[l.est], p = porCuil[String(l.cuil)];
      if (!tipo || !est || !p || !l.inicio) continue;
      const ini = l.inicio, fin = l.fin || l.inicio;
      if ((propias[p.id] || []).some((n) => n.licIni <= fin && (n.licFin || n.licIni) >= ini)) continue;
      lista.push({
        id: "rrhh-" + l.id, personaId: p.id, tipo, fecha: ini, licIni: ini, licFin: fin, estadoLic: est,
        detalle: "Desde RRHH (Base DGFIS)" + (l.tipo !== tipo.toUpperCase() ? " · " + l.tipo : "") + (l.motivo ? ": " + l.motivo : ""),
        origenRrhh: true,
      });
    }
    window.novedadesRrhh = lista;
    if (typeof invalidarIndicesPersonal === "function") invalidarIndicesPersonal();
    if (typeof opciones.alActualizar === "function") opciones.alActualizar();
  }

  // Espera la sesión de RRHH (se abre sola al entrar al portal) y la nómina, y trae la vista una vez.
  function iniciar(opc) {
    opciones = opc || {};
    let intentos = 0;
    const t = setInterval(async () => {
      intentos++;
      const listo = window.RrhhEnvio && window.RrhhEnvio.conectado && window.RrhhEnvio.conectado() && (window.nomina || []).length;
      if (!listo) { if (intentos > 60) clearInterval(t); return; }
      clearInterval(t);
      if (vista) { armar(); return; }
      try {
        const v = await window.RrhhEnvio.licenciasDe(opciones.gerencia);
        if (v) { vista = v; if (typeof opciones.alCargar === "function") opciones.alCargar(v); armar(); }
      } catch (e) { console.warn("No se pudieron traer las licencias de RRHH:", e); }
    }, 2000);
  }

  window.RrhhLicencias = { iniciar, armar, poner: (v) => { vista = v; armar(); }, vista: () => vista, TIPO_PORTAL };
})();
