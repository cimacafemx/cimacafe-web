// Página pública de latas: elegir, apartar (30 min), pagar por transferencia y subir el comprobante.
import { api, disponible, pesos, fechaLarga, fechaCorta, hora12, esc } from "./api.js";

const $ = (s) => document.querySelector(s);
const GUARDADO = "cima-lata-pedido";
const ETIQUETAS = { "red-velvet": "Edición navideña" };   // etiqueta chica sobre el nombre (temporada)
const st = { cat: null, cant: {}, suc: "polanco", fecha: null, hora: null };
let relojPago = null, sondeo = null;

const sucursal = () => st.cat.sucursales.find((s) => s.id === st.suc);
const nLatas = () => Object.values(st.cant).reduce((a, b) => a + b, 0);
const precio = (id) => st.cat.latas.find((l) => l.id === id).precio;

function mostrarCerrado(html) {
  $("#cerrado").innerHTML = html;
  $("#cerrado").hidden = false;
  $("#forma").hidden = true;
}

async function inicio() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get("pedido")) return verPago(...h.get("pedido").split("."));
  if (!disponible) return mostrarCerrado("<b>Muy pronto.</b> Los pedidos en línea abren en unos días. Síguenos en Instagram para enterarte.");
  try {
    st.cat = await api("/api/catalogo");
  } catch (e) {
    return mostrarCerrado(esc(e.message));
  }
  const previo = JSON.parse(localStorage.getItem(GUARDADO) || "null");
  if (previo) {
    $("#cerrado").innerHTML = `Tienes el pedido <b>${esc(previo.folio)}</b>. <a href="#pedido=${esc(previo.folio)}.${esc(previo.token)}">Ver mi pedido</a>`;
    $("#cerrado").hidden = false;
  }
  if (!st.cat.ventas_abiertas) return mostrarCerrado("<b>Muy pronto.</b> Los pedidos en línea abren en unos días.");
  if (st.cat.agotado) return mostrarCerrado("<b>Se agotó esta tanda.</b> Pronto abrimos más latas: síguenos en Instagram.");
  st.cat.latas.filter((l) => l.activa).forEach((l) => (st.cant[l.id] = 0));
  st.suc = (st.cat.sucursales.find((s) => s.activa) || st.cat.sucursales[0]).id;
  pintarLatas();
  pintarSucursales();
  pintarDias();
  actualizarTotal();
  $("#forma").hidden = false;
}

function pintarLatas() {
  $("#latas").innerHTML = st.cat.latas.map((l) => `
    <article class="lata${l.activa ? "" : " pronto"}">
      ${l.foto ? `<img src="${esc(l.foto)}" alt="Galleta ${esc(l.nombre)}" width="640" height="640">` : `<div class="sin-foto" aria-hidden="true"></div>`}
      <h3>${ETIQUETAS[l.id] ? `<span class="temporada"><span aria-hidden="true">✶</span> ${ETIQUETAS[l.id]}</span> ` : ""}${esc(l.nombre)}</h3>
      <p class="chico suave">${esc(l.descripcion)}</p>
      <div class="fila"><b>${pesos(l.precio * 100).replace(".00", "")}</b>
        ${l.activa ? `<span class="contador"><button type="button" data-menos="${l.id}" aria-label="Quitar una lata ${esc(l.nombre)}">−</button>
        <output id="c-${l.id}">0</output>
        <button type="button" data-mas="${l.id}" aria-label="Agregar una lata ${esc(l.nombre)}">+</button></span>` : `<span class="sello">Coming soon</span>`}</div>
    </article>`).join("");
  $("#latas").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const id = b.dataset.mas || b.dataset.menos;
    if (!(id in st.cant)) return;
    const n = st.cant[id] + (b.dataset.mas ? 1 : -1);
    if (n < 0 || (b.dataset.mas && nLatas() >= st.cat.max_por_pedido)) return;
    st.cant[id] = n;
    $(`#c-${id}`).value = n;
    actualizarTotal();
    pintarDias();
  });
}

