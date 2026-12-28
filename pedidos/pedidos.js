// Pantalla de pedidos de latas y café en bolsa: Diego (reembolsos, días y cupo) y la sucursal (lista y entregada).
import { api, pesos, fechaLarga, hora12, esc, disponible } from "../latas/api.js?v=75f70e10";

const $ = (s) => document.querySelector(s);
const SESION = "cima-pedidos-sesion", SUC = "cima-pedidos-sucursal";
const NOMBRES = { polanco: "Polanco", roma: "Roma" };
const ESTADOS = { apartado: "Esperando pago", por_revisar: "Por revisar", aprobado: "Pagado", lista: "Lista", entregada: "Entregada",
                  vencido: "Venció", rechazado: "Rechazado" };
const ESTADOS_TARJETA = { apartado: "Pagando", por_revisar: "Lo revisa el banco", rechazado: "No pasó el pago", vencido: "No terminó de pagar" };
let sesion = JSON.parse(localStorage.getItem(SESION) || "null");
let pestana = null, latas = {}, timer = null, vistos = null, audio = null;

const llamar = (ruta, op = {}) => api(ruta, { ...op, sesion: sesion?.token }).catch((e) => {
  if (e.estado === 401) salir();
  throw e;
});

function toast(msg) {
  const t = Object.assign(document.createElement("div"), { className: "toast", textContent: msg, role: "status" });
  document.body.append(t);
  setTimeout(() => t.remove(), 3500);
}

function salir() {
  localStorage.removeItem(SESION);
  sesion = null;
  clearInterval(timer);
  $("#panel").hidden = true;
  $("#entrar").hidden = false;
  $("#quien").textContent = "";
}

const PESTANAS = {
  admin: [["proximos", "Próximos"], ["sucursal", "Sucursal"], ["dias", "Días y cupo"], ["ajustes", "Ajustes"], ["todos", "Todos"], ["revisar", "En revisión"]],
  sucursal: [["sucursal", "Pedidos"]],
};

async function arrancar() {
  if (!disponible) { $("#entrar").hidden = false; $("#error-entrar").textContent = "Todavía no está conectada la base de pedidos."; $("#error-entrar").hidden = false; return; }
  if (!sesion) { $("#entrar").hidden = false; return; }
  $("#entrar").hidden = true;
  $("#panel").hidden = false;
  $("#quien").innerHTML = `${sesion.rol === "admin" ? "Admin" : "Sucursal"} · <a href="#" id="salir">Salir</a>`;
  $("#salir").onclick = (e) => { e.preventDefault(); salir(); };
  const tabs = PESTANAS[sesion.rol];
  pestana ??= tabs[0][0];
  pintarPestanas();
  await mostrar();
  clearInterval(timer);
  timer = setInterval(() => (["proximos", "revisar", "sucursal"].includes(pestana) ? mostrar(true) : avisos()), 20000);
}

function pintarPestanas(nRevisar) {
  $("#pestanas").hidden = PESTANAS[sesion.rol].length < 2;
  $("#pestanas").innerHTML = PESTANAS[sesion.rol].map(([id, t]) =>
    `<button type="button" data-p="${id}" aria-pressed="${id === pestana}">${t}${id === "revisar" && nRevisar ? `<span class="num">${nRevisar}</span>` : ""}</button>`).join("");
  $("#pestanas").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    pestana = b.dataset.p;
    pintarPestanas(nRevisar);
    mostrar();
  };
}

async function avisos() {
  if (sesion.rol !== "admin") return null;
  const r = await llamar("/api/admin/resumen");
  pintarPestanas(r.por_revisar);
  const a = [];
  if (!r.tarjeta_ok) a.push(`<p class="aviso rojo">Falta conectar el pago con tarjeta: la página no recibe pedidos hasta entonces.</p>`);
  if (r.aviso) a.push(`<p class="aviso">Quedan <b>${r.quedan}</b> latas vacías para vender (aviso a las ${r.ajustes.aviso_quedan}). ${r.quedan <= 0 ? "La página ya dice «Agotado»." : "Pide más o ajusta el número en Ajustes."}</p>`);
  $("#alerta").innerHTML = a.join("");
  return r;
}

