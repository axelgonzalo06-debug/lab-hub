# Innis Hub

Panel interno de Innis (antes LAB) para Axel y Diego: proyectos, prioridades, tareas y comentarios, **en tiempo real**.

- **Hoy**: todas las tareas pendientes (de Axel, de Diego y de ambos) por prioridad, cada una con a quién le
  corresponde al final de la fila; alta rápida (`Llamar a Lea #lea !alta @diego`) y el *movimiento*
  de los dos (comentarios, tareas nuevas y completadas).
- **Próximas / En desarrollo / Finalizadas**: tres solapas con los proyectos según su estado
  (Próxima → Próximas; Finalizado → Finalizadas; el resto → En desarrollo). Tarjetas con foto automática (captura de la web + logo), estado, progreso automático (según tareas) y botones Visitar web / Ver admin. Cada proyecto abre un panel
  editable con enlaces, tareas, comentarios, accesos (sin contraseñas) ficha técnica (entrega, hosting…) y una solapa **Pagos** (cobro acordado, control de pago y detalle).
  El control de pago se ve al pie de cada tarjeta.

- **Código del sitio**: en cada tarjeta (y en el panel) están *Subir código* (en `.zip`), *Descargar código* y, cuando ya hay uno,
  *Reemplazar código*, para que Axel o Diego lo editen con su Claude y suban la versión nueva (se guardan las últimas 3, hasta 50 MB cada una).
  Antes de subir, el navegador saca del `.zip` los archivos de claves (`.env`, certificados) y el relleno
  (`node_modules`, `.git`…). No revisa el contenido: una clave escrita dentro del código no se detecta.
  Bajar el código no publica nada: para publicar hace falta el acceso al hosting o al repositorio del sitio.
  Necesita `supabase/codigo.sql` corrido una vez.

Sitio estático (HTML + CSS + JS, sin build) que se publica en **Vercel** (cuenta de Innis, vía GitHub Action) en `hub.innis.digital`
(pasos en [docs/vercel.md](docs/vercel.md)). Los datos viven en
**Supabase** (Postgres + login + tiempo real, plan gratis).

## Modo demo

Si `js/config.js` no tiene las claves de Supabase, el hub arranca en **modo demo**: se entra con un botón,
sin contraseña, y los datos quedan en ese navegador. Abrilo en dos pestañas para ver el "en vivo".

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
6. **Entrada solo con contraseña** (obligatorio, no hay campo de correo): correr
   `supabase/entrada-solo-clave.sql` en el SQL Editor. La base devuelve de quién es esa contraseña y el hub entra
   con el login normal de Supabase. Si Axel y Diego comparten la contraseña, se entra como el primero.
7. Subir el cambio a `main`: la GitHub Action lo publica en Vercel (ver [docs/vercel.md](docs/vercel.md)).

## Marca

El logo y el nombre siguen el **Manual de marca Innis v2** (28/12/2026): grafito y blanco con el naranja `#F29045` solo
para el logo, el nivel, las etiquetas que esperan un OK y un botón por pantalla; Montserrat para títulos e IBM Plex Sans
para texto; línea fina, sin esquinas redondeadas ni sombras. Los logos en vector están en `img/innis/` (vertical con
eslogan, horizontal solo nombre y favicon), sacados del manual. No se reescribe el nombre: se usa el archivo.

Quedan de la marca anterior, a definir: IBM Plex Mono en etiquetas y botones (el manual nuevo pide Sora 600) y la
cuadrícula de fondo (el manual nuevo usa la doble N repetida). "Lab Hub" sigue siendo el nombre técnico del repositorio,
del proyecto de Vercel y del conector de Claude.

## Estructura

| Archivo | Qué tiene |
| --- | --- |
| `index.html`, `estilos.css` | Pantallas y diseño. Los colores están en variables al principio de `estilos.css`. |
| `js/app.js` | La interfaz. |
| `js/almacen.js` | Datos: Supabase (vivo) o este navegador (demo), con la misma interfaz. |
| `js/codigo.js` | Revisa y limpia el `.zip` del código de un sitio antes de subirlo. |
| `js/cambios.js` | Cambios de datos (sumar, renombrar o sacar proyectos) que se aplican solos en la base al entrar. |
| `sw.js` | Evita la caché: siempre se carga la última versión del sitio. |
| `js/semilla.js` | Solo para el modo demo y `datos-iniciales.sql`. Los proyectos reales viven en Supabase y se editan desde el hub (incluidos banner, logo y eliminar). |
| `supabase/functions/labhub-mcp/` | Conector MCP para que Claude actualice el hub solo. Ver [docs/conector-claude.md](docs/conector-claude.md). |
| `supabase/` | Esquema, permisos, imágenes (`imagenes.sql`: espacio "proyectos" en Storage), código de los sitios (`codigo.sql`: espacio privado "codigos") y datos iniciales. `npm run semilla` regenera los datos desde `js/semilla.js`. |
| `pruebas/humo.mjs` | Recorre el hub en modo demo. `npm install && npm test`. |

**Accesos:** nunca se guardan contraseñas en el hub. Se anota el servicio, el usuario y dónde está la clave
(gestor de contraseñas).