function pintarSucursales() {
  const ops = st.cat.sucursales.map((s) => s.activa
    ? `<label class="opcion"><input type="radio" name="sucursal" value="${s.id}" ${s.id === st.suc ? "checked" : ""}>
      <b>${esc(s.nombre)}</b><span class="chico suave">${esc(s.direccion)}</span></label>`
    : `<label class="opcion off" aria-disabled="true"><input type="radio" name="sucursal" disabled>
      <b>${esc(s.nombre)}</b><span class="chico suave">Coming soon</span></label>`);
  ops.push(`<label class="opcion off" aria-disabled="true"><input type="radio" name="sucursal" disabled><b>Envío a domicilio</b><span class="chico suave">Muy pronto</span></label>`);
  $("#sucursales").innerHTML = ops.join("");
  $("#sucursales").addEventListener("change", (e) => {
    st.suc = e.target.value;
    st.fecha = st.hora = null;
    pintarDias();
  });
}

function pintarDias() {
  const n = Math.max(nLatas(), 1);
  const dias = sucursal().dias;
  if (st.fecha && !dias.find((d) => d.fecha === st.fecha && d.libres >= n)) st.fecha = st.hora = null;
  $("#dias").innerHTML = dias.map((d) => {
    const f = fechaCorta(d.fecha);
    const nota = d.antes_de_abrir ? "" : !d.abierto ? "Cerrado" : d.libres === 0 ? "Agotado" : d.libres < n ? `Quedan ${d.libres}` : d.libres <= 5 ? `Quedan ${d.libres}` : "";
    const off = !d.abierto || d.libres < n;
    return `<button type="button" class="dia" data-fecha="${d.fecha}" aria-pressed="${d.fecha === st.fecha}" ${off ? "disabled" : ""}
      aria-label="${fechaLarga(d.fecha)}${nota ? ", " + nota : ""}"><span class="d">${f.dia}</span><span class="n">${f.num}</span><span class="m">${f.mes}</span><span class="q">${nota}</span></button>`;
  }).join("");
  $("#dias").onclick = (e) => {
    const b = e.target.closest("button.dia");
    if (!b || b.disabled) return;
    st.fecha = b.dataset.fecha;
    st.hora = null;
    pintarDias();
  };
  pintarHoras();
}

function pintarHoras() {
  const d = sucursal().dias.find((x) => x.fecha === st.fecha);
  $("#nota-dia").textContent = d ? `${fechaLarga(d.fecha)} · elige la hora en que pasas` : "Elige un día.";
  $("#horas").innerHTML = d ? d.horas.map((h) => `<button type="button" class="hora" data-hora="${h}" aria-pressed="${h === st.hora}">${hora12(h)}</button>`).join("") : "";
  $("#horas").onclick = (e) => {
    const b = e.target.closest("button.hora");
    if (!b) return;
    st.hora = b.dataset.hora;
    pintarHoras();
  };
}

function actualizarTotal() {
  const n = nLatas();
  const total = Object.entries(st.cant).reduce((s, [id, c]) => s + precio(id) * c, 0);
  $("#resumen").textContent = n ? `${n} ${n === 1 ? "lata" : "latas"}` : "Elige tus latas";
  $("#total").textContent = pesos(total * 100).replace(".00", "");
}

function error(msg) {
  $("#error").textContent = msg;
  $("#error").hidden = !msg;
}

async function apartar(e) {
  e.preventDefault();
  const f = e.target.elements;
  error("");
  if (!nLatas()) return error("Elige al menos una lata.");
  if (!st.fecha || !st.hora) return error("Elige el día y la hora en que pasas.");
  if (f.nombre.value.trim().length < 2) return error("Escribe tu nombre.");
  if (f.whatsapp.value.replace(/\D/g, "").length < 10) return error("Escribe tu WhatsApp a 10 dígitos.");
  const datos = { sucursal: st.suc, fecha: st.fecha, hora: st.hora, nombre: f.nombre.value, whatsapp: f.whatsapp.value,
                  latas: Object.fromEntries(Object.entries(st.cant).filter(([, c]) => c > 0)) };
  $("#apartar").disabled = true;
  $("#apartar").textContent = "Apartando…";
  try {
    const r = await api("/api/pedidos", { metodo: "POST", datos });
    localStorage.setItem(GUARDADO, JSON.stringify({ folio: r.folio, token: r.token }));
    location.hash = `pedido=${r.folio}.${r.token}`;
  } catch (err) {
    error(err.message);
    if (err.estado === 409) {          // se llenó el día: se vuelve a leer el cupo
      st.cat = await api("/api/catalogo").catch(() => st.cat);
      pintarDias();
    }
  } finally {
    $("#apartar").disabled = false;
    $("#apartar").textContent = "Apartar y pagar";
  }
}

