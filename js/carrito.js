// /carrito/: finalizar compra. Contacto, entrega, día y tarjeta en una sola página. El pedido ya hecho se ve con pedido.js.
import { api, disponible, fechaLarga, fechaCorta, hora12, esc } from "../latas/api.js?v=75f70e10";
import { $, carrito, cuantos, subtotal, guardar, vaciar, htmlLineas, escucharLineas, precioCorto, avisoEnvio } from "./tienda.js?v=5c5fdd95";
import { GUARDADO, ventana, pesosSin, verPago } from "./pedido.js?v=3ada619d";
import { camposDeTarjeta, verificarConBanco } from "./tarjeta.js?v=7b201d48";

const INTENTO = "cima-intento";        // la clave del cobro en curso, por si se corta la conexión o se cierra la página
const st = { cat: null, suc: "polanco", fecha: null, hora: null, envio: false, ventana: null, zona: null };
let sucPintadas = "", tarjeta = null, pagando = false;

const sucursal = () => st.cat.sucursales.find((s) => s.id === st.suc);
const soloCafe = () => !cuantos("lata");              // solo café: sin cupo de latas
const hayCafe = () => cuantos("cafe") > 0;           // el café en bolsa solo va a domicilio
const costoEnvio = () => (!st.envio || !st.zona ? 0 : st.cat.envio.gratis_desde && subtotal() >= st.cat.envio.gratis_desde ? 0 : st.zona.costo);
const EN_TIENDA = "Encuentra nuestro café en CIMA Polanco (Virgilio 90) y Roma (Insurgentes Sur 222).";
const diasDe = () => (st.envio ? st.cat.envio.dias : sucursal().dias);

function mostrarCerrado(html) {
  $("#cerrado").innerHTML = html;
  $("#cerrado").hidden = false;
  $("#forma").hidden = true;
}

async function inicio() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get("pedido")) {
    history.scrollRestoration = "manual";      // al apartar, la página de pago abre desde arriba
    await verPago(...h.get("pedido").split("."));
    return scrollTo({ top: 0, behavior: "instant" });
  }
  let noPaso = "";
  if (localStorage.getItem(INTENTO) && disponible) {     // recargó a medio cobro: primero se ve qué pasó
    try {
      return await terminar(await api(`/api/intentos/${localStorage.getItem(INTENTO)}`));
    } catch (err) {
      if (sinCargo(err)) localStorage.removeItem(INTENTO);  // sin conexión se conserva: «Pagar» vuelve a revisar antes de cobrar
      if (err.estado === 402) noPaso = err.message;
    }
  }
  let previo = null;
  try { previo = JSON.parse(localStorage.getItem(GUARDADO) || "null"); } catch {}
  if (previo) {
    $("#cerrado").innerHTML = `Tienes el pedido <b>${esc(previo.folio)}</b>. <a href="#pedido=${esc(previo.folio)}.${esc(previo.token)}">Ver mi pedido</a>`;
    $("#cerrado").hidden = false;
  }
  if (noPaso) {
    $("#cerrado").textContent = noPaso;
    $("#cerrado").classList.add("rojo");
    $("#cerrado").hidden = false;
  }
  if (!carrito().length) { $("#vacio").hidden = false; return; }
  if (!disponible) return mostrarCerrado("<b>Muy pronto.</b> Los pedidos en línea abren en unos días.");
  try {
    st.cat = await api("/api/catalogo");
  } catch (e) {
    return mostrarCerrado(esc(e.message));
  }
  if (!st.cat.ventas_abiertas) return mostrarCerrado("<b>Muy pronto.</b> Los pedidos en línea abren en unos días.");
  revisarLineas();
  st.suc = (st.cat.sucursales.find((s) => s.activa) || st.cat.sucursales[0]).id;
  $("#sucursales").addEventListener("change", (e) => recibir(e.target.value));
  escucharLineas($("#lineas"), error);
  document.addEventListener("carrito", pintarResumen);
  $("#p-dir [name=otro]").addEventListener("change", (e) => ($("#p-recibe").hidden = !e.target.checked));
  prepararCp();
  pintarResumen();
  try {
    tarjeta = await camposDeTarjeta(st.cat.tarjeta.publica, $("#tarjeta"));
  } catch {
    $("#tarjeta").innerHTML = `<p class="error">No cargó el pago con tarjeta. Revisa tu internet y vuelve a abrir la página.</p>`;
  }
}

