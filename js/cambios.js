// Cambios de datos que se aplican solos al entrar, en la base real o en la demo.
// Así no hace falta tocar Supabase a mano para sumar, renombrar o sacar proyectos.
//
// Reglas para agregar uno:
//  - id nuevo y único (fecha + qué hace), al final de la lista.
//  - Que sea idempotente: si ya está hecho, no hace nada (lo pueden correr los dos a la vez).
//  - Cada navegador recuerda cuáles ya corrió, para no repetir trabajo.

const CAMBIOS = [
  {
    id: "2026-12-07-proyectos",
    async aplicar(A, D) {
      const hay = (id) => D.proyectos.some((p) => p.id === id);

      // 1) Sacar "Web de Lea"
      if (hay("lea")) await A.borrar("proyectos", "lea");

      // 2) "M Lab" pasa a ser "Marina Goyen" (con sus tareas y comentarios)
      const mlab = D.proyectos.find((p) => p.id === "m-lab");
      if (mlab && !hay("marina-goyen")) {
        const { id, creado, actualizado, ...resto } = mlab;
        await A.crear("proyectos", { ...resto, id: "marina-goyen", nombre: "Marina Goyen", cliente: "Marina Goyen" });
        for (const t of D.tareas.filter((t) => t.proyecto_id === "m-lab")) await A.actualizar("tareas", t.id, { proyecto_id: "marina-goyen" });
        for (const c of D.comentarios.filter((c) => c.proyecto_id === "m-lab")) await A.actualizar("comentarios", c.id, { proyecto_id: "marina-goyen" });
      }
      if (mlab) await A.borrar("proyectos", "m-lab");

      // 3) Sumar "Supia"
      if (!D.proyectos.some((p) => p.id === "supia" || /supia/i.test(p.nombre))) {
        await A.crear("proyectos", {
          id: "supia", nombre: "Supia", cliente: "", resumen: "", estado: "por-definir", prioridad: "media",
          responsables: [], proximo_paso: "Cargar de qué se trata y la web.", enlaces: [], accesos: [], ficha: {}, notas: "",
        });
      }
    },
  },
  {
    id: "2026-12-07-supia-datos",
    async aplicar(A, D) {
      const p = D.proyectos.find((x) => x.id === "supia");
      if (!p) return;
      const cambios = {};
      if (!p.resumen) cambios.resumen = "Sitio de la Sociedad Uruguaya de Psiquiatría de la Infancia y de la Adolescencia.";
      if (!p.cliente) cambios.cliente = "SUPIA";
      if (Object.keys(cambios).length) await A.actualizar("proyectos", "supia", cambios);
    },
  },
  {
    // Si quedó guardada en la base una portada que apunta a las imágenes viejas del repo, se limpia
    id: "2026-12-07-limpiar-portadas",
    async aplicar(A, D) {
      for (const p of D.proyectos) {
        if (p.portada && /^img\/proyectos\//i.test(p.portada)) await A.actualizar("proyectos", p.id, { portada: "" });
      }
    },
  },
  {
    // Pedido del 07/12: sacar lo que estaba en Próximas (Elena, HostHub y cualquier otro de ese momento).
    // Solo lo creado hasta ese día, para no borrar próximas nuevas si otro navegador lo corre después.
    id: "2026-12-07-sacar-proximas",
    async aplicar(A, D) {
      const corte = new Date("2026-12-07T04:00:00Z");
      for (const p of D.proyectos) {
        if (p.estado === "proxima" && (!p.creado || new Date(p.creado) <= corte)) await A.borrar("proyectos", p.id);
      }
    },
  },
  {
    // Las imágenes pasan a vivir en Supabase: se suben una vez las que estaban en el repo
    id: "2026-12-07-imagenes-a-supabase",
    async aplicar(A, D) {
      const DEL_REPO = {
        burano: { portada: "img/proyectos/burano-portada.jpg", logo: "img/proyectos/burano-logo.png" },
        supia: { portada: "img/proyectos/supia-portada.jpg", logo: "img/proyectos/supia-logo.png" },
        radar: { portada: "img/proyectos/radar-portada.svg" },
        noelia: { portada: "img/proyectos/noelia-portada.svg" },
        "marina-goyen": { portada: "img/proyectos/marina-goyen-portada.svg" },
      };
      for (const [id, imgs] of Object.entries(DEL_REPO)) {
        const p = D.proyectos.find((x) => x.id === id);
        if (!p) continue;
        const cambios = {};
        for (const [tipo, ruta] of Object.entries(imgs)) {
          if (p[tipo]) continue; // ya tiene una propia
          const r = await fetch(ruta);
          if (!r.ok) continue;
          const blob = await r.blob();
          const archivo = new File([blob], ruta.split("/").pop(), { type: blob.type || (ruta.endsWith(".svg") ? "image/svg+xml" : "image/png") });
          cambios[tipo] = await A.subirImagen(archivo, id, tipo);
        }
        if (Object.keys(cambios).length) await A.actualizar("proyectos", id, cambios);
      }
    },
  },
  {
    // Pedido del 10/12: Burano a Finalizadas con sus pagos, y "Historia clínica" en Próximas
    id: "2026-12-10-solapas-y-pagos",
    async aplicar(A, D) {
      const b = D.proyectos.find((x) => x.id === "burano");
      if (b) {
        const f = b.ficha || {};
        const cambios = {};
        if (b.estado !== "publicado") cambios.estado = "publicado";
        if (!f.forma_pago && !f.pagos) {
          cambios.ficha = {
            ...f,
            cobro: f.cobro || "$100",
            forma_pago: "Sin cargo",
            pagos: "Se iba a cobrar $100 por el servicio, pero se gestionó gratis. Se le pagó $30 a Axel de comisión.",
          };
        }
        if (Object.keys(cambios).length) await A.actualizar("proyectos", "burano", cambios);
      }
      if (!D.proyectos.some((p) => /historia\s+cl[ií]nica/i.test(p.nombre))) {
        await A.crear("proyectos", {
          id: "historia-clinica", nombre: "Historia clínica", cliente: "", resumen: "", estado: "proxima", prioridad: "media",
          responsables: [], proximo_paso: "", enlaces: [], accesos: [], ficha: {}, notas: "",
        });
      }
    },
  },
  {
    // Pedido del 10/12: Supia es ad honorem
    id: "2026-12-10-supia-pago",
    async aplicar(A, D) {
      const p = D.proyectos.find((x) => x.id === "supia");
      if (!p) return;
      const f = p.ficha || {};
      if (f.forma_pago && f.forma_pago !== "Sin definir") return;
      await A.actualizar("proyectos", "supia", { ficha: { ...f, forma_pago: "Sin cargo (ad honorem)", pagos: f.pagos || "Ad honorem: no se cobra." } });
    },
  },
  {
    // Pedido del 10/12: Noelia con la estética de su marca (Reto 21 días) y su esquema de cobro
    id: "2026-12-10-noelia-marca-y-pagos",
    async aplicar(A, D) {
      const p = D.proyectos.find((x) => x.id === "noelia");
      if (!p) return;
      const cambios = {};
      for (const [tipo, ruta] of Object.entries({ portada: "img/proyectos/noelia-portada.jpg", logo: "img/proyectos/noelia-logo.png" })) {
        const r = await fetch(ruta);
        if (!r.ok) continue;
        const blob = await r.blob();
        cambios[tipo] = await A.subirImagen(new File([blob], ruta.split("/").pop(), { type: blob.type || "image/jpeg" }), "noelia", tipo);
      }
      cambios.ficha = {
        ...(p.ficha || {}),
        cobro: "USD 1.995: plataforma USD 1.000 + desarrollo, grabación y edición de contenido y video USD 995 (gastos todavía sin definir)",
        forma_pago: "50 % al entregar los videos y la plataforma. El otro 50 %, con el 30 % de cada venta hasta cubrirlo. Después, 10 % de cada venta por mantenimiento.",
        pagos:
          "Total USD 1.995 (plataforma USD 1.000 + desarrollo, grabación y edición de contenido y video USD 995).\n" +
          "1) 50 % (USD 997,50) se cobra una vez entregados los videos y la plataforma.\n" +
          "2) El 50 % restante se cobra por comisión: 30 % de cada venta hasta completarlo.\n" +
          "3) Pagado el costo total, queda una comisión del 10 % de cada venta por mantenimiento del servidor y actualizaciones de la página y la app.\n" +
          "Los gastos todavía no están definidos.",
      };
      await A.actualizar("proyectos", "noelia", cambios);
    },
  },
  {
    // Pedido del 10/12: Radar con la estética de su sitio (banner y logo de la landing) y cobro sin definir
    id: "2026-12-10-radar-marca-y-pagos",
    async aplicar(A, D) {
      const p = D.proyectos.find((x) => x.id === "radar");
      if (!p) return;
      const cambios = {};
      for (const [tipo, ruta] of Object.entries({ portada: "img/proyectos/radar-portada.jpg", logo: "img/proyectos/radar-logo.png" })) {
        const r = await fetch(ruta);
        if (!r.ok) continue;
        const blob = await r.blob();
        cambios[tipo] = await A.subirImagen(new File([blob], ruta.split("/").pop(), { type: blob.type || "image/jpeg" }), "radar", tipo);
      }
      const f = p.ficha || {};
      cambios.ficha = { ...f, cobro: f.cobro || "Cotización a establecer", forma_pago: f.forma_pago || "No definida" };
      await A.actualizar("proyectos", "radar", cambios);
    },
  },
  {
    // Pedido del 10/12: Marina Goyén con su marca "Galería con llave" (foto en arco y llave, de la carpeta de marca)
    id: "2026-12-10-goyen-marca",
    async aplicar(A, D) {
      if (!D.proyectos.some((x) => x.id === "marina-goyen")) return;
      const cambios = {};
      for (const [tipo, ruta] of Object.entries({ portada: "img/proyectos/marina-goyen-banner.jpg", logo: "img/proyectos/marina-goyen-logo.png" })) {
        const r = await fetch(ruta);
        if (!r.ok) continue;
        const blob = await r.blob();
        cambios[tipo] = await A.subirImagen(new File([blob], ruta.split("/").pop(), { type: blob.type || "image/jpeg" }), "marina-goyen", tipo);
      }
      if (Object.keys(cambios).length) await A.actualizar("proyectos", "marina-goyen", cambios);
    },
  },
  {
    // Pedido del 10/12: forma de pago de Marina Goyén (según ganancias)
    id: "2026-12-10-goyen-pagos",
    async aplicar(A, D) {
      const p = D.proyectos.find((x) => x.id === "marina-goyen");
      if (!p) return;
      const f = p.ficha || {};
      await A.actualizar("proyectos", "marina-goyen", {
        ficha: {
          ...f,
          cobro: f.cobro || "Según ganancias",
          forma_pago: "Según ganancias: renders, parte de la comisión de Pointer; redes sociales, 8 % de lo que venda (70/30 Diego/Axel).",
          pagos:
            "Según ganancias.\n" +
            "Renders (los que se hicieron): ejemplo, si se vende una propiedad y se cobran USD 1.000, Pointer cobra USD 200. " +
            "De esos USD 200, el 20 % se reparte entre Mari y Diego, y la parte de Diego se reparte 70/30 entre Diego y Axel.\n" +
            "Redes sociales: de lo que venda, a LAB le queda el 8 %, repartido 70/30 entre Diego y Axel.",
        },
      });
    },
  },
  {
    // Pedido del 10/12: forma de pago de la plataforma de captación inmobiliaria
    id: "2026-12-10-captacion-pagos",
    async aplicar(A, D) {
      const p = D.proyectos.find((x) => x.id === "plataforma-de-captacion-inmobiliaria" || /captaci[oó]n/i.test(x.nombre));
      if (!p) return;
      const f = p.ficha || {};
      await A.actualizar("proyectos", p.id, {
        ficha: {
          ...f,
          forma_pago: "Ingresos 70/30 (Diego/Axel) según lo que cobre Diego por cada captación que logre.",
          pagos: f.pagos || "Por cada captación que logre Diego, lo que cobre se reparte 70/30 entre Diego y Axel.",
        },
      });
    },
  },
  {
    // Pedido del 10/12: control de pago de Escribanía Gabriela
    id: "2026-12-10-escribania-pagos",
    async aplicar(A, D) {
      const p = D.proyectos.find((x) => x.id === "escribania-gabriela" || /escriban/i.test(x.nombre));
      if (!p) return;
      const f = p.ficha || {};
      await A.actualizar("proyectos", p.id, {
        ficha: {
          ...f,
          cobro: f.cobro || "Según la cotización del desarrollo",
          forma_pago: "Según la cotización del desarrollo: 70 % Diego, 30 % Axel; lo de Axel se paga con la venta de cada escritura.",
          pagos:
            "Según la cotización del desarrollo. Ejemplo: si se cotiza en USD 1.000, el 70 % (USD 700) queda de ingreso para Diego y el 30 % (USD 300) para Axel.\n" +
            "El ingreso de Axel se va pagando con la venta de cada escritura.",
        },
      });
    },
  },
];

const CLAVE = "labhub.cambios";

// Devuelve true si aplicó algo (para recargar los datos)
export async function aplicarCambios(A, D) {
  const hechos = new Set(JSON.parse(localStorage.getItem(CLAVE) || "[]"));
  let algo = false;
  for (const c of CAMBIOS) {
    if (hechos.has(c.id)) continue;
    if (algo) D = await A.cargar(); // datos frescos si un cambio anterior tocó algo
    await c.aplicar(A, D);
    hechos.add(c.id);
    localStorage.setItem(CLAVE, JSON.stringify([...hechos]));
    algo = true;
  }
  return algo;
}
