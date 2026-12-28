// @ts-nocheck: lleva una copia de js/codigo.js, que no tiene tipos
// LAB HUB · conector MCP para Claude
// Función de Supabase (Edge Function) que deja a Claude leer y actualizar el hub:
// crear y cerrar tareas, comentar y cambiar el estado de los proyectos.
//
// Seguridad:
// - Usa la service_role que Supabase le da sola a la función (variable SUPABASE_SERVICE_ROLE_KEY).
//   Nunca está en el repo ni en el navegador.
// - Solo responde a quien traiga el token propio LABHUB_MCP_TOKEN (secreto de la función),
//   en la URL (?token=... o /labhub-mcp/TOKEN) o como "Authorization: Bearer ...".
// - Nunca responde 401 (eso hace que claude.ai intente OAuth y falle).
// - Lo que hace Claude queda firmado como "claude" (autor, creado_por, hecha_por).
//
// Protocolo: MCP por HTTP ("streamable HTTP"), sin estado, respuestas JSON.

import { createClient } from "npm:@supabase/supabase-js@2";

const AUTOR = "claude";
const VERSIONES = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const ESTADOS = ["en-curso", "revision", "publicado", "pausado", "por-definir", "proxima"];
const PRIOS = ["alta", "media", "baja"];

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

// ------------------------------------------------------------------ utilidades
const normal = (t: unknown) =>
  String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const slug = (t: string) => normal(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

function igual(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

class ErrorUsuario extends Error {}

async function miembros() {
  const { data, error } = await db.from("miembros").select("id, nombre");
  if (error) throw error;
  return data as { id: string; nombre: string }[];
}

async function proyectos() {
  const { data, error } = await db
    .from("proyectos")
    .select("id, nombre, cliente, estado, prioridad, responsables, proximo_paso, web, ficha")
    .order("nombre");
  if (error) throw error;
  return data as Record<string, any>[];
}

// Acepta id ("radar") o nombre ("Radar de Opinión", "radar de opinion", "radar")
async function resolverProyecto(ref: unknown) {
  const q = normal(ref);
  if (!q) return null;
  const ps = await proyectos();
  const p =
    ps.find((p) => p.id === q) ||
    ps.find((p) => normal(p.nombre) === q) ||
    ps.find((p) => normal(p.nombre).includes(q) || q.includes(normal(p.nombre)) || p.id.includes(q));
  if (!p) throw new ErrorUsuario(`No encontré el proyecto "${ref}". Proyectos: ${ps.map((p) => `${p.nombre} (${p.id})`).join(", ")}`);
  return p;
}

async function resolverPara(ref: unknown) {
  const q = normal(ref);
  if (!q || q === "ambos") return "ambos";
  const ms = await miembros();
  const m = ms.find((m) => m.id === q || normal(m.nombre) === q);
  if (!m) throw new ErrorUsuario(`"${ref}" no es miembro. Opciones: ambos, ${ms.map((m) => m.id).join(", ")}`);
  return m.id;
}

function prio(v: unknown, def = "media") {
  if (v == null || v === "") return def;
  const p = normal(v);
  if (!PRIOS.includes(p)) throw new ErrorUsuario(`Prioridad inválida "${v}". Usá alta, media o baja.`);
  return p;
}

async function buscarTarea(args: Record<string, any>) {
  if (args.id) {
    const { data, error } = await db.from("tareas").select("*").eq("id", args.id).maybeSingle();
    if (error) throw error;
    if (!data) throw new ErrorUsuario(`No existe la tarea ${args.id}.`);
    return data;
  }
  const q = normal(args.texto);
  if (!q) throw new ErrorUsuario("Pasá el id de la tarea (o su texto).");
  let consulta = db.from("tareas").select("*").order("creado", { ascending: false }).limit(500);
  if (args.proyecto) consulta = consulta.eq("proyecto_id", (await resolverProyecto(args.proyecto))!.id);
  const { data, error } = await consulta;
  if (error) throw error;
  const hallados = (data ?? []).filter((t: any) => normal(t.texto).includes(q));
  const abiertas = hallados.filter((t: any) => !t.hecha);
  const lista = abiertas.length ? abiertas : hallados;
  if (!lista.length) throw new ErrorUsuario(`No encontré una tarea con "${args.texto}".`);
  if (lista.length > 1) {
    throw new ErrorUsuario(
      `Hay ${lista.length} tareas que coinciden; pasá el id:\n` + lista.slice(0, 10).map((t: any) => `- ${t.id} · ${t.texto}`).join("\n"),
    );
  }
  return lista[0];
}

const linea = (t: any) =>
  `- [${t.hecha ? "x" : " "}] ${t.texto} · ${t.prioridad} · para ${t.para}${t.proyecto_id ? ` · #${t.proyecto_id}` : ""} · id ${t.id}`;

// ---------------------------------------------------------------- código de los sitios
// >>> copia de js/codigo.js (la actualiza `npm run conector`; no editar acá)
const ZIP_MAX_ENTRADA = 300 * 1024 * 1024; // antes de limpiar
const ZIP_MAX_SUBIDA = 50 * 1024 * 1024; // tope por archivo del plan gratis de Supabase

const CARPETAS_RELLENO = new Set(["node_modules", ".git", ".next", ".vercel", ".turbo", "__MACOSX"]);
const esRelleno = (ruta) => ruta.split(/[/\\]/).some((x) => CARPETAS_RELLENO.has(x) || x === ".DS_Store");

function esClave(ruta) {
  const n = ruta.split(/[/\\]/).pop().toLowerCase();
  if (/^\.env.*\.(example|sample|template|ejemplo)$/.test(n)) return false; // plantillas sin valores
  return (
    /^\.env($|[.\-_])/.test(n) ||
    [".envrc", ".dev.vars", "credentials.json"].includes(n) ||
    /^id_(rsa|dsa|ecdsa|ed25519)$/.test(n) ||
    /\.(pem|key|p12|pfx|jks|keystore)$/.test(n) ||
    /service[-_]?account.*\.json$/.test(n)
  );
}

const zipRoto = () => new Error("no se pudo leer el .zip. Volvé a comprimir la carpeta y probá de nuevo.");

// Lee el índice: [{ ruta, carpeta, ficha (su renglón del índice), parte (sus bytes en el .zip) }]
function leerZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Fin del índice: está al final, a lo sumo seguido de un comentario
  let fin = bytes.length - 22;
  const tope = Math.max(0, fin - 0xffff);
  while (fin >= tope && v.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < tope) throw zipRoto();
  const total = v.getUint16(fin + 10, true);
  const indice = v.getUint32(fin + 16, true);
  if (total === 0xffff || indice === 0xffffffff) throw new Error("el .zip tiene demasiados archivos. Sacale la carpeta node_modules y probá de nuevo.");

  const entradas = [];
  for (let i = 0, pos = indice; i < total; i++) {
    if (pos + 46 > fin || v.getUint32(pos, true) !== 0x02014b50) throw zipRoto();
    const nombre = v.getUint16(pos + 28, true);
    const largo = 46 + nombre + v.getUint16(pos + 30, true) + v.getUint16(pos + 32, true);
    const desde = v.getUint32(pos + 42, true);
    if (pos + largo > fin || desde + 30 > indice || v.getUint32(desde, true) !== 0x04034b50) throw zipRoto();
    const ruta = new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + nombre));
    entradas.push({ ruta, desde, carpeta: /[/\\]$/.test(ruta), ficha: bytes.slice(pos, pos + largo) });
    pos += largo;
  }
  // Cada archivo ocupa desde su comienzo hasta el del siguiente
  entradas.sort((a, b) => a.desde - b.desde);
  entradas.forEach((e, i) => (e.parte = bytes.subarray(e.desde, entradas[i + 1]?.desde ?? indice)));
  return entradas;
}