// Lo que se agotó o cambió de precio desde que lo agregó
function revisarLineas() {
  const fuera = [];
  const quedan = carrito().filter((l) => {
    const p = l.tipo === "lata" ? st.cat.latas.find((x) => x.id === l.id) : (st.cat.cafes || []).find((x) => x.id === l.id);
    const t = l.tipo === "lata" ? p : p?.tamanos.find((x) => x.tamano === l.tamano);
    const hay = p?.activa && t?.activa && !(l.tipo === "lata" && st.cat.agotado);
    if (hay) l.precio = t.precio; else fuera.push(`${l.nombre}${l.tamano ? " " + l.tamano : ""}`);
    return hay;
  });
  guardar(quedan);
  if (fuera.length) {
    $("#cerrado").textContent = `Se agotó y lo quitamos de tu pedido: ${fuera.join(", ")}.`;
    $("#cerrado").hidden = false;
  }
}

function pintarResumen() {
  const hay = carrito().length > 0;
  $("#forma").hidden = !hay;
  $("#vacio").hidden = hay;
  if (!hay) return;
  const foco = document.activeElement?.dataset || {};
  $("#lineas").innerHTML = htmlLineas();
  if (foco.linea) $(`#lineas [data-linea="${foco.linea}"][data-suma="${foco.suma}"]`)?.focus();
  if (hayCafe() && !st.envio) recibir("envio", false);
  pintarSucursales();
  pintarZona();
  const envio = costoEnvio(), total = subtotal() + envio;
  $("#cuentas").innerHTML = (st.envio ? `<div><span>Productos</span><span>${precioCorto(subtotal())}</span></div><div><span>Envío</span><span>${!st.zona ? "Escribe tu código postal" : envio ? precioCorto(envio) : "Gratis"}</span></div>${st.cat.envio?.gratis_desde && (envio || !st.zona) ? `<p class="nota">${avisoEnvio()}</p>` : ""}` : "")
    + `<div class="gran"><span>Total</span><span>${precioCorto(total)}</span></div>`;
  $("#total").textContent = $("#total-arriba").textContent = precioCorto(total);
  pintarDias();
}

function pintarSucursales() {
  const cafe = hayCafe(), valor = st.envio ? "envio" : st.suc;
  const op = (v, titulo, texto, off) => `<label class="opcion"><input type="radio" name="sucursal" value="${v}" ${v === valor ? "checked" : ""} ${off ? "disabled" : ""}>
      <span><b>${esc(titulo)}</b><small>${esc(texto)}</small></span></label>`;
  const ops = st.cat.sucursales.filter((s) => s.activa).map((s) => op(s.id, `Recoger en ${s.nombre}`, s.direccion, cafe));
  if (st.cat.envio) ops.push(op("envio", "A domicilio", `Desde ${pesosSin(st.cat.envio.desde * 100)}, con un día de anticipación${st.cat.envio.gratis_desde ? `. Gratis desde ${precioCorto(st.cat.envio.gratis_desde)}` : ""}`));
  const html = ops.join("") + (cafe ? `<p class="nota">${st.cat.envio ? "El café en bolsa va solo a domicilio." : "Por ahora no tenemos envíos."} ${EN_TIENDA}${st.cat.envio && !soloCafe() ? " Para recoger tus latas, pídelas aparte." : ""}</p>` : "");
  const caja = $("#sucursales");
  if (sucPintadas === html) return;           // solo se vuelve a pintar si cambió, para no perder el foco
  const foco = caja.contains(document.activeElement);
  caja.innerHTML = sucPintadas = html;
  if (foco) $("input:checked", caja)?.focus();
}

