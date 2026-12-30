// ============================================================
//  AUTH — compartido por las 6 páginas del portal.
//  Usa Firebase Authentication (Email/Password) por debajo, pero la UI
//  sigue pidiendo "usuario" + "contraseña": antes de loguearse, resuelve el
//  usuario a su email real vía la colección pública login_lookup.
//
//  Cada página debe, ANTES de cargar este archivo:
//    - setear window.MODULO_ID ('personal'/'novedades'/'asignacion'/
//      'relevamientos'/'estadisticas'), o no setearlo si la página no
//      exige un módulo específico (index.html — el portal).
//    - opcionalmente setear window.LOGIN_REQUERIDO = false si la página
//      debe poder verse SIN loguearse (hoy sólo buscador_permisos.html: la
//      búsqueda es pública, sólo la carga exige admin logueado).
//  Y, DESPUÉS de que su <script type="module"> exponga window._db/_auth/
//  _f*, debe llamar a window.restaurarSesion() (opcionalmente encadenando
//  .then(...) con su función de carga de datos para la carga inicial).
//  Firebase Authentication persiste la sesión solo — no hace falta ningún
//  cacheo manual en localStorage como en la versión vieja.
// ============================================================
const MODULO_ID = window.MODULO_ID || null;
const LOGIN_REQUERIDO = window.LOGIN_REQUERIDO !== false;
let loggedUser = null;
window._soloLectura = false;

function usuarioActual(){
  return loggedUser ? {username:loggedUser.username, nombre:loggedUser.nombre} : null;
}
function puedeEditar(){
  return !!loggedUser && (loggedUser.role==="admin" || !(loggedUser.permisos&&loggedUser.permisos[MODULO_ID]==="viewer"));
}
function actualizarPermisoUI(){
  window._soloLectura = !puedeEditar();
  const badge=document.getElementById("userBadge");
  if(badge && window._soloLectura && !/sólo lectura/.test(badge.textContent)) badge.textContent += " (🔒 sólo lectura)";
}
function togglePass(){const i=document.getElementById("lPass");if(i)i.type=i.type==="password"?"text":"password";}

// Vuelve a disparar la carga de datos de la página después de un login
// interactivo (no hace falta en la carga inicial: eso ya lo maneja el
// .then(...) que cada página encadena a restaurarSesion()). Bajo las reglas
// de Firestore nuevas, antes de loguearse no hay permiso de lectura, así
// que si alguien abre la página sin sesión y recién después se loguea desde
// el overlay, hay que recargar los datos — antes esto no hacía falta porque
// las reglas viejas eran públicas y ya se habían leído igual.
function _recargarDatosPagina(){
  if (typeof window.cargarTodo === 'function') window.cargarTodo();
  else if (typeof window.initRelevamientos === 'function') window.initRelevamientos();
  else if (typeof window.cargarDatos === 'function') window.cargarDatos();
}

function mostrarSesionUI(perfil, uid){
  loggedUser = {
    uid,
    username: perfil.username,
    nombre: perfil.nombre,
    role: perfil.role,
    modulos: perfil.modulos||[],
    permisos: perfil.permisos||{},
  };
  const overlay=document.getElementById("loginOverlay");
  if(overlay) overlay.style.display="none";
  const badge=document.getElementById("userBadge");
  if(badge){ badge.style.display="inline"; badge.textContent=loggedUser.nombre; }
  actualizarPermisoUI();
  if (typeof window._onLogin === "function") window._onLogin(loggedUser);
}

function mostrarLogin(msg){
  loggedUser = null;
  if (LOGIN_REQUERIDO) {
    const overlay=document.getElementById("loginOverlay");
    if(overlay) overlay.style.display="flex";
  }
  const badge=document.getElementById("userBadge");
  if(badge) badge.style.display="none";
  if (msg) {
    const err=document.getElementById("loginErr");
    if(err){ err.textContent=msg; err.style.display="block"; }
  }
}

