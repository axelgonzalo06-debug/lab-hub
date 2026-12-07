# LAB HUB

Panel interno de LAB: proyectos como "carpetas" (estado, enlaces, accesos, ficha técnica),
prioridades del día y tareas propias y compartidas.

## Cómo está armado (v0.1)

Sitio estático, sin dependencias ni build: se abre `index.html` o se publica tal cual en Vercel.

| Archivo | Qué tiene |
| --- | --- |
| `datos.js` | Proyectos, personas, estados y tareas iniciales. **Para cargar o cambiar un proyecto, se edita acá.** |
| `app.js` | La interfaz: pestañas Hoy / Proyectos / Próximas, tareas y detalle de cada proyecto. |
| `estilos.css` | Estilos. Todos los colores están en variables al principio del archivo. |

- **Tareas**: por ahora se guardan en el navegador de cada uno (localStorage). Para que Axel y Diego
  vean las mismas tareas hace falta un backend compartido (próximo paso).
- **Accesos**: nunca se escriben contraseñas en este repositorio. Se anota el servicio, el usuario y
  *dónde* está la clave (gestor de contraseñas). Ver `datos.js`.

## Probar en local

```bash
npx serve .      # o: python3 -m http.server 8080
```

## Pendiente

- Login y backend compartido para tareas y edición de proyectos desde la interfaz.
- Completar datos de Noelia, M Lab, Web de Lea, Elena y HostHub.
- Ajustar el acento de la paleta a los colores exactos de hostup.uy.