function recibir(como, pintar = true) {
  st.envio = como === "envio" && !!st.cat.envio;
  if (como !== "envio") st.suc = como;
  st.fecha = st.hora = st.ventana = null;
  $("#p-dir").hidden = !st.envio;
  $("#t-dia").textContent = st.envio ? "¿Cuándo te lo llevamos?" : "¿Cuándo pasas?";
  error("");
  if (pintar) pintarResumen();
}

function prepararCp() {
  const f = $("#forma").elements, z = $("#zona"), cp = f.cp;
  cp.addEventListener("input", async () => {
    cp.value = cp.value.replace(/\D/g, "");
    st.zona = null;
    z.classList.remove("error");
    z.textContent = "";
    if (cp.value.length < 5) return pintarResumen();
    z.textContent = "Buscando…";
    try {
      const r = await api(`/api/envio/cp/${cp.value}`);
      if (r.cp !== cp.value) return;
      if (r.cubre) {
        st.zona = r;
        if (r.colonia && (!f.colonia.value || f.colonia.value === f.colonia.dataset.auto)) f.colonia.value = f.colonia.dataset.auto = r.colonia;   // no pisa lo que escribió el cliente
      } else {
        fueraDeZona(r.mensaje);
        return pintarResumen();
      }
    } catch (e) {
      z.textContent = e.message;
    }
    pintarResumen();
  });
}

function pintarZona() {
  if (st.zona) $("#zona").textContent = `Envío${st.zona.colonia ? ` a ${st.zona.colonia}` : ""}: ${costoEnvio() ? precioCorto(costoEnvio()) : "gratis"}`;
}

// CP sin envío: lo explica y, si son latas, deja pasar el pedido a recoger con un toque
function fueraDeZona(mensaje) {
  const z = $("#zona");
  z.classList.add("error");
  if (hayCafe()) return void (z.textContent = `Lo sentimos, por ahora no tenemos envío a ese código postal. ${EN_TIENDA}`);
  z.innerHTML = `${esc(mensaje)} <button type="button" class="cambiar">Cambiar a recoger</button>`;
  z.querySelector(".cambiar").onclick = () => {
    const r = $("#sucursales input[name=sucursal]:not([value=envio])");
    if (!r) return;
    r.checked = true;
    r.dispatchEvent(new Event("change", { bubbles: true }));
    $("#p-entrega").scrollIntoView({ behavior: "smooth", block: "start" });
  };
}

function pintarDias() {
  const solo = soloCafe(), n = Math.max(cuantos("lata"), 1), dias = diasDe();
  const abre = (d) => d.abierto && (solo || d.libres >= n);
  if (st.fecha && !dias.find((d) => d.fecha === st.fecha && abre(d))) st.fecha = st.hora = null;
  st.fecha ??= dias.find(abre)?.fecha || null;               // de entrada, el primer día disponible
  const x = $("#dias").scrollLeft;
  $("#dias").innerHTML = dias.map((d) => {
    const f = fechaCorta(d.fecha), off = !abre(d);
    const nota = d.antes_de_abrir ? "" : solo ? (off ? "Cerrado" : "") : !d.abierto ? "Cerrado" : d.libres === 0 ? "Agotado" : d.libres < n || d.libres <= 5 ? `Quedan ${d.libres}` : "";
    return `<button type="button" class="dia" data-fecha="${d.fecha}" aria-pressed="${d.fecha === st.fecha}" ${off ? "disabled" : ""}
      aria-label="${fechaLarga(d.fecha)}${nota ? ", " + nota : ""}"><span>${f.dia}</span><b>${f.num}</b><span>${f.mes}</span>${nota ? `<small>${nota}</small>` : ""}</button>`;
  }).join("");
  $("#dias").scrollLeft = x;
  $("#dias").onclick = (e) => {
    const b = e.target.closest("button.dia");
    if (!b || b.disabled) return;
    st.fecha = b.dataset.fecha;
    st.hora = null;
    pintarDias();
    $(`#dias [data-fecha="${st.fecha}"]`).focus({ preventScroll: true });
  };
  pintarHoras();
}