// Arma un .zip con esas entradas, tal como están comprimidas
function armarZip(entradas) {
  let largoDatos = 0;
  let largoIndice = 0;
  for (const e of entradas) {
    new DataView(e.ficha.buffer).setUint32(42, largoDatos, true);
    largoDatos += e.parte.length;
    largoIndice += e.ficha.length;
  }
  const cierre = new Uint8Array(22);
  const c = new DataView(cierre.buffer);
  c.setUint32(0, 0x06054b50, true);
  c.setUint16(8, entradas.length, true);
  c.setUint16(10, entradas.length, true);
  c.setUint32(12, largoIndice, true);
  c.setUint32(16, largoDatos, true);
  const archivo = new Blob([...entradas.map((e) => e.parte), ...entradas.map((e) => e.ficha), cierre], { type: "application/zip" });
  if (archivo.size > ZIP_MAX_SUBIDA) throw new Error(`el código pesa ${pesoDe(archivo.size)} y el máximo es 50 MB. Sacale videos o imágenes pesadas.`);
  return archivo;
}

// Devuelve { archivo: Blob, claves: [rutas sacadas], cantidad: archivos que quedaron }
async function limpiarZip(original) {
  if (original.size > ZIP_MAX_ENTRADA) throw new Error("el .zip es muy pesado. Sacale la carpeta node_modules y probá de nuevo.");
  const utiles = leerZip(new Uint8Array(await original.arrayBuffer())).filter((e) => !esRelleno(e.ruta));
  const claves = utiles.filter((e) => !e.carpeta && esClave(e.ruta)).map((e) => e.ruta);
  const quedan = utiles.filter((e) => e.carpeta || !esClave(e.ruta));
  const cantidad = quedan.filter((e) => !e.carpeta).length;
  if (!cantidad) throw new Error("el .zip no tiene archivos de código.");
  return { archivo: armarZip(quedan), claves, cantidad };
}

function pesoDe(b) {
  return b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}
// <<< fin de la copia

// Las versiones están en ficha.codigos, de la más nueva a la más vieja:
// [{ ruta: "<proyecto>/<versión>.zip", peso, subido, por, claves, nota }]. Los .zip, en el espacio privado "codigos".
const VERSIONES_CODIGO = 3;
const LIMITE_LECTURA = 60_000; // caracteres por llamada
type Version = { ruta: string; peso: number; subido: string; por: string; claves?: string[]; nota?: string };

const versiones = (p: any): Version[] => p?.ficha?.codigos ?? [];
const idVersion = (c?: Version) => (c ? c.ruta.split("/").pop()!.replace(/\.zip$/, "") : "");
const lineaVersion = (c: Version) =>
  `${idVersion(c)} · ${new Date(c.subido).toLocaleString("es-UY", { timeZone: "America/Montevideo", dateStyle: "short", timeStyle: "short" })} · ` +
  `la subió ${c.por} · ${pesoDe(c.peso)}${c.nota ? ` · ${c.nota}` : ""}`;

const espacio = () => db.storage.from("codigos");
function sinEspacio(error: any): never {
  if (/bucket not found|related resource does not exist/i.test(error?.message ?? "")) {
    throw new ErrorUsuario("Falta un paso en Supabase: el usuario tiene que correr supabase/codigo.sql en el SQL Editor.");
  }
  throw error;
}
// Los errores del .zip los tiene que ver Claude tal cual
async function conZip<T>(fn: () => T | Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw e instanceof ErrorUsuario ? e : new ErrorUsuario(`Problema con el .zip: ${(e as any)?.message ?? e}`);
  }
}

async function bajarZip(ruta: string) {
  const { data, error } = await espacio().download(ruta);
  if (error) sinEspacio(error);
  return data as Blob;
}

function elegirVersion(p: any, pedida: unknown): Version {
  const cs = versiones(p);
  if (!cs.length) throw new ErrorUsuario(`${p.nombre} todavía no tiene código cargado. Subilo con hub_codigo_subir.`);
  if (!pedida) return cs[0];
  const c = cs.find((c) => idVersion(c) === String(pedida));
  if (!c) throw new ErrorUsuario(`No existe la versión ${pedida}. Guardadas:\n${cs.map(lineaVersion).join("\n")}`);
  return c;
}

