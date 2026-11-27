import {
  db, esc, escudo, htmlLlave, nombreFase, fasesPara, COLORES,
  sincronizarHora, segundosPartido, formatoReloj, tiempoLabel,
} from "./core.js";

const $ = (s) => document.querySelector(s);
const leer = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const guardar = (k, v) => { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch {} };

let clave = leer("ngn-clave");
let equipos = [], partidos = [], ajustes = { half_minutes: 20, registration_open: true };

async function admin(accion, datos = {}) {
  const { data, error } = await db.rpc("ngn_admin", { p_key: clave, p_action: accion, p_data: datos });
  if (error) return { ok: false, error: "Sin conexión con el servidor." };
  return data;
}

let tToast;
function toast(msg, mal = false) {
  const t = $("#toast");
  t.textContent = msg; t.classList.toggle("mal", mal); t.hidden = false;
  clearTimeout(tToast); tToast = setTimeout(() => (t.hidden = true), 2600);
}
async function hacer(accion, datos, okMsg) {
  const r = await admin(accion, datos);
  if (!r?.ok) { toast(r?.error || "Algo falló.", true); return false; }
  if (okMsg) toast(okMsg);
  await cargar();
  return true;
}

/* ---------- Login ---------- */
$("#form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  clave = $("#clave").value.trim();
  const r = await admin("login");
  if (!r?.ok) { $("#e-clave").textContent = r?.error || "No se pudo entrar."; return; }
  guardar("ngn-clave", clave);
  entrar();
});
$("#salir").addEventListener("click", () => { guardar("ngn-clave", null); location.reload(); });

async function entrar() {
  $("#login").hidden = true; $("#app").hidden = false;
  await sincronizarHora();
  await cargar();
  db.channel("ngn-admin")
    .on("postgres_changes", { event: "*", schema: "public", table: "ngn_matches" }, () => programar())
    .on("postgres_changes", { event: "*", schema: "public", table: "ngn_teams" }, () => programar())
    .subscribe();
  setInterval(tic, 1000);
  setInterval(() => { if (!document.hidden && !modal.open) cargar(); }, 20000); // trae inscripciones nuevas
}
let tCarga;
const programar = () => { clearTimeout(tCarga); tCarga = setTimeout(cargar, 250); };

async function cargar() {
  const [eq, pa, cf] = await Promise.all([
    admin("list_teams"),
    db.from("ngn_matches").select("*").order("round").order("slot"),
    db.from("ngn_settings").select("*").eq("id", 1).maybeSingle(),
  ]);
  if (!eq?.ok) { toast(eq?.error || "No se pudo cargar.", true); if (/clave/i.test(eq?.error)) { guardar("ngn-clave", null); location.reload(); } return; }
  equipos = eq.teams; partidos = pa.data || []; if (cf.data) ajustes = cf.data;
  pintar();
}

/* ---------- Tabs ---------- */
const tabs = [...document.querySelectorAll(".tab")];
function abrirTab(tab) {
  tabs.forEach((t) => {
    const sel = t === tab;
    t.setAttribute("aria-selected", sel); t.tabIndex = sel ? 0 : -1;
    document.getElementById(t.getAttribute("aria-controls")).hidden = !sel;
  });
}
tabs.forEach((t, i) => {
  t.addEventListener("click", () => abrirTab(t));
  t.addEventListener("keydown", (e) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; abrirTab(n); n.focus(); }
  });
});

/* ---------- Pintar ---------- */
const mapa = () => Object.fromEntries(equipos.map((t) => [t.id, t]));

function pintar() {
  pintarEquipos(); pintarLlave(); pintarPartidos();
  if (document.activeElement?.id !== "a-minutos") $("#a-minutos").value = ajustes.half_minutes;
  $("#a-insc").value = String(ajustes.registration_open);
}

