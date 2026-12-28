// Capa de datos. Misma interfaz para dos modos:
//  - "vivo": Supabase (login + base + cambios en tiempo real entre los dos)
//  - "demo": este navegador (localStorage), con aviso entre pestañas para probar el "en vivo"
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import * as semilla from "./semilla.js";

const TABLAS = ["proyectos", "tareas", "comentarios"];

export async function crearAlmacen() {
  if (SUPABASE_URL && SUPABASE_ANON_KEY) return almacenVivo();
  return almacenDemo();
}

// ---------------------------------------------------------------- vivo
async function almacenVivo() {
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  let canal = null;

  const falla = (r) => {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  };

  return {
    modo: "vivo",
    async sesion() {
      const { data } = await sb.auth.getSession();
      return data.session ? { email: data.session.user.email } : null;
    },
    async entrar(email, clave) {
      falla(await sb.auth.signInWithPassword({ email, password: clave }));
    },
    // Entrada solo con contraseña: qué miembros tienen esa clave (supabase/entrada-solo-clave.sql)
    async quienesConClave(clave) {
      const r = await sb.rpc("entrada_por_clave", { clave });
      if (r.error) {
        const e = new Error(r.error.message);
        e.falta = r.error.code === "PGRST202" || /could not find|does not exist|schema cache/i.test(r.error.message);
        throw e;
      }
      return r.data || [];
    },
    async salir() {
      if (canal) sb.removeChannel(canal);
      await sb.auth.signOut();
    },
    async cargar() {
      const [miembros, proyectos, tareas, comentarios] = await Promise.all([
        sb.from("miembros").select("*").then(falla),
        sb.from("proyectos").select("*").then(falla),
        sb.from("tareas").select("*").order("creado").then(falla),
        sb.from("comentarios").select("*").order("creado").then(falla),
      ]);
      return { miembros, proyectos, tareas, comentarios };
    },
    async crear(tabla, fila) {
      return falla(await sb.from(tabla).insert(fila).select().single());
    },
    async actualizar(tabla, id, cambios) {
      falla(await sb.from(tabla).update(cambios).eq("id", id));
    },
    async borrar(tabla, id) {
      falla(await sb.from(tabla).delete().eq("id", id));
    },
    // Imágenes en Supabase Storage (espacio "proyectos", público para ver, solo miembros suben)
    async subirImagen(archivo, proyectoId, tipo) {
      const ext = (archivo.name?.split(".").pop() || archivo.type.split("/")[1] || "png").toLowerCase().replace("svg+xml", "svg");
      const ruta = `${proyectoId}/${tipo}-${Date.now()}.${ext}`;
      falla(await sb.storage.from("proyectos").upload(ruta, archivo, { contentType: archivo.type, cacheControl: "31536000" }));
      return sb.storage.from("proyectos").getPublicUrl(ruta).data.publicUrl;
    },
    async borrarImagenes(proyectoId) {
      const lista = falla(await sb.storage.from("proyectos").list(proyectoId));
      if (lista?.length) falla(await sb.storage.from("proyectos").remove(lista.map((f) => `${proyectoId}/${f.name}`)));
    },
    // Código de los sitios (.zip) en el espacio "codigos": PRIVADO, solo miembros con sesión iniciada
    async subirCodigo(archivo, proyectoId) {
      const ruta = `${proyectoId}/${Date.now()}.zip`;
      const r = await sb.storage.from("codigos").upload(ruta, archivo, { contentType: "application/zip" });
      if (r.error && /bucket not found/i.test(r.error.message)) throw new Error("falta un paso en Supabase: correr supabase/codigo.sql en el SQL Editor.");
      falla(r);
      return ruta;
    },
    // Enlace de descarga que vence al minuto
    async enlaceCodigo(ruta, nombre) {
      return falla(await sb.storage.from("codigos").createSignedUrl(ruta, 60, { download: nombre })).signedUrl;
    },
    async borrarCodigo(rutas) {
      if (rutas.length) falla(await sb.storage.from("codigos").remove(rutas));
    },
    // cb(tabla, evento, fila) en cada cambio; estado(true/false) según la conexión
    escuchar(cb, estado) {
      canal = sb.channel("lab-hub");
      for (const t of TABLAS) {
        canal.on("postgres_changes", { event: "*", schema: "public", table: t }, (p) =>
          cb(t, p.eventType, p.eventType === "DELETE" ? p.old : p.new)
        );
      }
      canal.subscribe((s) => estado(s === "SUBSCRIBED"));
    },
  };
}