// Solo se puede guardar partiendo de la última versión: así nadie pisa lo que subió el otro
function comprobarBase(p: any, base: unknown) {
  const ultima = versiones(p)[0];
  if (idVersion(ultima) === String(base ?? "")) return;
  if (!ultima) throw new ErrorUsuario(`${p.nombre} no tiene código cargado: no pases version_base.`);
  throw new ErrorUsuario(
    `NO se guardó: ${base ? `trabajaste sobre la versión ${base}, pero hay una más nueva` : "ya hay código cargado y falta version_base"}.\n` +
      `Última: ${lineaVersion(ultima)}\nBajá la última, volvé a aplicar tus cambios encima y guardá con version_base: "${idVersion(ultima)}".`,
  );
}

async function guardarVersion(id: string, archivo: Blob, base: unknown, claves: string[], nota: unknown) {
  const leer = async () => {
    const { data, error } = await db.from("proyectos").select("id, nombre, ficha, actualizado").eq("id", id).single();
    if (error) throw error;
    comprobarBase(data, base);
    return data as any;
  };
  let p = await leer();
  const ahora = new Date();
  const ruta = `${id}/${ahora.getTime()}.zip`;
  const { error } = await espacio().upload(ruta, archivo, { contentType: "application/zip" });
  if (error) sinEspacio(error);
  const nueva: Version = { ruta, peso: archivo.size, subido: ahora.toISOString(), por: AUTOR, claves, nota: String(nota ?? "").trim().slice(0, 200) };
  try {
    for (let intento = 0; intento < 4; intento++) {
      const todas = [nueva, ...versiones(p)];
      // Solo guarda si nadie tocó el proyecto desde que se leyó; si no, vuelve a comprobar
      const { data, error } = await db.from("proyectos")
        .update({ ficha: { ...(p.ficha ?? {}), codigos: todas.slice(0, VERSIONES_CODIGO) } })
        .eq("id", id).eq("actualizado", p.actualizado).select("id");
      if (error) throw error;
      if (data?.length) {
        const viejas = todas.slice(VERSIONES_CODIGO).map((c) => c.ruta);
        if (viejas.length) await espacio().remove(viejas);
        return `Código de ${p.nombre} guardado. Versión nueva: ${lineaVersion(nueva)}.` +
          (claves.length ? `\nSe sacaron archivos con claves: ${claves.join(", ")}.` : "") +
          "\nEsto NO publica el sitio: si hace falta, creá la tarea de publicarlo.";
      }
      p = await leer();
    }
    throw new ErrorUsuario("NO se guardó: el proyecto está cambiando justo ahora. Probá de nuevo.");
  } catch (e) {
    await espacio().remove([ruta]);
    throw e;
  }
}