function pintarEquipos() {
  const ap = equipos.filter((t) => t.status === "aprobado").length;
  const pe = equipos.length - ap;
  $("#eq-resumen").textContent = `${ap} confirmados · ${pe} pendientes`;
  const orden = [...equipos].sort((a, b) => (a.status === b.status ? 0 : a.status === "pendiente" ? -1 : 1));
  $("#lista-equipos").innerHTML = orden.length ? orden.map((t) => `
    <div class="item">
      ${escudo(t)}
      <div>
        <h3>${esc(t.name)}<span class="estado ${t.status}">${t.status === "aprobado" ? "Confirmado" : "Pendiente"}</span></h3>
        <p>${t.captain ? `Capitán: ${esc(t.captain)}` : "Sin capitán"}${t.phone ? ` · <a href="https://wa.me/${esc(t.phone.replace(/\D/g, ""))}" target="_blank" rel="noopener">${esc(t.phone)}</a>` : ""}${t.players?.length ? ` · ${t.players.length} jugadores` : ""}</p>
      </div>
      <div class="acciones">
        ${t.status === "pendiente"
          ? `<button class="btn-mini ok" data-ap="${t.id}">Confirmar pago</button>`
          : `<button class="btn-mini" data-pe="${t.id}">Pendiente</button>`}
        <button class="btn-mini" data-ed="${t.id}">Editar</button>
        <button class="btn-mini peligro" data-del="${t.id}" aria-label="Eliminar ${esc(t.name)}">Eliminar</button>
      </div>
    </div>`).join("") : `<p style="margin:0;color:var(--tenue)">Todavía no hay equipos. Añade uno o espera las inscripciones de la web.</p>`;
}

$("#lista-equipos").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.ap) hacer("set_status", { id: b.dataset.ap, status: "aprobado" }, "Equipo confirmado");
  if (b.dataset.pe) hacer("set_status", { id: b.dataset.pe, status: "pendiente" }, "Equipo pasado a pendiente");
  if (b.dataset.ed) abrirModal(equipos.find((t) => t.id === b.dataset.ed));
  if (b.dataset.del) {
    const t = equipos.find((x) => x.id === b.dataset.del);
    if (confirm(`¿Eliminar a "${t.name}"? No se puede deshacer.`)) hacer("delete_team", { id: t.id }, "Equipo eliminado");
  }
});

/* ---------- Modal de equipo ---------- */
const modal = $("#modal-equipo");
$("#m-colores").innerHTML = COLORES.map((c) =>
  `<label><input type="radio" name="m-color" value="${c}" aria-label="Color ${c}"><span style="--c:${c}"></span></label>`).join("");
function abrirModal(t) {
  $("#m-titulo").textContent = t ? "Editar equipo" : "Nuevo equipo";
  $("#m-id").value = t?.id || "";
  $("#m-nombre").value = t?.name || "";
  $("#m-sigla").value = t?.short || "";
  $("#m-estado").value = t?.status || "aprobado";
  $("#m-capitan").value = t?.captain || "";
  $("#m-telefono").value = t?.phone || "";
  $("#m-jugadores").value = (t?.players || []).join("\n");
  const color = t?.color || COLORES[0];
  const radio = [...document.querySelectorAll('[name="m-color"]')].find((r) => r.value === color);
  if (radio) radio.checked = true; else document.querySelector('[name="m-color"]').checked = true;
  modal.showModal();
  $("#m-nombre").focus();
}
$("#nuevo-equipo").addEventListener("click", () => abrirModal(null));
$("#m-cancelar").addEventListener("click", () => modal.close());
$("#form-equipo").addEventListener("submit", async (e) => {
  e.preventDefault();
  if ($("#m-nombre").value.trim().length < 2) { toast("Escribe el nombre del equipo.", true); return; }
  const ok = await hacer("save_team", {
    id: $("#m-id").value, name: $("#m-nombre").value, short: $("#m-sigla").value, status: $("#m-estado").value,
    captain: $("#m-capitan").value, phone: $("#m-telefono").value,
    color: document.querySelector('[name="m-color"]:checked')?.value,
    players: $("#m-jugadores").value.split("\n"),
  }, "Equipo guardado");
  if (ok) modal.close();
});

