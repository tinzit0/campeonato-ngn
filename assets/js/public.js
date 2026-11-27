import {
  cargarPublico, enVivo, esc, escudo, htmlLlave, fasesPara, nombreFase, COLORES, db,
  sincronizarHora, segundosPartido, formatoReloj, tiempoLabel, ahora,
} from "./core.js";

const $ = (s) => document.querySelector(s);
const INICIO = new Date("2026-12-19T16:00:00-03:00").getTime();
let estado = { equipos: [], partidos: [], ajustes: {} };

/* ---------- Nav ---------- */
const nav = $("#nav");
const menuBtn = $(".menu-btn");
const alScroll = () => nav.classList.toggle("solida", window.scrollY > 24);
window.addEventListener("scroll", alScroll, { passive: true });
alScroll();
menuBtn.addEventListener("click", () => {
  const abierta = nav.classList.toggle("abierta");
  menuBtn.setAttribute("aria-expanded", abierta);
  menuBtn.setAttribute("aria-label", abierta ? "Cerrar menú" : "Abrir menú");
  document.body.style.overflow = abierta ? "hidden" : "";
});
$("#menu").addEventListener("click", (e) => {
  if (e.target.closest("a") && nav.classList.contains("abierta")) menuBtn.click();
});

/* ---------- Cuenta regresiva ---------- */
function cuenta() {
  const el = $("#cuenta");
  const falta = INICIO - ahora();
  if (falta <= 0) {
    el.innerHTML = `<div style="flex:1;text-align:left"><b>¡A la cancha!</b><span>El campeonato ya comenzó</span></div>`;
    return;
  }
  const d = Math.floor(falta / 864e5), h = Math.floor((falta % 864e5) / 36e5), m = Math.floor((falta % 36e5) / 6e4), s = Math.floor((falta % 6e4) / 1e3);
  el.innerHTML = [[d, "días"], [h, "horas"], [m, "min"], [s, "seg"]]
    .map(([v, l]) => `<div><b>${String(v).padStart(2, "0")}</b><span>${l}</span></div>`).join("");
}

/* ---------- Flyer ---------- */
function pintarFlyer() {
  const aprobados = estado.equipos.filter((t) => t.status === "aprobado");
  const f = fasesPara(aprobados.length);
  $("#resumen-equipos").innerHTML =
    `<span class="chip"><b>${aprobados.length}</b> ${aprobados.length === 1 ? "equipo" : "equipos"}</span>` +
    (f.fases ? `<span class="chip rojo">Se parte en ${f.fases[0]}</span>` : "");
  if (!aprobados.length) {
    $("#flyer").innerHTML = `<div class="vacio" style="grid-column:1/-1"><strong>Aún no hay equipos confirmados</strong>Los equipos aparecen aquí apenas la organización confirma su inscripción.<br><a class="btn" href="#inscripcion">Inscribir mi equipo</a></div>`;
    return;
  }
  $("#flyer").innerHTML = aprobados.map((t, i) => `
    <article class="equipo" style="--c:${esc(t.color)};animation-delay:${Math.min(i * 40, 400)}ms">
      <span class="num" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span>
      ${escudo(t)}
      <h3>${esc(t.name)}</h3>
      ${t.captain ? `<p class="cap">Capitán: <b>${esc(t.captain)}</b></p>` : ""}
      ${t.players?.length ? `<div class="plantel">${t.players.slice(0, 8).map((p) => `<span>${esc(p)}</span>`).join("")}${t.players.length > 8 ? `<span>+${t.players.length - 8}</span>` : ""}</div>` : ""}
    </article>`).join("");
}