function pintarHoras() {
  const d = diasDe().find((x) => x.fecha === st.fecha), caja = $("#horas");
  $("#nota-dia").textContent = !d ? "" : st.envio ? `${fechaLarga(d.fecha)}, ¿en qué horario?` : `${fechaLarga(d.fecha)}, ¿a qué hora?`;
  caja.classList.toggle("ventanas", st.envio);
  if (!d) { caja.innerHTML = ""; return; }
  if (!st.envio && !d.horas.includes(st.hora)) st.hora = null;
  caja.innerHTML = (st.envio ? st.cat.envio.ventanas : d.horas).map((h) =>
    `<button type="button" class="hora" data-h="${h}" aria-pressed="${h === (st.envio ? st.ventana : st.hora)}">${st.envio ? ventana(h) : hora12(h)}</button>`).join("");
  caja.onclick = (e) => {
    const b = e.target.closest("button.hora");
    if (!b) return;
    st[st.envio ? "ventana" : "hora"] = b.dataset.h;
    pintarHoras();
    $(`#horas [data-h="${b.dataset.h}"]`).focus({ preventScroll: true });
  };
}

function error(msg, donde) {
  $("#error").textContent = msg;
  $("#error").hidden = !msg;
  if (!msg || !donde) return;
  const x = typeof donde === "string" ? $(donde) : donde;
  x.scrollIntoView({ behavior: "smooth", block: "center" });
  if (x.focus && x.tagName === "INPUT") x.focus({ preventScroll: true });
}

// Revisa todo antes de cobrar. Regresa [mensaje, dónde] o null.
function falta(f) {
  const digitos = (c) => c.value.replace(/\D/g, "").length;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.correo.value.trim())) return ["Escribe tu correo completo.", f.correo];
  if (f.nombre.value.trim().length < 2) return ["Escribe tu nombre.", f.nombre];
  if (digitos(f.whatsapp) < 10) return ["Escribe tu WhatsApp a 10 dígitos.", f.whatsapp];
  if (hayCafe() && !st.envio) return [`Por ahora no tenemos envíos. ${EN_TIENDA}`, "#p-entrega"];
  if (st.envio) {
    if (!st.zona) return [f.cp.value.length === 5 ? `Lo sentimos, por ahora no tenemos envío a ese código postal. ${hayCafe() ? EN_TIENDA : "Puedes recoger tu lata en CIMA Polanco o Roma."}` : "Escribe el código postal de la entrega.", f.cp];
    if (f.calle.value.trim().length < 3) return ["Escribe la calle y el número de la entrega.", f.calle];
    if (f.colonia.value.trim().length < 2) return ["Escribe la colonia de la entrega.", f.colonia];
    if (f.otro.checked && f.recibe.value.trim().length < 2) return ["Escribe quién recibe.", f.recibe];
    if (f.otro.checked && digitos(f.tel) < 10) return ["Escribe el teléfono de quien recibe (10 dígitos).", f.tel];
    if (!st.fecha || !st.ventana) return ["Elige el día y el horario de entrega.", "#p-dia"];
  } else if (!st.fecha || !st.hora) return ["Elige el día y la hora en que pasas.", "#p-dia"];
  if (!tarjeta) return ["Espera a que cargue el pago con tarjeta.", "#p-pago"];
  if (f.titular.value.trim().length < 2) return ["Escribe el nombre como aparece en la tarjeta.", f.titular];
  return null;
}

function armarPedido(f) {
  const datos = { nombre: f.nombre.value, correo: f.correo.value, whatsapp: f.whatsapp.value, fecha: st.fecha, total: (subtotal() + costoEnvio()) * 100,
                  latas: Object.fromEntries(carrito().filter((l) => l.tipo === "lata").map((l) => [l.id, l.n])) };
  const cafe = carrito().filter((l) => l.tipo === "cafe").map(({ id, tamano, tueste, molienda, n }) => ({ id, tamano, tueste, molienda, n }));
  if (cafe.length) datos.cafe = cafe;
  if (!st.envio) return Object.assign(datos, { sucursal: st.suc, hora: st.hora });
  const recibe = f.otro.checked ? { recibe: f.recibe.value, tel: f.tel.value } : { recibe: f.nombre.value, tel: f.whatsapp.value };
  return Object.assign(datos, { tipo: "envio", ventana: st.ventana,
    entrega: { ...Object.fromEntries(["cp", "calle", "colonia", "referencias"].map((k) => [k, f[k].value])), ...recibe } });
}

