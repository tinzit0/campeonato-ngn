import {
  cargarPublico, enVivo, esc, escudo, htmlLlave, fasesPara, nombreFase,
  sincronizarHora, segundosPartido, formatoReloj, tiempoLabel, ahora,
} from "./core.js?v=20261127c";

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
    $("#flyer").innerHTML = `<div class="vacio" style="grid-column:1/-1"><img class="vacio-emblema" src="assets/img/emblema-dinastia.webp" width="234" height="303" alt=""><strong>Aún no hay equipos confirmados</strong>La organización está armando la lista. Apenas se sumen los equipos, aparecen aquí con sus colores.</div>`;
    return;
  }
  $("#flyer").innerHTML = aprobados.map((t, i) => `
    <article class="equipo" style="--c:${esc(t.color)};animation-delay:${Math.min(i * 40, 400)}ms">
      <span class="num" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span>
      ${escudo(t)}
      <h3>${esc(t.name)}</h3>
      <img class="sello" src="assets/img/ngn.webp" width="301" height="147" alt="">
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
    fases = f.fases; activa = aprobados >= 2 ? fases[0] : null;
  }
  const todas = ["Octavos de final", "Cuartos de final", "Semifinal", "Final"];
  const lista = fases.length > 4 ? fases : todas;
  $("#formato").innerHTML = lista.map((f) => {
    const usa = fases.includes(f);
    return `<div class="fase ${f === activa ? "activa" : ""}" ${usa || !activa ? "" : 'style="opacity:.45"'}>${f}<small>${f === activa ? (ps.length ? "Fase en juego" : "Fase de inicio") : !activa ? "Según equipos" : usa ? "Se juega" : "No se juega"}</small></div>`;
  }).join("");

  $("#llave-cont").innerHTML = ps.length
    ? htmlLlave(ps, mapa)
    : aprobados < 2
    ? `<div class="vacio"><strong>Llave por sortear</strong>La llave se arma apenas la organización sume los equipos. Con 2 es final directa, con 3 o 4 se parte en semifinal, hasta 8 en cuartos y hasta 16 en octavos.</div>`
    : `<div class="vacio"><strong>Llave por sortear</strong>Con ${aprobados} ${aprobados === 1 ? "equipo" : "equipos"} el torneo partiría en ${fasesPara(Math.max(aprobados, 2)).fases[0].toLowerCase()}. El sorteo lo hace la organización antes del primer partido.</div>`;
}

function pintar() {
  const mapa = Object.fromEntries(estado.equipos.map((t) => [t.id, t]));
  pintarFlyer();
  pintarVivo(mapa);
  pintarLlave(mapa);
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

/* ---------- Videos de la cancha ---------- */
const sinMovimiento = matchMedia("(prefers-reduced-motion: reduce)").matches;
document.querySelectorAll(".g-video").forEach((fig) => {
  const v = fig.querySelector("video"), b = fig.querySelector(".g-play");
  let pausadoPorUsuario = sinMovimiento;
  const marcar = () => {
    const parado = v.paused;
    b.setAttribute("aria-pressed", String(parado));
    b.setAttribute("aria-label", parado ? "Reproducir video" : "Pausar video");
  };
  v.addEventListener("play", marcar); v.addEventListener("pause", marcar); marcar();
  b.addEventListener("click", () => {
    if (v.paused) { pausadoPorUsuario = false; v.play().catch(() => {}); }
    else { pausadoPorUsuario = true; v.pause(); }
  });
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !pausadoPorUsuario) v.play().catch(() => {});
    else if (!e.isIntersecting) v.pause();
  }, { threshold: 0.35 }).observe(fig);
});

/* ---------- Canción: Pasión Infinita ---------- */
const musica = $("#musica"), cancion = $("#cancion"), btnMusica = musica.querySelector(".musica-btn");
const leerPref = () => { try { return localStorage.getItem("ngn-musica"); } catch { return null; } };
const guardarPref = (v) => { try { localStorage.setItem("ngn-musica", v); } catch {} };
cancion.volume = 0.55;
const pintarMusica = () => {
  const suena = !cancion.paused;
  musica.classList.toggle("sonando", suena);
  btnMusica.setAttribute("aria-pressed", String(suena));
  btnMusica.setAttribute("aria-label", suena ? "Pausar Pasión Infinita" : "Reproducir Pasión Infinita");
};
cancion.addEventListener("play", pintarMusica);
cancion.addEventListener("pause", pintarMusica);
btnMusica.addEventListener("click", (e) => {
  e.stopPropagation();
  if (cancion.paused) { guardarPref("on"); cancion.play().catch(() => {}); }
  else { guardarPref("off"); cancion.pause(); }
});
// El navegador no deja sonar música sin un toque previo: se intenta al cargar y, si no, al primer toque en la página.
if (leerPref() !== "off") {
  cancion.play().catch(() => {
    const alPrimerToque = (e) => {
      if (e.target.closest?.(".musica, .g-play, video")) return;
      if (leerPref() !== "off" && cancion.paused) cancion.play().catch(() => {});
    };
    window.addEventListener("pointerdown", alPrimerToque, { once: true, capture: true });
    window.addEventListener("keydown", alPrimerToque, { once: true, capture: true });
  });
}

/* ---------- Arranque ---------- */
await sincronizarHora();
cuenta();
await refrescar();
enVivo(refrescar);
setInterval(tic, 1000);
setInterval(refrescar, 30000); // respaldo si se corta el tiempo real
document.addEventListener("visibilitychange", () => { if (!document.hidden) { sincronizarHora(); refrescar(); } });
