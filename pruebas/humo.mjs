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
${sinModulos(leer("js/config.js"))}
const semilla = (() => { ${sinModulos(leer("js/semilla.js"))}; return { miembros, proyectos, tareas }; })();
${sinModulos(leer("js/almacen.js"))}
${sinModulos(leer("js/app.js"))}
`;

const html = leer("index.html").replace(/<script type="module".*<\/script>/, "").replace(/<link[^>]*>/g, "");
const dom = new JSDOM(html, { runScripts: "outside-only", url: "https://x.test/", pretendToBeVisual: true });
const w = dom.window;
w.structuredClone = structuredClone;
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
d.querySelector('[data-email="axel@demo"]').click();
await espera();
ok(!d.querySelector("#app").hidden, "entra como Axel");
ok(d.querySelectorAll("#hoy-tareas .tarea").length === 3, "3 tareas mías+compartidas: " + d.querySelectorAll("#hoy-tareas .tarea").length);

d.querySelector("#rapida-texto").value = "Llamar a Lea #lea !alta @diego";
d.querySelector("#rapida").dispatchEvent(new w.Event("submit", { cancelable: true }));
await espera();
d.querySelector('[data-f="todas"]').click();
const nueva = [...d.querySelectorAll("#hoy-tareas .tarea")].find((li) => li.textContent.includes("Llamar a Lea"));
ok(nueva && nueva.textContent.includes("#lea") && nueva.classList.contains("p-alta"), "alta rápida interpreta #proyecto !alta");
ok(nueva && nueva.querySelector(".avatar").textContent === "D", "asigna @diego");

nueva.querySelector('[data-accion="alternar"]').click();
await espera();
ok(d.querySelectorAll("#hoy-hechas .tarea").length === 1, "marcar como hecha");
ok(d.querySelector("#feed").textContent.includes("completó"), "movimiento muestra lo completado");

location: {
  d.querySelector('[data-vista="proyectos"]').click();
}
ok(d.querySelectorAll("#indice .tarjeta").length === 5, "5 tarjetas activas: " + d.querySelectorAll("#indice .tarjeta").length);
ok(d.querySelectorAll("#indice-proximas .tarjeta").length === 2, "2 próximas");

const tb = d.querySelector('#indice [data-abrir="burano"]');
ok(tb.querySelector(".boton.solido").getAttribute("href") === "https://burano-web.vercel.app", "Visitar web sale de los enlaces");
ok(tb.querySelector(".boton.contorno").getAttribute("href") === "https://burano-web.vercel.app/admin", "Ver admin sale de los enlaces");
ok(tb.querySelector('.t-prio [aria-pressed="true"]').textContent === "1", "prioridad alta = 1");
ok(tb.querySelector(".progreso i").style.width === "85%", "progreso según estado (revisión = 85%)");
tb.querySelector('.t-prio [data-n="2"]').click();
await espera();
ok(d.querySelector('#indice [data-abrir="burano"] .t-prio [aria-pressed="true"]').textContent === "2", "cambia prioridad desde la tarjeta");
ok(d.querySelector("#panel").hidden, "tocar la prioridad no abre el panel");
d.querySelector('#indice [data-abrir="burano"] .t-desc').click();
await espera();
const P = d.querySelector("#panel");
ok(!P.hidden && P.querySelector(".p-nombre").value === "Burano", "abre el panel de Burano");
ok(P.querySelectorAll("#p-comentarios li").length === 2, "2 comentarios de ejemplo");

P.querySelector("#p-comentar textarea").value = "Probando comentario";
P.querySelector("#p-comentar").dispatchEvent(new w.Event("submit", { cancelable: true, bubbles: true }));
await espera();
ok(P.querySelectorAll("#p-comentarios li").length === 3, "agrega comentario");

const sel = P.querySelector('[data-campo="estado"]');
sel.value = "publicado";
sel.dispatchEvent(new w.Event("change", { bubbles: true }));
await espera();
ok(d.querySelector('#indice [data-abrir="burano"] .t-estado b').textContent === "Publicado", "cambia estado y se ve en el índice");

P.querySelector("details:nth-of-type(1)").open = true;
P.querySelector('[data-accion="nuevo-acceso"]').click();
await espera();
ok(P.querySelectorAll(".accesos tbody tr").length === 6, "agrega fila de acceso");
ok(P.querySelector("details").open, "el desplegable sigue abierto tras refrescar");

const rango = P.querySelector('[data-campo="progreso"]');
rango.value = "40";
rango.dispatchEvent(new w.Event("change", { bubbles: true }));
await espera();
ok(d.querySelector('#indice [data-abrir="burano"] .progreso i').style.width === "40%", "progreso manual desde el panel");

d.querySelector("#nuevo-proyecto input").value = "Café Tostado";
d.querySelector("#nuevo-proyecto").dispatchEvent(new w.Event("submit", { cancelable: true }));
await espera();
ok(P.querySelector(".p-nombre").value === "Café Tostado", "crea proyecto y lo abre (id cafe-tostado)");

// persistencia
const guardado = JSON.parse(w.localStorage.getItem("labhub.demo.v2"));
ok(guardado.proyectos.some((p) => p.id === "cafe-tostado") && guardado.comentarios.length === 3, "queda guardado");

ok(errores.length === 0, "sin errores: " + errores.join(" | "));
process.exit();
