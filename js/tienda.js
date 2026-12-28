// Tienda de CIMA: el pedido que arma el cliente vive en este navegador hasta que lo aparta en /carrito/.
import { api, disponible, pesos, esc } from "../latas/api.js?v=75f70e10";

const GUARDADO = "cima-carrito", FOLIO = "cima-lata-pedido";
export const $ = (s, d = document) => d.querySelector(s);
export const precioCorto = (p) => pesos(p * 100).replace(".00", "");
export const molienda = (m) => (m === "en grano" ? "En grano" : `Molido para ${m}`);
export const MOLIENDAS = ["en grano", "espresso", "moka", "filtro", "prensa francesa"];
const leerJson = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };

// línea: { tipo: "cafe", id, nombre, tamano, tueste, molienda, precio, n }  ·  { tipo: "lata", id, nombre, precio, n }
let lineas = (leerJson(GUARDADO) || []).filter((l) => l && l.id && l.n > 0);
for (const l of lineas) if (l.tipo === "cafe") l.tueste ??= l.id === "bosque-salvaje" ? "oscuro" : "medio oscuro";
export const carrito = () => lineas;
export const cuantos = (tipo) => lineas.filter((l) => !tipo || l.tipo === tipo).reduce((s, l) => s + l.n, 0);
export const subtotal = () => lineas.reduce((s, l) => s + l.precio * l.n, 0);
const clave = (l) => [l.tipo, l.id, l.tamano, l.tueste, l.molienda].join("|");
export const TOPE = { lata: 10, cafe: 10 };
export const avisoTope = (tipo) => `Máximo ${TOPE[tipo]} ${tipo === "lata" ? "latas" : "bolsas"} por pedido. Para más, escríbenos por Instagram.`;

// Envío gratis: el monto lo dice la base (Ajustes); 2,500 es lo que decidió Diego
let gratisDesde = 2500;
export const avisoEnvio = () => {
  if (!gratisDesde) return "";
  const falta = gratisDesde - subtotal();
  return falta > 0 ? `Te faltan ${precioCorto(falta)} para el envío gratis.` : "Tu envío a domicilio es gratis.";
};

export function guardar(nuevas = lineas) {
  lineas = nuevas.filter((l) => l.n > 0);
  localStorage.setItem(GUARDADO, JSON.stringify(lineas));
  pintarCuenta();
  document.dispatchEvent(new Event("carrito"));
}
export function sumar(linea, n = 1) {
  if (n > 0 && cuantos(linea.tipo) + n > TOPE[linea.tipo]) return false;
  const ya = lineas.find((l) => clave(l) === clave(linea));
  if (ya) { ya.n += n; ya.precio = linea.precio; } else lineas.push({ ...linea, n });
  guardar();
  return true;
}
export function vaciar() { guardar([]); }

function pintarCuenta() {
  const n = cuantos();
  document.querySelectorAll("[data-cuenta]").forEach((e) => { e.textContent = n; e.hidden = !n; });
  $("[data-abrir-carrito]")?.setAttribute("aria-label", `Carrito, ${n} ${n === 1 ? "producto" : "productos"}`);
}

export function htmlLineas() {
  return `<ul class="lineas">${lineas.map((l, i) => {
    const que = `${l.nombre}${l.tamano ? ` ${l.tamano}, tueste ${l.tueste}` : ""}`;
    return `<li><img src="/fotos/${l.tipo === "cafe" ? `cafe-${esc(l.id)}.webp` : `${esc(l.id)}.jpg`}" alt="" width="72" height="88">
      <div><b>${esc(l.tipo === "lata" ? "Lata " + l.nombre : l.nombre)}</b>${l.tipo === "cafe" ? `<small>${esc(l.tamano)} · Tueste ${esc(l.tueste)}</small><select class="molienda-linea" data-molienda="${i}" aria-label="Molienda de ${esc(que)}">${MOLIENDAS.map((m) => `<option value="${m}"${m === l.molienda ? " selected" : ""}>${molienda(m)}</option>`).join("")}</select>` : ""}
      <span class="contador"><button type="button" data-linea="${i}" data-suma="-1" aria-label="Quitar ${esc(que)}">−</button><output>${l.n}</output><button type="button" data-linea="${i}" data-suma="1" aria-label="Agregar otro ${esc(que)}">+</button></span></div>
      <strong>${precioCorto(l.precio * l.n)}</strong></li>`;
  }).join("")}</ul>`;
}
// los botones − y + de una lista de líneas (panel y página de pago)
export function escucharLineas(caja, alFallar) {
  caja.addEventListener("click", (e) => {
    const b = e.target.closest("[data-linea]");
    if (!b) return;
    const l = lineas[+b.dataset.linea], n = +b.dataset.suma;
    if (!l) return;
    if (n > 0 && cuantos(l.tipo) >= TOPE[l.tipo]) return alFallar?.(avisoTope(l.tipo));
    alFallar?.("");
    l.n += n;
    guardar();
  });
  caja.addEventListener("change", (e) => {
    const s = e.target.closest("[data-molienda]"), l = s && lineas[+s.dataset.molienda];
    if (!l) return;
    l.molienda = s.value;
    const otra = lineas.find((x) => x !== l && clave(x) === clave(l));   // ya había una igual: se juntan
    if (otra) { otra.n += l.n; l.n = 0; }
    guardar();
  });
}

