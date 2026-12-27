// Kasa · Conectar Gmail (programa compartido, se instala UNA sola vez).
// Cada persona que abre el enlace desde Kasa lo autoriza con SU cuenta de Gmail:
// el programa corre como esa persona, solo LEE correos de bancos y billeteras y los envía a su Kasa.
// No puede enviar, borrar ni cambiar correos (permiso de solo lectura).

var KASA_URL = "https://mi-alacena-app.netlify.app/api/movimientos-correo";
var BUSQUEDA = "(from:(santander.cl OR bancochile.cl OR bancoedwards.cl OR bancoestado.cl OR bancofalabella.cl OR cmrfalabella.com OR bci.cl OR bcinova.cl OR scotiabank.cl OR itau.cl OR bancoripley.cl OR bancosecurity.cl OR bice.cl OR bancointernacional.cl OR bancoconsorcio.cl OR coopeuch.cl OR tarjetacencosud.cl OR lapolar.cl OR hites.cl OR tenpo.cl OR machbank.cl OR mercadopago.com OR mercadopago.cl OR global66.com OR prexcard.cl OR chek.cl OR fpay.cl OR copec.cl OR khipu.com OR webpay.cl OR transbank.cl) OR subject:(\"comprobante de transferencia\" OR \"transferencia recibida\" OR \"te transfirieron\"))";

function doGet(e) {
  var p = (e && e.parameter) || {};
  var props = PropertiesService.getUserProperties();
  if (p.off === "1") {
    borrarDisparadores();
    props.deleteAllProperties();
    return pagina("Listo", "Kasa ya no lee tu correo. Puedes cerrar esta pestaña.");
  }
  if (!/^kasa_[0-9a-f]{48}$/.test(p.k || "")) return pagina("Enlace incompleto", "Vuelve a Kasa y toca «Conectar con Gmail» otra vez.");
  props.setProperties({ key: p.k, pdf: p.pdf === "1" ? "1" : "0", vistos: "" });
  borrarDisparadores();
  ScriptApp.newTrigger("enviarMovimientos").timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger("primeraVez").timeBased().after(5 * 1000).create();
  return pagina("✓ ¡Conectado!", "En unos minutos aparecen en Kasa tus movimientos del último mes. Ya puedes cerrar esta pestaña y volver a la app.");
}

function pagina(titulo, texto) {
  var html = '<meta name="viewport" content="width=device-width,initial-scale=1"><div style="font-family:system-ui,sans-serif;max-width:420px;margin:60px auto;padding:24px;text-align:center">' +
    '<div style="font-size:48px">🏠</div><h2>' + titulo + '</h2><p style="font-size:17px;color:#444;line-height:1.5">' + texto + '</p></div>';
  return HtmlService.createHtmlOutput(html).setTitle("Kasa").setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function borrarDisparadores() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); }); // solo los de esta persona
}

function primeraVez() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "primeraVez") ScriptApp.deleteTrigger(t); });
  revisar(30);
}

function enviarMovimientos() { revisar(3); }

function enviar(lote) {
  var key = PropertiesService.getUserProperties().getProperty("key");
  if (!key) { borrarDisparadores(); return false; }
  var r = UrlFetchApp.fetch(KASA_URL, { method: "post", contentType: "application/json", headers: { "x-kasa-key": key }, payload: JSON.stringify(lote), muteHttpExceptions: true });
  if (r.getResponseCode() === 401) { borrarDisparadores(); PropertiesService.getUserProperties().deleteAllProperties(); } // desactivado en Kasa
  return r.getResponseCode() === 200;
}

function texto(parte) {
  if (!parte) return "";
  if (parte.mimeType === "text/plain" && parte.body && parte.body.data) return decodificar(parte.body.data);
  var html = "";
  if (parte.parts) {
    for (var i = 0; i < parte.parts.length; i++) { var t = texto(parte.parts[i]); if (t) return t; }
  }
  if (parte.mimeType === "text/html" && parte.body && parte.body.data) {
    html = decodificar(parte.body.data).replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<br\s*\/?>|<\/p>|<\/tr>|<\/div>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ");
  }
  return html;
}
function decodificar(d) { return Utilities.newBlob(Utilities.base64DecodeWebSafe(d)).getDataAsString("UTF-8"); }
function cabecera(m, nombre) {
  var h = (m.payload.headers || []).filter(function (x) { return x.name.toLowerCase() === nombre; })[0];
  return h ? h.value : "";
}
function adjuntos(parte, lista) {
  if (!parte) return lista;
  if (parte.filename && parte.body && parte.body.attachmentId) lista.push(parte);
  (parte.parts || []).forEach(function (p) { adjuntos(p, lista); });
  return lista;
}

function revisar(dias) {
  var props = PropertiesService.getUserProperties();
  var vistos = (props.getProperty("vistos") || "").split(",").filter(String);
  var leerPdf = props.getProperty("pdf") === "1";
  var res = Gmail.Users.Messages.list("me", { q: BUSQUEDA + " newer_than:" + dias + "d", maxResults: dias > 3 ? 80 : 40 });
  var ids = (res.messages || []).map(function (x) { return x.id; }).filter(function (id) { return vistos.indexOf(id) < 0; });
  var correos = [], pdfs = [];
  ids.forEach(function (id) {
    var m = Gmail.Users.Messages.get("me", id, { format: "full" });
    var fecha = new Date(Number(m.internalDate));
    correos.push({ id: id, from: cabecera(m, "from"), subject: cabecera(m, "subject"), date: fecha.toISOString(), body: texto(m.payload).slice(0, 3500) });
    if (!leerPdf) return;
    adjuntos(m.payload, []).forEach(function (a, i) {
      var nombre = (a.filename || "").toLowerCase();
      if (a.mimeType === "application/pdf" && a.body.size < 2500000 && /(cartola|estado|cuenta|comprobante|transfer|movimiento)/.test(nombre)) {
        var data = Gmail.Users.Messages.Attachments.get("me", id, a.body.attachmentId).data;
        pdfs.push({ id: id + "-" + i, name: a.filename, data: Utilities.base64Encode(Utilities.base64DecodeWebSafe(data)) });
      }
    });
  });
  var lotes = [];
  for (var i = 0; i < correos.length; i += 10) lotes.push({ emails: correos.slice(i, i + 10) });
  pdfs.forEach(function (p) { lotes.push({ emails: [], pdfs: [p] }); });
  if (!lotes.length) lotes.push({ emails: [] }); // avisa a Kasa que sigue funcionando
  for (var j = 0; j < lotes.length; j++) {
    if (!enviar(lotes[j])) return;
    if (j < lotes.length - 1) Utilities.sleep(1500);
  }
  props.setProperty("vistos", ids.concat(vistos).slice(0, 400).join(","));
}
