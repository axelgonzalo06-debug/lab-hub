// INNIS HUB · interfaz
import { crearAlmacen } from "./almacen.js";
import { aplicarCambios } from "./cambios.js";
import { limpiarZip, pesoDe } from "./codigo.js";

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const ESTADOS = {
  "en-curso": "En curso",
  revision: "En revisión",
  publicado: "Finalizado",
  pausado: "Pausado",
  "por-definir": "Por definir",
  proxima: "Próxima",
};
const PRIOS = ["alta", "media", "baja"];
const ORDEN = { alta: 0, media: 1, baja: 2 };
// Estados que van a cada solapa (el resto, a "En desarrollo")
const FINALIZADO = "publicado";
const FICHA = [
  ["entrega", "Fecha de entrega"],
  ["hosting", "Hosting"],
  ["dominio", "Dominio"],
  ["stack", "Stack"],
  ["version", "Versión"],
];
// Solapa "Pagos" del panel (se guarda en la ficha; "cobro" es el campo de siempre)
const PAGOS = [
  ["cobro", "Cobro acordado"],
  ["forma_pago", "Control de pago"],
];

let A; // almacén
let D = { miembros: [], proyectos: [], tareas: [], comentarios: [] };
let yo = null; // miembro actual
let abierto = null; // id de proyecto en el panel

// ---------------------------------------------------------------- utilidades
const miembro = (id) => D.miembros.find((m) => m.id === id);
// "claude" = cambios hechos por Claude a través del conector (supabase/functions/labhub-mcp)
const nombreDe = (id) => (id === "ambos" ? "Ambos" : id === "claude" ? "Claude" : miembro(id)?.nombre || id || "—");
const inicial = (id) => (id === "ambos" ? "∞" : id === "claude" ? "✦" : (miembro(id)?.nombre || "?")[0].toUpperCase());
const proyecto = (id) => D.proyectos.find((p) => p.id === id);

function hace(fecha) {
  if (!fecha) return "";
  const s = (Date.now() - new Date(fecha)) / 1000;
  if (s < 60) return "recién";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  if (s < 86400 * 7) return `hace ${Math.floor(s / 86400)} d`;
  return new Date(fecha).toLocaleDateString("es-UY", { day: "numeric", month: "short" });
}
const slug = (t) =>
  t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "proyecto";

function avisar(msg) {
  let t = $("#tostada");
  if (!t) {
    t = document.createElement("div");
    t.id = "tostada";
    t.className = "tostada";
    t.setAttribute("role", "status");
    document.body.append(t);
  }
  t.textContent = msg;
  t.classList.add("ver");
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => t.classList.remove("ver"), 3200);
}

// Primer toque: pide confirmación en el botón. Segundo toque (dentro de 5 s): devuelve true
function confirmado(boton, pregunta) {
  if (boton.dataset.armado) return true;
  const texto = boton.textContent;
  boton.dataset.armado = "1";
  boton.textContent = pregunta;
  setTimeout(() => {
    delete boton.dataset.armado;
    boton.textContent = texto;
  }, 5000);
  return false;
}

async function seguro(fn) {
  try {
    await fn();
  } catch (e) {
    console.error(e);
    avisar("No se pudo guardar: " + e.message);
  }
  await refrescar();
}

// ---------------------------------------------------------------- arranque
(async function () {
  A = await crearAlmacen();
  document.body.dataset.modo = A.modo;
  const s = await A.sesion();
  if (s) await entrarCon(s.email);
  else mostrarEntrada();
})();

// La entrada es solo con la contraseña: no hay correo ni selector de persona.
// (Se borra lo que guardaba la versión anterior con "¿Quién sos?")
try { localStorage.removeItem("labhub.quien"); } catch (_) {}

function mostrarEntrada() {
  $("#app").hidden = true;
  $("#entrada").hidden = false;
  const campos = $("#entrada-campos");
  if (A.modo === "demo") {
    campos.innerHTML = `
      <p class="suave">Modo demo: los datos quedan en este navegador. Abrilo en dos pestañas para ver los cambios en vivo.</p>
      <button type="button" id="entrar-demo">Entrar</button>`;
    $("#entrar-demo").addEventListener("click", async () => {
      await A.entrar("axel@demo");
      await entrarCon("axel@demo");
    });
    return;
  }
  campos.innerHTML = `
    <label>Contraseña<input name="clave" type="password" required autocomplete="current-password" autofocus></label>
    <button>Entrar</button>`;
  $('[name="clave"]', campos).focus();
}

$("#form-entrada").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (A.modo === "demo") return;
  const clave = new FormData(e.target).get("clave");
  const error = (t) => ($("#entrada-error").textContent = t);
  error("");
  let lista;
  try {
    lista = await A.quienesConClave(clave);
  } catch (err) {
    console.error(err);
    return error(
      err.falta
        ? "Falta un paso en Supabase: correr supabase/entrada-solo-clave.sql en el SQL Editor (ver README)."
        : "No se pudo comprobar la contraseña. Revisá la conexión."
    );
  }
  if (!lista.length) return error("Esa no es la contraseña. Probá de nuevo.");
  // La contraseña dice quién entra. Si la comparten, entra el primero de la lista
  // (solo cambia quién firma los comentarios; las tareas se ven todas igual).
  try {
    await A.entrar(lista[0].email, clave);
    await entrarCon(lista[0].email);
  } catch (err) {
    console.error(err);
    error("No se pudo entrar. Probá de nuevo en un rato.");
  }
});