/* ---------- Marcadores ---------- */
function marcador(p, mapa, etiqueta) {
  const a = mapa[p.team_a], b = mapa[p.team_b];
  const rondaN = estado.partidos.filter((x) => x.round === p.round).length;
  const enJuego = p.status === "en_juego";
  return `<article class="marcador">
    <div class="marcador-top">
      <span class="chip ${enJuego ? "rojo" : ""}">${enJuego ? '<span class="punto"></span>' : ""}${esc(etiqueta)} · ${nombreFase(rondaN)}</span>
      ${enJuego || p.status === "finalizado" ? `<span class="reloj" data-reloj="${p.id}"><small>${tiempoLabel(p)}</small><span>${formatoReloj(segundosPartido(p))}</span></span>` : `<span class="reloj"><small>Por jugar</small><span>00:00</span></span>`}
    </div>
    <div class="marcador-fila">
      <div class="lado">${escudo(a)}<h3>${esc(a?.name || "Por definir")}</h3></div>
      <div class="goles" aria-label="Marcador ${p.score_a} a ${p.score_b}">${p.score_a}<i>–</i>${p.score_b}</div>
      <div class="lado der">${escudo(b)}<h3>${esc(b?.name || "Por definir")}</h3></div>
    </div>
    ${p.pens_a != null ? `<p class="pens">Penales: ${p.pens_a} – ${p.pens_b}</p>` : ""}
  </article>`;
}

function pintarVivo(mapa) {
  const ps = estado.partidos;
  const cont = $("#marcadores");
  if (!ps.length) {
    cont.innerHTML = `<div class="vacio"><strong>Todavía no se sortea la llave</strong>El día del campeonato aquí vas a ver el marcador y el reloj de cada partido, minuto a minuto.</div>`;
    return;
  }
  const final = ps.find((p) => p.round === Math.max(...ps.map((x) => x.round)));
  if (final?.winner && final.status === "finalizado") {
    const c = mapa[final.winner];
    cont.innerHTML = `<div class="campeon">${escudo(c)}<p>Campeón Nonguen 100 años</p><h3>${esc(c?.name)}</h3></div>` + marcador(final, mapa, "Final jugada");
    return;
  }
  const vivos = ps.filter((p) => p.status === "en_juego");
  if (vivos.length) { cont.innerHTML = vivos.map((p) => marcador(p, mapa, "En vivo")).join(""); return; }
  const prox = ps.find((p) => p.status === "pendiente" && p.team_a && p.team_b);
  cont.innerHTML = prox
    ? marcador(prox, mapa, "Próximo partido")
    : `<div class="vacio"><strong>Esperando el próximo cruce</strong>Apenas se definan los rivales aparece aquí.</div>`;
}

/* ---------- Llave ---------- */
function pintarLlave(mapa) {
  const aprobados = estado.equipos.filter((t) => t.status === "aprobado").length;
  const ps = estado.partidos;
  let fases, activa;
  if (ps.length) {
    const conteo = {};
    ps.forEach((p) => (conteo[p.round] = (conteo[p.round] || 0) + 1));
    fases = Object.keys(conteo).sort((a, b) => a - b).map((r) => nombreFase(conteo[r]));
    const enCurso = ps.find((p) => p.status !== "finalizado");
    activa = enCurso ? nombreFase(conteo[enCurso.round]) : "Final";
  } else {
    const f = fasesPara(Math.max(aprobados, 2));
    fases = f.fases; activa = fases[0];
  }
  const todas = ["Octavos de final", "Cuartos de final", "Semifinal", "Final"];
  const lista = fases.length > 4 ? fases : todas;
  $("#formato").innerHTML = lista.map((f) => {
    const usa = fases.includes(f);
    return `<div class="fase ${f === activa ? "activa" : ""}" ${usa ? "" : 'style="opacity:.45"'}>${f}<small>${f === activa ? (ps.length ? "Fase en juego" : "Fase de inicio") : usa ? "Se juega" : "No se juega"}</small></div>`;
  }).join("");

  $("#llave-cont").innerHTML = ps.length
    ? htmlLlave(ps, mapa)
    : `<div class="vacio"><strong>Llave por sortear</strong>Con ${aprobados} ${aprobados === 1 ? "equipo confirmado" : "equipos confirmados"} el torneo partiría en ${fasesPara(Math.max(aprobados, 2)).fases[0].toLowerCase()}. El sorteo se hace al cerrar las inscripciones.</div>`;
}