async function mostrar(silencio = false) {
  const v = $("#vista");
  if (!silencio) v.innerHTML = `<p class="suave">Cargando…</p>`;
  try {
    const r = sesion.rol === "admin" ? await avisos() : null;
    if (pestana === "sucursal") return await vistaSucursal(v, silencio);
    if (pestana === "dias") return vistaDias(v, r);
    if (pestana === "ajustes") return vistaAjustes(v, r);
    const { pedidos } = await llamar(`/api/admin/pedidos?vista=${pestana}`);
    v.innerHTML = `<div class="lista">${pedidos.map(tarjetaAdmin).join("") || `<p class="suave">${pestana === "revisar" ? "No hay pagos en revisión. Los pagos con tarjeta se confirman solos." : "Nada por aquí."}</p>`}</div>`;
    v.onclick = accionAdmin;
  } catch (e) {
    if (!silencio) v.innerHTML = `<p class="aviso rojo">${esc(e.message)}</p>`;
  }
}

const ventana = (v) => `${hora12(v.slice(0, 5))} a ${hora12(v.slice(6))}`;
const estadoDe = (p) => (p.reembolso_en ? "Reembolsado" : p.medio === "tarjeta" && ESTADOS_TARJETA[p.estado] ? ESTADOS_TARJETA[p.estado] : p.en_camino_en && p.estado === "lista" ? "En camino" : ESTADOS[p.estado]);
const lineaEnvio = (p) => (p.tipo === "envio" ? `<div class="chico"><b>Envío</b> (zona ${p.entrega.zona}, ${pesos(p.envio)}) · ${esc(p.entrega.calle)}, ${esc(p.entrega.colonia)}, CP ${esc(p.entrega.cp)} · recibe ${esc(p.entrega.recibe)} <a href="tel:${esc(p.entrega.tel)}">${esc(p.entrega.tel)}</a></div>` : "");
const listaLatas = (detalle) => Object.entries(detalle).map(([id, c]) => `${c} × ${esc(latas[id] || id)}`).join(" · ");
// Pedidos con café: una línea por producto, con cantidad, tamaño y molienda bien visibles (si también lleva latas, van en la misma lista)
const listaCafe = (p) => (p.cafe?.length ? `<ul class="bolsas">${p.cafe.map((l) => `<li><span class="n">${l.n} ×</span> ${esc(l.nombre)}
  <span class="tam">${esc(l.tamano)}</span>${l.tueste ? `<span class="mol">Tueste ${esc(l.tueste)}</span>` : ""}<span class="mol">${l.molienda === "en grano" ? "En grano" : `Moler para ${esc(l.molienda)}`}</span></li>`).join("")}
  ${Object.entries(p.detalle).map(([id, c]) => `<li><span class="n">${c} ×</span> Lata ${esc(latas[id] || id)}</li>`).join("")}</ul>` : "");
const soloLatas = (p) => (p.cafe?.length ? "" : listaLatas(p.detalle));
const wa = (n) => `https://wa.me/52${n}`;

function tarjetaAdmin(p) {
  const tarjeta = p.medio === "tarjeta";
  const botones = tarjeta
    ? p.estado === "por_revisar" ? `<div class="acciones"><button class="btn chico rojo" data-a="rechazar" data-f="${p.folio}">Cancelar pedido</button></div>`
      : ["aprobado", "lista", "entregada"].includes(p.estado) && !p.reembolso_en ? `<div class="acciones"><button class="btn chico linea" data-a="reembolsar" data-f="${p.folio}" data-total="${pesos(p.total)}" data-nombre="${esc(p.nombre)}">Reembolsar</button></div>` : ""
    : ["por_revisar", "apartado"].includes(p.estado)
    ? `<div class="acciones"><button class="btn chico verde" data-a="aprobar" data-f="${p.folio}">Aprobar</button><button class="btn chico rojo" data-a="rechazar" data-f="${p.folio}">Rechazar</button></div>` : "";
  const vence = p.estado === "apartado" && !tarjeta ? ` · vence ${new Date(p.vence).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" })}` : "";
  return `<article class="pedido">
    <div class="arriba"><b>${esc(p.nombre)}</b><span class="etiqueta ${p.estado}">${estadoDe(p)}${vence}</span></div>
    ${listaCafe(p)}
    <div>${soloLatas(p) ? `${soloLatas(p)} · ` : ""}<b>${pesos(p.total)}</b>${p.tipo === "envio" ? " (incluye envío)" : ""}</div>
    <div class="chico suave">${p.tipo === "envio" ? `Envío · ${fechaLarga(p.fecha)} · ${ventana(p.entrega.ventana)}` : `${esc(NOMBRES[p.sucursal])} · ${fechaLarga(p.fecha)} · ${hora12(p.hora)}`} · ${esc(p.folio)}</div>
    ${lineaEnvio(p)}
    <div class="chico"><a href="${wa(p.whatsapp)}" target="_blank" rel="noopener">WhatsApp ${esc(p.whatsapp)}</a>${p.motivo && !p.reembolso_en ? ` · ${esc(p.motivo)}` : ""}</div>
    <div class="chico suave">${tarjeta ? esc(p.tarjeta || "Tarjeta") : "Transferencia"}</div>
    ${p.comprobante ? `<button class="btn chico linea" data-a="ver" data-f="${p.folio}">Ver comprobante</button><div id="comp-${p.folio}"></div>` : p.estado === "apartado" && !tarjeta ? `<p class="chico suave">Aún no sube comprobante.</p>` : ""}
    ${botones}
  </article>`;
}

