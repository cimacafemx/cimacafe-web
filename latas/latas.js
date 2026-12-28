// Páginas públicas de latas (/latas) y café en bolsa (/cafe): elegir, apartar (30 min), pagar por transferencia y subir el comprobante.
// En /cafe el pedido también puede llevar latas: se paga junto y va en un solo envío.
import { api, disponible, pesos, fechaLarga, fechaCorta, hora12, esc } from "./api.js?v=75f70e10";

const $ = (s) => document.querySelector(s);
const GUARDADO = "cima-lata-pedido";
const CAFE = document.body.dataset.pagina === "cafe";
const T = CAFE ? { lo: "lo", tuyo: "tu café", ruta: "cafe", vacio: "Elige tu café" } : { lo: "la", tuyo: "tu lata", ruta: "latas", vacio: "Elige tus latas" };
const ETIQUETAS = { "red-velvet": "Edición navideña" };   // etiqueta chica sobre el nombre (temporada)
const st = { cat: null, cant: {}, suc: "polanco", fecha: null, hora: null, envio: false, ventana: null, zona: null, cafe: [] };
let relojPago = null, sondeo = null;

const sucursal = () => st.cat.sucursales.find((s) => s.id === st.suc);
const nLatas = () => Object.values(st.cant).reduce((a, b) => a + b, 0);
const nCafe = () => st.cafe.reduce((s, l) => s + l.n, 0);
const cafeDe = (id) => st.cat.cafes.find((c) => c.id === id);
const precioCafe = (l) => cafeDe(l.id).tamanos.find((t) => t.tamano === l.tamano).precio;
const molienda = (m) => (m === "en grano" ? "En grano" : `Molido para ${m}`);
const soloCafe = () => CAFE && !nLatas();            // solo café: sin cupo de latas y sin la regla de las 11 am
const horasDe = (d) => (soloCafe() ? d.horas_cafe : d.horas);
const precio = (id) => st.cat.latas.find((l) => l.id === id).precio;
const diasDe = () => (st.envio ? st.cat.envio.dias : sucursal().dias);
const ventana = (v) => `${hora12(v.slice(0, 5))} a ${hora12(v.slice(6))}`;
const pesosSin = (c) => pesos(c).replace(".00", "");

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
  if (CAFE && !st.cat.cafes.some(hayCafe)) return mostrarCerrado("<b>Se agotó el café en bolsa.</b> Pronto tenemos más: síguenos en Instagram.");
  if (st.cat.agotado && !CAFE) return mostrarCerrado("<b>Se agotó esta tanda.</b> Pronto abrimos más latas: síguenos en Instagram.");
  st.cat.latas.filter((l) => l.activa).forEach((l) => (st.cant[l.id] = 0));
  st.suc = (st.cat.sucursales.find((s) => s.activa) || st.cat.sucursales[0]).id;
  if (CAFE) pintarCafes();
  if (CAFE && (st.cat.agotado || !st.cat.latas.some((l) => l.activa))) $("#con-lata").hidden = true;
  else pintarLatas();
  pintarSucursales();
  pintarDias();
  actualizarTotal();
  $("#forma").hidden = false;
}

// ── Café en bolsa ────────────────────────────────────────────────────────────
const hayCafe = (c) => c.activa && c.tamanos.some((t) => t.activa);

