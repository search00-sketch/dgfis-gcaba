// Alta de usuarios en Base DGFIS (proyecto base-dgfis) desde los portales dgfis-gcaba y GOIEP.
// Mismo archivo en los dos portales (copia en cada repo; la fuente es firebase-licencias/portales/).
//
// Escritura doble: el portal crea su propio usuario como siempre y, si se tilda la opción, este módulo crea la
// cuenta en base-dgfis (Authentication + usuarios/{uid}) con el MISMO correo y clave. Las reglas de base-dgfis exigen
// que quien da el alta sea admin de esa base, por eso se piden sus credenciales en el formulario (no se guardan:
// viven en memoria solo durante el alta).
import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const CONFIG = {
  apiKey: "AIzaSyClUe5wGBH5cirSqnT7e0-MHrHDOIvsBY8",
  authDomain: "base-dgfis.firebaseapp.com",
  projectId: "base-dgfis",
  storageBucket: "base-dgfis.firebasestorage.app",
  messagingSenderId: "631022238715",
  appId: "1:631022238715:web:b060564012cb9bf997695e"
};
const ROLES = [["consulta", "Consulta"], ["area", "Área (carga licencias de su gerencia)"], ["rrhh", "RRHH"], ["admin", "Admin"]];
const CAMPOS = { chk: "bdChk", box: "bdBox", rol: "bdRol", ger: "bdGer", gerWrap: "bdGerWrap", admEmail: "bdAdmEmail", admClave: "bdAdmClave", clave: "bdClave" };
const $ = (id) => document.getElementById(id);

// Inserta las opciones de Base DGFIS dentro del formulario de alta del portal, antes del botón. necesitaClave: GOIEP no tiene clave propia.
function montar(form, { necesitaClave } = {}) {
  if (!form || $(CAMPOS.chk)) return;
  const html = `
    <div class="afield" style="flex-basis:100%">
      <label><input type="checkbox" id="${CAMPOS.chk}"> También dar de alta en Base DGFIS (licencias RRHH)</label>
    </div>
    <div id="${CAMPOS.box}" style="display:none;flex-basis:100%;gap:10px;flex-wrap:wrap">
      <div class="afield"><label>Rol en Base DGFIS</label>
        <select id="${CAMPOS.rol}">${ROLES.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select></div>
      <div class="afield" id="${CAMPOS.gerWrap}" style="display:none"><label>Gerencias (separadas por coma, igual que en el padrón)</label>
        <input type="text" id="${CAMPOS.ger}" placeholder="GOIEP, VENTA ILEGAL" style="width:260px"></div>
      ${necesitaClave ? `<div class="afield"><label>Clave inicial para Base DGFIS</label><input type="password" id="${CAMPOS.clave}" placeholder="mínimo 6 caracteres" style="width:180px"></div>` : ""}
      <div class="afield"><label>Tu correo de admin en Base DGFIS</label><input type="email" id="${CAMPOS.admEmail}" style="width:210px" autocomplete="off"></div>
      <div class="afield"><label>Tu clave de Base DGFIS</label><input type="password" id="${CAMPOS.admClave}" style="width:180px" autocomplete="new-password"></div>
    </div>`;
  const boton = form.querySelector("button");
  boton.insertAdjacentHTML("beforebegin", html);
  $(CAMPOS.chk).addEventListener("change", (e) => { $(CAMPOS.box).style.display = e.target.checked ? "flex" : "none"; });
  $(CAMPOS.rol).addEventListener("change", (e) => { $(CAMPOS.gerWrap).style.display = e.target.value === "area" ? "" : "none"; });
}

// Lee y valida lo cargado. Devuelve null si la opción no está tildada, o { error } / { datos }.
function leer() {
  if (!$(CAMPOS.chk) || !$(CAMPOS.chk).checked) return null;
  const rol = $(CAMPOS.rol).value;
  const gerencias = $(CAMPOS.ger).value.split(",").map((g) => g.trim().replace(/\s+/g, " ").replace(/[\/]+/g, "-")).filter(Boolean);
  const admin = { email: $(CAMPOS.admEmail).value.trim(), clave: $(CAMPOS.admClave).value };
  if (!admin.email || !admin.clave) return { error: "Para dar de alta en Base DGFIS ingresá tu correo y clave de admin de esa base." };
  if (rol === "area" && !gerencias.length) return { error: "El rol Área necesita al menos una gerencia." };
  const claveEl = $(CAMPOS.clave);
  return { datos: { admin, rol, gerencias: rol === "area" ? gerencias : [], clave: claveEl ? claveEl.value : null } };
}

function limpiar() {
  for (const id of [CAMPOS.ger, CAMPOS.admClave, CAMPOS.clave]) if ($(id)) $(id).value = "";
  if ($(CAMPOS.chk)) { $(CAMPOS.chk).checked = false; $(CAMPOS.box).style.display = "none"; }
}

// Crea la cuenta y el perfil en base-dgfis. nuevo: { email, nombre, clave } (+ rol, gerencias, admin de leer()).
async function alta(nuevo, opc) {
  const sufijo = Date.now();
  const appAdmin = initializeApp(CONFIG, "bd-admin-" + sufijo);
  const appNuevo = initializeApp(CONFIG, "bd-nuevo-" + sufijo);
  try {
    if (!nuevo.clave || nuevo.clave.length < 6) throw new Error("La clave para Base DGFIS debe tener al menos 6 caracteres.");
    const authA = getAuth(appAdmin);
    const dbA = getFirestore(appAdmin);
    let adm;
    try {
      adm = await signInWithEmailAndPassword(authA, opc.admin.email, opc.admin.clave);
    } catch (_) {
      throw new Error("Correo o clave de admin de Base DGFIS incorrectos.");
    }
    const perfil = await getDoc(doc(dbA, "usuarios", adm.user.uid));
    if (!perfil.exists() || perfil.data().rol !== "admin") throw new Error("Ese usuario no es admin en Base DGFIS.");
    const authN = getAuth(appNuevo);
    let cred;
    try {
      cred = await createUserWithEmailAndPassword(authN, nuevo.email, nuevo.clave);
    } catch (e) {
      if (e.code === "auth/email-already-in-use") throw new Error("Ese correo ya tiene cuenta en Base DGFIS (se puede editar su rol desde esa app).");
      throw e;
    }
    await setDoc(doc(dbA, "usuarios", cred.user.uid), {
      email: nuevo.email, nombre: nuevo.nombre || null, rol: opc.rol,
      ...(opc.rol === "area" ? { gerencias: opc.gerencias } : {}), activo: true, creado: serverTimestamp()
    });
    await signOut(authN);
    await signOut(authA);
    return { uid: cred.user.uid };
  } finally {
    await deleteApp(appNuevo).catch(() => {});
    await deleteApp(appAdmin).catch(() => {});
  }
}

window.BaseDgfisAlta = { montar, leer, alta, limpiar };
