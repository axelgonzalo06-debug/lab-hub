# LAB/HUB

Panel interno de LAB para Axel y Diego: proyectos, prioridades, tareas y comentarios, **en tiempo real**.

- **Hoy**: tus pendientes por prioridad, alta rápida (`Llamar a Lea #lea !alta @diego`) y el *movimiento*
  de los dos (comentarios, tareas nuevas y completadas).
- **Proyectos**: tarjetas con foto automática (captura de la web + logo), estado, progreso automático (según tareas) y botones Visitar web / Ver admin. Cada proyecto abre un panel
  editable con enlaces, tareas, comentarios, accesos (sin contraseñas) y ficha técnica (cobro, entrega, hosting…).
- **Próximas**: lo que todavía no arrancó.

Sitio estático (HTML + CSS + JS, sin build) que se publica en GitHub Pages. Los datos viven en
**Supabase** (Postgres + login + tiempo real, plan gratis).

## Modo demo

Si `js/config.js` no tiene las claves de Supabase, el hub arranca en **modo demo**: se entra como Axel o Diego
sin contraseña y los datos quedan en ese navegador. Abrilo en dos pestañas para ver el "en vivo".

## Conectar la base (una sola vez, ~10 minutos)

1. Crear una cuenta y un proyecto en [supabase.com](https://supabase.com) (plan Free; región São Paulo).
2. **SQL Editor › New query**: pegar y correr `supabase/esquema.sql`.
3. En `supabase/datos-iniciales.sql`, cambiar `CORREO-DE-AXEL` y `CORREO-DE-DIEGO` por los correos reales,
   y correrlo también en el SQL Editor.
4. **Authentication › Users › Add user**: crear un usuario para cada uno, con esos mismos correos y una contraseña
   (cada uno la cambia después). En **Authentication › Sign In / Providers**, apagar *Allow new users to sign up*.
5. **Project Settings › API**: copiar *Project URL* y la *anon public key* a `js/config.js`. Esas dos son
   públicas por diseño; lo que protege los datos es el login y los permisos del esquema (solo los correos de
   la tabla `miembros` pueden leer o escribir).
6. Subir el cambio a `main`: GitHub Pages lo publica solo.

## Estructura

| Archivo | Qué tiene |
| --- | --- |
| `index.html`, `estilos.css` | Pantallas y diseño. Los colores están en variables al principio de `estilos.css`. |
| `js/app.js` | La interfaz. |
| `js/almacen.js` | Datos: Supabase (vivo) o este navegador (demo), con la misma interfaz. |
| `js/cambios.js` | Cambios de datos (sumar, renombrar o sacar proyectos) que se aplican solos en la base al entrar. |
| `sw.js` | Evita la caché: siempre se carga la última versión del sitio. |
| `js/semilla.js` | Solo para el modo demo y `datos-iniciales.sql`. Los proyectos reales viven en Supabase y se editan desde el hub (incluidos banner, logo y eliminar). |
| `supabase/functions/labhub-mcp/` | Conector MCP para que Claude actualice el hub solo. Ver [docs/conector-claude.md](docs/conector-claude.md). |
| `supabase/` | Esquema, permisos, imágenes (`imagenes.sql`: espacio "proyectos" en Storage) y datos iniciales. `npm run semilla` regenera los datos desde `js/semilla.js`. |
| `pruebas/humo.mjs` | Recorre el hub en modo demo. `npm install && npm test`. |

**Accesos:** nunca se guardan contraseñas en el hub. Se anota el servicio, el usuario y dónde está la clave
(gestor de contraseñas).
