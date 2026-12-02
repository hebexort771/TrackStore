/* TrackStore — núcleo: API, utilidades, modales, formularios y tablas. */
'use strict';

const TS = {
  usuario: null,
  limpiezaVista: [],          // funciones a ejecutar al salir de una vista (p. ej. atajos del POS)
  ultimaActividad: Date.now(),
};

/* ------------------------------------------------------------------ utilidades */
const $ = (sel, raiz = document) => raiz.querySelector(sel);
const $$ = (sel, raiz = document) => Array.from(raiz.querySelectorAll(sel));

function esc(valor) {
  if (valor === null || valor === undefined) return '';
  return String(valor).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const fmtSoles = new Intl.NumberFormat('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function soles(n) { return 'S/ ' + fmtSoles.format(Number(n || 0)); }
function aCentimos(valor) {
  const n = Number(String(valor ?? '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}
function deCentimos(c) { return (c / 100).toFixed(2); }

function fecha(iso) {
  if (!iso) return '—';
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}
function fechaHora(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-PE', {
    timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}
function hoyISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
}
function etiqueta(texto, clase) {
  return `<span class="etiqueta e-${esc(clase || texto)}">${esc(texto)}</span>`;
}
const NOMBRES_ESTADO_STOCK = { agotado: 'Agotado', critico: 'Crítico', normal: 'Normal' };
const NOMBRES_SEMAFORO = { verde: 'Vigente', amarillo: 'Por vencer', rojo: 'Vencido' };
const NOMBRES_PAGO = { efectivo: 'Efectivo', tarjeta_debito: 'Tarjeta débito', tarjeta_credito: 'Tarjeta crédito', transferencia: 'Transferencia' };
const NOMBRES_ROL = { administrador: 'Administrador', almacenero: 'Almacenero', cajero: 'Cajero' };

function tieneRol(...roles) { return TS.usuario && roles.includes(TS.usuario.rol); }

/* ------------------------------------------------------------------ API */
class ErrorApi extends Error {
  constructor(estado, mensaje) { super(mensaje); this.estado = estado; }
}

async function api(metodo, ruta, cuerpo, opciones = {}) {
  const init = { method: metodo, credentials: 'same-origin', headers: {} };
  if (cuerpo !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(cuerpo);
  }
  let resp;
  try {
    resp = await fetch('/api' + ruta, init);
  } catch {
    throw new ErrorApi(0, 'No hay conexión con el servidor de TrackStore.');
  }
  if (resp.status === 401 && !opciones.sinRedireccion) {
    let detalle = 'Su sesión expiró. Inicie sesión nuevamente.';
    try { detalle = (await resp.json()).detail || detalle; } catch { /* sin cuerpo */ }
    TS.usuario = null;
    document.cookie = 'trackstore_activa=; Max-Age=0; path=/';
    cerrarModal();
    mostrarLogin(detalle);
    throw new ErrorApi(401, detalle);
  }
  if (opciones.archivo && resp.ok) return resp;
  let datos = null;
  const tipo = resp.headers.get('content-type') || '';
  if (tipo.includes('application/json')) datos = await resp.json();
  if (!resp.ok) throw new ErrorApi(resp.status, (datos && datos.detail) || `Error ${resp.status}`);
  return datos;
}

const qs = obj => {
  const p = new URLSearchParams();
  Object.entries(obj).forEach(([k, v]) => { if (v !== '' && v !== null && v !== undefined && v !== false) p.set(k, v); });
  const s = p.toString();
  return s ? '?' + s : '';
};

/* ------------------------------------------------------------------ avisos */
function aviso(mensaje, tipo = '') {
  const el = document.createElement('div');
  el.className = 'aviso ' + tipo;
  el.textContent = mensaje;
  $('#avisos').appendChild(el);
  setTimeout(() => Movimiento.retirarAviso(el), tipo === 'error' ? 6000 : 3500);
}
function avisoError(e) { if (!(e instanceof ErrorApi && e.estado === 401)) aviso(e.message || String(e), 'error'); }

/* ------------------------------------------------------------------ modal */
let alCerrarModal = null;
function abrirModal(titulo, html, { ancho = false, alCerrar = null } = {}) {
  $('#modal-titulo').textContent = titulo;
  $('#modal-cuerpo').innerHTML = html;
  $('.modal').classList.toggle('ancho', ancho);
  $('#capa-modal').hidden = false;
  alCerrarModal = alCerrar;
  const primero = $('#modal-cuerpo [autofocus]') || $('#modal-cuerpo input:not([type=hidden]), #modal-cuerpo select, #modal-cuerpo button');
  if (primero) setTimeout(() => primero.focus(), 30);
  return $('#modal-cuerpo');
}
function cerrarModal() {
  if ($('#capa-modal').hidden) return;
  Movimiento.salidaModal($('#capa-modal'));
  $('#capa-modal').hidden = true;
  $('#modal-cuerpo').innerHTML = '';
  const fn = alCerrarModal;
  alCerrarModal = null;
  if (fn) fn();
}
function modalAbierto() { return !$('#capa-modal').hidden; }

document.addEventListener('click', e => {
  if (e.target.closest('[data-cerrar-modal]') || e.target.id === 'capa-modal') cerrarModal();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && modalAbierto()) { e.preventDefault(); e.stopImmediatePropagation(); cerrarModal(); }
}, true);

function confirmar(titulo, mensaje, { textoBoton = 'Confirmar', peligro = false } = {}) {
  return new Promise(resolve => {
    let respondido = false;
    const cuerpo = abrirModal(titulo, `
      <p>${mensaje}</p>
      <div class="acciones-form">
        <button type="button" class="btn" data-r="no">Cancelar</button>
        <button type="button" class="btn ${peligro ? 'btn-peligro' : 'btn-primario'}" data-r="si" autofocus>${esc(textoBoton)}</button>
      </div>`, { alCerrar: () => { if (!respondido) resolve(false); } });
    cuerpo.addEventListener('click', e => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      respondido = true;
      cerrarModal();
      resolve(b.dataset.r === 'si');
    });
  });
}

/* ------------------------------------------------------------------ formularios genéricos */
/* campo: {nombre, etiqueta, tipo, opciones:[[valor,texto]], requerido, ayuda, ancho, attrs} */
function htmlCampo(c, valor) {
  const v = valor ?? c.defecto ?? '';
  const req = c.requerido ? 'required' : '';
  const attrs = c.attrs || '';
  let control;
  if (c.tipo === 'select') {
    control = `<select name="${c.nombre}" id="f-${c.nombre}" ${req} ${attrs}>
      ${(c.opciones || []).map(([ov, ot]) => `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ot)}</option>`).join('')}
    </select>`;
  } else if (c.tipo === 'textarea') {
    control = `<textarea name="${c.nombre}" id="f-${c.nombre}" ${req} ${attrs}>${esc(v)}</textarea>`;
  } else if (c.tipo === 'checkbox') {
    return `<div class="campo ${c.ancho ? 'ancho' : ''}"><label class="casilla"><input type="checkbox" name="${c.nombre}" ${v ? 'checked' : ''} ${attrs}> ${esc(c.etiqueta)}</label></div>`;
  } else {
    control = `<input type="${c.tipo || 'text'}" name="${c.nombre}" id="f-${c.nombre}" value="${esc(v)}" ${req} ${attrs}>`;
  }
  return `<div class="campo ${c.ancho ? 'ancho' : ''}">
    <label for="f-${c.nombre}">${esc(c.etiqueta)}${c.requerido ? ' *' : ''}</label>${control}
    ${c.ayuda ? `<div class="ayuda">${esc(c.ayuda)}</div>` : ''}</div>`;
}

