// Lógica compartida: conexión a Supabase, datos, reloj y llave.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";

const SUPABASE_URL = "https://kxldsjodgfonrrlwjbws.supabase.co";
const SUPABASE_KEY = "sb_publishable_J5s_2YqtASIYSqu2k00SGA_copdr39x"; // clave pública (solo lectura + funciones permitidas)

export const db = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const COLORES = ["#0b3fa8", "#e0142c", "#111827", "#f5f5f5", "#16a34a", "#f59e0b", "#0ea5e9", "#ea580c", "#7f1d1d", "#14532d"];

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const sigla = (t) => {
  if (!t) return "?";
  if (t.short) return t.short.slice(0, 3);
  const palabras = t.name.trim().split(/\s+/).filter(Boolean);
  if (palabras.length > 1) return palabras.slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  return t.name.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase();
};

// Contraste del texto sobre el color del equipo
export const tintaSobre = (hex) => {
  const n = parseInt((hex || "#0b3fa8").slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (r * 299 + g * 587 + b * 114) / 1000 > 165 ? "#061a5c" : "#ffffff";
};

export const escudo = (t, extra = "") => {
  const c = t?.color || "#334";
  return `<span class="escudo ${extra}" style="--c:${esc(c)};color:${tintaSobre(c)}" aria-hidden="true">${esc(sigla(t))}</span>`;
};

// Nombre de la fase según cuántos partidos tiene esa ronda
export const nombreFase = (partidos) =>
  ({ 1: "Final", 2: "Semifinal", 4: "Cuartos de final", 8: "Octavos de final", 16: "Dieciseisavos", 32: "Treintaidosavos" }[partidos] ||
  `Ronda de ${partidos * 2}`);

// Fases que se jugarán con N equipos
export const fasesPara = (n) => {
  if (n < 2) return [];
  let tam = 2;
  while (tam < n) tam *= 2;
  const fases = [];
  for (let m = tam / 2; m >= 1; m /= 2) fases.push(nombreFase(m));
  return { tam, fases, libres: tam - n };
};

// Diferencia entre el reloj del servidor y el del teléfono
let desfase = 0;
export async function sincronizarHora() {
  try {
    const t0 = Date.now();
    const { data } = await db.rpc("ngn_now");
    const t1 = Date.now();
    if (data) desfase = new Date(data).getTime() - (t0 + t1) / 2;
  } catch {}
}
export const ahora = () => Date.now() + desfase;

export const segundosPartido = (m) => {
  let s = m.clock_base || 0;
  if (m.clock_running && m.clock_started_at) s += Math.max(0, Math.floor((ahora() - new Date(m.clock_started_at).getTime()) / 1000));
  return s;
};
export const formatoReloj = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
export const tiempoLabel = (m) => (m.period === 1 ? "1er tiempo" : m.period === 2 ? "2do tiempo" : `Alargue ${m.period - 2}`);

export async function cargarPublico() {
  const [eq, pa, cf] = await Promise.all([
    db.from("ngn_teams").select("id,name,short,color,captain,players,status,created_at").order("created_at"),
    db.from("ngn_matches").select("*").order("round").order("slot"),
    db.from("ngn_settings").select("*").eq("id", 1).maybeSingle(),
  ]);
  if (eq.error || pa.error) throw eq.error || pa.error;
  return { equipos: eq.data || [], partidos: pa.data || [], ajustes: cf.data || { half_minutes: 20, registration_open: true } };
}

// Escucha cambios en vivo y llama a fn (con un pequeño retardo para agrupar)
export function enVivo(fn) {
  let t;
  const avisar = () => { clearTimeout(t); t = setTimeout(fn, 150); };
  return db
    .channel("ngn-publico")
    .on("postgres_changes", { event: "*", schema: "public", table: "ngn_matches" }, avisar)
    .on("postgres_changes", { event: "*", schema: "public", table: "ngn_teams" }, avisar)
    .on("postgres_changes", { event: "*", schema: "public", table: "ngn_settings" }, avisar)
    .subscribe();
}

// Dibuja la llave (columnas por ronda)
export function htmlLlave(partidos, mapa) {
  if (!partidos.length) return "";
  const rondas = {};
  partidos.forEach((p) => (rondas[p.round] ||= []).push(p));
  const fila = (id, goles, pen, gana, pierde, libre) => {
    const t = mapa[id];
    if (!t) return `<div class="fila vacia"><span class="mini" style="--c:transparent"></span><span>${libre ? "Pasa libre" : "Por definir"}</span><b></b></div>`;
    return `<div class="fila ${gana ? "gana" : ""} ${pierde ? "pierde" : ""}"><span class="mini" style="--c:${esc(t.color)}"></span><span>${esc(t.name)}</span><b>${goles ?? ""}${pen != null ? ` <small>(${pen})</small>` : ""}</b></div>`;
  };
  return `<div class="llave">${Object.keys(rondas)
    .sort((a, b) => a - b)
    .map((r) => {
      const ps = rondas[r];
      return `<div class="ronda"><h3>${nombreFase(ps.length)}</h3><div class="ronda-partidos">${ps
        .map((p) => {
          const jugado = p.status !== "pendiente" && !p.is_bye;
          const ga = p.winner && p.winner === p.team_a, gb = p.winner && p.winner === p.team_b;
          return `<div class="cruce ${p.status === "en_juego" ? "vivo" : ""}">${p.status === "en_juego" ? '<span class="tag">En vivo</span>' : ""}<div class="cruce-caja">
            ${fila(p.team_a, jugado ? p.score_a : null, p.pens_a, ga, p.winner && !ga, false)}
            ${fila(p.team_b, jugado ? p.score_b : null, p.pens_b, gb, p.winner && !gb, p.is_bye)}
          </div></div>`;
        })
        .join("")}</div></div>`;
    })
    .join("")}</div>`;
}