// ---------------------------------------------------------------- demo
function almacenDemo() {
  const CLAVE = "labhub.demo.v2";
  const aviso = "BroadcastChannel" in window ? new BroadcastChannel("labhub-demo") : null;
  const ahora = () => new Date().toISOString();
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

  function leer() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE));
      if (d && d.proyectos) return d;
    } catch (_) {}
    const t0 = Date.now();
    const d = {
      miembros: semilla.miembros,
      proyectos: semilla.proyectos.map((p) => ({ ...p, creado: ahora(), actualizado: ahora() })),
      tareas: semilla.tareas.map((t, i) => ({ ...t, id: uid(), hecha: false, hecha_en: null, hecha_por: null, creado_por: "axel", creado: new Date(t0 - (10 - i) * 6e5).toISOString() })),
      comentarios: [
        { id: uid(), proyecto_id: "burano", autor: "diego", texto: "El cliente ya vio la versión 0.5.2. Falta que apruebe para mover el dominio.", creado: new Date(t0 - 36e5).toISOString() },
        { id: uid(), proyecto_id: "burano", autor: "axel", texto: "Dejo armados los pasos del DNS así se los mandamos apenas diga que sí.", creado: new Date(t0 - 9e5).toISOString() },
      ],
    };
    localStorage.setItem(CLAVE, JSON.stringify(d));
    return d;
  }
  const guardar = (d, tabla, evento, fila) => {
    localStorage.setItem(CLAVE, JSON.stringify(d));
    oyente && oyente(tabla, evento, fila);
    aviso && aviso.postMessage({ tabla, evento, fila });
  };
  const codigos = new Map(); // los .zip de la demo duran hasta recargar la página
  let oyente = null;
  let usuario = JSON.parse(sessionStorage.getItem("labhub.demo.usuario") || "null");

  return {
    modo: "demo",
    async sesion() {
      return usuario;
    },
    async entrar(email) {
      // En demo se entra eligiendo persona; no hay claves.
      usuario = { email };
      sessionStorage.setItem("labhub.demo.usuario", JSON.stringify(usuario));
    },
    async salir() {
      usuario = null;
      sessionStorage.removeItem("labhub.demo.usuario");
    },
    async cargar() {
      return structuredClone(leer());
    },
    async crear(tabla, fila) {
      const d = leer();
      const nueva = { id: uid(), creado: ahora(), ...fila };
      if (tabla === "tareas") Object.assign(nueva, { hecha: false, hecha_en: null, ...fila });
      if (tabla === "proyectos") Object.assign(nueva, { actualizado: ahora() });
      d[tabla].push(nueva);
      guardar(d, tabla, "INSERT", nueva);
      return nueva;
    },
    async actualizar(tabla, id, cambios) {
      const d = leer();
      const f = d[tabla].find((x) => x.id === id);
      if (!f) return;
      Object.assign(f, cambios, tabla === "proyectos" ? { actualizado: ahora() } : {});
      guardar(d, tabla, "UPDATE", f);
    },
    async borrar(tabla, id) {
      const d = leer();
      const f = d[tabla].find((x) => x.id === id);
      d[tabla] = d[tabla].filter((x) => x.id !== id);
      guardar(d, tabla, "DELETE", f || { id });
    },
    // En la demo las imágenes quedan dentro de los datos del navegador
    subirImagen(archivo) {
      return new Promise((ok, mal) => {
        const r = new FileReader();
        r.onload = () => ok(r.result);
        r.onerror = () => mal(new Error("No se pudo leer la imagen"));
        r.readAsDataURL(archivo);
      });
    },
    async borrarImagenes() {},
    async subirCodigo(archivo, proyectoId) {
      const ruta = `${proyectoId}/${uid()}.zip`;
      codigos.set(ruta, archivo);
      return ruta;
    },
    async enlaceCodigo(ruta) {
      if (!codigos.has(ruta)) throw new Error("en la demo el código dura hasta recargar la página.");
      return URL.createObjectURL(codigos.get(ruta));
    },
    async borrarCodigo(rutas) {
      rutas.forEach((r) => codigos.delete(r));
    },
    escuchar(cb, estado) {
      oyente = null; // los cambios propios ya se pintan al hacerlos
      aviso && (aviso.onmessage = (e) => cb(e.data.tabla, e.data.evento, e.data.fila));
      estado(true);
    },
  };
}