async function accionAdmin(e) {
  const b = e.target.closest("[data-a]");
  if (!b) return;
  const folio = b.dataset.f;
  if (b.dataset.a === "ver") {
    const caja = $(`#comp-${folio}`);
    const r = await llamar(`/api/admin/pedidos/${folio}/comprobante`, { crudo: true });
    const blob = await r.blob();
    const url = URL.createObjectURL(blob);
    caja.innerHTML = blob.type.startsWith("image/") ? `<img class="comprobante-img" src="${url}" alt="Comprobante ${esc(folio)}">`
      : `<a class="btn chico" href="${url}" target="_blank" rel="noopener">Abrir PDF</a>`;
    b.remove();
    return;
  }
  let datos = {};
  if (b.dataset.a === "reembolsar") {
    if (!confirm(`¿Reembolsar ${b.dataset.total} a ${b.dataset.nombre}?\n\nMercado Pago regresa todo el dinero a su tarjeta y se cancela el pedido. No se puede deshacer.`)) return;
  } else if (b.dataset.a === "rechazar" && b.textContent === "Cancelar pedido") {
    if (!confirm(`¿Cancelar el pedido ${folio}? Si el banco lo aprueba después, el dinero se le regresa solo.`)) return;
  } else if (b.dataset.a === "rechazar") {
    const motivo = prompt("¿Por qué se rechaza? (el cliente lo verá)", "No encontramos la transferencia con ese monto.");
    if (motivo === null) return;
    datos = { motivo };
  } else if (!confirm(`¿Confirmas que llegó el pago del pedido ${folio}?`)) return;
  b.disabled = true;
  try {
    await llamar(`/api/pedidos/${folio}/${b.dataset.a}`, { metodo: "POST", datos });
    toast(b.dataset.a === "reembolsar" ? "Reembolsado: el dinero va de regreso a su tarjeta." : b.dataset.a === "aprobar" ? "Aprobado: la sucursal ya lo ve y el cliente lo ve en su página." : "Rechazado: se liberó el lugar.");
    mostrar(true);
  } catch (err) {
    toast(err.message);
    b.disabled = false;
  }
}

// ── Sucursal ─────────────────────────────────────────────────────────────────
function sonar() {
  try {
    audio ??= new AudioContext();
    [0, 0.25, 0.5].forEach((t) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.4, audio.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t + 0.2);
      o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + t);
      o.stop(audio.currentTime + t + 0.2);
    });
    navigator.vibrate?.([200, 100, 200]);
  } catch { /* sin sonido */ }
}

