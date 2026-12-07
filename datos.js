// ============================================================
//  LAB HUB · datos
//  Este archivo es la "base de datos" de la primera versión.
//  Para sumar o cambiar un proyecto, editá este archivo.
//
//  IMPORTANTE: acá NUNCA van contraseñas ni claves.
//  En "accesos" se anota el servicio, el usuario y DÓNDE está
//  guardada la clave (ej.: "Bitwarden › LAB › Burano Vercel").
// ============================================================

window.LAB = {
  // Quiénes usan el hub. El id se usa en las tareas.
  personas: [
    { id: "axel", nombre: "Axel" },
    { id: "diego", nombre: "Diego" },
  ],

  // Estados posibles de un proyecto (orden = orden en pantalla)
  estados: {
    "en-curso":   { nombre: "En curso",    tono: "activo" },
    "revision":   { nombre: "En revisión", tono: "alerta" },
    "publicado":  { nombre: "Publicado",   tono: "ok" },
    "pausado":    { nombre: "Pausado",     tono: "neutro" },
    "por-definir":{ nombre: "Por definir", tono: "neutro" },
    "proxima":    { nombre: "Próxima",     tono: "neutro" },
  },

  proyectos: [
    {
      id: "burano",
      nombre: "Burano",
      cliente: "Burano S.R.L. (constructora)",
      resumen: "Sitio web nuevo que reemplaza al Wix de burano.com.uy, con administrador propio.",
      estado: "revision",
      prioridad: "alta",
      responsables: ["diego", "axel"],
      proximoPaso: "Aprobación del sitio y cambio de DNS en Wix para apuntar burano.com.uy a Vercel.",
      enlaces: [
        { nombre: "Sitio de prueba", url: "https://burano-web.vercel.app" },
        { nombre: "Dominio final", url: "https://www.burano.com.uy" },
        { nombre: "Administrador", url: "https://burano-web.vercel.app/admin" },
        { nombre: "Repositorio", url: "https://github.com/axelgonzalo06-debug/Burano-prototipo" },
      ],
      accesos: [
        { servicio: "Administrador del sitio", usuario: "", dondeEstaLaClave: "" },
        { servicio: "Vercel (proyecto burano-web)", usuario: "", dondeEstaLaClave: "" },
        { servicio: "Neon (burano-db)", usuario: "", dondeEstaLaClave: "" },
        { servicio: "Resend", usuario: "", dondeEstaLaClave: "" },
        { servicio: "Wix (dominio / DNS)", usuario: "", dondeEstaLaClave: "" },
      ],
      ficha: {
        cobro: "",
        fechaEntrega: "",
        hosting: "Vercel (cuenta de Diego)",
        dominio: "burano.com.uy (DNS en Wix)",
        stack: "Next.js 15.5 · Prisma · Neon Postgres · Vercel Blob · Resend",
        version: "0.5.2 (27/11/2026)",
      },
      notas: "Textos idénticos al Wix; no se reescriben sin preguntar.",
    },
    {
      id: "radar",
      nombre: "Radar de Opinión",
      cliente: "Uso interno (origen: pedido de un banco)",
      resumen: "Registra lo que publican líderes de opinión económica en X y blogs, lo clasifica con Claude, avisa y guarda historial.",
      estado: "en-curso",
      prioridad: "media",
      responsables: ["diego", "axel"],
      proximoPaso: "Validar la muestra pública y decidir si se suman APIs pagas (X, WhatsApp).",
      enlaces: [
        { nombre: "Aplicación", url: "https://radar-opinion.vercel.app" },
        { nombre: "Muestra pública", url: "https://axelgonzalo06-debug.github.io/radar-de-opinion-muestra/" },
        { nombre: "Repositorio", url: "https://github.com/axelgonzalo06-debug/radar-de-opinion" },
      ],
      accesos: [
        { servicio: "Vercel (equipo de Diego)", usuario: "", dondeEstaLaClave: "" },
        { servicio: "Anthropic API", usuario: "", dondeEstaLaClave: "" },
        { servicio: "X API (camino 2, con costo)", usuario: "", dondeEstaLaClave: "" },
        { servicio: "Twilio / WhatsApp", usuario: "", dondeEstaLaClave: "" },
      ],
      ficha: {
        cobro: "",
        fechaEntrega: "",
        hosting: "Vercel (cuenta de Diego)",
        dominio: "radar-opinion.vercel.app",
        stack: "Node + TypeScript · SQLite · Claude",
        version: "0.1.0",
      },
      notas: "Costo cero para arrancar; APIs pagas de a una cuando funcione.",
    },
    {
      id: "noelia",
      nombre: "Noelia",
      cliente: "Noe",
      resumen: "Completar: qué es el proyecto.",
      estado: "por-definir",
      prioridad: "alta",
      responsables: ["axel"],
      proximoPaso: "",
      enlaces: [],
      accesos: [],
      ficha: { cobro: "", fechaEntrega: "", hosting: "", dominio: "", stack: "", version: "" },
      notas: "",
    },
    {
      id: "m-lab",
      nombre: "M Lab",
      cliente: "Mari / Mariana",
      resumen: "Completar.",
      estado: "por-definir",
      prioridad: "media",
      responsables: [],
      proximoPaso: "",
      enlaces: [],
      accesos: [],
      ficha: { cobro: "", fechaEntrega: "", hosting: "", dominio: "", stack: "", version: "" },
      notas: "",
    },
    {
      id: "lea",
      nombre: "Web de Lea",
      cliente: "Lea",
      resumen: "Completar.",
      estado: "por-definir",
      prioridad: "media",
      responsables: [],
      proximoPaso: "",
      enlaces: [],
      accesos: [],
      ficha: { cobro: "", fechaEntrega: "", hosting: "", dominio: "", stack: "", version: "" },
      notas: "",
    },
    {
      id: "elena",
      nombre: "Elena",
      cliente: "Elena",
      resumen: "Completar.",
      estado: "proxima",
      prioridad: "baja",
      responsables: [],
      proximoPaso: "",
      enlaces: [],
      accesos: [],
      ficha: { cobro: "", fechaEntrega: "", hosting: "", dominio: "", stack: "", version: "" },
      notas: "",
    },
    {
      id: "hosthub",
      nombre: "HostHub",
      cliente: "HOSTUP",
      resumen: "Completar.",
      estado: "proxima",
      prioridad: "baja",
      responsables: [],
      proximoPaso: "",
      enlaces: [{ nombre: "hostup.uy", url: "https://hostup.uy" }],
      accesos: [],
      ficha: { cobro: "", fechaEntrega: "", hosting: "", dominio: "", stack: "", version: "" },
      notas: "",
    },
  ],

  // Tareas de ejemplo. Las que se crean en la pantalla se guardan en
  // el navegador (localStorage) hasta que haya backend compartido.
  tareasIniciales: [
    { id: "t1", texto: "Pasarle a Diego los pasos para cambiar el DNS de burano.com.uy", proyecto: "burano", para: "axel", prioridad: "alta", hecha: false },
    { id: "t2", texto: "Cargar los datos del proyecto de Noelia en el hub", proyecto: "noelia", para: "axel", prioridad: "alta", hecha: false },
    { id: "t3", texto: "Revisar la muestra del Radar y definir próximos pasos", proyecto: "radar", para: "ambos", prioridad: "media", hecha: false },
  ],
};
