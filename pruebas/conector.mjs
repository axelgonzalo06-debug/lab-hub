// Prueba las herramientas de código del conector con una base y un Storage simulados.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipDe, nombresDe } from "./zip.mjs";
import { conCopia } from "../scripts/copiar-codigo-al-conector.mjs";

const raiz = new URL("../", import.meta.url).pathname;
const fuente = readFileSync(raiz + "supabase/functions/labhub-mcp/index.ts", "utf8");
const ok = (c, m) => { console.log((c ? "OK   " : "FALLA") + " " + m); if (!c) process.exitCode = 1; };

ok(conCopia(fuente, readFileSync(raiz + "js/codigo.js", "utf8")) === fuente, "el conector tiene la copia al día de js/codigo.js (si no: npm run conector)");

// ---- simulación
let reloj = 0;
const tocar = () => `2026-12-28T00:00:00.${String(++reloj).padStart(6, "0")}+00:00`;
const filas = [{ id: "supia", nombre: "Supia", ficha: { cobro: "x" }, actualizado: tocar(), estado: "publicado", prioridad: "baja" }];
const archivos = new Map();
let antesDeGuardar = null; // para simular que otro toca el proyecto en el medio
const consulta = (tabla) => {
  const filtros = [];
  let cambios = null;
  let uno = false;
  const q = {
    select: () => q, order: () => q, limit: () => q,
    eq: (k, v) => (filtros.push([k, v]), q),
    update: (c) => ((cambios = c), q),
    single: () => ((uno = true), q),
    then(bien) {
      if (cambios && antesDeGuardar) { const f = antesDeGuardar; antesDeGuardar = null; f(); }
      const r = (tabla === "proyectos" ? filas : []).filter((f) => filtros.every(([k, v]) => f[k] === v));
      if (cambios) r.forEach((f) => Object.assign(f, structuredClone(cambios), { actualizado: tocar() }));
      bien({ data: structuredClone(uno ? r[0] : r), error: null });
    },
  };
  return q;
};
const storage = {
  from: () => ({
    upload: async (r, b) => (archivos.set(r, b), { data: {}, error: null }),
    download: async (r) => (archivos.has(r) ? { data: archivos.get(r), error: null } : { data: null, error: { message: "Object not found" } }),
    remove: async (rs) => (rs.forEach((r) => archivos.delete(r)), { data: [], error: null }),
    list: async (c) => ({ data: [...archivos.keys()].filter((r) => r.startsWith(c + "/")).map((r) => ({ name: r.slice(c.length + 1) })), error: null }),
    createSignedUrl: async (r) => ({ data: { signedUrl: "https://s.test/" + r }, error: null }),
    createSignedUploadUrl: async (r) => ({ data: { signedUrl: "https://s.test/subir/" + r }, error: null }),
  }),
};
const TOKEN = "t".repeat(32);
let servir;
globalThis.Deno = { env: { get: (k) => (k === "LABHUB_MCP_TOKEN" ? TOKEN : "x") }, serve: (f) => (servir = f) };
globalThis.createClient = () => ({ from: consulta, storage });
const tmp = join(mkdtempSync(join(tmpdir(), "conector-")), "index.ts");
writeFileSync(tmp, fuente.replace(/^import .*$/m, ""));
await import(tmp);

const rpc = async (method, params) =>
  (await (await servir(new Request("https://f.test/labhub-mcp?token=" + TOKEN, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }))).json()).result;
const usar = async (name, args) => {
  await new Promise((r) => setTimeout(r, 2)); // versiones con hora distinta
  const r = await rpc("tools/call", { name, arguments: { proyecto: "supia", ...args } });
  return { mal: !!r.isError, t: r.content[0].text };
};
const ultima = () => filas[0].ficha.codigos[0].ruta.split("/")[1].replace(".zip", "");
const subirZip = async (datos, version_base) => {
  const r = await usar("hub_codigo_subir", { version_base });
  if (r.mal) return r;
  const subida = r.t.match(/subida: "([^"]+)"/)[1];
  archivos.set(subida, new Blob([datos]));
  return usar("hub_codigo_confirmar", { subida, version_base, nota: "prueba" });
};

// ---- recorrido
ok((await rpc("tools/list")).tools.filter((t) => t.name.startsWith("hub_codigo")).length === 5, "5 herramientas de código");
ok((await rpc("initialize", {})).instructions.includes("SIEMPRE a hub_codigo"), "las instrucciones piden comprobar la última versión");
ok((await usar("hub_codigo")).t.includes("todavía no tiene código"), "sin código, lo dice");

