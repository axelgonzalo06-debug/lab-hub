# Publicar el hub en Vercel con dominio propio

El hub es un sitio estático (sin build), así que en Vercel se publica tal cual. La configuración ya está en el
repo (`vercel.json` y `.vercelignore`). Todo esto se hace **en tu propia cuenta de Vercel**, no en la de Diego.

## 1. Antes: entrada solo con contraseña (obligatorio)

El hub ahora entra **únicamente con la contraseña**. Para eso la base tiene que tener la función
`entrada_por_clave`. Si ya la corriste, saltá este paso.

1. Entrar a [supabase.com](https://supabase.com) › proyecto **lab-hub** › **SQL Editor** › **New query**.
2. Pegar todo el contenido de `supabase/entrada-solo-clave.sql` y tocar **Run**. Tiene que decir *Success*.

Si no se corre, el hub muestra "Falta un paso en Supabase…" y no deja entrar.

Cómo se sabe quién entra: la contraseña. Si Axel y Diego tienen cada uno la suya, los comentarios y las tareas
completadas quedan firmados por quien entró. Si comparten la misma, se entra siempre como el primero (Axel);
las tareas se ven todas igual. Las contraseñas se cambian en **Authentication › Users** (menú `⋯` del usuario).

## 2. Crear el proyecto en Vercel (~5 minutos)

1. Entrar a [vercel.com](https://vercel.com) y **Sign Up / Log In con GitHub** (cuenta `axelgonzalo06-debug`).
   Plan **Hobby** (gratis) alcanza.
2. **Add New… › Project**. Si `lab-hub` no aparece en la lista, tocar **Adjust GitHub App Permissions** y darle
   acceso a ese repositorio.
3. **Import** en `lab-hub`. En la pantalla de configuración:
   - *Framework Preset*: **Other** (ya viene así por `vercel.json`).
   - *Build and Output Settings*: no tocar nada. *Environment Variables*: ninguna.
4. **Deploy**. En un minuto queda en una dirección tipo `lab-hub-xxxx.vercel.app`. Probala: entrar con la
   contraseña y ver las tareas.

Desde ahí, **cada cambio que se mergea a `main` se publica solo** en Vercel (y los PR tienen una vista previa).

## 3. Poner el dominio propio

Sugerencia: un subdominio, por ejemplo `hub.hostup.uy` (así no se toca la web principal).

1. En el proyecto de Vercel: **Settings › Domains › Add Domain**, escribir `hub.hostup.uy` y **Add**.
2. Vercel muestra el registro DNS que hay que crear. Para un subdominio es un **CNAME**:
   - Nombre / Host: `hub`
   - Valor / Destino: el que muestra Vercel (algo como `xxxx.vercel-dns-017.com` o `cname.vercel-dns.com`).
     **Copialo de Vercel**, no de acá.
   Si en cambio usás un dominio entero (sin subdominio), Vercel pide un registro **A** con la IP que muestra.
3. Crear ese registro donde se administra el DNS del dominio (el panel del proveedor del dominio o Cloudflare;
   si es Cloudflare, dejar la nube en **gris / DNS only**).
4. Volver a Vercel: cuando el dominio diga **Valid Configuration**, el certificado HTTPS se genera solo.
   Suele tardar minutos; a veces hasta unas horas.

## 4. Después

- **Supabase** (opcional, prolijo): **Authentication › URL Configuration › Site URL** = `https://hub.hostup.uy`.
  La entrada con contraseña no lo necesita, pero deja todo apuntando al dominio nuevo.
- **GitHub Pages**: cuando el dominio nuevo ande, apagarlo para que no queden dos copias:
  GitHub › repo `lab-hub` › **Settings › Pages** › *Source*: **None** (o *Unpublish site*).
- El **conector de Claude** (función `labhub-mcp` en Supabase) no depende de dónde esté publicado el sitio:
  no hay que tocar nada.
- Avisarle a Diego la dirección nueva (y la contraseña por un canal seguro, nunca en el hub).
