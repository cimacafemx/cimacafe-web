/* CIMA · comportamiento del sitio (versión 6: sin pantalla de carga) */
(function () {
  var reducido = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- encabezado: línea abajo al bajar ---------- */
  var header = document.querySelector(".header");
  function alBajar() { if (header) header.classList.toggle("solido", window.scrollY > 4); }
  alBajar();
  window.addEventListener("scroll", alBajar, { passive: true });

  /* ---------- menú del celular ---------- */
  var cortina = document.getElementById("cortina");
  var boton = document.querySelector(".menu-btn");
  function cerrar() {
    if (!cortina || cortina.hidden) return;
    cortina.hidden = true; boton.setAttribute("aria-expanded", "false"); boton.setAttribute("aria-label", "Abrir menú");
    document.body.style.overflow = "";
  }
  if (cortina && boton) {
    boton.addEventListener("click", function () {
      if (!cortina.hidden) return cerrar();
      cortina.hidden = false; boton.setAttribute("aria-expanded", "true"); boton.setAttribute("aria-label", "Cerrar menú");
      document.body.style.overflow = "hidden";
    });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") cerrar(); });
    window.addEventListener("resize", function () { if (window.innerWidth > 960) cerrar(); });
  }

  /* ---------- abierto / cerrado con la hora de la Ciudad de México ---------- */
  try {
    var partes = new Intl.DateTimeFormat("en-US", { timeZone: "America/Mexico_City", hour12: false, weekday: "short", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date());
    var o = {}; partes.forEach(function (x) { o[x.type] = x.value; });
    var dia = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[o.weekday];
    var min = (parseInt(o.hour, 10) % 24) * 60 + parseInt(o.minute, 10);
    var fmt = function (m) { var h = Math.floor(m / 60), mm = m % 60, ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12; return h + ":" + ("0" + mm).slice(-2) + " " + ap; };
    document.querySelectorAll("[data-estado]").forEach(function (el) {
      var suc = el.closest("[data-sucursal]");
      var lv = suc ? +suc.dataset.abreLv : 450, fs = suc ? +suc.dataset.abreFs : 510, ci = suc ? +suc.dataset.cierra : 1230;
      var abre = function (d) { return d === 0 || d === 6 ? fs : lv; };
      var abierto = min >= abre(dia) && min < ci;
      var txt = abierto ? "Abierto · cierra " + fmt(ci)
        : "Cerrado · abre " + (min < abre(dia) ? "hoy " + fmt(abre(dia)) : "mañana " + fmt(abre((dia + 1) % 7)));
      el.classList.toggle("cerrado", !abierto);
      var t = el.querySelector("[data-estado-txt]"); if (t) t.textContent = txt;
    });
    document.querySelectorAll("tr[data-dias]").forEach(function (tr) {
      if (tr.dataset.dias.split(",").indexOf(String(dia)) > -1) tr.classList.add("hoy");
    });
  } catch (e) {}

  /* ---------- menú: filtros por sección ---------- */
  var chips = document.querySelectorAll(".chip[data-filtro]");
  function filtrar(clave, mover) {
    chips.forEach(function (c) { c.setAttribute("aria-pressed", String(c.dataset.filtro === clave)); });
    document.querySelectorAll(".carta-sec[data-sec]").forEach(function (s) {
      s.hidden = !(clave === "todo" || s.dataset.sec === clave || s.dataset.sec === "info");
    });
    if (mover) {
      var c = document.querySelector('.chip[data-filtro="' + clave + '"]');
      if (c && c.scrollIntoView) c.scrollIntoView({ block: "nearest", inline: "center", behavior: reducido ? "auto" : "smooth" });
    }
  }
  if (chips.length) {
    chips.forEach(function (c) {
      c.addEventListener("click", function () {
        filtrar(c.dataset.filtro, false);
        var arriba = document.querySelector(".carta");
        if (arriba && window.scrollY > arriba.offsetTop) window.scrollTo({ top: arriba.offsetTop - 70, behavior: reducido ? "auto" : "smooth" });
      });
    });
    // si llegan con #nuevo, #pan, #galletas…, se abre esa sección
    var h = (location.hash || "").slice(1);
    if (h && document.querySelector('.chip[data-filtro="' + h + '"]')) filtrar(h, true);
  }

  var anio = document.getElementById("anio"); if (anio) anio.textContent = new Date().getFullYear();
})();