/* ---------- Llave ---------- */
function pintarLlave() {
  const ap = equipos.filter((t) => t.status === "aprobado").length;
  const f = fasesPara(ap);
  $("#llave-info").innerHTML = ap < 2
    ? "Necesitas al menos 2 equipos confirmados para sortear."
    : `Con <b>${ap}</b> equipos confirmados la llave es de ${f.tam}: se parte en <b>${f.fases[0]}</b>${f.libres ? ` y <b>${f.libres}</b> ${f.libres === 1 ? "equipo pasa" : "equipos pasan"} libre a la siguiente fase` : ""}. El sorteo es al azar.`;
  $("#admin-llave").innerHTML = partidos.length ? htmlLlave(partidos, mapa()) : `<p style="margin:0;color:var(--tenue)">La llave aún no se sortea.</p>`;
}
$("#sortear").addEventListener("click", () => {
  if (partidos.length && !confirm("Ya hay una llave. ¿Sortear de nuevo? Se reemplaza la actual.")) return;
  hacer("generate_bracket", {}, "Llave sorteada");
});
$("#borrar-llave").addEventListener("click", () => {
  if (confirm("¿Borrar la llave completa, con marcadores y resultados?")) hacer("reset_bracket", {}, "Llave borrada");
});

/* ---------- Partidos: marcador y reloj ---------- */
function pintarPartidos() {
  const cont = $("#p-partidos");
  const m = mapa();
  const penales = {};
  cont.querySelectorAll("[data-pen]").forEach((i) => { if (i.value !== "") penales[i.id] = i.value; });
  requestAnimationFrame(() => Object.entries(penales).forEach(([k, v]) => { const i = document.getElementById(k); if (i) i.value = v; }));
  const jugables = partidos.filter((p) => !p.is_bye && p.team_a && p.team_b);
  if (!partidos.length) {
    cont.innerHTML = `<div class="tarjeta"><h2>Partidos</h2><p>Primero sortea la llave en la pestaña <b>Llave</b>.</p></div>`;
    return;
  }
  const prioridad = { en_juego: 0, pendiente: 1, finalizado: 2 };
  jugables.sort((a, b) => prioridad[a.status] - prioridad[b.status] || a.round - b.round || a.slot - b.slot);
  const conteo = {}; partidos.forEach((p) => (conteo[p.round] = (conteo[p.round] || 0) + 1));
  cont.innerHTML = jugables.length ? jugables.map((p) => {
    const a = m[p.team_a], b = m[p.team_b];
    const fin = p.status === "finalizado";
    const empate = p.score_a === p.score_b;
    return `<article class="tarjeta ctrl-partido" data-id="${p.id}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <span class="chip ${p.status === "en_juego" ? "rojo" : ""}">${p.status === "en_juego" ? '<span class="punto"></span>' : ""}${nombreFase(conteo[p.round])} · ${fin ? "Terminado" : p.status === "en_juego" ? "En juego" : "Por jugar"}</span>
        <span class="reloj" data-reloj="${p.id}"><small>${tiempoLabel(p)}</small><span>${formatoReloj(segundosPartido(p))}</span></span>
      </div>
      <div class="ctrl-goles">
        <div class="ctrl-equipo">${escudo(a)}<h3>${esc(a?.name)}</h3><span class="num">${p.score_a}</span>
          ${fin ? "" : `<div class="botones"><button class="btn-mini" data-gol="a" data-d="-1" aria-label="Quitar gol a ${esc(a?.name)}">−</button><button class="btn-mini ok" data-gol="a" data-d="1" aria-label="Gol de ${esc(a?.name)}">+</button></div>`}</div>
        <span class="display" style="font-size:40px;color:var(--tenue)">vs</span>
        <div class="ctrl-equipo">${escudo(b)}<h3>${esc(b?.name)}</h3><span class="num">${p.score_b}</span>
          ${fin ? "" : `<div class="botones"><button class="btn-mini" data-gol="b" data-d="-1" aria-label="Quitar gol a ${esc(b?.name)}">−</button><button class="btn-mini ok" data-gol="b" data-d="1" aria-label="Gol de ${esc(b?.name)}">+</button></div>`}</div>
      </div>
      ${fin ? `<div class="ctrl-reloj"><p style="margin:0;color:var(--tenue)">Ganó <b style="color:#fff">${esc(m[p.winner]?.name)}</b>${p.pens_a != null ? ` en penales (${p.pens_a}–${p.pens_b})` : ""}.</p><button class="btn-mini" data-op="undo">Corregir resultado</button></div>` : `
      <div class="ctrl-reloj">
        ${p.clock_running ? `<button class="btn btn-sm btn-azul" data-op="pause">Pausar reloj</button>` : `<button class="btn btn-sm" data-op="start">${segundosPartido(p) ? "Reanudar reloj" : "Iniciar partido"}</button>`}
        <button class="btn-mini" data-op="next_period">Siguiente tiempo</button>
        <button class="btn-mini" data-op="reset">Reiniciar reloj</button>
      </div>
      ${empate ? `<div class="pen-inputs"><span style="color:var(--tenue)">Si termina empatado, penales:</span>
        <label class="sr" for="pa-${p.id}">Penales ${esc(a?.name)}</label><input id="pa-${p.id}" type="number" min="0" inputmode="numeric" data-pen="a" placeholder="${esc(a?.short || "A")}">
        <span>–</span>
        <label class="sr" for="pb-${p.id}">Penales ${esc(b?.name)}</label><input id="pb-${p.id}" type="number" min="0" inputmode="numeric" data-pen="b" placeholder="${esc(b?.short || "B")}"></div>` : ""}
      <div class="ctrl-reloj"><button class="btn btn-sm btn-ghost" data-op="finish">Terminar partido</button></div>`}
    </article>`;
  }).join("") : `<div class="tarjeta"><h2>Partidos</h2><p>No hay partidos con ambos equipos definidos todavía.</p></div>`;
}