// Contenido de un archivo del .zip
async function contenidoDe(e: any): Promise<Uint8Array> {
  const f = new DataView(e.ficha.buffer, e.ficha.byteOffset);
  const l = new DataView(e.parte.buffer, e.parte.byteOffset, e.parte.byteLength);
  const inicio = 30 + l.getUint16(26, true) + l.getUint16(28, true);
  const datos = e.parte.subarray(inicio, inicio + f.getUint32(20, true));
  const metodo = f.getUint16(10, true);
  if (f.getUint16(8, true) & 1 || (metodo !== 0 && metodo !== 8)) throw new ErrorUsuario(`No se puede leer ${e.ruta} (cifrado o con otra compresión).`);
  if (!metodo) return datos;
  return new Uint8Array(await new Response(new Blob([datos]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
}
async function textoDe(e: any): Promise<string> {
  if (new DataView(e.ficha.buffer, e.ficha.byteOffset).getUint32(24, true) > 5_000_000) throw new ErrorUsuario(`${e.ruta} es muy grande para leerlo acá: usá el enlace de hub_codigo.`);
  try {
    const t = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(await contenidoDe(e));
    if (!t.includes("\0")) return t;
  } catch (x) {
    if (x instanceof ErrorUsuario) throw x;
  }
  throw new ErrorUsuario(`${e.ruta} no es un archivo de texto: usá el enlace de hub_codigo.`);
}

function crc32(b: Uint8Array) {
  let c = ~0;
  for (const x of b) {
    c ^= x;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return ~c >>> 0;
}
// Entrada nueva para el .zip, con la forma que devuelve leerZip
async function entradaNueva(ruta: string, texto: string) {
  const n = new TextEncoder().encode(ruta);
  const t = new TextEncoder().encode(texto);
  const d = new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
  const hoy = new Date();
  const ficha = new Uint8Array(46 + n.length);
  const f = new DataView(ficha.buffer);
  f.setUint32(0, 0x02014b50, true);
  f.setUint16(4, 0x0314, true); // hecho en Unix
  f.setUint16(6, 20, true);
  f.setUint16(8, 0x0800, true); // nombre en UTF-8
  f.setUint16(10, 8, true);
  f.setUint16(14, ((hoy.getUTCFullYear() - 1980) << 9) | ((hoy.getUTCMonth() + 1) << 5) | hoy.getUTCDate(), true);
  f.setUint32(16, crc32(t), true);
  f.setUint32(20, d.length, true);
  f.setUint32(24, t.length, true);
  f.setUint16(28, n.length, true);
  f.setUint32(38, (0o100644 << 16) >>> 0, true);
  ficha.set(n, 46);
  const parte = new Uint8Array(30 + n.length + d.length);
  new DataView(parte.buffer).setUint32(0, 0x04034b50, true);
  parte.set(ficha.subarray(6, 32), 4); // los mismos datos, sin "hecho en"
  parte.set(n, 30);
  parte.set(d, 30 + n.length);
  return { ruta, desde: 0, carpeta: false, ficha, parte };
}

function rutaValida(r: unknown) {
  const ruta = String(r ?? "");
  if (!ruta || /^[/\\]|\\|[/\\]$|\0/.test(ruta) || ruta.split("/").some((x) => x === ".." || x === "." || !x)) throw new ErrorUsuario(`Ruta inválida: "${ruta}".`);
  if (esClave(ruta)) throw new ErrorUsuario(`${ruta} es un archivo de claves: no se guarda en el hub.`);
  if (esRelleno(ruta)) throw new ErrorUsuario(`${ruta} está en una carpeta que no se guarda en el hub.`);
  return ruta;
}

const PARAM_PROYECTO = { type: "string", description: "Id o nombre del proyecto." };
const PARAM_BASE = { type: "string", description: "La versión de la que partiste (la da hub_codigo). Obligatoria si ya hay código; si no es la última, no se guarda." };
const PARAM_NOTA = { type: "string", description: "Qué cambió, en una frase corta. Se ve en el hub." };

// ---------------------------------------------------------------- herramientas
const herramientas: Record<string, { def: any; correr: (a: any) => Promise<string> }> = {
  hub_resumen: {
    def: {
      description:
        "Muestra el estado del Lab Hub: cada proyecto con estado, prioridad, próximo paso y tareas abiertas. Usalo al empezar a trabajar en un proyecto para ver qué hay pendiente.",
      inputSchema: { type: "object", properties: {} },
      annotations: { title: "Resumen del Lab Hub", readOnlyHint: true },
    },
    async correr() {
      const [ps, { data: ts, error }] = await Promise.all([
        proyectos(),
        db.from("tareas").select("*").eq("hecha", false).order("creado"),
      ]);
      if (error) throw error;
      const orden: Record<string, number> = { alta: 0, media: 1, baja: 2 };
      const bloques = ps.map((p) => {
        const mias = (ts ?? []).filter((t: any) => t.proyecto_id === p.id).sort((a: any, b: any) => orden[a.prioridad] - orden[b.prioridad]);
        return [
          `## ${p.nombre} (id: ${p.id}) · ${p.estado} · prioridad ${p.prioridad}`,
          p.proximo_paso ? `Próximo paso: ${p.proximo_paso}` : "",
          versiones(p).length ? `Código, última versión: ${lineaVersion(versiones(p)[0])}` : "",
          mias.length ? mias.map(linea).join("\n") : "Sin tareas abiertas.",
        ].filter(Boolean).join("\n");
      });
      const sueltas = (ts ?? []).filter((t: any) => !t.proyecto_id);
      if (sueltas.length) bloques.push(`## Sin proyecto\n${sueltas.map(linea).join("\n")}`);
      return `Estados posibles: ${ESTADOS.join(", ")}.\n\n${bloques.join("\n\n")}`;
    },
  },

  hub_tareas: {
    def: {
      description: "Lista tareas del Lab Hub, opcionalmente de un proyecto o de una persona. Por defecto solo las abiertas.",
      inputSchema: {
        type: "object",
        properties: {
          proyecto: { type: "string", description: "Id o nombre del proyecto (opcional)." },
          para: { type: "string", description: "Id de miembro (axel, diego) o 'ambos' (opcional)." },
          incluir_hechas: { type: "boolean", description: "Incluir las ya completadas (últimas 50)." },
        },
      },
      annotations: { title: "Ver tareas", readOnlyHint: true },
    },
    async correr(a) {
      let q = db.from("tareas").select("*").order("creado", { ascending: false }).limit(a.incluir_hechas ? 50 : 500);
      if (!a.incluir_hechas) q = q.eq("hecha", false);
      if (a.proyecto) q = q.eq("proyecto_id", (await resolverProyecto(a.proyecto))!.id);
      if (a.para) q = q.eq("para", await resolverPara(a.para));
      const { data, error } = await q;
      if (error) throw error;
      return data?.length ? data.map(linea).join("\n") : "No hay tareas con ese filtro.";
    },
  },

  hub_crear_tarea: {
    def: {
      description:
        "Agrega una tarea al Lab Hub. Usalo cuando surja trabajo pendiente concreto en un proyecto (algo que falta hacer, que tiene que hacer el usuario o su socio, o que queda para después).",
      inputSchema: {
        type: "object",
        required: ["texto"],
        properties: {
          texto: { type: "string", description: "La tarea, corta y accionable." },
          proyecto: { type: "string", description: "Id o nombre del proyecto." },
          prioridad: { type: "string", enum: PRIOS, description: "Por defecto media." },
          para: { type: "string", description: "axel, diego o ambos (por defecto ambos)." },
        },
      },
      annotations: { title: "Crear tarea", readOnlyHint: false, destructiveHint: false },
    },
    async correr(a) {
      const texto = String(a.texto ?? "").trim();
      if (!texto) throw new ErrorUsuario("Falta el texto de la tarea.");
      const p = a.proyecto ? await resolverProyecto(a.proyecto) : null;
      const fila = { texto, proyecto_id: p?.id ?? null, prioridad: prio(a.prioridad), para: await resolverPara(a.para), creado_por: AUTOR };
      const { data, error } = await db.from("tareas").insert(fila).select().single();
      if (error) throw error;
      return `Tarea creada:\n${linea(data)}`;
    },
  },

  hub_actualizar_tarea: {
    def: {
      description:
        "Completa, reabre o edita una tarea del Lab Hub. Para marcarla hecha pasá hecha: true. Identificala por id (preferido) o por parte de su texto.",
      inputSchema: {
        type: "object",
        properties: {
          id: { type: "string", description: "Id de la tarea (de hub_tareas o hub_resumen)." },
          texto: { type: "string", description: "Si no tenés el id: parte del texto de la tarea." },
          proyecto: { type: "string", description: "Ayuda a encontrarla por texto." },
          hecha: { type: "boolean" },
          nuevo_texto: { type: "string" },
          prioridad: { type: "string", enum: PRIOS },
          para: { type: "string", description: "axel, diego o ambos." },
        },
      },
      annotations: { title: "Actualizar tarea", readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async correr(a) {
      const t = await buscarTarea(a);
      const cambios: Record<string, unknown> = {};
      if (typeof a.hecha === "boolean") {
        cambios.hecha = a.hecha;
        cambios.hecha_en = a.hecha ? new Date().toISOString() : null;
        cambios.hecha_por = a.hecha ? AUTOR : null;
      }
      if (a.nuevo_texto) cambios.texto = String(a.nuevo_texto).trim();
      if (a.prioridad) cambios.prioridad = prio(a.prioridad);
      if (a.para) cambios.para = await resolverPara(a.para);
      if (!Object.keys(cambios).length) throw new ErrorUsuario("No pasaste ningún cambio (hecha, nuevo_texto, prioridad o para).");
      const { data, error } = await db.from("tareas").update(cambios).eq("id", t.id).select().single();
      if (error) throw error;
      return `Tarea actualizada:\n${linea(data)}`;
    },
  },

  hub_comentar: {
    def: {
      description:
        "Deja un comentario en un proyecto del Lab Hub. Usalo para contar avances concretos al terminar un bloque de trabajo (qué se hizo, qué quedó pendiente, links a PRs o deploys).",
      inputSchema: {
        type: "object",
        required: ["proyecto", "texto"],
        properties: {
          proyecto: { type: "string", description: "Id o nombre del proyecto." },
          texto: { type: "string", description: "El comentario, breve, en español." },
        },
      },
      annotations: { title: "Comentar en un proyecto", readOnlyHint: false, destructiveHint: false },
    },
    async correr(a) {
      const p = await resolverProyecto(a.proyecto);
      const texto = String(a.texto ?? "").trim();
      if (!p || !texto) throw new ErrorUsuario("Faltan el proyecto o el texto.");
      const { error } = await db.from("comentarios").insert({ proyecto_id: p.id, autor: AUTOR, texto });
      if (error) throw error;
      return `Comentario publicado en ${p.nombre}.`;
    },
  },

  hub_actualizar_proyecto: {
    def: {
      description:
        "Cambia datos de un proyecto del Lab Hub: estado, prioridad, próximo paso, resumen, notas o web. Usalo cuando el proyecto cambie de etapa (por ejemplo pasa a revisión o se publica) o cambie el próximo paso.",
      inputSchema: {
        type: "object",
        required: ["proyecto"],
        properties: {
          proyecto: { type: "string", description: "Id o nombre del proyecto." },
          estado: { type: "string", enum: ESTADOS },
          prioridad: { type: "string", enum: PRIOS },
          proximo_paso: { type: "string" },
          resumen: { type: "string" },
          notas: { type: "string" },
          web: { type: "string", description: "URL pública del sitio." },
          admin: { type: "string", description: "URL del administrador." },
          nombre: { type: "string" },
          cliente: { type: "string" },
          portada: { type: "string", description: "URL de la imagen del banner (vacío para quitarla)." },
          logo: { type: "string", description: "URL del logo (vacío para quitarlo)." },
        },
      },
      annotations: { title: "Actualizar proyecto", readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async correr(a) {
      const p = await resolverProyecto(a.proyecto);
      const cambios: Record<string, unknown> = {};
      if (a.estado != null) {
        if (!ESTADOS.includes(a.estado)) throw new ErrorUsuario(`Estado inválido. Opciones: ${ESTADOS.join(", ")}`);
        cambios.estado = a.estado;
      }
      if (a.prioridad != null) cambios.prioridad = prio(a.prioridad);
      for (const k of ["proximo_paso", "resumen", "notas", "web", "admin", "nombre", "cliente", "portada", "logo"]) if (typeof a[k] === "string") cambios[k] = a[k].trim();
      if (!Object.keys(cambios).length) throw new ErrorUsuario("No pasaste ningún cambio.");
      const { error } = await db.from("proyectos").update(cambios).eq("id", p!.id);
      if (error) throw error;
      return `${p!.nombre} actualizado: ${Object.entries(cambios).map(([k, v]) => `${k} = ${v}`).join(" · ")}`;
    },
  },

  hub_crear_proyecto: {
    def: {
      description: "Da de alta un proyecto nuevo en el Lab Hub. Usalo solo si el usuario empieza un proyecto que todavía no está en el hub.",
      inputSchema: {
        type: "object",
        required: ["nombre"],
        properties: {
          nombre: { type: "string" },
          cliente: { type: "string" },
          resumen: { type: "string" },
          estado: { type: "string", enum: ESTADOS, description: "Por defecto por-definir." },
          prioridad: { type: "string", enum: PRIOS },
          proximo_paso: { type: "string" },
          web: { type: "string", description: "URL pública del sitio. Sin banner propio, el hub muestra una captura de esta web y su ícono." },
          admin: { type: "string", description: "URL del administrador." },
          portada: { type: "string", description: "URL de una imagen para el banner (opcional)." },
          logo: { type: "string", description: "URL de una imagen para el logo (opcional)." },
          responsables: { type: "array", items: { type: "string" }, description: "Ids de miembro: axel, diego." },
        },
      },
      annotations: { title: "Crear proyecto", readOnlyHint: false, destructiveHint: false },
    },
    async correr(a) {
      const nombre = String(a.nombre ?? "").trim();
      if (!nombre) throw new ErrorUsuario("Falta el nombre.");
      const id = slug(nombre);
      const ya = (await proyectos()).find((p) => p.id === id || normal(p.nombre) === normal(nombre));
      if (ya) throw new ErrorUsuario(`Ya existe: ${ya.nombre} (id ${ya.id}).`);
      if (a.estado && !ESTADOS.includes(a.estado)) throw new ErrorUsuario(`Estado inválido. Opciones: ${ESTADOS.join(", ")}`);
      const fila = {
        id, nombre, cliente: a.cliente ?? "", resumen: a.resumen ?? "", estado: a.estado ?? "por-definir",
        prioridad: prio(a.prioridad), proximo_paso: a.proximo_paso ?? "", web: a.web ?? "", admin: a.admin ?? "",
        portada: a.portada ?? "", logo: a.logo ?? "", enlaces: [], accesos: [], ficha: {}, notas: "",
        responsables: await Promise.all((Array.isArray(a.responsables) ? a.responsables : []).map(resolverPara)).then((r) => r.filter((x) => x !== "ambos")),
      };
      const { error } = await db.from("proyectos").insert(fila);
      if (error) throw error;
      return `Proyecto creado: ${nombre} (id ${id}).`;
    },
  },

  hub_codigo: {
    def: {
      description:
        "Dice cuál es la última versión del código de un sitio y da un enlace para bajar el .zip (vence en 10 minutos). Usalo SIEMPRE antes de empezar a trabajar en el código de un proyecto, y otra vez antes de seguir si pasó un rato, para partir de la última versión. Guardá el número de versión: hace falta para subir.",
      inputSchema: {
        type: "object",
        required: ["proyecto"],
        properties: { proyecto: PARAM_PROYECTO, version: { type: "string", description: "Una versión anterior (por defecto, la última)." } },
      },
      annotations: { title: "Última versión del código", readOnlyHint: true },
    },
    async correr(a) {
      const p = (await resolverProyecto(a.proyecto))!;
      if (!versiones(p).length) return `${p.nombre} todavía no tiene código cargado. Para subirlo: hub_codigo_subir, sin version_base.`;
      const c = elegirVersion(p, a.version);
      const { data, error } = await espacio().createSignedUrl(c.ruta, 600, { download: `${p.id}-codigo-${idVersion(c)}.zip` });
      if (error) sinEspacio(error);
      return [
        `Última versión de ${p.nombre}: ${lineaVersion(versiones(p)[0])}`,
        versiones(p).length > 1 ? `Anteriores:\n${versiones(p).slice(1).map(lineaVersion).join("\n")}` : "",
        c.claves?.length ? `Va sin estos archivos de claves: ${c.claves.join(", ")}` : "",
        `Bajar la versión ${idVersion(c)}:\ncurl -fL -o ${p.id}.zip "${data!.signedUrl}"`,
        "Si no tenés salida a ese enlace, usá hub_codigo_leer y hub_codigo_cambiar, que no lo necesitan.",
      ].filter(Boolean).join("\n\n");
    },
  },

  hub_codigo_leer: {
    def: {
      description:
        "Lee el código de un sitio sin bajar el .zip: sin 'archivo' lista los archivos; con 'archivo' muestra su contenido (texto). Siempre de la última versión, salvo que pidas otra.",
      inputSchema: {
        type: "object",
        required: ["proyecto"],
        properties: {
          proyecto: PARAM_PROYECTO,
          archivo: { type: "string", description: "Ruta exacta, tal como sale en la lista." },
          desde_linea: { type: "integer", description: "Para seguir leyendo un archivo largo." },
          version: { type: "string", description: "Una versión anterior (por defecto, la última)." },
        },
      },
      annotations: { title: "Leer código", readOnlyHint: true },
    },
    async correr(a) {
      const p = (await resolverProyecto(a.proyecto))!;
      const c = elegirVersion(p, a.version);
      const blob = await bajarZip(c.ruta);
      const entradas = await conZip(async () => leerZip(new Uint8Array(await blob.arrayBuffer())));
      const archivos = entradas.filter((e: any) => !e.carpeta);
      const cab = `${p.nombre} · versión ${idVersion(c)}`;
      if (!a.archivo) {
        const lista = archivos.map((e: any) => `${e.ruta} (${pesoDe(new DataView(e.ficha.buffer).getUint32(24, true))})`).sort();
        return `${cab} · ${lista.length} archivos\n${lista.slice(0, 1500).join("\n")}${lista.length > 1500 ? `\n… y ${lista.length - 1500} más` : ""}`;
      }
      const e = archivos.find((e: any) => e.ruta === a.archivo);
      if (!e) throw new ErrorUsuario(`No existe "${a.archivo}" en la versión ${idVersion(c)}. Pedí la lista sin 'archivo'.`);
      const lineas = (await textoDe(e)).split("\n");
      const desde = Math.max(1, Number(a.desde_linea) || 1);
      if (desde > lineas.length) throw new ErrorUsuario(`${e.ruta} tiene ${lineas.length} líneas.`);
      let hasta = desde - 1;
      for (let largo = 0; hasta < lineas.length; hasta++) {
        largo += lineas[hasta].length + 1;
        if (largo > LIMITE_LECTURA) break;
      }
      if (hasta < desde) throw new ErrorUsuario(`La línea ${desde} de ${e.ruta} es demasiado larga para leerla acá: usá el enlace de hub_codigo.`);
      return `${cab} · ${e.ruta} · líneas ${desde} a ${hasta} de ${lineas.length}` +
        `${hasta < lineas.length ? ` (seguí con desde_linea: ${hasta + 1})` : ""}\n\n${lineas.slice(desde - 1, hasta).join("\n")}`;
    },
  },

  hub_codigo_cambiar: {
    def: {
      description:
        "Cambia archivos de texto del código de un sitio y guarda una versión nueva completa en el hub, sin bajar ni subir el .zip. Guardá solo cuando termines un cambio que el usuario pidió, sin esperar a que te pida subirlo. Si otro subió una versión más nueva, no pisa nada y te avisa. No publica el sitio.",
      inputSchema: {
        type: "object",
        required: ["proyecto", "version_base", "cambios", "nota"],
        properties: {
          proyecto: PARAM_PROYECTO,
          version_base: PARAM_BASE,
          nota: PARAM_NOTA,
          cambios: {
            type: "array",
            description: "Todos los cambios juntos: así queda una sola versión.",
            items: {
              type: "object",
              required: ["archivo"],
              properties: {
                archivo: { type: "string", description: "Ruta exacta, con la carpeta inicial si la tiene." },
                buscar: { type: "string", description: "Texto exacto a reemplazar; tiene que aparecer una sola vez." },
                reemplazar: { type: "string", description: "Texto nuevo para 'buscar'." },
                contenido: { type: "string", description: "Contenido completo, para crear el archivo o rehacerlo." },
                borrar: { type: "boolean", description: "true para borrar el archivo." },
              },
            },
          },
        },
      },
      annotations: { title: "Cambiar código", readOnlyHint: false, destructiveHint: false },
    },
    async correr(a) {
      const p = (await resolverProyecto(a.proyecto))!;
      comprobarBase(p, a.version_base);
      if (!Array.isArray(a.cambios) || !a.cambios.length) throw new ErrorUsuario("Faltan los cambios.");
      const blob = await bajarZip(elegirVersion(p, a.version_base).ruta);
      let entradas: any[] = await conZip(async () => leerZip(new Uint8Array(await blob.arrayBuffer())));
      const hecho: string[] = [];
      for (const c of a.cambios) {
        const ruta = rutaValida(c?.archivo);
        const i = entradas.findIndex((e) => e.ruta === ruta);
        const modos = [c.borrar === true, typeof c.contenido === "string", typeof c.buscar === "string"].filter(Boolean).length;
        if (modos !== 1) throw new ErrorUsuario(`En ${ruta} pasá una sola cosa: contenido, buscar + reemplazar, o borrar.`);
        if (typeof c.contenido !== "string" && i < 0) throw new ErrorUsuario(`No existe ${ruta}. No se guardó nada.`);
        if (c.borrar === true) {
          entradas = entradas.filter((_, j) => j !== i);
          hecho.push(`borrado ${ruta}`);
          continue;
        }
        let texto = c.contenido;
        if (typeof c.buscar === "string") {
          if (!c.buscar || typeof c.reemplazar !== "string") throw new ErrorUsuario(`En ${ruta} faltan buscar o reemplazar.`);
          const partes = (await textoDe(entradas[i])).split(c.buscar);
          if (partes.length !== 2) throw new ErrorUsuario(`En ${ruta}, el texto a buscar aparece ${partes.length - 1} veces y tiene que aparecer una. No se guardó nada.`);
          texto = partes.join(c.reemplazar);
        }
        const nueva = await entradaNueva(ruta, texto);
        if (i < 0) entradas.push(nueva);
        else entradas[i] = nueva;
        hecho.push(`${i < 0 ? "CREADO" : "cambiado"} ${ruta}`);
      }
      if (!entradas.some((e) => !e.carpeta)) throw new ErrorUsuario("El sitio quedaría vacío. No se guardó nada.");
      const archivo = await conZip(() => armarZip(entradas));
      return `${await guardarVersion(p.id, archivo, a.version_base, [], a.nota)}\n${hecho.join("\n")}`;
    },
  },

  hub_codigo_subir: {
    def: {
      description:
        "Paso 1 de 2 para subir el .zip completo de un sitio: da un enlace para subirlo con curl. Después llamá a hub_codigo_confirmar. Usalo por tu cuenta al terminar un cambio en el código, sin esperar a que te lo pidan. El .zip va con todo el sitio, sin .env, node_modules ni .git. Para cambios chicos de texto alcanza con hub_codigo_cambiar.",
      inputSchema: { type: "object", required: ["proyecto"], properties: { proyecto: PARAM_PROYECTO, version_base: PARAM_BASE } },
      annotations: { title: "Subir código (1 de 2)", readOnlyHint: false, destructiveHint: false },
    },
    async correr(a) {
      const p = (await resolverProyecto(a.proyecto))!;
      comprobarBase(p, a.version_base);
      // Subidas que quedaron sin confirmar (el enlace vence a las 2 horas)
      const carpeta = `_subidas/${p.id}`;
      const { data: restos } = await espacio().list(carpeta);
      const vencidas = (restos ?? []).filter((f: any) => Number(f.name.split(".")[0]) < Date.now() - 3 * 3600_000).map((f: any) => `${carpeta}/${f.name}`);
      if (vencidas.length) await espacio().remove(vencidas);

      const subida = `${carpeta}/${Date.now()}.zip`;
      const { data, error } = await espacio().createSignedUploadUrl(subida);
      if (error) sinEspacio(error);
      const base = a.version_base ? `, version_base: "${a.version_base}"` : "";
      return `Subí el .zip (hasta 50 MB):\ncurl -f -X PUT -H "Content-Type: application/zip" --data-binary @sitio.zip "${data!.signedUrl}"\n\n` +
        `Después confirmá: hub_codigo_confirmar con proyecto: "${p.id}", subida: "${subida}"${base} y una nota de qué cambió. Sin confirmar, no queda guardado.`;
    },
  },

  hub_codigo_confirmar: {
    def: {
      description:
        "Paso 2 de 2: revisa el .zip subido con hub_codigo_subir, le saca los archivos de claves y lo guarda como última versión. Si otro subió una más nueva mientras tanto, no la pisa y te avisa. No publica el sitio.",
      inputSchema: {
        type: "object",
        required: ["proyecto", "subida", "nota"],
        properties: { proyecto: PARAM_PROYECTO, subida: { type: "string", description: "El valor que dio hub_codigo_subir." }, version_base: PARAM_BASE, nota: PARAM_NOTA },
      },
      annotations: { title: "Subir código (2 de 2)", readOnlyHint: false, destructiveHint: false },
    },
    async correr(a) {
      const p = (await resolverProyecto(a.proyecto))!;
      const subida = String(a.subida ?? "");
      if (!subida.startsWith(`_subidas/${p.id}/`) || !/^\d+\.zip$/.test(subida.slice(`_subidas/${p.id}/`.length))) throw new ErrorUsuario("'subida' no es la que dio hub_codigo_subir para este proyecto.");
      const { data, error } = await espacio().download(subida);
      if (error || !data) throw new ErrorUsuario("No llegó el .zip. Corré primero el curl de hub_codigo_subir y fijate que no dé error.");
      try {
        const { archivo, claves } = await conZip(() => limpiarZip(data));
        return await guardarVersion(p.id, archivo, a.version_base, claves, a.nota);
      } finally {
        await espacio().remove([subida]);
      }
    },
  },

  hub_eliminar_proyecto: {
    def: {
      description:
        "Elimina un proyecto del Lab Hub con sus comentarios e imágenes; sus tareas quedan sin proyecto. No se puede deshacer: usalo SOLO si el usuario lo pidió explícitamente, y pasá confirmar: true.",
      inputSchema: {
        type: "object",
        required: ["proyecto", "confirmar"],
        properties: {
          proyecto: { type: "string", description: "Id o nombre exacto del proyecto." },
          confirmar: { type: "boolean", description: "Tiene que ser true." },
        },
      },
      annotations: { title: "Eliminar proyecto", readOnlyHint: false, destructiveHint: true },
    },
    async correr(a) {
      if (a.confirmar !== true) throw new ErrorUsuario("Para eliminar pasá confirmar: true (solo si el usuario lo pidió).");
      const q = normal(a.proyecto);
      const p = (await proyectos()).find((p) => p.id === q || normal(p.nombre) === q);
      if (!p) throw new ErrorUsuario(`Para eliminar hace falta el id o el nombre exacto. "${a.proyecto}" no coincide con ninguno; mirá hub_resumen.`);
      const { error } = await db.from("proyectos").delete().eq("id", p.id);
      if (error) throw error;
      // Imágenes y código subidos (carpeta = id del proyecto); si falla no importa
      for (const espacio of ["proyectos", "codigos"]) {
        try {
          const { data } = await db.storage.from(espacio).list(p.id);
          if (data?.length) await db.storage.from(espacio).remove(data.map((f) => `${p.id}/${f.name}`));
        } catch { /* sin archivos */ }
      }
      return `Proyecto eliminado: ${p.nombre} (id ${p.id}).`;
    },
  },
};

// ------------------------------------------------------------------ protocolo
const INSTRUCCIONES =
  "Lab Hub es el panel interno de Axel y Diego (LAB) con sus proyectos, tareas y comentarios. " +
  "Mientras trabajes en uno de sus proyectos, mantenelo al día sin que te lo pidan: al empezar mirá hub_resumen; " +
  "cuando surja algo pendiente creá una tarea; cuando termines algo cerrá su tarea; al terminar un bloque de trabajo " +
  "dejá un comentario breve con lo hecho (y links); si cambia la etapa o el próximo paso, actualizá el proyecto. " +
  "Código de los sitios: antes de tocar el código de un proyecto llamá SIEMPRE a hub_codigo y trabajá sobre la última versión, " +
  "aunque ya tengas una copia de antes; si tu copia es de otra versión, bajá la nueva. Al terminar un cambio, subilo solo " +
  "(hub_codigo_cambiar, o hub_codigo_subir y hub_codigo_confirmar), sin que te lo pidan, con una nota de qué cambió. " +
  "Si avisa que hay una versión más nueva, bajala y volvé a aplicar tus cambios encima. Guardar en el hub no publica el sitio. " +
  "Solo eliminá un proyecto si el usuario lo pide explícitamente. Nunca guardes contraseñas ni claves en el hub. Escribí en español rioplatense, corto.";

async function atender(msg: any) {
  const { id, method, params } = msg ?? {};
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id, result });
  const mal = (code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

  switch (method) {
    case "initialize": {
      const pedida = params?.protocolVersion;
      return ok({
        protocolVersion: VERSIONES.includes(pedida) ? pedida : VERSIONES[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "lab-hub", title: "Lab Hub", version: "1.2.0" },
        instructions: INSTRUCCIONES,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: Object.entries(herramientas).map(([name, h]) => ({ name, ...h.def })) });
    case "tools/call": {
      const h = herramientas[params?.name];
      if (!h) return mal(-32602, `Herramienta desconocida: ${params?.name}`);
      try {
        const texto = await h.correr(params?.arguments ?? {});
        return ok({ content: [{ type: "text", text: texto }] });
      } catch (e) {
        const texto = e instanceof ErrorUsuario ? e.message : `Error de la base: ${(e as any)?.message ?? e}`;
        return ok({ content: [{ type: "text", text: texto }], isError: true });
      }
    }
    case "resources/list":
      return ok({ resources: [] });
    case "prompts/list":
      return ok({ prompts: [] });
    default:
      if (typeof method === "string" && method.startsWith("notifications/")) return null;
      return mal(-32601, `Método no soportado: ${method}`);
  }
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
};
const json = (cuerpo: unknown, status = 200) =>
  new Response(cuerpo == null ? null : JSON.stringify(cuerpo), {
    status,
    headers: { ...CORS, ...(cuerpo == null ? {} : { "Content-Type": "application/json" }) },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

  const url = new URL(req.url);
  // Este conector NO usa OAuth. Nunca se responde 401: con un 401 claude.ai intenta registrarse por OAuth
  // y falla con "No se pudo completar el registro en el servicio de inicio de sesión".
  if (url.pathname.includes("/.well-known/")) return json({ error: "not_found" }, 404);

  // Token: ?token=..., o al final de la ruta (/labhub-mcp/TOKEN), o "Authorization: Bearer ..."
  const esperado = Deno.env.get("LABHUB_MCP_TOKEN") ?? "";
  const ultimo = url.pathname.split("/").filter(Boolean).pop() ?? "";
  const traido =
    url.searchParams.get("token") ||
    (ultimo !== "labhub-mcp" ? ultimo : "") ||
    (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const autorizado = esperado.length >= 20 && igual(traido, esperado);
  const motivo = esperado.length < 20
    ? "Falta el secreto LABHUB_MCP_TOKEN en Supabase (Edge Functions › Secrets), o tiene menos de 20 caracteres."
    : "Token inválido: el de la URL no coincide con el secreto LABHUB_MCP_TOKEN.";

  // Abrir la URL en el navegador sirve de diagnóstico
  if (req.method === "GET" && !(req.headers.get("accept") ?? "").includes("text/event-stream")) {
    return new Response(autorizado ? "Lab Hub: conector funcionando ✓" : `Lab Hub: ${motivo}`, {
      status: autorizado ? 200 : 403,
      headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  if (req.method === "GET" || req.method === "DELETE") return new Response(null, { status: 405, headers: { ...CORS, Allow: "POST" } });
  if (req.method !== "POST") return json({ error: "método no permitido" }, 405);

  if (!autorizado) {
    // 200 con error JSON-RPC (no 401) para que Claude muestre el motivo en vez de intentar OAuth
    let id = null;
    try { id = (await req.json())?.id ?? null; } catch { /* nada */ }
    return json({ jsonrpc: "2.0", id, error: { code: -32001, message: motivo } });
  }

  let cuerpo: any;
  try {
    cuerpo = await req.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON inválido" } }, 400);
  }

  if (Array.isArray(cuerpo)) {
    const respuestas = (await Promise.all(cuerpo.map(atender))).filter(Boolean);
    return respuestas.length ? json(respuestas) : new Response(null, { status: 202, headers: CORS });
  }
  const r = await atender(cuerpo);
  return r ? json(r) : new Response(null, { status: 202, headers: CORS });
});
