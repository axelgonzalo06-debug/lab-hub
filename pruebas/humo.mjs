// Prueba de humo del hub en modo demo, con jsdom.
// Uso: npm install && npm test
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";

const raiz = new URL("../", import.meta.url).pathname;
const leer = (f) => readFileSync(raiz + f, "utf8");
const sinModulos = (s) =>
  s.replace(/^import .*$/gm, "").replace(/^export (const|function|async function)/gm, "$1");

// semilla se usa como "semilla.x" en almacen.js
const codigo = `
const SUPABASE_URL = "", SUPABASE_ANON_KEY = ""; // la prueba siempre corre en modo demo
const semilla = (() => { ${sinModulos(leer("js/semilla.js"))}; return { miembros, proyectos, tareas }; })();
${sinModulos(leer("js/almacen.js"))}
${sinModulos(leer("js/cambios.js"))}
${sinModulos(leer("js/codigo.js"))}
${sinModulos(leer("js/app.js"))}
`;

const html = leer("index.html").replace(/<script type="module".*<\/script>/, "").replace(/<link[^>]*>/g, "");
const dom = new JSDOM(html, { runScripts: "outside-only", url: "https://x.test/", pretendToBeVisual: true });
const w = dom.window;
{
  const vieja = (id, nombre) => ({ id, nombre, cliente: "", resumen: "", estado: "por-definir", prioridad: "media", responsables: [], proximo_paso: "", enlaces: [], accesos: [], ficha: {}, notas: "" });
  const { proyectos, miembros, tareas } = await import(raiz + "js/semilla.js");
  const ps = proyectos.filter((p) => !["supia", "marina-goyen"].includes(p.id)).concat([vieja("m-lab", "M Lab"), vieja("lea", "Web de Lea"), { ...vieja("elena", "Elena"), estado: "proxima" }, { ...vieja("hosthub", "HostHub"), estado: "proxima" }]);
  w.localStorage.setItem("labhub.demo.v2", JSON.stringify({
    miembros, proyectos: ps,
    tareas: tareas.map((t, i) => ({ ...t, id: "t" + i, hecha: false, creado: new Date().toISOString() })).concat([{ id: "tm", texto: "Tarea de M Lab", proyecto_id: "m-lab", para: "axel", prioridad: "baja", hecha: false, creado: new Date().toISOString() }]),
    comentarios: [{ id: "c1", proyecto_id: "burano", autor: "diego", texto: "hola", creado: new Date().toISOString() }, { id: "c2", proyecto_id: "burano", autor: "axel", texto: "chau", creado: new Date().toISOString() }],
  }));
}
w.structuredClone = structuredClone;
// Las imágenes del repo se "descargan" para pasarlas a la base (en la demo quedan como data URL)
w.fetch = async (u) => ({ ok: true, blob: async () => new w.Blob(["x"], { type: String(u).endsWith(".svg") ? "image/svg+xml" : "image/jpeg" }) });
w.crypto.randomUUID ||= () => Math.random().toString(36).slice(2);
const errores = [];
w.addEventListener("error", (e) => errores.push(e.message));
w.console.error = (...a) => errores.push(a.join(" "));
w.eval(codigo);

const d = w.document;
const espera = (ms = 50) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? "OK   " : "FALLA") + " " + m); if (!c) process.exitCode = 1; };

await espera();
ok(!d.querySelector("#entrada").hidden, "muestra la entrada");
ok(!d.querySelector("[data-email]") && !d.querySelector('[name="email"]'), "sin correo ni selector de persona en la entrada");
d.querySelector("#entrar-demo").click();
await espera();
ok(!d.querySelector("#app").hidden, "entra como Axel");
{
  const datos = JSON.parse(w.localStorage.getItem("labhub.demo.v2"));
  const ids = datos.proyectos.map((p) => p.id);
  ok(!ids.includes("lea") && !ids.includes("m-lab") && ids.includes("marina-goyen") && ids.includes("supia"), "cambios automáticos: sin Lea, Marina Goyen, Supia");
  ok(datos.tareas.find((t) => t.id === "tm").proyecto_id === "marina-goyen", "las tareas de M Lab pasan a Marina Goyen");
}
{
  const pendientes = JSON.parse(w.localStorage.getItem("labhub.demo.v2")).tareas.filter((t) => !t.hecha);
  const filas = [...d.querySelectorAll("#hoy-tareas .tarea")];
  ok(filas.length === pendientes.length, `se ven todas las tareas (${filas.length} de ${pendientes.length})`);
  const quienes = new Set(filas.map((li) => li.querySelector(".t-quien")?.textContent));
  ok(["Axel", "Diego", "Ambos"].every((q) => quienes.has(q)) && [...quienes].every((q) => ["Axel", "Diego", "Ambos"].includes(q)), "cada tarea dice Axel, Diego o Ambos: " + [...quienes].join(", "));
  ok(filas.every((li) => li.lastElementChild.previousElementSibling.classList.contains("t-quien")), "el responsable va al final de la fila");
  ok(!d.querySelector("#filtros"), "sin el cambio Mías / Del otro");
}