async function vistaSucursal(v, silencio) {
  const suc = localStorage.getItem(SUC) || "polanco";
  const r = await llamar(`/api/sucursal/pedidos?sucursal=${suc}`);
  latas = r.latas;
  const nuevos = r.pedidos.filter((p) => p.estado === "aprobado").map((p) => p.folio);
  if (vistos && nuevos.some((f) => !vistos.has(f))) { sonar(); toast("Nuevo pedido pagado"); }
  vistos = new Set([...(vistos || []), ...nuevos]);
  if (silencio && v.dataset.cual === suc && v.dataset.huella === JSON.stringify(r.pedidos)) return;
  v.dataset.cual = suc;
  v.dataset.huella = JSON.stringify(r.pedidos);
  const manana = new Date(Date.parse(r.hoy + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
  const bloque = (f, titulo) => {
    const todos = r.pedidos.filter((p) => p.fecha === f);
    const ps = todos.filter((p) => p.tipo !== "envio"), envios = todos.filter((p) => p.tipo === "envio");
    const faltan = todos.filter((p) => p.estado !== "entregada");
    const pend = faltan.reduce((s, p) => s + p.n_latas, 0), bolsas = faltan.reduce((s, p) => s + (p.n_cafe || 0), 0);
    return `<h2 class="h2" style="margin-top:18px">${titulo}</h2><p class="chico suave">${fechaLarga(f)} · ${pend} latas${bolsas ? ` y ${bolsas} ${bolsas === 1 ? "bolsa" : "bolsas"} de café` : ""} por entregar</p>
      <div class="lista">${ps.map(tarjetaSucursal).join("") || `<p class="suave">Sin pedidos para recoger.</p>`}</div>
      ${envios.length ? `<h3 class="h2" style="margin-top:14px;font-size:20px">Envíos · ${fechaLarga(f)}</h3>
        <p class="chico suave">Cuando salga: pide el repartidor en Lalamove o Uber (moto «Regular», o «Agrupado» si alcanza la ventana) y págalo con la tarjeta de CIMA.</p>
        <div class="lista">${envios.map(tarjetaEnvio).join("")}</div>` : ""}`;
  };
  v.innerHTML = `<div class="acciones" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      ${Object.entries(NOMBRES).map(([id, n]) => `<button class="btn chico ${id === suc ? "" : "linea"}" data-suc="${id}">${n}</button>`).join("")}
      <button class="btn chico amarillo" id="sonido">${audio ? "Sonido activado" : "Activar sonido"}</button></div>
    ${bloque(r.hoy, "Hoy")}${bloque(manana, "Mañana")}`;
  v.onclick = async (e) => {
    const s = e.target.closest("[data-suc]");
    if (s) { localStorage.setItem(SUC, s.dataset.suc); vistos = null; return mostrar(); }
    if (e.target.id === "sonido") { sonar(); e.target.textContent = "Sonido activado"; return; }
    const b = e.target.closest("[data-a]");
    if (!b) return;
    const p = r.pedidos.find((x) => x.folio === b.dataset.f);
    if (b.dataset.a === "en_camino" && !confirm(`Pide el repartidor en Lalamove o Uber: moto «Regular», o «Agrupado» si alcanza la ventana. Págalo con la tarjeta de CIMA.\n\nDirección: ${p.entrega.calle}, ${p.entrega.colonia}, CP ${p.entrega.cp}${p.entrega.referencias ? ` (${p.entrega.referencias})` : ""}\nRecibe: ${p.entrega.recibe} · ${p.entrega.tel}\n\n¿Ya salió con el repartidor?`)) return;
    if (b.dataset.a === "entregada" && !confirm(`¿Entregaste el pedido ${p.folio} ${p.tipo === "envio" ? `a ${p.entrega.recibe}` : `a ${p.nombre}`}?\n\nRegístralo en Polo como venta pagada con TRANSFERENCIA (ya se cobró en línea; no lo pases por la terminal): ${pesos(p.total)}${p.tipo === "envio" ? ` (incluye envío ${pesos(p.envio)})` : ""}.`)) return;
    b.disabled = true;
    try {
      await llamar(`/api/pedidos/${p.folio}/${b.dataset.a}`, { metodo: "POST", datos: {} });
      toast(b.dataset.a === "entregada" ? "Entregada. Regístralo en Polo como transferencia." : b.dataset.a === "en_camino" ? "En camino: el cliente ya lo ve." : "Marcada como lista.");
      mostrar(true);
    } catch (err) {
      toast(err.message);
      b.disabled = false;
    }
  };
}

function tarjetaSucursal(p) {
  const clase = p.estado === "entregada" ? "entregado" : p.estado === "lista" ? "lista-ok" : "";
  const botones = p.estado === "entregada" ? "" : `<div class="acciones">
    ${p.estado === "aprobado" ? `<button class="btn chico linea" data-a="lista" data-f="${p.folio}">Lista</button>` : ""}
    <button class="btn chico verde" data-a="entregada" data-f="${p.folio}">Entregada</button></div>`;
  return `<article class="pedido ${clase}">
    <div class="arriba"><span class="hora-grande">${hora12(p.hora)}</span><span class="etiqueta ${p.estado}">${ESTADOS[p.estado]}</span></div>
    <div><b>${esc(p.nombre)}</b>${soloLatas(p) ? ` · ${soloLatas(p)}` : ""}</div>
    ${listaCafe(p)}
    <div class="chico suave">Pedido ${esc(p.folio)} · ${pesos(p.total)}</div>
    ${botones}
  </article>`;
}

function tarjetaEnvio(p) {
  const e = p.entrega;
  const clase = p.estado === "entregada" ? "entregado" : p.estado === "lista" ? "lista-ok" : "";
  const sig = p.estado === "aprobado" ? `<button class="btn chico linea" data-a="lista" data-f="${p.folio}">Lista</button>`
    : p.estado === "lista" && !p.en_camino_en ? `<button class="btn chico amarillo" data-a="en_camino" data-f="${p.folio}">En camino</button>`
    : p.estado === "lista" ? `<button class="btn chico verde" data-a="entregada" data-f="${p.folio}">Entregada</button>` : "";
  return `<article class="pedido ${clase}">
    <div class="arriba"><span class="hora-grande">${ventana(e.ventana)}</span><span class="etiqueta ${p.estado}">${estadoDe(p)}</span></div>
    <div><b>${esc(e.recibe)}</b>${soloLatas(p) ? ` · ${soloLatas(p)}` : ""}</div>
    ${listaCafe(p)}
    <div>${esc(e.calle)}, ${esc(e.colonia)}, CP ${esc(e.cp)}${e.referencias ? `<br><span class="chico suave">${esc(e.referencias)}</span>` : ""}</div>
    <div class="chico">Tel. de quien recibe: <a href="tel:${esc(e.tel)}">${esc(e.tel)}</a></div>
    <div class="chico suave">Pedido ${esc(p.folio)} · pagó ${esc(p.nombre)} · ${pesos(p.total)} con envío</div>
    ${sig ? `<div class="acciones">${sig}</div>` : ""}
  </article>`;
}

// ── Días y ajustes (Diego) ───────────────────────────────────────────────────
function vistaDias(v, r) {
  v.innerHTML = r.calendario.map((s) => `<h2 class="h2" style="margin-top:18px">${esc(s.nombre)}</h2><div class="cal">
    ${s.dias.map((d) => `<div class="cal-dia ${d.cerrado ? "cerrado" : ""}">
      <div><b>${fechaLarga(d.fecha)}</b><br><span class="chico suave">${d.antes_de_abrir ? "Antes de abrir" : `${d.ocupado} de ${d.cupo} latas`}</span></div>
      <input type="number" min="0" max="1000" value="${d.cupo}" aria-label="Cupo del ${d.fecha}" data-s="${s.id}" data-f="${d.fecha}" data-cerrado="${d.cerrado ? 1 : 0}">
      <button class="btn chico ${d.cerrado ? "" : "linea"}" data-s="${s.id}" data-f="${d.fecha}" data-c="${d.cerrado ? 0 : 1}" data-cupo="${d.cupo_propio ? d.cupo : ""}">${d.cerrado ? "Abrir" : "Cerrar"}</button>
    </div>`).join("")}</div>`).join("") + `<p class="chico suave" style="padding:16px 0 40px">Cambia el número para dar otro cupo de latas ese día (el café no gasta cupo). «Cerrar» quita el día para latas y café.</p>`;
  const guardar = async (datos) => {
    try { await llamar("/api/admin/dias", { metodo: "POST", datos }); toast("Guardado"); mostrar(true); } catch (e) { toast(e.message); }
  };
  v.onclick = (e) => {
    const b = e.target.closest("button[data-c]");
    if (b) guardar({ sucursal: b.dataset.s, fecha: b.dataset.f, cerrado: b.dataset.c === "1", cupo: b.dataset.cupo === "" ? null : +b.dataset.cupo });
  };
  v.onchange = (e) => {
    const i = e.target.closest("input[type=number]");
    if (i) guardar({ sucursal: i.dataset.s, fecha: i.dataset.f, cerrado: i.dataset.cerrado === "1", cupo: +i.value });
  };
}

function vistaAjustes(v, r) {
  const a = r.ajustes;
  v.innerHTML = `<form id="aj" class="campos" style="padding-bottom:40px">
    <h2 class="h2">Latas</h2>
    <label class="campo"><span>Latas vacías que quedan para vender (hoy: ${r.quedan}; ya en pedidos: ${r.usadas})</span><input name="quedan" type="number" min="0" value="${r.quedan}"></label>
    <label class="campo"><span>Avisarme cuando queden</span><input name="aviso_quedan" type="number" min="0" value="${a.aviso_quedan}"></label>
    <label class="campo"><span>Cupo normal por día y sucursal</span><input name="cupo_dia" type="number" min="0" value="${a.cupo_dia}"></label>
    <h2 class="h2" style="margin-top:12px">Qué se puede pedir</h2>
    <p class="chico suave">Las latas y sucursales apagadas se ven como «Coming soon».</p>
    ${r.activas.sucursales.map((x) => `<label class="check"><input type="checkbox" name="suc-${x.id}" ${x.activa ? "checked" : ""}><span>Sucursal ${esc(x.nombre)}</span></label>`).join("")}
    ${r.activas.latas.map((x) => `<label class="check"><input type="checkbox" name="lata-${x.id}" ${x.activa ? "checked" : ""}><span>Lata ${esc(x.nombre)}</span></label>`).join("")}
    <h2 class="h2" style="margin-top:12px">Café en bolsa</h2>
    <p class="chico suave">Apaga un café o un tamaño cuando se acabe: en la página se ve «Agotado».</p>
    ${r.activas.cafes.map((c) => `<div class="aj-cafe"><label class="check"><input type="checkbox" name="cafe-${c.id}" ${c.activa ? "checked" : ""}><span><b>${esc(c.nombre)}</b></span></label>
      <div class="tams">${c.tamanos.map((t) => `<label class="check"><input type="checkbox" name="tam-${c.id}/${esc(t.tamano)}" ${t.activa ? "checked" : ""}><span>${esc(t.tamano)} · $${t.precio}</span></label>`).join("")}</div></div>`).join("")}
    <h2 class="h2" style="margin-top:12px">Envío a domicilio</h2>
    <p class="chico suave">Sale de Polanco y usa el mismo cupo del día. Se pide con un día de anticipación. Zona 1: hasta 3 km · Zona 2: 3 a 7 km · Zona 3: 7 a 12 km · Zona 4: 12 a 15 km. Sin tarifa, esa zona no recibe envíos.</p>
    ${[1, 2, 3, 4].map((z) => `<label class="campo"><span>Tarifa zona ${z} (pesos; vacío = sin envío) · ${r.envio.cps[z] || 0} códigos postales</span><input name="tarifa_z${z}" type="number" min="0" max="5000" value="${r.envio.tarifas[z] || ""}"></label>`).join("")}
    <label class="campo"><span>Horarios de entrega (separados por coma)</span><input name="ventanas" autocomplete="off" value="${esc(r.envio.ventanas.join(", "))}"></label>
    <label class="check"><input type="checkbox" name="envio_activo" ${r.envio.activo ? "checked" : ""}><span>Mostrar «Envío a domicilio» en la página${r.envio.visible ? " (se ve hoy)" : ""}</span></label>
    <div class="campo"><span>Zona de un código postal</span>
      <div style="display:flex;gap:8px"><input name="cp" inputmode="numeric" maxlength="5" placeholder="11560" style="flex:1">
        <select name="cp_zona" style="flex:1"><option value="">—</option><option value="1">Zona 1</option><option value="2">Zona 2</option><option value="3">Zona 3</option><option value="4">Zona 4</option><option value="0">No llegamos</option></select></div>
      <span class="chico suave" id="cp-info">Escribe un CP para ver su zona; elige otra para corregirla y guarda.</span></div>
    <p class="error" id="error-aj" hidden></p>
    <button class="btn ancho">Guardar</button>
    <p class="chico suave">Las latas que se venden en barra también usan latas vacías: si vendes en tienda, baja el número de «quedan».</p>
  </form>`;
  const fcp = $("#aj").elements.cp, fz = $("#aj").elements.cp_zona;
  fcp.oninput = async () => {
    fcp.value = fcp.value.replace(/\D/g, "");
    fz.value = fz.dataset.antes = "";
    if (fcp.value.length < 5) return ($("#cp-info").textContent = "Escribe un CP para ver su zona; elige otra para corregirla y guarda.");
    const c = await llamar(`/api/admin/cp/${fcp.value}`).catch((err) => ({ error: err.message }));
    if (c.cp !== fcp.value) return;
    fz.value = fz.dataset.antes = c.zona ?? "";
    $("#cp-info").textContent = c.zona == null ? "Ese CP no está en la lista: elige su zona y guarda." : `${c.nombre || "CP " + c.cp}${c.km != null ? ` · ${c.km} km en línea recta` : ""} · ${c.zona ? `zona ${c.zona}` : "no llegamos"}`;
  };
  $("#aj").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const datos = { cupo_dia: +f.cupo_dia.value, aviso_quedan: +f.aviso_quedan.value };
    if (+f.quedan.value !== r.quedan) datos.quedan = +f.quedan.value;
    const activas = { sucursales: {}, latas: {}, cafes: {}, tamanos: {} };
    for (const x of r.activas.sucursales) if (f[`suc-${x.id}`].checked !== x.activa) activas.sucursales[x.id] = f[`suc-${x.id}`].checked;
    for (const x of r.activas.latas) if (f[`lata-${x.id}`].checked !== x.activa) activas.latas[x.id] = f[`lata-${x.id}`].checked;
    for (const c of r.activas.cafes) {
      if (f[`cafe-${c.id}`].checked !== c.activa) activas.cafes[c.id] = f[`cafe-${c.id}`].checked;
      for (const t of c.tamanos) {
        const k = `${c.id}/${t.tamano}`;
        if (f[`tam-${k}`].checked !== t.activa) activas.tamanos[k] = f[`tam-${k}`].checked;
      }
    }
    if (Object.values(activas).some((x) => Object.keys(x).length)) datos.activas = activas;
    for (const z of [1, 2, 3, 4]) {
      const t = f[`tarifa_z${z}`].value.trim() === "" ? null : +f[`tarifa_z${z}`].value;
      if (t !== (r.envio.tarifas[z] || null)) datos[`tarifa_z${z}`] = t;
    }
    const vs = f.ventanas.value.split(",").map((x) => x.replace(/\s|–|—/g, "").replace(/a/g, "-")).filter(Boolean);
    if (vs.join() !== r.envio.ventanas.join()) datos.envio_ventanas = vs;
    if (f.envio_activo.checked !== r.envio.activo) datos.envio_activo = f.envio_activo.checked;
    if (/^\d{5}$/.test(f.cp.value) && f.cp_zona.value !== "" && f.cp_zona.value !== f.cp_zona.dataset.antes) datos.cp_zona = { cp: f.cp.value, zona: +f.cp_zona.value };
    try {
      await llamar("/api/admin/ajustes", { metodo: "POST", datos });
      toast("Guardado");
      mostrar();
    } catch (err) {
      $("#error-aj").textContent = err.message;
      $("#error-aj").hidden = false;
    }
  };
}

$("#entrar").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target.elements;
  $("#error-entrar").hidden = true;
  try {
    const r = await api("/api/entrar", { metodo: "POST", datos: { usuario: f.usuario.value, clave: f.clave.value } });
    sesion = r;
    localStorage.setItem(SESION, JSON.stringify(r));
    f.clave.value = "";
    pestana = null;
    arrancar();
  } catch (err) {
    $("#error-entrar").textContent = err.message;
    $("#error-entrar").hidden = false;
  }
};

(async () => {
  // los nombres de las latas para las tarjetas de Diego
  if (disponible) await api("/api/catalogo").then((c) => c.latas.forEach((l) => (latas[l.id] = l.nombre))).catch(() => {});
  arrancar();
})();
