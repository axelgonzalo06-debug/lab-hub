# Conector de Claude para el Lab Hub

Claude (claude.ai, Claude Code y los proyectos de Claude) puede leer y actualizar el hub mientras trabaja:
crear y cerrar tareas, comentar avances y cambiar el estado o el próximo paso de un proyecto.
En el hub esos cambios aparecen firmados por **Claude** (✦).

Es un servidor MCP que vive en Supabase como función: `supabase/functions/labhub-mcp/index.ts`.
Usa la clave interna de Supabase (nunca está en el repo) y solo responde a quien traiga **tu token**.

## Herramientas

| Herramienta | Qué hace |
| --- | --- |
| `hub_resumen` | Proyectos con estado, prioridad, próximo paso y tareas abiertas |
| `hub_tareas` | Tareas por proyecto o persona (abiertas o también hechas) |
| `hub_crear_tarea` | Nueva tarea (proyecto, prioridad, para axel/diego/ambos) |
| `hub_actualizar_tarea` | Completar, reabrir o editar una tarea |
| `hub_comentar` | Comentario en un proyecto |
| `hub_actualizar_proyecto` | Estado, prioridad, próximo paso, resumen, notas, cliente, web, admin, banner, logo |
| `hub_crear_proyecto` | Alta de un proyecto nuevo (web, admin, banner, logo, responsables) |
| `hub_eliminar_proyecto` | Baja de un proyecto, con sus comentarios e imágenes (solo si se lo pedís) |
| `hub_codigo` | Última versión del código de un sitio y enlace para bajar el `.zip` |
| `hub_codigo_leer` | Lista los archivos del código o muestra uno |
| `hub_codigo_cambiar` | Cambia archivos de texto y guarda una versión nueva |
| `hub_codigo_subir` y `hub_codigo_confirmar` | Suben el `.zip` completo como versión nueva |

### Código de los sitios
El conector le pide a Claude que, antes de tocar un sitio, compruebe cuál es la última versión y trabaje sobre esa,
y que al terminar suba la nueva solo, con una nota de qué cambió. Al guardar tiene que decir de qué versión partió:
si el otro subió una más nueva mientras tanto, **el conector no guarda** y le hace bajar esa primero.

- Necesita `supabase/codigo.sql` corrido una vez.
- Guardar en el hub **no publica** el sitio.
- Los `.zip` viajan por enlaces de Supabase. Si el Claude que se usa no tiene salida a
  `yauxtjqjlgsknaxeflln.supabase.co` (pasa en sesiones en la nube con la red restringida), lee y cambia los archivos
  de texto con `hub_codigo_leer` y `hub_codigo_cambiar`; para imágenes o el `.zip` entero hay que permitir esa dirección.
- El token del conector ahora también da acceso al código: cuidarlo igual que una contraseña.

