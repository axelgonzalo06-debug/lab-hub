// Genera supabase/datos-iniciales.sql a partir de js/semilla.js
// Uso: node scripts/generar-semilla.mjs
import { writeFileSync } from "node:fs";
import { proyectos, tareas } from "../js/semilla.js";

const q = (v) => (v == null ? "null" : `'${String(v).replace(/'/g, "''")}'`);
const j = (v) => `${q(JSON.stringify(v))}::jsonb`;
const arr = (a) => `array[${a.map(q).join(",")}]::text[]`;

let sql = `-- LAB HUB · datos iniciales (generado por scripts/generar-semilla.mjs)
-- Se corre una vez, después de esquema.sql.

-- 1) Cambiá estos correos por los reales con los que van a entrar.
insert into public.miembros (id, nombre, email) values
  ('axel',  'Axel',  'CORREO-DE-AXEL'),
  ('diego', 'Diego', 'CORREO-DE-DIEGO')
on conflict (id) do update set nombre = excluded.nombre, email = excluded.email;

-- 2) Proyectos
`;
for (const p of proyectos) {
  sql += `insert into public.proyectos (id, nombre, cliente, resumen, estado, prioridad, responsables, proximo_paso, enlaces, accesos, ficha, notas) values (${[
    q(p.id), q(p.nombre), q(p.cliente), q(p.resumen), q(p.estado), q(p.prioridad), arr(p.responsables),
    q(p.proximo_paso), j(p.enlaces), j(p.accesos), j(p.ficha), q(p.notas),
  ].join(", ")}) on conflict (id) do nothing;\n`;
}
sql += `\n-- 3) Tareas de arranque (solo si la tabla está vacía)\ninsert into public.tareas (texto, proyecto_id, para, prioridad)\nselect * from (values\n`;
sql += tareas.map((t) => `  (${q(t.texto)}, ${q(t.proyecto_id)}, ${q(t.para)}, ${q(t.prioridad)})`).join(",\n");
sql += `\n) as v(texto, proyecto_id, para, prioridad)\nwhere not exists (select 1 from public.tareas);\n`;

writeFileSync(new URL("../supabase/datos-iniciales.sql", import.meta.url), sql);
console.log("supabase/datos-iniciales.sql generado");