async function entrarCon(email) {
  let fallo = null;
  try {
    D = await A.cargar();
  } catch (e) {
    console.error(e);
    fallo = e;
  }
  yo = D.miembros.find((m) => m.email.toLowerCase() === String(email).toLowerCase());
  if (!yo) {
    await A.salir();
    mostrarEntrada();
    // Si las tablas no existen todavía, decirlo claro en vez de "sin acceso"
    $("#entrada-error").textContent = fallo
      ? `La base todavía no está lista (${fallo.message}). Revisá que se hayan corrido los SQL de supabase/ (ver README).`
      : "Esta cuenta no tiene acceso al hub.";
    return;
  }
  // Cambios de datos pendientes (se aplican una vez, en la base real o en la demo)
  try {
    if (await aplicarCambios(A, D)) D = await A.cargar();
  } catch (e) {
    console.error(e);
    avisar("No se pudieron aplicar algunos cambios de datos: " + e.message);
  }
  $("#entrada").hidden = true;
  $("#app").hidden = false;
  $("#yo").textContent = yo.nombre[0];
  $("#yo").title = yo.nombre;
  A.escuchar(alCambiarRemoto, (ok) => {
    const v = $("#vivo");
    v.classList.toggle("on", ok);
    v.textContent = A.modo === "demo" ? "demo" : ok ? "en vivo" : "sin conexión";
  });
  irA(location.hash.slice(1) || "hoy");
  pintar();
}

$("#salir").addEventListener("click", async () => {
  await A.salir();
  location.hash = "";
  location.reload();
});

// Cambios que llegan del otro: refresco agrupado y aviso suave
let pendiente;
function alCambiarRemoto(tabla, evento, fila) {
  clearTimeout(pendiente);
  pendiente = setTimeout(refrescar, 150);
  if (tabla === "comentarios" && evento === "INSERT" && fila?.autor && fila.autor !== yo?.id) {
    avisar(`${nombreDe(fila.autor)} comentó en ${proyecto(fila.proyecto_id)?.nombre || "un proyecto"}`);
  }
}

async function refrescar() {
  try {
    D = await A.cargar();
  } catch (e) {
    console.error(e);
    return;
  }
  pintar();
}

// ---------------------------------------------------------------- navegación
function irA(v) {
  if (!["hoy", "proyectos", "proximas", "finalizadas"].includes(v)) v = "hoy";
  $$(".vista").forEach((s) => (s.hidden = s.id !== "v-" + v));
  $$(".nav a").forEach((a) => a.setAttribute("aria-current", a.dataset.vista === v ? "page" : "false"));
}
window.addEventListener("hashchange", () => irA(location.hash.slice(1)));

function pintar() {
  pintarHoy();
  pintarIndice();
  if (abierto) pintarPanel(false);
}