d.querySelector("#rapida-texto").value = "Llamar a Lea #lea !alta @diego";
d.querySelector("#rapida").dispatchEvent(new w.Event("submit", { cancelable: true }));
await espera();
const nueva = [...d.querySelectorAll("#hoy-tareas .tarea")].find((li) => li.textContent.includes("Llamar a Lea"));
ok(nueva && nueva.textContent.includes("#lea") && nueva.classList.contains("p-alta"), "alta rápida interpreta #proyecto !alta");
ok(nueva && nueva.querySelector(".t-quien").textContent === "Diego", "asigna @diego");

nueva.querySelector('[data-accion="alternar"]').click();
await espera();
ok(d.querySelectorAll("#hoy-hechas .tarea").length === 1, "marcar como hecha");
ok(d.querySelector("#feed").textContent.includes("completó"), "movimiento muestra lo completado");

location: {
  d.querySelector('[data-vista="proyectos"]').click();
}
ok(d.querySelectorAll("#indice .tarjeta").length === 4, "4 tarjetas en desarrollo: " + d.querySelectorAll("#indice .tarjeta").length);
ok([...d.querySelectorAll("#indice-proximas .tarjeta")].map((t) => t.dataset.abrir).join() === "historia-clinica", "Próximas: solo Historia clínica (se sacaron Elena y HostHub)");
ok(d.querySelector("#indice-finalizadas [data-abrir=burano]"), "Burano en Finalizadas");
d.querySelector('[data-vista="finalizadas"]').click();
await espera();
ok(!d.querySelector("#v-finalizadas").hidden && d.querySelector("#v-proyectos").hidden, "solapa Finalizadas");
ok(d.querySelector(".tarjeta[data-abrir=burano] .t-pago").textContent.includes("Sin cargo"), "forma de pago al pie de la tarjeta de Burano");
ok(d.querySelector(".tarjeta[data-abrir=historia-clinica] .t-pago").textContent.includes("Sin definir"), "forma de pago en todas las tarjetas");
ok(d.querySelector(".tarjeta[data-abrir=burano] .t-pago span").textContent === "Control de pago", "la tarjeta dice Control de pago");

const tb = d.querySelector('.tarjeta[data-abrir="burano"]');
ok(tb.querySelector(".boton.solido").getAttribute("href") === "https://burano-web.vercel.app", "Visitar web sale de los enlaces");
ok(tb.querySelector(".boton.contorno").getAttribute("href") === "https://burano-web.vercel.app/admin", "Ver admin sale de los enlaces");
ok(tb.querySelector('.t-prio [aria-pressed="true"]').textContent === "1", "prioridad alta = 1");
ok(tb.querySelector(".progreso i").style.width === "100%", "finalizado = 100%");
ok(tb.querySelector(".portada").style.backgroundImage.includes("data:image/jpeg"), "banner de Burano pasado a la base");
ok(tb.querySelector(".portada .logo").src.startsWith("data:image"), "logo de Burano pasado a la base");
ok(d.querySelector('#indice [data-abrir="radar"] .portada').style.backgroundImage.includes("data:image/jpeg"), "Radar con portada de su sitio");
ok([...d.querySelectorAll("#indice .portada")].every((x) => x.style.backgroundImage), "todos los proyectos en desarrollo tienen imagen");
tb.querySelector('.t-prio [data-n="2"]').click();
await espera();
ok(d.querySelector('.tarjeta[data-abrir="burano"] .t-prio [aria-pressed="true"]').textContent === "2", "cambia prioridad desde la tarjeta");
ok(d.querySelector("#panel").hidden, "tocar la prioridad no abre el panel");
d.querySelector('.tarjeta[data-abrir="burano"] .t-desc').click();
await espera();
const P = d.querySelector("#panel");
ok(!P.hidden && P.querySelector(".p-nombre").value === "Burano", "abre el panel de Burano");
ok(P.querySelectorAll("#p-comentarios li").length === 2, "2 comentarios de ejemplo");
ok(P.querySelector(".p-pagos summary").textContent === "Pagos" && P.querySelector('.p-pagos [data-ficha="pagos"]').value.includes("$30 a Axel"), "solapa Pagos con el detalle de Burano");
{
  const fp = P.querySelector('.p-pagos [data-ficha="forma_pago"]');
  fp.value = "Transferencia";
  fp.dispatchEvent(new w.Event("change", { bubbles: true }));
  await espera();
  ok(d.querySelector(".tarjeta[data-abrir=burano] .t-pago").textContent.includes("Transferencia"), "editar forma de pago se ve en la tarjeta");
}