function pintar() {
  const mapa = Object.fromEntries(estado.equipos.map((t) => [t.id, t]));
  pintarFlyer();
  pintarVivo(mapa);
  pintarLlave(mapa);
  const cerrado = estado.ajustes.registration_open === false;
  $("#f-enviar").disabled = cerrado;
  if (cerrado) mostrarAviso("Las inscripciones están cerradas.", false);
}

async function refrescar() {
  try {
    estado = await cargarPublico();
    pintar();
  } catch (e) {
    console.error(e);
  }
}

/* Relojes: se actualizan cada segundo sin repintar todo */
function tic() {
  cuenta();
  document.querySelectorAll("[data-reloj]").forEach((el) => {
    const p = estado.partidos.find((x) => x.id === el.dataset.reloj);
    if (p) el.lastElementChild.textContent = formatoReloj(segundosPartido(p));
  });
}

/* ---------- Formulario ---------- */
const form = $("#form-inscripcion");
$("#colores").innerHTML = COLORES.map((c, i) =>
  `<label><input type="radio" name="color" value="${c}" ${i === 0 ? "checked" : ""} aria-label="Color ${c}"><span style="--c:${c}"></span></label>`).join("");

function mostrarAviso(txt, ok) {
  const a = $("#form-aviso");
  a.textContent = txt; a.className = `aviso ${ok ? "ok" : "mal"}`; a.hidden = false;
}
function errorCampo(id, msg) {
  const el = document.getElementById(`e-${id}`);
  el.textContent = msg || "";
  el.closest(".campo").classList.toggle("invalido", !!msg);
  document.getElementById(`f-${id}`).setAttribute("aria-invalid", msg ? "true" : "false");
  if (msg) document.getElementById(`f-${id}`).setAttribute("aria-describedby", `e-${id}`);
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const nombre = form.nombre.value.trim(), capitan = form.capitan.value.trim(), tel = form.telefono.value.trim();
  errorCampo("nombre", nombre.length < 2 ? "Escribe el nombre del equipo." : "");
  errorCampo("capitan", capitan.length < 2 ? "Escribe el nombre del capitán." : "");
  errorCampo("telefono", tel.replace(/\D/g, "").length < 8 ? "Escribe un teléfono válido." : "");
  const primero = form.querySelector('[aria-invalid="true"]');
  if (primero) { primero.focus(); return; }

  const btn = $("#f-enviar");
  btn.disabled = true; btn.textContent = "Enviando…";
  const jugadores = form.jugadores.value.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 25);
  const { data, error } = await db.rpc("ngn_register_team", {
    p_name: nombre, p_captain: capitan, p_phone: tel, p_color: form.color.value, p_players: jugadores,
  });
  btn.disabled = false; btn.textContent = "Enviar inscripción";
  if (error || !data?.ok) {
    const msg = data?.error || "No se pudo enviar. Revisa tu conexión e intenta de nuevo.";
    if (/nombre/i.test(msg)) errorCampo("nombre", msg); else mostrarAviso(msg, false);
    return;
  }
  form.reset();
  mostrarAviso(`¡Listo! "${nombre}" quedó inscrito como pendiente. La organización te contactará para confirmar el pago.`, true);
});

/* ---------- Arranque ---------- */
await sincronizarHora();
cuenta();
await refrescar();
enVivo(refrescar);
setInterval(tic, 1000);
setInterval(refrescar, 30000); // respaldo si se corta el tiempo real
document.addEventListener("visibilitychange", () => { if (!document.hidden) { sincronizarHora(); refrescar(); } });