// ---------------------------------------------------------------- HOY
function tareaHTML(t, conProyecto = true) {
  const p = proyecto(t.proyecto_id);
  return `
  <li class="tarea ${t.hecha ? "hecha" : ""} p-${t.prioridad}" data-tarea="${t.id}">
    <button class="check" data-accion="alternar" aria-label="${t.hecha ? "Marcar pendiente" : "Marcar hecha"}" aria-pressed="${t.hecha}"></button>
    <span class="t-texto">${esc(t.texto)}</span>
    ${conProyecto && p ? `<button class="t-proy" data-abrir="${p.id}">#${esc(p.id)}</button>` : ""}
    <span class="t-quien${t.para === "ambos" ? " ambos" : ""}" title="Le corresponde a">${esc(nombreDe(t.para))}</span>
    <button class="t-borrar" data-accion="borrar-tarea" aria-label="Borrar">×</button>
  </li>`;
}

function pintarHoy() {
  const hoy = new Date();
  $("#hoy-fecha").textContent = hoy.toLocaleDateString("es-UY", { weekday: "long", day: "numeric", month: "long" });

  // Se ven todas las tareas (de Axel, de Diego y de ambos); cada una dice a quién le corresponde
  const vis = D.tareas;
  const abiertas = vis.filter((t) => !t.hecha);
  const altas = abiertas.filter((t) => t.prioridad === "alta").length;
  $("#hoy-resumen").textContent = abiertas.length
    ? `${abiertas.length} pendiente${abiertas.length > 1 ? "s" : ""}${altas ? ` · ${altas} con prioridad alta` : ""}.`
    : "Nada pendiente. Buen momento para mirar los proyectos.";

  const pend = vis.filter((t) => !t.hecha).sort((a, b) => ORDEN[a.prioridad] - ORDEN[b.prioridad] || new Date(a.creado) - new Date(b.creado));

  $("#hoy-tareas").innerHTML = pend.length
    ? PRIOS.map((pr) => {
        const g = pend.filter((t) => t.prioridad === pr);
        return g.length ? `<h3 class="rotulo r-${pr}">${pr}</h3><ul class="tareas">${g.map((t) => tareaHTML(t)).join("")}</ul>` : "";
      }).join("")
    : `<p class="vacio">Sin pendientes acá.</p>`;

  const hechas = vis.filter((t) => t.hecha).sort((a, b) => new Date(b.hecha_en || 0) - new Date(a.hecha_en || 0));
  $("#hechas").hidden = !hechas.length;
  $("#hechas summary").textContent = `Hechas · ${hechas.length}`;
  $("#hoy-hechas").innerHTML = hechas.slice(0, 30).map((t) => tareaHTML(t)).join("");

  pintarFeed();
}

function pintarFeed() {
  const ev = [
    ...D.comentarios.map((c) => ({ f: c.creado, quien: c.autor, p: c.proyecto_id, html: `comentó: <q>${esc(c.texto.length > 120 ? c.texto.slice(0, 120) + "…" : c.texto)}</q>` })),
    ...D.tareas.filter((t) => t.hecha && t.hecha_en).map((t) => ({ f: t.hecha_en, quien: t.hecha_por, p: t.proyecto_id, html: `completó <s>${esc(t.texto)}</s>` })),
    ...D.tareas.map((t) => ({ f: t.creado, quien: t.creado_por, p: t.proyecto_id, html: `agregó <em>${esc(t.texto)}</em>` })),
  ]
    .filter((e) => e.f)
    .sort((a, b) => new Date(b.f) - new Date(a.f))
    .slice(0, 14);
  $("#feed").innerHTML = ev.length
    ? ev
        .map(
          (e) => `<li>
        <span class="avatar chico">${e.quien ? inicial(e.quien) : "·"}</span>
        <div><b>${esc(e.quien ? nombreDe(e.quien) : "Alguien")}</b> ${e.html}
          <div class="meta">${e.p && proyecto(e.p) ? `<button class="t-proy" data-abrir="${e.p}">#${esc(e.p)}</button> · ` : ""}${hace(e.f)}</div>
        </div></li>`
        )
        .join("")
    : `<li class="vacio">Todavía no hay movimiento.</li>`;
}

// Alta rápida: "texto #proyecto !alta @diego"
function interpretar(txt, proyectoFijo) {
  let proyecto_id = proyectoFijo || null;
  let prioridad = "media";
  let para = yo.id;
  const limpio = txt
    .replace(/(^|\s)#([\w-]+)/g, (_, a, n) => {
      const p = D.proyectos.find((x) => x.id === n.toLowerCase()) || D.proyectos.find((x) => x.id.startsWith(n.toLowerCase()) || slug(x.nombre).startsWith(n.toLowerCase()));
      if (p) proyecto_id = p.id;
      return p ? a : `${a}#${n}`;
    })
    .replace(/(^|\s)!(alta|media|baja)\b/gi, (_, a, n) => ((prioridad = n.toLowerCase()), a))
    .replace(/(^|\s)@([\w]+)/g, (_, a, n) => {
      const m = n.toLowerCase() === "ambos" ? "ambos" : D.miembros.find((x) => x.id === n.toLowerCase() || x.nombre.toLowerCase() === n.toLowerCase())?.id;
      if (m) para = m;
      return m ? a : `${a}@${n}`;
    })
    .replace(/\s+/g, " ")
    .trim();
  return { texto: limpio, proyecto_id, prioridad, para, creado_por: yo.id };
}

$("#rapida").addEventListener("submit", (e) => {
  e.preventDefault();
  const i = $("#rapida-texto");
  const t = interpretar(i.value);
  if (!t.texto) return;
  i.value = "";
  seguro(() => A.crear("tareas", t));
});

// ---------------------------------------------------------------- tarjetas de proyectos
// Progreso por defecto según el estado, si no se cargó a mano
// Progreso automático: según las tareas del proyecto; sin tareas, según el estado.
const PROGRESO = { proxima: 0, "por-definir": 5, "en-curso": 50, pausado: 40, revision: 85, publicado: 100 };
function avanceDe(p) {
  const ts = D.tareas.filter((t) => t.proyecto_id === p.id);
  const hechas = ts.filter((t) => t.hecha).length;
  if (p.estado === "publicado") return { pct: 100, ts: ts.length, hechas };
  if (!ts.length) return { pct: PROGRESO[p.estado] ?? 0, ts: 0, hechas };
  // Con todo hecho pero sin publicar, queda en 95%: falta cerrar
  return { pct: Math.min(95, Math.round((hechas / ts.length) * 100)), ts: ts.length, hechas };
}
const progresoDe = (p) => avanceDe(p).pct;

// ---------------------------------------------------------------- fotos y logos
// Orden: imagen cargada en el proyecto (Supabase) > captura automática de la web
// (solo si llegó la captura real, nunca el cartel de "Generating preview") > portada grafito.
const hostDe = (url) => { try { return new URL(url).origin; } catch (_) { return ""; } };

const imagenes = new Map(); // clave -> { estado: "cargando" | "ok" | "no", url }
let repintar;
function cargarImagen(url) {
  return new Promise((ok) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ok(null);
    im.src = url;
  });
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Devuelve la url si ya se comprobó que sirve; si no, la comprueba en segundo plano y repinta al terminar
function comprobada(clave, buscar) {
  const r = imagenes.get(clave);
  if (r) return r.estado === "ok" ? r.url : "";
  imagenes.set(clave, { estado: "cargando" });
  buscar().then((url) => {
    imagenes.set(clave, url ? { estado: "ok", url } : { estado: "no" });
    if (!url) return;
    clearTimeout(repintar);
    repintar = setTimeout(() => {
      pintarIndice();
      if (abierto) pintarPanel(false);
    }, 100);
  });
  return "";
}