P.querySelector("#p-comentar textarea").value = "Probando comentario";
P.querySelector("#p-comentar").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true }));
await espera();
ok(P.querySelectorAll("#p-comentarios li").length === 3, "agrega comentario");

const sel = P.querySelector('[data-campo="estado"]');
sel.value = "publicado";
sel.dispatchEvent(new w.Event("change", { bubbles: true }));
await espera();
ok(d.querySelector('.tarjeta[data-abrir="burano"] .t-estado .etiqueta').textContent === "Finalizado", "cambia estado y se ve en el índice");

P.querySelector("details:nth-of-type(1)").open = true;
P.querySelector('[data-accion="nuevo-acceso"]').click();
await espera();
ok(P.querySelectorAll(".accesos tbody tr").length === 6, "agrega fila de acceso");
ok(P.querySelector("details").open, "el desplegable sigue abierto tras refrescar");

const sel2 = P.querySelector('[data-campo="estado"]');
sel2.value = "revision";
sel2.dispatchEvent(new w.Event("change", { bubbles: true }));
await espera();
P.querySelector('#p-tareas [data-accion="alternar"]').click();
await espera();
ok(d.querySelector('.tarjeta[data-abrir="burano"] .progreso i').style.width === "95%", "con todas las tareas hechas queda en 95% hasta publicar");
ok(P.querySelector(".p-avance span").textContent.includes("1 de 1"), "el panel muestra el avance de tareas");

{
  const input = P.querySelector('[data-subir="logo"]');
  const archivo = new w.File(["y"], "logo.png", { type: "image/png" });
  Object.defineProperty(input, "files", { value: [archivo] });
  input.dispatchEvent(new w.Event("change", { bubbles: true }));
  await espera(150);
  const g = JSON.parse(w.localStorage.getItem("labhub.demo.v2")).proyectos.find((x) => x.id === "burano");
  ok(g.logo.startsWith("data:image/png"), "subir logo desde el panel");
  P.querySelector('[data-accion="quitar-img"][data-img="portada"]').click();
  await espera();
  ok(!JSON.parse(w.localStorage.getItem("labhub.demo.v2")).proyectos.find((x) => x.id === "burano").portada, "quitar banner");
  const el = () => P.querySelector('[data-accion="eliminar-proyecto"]');
  el().click();
  ok(el().textContent.includes("Seguro"), "eliminar pide confirmación");
  el().click();
  await espera();
  ok(!JSON.parse(w.localStorage.getItem("labhub.demo.v2")).proyectos.some((x) => x.id === "burano"), "eliminar proyecto");
  ok(P.hidden && !d.querySelector('.tarjeta[data-abrir="burano"]'), "desaparece de la grilla");
}