// Se llama una vez desde el <script type="module"> de cada página, apenas
// window._auth/_db/_f* están listos. Devuelve una Promise que se resuelve
// la PRIMERA vez que Firebase informa el estado de sesión (haya o no
// sesión). De ahí en más, onAuthStateChanged() sigue escuchando solo y
// actualiza loggedUser/la UI ante futuros logins/logouts — no hace falta
// volver a llamar restaurarSesion().
function restaurarSesion(){
  let resuelto = false;
  return new Promise((resolve) => {
    window._fOnAuthStateChanged(window._auth, async (user) => {
      const primeraVez = !resuelto;
      if (!user) {
        mostrarLogin();
        if (primeraVez) { resuelto = true; resolve(); }
        return;
      }
      // Ocultar el cartel de login apenas Firebase confirma que hay una
      // sesión real, sin esperar también la lectura del perfil en Firestore
      // (que puede tardar y antes dejaba el cartel visible varios segundos
      // de más en cada cambio de página). Si el perfil resulta inválido o
      // sin el módulo habilitado, el catch de abajo cierra la sesión y
      // vuelve a mostrar el cartel — mismo comportamiento de fondo que
      // antes, sólo cambia cuándo se oculta la primera vez.
      const overlayYa=document.getElementById("loginOverlay");
      if(overlayYa) overlayYa.style.display="none";
      try {
        try {
          const snap = await window._fGetDoc(window._fDoc(window._db, "usuarios", user.uid));
          if (!snap.exists()) throw new Error("tu usuario ya no existe en el sistema");
          const perfil = snap.data();
          if (MODULO_ID && perfil.role!=="admin" && !(perfil.modulos&&perfil.modulos.includes(MODULO_ID))) {
            throw new Error('no tenés el módulo "'+MODULO_ID+'" habilitado');
          }
          mostrarSesionUI(perfil, user.uid);
          if (!primeraVez) _recargarDatosPagina();
        } catch(e) {
          console.error("restaurarSesion() falló:", e);
          await window._fSignOut(window._auth).catch(()=>{});
          mostrarLogin("⚠️ Se cerró tu sesión: " + e.message);
        }
      } finally {
        if (primeraVez) { resuelto = true; resolve(); }
      }
    });
  });
}

// -- SESIÓN RRHH (Base DGFIS) -------------------------------------
// El módulo compartido con RRHH se carga desde Base DGFIS (una sola copia para todos los portales). Al loguearse en el
// portal se abre también la sesión de Base DGFIS con el mismo correo y clave (si allí no existe o la clave es otra, no
// pasa nada: queda el panel para conectarse a mano). Al salir se cierran las dos. window.RRHH_MODULO permite probar
// contra otra URL (p. ej. el emulador de hosting).
const _RRHH_MODULO = window.RRHH_MODULO || "https://base-dgfis.web.app/modulo/v1/rrhh-envio.js";
// En producción para todos (_RRHH_PARA_TODOS = true). Interruptor por navegador: ?rrhh_prueba=0 lo apaga en ese navegador
// (por si algo falla) y ?rrhh_prueba=1 lo vuelve a prender. Con _RRHH_PARA_TODOS = false vuelve a ser solo para quien lo prende.
const _RRHH_PARA_TODOS = true;
(function(){ try{ const v=new URLSearchParams(location.search).get("rrhh_prueba");
  if(v==="1"){ localStorage.setItem("rrhh_prueba","1"); console.info("Base DGFIS: sesión única de prueba ACTIVADA en este navegador."); }
  else if(v==="0"){ localStorage.setItem("rrhh_prueba","0"); console.info("Base DGFIS: conexión con RRHH desactivada en este navegador."); }
}catch(e){} })();
function rrhhPrueba(){ try{ const v=localStorage.getItem("rrhh_prueba"); return _RRHH_PARA_TODOS ? v!=="0" : v==="1"; }catch(e){ return _RRHH_PARA_TODOS; } }
function conectarRrhh(email, clave){
  if(!rrhhPrueba()) return;
  import(_RRHH_MODULO).then(m=>m.conectar(email, clave))
    .then(r=>{ console.info(r && r.ok ? "Base DGFIS: conectado como "+email+"." : "Base DGFIS: sin sesión automática ("+((r&&r.motivo)||"?")+")."); })
    .catch(e=>console.warn("Base DGFIS no disponible:", e));
}
// Vínculo cuenta del portal ↔ correo de RRHH (rrhh_vinculos/{uid}), para quien usa un correo distinto en Base DGFIS. Lo guarda
// la propia persona la primera vez que se conecta a mano en el panel (acaba de probar las dos claves); desde ahí, entrar al
// portal alcanza para conectar a RRHH, en cualquier PC. Sin vínculo se usa el mismo correo del portal.
async function correoRrhh(emailPortal){
  try{
    const u=window._auth&&window._auth.currentUser;
    if(u){ const s=await window._fGetDoc(window._fDoc(window._db,"rrhh_vinculos",u.uid)); if(s.exists()&&s.data().correo_rrhh) return String(s.data().correo_rrhh).toLowerCase(); }
  }catch(e){ console.warn("No se pudo leer el vínculo con RRHH:", e); }
  return String(emailPortal||"").toLowerCase();
}
function conectarRrhhVinculado(emailPortal, clave){
  if(!rrhhPrueba()) return;
  correoRrhh(emailPortal).then(correo=>conectarRrhh(correo, clave));
}
window.addEventListener("rrhh-conectado", async (e)=>{
  if(!rrhhPrueba()||!e.detail||!e.detail.aMano) return;
  const u=window._auth&&window._auth.currentUser;
  if(!u||!window._fSetDoc) return;
  const correo=String(e.detail.email||"").toLowerCase();
  try{
    if(correo===String(u.email||"").toLowerCase() || correo===await correoRrhh("")) return; // mismo correo o ya vinculado
    await window._fSetDoc(window._fDoc(window._db,"rrhh_vinculos",u.uid),{correo_rrhh:correo, fecha:new Date().toISOString()});
    console.info("Base DGFIS: vínculo guardado (portal "+u.email+" ↔ RRHH "+correo+"). La próxima vez conecta solo.");
  }catch(err){ console.warn("No se pudo guardar el vínculo con RRHH:", err); }
});
function desconectarRrhh(){
  if(!rrhhPrueba()) return Promise.resolve();
  // Sin red no tiene que trabar la salida del portal: a los 3 s se sigue igual.
  return Promise.race([import(_RRHH_MODULO).then(m=>m.desconectar()), new Promise(r=>setTimeout(r,3000))]).catch(()=>{});
}