// ── Pago ─────────────────────────────────────────────────────────────────────
const SUCS = { polanco: "Polanco · Virgilio 90", roma: "Roma · Insurgentes Sur 222" };

function copiable(etiqueta, valor, mostrar = valor) {
  return `<div class="copiar"><div><small>${etiqueta}</small><strong class="num">${esc(mostrar)}</strong></div>
    <button type="button" class="btn chico linea" data-copiar="${esc(valor)}">Copiar</button></div>`;
}

async function verPago(folio, token) {
  $("#forma").hidden = true;
  $("#cerrado").hidden = true;
  document.querySelector(".hero").hidden = true;
  const caja = $("#pago");
  caja.hidden = false;
  clearInterval(relojPago);
  clearInterval(sondeo);
  let p;
  try {
    p = await api(`/api/pedidos/${folio}`, { pedido: token });
  } catch (e) {
    caja.innerHTML = `<p class="aviso rojo">${esc(e.message)}</p><a class="btn" href="./">Volver</a>`;
    return;
  }
  const latas = Object.entries(p.detalle).map(([id, c]) => `${c} × ${id.replace(/-/g, " ").replace(/\b\w/g, (x) => x.toUpperCase())}`).join(" · ");
  const cuando = `${fechaLarga(p.fecha)} a las ${hora12(p.hora)} en ${SUCS[p.sucursal] || p.sucursal}`;
  const cabeza = `<header><span class="dato folio">Pedido ${esc(p.folio)}</span></header>`;
  const resumen = `<p class="suave">${esc(latas)}<br>${esc(cuando)}</p>`;
  const otro = `<a class="btn linea" href="./" data-nuevo>Hacer otro pedido</a>`;
  const liga = `<div class="copiar"><div><small>Link de tu pedido</small><strong>Guárdalo para volver a verlo</strong></div><button type="button" class="btn chico linea" data-copiar="${esc(location.href)}">Copiar</button></div>`;

  if (p.estado === "apartado") {
    caja.innerHTML = `${cabeza}<h2 class="h2">Tu lugar está apartado</h2>${resumen}
      <div class="tarjeta">
        <p>Tienes <span class="reloj" id="reloj">--:--</span> para transferir y subir tu comprobante.</p>
        ${copiable("Monto", (p.total / 100).toFixed(2), pesos(p.total))}
        ${copiable("CLABE", p.pago.clabe, p.pago.clabe.replace(/(\d{4})(?=\d)/g, "$1 "))}
        <div class="copiar"><div><small>Banco · a nombre de</small><strong>${esc(p.pago.banco)} · ${esc(p.pago.beneficiario)}</strong></div></div>
        ${copiable("Concepto o referencia: tu nombre", p.pago.concepto)}
        <p class="chico">Transfiere <b>${pesos(p.total)}</b> y pon tu nombre en el concepto o referencia para que sepamos que el pago es tuyo. No hay reembolsos con menos de 3 horas de anticipación.</p>
      </div>
      ${subida()}`;
    const fin = Date.parse(p.vence);
    const tic = () => {
      const s = Math.max(0, Math.round((fin - Date.now()) / 1000));
      const r = $("#reloj");
      if (r) r.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
      if (s === 0) { clearInterval(relojPago); verPago(folio, token); }
    };
    tic();
    relojPago = setInterval(tic, 1000);
  } else if (p.estado === "por_revisar") {
    caja.innerHTML = `${cabeza}<h2 class="h2">Recibimos tu comprobante</h2>${resumen}
      <p class="aviso">Estamos revisando tu pago. <b>Aquí mismo te confirmamos</b>: esta página cambia sola a «Pago confirmado». Puedes cerrarla y volver después; en este celular la encuentras en cimacafe.com.mx/latas.</p>
      ${liga}
      <details class="letra"><summary>¿Subiste el archivo equivocado?</summary>${subida("Cambiar comprobante")}</details>`;
    sondeo = setInterval(() => verPago(folio, token), 30000);
  } else if (p.estado === "aprobado" || p.estado === "lista") {
    caja.innerHTML = `${cabeza}<h2 class="h2">${p.estado === "lista" ? "¡Tu lata está lista!" : "¡Pago confirmado!"}</h2>${resumen}
      <p class="aviso verde">Te esperamos el ${esc(cuando)}. Di tu nombre y el pedido <b>${esc(p.folio)}</b> en la barra.</p>${liga}${otro}`;
    if (p.estado === "aprobado") sondeo = setInterval(() => verPago(folio, token), 60000);
  } else if (p.estado === "entregada") {
    caja.innerHTML = `${cabeza}<h2 class="h2">Entregado. ¡Que las disfrutes!</h2>${resumen}${otro}`;
    localStorage.removeItem(GUARDADO);
  } else if (p.estado === "vencido") {
    caja.innerHTML = `${cabeza}<h2 class="h2">Tu apartado venció</h2>
      <p class="aviso rojo">Pasaron ${30} minutos sin comprobante y liberamos el lugar. Si ya transferiste, escríbenos por Instagram con tu comprobante y el pedido ${esc(p.folio)}.</p>${otro}`;
    localStorage.removeItem(GUARDADO);
  } else {
    caja.innerHTML = `${cabeza}<h2 class="h2">No pudimos confirmar tu pago</h2>${resumen}
      <p class="aviso rojo">${esc(p.motivo || "Revisamos el comprobante y no coincide.")} Escríbenos por Instagram a @cimacafe.mx con tu pedido ${esc(p.folio)}.</p>${otro}`;
    localStorage.removeItem(GUARDADO);
  }
  caja.onclick = async (e) => {
    const c = e.target.closest("[data-copiar]");
    if (c) {
      await navigator.clipboard?.writeText(c.dataset.copiar).catch(() => {});
      c.textContent = "Copiado";
      setTimeout(() => (c.textContent = "Copiar"), 1500);
    }
    if (e.target.closest("[data-nuevo]")) { e.preventDefault(); history.replaceState(null, "", "./"); location.reload(); }
  };
  const archivo = caja.querySelector("#archivo");
  if (archivo) archivo.onchange = () => prepararArchivo(archivo.files[0], folio, token);
}