// ── Panel «Tu pedido» ────────────────────────────────────────────────────────
let panel;
function abrirPanel(aviso = "") {
  if (!panel) {
    panel = Object.assign(document.createElement("dialog"), { className: "panel-carrito" });
    panel.setAttribute("aria-label", "Carrito");
    document.body.append(panel);
    panel.addEventListener("click", (e) => { if (e.target === panel || e.target.closest("[data-cerrar]")) panel.close(); });
    escucharLineas(panel, (m) => { const p = $(".aviso-panel", panel); if (p) p.textContent = m; });
    document.addEventListener("carrito", () => panel.open && pintarPanel());
  }
  pintarPanel(aviso);
  if (!panel.open) panel.showModal();
}
function pintarPanel(aviso = "") {
  const previo = leerJson(FOLIO), foco = document.activeElement?.dataset || {};
  panel.innerHTML = `<div class="panel-in"><header><h2 class="h2">Carrito</h2><button type="button" class="cerrar" data-cerrar aria-label="Cerrar">×</button></header>
    <p class="aviso-panel" role="status">${esc(aviso)}</p>
    ${previo ? `<a class="previo" href="/carrito/#pedido=${esc(previo.folio)}.${esc(previo.token)}">Ver mi pedido ${esc(previo.folio)}</a>` : ""}
    ${lineas.length ? htmlLineas() : `<div class="panel-vacio"><p>Tu carrito está vacío.</p><a class="btn btn-negro" href="/cafe/">Ver el café</a><a class="btn btn-linea" href="/latas/">Ver las latas</a></div>`}
    ${lineas.length ? `<footer><div class="meta"><p>${avisoEnvio()}</p>${gratisDesde ? `<progress max="${gratisDesde}" value="${Math.min(subtotal(), gratisDesde)}" aria-hidden="true"></progress>` : ""}</div>${cuantos("lata") ? "" : `<a class="tambien" href="/latas/"><img src="/fotos/chocolate-chip.jpg" alt="" width="56" height="56"><span>Agrega una galleta en lata<small>Va en el mismo pedido</small></span></a>`}
      <a class="btn btn-negro btn-precio" href="/carrito/"><span>Finalizar compra</span><span>${precioCorto(subtotal())}</span></a></footer>` : ""}</div>`;
  if (foco.molienda) $(`[data-molienda="${foco.molienda}"]`, panel)?.focus();
  if (foco.linea) $(`[data-linea="${foco.linea}"][data-suma="${foco.suma}"]`, panel)?.focus();
}