function leerFormulario(form, campos) {
  const datos = {};
  for (const c of campos) {
    const el = form.elements[c.nombre];
    if (!el) continue;
    if (c.tipo === 'checkbox') { datos[c.nombre] = el.checked; continue; }
    let v = el.value.trim();
    if (v === '') { datos[c.nombre] = null; continue; }
    if (c.tipo === 'number' && !c.comoTexto) v = Number(v);
    if (c.entero) v = parseInt(v, 10);
    datos[c.nombre] = v;
  }
  return datos;
}

/** Abre un formulario en modal; `alGuardar(datos)` debe devolver una promesa. */
function abrirFormulario({ titulo, campos, valores = {}, textoBoton = 'Guardar', alGuardar, ancho = false, nota = '' }) {
  const cuerpo = abrirModal(titulo, `
    <form novalidate>
      <div class="error-form" hidden></div>
      ${nota}
      <div class="rejilla-form">${campos.map(c => htmlCampo(c, valores[c.nombre])).join('')}</div>
      <div class="acciones-form">
        <button type="button" class="btn" data-cerrar-modal>Cancelar</button>
        <button type="submit" class="btn btn-primario">${esc(textoBoton)}</button>
      </div>
    </form>`, { ancho });
  const form = $('form', cuerpo);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('.error-form', form);
    err.hidden = true;
    const boton = $('button[type=submit]', form);
    boton.disabled = true;
    try {
      await alGuardar(leerFormulario(form, campos), form);
      cerrarModal();
    } catch (ex) {
      if (!(ex instanceof ErrorApi && ex.estado === 401)) {
        err.textContent = ex.message;
        err.hidden = false;
      }
    } finally {
      boton.disabled = false;
    }
  });
  return form;
}