$("#p-partidos").addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const card = b.closest("[data-id]"); const id = card?.dataset.id; if (!id) return;
  const p = partidos.find((x) => x.id === id);
  if (b.dataset.gol) {
    const k = b.dataset.gol === "a" ? "score_a" : "score_b";
    p[k] = Math.max(0, p[k] + Number(b.dataset.d));
    if (p.status === "pendiente") p.status = "en_juego";
    pintarPartidos();
    const r = await admin("score", { id, score_a: p.score_a, score_b: p.score_b });
    if (!r?.ok) { toast(r?.error || "No se guardó el gol.", true); cargar(); }
    return;
  }
  const op = b.dataset.op;
  if (op === "finish") {
    const pa = card.querySelector('[data-pen="a"]')?.value, pb = card.querySelector('[data-pen="b"]')?.value;
    if (!confirm("¿Terminar el partido con este resultado?")) return;
    hacer("finish", { id, ...(pa !== undefined && pa !== "" ? { pens_a: Number(pa) } : {}), ...(pb !== undefined && pb !== "" ? { pens_b: Number(pb) } : {}) }, "Partido terminado");
  } else if (op === "undo") {
    if (confirm("¿Reabrir este partido para corregir el resultado?")) hacer("undo", { id }, "Partido reabierto");
  } else if (op === "reset") {
    if (confirm("¿Reiniciar el reloj a 00:00?")) hacer("clock", { id, op });
  } else if (op) {
    hacer("clock", { id, op });
  }
});

function tic() {
  document.querySelectorAll("[data-reloj]").forEach((el) => {
    const p = partidos.find((x) => x.id === el.dataset.reloj);
    if (!p) return;
    const s = segundosPartido(p);
    el.lastElementChild.textContent = formatoReloj(s);
    const limite = p.period * ajustes.half_minutes * 60;
    el.style.color = p.clock_running && s >= limite ? "#ff8b98" : "";
  });
}

/* ---------- Ajustes ---------- */
$("#form-ajustes").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nueva = $("#a-clave").value;
  const ok = await hacer("settings", {
    half_minutes: Number($("#a-minutos").value), registration_open: $("#a-insc").value === "true", new_key: nueva,
  }, "Ajustes guardados");
  if (ok && nueva) { clave = nueva; guardar("ngn-clave", nueva); $("#a-clave").value = ""; }
});

/* ---------- Arranque ---------- */
if (clave) {
  const r = await admin("login");
  if (r?.ok) entrar(); else guardar("ngn-clave", null);
}