// ── Tarjetas y ficha de café ──────────────────────────────────────────────────
const formas = [...document.querySelectorAll("form.elegir")];
const tamano = (f) => $("input[name=tamano]:checked", f);
const cantidad = (f) => +($("[data-cantidad]", f)?.textContent || 1);
// lo que se ahorra contra comprar lo mismo en bolsas de 250 g
function ahorroDe(f, t) {
  const chica = $("input[name=tamano][value='250 g']", f), veces = { "500 g": 2, "1 kg": 4 }[t.value];
  const a = chica && veces ? +chica.dataset.valor * veces - t.dataset.valor : 0;
  return a > 0 ? `Ahorras ${precioCorto(a)} contra ${veces} bolsas de 250 g` : "";
}
function pintarForma(f) {
  const t = tamano(f), b = $("button[type=submit]", f), total = $("[data-total]", f.closest("[data-prod]")), uno = $("[data-unitario]");
  b.disabled = !t;
  b.textContent = t ? `${b.dataset.texto} · ${precioCorto(+t.dataset.valor * cantidad(f))}` : "Agotado";
  const ahorro = $("[data-ahorro]", f.closest("[data-prod]"));
  if (ahorro) ahorro.textContent = t ? ahorroDe(f, t) : "";
  if (total && t) total.textContent = precioCorto(+t.dataset.valor);
  if (uno && t && f.closest(".ficha")) uno.textContent = precioCorto(+t.dataset.valor);
}
for (const f of formas) {
  f.addEventListener("change", () => pintarForma(f));
  f.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mas]");
    if (!b) return;
    $("[data-cantidad]", f).textContent = Math.min(TOPE.cafe, Math.max(1, cantidad(f) + +b.dataset.mas));
    pintarForma(f);
  });
  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const t = tamano(f);
    const ok = sumar({ tipo: "cafe", id: f.dataset.cafe, nombre: f.dataset.nombre, tamano: t.value, tueste: $("input[name=tueste]:checked, input[name=tueste][type=hidden]", f).value, molienda: $("input[name=molienda]:checked", f)?.value || "en grano", precio: +t.dataset.valor }, cantidad(f));
    abrirPanel(ok ? "" : avisoTope("cafe"));
  });
}
// galería y recetas de la ficha
document.querySelectorAll("[data-ver]").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll("[data-ver]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  document.querySelectorAll(".galeria-foto img").forEach((i) => (i.hidden = !i.classList.contains(b.dataset.ver)));
}));
$(".metodos")?.addEventListener("change", (e) => ($("[data-receta-txt]").innerHTML = e.target.dataset.receta));
document.addEventListener("click", (e) => {
  const lata = e.target.closest("[data-lata]");
  if (lata) {
    const ok = sumar({ tipo: "lata", id: lata.dataset.lata, nombre: lata.dataset.nombre, precio: +lata.dataset.valor });
    abrirPanel(ok ? "" : avisoTope("lata"));
  }
  const abrir = e.target.closest("[data-abrir-carrito]");
  if (abrir && !$("#caja") && !e.metaKey && !e.ctrlKey) { e.preventDefault(); abrirPanel(); }
});

// Precios y agotados según la base (lo que Diego prende y apaga en Ajustes). Si no contesta, la página se queda como está.
async function ponerAlDia() {
  if (!$("[data-prod]") || !disponible) return;
  const cat = await api("/api/catalogo").catch(() => null);
  if (!cat) return;
  const cerrado = !cat.ventas_abiertas;
  if (cat.envio) gratisDesde = cat.envio.gratis_desde;
  const pon = (sel, txt) => document.querySelectorAll(sel).forEach((e) => (e.textContent = txt));
  for (const c of cat.cafes || []) {
    const hay = c.tamanos.filter((t) => c.activa && t.activa);
    pon(`[data-desde="${c.id}"]`, hay.length ? `Desde ${precioCorto(Math.min(...hay.map((t) => t.precio)))}` : "Agotado");
    for (const f of formas.filter((x) => x.dataset.cafe === c.id)) {
      for (const i of f.querySelectorAll("input[name=tamano]")) {
        const t = c.tamanos.find((x) => x.tamano === i.value), off = cerrado || !c.activa || !t?.activa;
        if (t) i.dataset.valor = t.precio;
        i.disabled = off;
        if (off) i.checked = false;
        pon(`[data-precio="${c.id}/${i.value}"]`, off ? "Agotado" : precioCorto(t.precio));
      }
      if (!tamano(f)) { const i = $("input[name=tamano]:not(:disabled)", f); if (i) i.checked = true; }
      pintarForma(f);
    }
  }
  for (const l of cat.latas) {
    const b = $(`button[data-lata="${l.id}"]`);
    if (!b) continue;
    const off = cerrado || cat.agotado || !l.activa;
    b.disabled = off;
    b.dataset.valor = l.precio;
    b.textContent = off ? "Agotada" : "Agregar al carrito";
    pon(`[data-precio="${l.id}"]`, precioCorto(l.precio));
  }
}
pintarCuenta();
window.addEventListener("storage", (e) => { if (e.key === GUARDADO) { lineas = leerJson(GUARDADO) || []; pintarCuenta(); document.dispatchEvent(new Event("carrito")); } });
window.addEventListener("pageshow", (e) => { if (e.persisted) { lineas = leerJson(GUARDADO) || []; pintarCuenta(); } });
ponerAlDia();