/* ------------------------------------------------------------------ tablas */
/* columnas: [{t: título, v: fila => html (ya escapado), cls}] */
function htmlTabla(columnas, filas, { vacio = 'Sin registros.', claseFila = null } = {}) {
  if (!filas.length) return `<div class="vacio">${esc(vacio)}</div>`;
  return `<div class="tabla-envoltura"><table>
    <thead><tr>${columnas.map(c => `<th class="${c.cls || ''}">${esc(c.t)}</th>`).join('')}</tr></thead>
    <tbody>${filas.map((f, i) => `<tr class="${claseFila ? claseFila(f) : ''}" data-i="${i}">
      ${columnas.map(c => `<td class="${c.cls || ''}">${c.v(f)}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div>`;
}

function cabeceraVista(titulo, subtitulo = '', acciones = '') {
  return `<div class="cabecera-vista"><div><h1>${esc(titulo)}</h1>${subtitulo ? `<p>${esc(subtitulo)}</p>` : ''}</div>
    <div class="acciones-celda">${acciones}</div></div>`;
}

/* Delegación: <button data-acc="nombre" data-id="..."> → manejadores[nombre](id, boton) */
function delegar(raiz, manejadores) {
  raiz.addEventListener('click', async e => {
    const b = e.target.closest('[data-acc]');
    if (!b || !raiz.contains(b)) return;
    const fn = manejadores[b.dataset.acc];
    if (!fn) return;
    e.preventDefault();
    try { await fn(b.dataset.id, b); } catch (ex) { avisoError(ex); }
  });
}

function depurar(fn, ms = 250) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/* ------------------------------------------------------------------ ticket (RF-10) */
function htmlTicket(t) {
  const filas = t.lineas.map(l => `
    <tr><td colspan="3">${esc(l.producto)}</td></tr>
    <tr><td>${l.cantidad} x ${fmtSoles.format(l.precio_unitario)}</td><td>L:${esc(l.codigo_lote)}</td>
        <td style="text-align:right">${fmtSoles.format(l.subtotal)}</td></tr>`).join('');
  const pagos = t.pagos.map(p => `
    <div class="fila"><span>${esc(NOMBRES_PAGO[p.metodo_pago])}${p.referencia_transaccion ? ' #' + esc(p.referencia_transaccion) : ''}</span>
    <span>${fmtSoles.format(p.monto_recibido)}</span></div>
    ${Number(p.monto_vuelto) > 0 ? `<div class="fila"><span>Vuelto</span><span>${fmtSoles.format(p.monto_vuelto)}</span></div>` : ''}`).join('');
  const cliente = t.cliente
    ? `${esc(t.cliente.tipo_documento)} ${esc(t.cliente.numero_documento)}<br>${esc(t.cliente.nombres_razon_social)}`
    : 'Público general';
  const igv = Math.round(Number(t.tasa_impuesto) * 100);
  return `<div class="ticket">
    <h3>${esc(t.negocio.nombre)}</h3>
    ${t.negocio.ruc ? `<div class="c">RUC ${esc(t.negocio.ruc)}</div>` : ''}
    ${t.negocio.direccion ? `<div class="c">${esc(t.negocio.direccion)}</div>` : ''}
    <div class="c">BOLETA DE VENTA SIMPLE<br><strong>${esc(t.numero_ticket)}</strong></div>
    ${t.estado === 'anulada' ? '<div class="anulado">*** ANULADO ***</div>' : ''}
    <hr>
    <div>Fecha: ${esc(fechaHora(t.fecha_hora_venta))}</div>
    <div>Caja: ${esc(t.caja)} · Cajero: ${esc(t.cajero)}</div>
    <div>Cliente: ${cliente}</div>
    <hr>
    <table>${filas}</table>
    <hr>
    <div class="fila"><span>Op. gravada</span><span>${fmtSoles.format(t.monto_subtotal)}</span></div>
    <div class="fila"><span>IGV (${igv}%)</span><span>${fmtSoles.format(t.monto_impuesto)}</span></div>
    <div class="fila"><strong>TOTAL S/</strong><strong>${fmtSoles.format(t.monto_total)}</strong></div>
    <hr>${pagos}<hr>
    <div class="c">Precios incluyen IGV.<br>Gracias por su compra.</div>
  </div>`;
}

function imprimirTicket(t) {
  $('#zona-impresion').innerHTML = htmlTicket(t);
  window.print();
}

function mostrarTicket(t, { alCerrar = null, tituloExtra = '', imprimiendo = false } = {}) {
  const cuerpo = abrirModal(`Ticket ${t.numero_ticket}${tituloExtra}`, `
    <div class="vista-ticket${imprimiendo ? ' imprimiendo' : ''}"><div class="papel">${htmlTicket(t)}</div></div>
    <div class="acciones-form">
      <button type="button" class="btn" data-cerrar-modal>Cerrar <span class="tecla">Esc</span></button>
      <button type="button" class="btn btn-primario" data-imprimir autofocus>Imprimir <span class="tecla">Enter</span></button>
    </div>`, { alCerrar });
  $('[data-imprimir]', cuerpo).addEventListener('click', () => imprimirTicket(t));
}

/* ------------------------------------------------------------------ inactividad (RN-01.3) */
['click', 'keydown', 'mousemove', 'touchstart'].forEach(ev =>
  document.addEventListener(ev, () => { TS.ultimaActividad = Date.now(); }, { passive: true }));

setInterval(async () => {
  if (!TS.usuario) return;
  const limite = (TS.usuario.minutos_inactividad || 15) * 60 * 1000;
  if (Date.now() - TS.ultimaActividad > limite) {
    try { await api('POST', '/sesion/cerrar', undefined, { sinRedireccion: true }); } catch { /* ya expirada */ }
    TS.usuario = null;
    cerrarModal();
    mostrarLogin('Sesión cerrada por 15 minutos de inactividad.', { cerrando: true });
  }
}, 30000);
