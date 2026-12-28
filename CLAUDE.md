# Lab Hub

- Panel interno de Innis (antes LAB), de Axel y Diego. Sitio estático en GitHub Pages + Supabase. Ver README.md.
- El conector de Claude está en `supabase/functions/labhub-mcp/` (docs en `docs/conector-claude.md`).
  Si agregás columnas o estados, actualizalo también allí (ESTADOS, PRIOS) y en `js/app.js`.
  Lleva una copia de `js/codigo.js`: si lo cambiás, corré `npm run conector`. Se publica a mano en Supabase.
- Si tenés el conector "Lab Hub" (herramientas hub_*), mantené el hub al día mientras trabajás:
  creá/cerrá tareas, comentá avances y actualizá estado y próximo paso del proyecto.
- Nunca guardes contraseñas ni claves en el hub ni en el repo.