### Actualizar el conector
Cuando cambia `index.ts` hay que publicarlo de nuevo a mano: Supabase › **Edge Functions › labhub-mcp › Code**, borrar todo,
pegar la [versión nueva](https://raw.githubusercontent.com/axelgonzalo06-debug/lab-hub/main/supabase/functions/labhub-mcp/index.ts)
y **Deploy**. "Verify JWT" tiene que seguir apagado. Las herramientas nuevas aparecen en los chats nuevos.

Lo único que borra son proyectos, y solo si se lo pedís. No ve ni guarda contraseñas.

## Activarlo (una sola vez, ~10 minutos)

### 1. Inventar el token
Una clave larga al azar, de **32 caracteres o más**, solo letras y números (por ejemplo con el generador
del gestor de contraseñas). Guardala en el gestor como "Lab Hub · token del conector".

### 2. Cargar el token en Supabase
Supabase › proyecto **lab-hub** › **Edge Functions › Secrets** › *Add new secret*:
- Name: `LABHUB_MCP_TOKEN`
- Value: el token

### 3. Publicar la función
**Edge Functions › Deploy a new function › Via Editor**:
- Nombre: `labhub-mcp` (exacto)
- Borrar el código de ejemplo y pegar todo `supabase/functions/labhub-mcp/index.ts`
  ([versión cruda](https://raw.githubusercontent.com/axelgonzalo06-debug/lab-hub/main/supabase/functions/labhub-mcp/index.ts))
- **Deploy function**
- Después, en la función › **Details** (o *Settings*): **apagar "Verify JWT"** (Enforce JWT verification) y guardar.
  Si queda prendido, Claude recibe "401 Invalid JWT".

(Con el CLI es `supabase functions deploy labhub-mcp --no-verify-jwt` y `supabase secrets set LABHUB_MCP_TOKEN=...`.)

### 4. Agregar el conector en Claude
claude.ai › **Settings › Connectors › Add custom connector**:
- Name: `Lab Hub`
- URL: `https://yauxtjqjlgsknaxeflln.supabase.co/functions/v1/labhub-mcp?token=TU_TOKEN`
- Sin OAuth (dejar vacío lo avanzado) › **Add**

Queda disponible en claude.ai, en la app y en las sesiones de Claude Code web.
Para Claude Code en tu compu (terminal):
```
claude mcp add --scope user --transport http lab-hub "https://yauxtjqjlgsknaxeflln.supabase.co/functions/v1/labhub-mcp?token=TU_TOKEN"
```

Diego hace lo mismo en su cuenta con el mismo token (o se rota y se le pasa uno nuevo).

### 5. Que lo use solo
El conector ya trae instrucciones, pero para que Claude lo use **sin que se lo pidas** pegá esto en
claude.ai › **Settings › Profile › Instrucciones personales** (y, si usás Claude Code en la terminal,
en `~/.claude/CLAUDE.md`; en cada repo de un proyecto también sirve su `CLAUDE.md`):

```
Lab Hub: tengo un conector "Lab Hub" (herramientas hub_*) con mis proyectos (Burano, Radar de Opinión,
Noelia, Marina Goyen, Supia y los que se sumen). Cuando trabajes en uno de esos proyectos,
mantené el hub al día sin que te lo pida:
- Al empezar, mirá hub_resumen o hub_tareas de ese proyecto.
- Si surge algo pendiente (para mí, para Diego o para después), creá la tarea.
- Cuando algo quede hecho, cerrá su tarea.
- Al terminar un bloque de trabajo, dejá un comentario corto con lo hecho y los links (PR, deploy).
- Si cambia la etapa o el próximo paso, actualizá el proyecto.
- Antes de tocar el código de un sitio, comprobá con hub_codigo la última versión y trabajá sobre esa;
  al terminar, subí la versión nueva.
Nunca guardes contraseñas ni claves en el hub.
```

### 6. Probar
En un chat nuevo: *"¿Qué tengo pendiente en el Lab Hub?"*. Si contesta con tus proyectos, está andando.

## Si algo falla
Primero abrí la URL del conector (con tu token) en el navegador:
- **"Lab Hub: conector funcionando ✓"**: la función está bien; sacá el conector en claude.ai y volvé a agregarlo.
- **"Missing authorization header" o "Invalid JWT"**: "Verify JWT" sigue prendido en la función (paso 3).
  Esto es lo que hace que claude.ai diga *"No se pudo completar el registro en el servicio de inicio de sesión"*:
  ve un 401 e intenta OAuth.
- **"Token inválido" o "Falta el secreto"**: revisá el secreto `LABHUB_MCP_TOKEN` y la URL.
- **"Requested function was not found"**: la función no se llama exactamente `labhub-mcp` o no está desplegada.

- **401 Invalid JWT**: falta apagar "Verify JWT" en la función (paso 3).
- **403 token inválido**: el token de la URL no es igual al secreto `LABHUB_MCP_TOKEN` (o tiene menos de 20 caracteres).
- **"permission denied for table ..."**: correr en Supabase › SQL Editor:
  ```
  grant usage on schema public to service_role;
  grant select, insert, update, delete on public.miembros, public.proyectos, public.tareas, public.comentarios to service_role;
  ```
- **Cambiar el token**: nuevo valor en Secrets y actualizar la URL del conector.