// Código del sitio: subir, descargar, versiones y quitar
{
  const { zipDe, nombresDe } = await import("./zip.mjs");
  const { limpiarZip } = await import(raiz + "js/codigo.js");
  const datos = zipDe({ "sitio/": "", "sitio/index.html": "<h1>hola</h1>", "sitio/.env": "CLAVE=1", "sitio/.env.example": "CLAVE=", "sitio/node_modules/x/i.js": "x", "sitio/js/app.js": "let a" });
  const limpio = await limpiarZip(new Blob([datos]));
  ok(limpio.claves.join() === "sitio/.env" && limpio.cantidad === 3, "el .zip queda sin claves ni node_modules");
  ok(nombresDe(new Uint8Array(await limpio.archivo.arrayBuffer())) === "sitio/,sitio/index.html,sitio/.env.example,sitio/js/app.js", "el .zip rearmado conserva el resto");
  ok(await limpiarZip(new Blob(["no es un zip, pero tiene largo suficiente"])).then(() => false, (e) => e.message.includes("no se pudo leer")), "rechaza lo que no es .zip");

  // jsdom no trae Blob.arrayBuffer ni createObjectURL
  const leerBlob = (b) => new Promise((r) => { const f = new w.FileReader(); f.onload = () => r(f.result); f.readAsArrayBuffer(b); });
  w.Blob.prototype.arrayBuffer ||= function () { return leerBlob(this); };
  w.TextDecoder ||= TextDecoder;
  let bajado = null;
  w.URL.createObjectURL = () => "blob:prueba";
  w.HTMLAnchorElement.prototype.click = function () { bajado = this.download; };
  const radar = () => JSON.parse(w.localStorage.getItem("labhub.demo.v2")).proyectos.find((x) => x.id === "radar");
  const tarjeta = () => d.querySelector('#indice [data-abrir="radar"]');
  ok(tarjeta().querySelector(".t-botones .apagado:nth-child(3)"), "sin código, el botón queda apagado");
  tarjeta().querySelector(".t-desc").click();
  await espera();
  const subir = async (nombre) => {
    tarjeta().querySelector('[data-accion="subir-codigo"]').click();
    const input = d.querySelector("#selector-zip");
    Object.defineProperty(input, "files", { value: [new w.File([w.Uint8Array.from(datos)], nombre)], configurable: true });
    input.dispatchEvent(new w.Event("change", { bubbles: true }));
    await espera(150);
  };
  const boton = () => tarjeta().querySelector('[data-accion="subir-codigo"]').textContent;
  ok(boton() === "Subir código", "sin código, la tarjeta ofrece subirlo");
  await subir("sitio.rar");
  ok(!radar().ficha.codigos, "solo acepta .zip");
  const cobro = radar().ficha.cobro;
  await subir("sitio.zip");
  ok(radar().ficha.codigos?.length === 1 && radar().ficha.cobro === cobro, "sube el código sin tocar el resto de la ficha");
  ok(boton() === "Reemplazar código", "con código, la tarjeta ofrece reemplazarlo");
  ok(P.querySelector(".p-codigo").textContent.includes("Se sacó: sitio/.env"), "el panel dice qué se sacó");
  tarjeta().querySelector('[data-accion="descargar-codigo"]').click();
  await espera();
  ok(/^radar-codigo-\d{4}-\d\d-\d\d\.zip$/.test(bajado), "descarga desde la tarjeta: " + bajado);
  for (let i = 0; i < 3; i++) await subir("sitio.zip");
  ok(radar().ficha.codigos.length === 3, "guarda las últimas 3 versiones");
  const quitar = () => P.querySelector('[data-accion="quitar-codigo"]');
  quitar().click();
  ok(radar().ficha.codigos.length === 3 && quitar().textContent === "¿Seguro?", "quitar pide confirmación");
  quitar().click();
  await espera();
  ok(radar().ficha.codigos.length === 2, "quita una versión");
}

d.querySelector("#nuevo-proyecto input").value = "Café Tostado";
d.querySelector("#nuevo-proyecto").dispatchEvent(new w.Event("submit", { cancelable: true }));
await espera();
ok(P.querySelector(".p-nombre").value === "Café Tostado", "crea proyecto y lo abre (id cafe-tostado)");

// persistencia
const guardado = JSON.parse(w.localStorage.getItem("labhub.demo.v2"));
ok(guardado.proyectos.some((p) => p.id === "cafe-tostado") && guardado.comentarios.length === 3, "queda guardado");

ok(errores.length === 0, "sin errores: " + errores.join(" | "));
process.exit();
