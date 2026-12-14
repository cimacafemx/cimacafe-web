// Llamadas a la API de pedidos de latas (Cloudflare Worker «cima-pedidos»).
// En la Mac (localhost) la API corre en el navegador con datos de prueba; en cimacafe.com.mx, en Cloudflare.
import { API_PUBLICADA } from "./config.js?v=1b49a489";

const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
export const API = LOCAL ? "" : API_PUBLICADA;
export const disponible = LOCAL || !!API_PUBLICADA;

// En la Mac la API corre dentro de la página (dev/local.js del servidor de pruebas); nunca en cimacafe.com.mx.
const local = LOCAL ? import("/dev/local.js") : null;
async function pedir(url, init) {
  if (!LOCAL) return fetch(url, init);
  const { atender } = await local;
  return atender(new Request(location.origin + url, init));
}

export class ErrorApi extends Error {
  constructor(estado, mensaje) { super(mensaje); this.estado = estado; }
}

export async function api(ruta, { metodo = "GET", datos, archivo, sesion, pedido, crudo } = {}) {
  const headers = {};
  if (sesion) headers.Authorization = `Bearer ${sesion}`;
  if (pedido) headers["X-Pedido-Token"] = pedido;
  let body;
  if (archivo) { headers["Content-Type"] = archivo.type; body = archivo; }
  else if (datos !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(datos); }
  let r;
  try {
    r = await pedir(API + ruta, { method: metodo, headers, body });
  } catch {
    throw new ErrorApi(0, "Sin conexión. Revisa tu internet e intenta de nuevo.");
  }
  if (crudo && r.ok) return r;
  const json = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(r.status, json.error || "Algo falló. Intenta de nuevo.");
  return json;
}

export const pesos = (centavos) => "$" + (centavos / 100).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const fechaLarga = (f) => { const d = new Date(f + "T12:00:00Z"); return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`; };
export const fechaCorta = (f) => { const d = new Date(f + "T12:00:00Z"); return { dia: DIAS[d.getUTCDay()].slice(0, 3), num: d.getUTCDate(), mes: MESES[d.getUTCMonth()].slice(0, 3) }; };
export const hora12 = (h) => { const [a, m] = h.split(":").map(Number); return `${((a + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${a < 12 ? "am" : "pm"}`; };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