function pintarCafes() {
  $("#cafes").innerHTML = st.cat.cafes.map((c) => {
    const hay = hayCafe(c), primero = c.tamanos.find((t) => t.activa);
    return `<article class="cafe${hay ? "" : " pronto"}" data-cafe="${c.id}">
      <img src="${esc(c.foto)}" alt="Bolsa de café ${esc(c.nombre)} de CIMA" width="900" height="900">
      <div class="cafe-txt">
        <span class="dato">${esc(c.tipo)}</span>
        <h3>${esc(c.nombre)}</h3>
        <p class="chico suave">${esc(c.descripcion)}</p>
        <details class="ficha"><summary>Ver ficha</summary><dl>${c.ficha.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></details>
        ${hay ? `<fieldset class="tamanos"><legend>Tamaño</legend>${c.tamanos.map((t) => `<label class="${t.activa ? "" : "off"}">
          <input type="radio" name="t-${c.id}" value="${esc(t.tamano)}" ${t === primero ? "checked" : ""} ${t.activa ? "" : "disabled"}>
          <span><b>${esc(t.tamano)}</b><small>${t.activa ? pesosSin(t.precio * 100) : "Agotado"}</small></span></label>`).join("")}</fieldset>
        <label class="campo"><span>Molienda (sin costo extra)</span><select name="m-${c.id}">${st.cat.moliendas.map((m) => `<option value="${esc(m)}">${molienda(m)}</option>`).join("")}</select></label>
        <button type="button" class="btn ancho" data-agregar="${c.id}">Agregar · ${pesosSin(primero.precio * 100)}</button>` : `<span class="sello">Agotado por ahora</span>`}
      </div></article>`;
  }).join("");
  const leer = (id) => ({ id, tamano: $(`input[name="t-${id}"]:checked`).value, molienda: $(`select[name="m-${id}"]`).value });
  $("#cafes").addEventListener("change", (e) => {
    const id = e.target.closest("[data-cafe]").dataset.cafe;
    $(`[data-agregar="${id}"]`).textContent = `Agregar · ${pesosSin(precioCafe(leer(id)) * 100)}`;
  });
  $("#cafes").addEventListener("click", (e) => {
    const b = e.target.closest("[data-agregar]");
    if (!b) return;
    if (nCafe() >= st.cat.max_cafe) return error(`Máximo ${st.cat.max_cafe} bolsas por pedido. Para más, escríbenos por Instagram.`);
    const x = leer(b.dataset.agregar);
    const ya = st.cafe.find((l) => l.id === x.id && l.tamano === x.tamano && l.molienda === x.molienda);
    if (ya) ya.n++; else st.cafe.push({ ...x, n: 1 });
    error("");
    pintarCarrito();
    // la lista queda más abajo: el botón avisa que sí se agregó
    b.textContent = "Agregado";
    b.disabled = true;
    setTimeout(() => { b.disabled = false; b.textContent = `Agregar · ${pesosSin(precioCafe(leer(x.id)) * 100)}`; }, 700);
  });
  $("#carrito").addEventListener("click", (e) => {
    const b = e.target.closest("[data-linea]");
    if (!b) return;
    const l = st.cafe[+b.dataset.linea], mas = b.dataset.suma === "1";
    if (mas && nCafe() >= st.cat.max_cafe) return error(`Máximo ${st.cat.max_cafe} bolsas por pedido. Para más, escríbenos por Instagram.`);
    l.n += mas ? 1 : -1;
    if (!l.n) st.cafe.splice(+b.dataset.linea, 1);
    error("");
    pintarCarrito();
  });
}

function pintarCarrito() {
  $("#carrito").hidden = !st.cafe.length;
  $("#carrito").innerHTML = `<b class="carrito-t">Tu café</b>` + st.cafe.map((l, i) => {
    const que = `${esc(cafeDe(l.id).nombre)} ${esc(l.tamano)}`;
    return `<div class="linea-cafe"><div><b>${esc(cafeDe(l.id).nombre)} · ${esc(l.tamano)}</b><small>${esc(molienda(l.molienda))} · ${pesosSin(precioCafe(l) * l.n * 100)}</small></div>
      <span class="contador"><button type="button" data-linea="${i}" data-suma="0" aria-label="Quitar una bolsa ${que}">−</button><output>${l.n}</output>
      <button type="button" data-linea="${i}" data-suma="1" aria-label="Agregar una bolsa ${que}">+</button></span></div>`;
  }).join("");
  actualizarTotal();
}

