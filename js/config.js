// Conexión a Supabase. Las dos claves son PÚBLICAS por diseño (la "anon key"):
// la seguridad la ponen el login y los permisos de supabase/esquema.sql.
// Si quedan vacías, el hub arranca en MODO DEMO (datos de ejemplo guardados en este navegador).
export const SUPABASE_URL = "https://yauxtjqjlgsknaxeflln.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_80OybQadSlZm5ubHjZtTYQ_xdEH-7Cb";