function subida(texto = "Subir comprobante") {
  return `<div class="tarjeta" id="subida">
    <b>${texto}</b>
    <p class="chico suave">Una captura de pantalla de tu transferencia (foto o PDF).</p>
    <label class="btn amarillo ancho" for="archivo">Elegir archivo</label>
    <input type="file" id="archivo" accept="image/*,application/pdf" hidden>
    <img class="foto-subida" id="vista" alt="Tu comprobante" hidden>
    <p class="error" id="error-subida" role="alert" hidden></p>
    <button type="button" class="btn ancho" id="enviar" hidden>Enviar comprobante</button>
  </div>`;
}

async function achicar(file) {
  if (file.type === "application/pdf") return file;
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.82));
  } catch {
    return file;                       // si el navegador no la puede leer, se sube tal cual
  }
}

async function prepararArchivo(file, folio, token) {
  if (!file) return;
  const err = $("#error-subida"), env = $("#enviar"), vista = $("#vista");
  err.hidden = true;
  const listo = await achicar(file);
  if (listo.size > 1_800_000) { err.textContent = "El archivo es muy pesado: sube una captura de pantalla."; err.hidden = false; return; }
  if (listo.type.startsWith("image/")) { vista.src = URL.createObjectURL(listo); vista.hidden = false; } else { vista.hidden = true; }
  env.hidden = false;
  env.onclick = async () => {
    env.disabled = true;
    env.textContent = "Enviando…";
    try {
      await api(`/api/pedidos/${folio}/comprobante`, { metodo: "POST", archivo: listo, pedido: token });
      verPago(folio, token);
    } catch (e) {
      err.textContent = e.message;
      err.hidden = false;
      env.disabled = false;
      env.textContent = "Enviar comprobante";
      if (e.estado === 410) setTimeout(() => verPago(folio, token), 1500);
    }
  };
}

$("#forma").addEventListener("submit", apartar);
window.addEventListener("hashchange", () => location.reload());
inicio();