// mShots primero devuelve un cartel chico de "generando"; la captura real mide 800×500
async function buscarCaptura(web) {
  const base = `https://s.wordpress.com/mshots/v1/${encodeURIComponent(web)}?w=800&h=500`;
  for (let i = 0; i < 6; i++) {
    const im = await cargarImagen(i ? `${base}&r=${i}` : base);
    if (im && im.naturalWidth >= 700) return im.src;
    await espera(5000);
  }
  return "";
}
async function buscarLogo(origen) {
  for (const f of ["apple-touch-icon.png", "apple-icon.png", "icon.png", "favicon.ico"]) {
    const im = await cargarImagen(`${origen}/${f}`);
    if (im && im.naturalWidth >= 16) return im.src;
  }
  return "";
}

function portadaDe(p) {
  if (p.portada) return p.portada;
  const web = webDe(p);
  return web ? comprobada("captura:" + web, () => buscarCaptura(web)) : "";
}
function logoDe(p) {
  if (p.logo) return p.logo;
  const origen = hostDe(webDe(p));
  return origen ? comprobada("logo:" + origen, () => buscarLogo(origen)) : "";
}
const NUM_PRIO = { alta: 1, media: 2, baja: 3 };
// Tarjetas con la estética de la marca del cliente (clases .tema-* en estilos.css)
const TEMAS = { noelia: "reto21", radar: "radar", supia: "supia", "marina-goyen": "goyen", myd: "myd" };

// "Visitar web" y "Ver admin": campos propios, o se deducen de los enlaces
function webDe(p) {
  return p.web || (p.enlaces || []).find((e) => !/admin|repo|github/i.test(e.nombre + e.url))?.url || "";
}
function adminDe(p) {
  return p.admin || (p.enlaces || []).find((e) => /admin/i.test(e.nombre + e.url))?.url || "";
}

// ---------------------------------------------------------------- código del sitio
// En ficha.codigos, de la más nueva a la más vieja: [{ ruta, peso, subido, por, claves }]
const VERSIONES_CODIGO = 3;
const codigosDe = (p) => p.ficha?.codigos || [];
const fechaDe = (f) => new Date(f).toLocaleDateString("es-UY", { day: "numeric", month: "short", year: "numeric" });

// Un solo selector de archivo, fuera de las tarjetas: así no se pierde si la pantalla se repinta mientras se elige
const selectorZip = document.createElement("input");
selectorZip.type = "file";
selectorZip.accept = ".zip,application/zip";
selectorZip.hidden = true;
selectorZip.id = "selector-zip";
document.body.append(selectorZip);
selectorZip.addEventListener("change", () => {
  const archivo = selectorZip.files?.[0];
  selectorZip.value = ""; // así se puede volver a elegir el mismo archivo
  if (archivo) subirCodigo(selectorZip.dataset.id, archivo);
});

const subiendo = new Set(); // proyectos con una subida en curso
function botonSubirHTML(p, clase) {
  if (subiendo.has(p.id)) return `<span class="${clase} apagado">Subiendo…</span>`;
  return `<button class="${clase}" data-accion="subir-codigo" data-id="${p.id}">${codigosDe(p).length ? "Reemplazar código" : "Subir código"}</button>`;
}

async function subirCodigo(id, original) {
  if (!/\.zip$/i.test(original.name)) return avisar("Tiene que ser un archivo .zip.");
  if (subiendo.has(id)) return;
  avisar("Revisando y subiendo el código…");
  subiendo.add(id);
  pintar();
  await seguro(async () => {
    const { archivo, claves } = await limpiarZip(original);
    const ruta = await A.subirCodigo(archivo, id);
    try {
      // La ficha se vuelve a leer: pudo cambiar mientras subía
      const p = (await A.cargar()).proyectos.find((x) => x.id === id);
      if (!p) throw new Error("el proyecto ya no existe.");
      const todas = [{ ruta, peso: archivo.size, subido: new Date().toISOString(), por: yo.id, claves }, ...codigosDe(p)];
      await A.actualizar("proyectos", id, { ficha: { ...(p.ficha || {}), codigos: todas.slice(0, VERSIONES_CODIGO) } });
      await A.borrarCodigo(todas.slice(VERSIONES_CODIGO).map((c) => c.ruta)).catch(console.warn);
    } catch (e) {
      await A.borrarCodigo([ruta]).catch(console.warn);
      throw e;
    }
    subiendo.delete(id);
    avisar(claves.length ? `Código subido, sin ${claves.length === 1 ? "el archivo" : "los archivos"} de claves.` : "Código subido.");
  });
  if (subiendo.delete(id)) pintar(); // si falló, vuelve el botón
}

async function descargarCodigo(id, ruta) {
  const c = codigosDe(proyecto(id)).find((x) => x.ruta === ruta);
  if (!c) return avisar("Esa versión ya no está.");
  try {
    const nombre = `${id}-codigo-${c.subido.slice(0, 10)}.zip`;
    const a = document.createElement("a");
    a.href = await A.enlaceCodigo(ruta, nombre);
    a.download = nombre;
    a.click();
  } catch (e) {
    console.warn(e);
    avisar("No se pudo descargar: " + e.message);
  }
}

