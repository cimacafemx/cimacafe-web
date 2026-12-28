// La página de un pedido ya hecho (/carrito/#pedido=FOLIO.llave): confirmación, seguimiento y reembolso.
// La parte de CLABE y comprobante es solo para pedidos por transferencia de antes del 28-dic-2026.
import { api, pesos, fechaLarga, hora12, esc } from "../latas/api.js?v=75f70e10";
import { $, molienda } from "./tienda.js?v=5c5fdd95";

export const GUARDADO = "cima-lata-pedido";
export const ventana = (v) => `${hora12(v.slice(0, 5))} a ${hora12(v.slice(6))}`;
export const pesosSin = (c) => pesos(c).replace(".00", "");
let relojPago = null, sondeo = null;

const SUCS = { polanco: "Polanco · Virgilio 90", roma: "Roma · Insurgentes Sur 222" };

function copiable(etiqueta, valor, mostrar = valor) {
  return `<div class="copiar"><div><small>${etiqueta}</small><strong class="num">${esc(mostrar)}</strong></div>
    <button type="button" class="btn btn-linea btn-chico" data-copiar="${esc(valor)}">Copiar</button></div>`;
}

export async function verPago(folio, token) {
  $("#forma").hidden = true;
  $("#cerrado").hidden = $("#vacio").hidden = true;
  const caja = $("#pago");
  caja.hidden = false;
  clearInterval(relojPago);
  clearInterval(sondeo);
  let p;
  try {
    p = await api(`/api/pedidos/${folio}`, { pedido: token });
  } catch (e) {
    caja.innerHTML = `<p class="aviso rojo">${esc(e.message)}</p><a class="btn btn-negro" href="/">Volver al inicio</a>`;
    return;
  }
  const cafes = p.cafe || [], hayLatas = Object.keys(p.detalle).length > 0;
  const M = !cafes.length ? { t: "Tu lata", l: "lista", fin: "Que la disfrutes." }     // textos según lo que lleva
    : { t: hayLatas ? "Tu pedido" : "Tu café", l: "listo", fin: "Que lo disfrutes." };
  const latas = [...cafes.map((l) => `${l.n} × ${l.nombre} ${l.tamano}, ${l.tueste ? `tueste ${l.tueste}, ` : ""}${molienda(l.molienda).toLowerCase()}`),
    ...Object.entries(p.detalle).map(([id, c]) => `${c} × ${cafes.length ? "Lata " : ""}${id.replace(/-/g, " ").replace(/\b\w/g, (x) => x.toUpperCase())}`)].join(" · ");
  const e = p.entrega;
  const cuando = e ? `${fechaLarga(p.fecha)} de ${ventana(e.ventana)}` : `${fechaLarga(p.fecha)} a las ${hora12(p.hora)} en ${SUCS[p.sucursal] || p.sucursal}`;
  const donde = e ? `${e.calle}, ${e.colonia}, CP ${e.cp} · recibe ${e.recibe}` : "";
  const cabeza = `<header><p class="folio">Pedido ${esc(p.folio)}</p></header>`;
  const conTarjeta = p.medio === "tarjeta", nombre = esc(((n) => n.charAt(0).toUpperCase() + n.slice(1))((p.nombre || "").split(" ")[0]));
  const datos = [["Llevas", esc(latas)], [e ? "Entrega" : "Recoges", `${esc(cuando)}${donde ? `<br>${esc(donde)}` : ""}`],
    ...(conTarjeta ? [["Pago", `${pesosSin(p.total)}${p.tarjeta ? `, ${esc(p.tarjeta)}` : ""}${e ? `<br>Incluye envío ${p.envio ? pesosSin(p.envio) : "gratis"}` : ""}`], ["Correo", esc(p.correo)]] : [])];
  const resumen = `<dl class="datos-pedido">${datos.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
  const otro = `<a class="btn btn-linea" href="/cafe/">Seguir comprando</a>`;
  const liga = `<div class="copiar"><div><small>Link de tu pedido</small><strong>Guárdalo para volver a verlo</strong></div><button type="button" class="btn btn-linea btn-chico" data-copiar="${esc(location.href)}">Copiar</button></div>`;

  if (conTarjeta && p.reembolsado) {
    caja.innerHTML = `${cabeza}<h1 class="h2">Te reembolsamos ${pesosSin(p.total)}</h1>${resumen}
      <p class="aviso">El dinero regresa a la misma tarjeta. Tu banco decide cuántos días tarda en aparecer.</p>${otro}`;
    localStorage.removeItem(GUARDADO);
  } else if (conTarjeta && p.estado === "apartado") {
    caja.innerHTML = `${cabeza}<h1 class="h2">Estamos confirmando tu pago</h1>${resumen}
      <p class="aviso">No vuelvas a pagar. Esta página cambia sola en cuanto tu banco conteste.</p>`;
    sondeo = setInterval(() => verPago(folio, token), 5000);
  } else if (conTarjeta && p.estado === "por_revisar") {
    caja.innerHTML = `${cabeza}<h1 class="h2">Tu pago está en revisión</h1>${resumen}
      <p class="aviso">Tu lugar está apartado. La revisión puede tardar hasta 2 días hábiles; preparamos tu pedido cuando se apruebe. No vuelvas a pagar: aquí mismo verás el resultado.</p>${liga}`;
    sondeo = setInterval(() => verPago(folio, token), 30000);
  } else if (conTarjeta && ["rechazado", "vencido"].includes(p.estado)) {
    caja.innerHTML = `${cabeza}<h1 class="h2">No se completó tu pedido</h1>
      <p class="aviso rojo">${esc(p.motivo || "No se completó el pago.")}</p><a class="btn btn-negro" href="/cafe/">Volver a la tienda</a>`;
    localStorage.removeItem(GUARDADO);
  } else if (p.estado === "apartado") {
    caja.innerHTML = `${cabeza}<h1 class="h2">Tu lugar está apartado</h1>${resumen}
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
    caja.innerHTML = `${cabeza}<h1 class="h2">Recibimos tu comprobante</h1>${resumen}
      <p class="aviso">Estamos revisando tu pago. <b>Aquí mismo te confirmamos</b>: esta página cambia sola a «Pago confirmado». Puedes cerrarla y volver después; en este celular la encuentras en «Carrito».</p>
      ${liga}
      <details class="otro-archivo"><summary>¿Subiste el archivo equivocado?</summary>${subida("Cambiar comprobante")}</details>`;
    sondeo = setInterval(() => verPago(folio, token), 30000);
  } else if (e && (p.estado === "aprobado" || p.estado === "lista")) {
    const titulo = p.en_camino ? "Va en camino" : p.estado === "lista" ? `${M.t} está ${M.l}` : `Gracias, ${nombre}. Tu pedido está confirmado.`;
    const texto = p.en_camino ? `${M.t} ya salió con el repartidor. Llega a ${esc(e.calle)} el ${esc(cuando)}; recibe ${esc(e.recibe)}.`
      : "En esta misma página verás cuando vaya en camino.";
    caja.innerHTML = `${cabeza}<h1 class="h2">${titulo}</h1>${resumen}<p class="aviso verde">${texto}</p>${liga}${otro}`;
    if (!p.en_camino) sondeo = setInterval(() => verPago(folio, token), 60000);
  } else if (p.estado === "aprobado" || p.estado === "lista") {
    caja.innerHTML = `${cabeza}<h1 class="h2">${p.estado === "lista" ? `${M.t} está ${M.l}` : `Gracias, ${nombre}. Tu pedido está confirmado.`}</h1>${resumen}
      <p class="aviso verde">Al llegar, di tu nombre y el pedido <b>${esc(p.folio)}</b> en la barra.</p>${liga}${otro}`;
    if (p.estado === "aprobado") sondeo = setInterval(() => verPago(folio, token), 60000);
  } else if (p.estado === "entregada") {
    caja.innerHTML = `${cabeza}<h1 class="h2">Entregado. ${M.fin}</h1>${resumen}${otro}`;   // igual para envío
    localStorage.removeItem(GUARDADO);
  } else if (p.estado === "vencido") {
    caja.innerHTML = `${cabeza}<h1 class="h2">Tu apartado venció</h1>
      <p class="aviso rojo">Pasaron ${30} minutos sin comprobante y liberamos el lugar. Si ya transferiste, escríbenos por Instagram con tu comprobante y el pedido ${esc(p.folio)}.</p>${otro}`;
    localStorage.removeItem(GUARDADO);
  } else {
    caja.innerHTML = `${cabeza}<h1 class="h2">No pudimos confirmar tu pago</h1>${resumen}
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
  };
  const archivo = caja.querySelector("#archivo");
  if (archivo) archivo.onchange = () => prepararArchivo(archivo.files[0], folio, token);
}

function subida(texto = "Subir comprobante") {
  return `<div class="tarjeta" id="subida">
    <b>${texto}</b>
    <p class="chico suave">Una captura de pantalla de tu transferencia (foto o PDF).</p>
    <label class="btn btn-amarillo btn-ancho" for="archivo">Elegir archivo</label>
    <input type="file" id="archivo" accept="image/*,application/pdf" hidden>
    <img class="foto-subida" id="vista" alt="Tu comprobante" hidden>
    <p class="error" id="error-subida" role="alert" hidden></p>
    <button type="button" class="btn btn-negro btn-ancho" id="enviar" hidden>Enviar comprobante</button>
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
