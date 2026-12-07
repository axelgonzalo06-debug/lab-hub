// Datos iniciales. Se usan en el modo demo y para generar supabase/datos-iniciales.sql
// (node scripts/generar-semilla.mjs). Nunca van contraseñas: solo dónde está la clave.

const vacia = { cobro: "", entrega: "", hosting: "", dominio: "", stack: "", version: "" };

export const miembros = [
  { id: "axel", nombre: "Axel", email: "axel@demo" },
  { id: "diego", nombre: "Diego", email: "diego@demo" },
];

export const proyectos = [
  {
    id: "burano",
    nombre: "Burano",
    cliente: "Burano S.R.L. · constructora",
    resumen: "Sitio web nuevo que reemplaza al Wix de burano.com.uy, con administrador propio.",
    estado: "revision",
    prioridad: "alta",
    responsables: ["diego", "axel"],
    proximo_paso: "Aprobación del sitio y cambio de DNS en Wix para apuntar burano.com.uy a Vercel.",
    enlaces: [
      { nombre: "Sitio de prueba", url: "https://burano-web.vercel.app" },
      { nombre: "Dominio final", url: "https://www.burano.com.uy" },
      { nombre: "Administrador", url: "https://burano-web.vercel.app/admin" },
      { nombre: "Repositorio", url: "https://github.com/axelgonzalo06-debug/Burano-prototipo" },
    ],
    accesos: [
      { servicio: "Administrador del sitio", usuario: "", donde: "" },
      { servicio: "Vercel · burano-web", usuario: "", donde: "" },
      { servicio: "Neon · burano-db", usuario: "", donde: "" },
      { servicio: "Resend", usuario: "", donde: "" },
      { servicio: "Wix · dominio y DNS", usuario: "", donde: "" },
    ],
    ficha: { ...vacia, hosting: "Vercel (cuenta de Diego)", dominio: "burano.com.uy (DNS en Wix)", stack: "Next.js 15.5 · Prisma · Neon · Vercel Blob · Resend", version: "0.5.2" },
    notas: "Textos idénticos al Wix; no se reescriben sin preguntar.",
  },
  {
    id: "radar",
    nombre: "Radar de Opinión",
    cliente: "Uso interno",
    resumen: "Registra lo que publican líderes de opinión económica en X y blogs, lo clasifica con Claude, avisa y guarda historial.",
    estado: "en-curso",
    prioridad: "media",
    responsables: ["diego", "axel"],
    proximo_paso: "Conectar la base de datos en Vercel y pulir la web con los comentarios de Diego.",
    enlaces: [
      { nombre: "Aplicación", url: "https://radar-opinion.vercel.app" },
      { nombre: "Muestra pública", url: "https://axelgonzalo06-debug.github.io/radar-de-opinion-muestra/" },
      { nombre: "Repositorio", url: "https://github.com/axelgonzalo06-debug/radar-de-opinion" },
    ],
    accesos: [
      { servicio: "Vercel · radar-opinion", usuario: "", donde: "" },
      { servicio: "Neon · radar-opinion", usuario: "", donde: "" },
      { servicio: "X API (con costo, apagado)", usuario: "", donde: "" },
      { servicio: "Twilio / WhatsApp (apagado)", usuario: "", donde: "" },
    ],
    ficha: { ...vacia, hosting: "Vercel (cuenta de Diego)", dominio: "radar-opinion.vercel.app", stack: "Node + TypeScript · Postgres · Claude", version: "0.1.0" },
    notas: "Por ahora nada pago: la entrega es la muestra gratuita.",
  },
  { id: "noelia", nombre: "Noelia", cliente: "Noe", resumen: "", estado: "por-definir", prioridad: "alta", responsables: ["axel"], proximo_paso: "Cargar de qué se trata.", enlaces: [], accesos: [], ficha: { ...vacia }, notas: "" },
  { id: "marina-goyen", nombre: "Marina Goyen", cliente: "Marina Goyen", resumen: "", estado: "por-definir", prioridad: "media", responsables: [], proximo_paso: "", enlaces: [], accesos: [], ficha: { ...vacia }, notas: "" },
  { id: "supia", nombre: "Supia", cliente: "", resumen: "", estado: "por-definir", prioridad: "media", responsables: [], proximo_paso: "Cargar de qué se trata y la web.", enlaces: [], accesos: [], ficha: { ...vacia }, notas: "" },
  { id: "elena", nombre: "Elena", cliente: "Elena", resumen: "", estado: "proxima", prioridad: "baja", responsables: [], proximo_paso: "", enlaces: [], accesos: [], ficha: { ...vacia }, notas: "" },
  { id: "hosthub", nombre: "HostHub", cliente: "HOSTUP", resumen: "", estado: "proxima", prioridad: "baja", responsables: [], proximo_paso: "", enlaces: [{ nombre: "hostup.uy", url: "https://hostup.uy" }], accesos: [], ficha: { ...vacia }, notas: "" },
];

export const tareas = [
  { texto: "Pasarle a Diego los pasos para cambiar el DNS de burano.com.uy", proyecto_id: "burano", para: "axel", prioridad: "alta" },
  { texto: "Cargar los datos del proyecto de Noelia", proyecto_id: "noelia", para: "axel", prioridad: "alta" },
  { texto: "Crear la base Neon y conectarla a radar-opinion", proyecto_id: "radar", para: "diego", prioridad: "media" },
  { texto: "Revisar la muestra del Radar y definir próximos pasos", proyecto_id: "radar", para: "ambos", prioridad: "media" },
];