// -- CUENTA ÚNICA (Base DGFIS + puente de identidad) ---------------
// Con el interruptor de prueba prendido, si en "Usuario" se escribe un correo se intenta primero entrar con la cuenta única:
// sesión de Base DGFIS -> el puente devuelve un token de ESTE proyecto para la cuenta que la persona ya tiene en el portal ->
// signInWithCustomToken. El portal sigue viendo el mismo usuario (mismo uid y correo), así que perfiles y reglas no cambian.
// Si no se puede (no hay cuenta única, falta el vínculo, el puente no responde), sigue el login de siempre.
// Apagado: el puente vive en Hostinguillo y la red de GCABA no deja llegar a ese dominio. Prenderlo cuando el puente esté en un
// dominio accesible (ver puente-identidad/README.md). Mientras tanto se usa la misma clave en las dos cuentas.
const _CUENTA_UNICA_ACTIVA = false;
const _PORTAL_ID = "dgfis-gcaba";
async function loginCuentaUnica(email, clave){
  const m = await import(_RRHH_MODULO);
  const c = await m.conectar(email, clave);
  if(!c.ok) return {ok:false, motivo:c.motivo};
  const s = await m.sesionPortal(_PORTAL_ID);
  if(!s.ok){ await m.desconectar(); return {ok:false, motivo:s.motivo}; }
  // signInWithCustomToken tiene que salir del MISMO SDK que window._auth (las páginas usan 10.12.0 o 10.13.0).
  const v=((window._auth&&window._auth.config&&window._auth.config.sdkClientVersion)||"").match(/JsCore\/([\d.]+)/);
  if(!v) return {ok:false, motivo:"no se pudo saber la versión de Firebase de la página"};
  const fa = await import("https://www.gstatic.com/firebasejs/"+v[1]+"/firebase-auth.js");
  await fa.signInWithCustomToken(window._auth, s.token);
  console.info("Cuenta única: entraste al portal como "+s.email+".");
  return {ok:true};
}