function codigoHTML(p) {
  const cs = codigosDe(p);
  return `
    <section class="p-bloque p-codigo"><h3 class="rotulo">Código del sitio</h3>
      ${cs.length ? `<ul>${cs
        .map(
          (c, i) => `<li>
        <div><b>${i ? "Anterior" : "Última versión"}</b> · ${fechaDe(c.subido)} · ${esc(nombreDe(c.por))} · ${pesoDe(c.peso)}
          ${c.nota ? `<p class="chico">${esc(c.nota)}</p>` : ""}
          ${c.claves?.length ? `<p class="suave chico">Va sin claves. Se sacó: ${esc(c.claves.join(", "))}</p>` : ""}</div>
        <button class="mini" data-accion="descargar-codigo" data-id="${p.id}" data-ruta="${esc(c.ruta)}">Descargar</button>
        <button class="mini" data-accion="quitar-codigo" data-ruta="${esc(c.ruta)}">Quitar</button></li>`
        )
        .join("")}</ul>` : `<p class="vacio">Todavía no se subió.</p>`}
      ${botonSubirHTML(p, "mini lleno")}
      <p class="suave chico">Se sube en .zip. Al reemplazar, la versión anterior queda guardada (hasta ${VERSIONES_CODIGO}). Los archivos .env y node_modules se sacan solos.</p>
    </section>`;
}

