// Campos de tarjeta de Mercado Pago: número, vencimiento y código viven en marcos de Mercado Pago (no los leemos ni los guardamos).
// Aquí solo se pide un token de un uso y se manda al servidor, que hace el cobro.
const SDK = "https://sdk.mercadopago.com/js/v2";
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
const MARCAS = { visa: "Visa", debvisa: "Visa", master: "Mastercard", debmaster: "Mastercard", amex: "American Express", carnet: "Carnet" };
const MENSAJES = { cardNumber: "Revisa el número de tu tarjeta.", expirationDate: "Revisa el vencimiento: mes y año.", securityCode: "Revisa el código de seguridad." };

const cargar = (url) => new Promise((ok, mal) => {
  if (window.MercadoPago) return ok();
  document.head.append(Object.assign(document.createElement("script"), { src: url, onload: ok, onerror: () => mal(new Error("No cargó Mercado Pago")) }));
});

export async function camposDeTarjeta(publica, caja) {
  if (LOCAL && publica === "PRUEBA") return (await import("/dev/tarjeta.js")).camposDePrueba(caja);
  await cargar(SDK);
  const mp = new window.MercadoPago(publica, { locale: "es-MX" });
  const estilo = { fontSize: "17px", fontFamily: "Helvetica, Arial, sans-serif", color: "#16233a", placeholderColor: "#6b757c", height: "100%", padding: "0 16px" };
  const crear = (tipo, id, placeholder) => mp.fields.create(tipo, { placeholder, style: estilo, srLabel: caja.querySelector(`#${id}`).dataset.etiqueta, ariaRequired: true }).mount(id);
  const campos = { cardNumber: crear("cardNumber", "t-numero", "1234 5678 9012 3456"), expirationDate: crear("expirationDate", "t-vence", "MM/AA"), securityCode: crear("securityCode", "t-codigo", "CVV") };
  const cajas = { cardNumber: "t-numero", expirationDate: "t-vence", securityCode: "t-codigo" };
  const mal = {};
  const marcar = (campo, si) => caja.querySelector(`#${cajas[campo]}`).classList.toggle("mal", si);
  let metodo = null, bin = null, buscando = null;
  for (const [k, campo] of Object.entries(campos)) {
    campo.on("focus", () => { caja.querySelector(`#${cajas[k]}`).classList.add("foco"); marcar(k, false); });
    campo.on("blur", () => caja.querySelector(`#${cajas[k]}`).classList.remove("foco"));
    campo.on("validityChange", (e) => { mal[k] = !!e.errorMessages?.length; if (!mal[k]) marcar(k, false); });
  }
  campos.cardNumber.on("binChange", ({ bin: nuevo }) => {
    if (nuevo === bin) return;
    bin = nuevo;
    metodo = null;
    caja.querySelector("#t-marca").textContent = "";
    if (!nuevo) return;
    buscando = mp.getPaymentMethods({ bin: nuevo }).then(({ results }) => {
      if (bin !== nuevo || !results[0]) return;
      metodo = results[0];
      caja.querySelector("#t-marca").textContent = MARCAS[metodo.id] || "";
      campos.cardNumber.update({ settings: metodo.settings[0].card_number });
      campos.securityCode.update({ settings: metodo.settings[0].security_code });
    }).catch(() => {});
  });
  return {
    async token(titular) {
      await buscando;
      const falla = Object.keys(campos).find((k) => mal[k]);
      if (falla) { marcar(falla, true); throw new Error(MENSAJES[falla]); }
      let t;
      try {
        t = await mp.fields.createCardToken({ cardholderName: titular });
      } catch (e) {
        const campo = [].concat(e).map((x) => x?.field).find((x) => MENSAJES[x]);
        if (campo) marcar(campo, true);
        throw new Error(MENSAJES[campo] || "Revisa los datos de tu tarjeta.");
      }
      if (!t?.id) throw new Error("Revisa los datos de tu tarjeta.");
      if (!metodo) throw new Error("No reconocemos esa tarjeta. Prueba con otra.");
      return { token: t.id, metodo: metodo.id, tipo: metodo.payment_type_id, ultimos: t.last_four_digits, aparato: window.MP_DEVICE_SESSION_ID };
    },
  };
}

// El banco pide confirmar la compra (3DS): se abre su página en un recuadro y se espera el resultado
export async function verificarConBanco(reto, yaHay, soltar) {
  const d = Object.assign(document.createElement("dialog"), { className: "banco" });
  d.setAttribute("aria-label", "Verificación de tu banco");
  d.innerHTML = `<p><b>Tu banco pide confirmar esta compra</b></p><iframe title="Verificación de tu banco"></iframe><p class="nota" role="status"></p><button type="button" class="link">Cancelar y usar otra tarjeta</button>`;
  d.addEventListener("cancel", (e) => e.preventDefault());
  document.body.append(d);
  d.showModal();
  let listo = false;
  const salir = d.querySelector("button"), nota = d.querySelector(".nota");
  salir.onclick = async () => {
    salir.disabled = true;
    nota.textContent = "Cancelando…";
    try { await soltar(); listo = true; } catch (e) { nota.textContent = e.message; salir.disabled = false; }
  };
  const oir = (e) => { if (e.data?.status === "COMPLETE") { listo = true; salir.disabled = true; nota.textContent = "Confirmando tu pago…"; } };
  window.addEventListener("message", oir);
  try {
    if (LOCAL && reto.url.startsWith("https://banco.prueba/")) (await import("/dev/tarjeta.js")).bancoDePrueba(d.querySelector("iframe"), reto);
    else d.querySelector("iframe").src = reto.url;
    // el resultado siempre se le pregunta al servidor; el mensaje del banco solo hace que se pregunte más seguido
    for (let i = 0, desde = Date.now(); Date.now() - desde < 600000; i++) {
      await new Promise((ok) => setTimeout(ok, 1000));
      if ((listo || i % 5 === 4) && (await yaHay())) return;
    }
  } finally {
    window.removeEventListener("message", oir);
    d.close();
    d.remove();
  }
}
