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
    .select("id, nombre, cliente, estado, prioridad, responsables, proximo_paso, web")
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
        serverInfo: { name: "lab-hub", title: "Lab Hub", version: "1.1.0" },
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