function pintarLatas() {
  $("#latas").innerHTML = st.cat.latas.map((l) => `
    <article class="lata${l.activa ? "" : " pronto"}">
      ${l.foto ? `<img src="${CAFE ? "../latas/" : ""}${esc(l.foto)}" alt="Galleta ${esc(l.nombre)}" width="640" height="640">` : `<div class="sin-foto" aria-hidden="true"></div>`}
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
  if (st.cat.envio) {        // solo cuando Diego puso tarifas y prendió el envío
    ops.push(`<label class="opcion"><input type="radio" name="sucursal" value="envio"><b>Envío a domicilio</b>
      <span class="chico suave">Desde ${pesosSin(st.cat.envio.desde * 100)} · pídelo con un día de anticipación</span></label>`);
    $("#sucursales").closest(".paso").querySelector("h2").textContent = `¿Recoges o te ${T.lo} llevamos?`;
    prepararEntrega();
  } else {
    ops.push(`<label class="opcion off" aria-disabled="true"><input type="radio" name="sucursal" disabled><b>Envío a domicilio</b><span class="chico suave">Muy pronto</span></label>`);
  }
  $("#sucursales").innerHTML = ops.join("");
  $("#sucursales").addEventListener("change", (e) => {
    st.envio = e.target.value === "envio";
    if (!st.envio) st.suc = e.target.value;
    st.fecha = st.hora = st.ventana = null;
    if (st.cat.envio) {
      $("#entrega").hidden = !st.envio;
      $("#datos-num").textContent = st.envio ? "05" : "04";
      $("#dias").closest(".paso").querySelector("h2").textContent = st.envio ? `¿Qué día te ${T.lo} llevamos?` : "¿Qué día y a qué hora?";
    }
    pintarDias();
    actualizarTotal();
  });
}

// Dirección de entrega: se arma solo si hay envío, para que la página quede igual mientras no lo haya.
function prepararEntrega() {
  const datos = $("input[name=nombre]").closest(".paso");
  datos.querySelector(".dato").id = "datos-num";
  const sec = Object.assign(document.createElement("section"), { className: "paso", id: "entrega", hidden: true });
  sec.innerHTML = `<header><span class="dato">04</span><h2 class="h2">¿A dónde ${T.lo} llevamos?</h2></header>
    <div class="campos">
      <label class="campo"><span>Código postal</span><input name="cp" inputmode="numeric" autocomplete="postal-code" maxlength="5"></label>
      <p class="chico suave" id="zona" aria-live="polite">Escribe tu código postal para ver el costo del envío.</p>
      <label class="campo"><span>Calle y número</span><input name="calle" autocomplete="address-line1" maxlength="120"></label>
      <label class="campo"><span>Colonia</span><input name="colonia" autocomplete="address-level3" maxlength="80"></label>
      <label class="campo"><span>Referencias (opcional)</span><input name="referencias" maxlength="200" placeholder="Depto., portón, entre calles…"></label>
      <label class="campo"><span>¿Quién recibe?</span><input name="recibe" autocomplete="off" maxlength="80"></label>
      <label class="campo"><span>Teléfono de quien recibe (10 dígitos)</span><input name="tel" type="tel" inputmode="numeric" autocomplete="off" maxlength="14"></label>
      <p class="chico suave">Te ${T.lo} llevamos con repartidor dentro del horario que elijas. Puede recibir otra persona.</p>
    </div>`;
  datos.before(sec);
  const cp = sec.querySelector("input[name=cp]");
  cp.addEventListener("input", async () => {
    cp.value = cp.value.replace(/\D/g, "");
    st.zona = null;
    const z = $("#zona");
    z.classList.remove("error");
    if (cp.value.length < 5) { z.textContent = "Escribe tu código postal para ver el costo del envío."; return actualizarTotal(); }
    z.textContent = "Buscando…";
    try {
      const r = await api(`/api/envio/cp/${cp.value}`);
      if (r.cp !== cp.value) return;
      if (r.cubre) {
        st.zona = r;
        z.textContent = `Envío${r.colonia ? ` a ${r.colonia}` : ""}: ${pesosSin(r.costo * 100)}`;
        const col = sec.querySelector("input[name=colonia]");
        if (r.colonia && (!col.value || col.value === col.dataset.auto)) col.value = col.dataset.auto = r.colonia;   // no pisa lo que escribió el cliente
      } else {
        fueraDeZona(r.mensaje);
      }
    } catch (e) {
      z.textContent = e.message;
    }
    actualizarTotal();
  });
}

// CP sin envío: lo explica y deja pasar el pedido a recoger en Polanco con un toque
function fueraDeZona(mensaje) {
  const z = $("#zona");
  z.classList.add("error");
  z.innerHTML = `${esc(mensaje.replace("tu lata", T.tuyo))} <button type="button" class="cambiar">Cambiar a recoger</button>`;
  z.querySelector(".cambiar").onclick = () => {
    const r = $("#sucursales input[name=sucursal]:not([value=envio]):not(:disabled)");
    if (!r) return;
    r.checked = true;
    r.dispatchEvent(new Event("change", { bubbles: true }));
    $("#sucursales").closest(".paso").scrollIntoView({ behavior: "smooth", block: "start" });
  };
}

function pintarDias() {
  const solo = soloCafe(), n = Math.max(nLatas(), 1);
  const dias = diasDe();
  const abre = (d) => (solo ? (st.envio ? d.abierto : d.horas_cafe.length > 0) : d.abierto && d.libres >= n);
  if (st.fecha && !dias.find((d) => d.fecha === st.fecha && abre(d))) st.fecha = st.hora = null;
  $("#dias").innerHTML = dias.map((d) => {
    const f = fechaCorta(d.fecha);
    const nota = d.antes_de_abrir ? "" : solo ? (abre(d) ? "" : "Cerrado") : !d.abierto ? "Cerrado" : d.libres === 0 ? "Agotado" : d.libres < n ? `Quedan ${d.libres}` : d.libres <= 5 ? `Quedan ${d.libres}` : "";
    const off = !abre(d);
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
  const d = diasDe().find((x) => x.fecha === st.fecha);
  if (st.envio) {
    $("#nota-dia").textContent = d ? `${fechaLarga(d.fecha)} · elige en qué horario te ${T.lo} llevamos` : "Elige un día (envíos desde mañana).";
    $("#horas").classList.add("ventanas");
    $("#horas").innerHTML = d ? st.cat.envio.ventanas.map((v) => `<button type="button" class="hora" data-ventana="${v}" aria-pressed="${v === st.ventana}">${ventana(v)}</button>`).join("") : "";
    $("#horas").onclick = (e) => {
      const b = e.target.closest("button.hora");
      if (!b) return;
      st.ventana = b.dataset.ventana;
      pintarHoras();
    };
    return;
  }
  $("#horas").classList.remove("ventanas");
  $("#nota-dia").textContent = d ? `${fechaLarga(d.fecha)} · elige la hora en que pasas` : "Elige un día.";
  if (d && !horasDe(d).includes(st.hora)) st.hora = null;      // al agregar una lata, las horas de antes de las 11 ya no aplican
  $("#horas").innerHTML = d ? horasDe(d).map((h) => `<button type="button" class="hora" data-hora="${h}" aria-pressed="${h === st.hora}">${hora12(h)}</button>`).join("") : "";
  $("#horas").onclick = (e) => {
    const b = e.target.closest("button.hora");
    if (!b) return;
    st.hora = b.dataset.hora;
    pintarHoras();
  };
}

function actualizarTotal() {
  const n = nLatas(), b = nCafe();
  const envio = st.envio && st.zona ? st.zona.costo : 0;
  const total = Object.entries(st.cant).reduce((s, [id, c]) => s + precio(id) * c, 0) + st.cafe.reduce((s, l) => s + precioCafe(l) * l.n, 0) + envio;
  const partes = [b ? `${b} ${b === 1 ? "bolsa" : "bolsas"}` : "", n ? `${n} ${n === 1 ? "lata" : "latas"}` : ""].filter(Boolean);
  $("#resumen").textContent = partes.length ? partes.join(" + ") + (envio ? " + envío" : "") : T.vacio;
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
  if (!nLatas() && !nCafe()) return error(CAFE ? "Elige tu café y toca «Agregar»." : "Elige al menos una lata.");
  if (st.envio) {
    if (!st.fecha || !st.ventana) return error("Elige el día y el horario de entrega.");
    if (!st.zona) return error(f.cp.value.length === 5 ? "Lo sentimos, por ahora no tenemos envío a ese código postal. Puedes elegir «Recoger en sucursal» y pasar por tu lata a CIMA Polanco (Virgilio 90).".replace("tu lata", T.tuyo) : "Escribe el código postal de la entrega.");
    if (f.calle.value.trim().length < 3) return error("Escribe la calle y el número de la entrega.");
    if (f.colonia.value.trim().length < 2) return error("Escribe la colonia de la entrega.");
    if (f.recibe.value.trim().length < 2) return error("Escribe quién recibe.");
    if (f.tel.value.replace(/\D/g, "").length < 10) return error("Escribe el teléfono de quien recibe (10 dígitos).");
  } else if (!st.fecha || !st.hora) return error("Elige el día y la hora en que pasas.");
  if (f.nombre.value.trim().length < 2) return error("Escribe tu nombre.");
  if (f.whatsapp.value.replace(/\D/g, "").length < 10) return error("Escribe tu WhatsApp a 10 dígitos.");
  const datos = { sucursal: st.suc, fecha: st.fecha, hora: st.hora, nombre: f.nombre.value, whatsapp: f.whatsapp.value,
                  latas: Object.fromEntries(Object.entries(st.cant).filter(([, c]) => c > 0)) };
  if (CAFE) datos.cafe = st.cafe;
  if (st.envio) {
    Object.assign(datos, { tipo: "envio", sucursal: undefined, hora: undefined, ventana: st.ventana,
      entrega: Object.fromEntries(["cp", "calle", "colonia", "referencias", "recibe", "tel"].map((k) => [k, f[k].value])) });
  }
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
  const cafes = p.cafe || [], hayLatas = Object.keys(p.detalle).length > 0;
  const M = !cafes.length ? { t: "Tu lata", l: "lista", te: "Te la llevamos", fin: "¡Que las disfrutes!" }     // textos según lo que lleva
    : { t: hayLatas ? "Tu pedido" : "Tu café", l: "listo", te: "Te lo llevamos", fin: "¡Que lo disfrutes!" };
  const latas = [...cafes.map((l) => `${l.n} × ${l.nombre} ${l.tamano}, ${molienda(l.molienda).toLowerCase()}`),
    ...Object.entries(p.detalle).map(([id, c]) => `${c} × ${cafes.length ? "Lata " : ""}${id.replace(/-/g, " ").replace(/\b\w/g, (x) => x.toUpperCase())}`)].join(" · ");
  const e = p.entrega;
  const cuando = e ? `${fechaLarga(p.fecha)} de ${ventana(e.ventana)}` : `${fechaLarga(p.fecha)} a las ${hora12(p.hora)} en ${SUCS[p.sucursal] || p.sucursal}`;
  const donde = e ? `${e.calle}, ${e.colonia}, CP ${e.cp} · recibe ${e.recibe}` : "";
  const cabeza = `<header><span class="dato folio">Pedido ${esc(p.folio)}</span></header>`;
  const resumen = e ? `<p class="suave">${esc(latas)} · envío ${pesosSin(p.envio)}<br>Envío a domicilio: ${esc(cuando)}<br>${esc(donde)}</p>`
                    : `<p class="suave">${esc(latas)}<br>${esc(cuando)}</p>`;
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
      <p class="aviso">Estamos revisando tu pago. <b>Aquí mismo te confirmamos</b>: esta página cambia sola a «Pago confirmado». Puedes cerrarla y volver después; en este celular la encuentras en cimacafe.com.mx/${T.ruta}.</p>
      ${liga}
      <details class="letra"><summary>¿Subiste el archivo equivocado?</summary>${subida("Cambiar comprobante")}</details>`;
    sondeo = setInterval(() => verPago(folio, token), 30000);
  } else if (e && (p.estado === "aprobado" || p.estado === "lista")) {
    const titulo = p.en_camino ? "¡Va en camino!" : p.estado === "lista" ? `¡${M.t} está ${M.l}!` : "¡Pago confirmado!";
    const texto = p.en_camino ? `${M.t} ya salió con el repartidor. Llega a ${esc(e.calle)} el ${esc(cuando)}; recibe ${esc(e.recibe)}.`
      : `${M.te} el ${esc(cuando)} a ${esc(e.calle)}, ${esc(e.colonia)}. Recibe ${esc(e.recibe)}. Aquí mismo verás cuando vaya en camino.`;
    caja.innerHTML = `${cabeza}<h2 class="h2">${titulo}</h2>${resumen}<p class="aviso verde">${texto}</p>${liga}${otro}`;
    if (!p.en_camino) sondeo = setInterval(() => verPago(folio, token), 60000);
  } else if (p.estado === "aprobado" || p.estado === "lista") {
    caja.innerHTML = `${cabeza}<h2 class="h2">${p.estado === "lista" ? `¡${M.t} está ${M.l}!` : "¡Pago confirmado!"}</h2>${resumen}
      <p class="aviso verde">Te esperamos el ${esc(cuando)}. Di tu nombre y el pedido <b>${esc(p.folio)}</b> en la barra.</p>${liga}${otro}`;
    if (p.estado === "aprobado") sondeo = setInterval(() => verPago(folio, token), 60000);
  } else if (p.estado === "entregada") {
    caja.innerHTML = `${cabeza}<h2 class="h2">Entregado. ${M.fin}</h2>${resumen}${otro}`;   // igual para envío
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