async function doLogin(){
  const u=document.getElementById("lUser").value.trim().toLowerCase();
  const p=document.getElementById("lPass").value;
  const err=document.getElementById("loginErr"); if(err) err.style.display="none";
  if(!u||!p){showLoginErr("Completá usuario y contraseña.");return;}
  const btn=document.getElementById("loginBtn");
  if(btn){btn.disabled=true;btn.textContent="Verificando…";}
  try{
    if(rrhhPrueba() && u.includes("@")){
      if(_CUENTA_UNICA_ACTIVA){
        const r = await loginCuentaUnica(u, p).catch(e=>({ok:false, motivo:e.message}));
        if(r.ok) return;
        console.info("Cuenta única: no se pudo ("+r.motivo+"). Se intenta con la cuenta del portal.");
      }
      // Con el interruptor prendido también se acepta el correo de la cuenta del portal (además del usuario).
      await window._fSignIn(window._auth, u, p);
      conectarRrhhVinculado(u, p);
      return;
    }
    const lookupSnap = await window._fGetDoc(window._fDoc(window._db, "login_lookup", u));
    if(!lookupSnap.exists()) { console.error("doLogin(): login_lookup/"+u+" no existe."); showLoginErr("Usuario o contraseña incorrectos."); return; }
    const { email } = lookupSnap.data();
    await window._fSignIn(window._auth, email, p);
    conectarRrhhVinculado(email, p);
    // onAuthStateChanged (activado por restaurarSesion) actualiza
    // loggedUser y la UI solo — acá no hace falta nada más en el caso de
    // éxito.
  }catch(e){
    console.error("doLogin() falló:", e);
    showLoginErr("Usuario o contraseña incorrectos.");
  }finally{
    if(btn){btn.disabled=false;btn.textContent="Ingresar";}
  }
}
function showLoginErr(m){
  const e=document.getElementById("loginErr");
  if(e){e.textContent=m;e.style.display="block";}
  const p=document.getElementById("lPass");
  if(p)p.value="";
}

function doLogout(){
  desconectarRrhh().finally(()=>window._fSignOut(window._auth).finally(()=>location.reload()));
}

// -- CAMBIAR CONTRASEÑA PROPIA -----------------------------------
// Requiere que la página host tenga el modal (#modal-cambiar-pass-overlay
// con #cp-actual/#cp-nueva/#cp-nueva2/#cp-err/#cp-guardar-btn) y las
// funciones toast()/cerrarModal() ya definidas (mismo patrón que el resto
// de los modales de estas páginas).
function abrirModalCambiarPass(){
  document.getElementById("cp-actual").value="";
  document.getElementById("cp-nueva").value="";
  document.getElementById("cp-nueva2").value="";
  document.getElementById("cp-err").style.display="none";
  document.getElementById("modal-cambiar-pass-overlay").classList.add("open");
}
async function guardarCambioPassPropia(){
  const err=document.getElementById("cp-err");
  err.style.display="none";
  const actual=document.getElementById("cp-actual").value;
  const nueva=document.getElementById("cp-nueva").value;
  const nueva2=document.getElementById("cp-nueva2").value;
  if(!actual||!nueva||!nueva2){err.textContent="Completá todos los campos.";err.style.display="block";return;}
  if(nueva.length<6){err.textContent="La nueva contraseña debe tener al menos 6 caracteres.";err.style.display="block";return;}
  if(nueva!==nueva2){err.textContent="Las contraseñas nuevas no coinciden.";err.style.display="block";return;}
  const btn=document.getElementById("cp-guardar-btn");
  btn.disabled=true;btn.textContent="Guardando…";
  try{
    const cred = window._fEmailAuthProvider.credential(window._auth.currentUser.email, actual);
    await window._fReauthenticate(window._auth.currentUser, cred);
    await window._fUpdatePassword(window._auth.currentUser, nueva);
    cerrarModal("modal-cambiar-pass-overlay");
    toast("✅ Contraseña actualizada.");
    // Misma clave en Base DGFIS (si hay sesión de RRHH con el mismo correo y tenía la misma clave).
    if(rrhhPrueba()){
      correoRrhh(window._auth.currentUser.email).then(email=>import(_RRHH_MODULO).then(m=>m.cambiarClave(email, actual, nueva))).then(r=>{
        if(r.ok) toast("✅ También se cambió en Base DGFIS (RRHH).");
        else if(r.motivo!=="sin-sesion-rrhh" && r.motivo!=="otra-cuenta") toast("⚠️ En Base DGFIS la clave no se cambió ("+r.motivo+"): la próxima vez conectate a mano y aceptá igualarla.");
      }).catch(e=>console.warn("Base DGFIS no disponible:", e));
    }
  }catch(e){
    err.textContent = (e.code==="auth/invalid-credential"||e.code==="auth/wrong-password")
      ? "La contraseña actual no es correcta." : ("Error: "+e.message);
    err.style.display="block";
  }finally{
    btn.disabled=false;btn.textContent="Guardar";
  }
}