function tarjetaHTML(p) {
  const prog = Math.max(0, Math.min(100, progresoDe(p)));
  const web = webDe(p);
  const admin = adminDe(p);
  const foto = portadaDe(p);
  const logo = logoDe(p);
  const portada = foto
    ? `style="background-image:url('${esc(foto)}')"`
    : "";
  return `
  <li class="tarjeta${TEMAS[p.id] ? " tema-" + TEMAS[p.id] : ""}" data-abrir="${p.id}" tabindex="0">
    <div class="t-prio" role="group" aria-label="Prioridad">
      <span>Prioridad</span>
      ${[1, 2, 3].map((n) => `<button data-accion="prio" data-id="${p.id}" data-n="${n}" aria-pressed="${NUM_PRIO[p.prioridad] === n}" title="Prioridad ${n}">${n}</button>`).join("")}
    </div>
    <div class="portada ${foto ? "con-foto" : "sin-foto"}" ${portada}>
      ${logo ? `<img class="logo" src="${esc(logo)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
    </div>
    <div class="t-cuerpo">
      <h3 class="t-nombre">${esc(p.nombre)}${p.cliente ? `<em>${esc(p.cliente)}</em>` : ""}</h3>
      <p class="t-desc">${p.resumen ? esc(p.resumen) : `<span class="falta">Sin descripción todavía.</span>`}</p>
      <p class="t-estado"><span class="etiqueta e-${esc(p.estado)}">${esc(ESTADOS[p.estado] || p.estado)}</span>${p.proximo_paso ? `<span class="t-paso">${esc(p.proximo_paso)}</span>` : ""}</p>
      <div class="t-avance"><div class="progreso" role="progressbar" aria-valuenow="${prog}" aria-valuemin="0" aria-valuemax="100" title="${prog}%"><i style="width:${prog}%"></i></div><span>${prog} %</span></div>
      <div class="t-botones">
        ${web ? `<a class="boton solido" href="${esc(web)}" target="_blank" rel="noopener">Visitar web</a>` : `<span class="boton solido apagado">Visitar web</span>`}
        ${admin ? `<a class="boton contorno" href="${esc(admin)}" target="_blank" rel="noopener">Ver admin</a>` : `<span class="boton contorno apagado">Ver admin</span>`}
        ${codigosDe(p).length ? `<button class="boton contorno" data-accion="descargar-codigo" data-id="${p.id}" data-ruta="${esc(codigosDe(p)[0].ruta)}">Descargar código</button>` : `<span class="boton contorno apagado">Descargar código</span>`}
        ${botonSubirHTML(p, "boton contorno")}
      </div>
      <p class="t-pago"><span>Control de pago</span>${p.ficha?.forma_pago ? esc(p.ficha.forma_pago) : `<em>Sin definir</em>`}</p>
    </div>
  </li>`;
}
function pintarIndice() {
  const q = $("#buscar").value.trim().toLowerCase();
  const orden = (a, b) => ORDEN[a.prioridad] - ORDEN[b.prioridad] || a.nombre.localeCompare(b.nombre);
  const act = D.proyectos
    .filter((p) => p.estado !== "proxima" && p.estado !== FINALIZADO)
    .filter((p) => !q || [p.nombre, p.cliente, p.resumen, p.proximo_paso].join(" ").toLowerCase().includes(q))
    .sort(orden);
  $("#indice").innerHTML = act.map(tarjetaHTML).join("") || `<li class="vacio">Sin resultados.</li>`;
  const prox = D.proyectos.filter((p) => p.estado === "proxima").sort(orden);
  $("#indice-proximas").innerHTML = prox.map(tarjetaHTML).join("") || `<li class="vacio">No hay próximas.</li>`;
  const fin = D.proyectos.filter((p) => p.estado === FINALIZADO).sort(orden);
  $("#indice-finalizadas").innerHTML = fin.map(tarjetaHTML).join("") || `<li class="vacio">Todavía no hay finalizadas.</li>`;
}
$("#buscar").addEventListener("input", pintarIndice);

$("#nuevo-proyecto").addEventListener("submit", (e) => {
  e.preventDefault();
  const nombre = e.target.elements.nombre.value.trim();
  if (!nombre) return;
  let id = slug(nombre);
  for (let n = 2; proyecto(id); n++) id = `${slug(nombre)}-${n}`;
  e.target.elements.nombre.value = "";
  seguro(() =>
    A.crear("proyectos", { id, nombre, cliente: "", resumen: "", estado: "por-definir", prioridad: "media", responsables: [yo.id], proximo_paso: "", enlaces: [], accesos: [], ficha: {}, notas: "" })
  ).then(() => proyecto(id) && abrir(id));
});

// ---------------------------------------------------------------- panel de proyecto
function abrir(id) {
  abierto = id;
  $("#velo").hidden = false;
  $("#panel").hidden = false;
  document.body.classList.add("con-panel");
  pintarPanel(true);
}
function cerrar() {
  abierto = null;
  $("#velo").hidden = true;
  $("#panel").hidden = true;
  document.body.classList.remove("con-panel");
}
$("#velo").addEventListener("click", cerrar);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && abierto) cerrar();
  if (e.key === "Enter" && e.target.matches(".tarjeta")) abrir(e.target.dataset.abrir);
});

function pintarPanel(completo) {
  const p = proyecto(abierto);
  const P = $("#panel");
  if (!p) return cerrar();
  const enfocado = P.contains(document.activeElement) && document.activeElement.matches("input, textarea, select, [contenteditable]");

  if (completo || !enfocado) {
    // Conservar lo que estaba abierto o a medio escribir
    const abiertos = completo ? [] : $$("details", P).map((d) => d.open);
    const borrador = completo ? "" : $("#p-comentar textarea", P)?.value || "";
    const scroll = P.scrollTop;
    const av = avanceDe(p);
    const foto = portadaDe(p);
    P.innerHTML = `
    <div class="p-cab">
      <div class="p-titulo">
        <input class="p-nombre" data-campo="nombre" value="${esc(p.nombre)}" aria-label="Nombre">
        <select class="p-estado" data-campo="estado" aria-label="Estado">${Object.entries(ESTADOS).map(([k, v]) => `<option value="${k}" ${k === p.estado ? "selected" : ""}>${v}</option>`).join("")}</select>
      </div>
      <button class="cerrar" data-accion="cerrar" aria-label="Cerrar">×</button>
    </div>

    <div class="p-imagenes">
      <div class="p-img p-banner ${foto ? "" : "sin-foto"}" ${foto ? `style="background-image:url('${esc(foto)}')"` : ""}>
        <span class="p-img-rotulo">Banner${p.portada ? "" : foto ? " · captura automática" : ""}</span>
        <div class="p-img-botones">
          <label class="mini">${p.portada ? "Cambiar" : "Subir"}<input type="file" accept="image/*" data-subir="portada" hidden></label>
          ${p.portada ? `<button class="mini" data-accion="quitar-img" data-img="portada">Quitar</button>` : ""}
        </div>
      </div>
      <div class="p-img p-logo">
        ${logoDe(p) ? `<img src="${esc(logoDe(p))}" alt="">` : `<span class="suave chico">Sin logo</span>`}
        <div class="p-img-botones">
          <label class="mini">${p.logo ? "Cambiar" : "Subir"}<input type="file" accept="image/*" data-subir="logo" hidden></label>
          ${p.logo ? `<button class="mini" data-accion="quitar-img" data-img="logo">Quitar</button>` : ""}
        </div>
      </div>
    </div>

    <div class="p-avance" title="Se calcula solo con las tareas">
      <div class="progreso"><i style="width:${av.pct}%"></i></div>
      <span>${av.pct}%${av.ts ? ` · ${av.hechas} de ${av.ts} tareas` : ""}</span>
    </div>

    <label class="p-paso"><span class="rotulo">Próximo paso</span>
      <textarea data-campo="proximo_paso" rows="2" placeholder="¿Qué es lo siguiente?">${esc(p.proximo_paso)}</textarea></label>

    <section class="p-bloque"><h3 class="rotulo">Tareas</h3>
      <ul id="p-tareas" class="tareas"></ul>
      <form id="p-nueva-tarea" class="rapida chica" autocomplete="off">
        <input placeholder="Nueva tarea…  !alta  @diego" aria-label="Nueva tarea"><button>+</button>
      </form>
    </section>

    <section class="p-bloque"><h3 class="rotulo">Comentarios</h3>
      <ol id="p-comentarios" class="comentarios"></ol>
      <form id="p-comentar" class="comentar">
        <textarea rows="2" placeholder="Escribí un comentario…  (Ctrl/⌘ + Enter para enviar)" aria-label="Comentario"></textarea>
        <button>Comentar</button>
      </form>
    </section>

    ${codigoHTML(p)}

    <details class="p-bloque p-pagos"><summary class="rotulo">Pagos</summary>
      <div class="ficha">${PAGOS.map(([k, n]) => `<label>${n}<input data-ficha="${k}" value="${esc(p.ficha?.[k] || "")}" placeholder="${k === "cobro" ? "ej.: $100" : "ej.: transferencia, efectivo…"}"></label>`).join("")}</div>
      <label>Detalle de pagos<textarea data-ficha="pagos" rows="3" placeholder="Qué se cobró, cuándo, comisiones…">${esc(p.ficha?.pagos || "")}</textarea></label>
    </details>

    <details class="p-bloque"><summary class="rotulo">Más datos</summary>
      <div class="p-mas">
        <label>Descripción<textarea data-campo="resumen" rows="2">${esc(p.resumen)}</textarea></label>
        <label>Cliente<input data-campo="cliente" value="${esc(p.cliente)}"></label>
        <label>Web<input data-campo="web" type="url" value="${esc(p.web || "")}" placeholder="${esc(webDe({ ...p, web: "" }) || "https://…")}"></label>
        <label>Admin<input data-campo="admin" type="url" value="${esc(p.admin || "")}" placeholder="${esc(adminDe({ ...p, admin: "" }) || "https://…/admin")}"></label>
        <label>Banner (dirección de una imagen)<input data-campo="portada" type="url" value="${esc(p.portada || "")}" placeholder="O subilo arriba; si no, captura de la web"></label>
        <label>Logo (dirección de una imagen)<input data-campo="logo" type="url" value="${esc(p.logo || "")}" placeholder="O subilo arriba"></label>
      </div>
      <h4 class="rotulo">Otros enlaces</h4><div id="p-enlaces"></div>
      <h4 class="rotulo">Accesos <span class="suave chico">(sin contraseñas: usuario y dónde está la clave)</span></h4><div id="p-accesos"></div>
      <h4 class="rotulo">Ficha técnica</h4>
      <div class="ficha">${FICHA.map(([k, n]) => `<label>${n}<input data-ficha="${k}" value="${esc(p.ficha?.[k] || "")}"></label>`).join("")}</div>
      <label class="p-notas">Notas<textarea data-campo="notas" rows="2">${esc(p.notas)}</textarea></label>
      <div class="p-peligro">
        <button class="eliminar" data-accion="eliminar-proyecto">Eliminar proyecto</button>
        <span class="suave chico">Borra el proyecto, sus comentarios, imágenes y código. Las tareas quedan sin proyecto.</span>
      </div>
    </details>

    <p class="p-pie suave chico">Actualizado ${hace(p.actualizado)}</p>`;
    $$("details", P).forEach((d, i) => abiertos[i] && (d.open = true));
    $("#p-comentar textarea", P).value = borrador;
    if (!completo) P.scrollTop = scroll;
  }
  pintarPanelListas(p);
}

function pintarPanelListas(p) {
  const P = $("#panel");
  const ts = D.tareas.filter((t) => t.proyecto_id === p.id).sort((a, b) => a.hecha - b.hecha || ORDEN[a.prioridad] - ORDEN[b.prioridad]);
  $("#p-tareas", P).innerHTML = ts.map((t) => tareaHTML(t, false)).join("") || `<li class="vacio">Sin tareas.</li>`;

  const cs = D.comentarios.filter((c) => c.proyecto_id === p.id);
  $("#p-comentarios", P).innerHTML =
    cs
      .map(
        (c) => `<li class="${c.autor === yo.id ? "mio" : ""}">
      <span class="avatar chico">${inicial(c.autor)}</span>
      <div><div class="meta"><b>${esc(nombreDe(c.autor))}</b> · ${hace(c.creado)}
        ${c.autor === yo.id ? `<button class="t-borrar" data-accion="borrar-comentario" data-id="${c.id}" aria-label="Borrar comentario">×</button>` : ""}</div>
      <p>${esc(c.texto).replace(/\n/g, "<br>")}</p></div></li>`
      )
      .join("") || `<li class="vacio">Sin comentarios todavía.</li>`;

  const enfocado = (sel) => P.querySelector(sel)?.contains(document.activeElement);
  if (!enfocado("#p-enlaces"))
    $("#p-enlaces", P).innerHTML = `<ul class="enlaces">${(p.enlaces || [])
      .map((e, i) => `<li><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.nombre || e.url)} ↗</a><button class="t-borrar" data-accion="borrar-enlace" data-i="${i}" aria-label="Quitar">×</button></li>`)
      .join("")}</ul>
      <form id="p-nuevo-enlace" class="linea" autocomplete="off"><input name="nombre" placeholder="Nombre"><input name="url" type="url" placeholder="https://…" required><button>+</button></form>`;

  if (!enfocado("#p-accesos"))
    $("#p-accesos", P).innerHTML = `<table class="accesos"><thead><tr><th>Servicio</th><th>Usuario</th><th>Clave guardada en</th><th></th></tr></thead><tbody>${(p.accesos || [])
      .map(
        (a, i) => `<tr data-i="${i}">
        <td><input data-acceso="servicio" value="${esc(a.servicio)}" aria-label="Servicio"></td>
        <td><input data-acceso="usuario" value="${esc(a.usuario)}" aria-label="Usuario"></td>
        <td><input data-acceso="donde" value="${esc(a.donde)}" placeholder="ej.: Bitwarden › Innis" aria-label="Dónde está la clave"></td>
        <td><button class="t-borrar" data-accion="borrar-acceso" aria-label="Quitar">×</button></td></tr>`
      )
      .join("")}</tbody></table><button class="txt" data-accion="nuevo-acceso">+ Agregar acceso</button>`;
}

// Edición en el panel (se guarda al salir del campo)
$("#panel").addEventListener("change", (e) => {
  const p = proyecto(abierto);
  const el = e.target;
  if (el.dataset.subir) {
    const archivo = el.files?.[0];
    if (!archivo) return;
    if (!archivo.type.startsWith("image/")) return avisar("Tiene que ser una imagen.");
    if (archivo.size > 5 * 1024 * 1024) return avisar("La imagen pesa más de 5 MB.");
    avisar("Subiendo imagen…");
    return seguro(async () => {
      const url = await A.subirImagen(archivo, p.id, el.dataset.subir);
      await A.actualizar("proyectos", p.id, { [el.dataset.subir]: url });
      avisar("Imagen actualizada.");
    });
  }
  if (el.dataset.campo) {
    const v = el.value.trim();
    if (el.dataset.campo === "nombre" && !v) return (el.value = p.nombre);
    return seguro(() => A.actualizar("proyectos", p.id, { [el.dataset.campo]: v }));
  }
  if (el.dataset.ficha) return seguro(() => A.actualizar("proyectos", p.id, { ficha: { ...(p.ficha || {}), [el.dataset.ficha]: el.value.trim() } }));
  if (el.dataset.acceso) {
    const i = +el.closest("tr").dataset.i;
    const accesos = structuredClone(p.accesos || []);
    accesos[i][el.dataset.acceso] = el.value.trim();
    return seguro(() => A.actualizar("proyectos", p.id, { accesos }));
  }
});

$("#panel").addEventListener("submit", (e) => {
  e.preventDefault();
  const p = proyecto(abierto);
  const f = e.target;
  if (f.id === "p-nueva-tarea") {
    const i = $("input", f);
    const t = interpretar(i.value, p.id);
    if (!t.texto) return;
    i.value = "";
    return seguro(() => A.crear("tareas", t));
  }
  if (f.id === "p-comentar") {
    const ta = $("textarea", f);
    const texto = ta.value.trim();
    if (!texto) return;
    ta.value = "";
    return seguro(() => A.crear("comentarios", { proyecto_id: p.id, autor: yo.id, texto }));
  }
  if (f.id === "p-nuevo-enlace") {
    const url = f.elements.url.value.trim();
    if (!/^https?:\/\//i.test(url)) return avisar("El enlace tiene que empezar con https://");
    const enlaces = [...(p.enlaces || []), { nombre: f.elements.nombre.value.trim() || url.replace(/^https?:\/\//, ""), url }];
    f.reset();
    return seguro(() => A.actualizar("proyectos", p.id, { enlaces }));
  }
});

$("#panel").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && e.target.closest("#p-comentar")) {
    e.preventDefault();
    $("#p-comentar").requestSubmit();
  }
});

// Clicks globales: abrir proyecto, tareas, acciones del panel
document.addEventListener("click", (e) => {
  const acc = e.target.closest("[data-accion]");
  if (acc) {
    const p = proyecto(abierto);
    const tid = acc.closest("[data-tarea]")?.dataset.tarea;
    switch (acc.dataset.accion) {
      case "cerrar":
        return cerrar();
      case "alternar": {
        const t = D.tareas.find((x) => x.id === tid);
        return seguro(() => A.actualizar("tareas", tid, { hecha: !t.hecha, hecha_en: t.hecha ? null : new Date().toISOString(), hecha_por: t.hecha ? null : yo.id }));
      }
      case "borrar-tarea":
        return seguro(() => A.borrar("tareas", tid));
      case "borrar-comentario":
        return seguro(() => A.borrar("comentarios", acc.dataset.id));
      case "prio": {
        const prioridad = Object.keys(NUM_PRIO).find((k) => NUM_PRIO[k] === +acc.dataset.n);
        return seguro(() => A.actualizar("proyectos", acc.dataset.id, { prioridad }));
      }
      case "resp": {
        const r = new Set(p.responsables || []);
        r.has(acc.dataset.m) ? r.delete(acc.dataset.m) : r.add(acc.dataset.m);
        return seguro(() => A.actualizar("proyectos", p.id, { responsables: [...r] }));
      }
      case "borrar-enlace":
        return seguro(() => A.actualizar("proyectos", p.id, { enlaces: p.enlaces.filter((_, i) => i !== +acc.dataset.i) }));
      case "nuevo-acceso":
        return seguro(() => A.actualizar("proyectos", p.id, { accesos: [...(p.accesos || []), { servicio: "", usuario: "", donde: "" }] }));
      case "subir-codigo":
        selectorZip.dataset.id = acc.dataset.id;
        return selectorZip.click();
      case "descargar-codigo":
        return descargarCodigo(acc.dataset.id, acc.dataset.ruta);
      case "quitar-codigo": {
        if (!confirmado(acc, "¿Seguro?")) return;
        const { ruta } = acc.dataset;
        return seguro(async () => {
          await A.actualizar("proyectos", p.id, { ficha: { ...p.ficha, codigos: codigosDe(p).filter((c) => c.ruta !== ruta) } });
          await A.borrarCodigo([ruta]);
        });
      }
      case "quitar-img":
        return seguro(() => A.actualizar("proyectos", p.id, { [acc.dataset.img]: "" }));
      case "eliminar-proyecto": {
        if (!confirmado(acc, "¿Seguro? Tocá de nuevo para eliminar")) return;
        const id = p.id;
        const codigos = codigosDe(p).map((c) => c.ruta);
        cerrar();
        return seguro(async () => {
          await A.borrar("proyectos", id);
          await A.borrarImagenes(id).catch(() => {});
          await A.borrarCodigo(codigos).catch(() => {});
          avisar(`Proyecto eliminado: ${p.nombre}`);
        });
      }
      case "borrar-acceso":
        return seguro(() => A.actualizar("proyectos", p.id, { accesos: p.accesos.filter((_, i) => i !== +acc.closest("tr").dataset.i) }));
    }
  }
  if (e.target.closest("a, .apagado")) return;
  const ab = e.target.closest("[data-abrir]");
  if (ab) abrir(ab.dataset.abrir);
});

// Los "hace X min" se mantienen al día
setInterval(() => yo && pintar(), 60_000);
