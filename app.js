// LAB HUB · lógica de la interfaz (sin dependencias)
(function () {
  const L = window.LAB;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const CLAVE_TAREAS = "labhub.tareas.v1";
  const CLAVE_YO = "labhub.yo";
  const ORDEN_PRIO = { alta: 0, media: 1, baja: 2 };

  const proyecto = (id) => L.proyectos.find((p) => p.id === id);
  const persona = (id) => (id === "ambos" ? { nombre: "Ambos" } : L.personas.find((p) => p.id === id) || { nombre: "—" });
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------- estado ----------
  let yo = localStorage.getItem(CLAVE_YO) || L.personas[0].id;
  let filtro = "mias";
  let tareas = cargarTareas();

  function cargarTareas() {
    try {
      const t = JSON.parse(localStorage.getItem(CLAVE_TAREAS));
      if (Array.isArray(t)) return t;
    } catch (_) {}
    return structuredClone(L.tareasIniciales);
  }
  function guardarTareas() {
    localStorage.setItem(CLAVE_TAREAS, JSON.stringify(tareas));
  }

  // ---------- pestañas ----------
  function mostrarVista(v) {
    $$(".pestanas button").forEach((b) => b.setAttribute("aria-selected", b.dataset.vista === v));
    $$(".vista").forEach((s) => (s.hidden = s.id !== "vista-" + v));
    history.replaceState(null, "", "#" + v);
  }
  $$(".pestanas button").forEach((b) => b.addEventListener("click", () => mostrarVista(b.dataset.vista)));

  // ---------- quién soy ----------
  const selYo = $("#yo");
  selYo.innerHTML = L.personas.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join("");
  selYo.value = yo;
  selYo.addEventListener("change", () => {
    yo = selYo.value;
    localStorage.setItem(CLAVE_YO, yo);
    pintarTareas();
  });

  // ---------- piezas comunes ----------
  const chipEstado = (e) => {
    const est = L.estados[e] || { nombre: e, tono: "neutro" };
    return `<span class="chip chip-${est.tono}">${esc(est.nombre)}</span>`;
  };
  const chipPrio = (p) => `<span class="prio prio-${p}" title="Prioridad ${p}">${p}</span>`;

  // ---------- HOY ----------
  $("#fecha-hoy").textContent = new Date().toLocaleDateString("es-UY", { weekday: "long", day: "numeric", month: "long" });

  function pintarPrioridades() {
    const activos = L.proyectos
      .filter((p) => p.estado !== "proxima" && p.estado !== "publicado")
      .sort((a, b) => ORDEN_PRIO[a.prioridad] - ORDEN_PRIO[b.prioridad])
      .slice(0, 4);
    $("#prioridades").innerHTML = activos
      .map(
        (p) => `
      <button class="prioridad" data-abrir="${p.id}">
        <div class="fila">${chipPrio(p.prioridad)} ${chipEstado(p.estado)}</div>
        <strong>${esc(p.nombre)}</strong>
        <span class="paso">${esc(p.proximoPaso || "Sin próximo paso definido")}</span>
      </button>`
      )
      .join("");
  }

  const form = $("#nueva-tarea");
  form.proyecto.innerHTML = `<option value="">Sin proyecto</option>` + L.proyectos.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join("");
  form.para.innerHTML = L.personas.map((p) => `<option value="${p.id}">${esc(p.nombre)}</option>`).join("") + `<option value="ambos">Ambos</option>`;
  form.para.value = yo;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = new FormData(form);
    tareas.push({
      id: "t" + Date.now(),
      texto: f.get("texto").trim(),
      proyecto: f.get("proyecto"),
      para: f.get("para"),
      prioridad: f.get("prioridad"),
      hecha: false,
    });
    guardarTareas();
    form.texto.value = "";
    pintarTareas();
  });

  $$("#filtro-tareas button").forEach((b) =>
    b.addEventListener("click", () => {
      filtro = b.dataset.f;
      $$("#filtro-tareas button").forEach((x) => x.classList.toggle("activo", x === b));
      pintarTareas();
    })
  );

  function tareaHTML(t) {
    const p = proyecto(t.proyecto);
    return `
    <li class="tarea ${t.hecha ? "hecha" : ""}" data-id="${t.id}">
      <input type="checkbox" ${t.hecha ? "checked" : ""} aria-label="Marcar como hecha">
      ${chipPrio(t.prioridad)}
      <span class="texto">${esc(t.texto)}</span>
      ${p ? `<button class="etiqueta" data-abrir="${p.id}">${esc(p.nombre)}</button>` : ""}
      <span class="para">${esc(persona(t.para).nombre)}</span>
      <button class="borrar" title="Borrar" aria-label="Borrar tarea">×</button>
    </li>`;
  }

  function pintarTareas() {
    const visibles = tareas.filter((t) => (filtro === "todas" ? true : filtro === "ambos" ? t.para === "ambos" : t.para === yo || t.para === "ambos"));
    const pend = visibles.filter((t) => !t.hecha).sort((a, b) => ORDEN_PRIO[a.prioridad] - ORDEN_PRIO[b.prioridad]);
    const hechas = visibles.filter((t) => t.hecha);
    $("#tareas").innerHTML = pend.length ? pend.map(tareaHTML).join("") : `<li class="vacio">Nada pendiente acá.</li>`;
    $("#tareas-hechas").innerHTML = hechas.map(tareaHTML).join("");
    $("#n-hechas").textContent = hechas.length;
  }

  document.addEventListener("change", (e) => {
    const li = e.target.closest(".tarea");
    if (!li || e.target.type !== "checkbox") return;
    const t = tareas.find((x) => x.id === li.dataset.id);
    t.hecha = e.target.checked;
    guardarTareas();
    pintarTareas();
  });

  // ---------- PROYECTOS ----------
  function carpetaHTML(p) {
    const resp = p.responsables.map((r) => persona(r).nombre).join(" · ");
    return `
    <button class="carpeta" data-abrir="${p.id}">
      <div class="fila">${chipEstado(p.estado)} ${chipPrio(p.prioridad)}</div>
      <h3>${esc(p.nombre)}</h3>
      <p>${esc(p.resumen)}</p>
      <span class="meta">${esc(p.cliente)}${resp ? " · " + esc(resp) : ""}</span>
    </button>`;
  }

  function pintarProyectos() {
    const q = $("#buscar").value.trim().toLowerCase();
    const lista = L.proyectos
      .filter((p) => p.estado !== "proxima")
      .filter((p) => !q || [p.nombre, p.cliente, p.resumen].join(" ").toLowerCase().includes(q))
      .sort((a, b) => ORDEN_PRIO[a.prioridad] - ORDEN_PRIO[b.prioridad]);
    $("#lista-proyectos").innerHTML = lista.map(carpetaHTML).join("") || `<p class="vacio">Sin resultados.</p>`;
    $("#lista-proximas").innerHTML = L.proyectos.filter((p) => p.estado === "proxima").map(carpetaHTML).join("") || `<p class="vacio">No hay próximas.</p>`;
  }
  $("#buscar").addEventListener("input", pintarProyectos);

  // ---------- DETALLE ----------
  const dlg = $("#detalle");
  const vacio = `<span class="falta">a completar</span>`;
  const campo = (etq, val) => `<div><dt>${etq}</dt><dd>${val ? esc(val) : vacio}</dd></div>`;

  function abrir(id) {
    const p = proyecto(id);
    if (!p) return;
    const tp = tareas.filter((t) => t.proyecto === id && !t.hecha);
    dlg.innerHTML = `
      <div class="detalle-cab">
        <div>
          <div class="fila">${chipEstado(p.estado)} ${chipPrio(p.prioridad)}</div>
          <h2>${esc(p.nombre)}</h2>
          <p class="sub">${esc(p.cliente)}</p>
        </div>
        <button class="cerrar" aria-label="Cerrar">×</button>
      </div>
      <p>${esc(p.resumen)}</p>
      ${p.proximoPaso ? `<p class="paso-dest"><strong>Próximo paso:</strong> ${esc(p.proximoPaso)}</p>` : ""}

      <h4>Enlaces</h4>
      ${p.enlaces.length ? `<ul class="enlaces">${p.enlaces.map((e) => `<li><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.nombre)} ↗</a></li>`).join("")}</ul>` : `<p>${vacio}</p>`}

      <h4>Tareas abiertas</h4>
      ${tp.length ? `<ul class="tareas mini">${tp.map(tareaHTML).join("")}</ul>` : `<p class="sub">Sin tareas abiertas.</p>`}

      <details>
        <summary>Accesos</summary>
        <p class="sub">Las claves no se guardan acá: solo dónde encontrarlas.</p>
        ${
          p.accesos.length
            ? `<table class="accesos"><thead><tr><th>Servicio</th><th>Usuario</th><th>Clave en</th></tr></thead><tbody>${p.accesos
                .map((a) => `<tr><td>${esc(a.servicio)}</td><td>${a.usuario ? esc(a.usuario) : vacio}</td><td>${a.dondeEstaLaClave ? esc(a.dondeEstaLaClave) : vacio}</td></tr>`)
                .join("")}</tbody></table>`
            : `<p>${vacio}</p>`
        }
      </details>

      <details>
        <summary>Ficha técnica</summary>
        <dl class="ficha">
          ${campo("Cobro", p.ficha.cobro)}
          ${campo("Fecha de entrega", p.ficha.fechaEntrega)}
          ${campo("Hosting", p.ficha.hosting)}
          ${campo("Dominio", p.ficha.dominio)}
          ${campo("Stack", p.ficha.stack)}
          ${campo("Versión", p.ficha.version)}
        </dl>
        ${p.notas ? `<p class="sub">${esc(p.notas)}</p>` : ""}
      </details>`;
    dlg.showModal();
  }

  document.addEventListener("click", (e) => {
    const borrar = e.target.closest(".borrar");
    if (borrar) {
      const id = borrar.closest(".tarea").dataset.id;
      tareas = tareas.filter((t) => t.id !== id);
      guardarTareas();
      pintarTareas();
      if (dlg.open) dlg.close();
      return;
    }
    const a = e.target.closest("[data-abrir]");
    if (a) return abrir(a.dataset.abrir);
    if (e.target.closest(".cerrar") || e.target === dlg) dlg.close();
  });

  // ---------- inicio ----------
  pintarPrioridades();
  pintarTareas();
  pintarProyectos();
  const inicial = location.hash.slice(1);
  if (["hoy", "proyectos", "proximas"].includes(inicial)) mostrarVista(inicial);
})();