const sitio = zipDe({ "s/index.html": "<h1>hola</h1>\nñandú", "s/.env": "K=1", "s/node_modules/a.js": "x", "s/foto.png": "a\0b" });
let r = await subirZip(sitio);
ok(!r.mal && r.t.includes("s/.env") && filas[0].ficha.cobro === "x", "sube el .zip, saca las claves y no toca el resto de la ficha");
ok(![...archivos.keys()].some((k) => k.startsWith("_subidas")), "no queda la subida provisoria");
const v1 = ultima();
ok((await usar("hub_codigo")).t.includes(v1), "da la última versión y su enlace");
ok((await usar("hub_resumen")).t.includes("Código, última versión: " + v1), "el resumen muestra la última versión");
ok((await subirZip(sitio)).t.includes("falta version_base"), "no deja subir sin decir de qué versión se partió");

ok((await usar("hub_codigo_leer")).t.includes("2 archivos"), "lista los archivos");
ok((await usar("hub_codigo_leer", { archivo: "s/index.html" })).t.endsWith("<h1>hola</h1>\nñandú"), "lee un archivo");
ok((await usar("hub_codigo_leer", { archivo: "s/foto.png" })).mal, "no muestra archivos que no son de texto");

const nota = "saludo nuevo";
r = await usar("hub_codigo_cambiar", { version_base: v1, nota, cambios: [{ archivo: "s/index.html", buscar: "hola", reemplazar: "$& chau" }, { archivo: "s/js/ñ.js", contenido: "let a = 1;" }] });
const v2 = ultima();
ok(!r.mal && v2 !== v1 && filas[0].ficha.codigos[0].nota === nota && r.t.includes("CREADO s/js/ñ.js"), "cambia archivos y guarda una versión nueva");
ok((await usar("hub_codigo_leer", { archivo: "s/index.html" })).t.includes("<h1>$& chau</h1>"), "el cambio quedó, tal cual");
const guardado = Buffer.from(await archivos.get(`supia/${v2}.zip`).arrayBuffer());
ok(nombresDe(guardado) === "s/index.html,s/foto.png,s/js/ñ.js", "el .zip conserva el resto");
writeFileSync(tmp + ".zip", guardado);
console.log("     .zip para revisar: " + tmp + ".zip");

r = await usar("hub_codigo_cambiar", { version_base: v1, nota, cambios: [{ archivo: "s/index.html", contenido: "piso" }] });
ok(r.mal && r.t.includes("más nueva") && r.t.includes(v2) && ultima() === v2, "no pisa una versión más nueva");
ok((await subirZip(sitio, v1)).mal && ultima() === v2, "tampoco subiendo el .zip");
for (const [archivo, m] of [["s/.env", "claves"], ["../x", "inválida"], ["s/node_modules/b.js", "no se guarda"]])
  ok((await usar("hub_codigo_cambiar", { version_base: v2, nota, cambios: [{ archivo, contenido: "x" }] })).t.includes(m), "rechaza " + archivo);
ok((await usar("hub_codigo_cambiar", { version_base: v2, nota, cambios: [{ archivo: "s/index.html", buscar: "zzz", reemplazar: "" }] })).mal && ultima() === v2, "si no encuentra el texto, no guarda nada");
ok((await usar("hub_codigo_confirmar", { subida: "supia/" + v2 + ".zip", version_base: v2, nota })).mal && archivos.has(`supia/${v2}.zip`), "confirmar solo acepta subidas provisorias");

// Otro sube justo mientras se guarda
antesDeGuardar = () => Object.assign(filas[0], { ficha: { codigos: [{ ruta: "supia/999.zip", peso: 1, subido: new Date().toISOString(), por: "diego" }, ...filas[0].ficha.codigos] }, actualizado: tocar() });
r = await usar("hub_codigo_cambiar", { version_base: v2, nota, cambios: [{ archivo: "s/index.html", contenido: "x" }] });
ok(r.mal && ultima() === "999" && [...archivos.keys()].filter((k) => k.startsWith("supia/")).length === 2, "si otro sube en el medio, gana el otro y no quedan restos");
filas[0].ficha.codigos.shift();
// Otro cambia un dato cualquiera del proyecto en el medio
antesDeGuardar = () => Object.assign(filas[0], { ficha: { ...filas[0].ficha, cobro: "nuevo" }, actualizado: tocar() });
r = await usar("hub_codigo_cambiar", { version_base: v2, nota, cambios: [{ archivo: "s/index.html", contenido: "x" }] });
ok(!r.mal && filas[0].ficha.cobro === "nuevo" && filas[0].ficha.codigos.length === 3, "si cambió otro dato en el medio, guarda igual y lo conserva");
await usar("hub_codigo_cambiar", { version_base: ultima(), nota, cambios: [{ archivo: "s/js/ñ.js", borrar: true }] });
ok(filas[0].ficha.codigos.length === 3 && !archivos.has(`supia/${v1}.zip`), "guarda las últimas 3 y borra la más vieja");