const sinCargo = (err) => err.estado > 0 && err.estado < 500;   // el servidor contestó que no se cobró: el siguiente intento es nuevo
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
function ocupado(texto) {
  pagando = !!texto;
  $("#pagar").disabled = pagando;
  $("#pasos").inert = pagando;             // mientras se cobra no se puede cambiar nada
  $("#lineas").inert = pagando;
  $("#pagar span").textContent = texto || "Pagar";
}

async function pagar(e) {
  e.preventDefault();
  if (pagando) return;
  const f = e.target.elements, mal = falta(f);
  error("");
  if (mal) return error(...mal);
  ocupado("Procesando tu pago…");
  try {
    let t;
    try {
      t = await tarjeta.token(f.titular.value.trim());
    } catch (err) {
      return error(err.message, "#p-pago");
    }
    // la clave se conserva si no hubo respuesta: volver a tocar «Pagar» encuentra el mismo cobro y no hace otro
    const clave = localStorage.getItem(INTENTO) || crypto.randomUUID();
    localStorage.setItem(INTENTO, clave);
    let r;
    try {
      r = await api("/api/pedidos", { metodo: "POST", datos: { ...armarPedido(f), tarjeta: t, clave } });
    } catch (err) {
      if (err.estado && err.estado < 500) throw err;
      r = await averiguar(clave, err);
    }
    await terminar(r);
  } catch (err) {
    if (sinCargo(err)) localStorage.removeItem(INTENTO);
    error(err.message, "#error");
    if (err.estado === 409) {             // cambió un precio o se llenó el día
      st.cat = await api("/api/catalogo").catch(() => st.cat);
      revisarLineas();
    }
  } finally {
    ocupado("");
  }
}

// Se cortó la conexión a medio cobro: se pregunta si el pedido existe antes de dejar pagar otra vez
async function averiguar(clave, original) {
  for (let i = 0; i < 4; i++) {
    await espera(1500);
    try {
      return await api(`/api/intentos/${clave}`);
    } catch (err) {
      if (err.estado === 402) throw err;
      if (err.estado === 404 && i > 1) throw Object.assign(new Error("Se cortó la conexión y no se hizo ningún cargo. Intenta de nuevo."), { estado: original.estado });
    }
  }
  throw new Error("Sin conexión. Cuando regrese tu internet, toca «Pagar» otra vez: revisamos si ya se cobró antes de cobrar.");
}

// Con el resultado del cobro: verifica con el banco si lo pide y abre la página del pedido
async function terminar(r) {
  if (r.estado === "apartado" && r.reto) {
    await verificarConBanco(r.reto, async () => {
      const p = await api(`/api/pedidos/${r.folio}`, { pedido: r.token }).catch(() => null);
      return p && p.estado !== "apartado";
    }, () => api(`/api/pedidos/${r.folio}/soltar`, { metodo: "POST", pedido: r.token }));
    const p = await api(`/api/pedidos/${r.folio}`, { pedido: r.token });
    if (["rechazado", "vencido"].includes(p.estado)) throw Object.assign(new Error(p.motivo), { estado: 402 });
  }
  localStorage.removeItem(INTENTO);
  localStorage.setItem(GUARDADO, JSON.stringify({ folio: r.folio, token: r.token }));
  document.removeEventListener("carrito", pintarResumen);
  vaciar();
  location.hash = `pedido=${r.folio}.${r.token}`;
}

$("#forma").addEventListener("submit", pagar);
window.addEventListener("hashchange", () => location.reload());
inicio();
