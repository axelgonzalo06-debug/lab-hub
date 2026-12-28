# Publicar el hub en Vercel con dominio propio

El hub es un sitio estático (sin build). Se publica en la cuenta de Vercel de LAB (**diegocovucci-9983's projects**,
donde ya están hostup.uy e innis.digital) con una **GitHub Action** (`.github/workflows/vercel.yml`): cada cambio en `main` se sube
solo. Se hace así porque esa cuenta de Vercel está atada al GitHub de Diego y no ve este repositorio.

## 1. Antes: entrada solo con contraseña (obligatorio)

El hub ahora entra **únicamente con la contraseña**. Para eso la base tiene que tener la función
`entrada_por_clave`. Si ya la corriste, saltá este paso.

1. Entrar a [supabase.com](https://supabase.com) › proyecto **lab-hub** › **SQL Editor** › **New query**.
2. Pegar todo el contenido de `supabase/entrada-solo-clave.sql` y tocar **Run**. Tiene que decir *Success*.

Si no se corre, el hub muestra "Falta un paso en Supabase…" y no deja entrar.

Cómo se sabe quién entra: la contraseña. Si Axel y Diego tienen cada uno la suya, los comentarios y las tareas
completadas quedan firmados por quien entró. Si comparten la misma, se entra siempre como el primero (Axel);
las tareas se ven todas igual. Las contraseñas se cambian en **Authentication › Users** (menú `⋯` del usuario).

## 2. Token de Vercel (~2 minutos)

1. En [vercel.com](https://vercel.com), con la cuenta que ve **diegocovucci-9983's projects**: arriba a la derecha,
   tu avatar › **Account Settings › Tokens**.
2. **Create Token**: nombre `lab-hub-github`, *Scope*: **diegocovucci-9983's projects**, vencimiento: el que
   prefieras (si vence, se crea otro y se reemplaza en GitHub). **Create** y copiá el token.
   No lo pegues en el chat ni en el hub: va solo en GitHub.

## 3. Cargarlo en GitHub (~2 minutos)

En GitHub › repo `lab-hub` › **Settings › Secrets and variables › Actions**:

1. Solapa **Secrets › New repository secret**: nombre `VERCEL_TOKEN`, valor: el token. **Add secret**.
2. Solapa **Variables › New repository variable**: nombre `VERCEL_SCOPE`, valor: el nombre del equipo tal como
   aparece en la dirección de Vercel cuando estás en esa cuenta (`vercel.com/ESTO`, por ejemplo
   `diegocovucci-9983s-projects`). **Add variable**.
3. Solapa **Actions** del repo › **Publicar en Vercel** › **Run workflow** › **Run workflow**.
   En un minuto queda en verde. La primera vez crea el proyecto **lab-hub** en Vercel; adentro del run, en
   *Summary*, aparece la dirección (`lab-hub-….vercel.app`). Probala: entrar con la contraseña y ver las tareas.

Desde ahí, **cada cambio que se mergea a `main` se publica solo**.

## 4. Dominio hub.innis.digital

- `hub.innis.digital` es la dirección del hub. En Vercel está en el proyecto **lab-hub** › **Settings › Domains**.
- `hub.hostup.uy`, la dirección anterior, se sacó del proyecto el 28/12/2026 y ya no abre el hub.
- innis.digital y hostup.uy están en esa misma cuenta y Vercel maneja su DNS: no hay registros para crear.
- La web de Innis (`innis.digital` y `www.innis.digital`) es otro proyecto, **innis-web**. No tocar esos dominios
  desde lab-hub.
- La sesión se guarda por dirección: al entrar por primera vez en una nueva hay que volver a poner la contraseña.

Para cambiar de dirección otra vez: **Add Domain** con la nueva, probarla, y recién ahí sacar la
anterior o hacer que redirija a la nueva (**Edit › Redirect to**).

## 5. Después

- **Supabase** (opcional, prolijo): **Authentication › URL Configuration › Site URL** = `https://hub.innis.digital`.
  La entrada con contraseña no lo necesita, pero deja todo apuntando al dominio nuevo.
- **GitHub Pages**: cuando el dominio nuevo ande, apagarlo para que no queden dos copias:
  GitHub › repo `lab-hub` › **Settings › Pages** › *Source*: **None** (o *Unpublish site*).
- El **conector de Claude** (función `labhub-mcp` en Supabase) no depende de dónde esté publicado el sitio:
  no hay que tocar nada.
- Avisarle a Diego la dirección nueva (y la contraseña por un canal seguro, nunca en el hub).
