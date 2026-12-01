/* TrackStore — Punto de venta (RF-06 a RF-11, RNF-05: operable solo con teclado y escáner). */
'use strict';

const POS = {
  turno: null,
  carrito: [],        // {producto, cantidad, lote_id|null}
  lotes: {},          // producto_id -> lotes vendibles en orden FEFO
  cliente: null,
  sel: -1,
  raiz: null,
};

async function vistaPOS(raiz) {
  POS.raiz = raiz;
  const { turno } = await api('GET', '/turnos_caja/actual');
  POS.turno = turno;
  if (!turno) return renderAperturaTurno(raiz);
  renderPOS();
  const teclas = e => manejarTeclasPOS(e);
  document.addEventListener('keydown', teclas);
  TS.limpiezaVista.push(() => document.removeEventListener('keydown', teclas));
}

/* ------------------------------------------------------------------ apertura de turno */
async function renderAperturaTurno(raiz) {
  const cajas = (await api('GET', '/cajas')).filter(c => !c.turno_abierto_por);
  raiz.innerHTML = cabeceraVista('Punto de venta', 'Para vender debe abrir un turno de caja (RN-06.1).') + `
    <div class="panel" style="max-width:520px">
      <h2>Abrir turno de caja</h2><p class="suave">Declare el fondo inicial en efectivo para dar vuelto.</p>
      <form id="form-turno">
        <div class="error-form" hidden></div>
        ${cajas.length ? '' : '<div class="error-form">No hay cajas disponibles: todas tienen un turno abierto o están deshabilitadas.</div>'}
        ${htmlCampo({ nombre: 'caja_id', etiqueta: 'Caja', tipo: 'select', requerido: true,
                      opciones: cajas.map(c => [c.id, `${c.codigo_caja} — ${c.descripcion || ''}`]) })}
        ${htmlCampo({ nombre: 'monto_inicial', etiqueta: 'Fondo inicial (S/)', tipo: 'number', requerido: true,
                      defecto: '100.00', attrs: 'step="0.01" min="0"' })}
        <button class="btn btn-primario btn-grande btn-bloque" ${cajas.length ? '' : 'disabled'}>Abrir turno</button>
      </form>
    </div>`;
  $('#form-turno').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    try {
      await api('POST', '/turnos_caja', { caja_id: Number(f.caja_id.value), monto_inicial: deCentimos(aCentimos(f.monto_inicial.value)) });
      aviso('Turno abierto.', 'exito');
      irA('pos', true);
    } catch (ex) {
      const err = $('.error-form', f); err.textContent = ex.message; err.hidden = false;
    }
  });
}

/* ------------------------------------------------------------------ asignación FEFO (vista previa; el servidor decide) */
function asignacionPrevia() {
  const disponible = {};
  Object.values(POS.lotes).flat().forEach(l => { disponible[l.id] = l.stock_actual; });
  return POS.carrito.map(item => {
    const lotes = POS.lotes[item.producto.id] || [];
    const partes = [];
    let restante = item.cantidad;
    const tomar = l => {
      const n = Math.min(restante, disponible[l.id] || 0);
      if (n > 0) { partes.push({ lote: l, cantidad: n }); disponible[l.id] -= n; restante -= n; }
    };
    if (item.lote_id) { const l = lotes.find(x => x.id === item.lote_id); if (l) tomar(l); }
    lotes.forEach(l => { if (restante > 0) tomar(l); });
    return { partes, faltan: restante };
  });
}

function totalesCarrito() {
  const totalC = POS.carrito.reduce((s, i) => s + aCentimos(i.producto.precio_unitario) * i.cantidad, 0);
  const tasa = 0.18;
  const baseC = Math.round(totalC / (1 + tasa));
  return { totalC, baseC, igvC: totalC - baseC };
}

/* ------------------------------------------------------------------ render principal */
function renderPOS() {
  const raiz = POS.raiz;
  const t = POS.turno;
  raiz.innerHTML = `
    <div class="barra-turno">
      <span>Caja <strong>${esc(t.codigo_caja)}</strong></span>
      <span>Turno #${t.id} abierto ${esc(fechaHora(t.fecha_hora_apertura))}</span>
      <span>Tickets emitidos: <strong id="pos-tickets">${t.tickets_emitidos}</strong></span>
      <button class="btn btn-chico" data-acc="cerrar-turno" style="margin-left:auto">Cerrar turno (arqueo)</button>
    </div>
    <div class="pos">
      <section class="panel">
        <form class="escaner" id="form-escaner" autocomplete="off">
          <input id="escaner" placeholder="Escanea o escribe el producto" autofocus>
          <button class="btn btn-primario">Agregar</button>
        </form>
        <div id="carrito"></div>
      </section>
      <aside class="panel resumen-pos">
        <div class="cliente-pos" id="pos-cliente"></div>
        <span class="suave">Total a cobrar</span>
        <div class="total-grande" id="pos-total">S/ 0.00</div>
        <div class="lineas-resumen" id="pos-desglose"></div>
        <div class="botonera-pos">
          <button class="btn btn-primario btn-grande" data-acc="cobrar">Cobrar <span class="tecla">F2</span></button>
          <button class="btn" data-acc="buscar">Buscar producto <span class="tecla">F4</span></button>
          <button class="btn" data-acc="cliente">Cliente <span class="tecla">F8</span></button>
          <button class="btn" data-acc="vaciar">Vaciar venta</button>
        </div>
        <div class="atajos">
          <span class="tecla">Enter</span><span>agregar código escaneado</span>
          <span class="tecla">3*</span><span>antes del código, agrega 3 unidades</span>
          <span class="tecla">↑ ↓</span><span>seleccionar línea</span>
          <span class="tecla">+ −</span><span>cantidad de la línea</span>
          <span class="tecla">F6</span><span>cambiar lote de la línea</span>
          <span class="tecla">Supr</span><span>quitar línea</span>
          <span class="tecla">Esc</span><span>volver al escáner</span>
        </div>
      </aside>
    </div>`;
  $('#form-escaner').addEventListener('submit', e => { e.preventDefault(); procesarEntrada(); });
  delegar(raiz, {
    'cerrar-turno': () => dialogoCierreTurno(),
    cobrar: () => dialogoCobro(),
    buscar: () => dialogoBusqueda($('#escaner').value.trim()),
    cliente: () => dialogoCliente(),
    vaciar: () => vaciarVenta(),
    quitar: id => quitarLinea(Number(id)),
  });
  raiz.addEventListener('change', e => {
    const fila = e.target.closest('tr[data-i]');
    if (!fila) return;
    const item = POS.carrito[Number(fila.dataset.i)];
    if (e.target.matches('select[data-lote]')) {
      item.lote_id = e.target.value ? Number(e.target.value) : null;
    } else if (e.target.matches('input[data-cant]')) {
      const n = parseInt(e.target.value, 10);
      if (n > 0) cambiarCantidad(Number(fila.dataset.i), n);
    }
    renderCarrito();
    $('#escaner').focus();
  });
  raiz.addEventListener('click', e => {
    const fila = e.target.closest('tr[data-i]');
    if (fila && !e.target.closest('select,input,button')) { POS.sel = Number(fila.dataset.i); renderCarrito(); }
  });
  renderCarrito();
  renderCliente();
}

function renderCarrito() {
  const asign = asignacionPrevia();
  const filas = POS.carrito.map((item, i) => {
    const p = item.producto;
    const lotes = POS.lotes[p.id] || [];
    const a = asign[i];
    const texto = a.partes.map(x => `${x.lote.codigo_lote}×${x.cantidad}`).join(' + ');
    return `<tr data-i="${i}" class="${i === POS.sel ? 'seleccionada' : ''}">
      <td><strong>${esc(p.nombre)}</strong><div class="suave mono">${esc(p.codigo_barras)}</div></td>
      <td><select data-lote aria-label="Lote">
            <option value="">FEFO automático</option>
            ${lotes.map(l => `<option value="${l.id}" ${l.id === item.lote_id ? 'selected' : ''}>${esc(l.codigo_lote)} · vence ${fecha(l.fecha_vencimiento)} · ${l.stock_actual} u.</option>`).join('')}
          </select>
          <div class="asignacion">${esc(texto)}${a.faltan ? ` <span class="etiqueta e-rojo">faltan ${a.faltan}</span>` : ''}</div></td>
      <td class="derecha"><input type="number" data-cant min="1" step="1" value="${item.cantidad}" aria-label="Cantidad"></td>
      <td class="derecha nowrap">${soles(p.precio_unitario)}</td>
      <td class="derecha nowrap"><strong>${soles(deCentimos(aCentimos(p.precio_unitario) * item.cantidad))}</strong></td>
      <td><button class="btn-icono" data-acc="quitar" data-id="${i}" title="Quitar línea" aria-label="Quitar línea"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></td></tr>`;
  }).join('');
  $('#carrito').innerHTML = POS.carrito.length ? `<div class="tabla-envoltura"><table class="carrito">
      <thead><tr><th>Producto</th><th>Lote</th><th class="derecha">Cant.</th><th class="derecha">Precio</th><th class="derecha">Subtotal</th><th></th></tr></thead>
      <tbody>${filas}</tbody></table></div>`
    : '<div class="vacio">Escanee un producto para comenzar la venta.</div>';
  const { totalC, baseC, igvC } = totalesCarrito();
  if (POS.resaltar) {
    const fila = $(`#carrito tr[data-i="${POS.resaltar.i}"]`);
    if (fila) fila.classList.add(POS.resaltar.nueva ? 'recien' : 'sumada');
    POS.resaltar = null;
  }
  Movimiento.animarMonto($('#pos-total'), totalC);
  $('#pos-desglose').innerHTML = `<span>Op. gravada</span><span>${soles(deCentimos(baseC))}</span>
    <span>IGV (18%)</span><span>${soles(deCentimos(igvC))}</span>
    <span>Artículos</span><span>${POS.carrito.reduce((s, i) => s + i.cantidad, 0)}</span>`;
}

function renderCliente() {
  const c = POS.cliente;
  $('#pos-cliente').innerHTML = c
    ? `<strong>${esc(c.nombres_razon_social)}</strong><br><span class="suave">${esc(c.tipo_documento)} ${esc(c.numero_documento)}</span>`
    : '<strong>Público general</strong> <span class="suave">(venta anónima)</span>';
}

/* ------------------------------------------------------------------ carrito */
function stockDisponible(productoId) {
  return (POS.lotes[productoId] || []).reduce((s, l) => s + l.stock_actual, 0);
}
function cantidadEnCarrito(productoId, excepto = -1) {
  return POS.carrito.reduce((s, it, i) => s + (it.producto.id === productoId && i !== excepto ? it.cantidad : 0), 0);
}

async function agregarProducto(producto, cantidad = 1) {
  POS.lotes[producto.id] = await api('GET', `/productos/${producto.id}/lotes_vendibles`);
  const disponible = stockDisponible(producto.id);
  const enCarrito = cantidadEnCarrito(producto.id);
  if (enCarrito + cantidad > disponible) {
    aviso(`Stock insuficiente de «${producto.nombre}»: disponibles ${disponible - enCarrito} unidad(es).`, 'error');
    return;
  }
  const i = POS.carrito.findIndex(it => it.producto.id === producto.id && !it.lote_id);
  if (i >= 0) { POS.carrito[i].cantidad += cantidad; POS.sel = i; POS.resaltar = { i, nueva: false }; }
  else { POS.carrito.push({ producto, cantidad, lote_id: null }); POS.sel = POS.carrito.length - 1; POS.resaltar = { i: POS.sel, nueva: true }; }
  renderCarrito();
}

function cambiarCantidad(i, n) {
  const item = POS.carrito[i];
  if (!item) return;
  const max = stockDisponible(item.producto.id) - cantidadEnCarrito(item.producto.id, i);
  if (n > max) { aviso(`Solo hay ${max} unidad(es) disponibles de «${item.producto.nombre}».`, 'error'); n = max; }
  if (n <= 0) return quitarLinea(i);
  item.cantidad = n;
  renderCarrito();
}

function quitarLinea(i) {
  POS.carrito.splice(i, 1);
  POS.sel = Math.min(POS.sel, POS.carrito.length - 1);
  renderCarrito();
}

async function vaciarVenta() {
  if (!POS.carrito.length) return;
  if (!(await confirmar('Vaciar venta', '¿Quitar todos los productos de la venta actual?'))) return;
  POS.carrito = []; POS.cliente = null; POS.sel = -1;
  renderCarrito(); renderCliente(); $('#escaner').focus();
}

async function procesarEntrada() {
  const input = $('#escaner');
  let texto = input.value.trim();
  if (!texto) return;
  let cantidad = 1;
  const m = texto.match(/^(\d{1,4})\s*\*\s*(.+)$/);
  if (m) { cantidad = parseInt(m[1], 10); texto = m[2].trim(); }
  input.value = '';
  try {
    if (/^[A-Za-z0-9]+$/.test(texto)) {
      try {
        const p = await api('GET', `/productos/codigo_barras/${encodeURIComponent(texto)}`);
        await agregarProducto(p, cantidad);
        return;
      } catch (e) { if (e.estado !== 404) throw e; }
    }
    const res = await api('GET', '/productos' + qs({ q: texto }));
    if (res.length === 1) await agregarProducto(res[0], cantidad);
    else dialogoBusqueda(texto, cantidad, res);
  } catch (e) { avisoError(e); } finally { if (!modalAbierto()) input.focus(); }
}

/* ------------------------------------------------------------------ búsqueda por nombre (F4) */
function dialogoBusqueda(texto = '', cantidad = 1, resultados = null) {
  const cuerpo = abrirModal('Buscar producto', `
    <input id="busq" placeholder="Nombre, SKU o código" value="${esc(texto)}" autofocus>
    <p class="suave">Use ↑ ↓ y Enter para elegir.</p>
    <div class="resultado-busqueda" id="busq-res"></div>`, { alCerrar: () => $('#escaner') && $('#escaner').focus() });
  const pintar = lista => {
    $('#busq-res', cuerpo).innerHTML = lista.length ? lista.map((p, i) => `
      <button type="button" data-i="${i}" ${p.stock ? '' : 'disabled'}>
        <span><strong>${esc(p.nombre)}</strong><br><span class="suave mono">${esc(p.sku)} · ${esc(p.codigo_barras)}</span></span>
        <span class="derecha">${soles(p.precio_unitario)}<br>${etiqueta(p.stock + ' u.', p.estado_stock)}</span></button>`).join('')
      : '<div class="vacio">Sin resultados.</div>';
    $$('#busq-res button', cuerpo).forEach(b => b.addEventListener('click', async () => {
      cerrarModal();
      try { await agregarProducto(lista[Number(b.dataset.i)], cantidad); } catch (e) { avisoError(e); }
      $('#escaner').focus();
    }));
  };
  const buscar = depurar(async () => {
    try { pintar(await api('GET', '/productos' + qs({ q: $('#busq', cuerpo).value.trim() }))); } catch (e) { avisoError(e); }
  });
  $('#busq', cuerpo).addEventListener('input', buscar);
  $('#busq', cuerpo).addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); const b = $('#busq-res button:not([disabled])', cuerpo); if (b) { if (e.key === 'Enter') b.click(); else b.focus(); } }
  });
  $('#busq-res', cuerpo).addEventListener('keydown', e => {
    const botones = $$('#busq-res button:not([disabled])', cuerpo);
    const i = botones.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (botones[i + 1] || botones[i]).focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); i <= 0 ? $('#busq', cuerpo).focus() : botones[i - 1].focus(); }
  });
  if (resultados) pintar(resultados); else buscar();
}

/* ------------------------------------------------------------------ cliente (F8) — opcional */
function dialogoCliente() {
  const cuerpo = abrirModal('Cliente de la venta', `
    <div class="filtros"><div class="campo crece"><label for="cli-q">DNI, RUC o nombre</label>
      <input id="cli-q" autofocus placeholder="Buscar cliente…"></div>
      <button class="btn" type="button" id="cli-nuevo">Registrar nuevo</button>
      <button class="btn" type="button" id="cli-anonimo">Venta anónima</button></div>
    <div class="resultado-busqueda" id="cli-res"><div class="vacio">Escriba para buscar.</div></div>`,
    { alCerrar: () => $('#escaner') && $('#escaner').focus() });
  const elegir = c => { POS.cliente = c; renderCliente(); cerrarModal(); };
  const buscar = depurar(async () => {
    const q = $('#cli-q', cuerpo).value.trim();
    if (!q) return;
    const lista = await api('GET', '/clientes' + qs({ q }));
    $('#cli-res', cuerpo).innerHTML = lista.length ? lista.map((c, i) => `<button type="button" data-i="${i}">
        <span><strong>${esc(c.nombres_razon_social)}</strong></span><span class="mono">${esc(c.tipo_documento)} ${esc(c.numero_documento)}</span></button>`).join('')
      : '<div class="vacio">Sin coincidencias. Puede registrarlo.</div>';
    $$('#cli-res button', cuerpo).forEach(b => b.addEventListener('click', () => elegir(lista[Number(b.dataset.i)])));
  });
  $('#cli-q', cuerpo).addEventListener('input', buscar);
  $('#cli-q', cuerpo).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = $('#cli-res button', cuerpo); if (b) b.click(); } });
  $('#cli-anonimo', cuerpo).addEventListener('click', () => elegir(null));
  $('#cli-nuevo', cuerpo).addEventListener('click', () => formularioCliente(null, c => { POS.cliente = c; renderCliente(); }));
}

/* ------------------------------------------------------------------ cobro (F2) — RF-11 */
function dialogoCobro() {
  if (!POS.carrito.length) { aviso('Agregue productos antes de cobrar.', 'error'); return; }
  const asign = asignacionPrevia();
  if (asign.some(a => a.faltan)) { aviso('Hay líneas sin stock suficiente. Corrija la venta.', 'error'); return; }
  const { totalC } = totalesCarrito();
  const cuerpo = abrirModal('Cobrar venta', `
    <form id="form-cobro" novalidate>
      <div class="error-form" hidden></div>
      <div class="cobro-total">${soles(deCentimos(totalC))}</div>
      <div class="rejilla-form">
        ${htmlCampo({ nombre: 'efectivo', etiqueta: 'Efectivo recibido', tipo: 'number', defecto: deCentimos(totalC), attrs: 'step="0.01" min="0" autofocus' })}
        ${htmlCampo({ nombre: 'tarjeta_debito', etiqueta: 'Tarjeta débito', tipo: 'number', attrs: 'step="0.01" min="0"' })}
        ${htmlCampo({ nombre: 'tarjeta_credito', etiqueta: 'Tarjeta crédito', tipo: 'number', attrs: 'step="0.01" min="0"' })}
        ${htmlCampo({ nombre: 'transferencia', etiqueta: 'Transferencia / Yape / Plin', tipo: 'number', attrs: 'step="0.01" min="0"' })}
        ${htmlCampo({ nombre: 'referencia', etiqueta: 'N.° de operación (tarjeta o transferencia)', ancho: true, attrs: 'maxlength="60"' })}
      </div>
      <div class="cobro-estado" id="cobro-estado"></div>
      <div class="acciones-form">
        <button type="button" class="btn" data-cerrar-modal>Cancelar <span class="tecla">Esc</span></button>
        <button type="submit" class="btn btn-primario btn-grande">Confirmar cobro <span class="tecla">Enter</span></button>
      </div>
    </form>`, { alCerrar: () => $('#escaner') && $('#escaner').focus() });
  const f = $('#form-cobro', cuerpo);
  const ef = f.efectivo;
  ef.addEventListener('focus', () => ef.select());
  const calcular = () => {
    const v = n => { const c = aCentimos(f[n].value || 0); return Number.isFinite(c) && c > 0 ? c : 0; };
    const noEf = v('tarjeta_debito') + v('tarjeta_credito') + v('transferencia');
    const saldo = totalC - noEf;
    const recibido = v('efectivo');
    const estado = $('#cobro-estado', cuerpo);
    if (noEf > totalC) { estado.className = 'cobro-estado falta'; estado.textContent = 'Tarjeta/transferencia supera el total'; return null; }
    if (recibido < saldo) { estado.className = 'cobro-estado falta'; estado.textContent = 'Falta ' + soles(deCentimos(saldo - recibido)); return null; }
    estado.className = 'cobro-estado ok';
    estado.textContent = saldo > 0 ? 'Vuelto ' + soles(deCentimos(recibido - saldo)) : 'Pagado';
    const pagos = [];
    if (saldo > 0 && recibido > 0) pagos.push({ metodo_pago: 'efectivo', monto: deCentimos(recibido) });
    const ref = f.referencia.value.trim() || null;
    ['tarjeta_debito', 'tarjeta_credito', 'transferencia'].forEach(m => { if (v(m) > 0) pagos.push({ metodo_pago: m, monto: deCentimos(v(m)), referencia: ref }); });
    return pagos;
  };
  f.addEventListener('input', calcular);
  calcular();
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const pagos = calcular();
    const err = $('.error-form', f);
    if (!pagos) { err.textContent = 'Revise los montos del cobro.'; err.hidden = false; return; }
    const boton = $('button[type=submit]', f);
    boton.disabled = true;
    try {
      const ticket = await api('POST', '/ventas', {
        cliente_id: POS.cliente ? POS.cliente.id : null,
        items: POS.carrito.map(i => ({ producto_id: i.producto.id, cantidad: i.cantidad, lote_id: i.lote_id })),
        pagos,
      });
      POS.carrito = []; POS.cliente = null; POS.sel = -1; POS.lotes = {};
      POS.turno.tickets_emitidos += 1;
      cerrarModal();
      renderCarrito(); renderCliente();
      $('#pos-tickets').textContent = POS.turno.tickets_emitidos;
      const vuelto = ticket.pagos.reduce((s, p) => s + Number(p.monto_vuelto), 0);
      aviso(`Venta ${ticket.numero_ticket} registrada${vuelto ? ' · Vuelto ' + soles(vuelto) : ''}.`, 'exito');
      mostrarTicket(ticket, { imprimiendo: true, alCerrar: () => $('#escaner') && $('#escaner').focus() });
    } catch (ex) {
      boton.disabled = false;
      if (ex.estado === 401) return;
      err.textContent = ex.message; err.hidden = false;
      if (ex.estado === 409) {  // el stock cambió (otra caja vendió): refrescar lotes
        for (const id of new Set(POS.carrito.map(i => i.producto.id))) POS.lotes[id] = await api('GET', `/productos/${id}/lotes_vendibles`);
        renderCarrito();
      }
    }
  });
}

/* ------------------------------------------------------------------ cierre de turno — arqueo ciego */
function dialogoCierreTurno() {
  if (POS.carrito.length) { aviso('Termine o vacíe la venta en curso antes de cerrar el turno.', 'error'); return; }
  abrirFormulario({
    titulo: 'Cerrar turno — arqueo ciego',
    nota: '<p class="suave">Cuente el efectivo físico de la caja (incluido el fondo inicial) y declárelo. El sistema no muestra el monto esperado (RN-06.2).</p>',
    campos: [{ nombre: 'monto_declarado', etiqueta: 'Efectivo contado (S/)', tipo: 'number', requerido: true, ancho: true, comoTexto: true, attrs: 'step="0.01" min="0"' }],
    textoBoton: 'Cerrar turno',
    alGuardar: async d => {
      if (d.monto_declarado === null) throw new Error('Ingrese el efectivo contado.');
      const r = await api('POST', `/turnos_caja/${POS.turno.id}/cerrar`, { monto_declarado: deCentimos(aCentimos(d.monto_declarado)) });
      let msg = 'Turno cerrado correctamente.';
      if (r.diferencia !== undefined) msg += ` Diferencia: ${soles(r.diferencia)}.`;
      aviso(msg, 'exito');
      setTimeout(() => irA('pos', true), 50);
    },
  });
}

/* ------------------------------------------------------------------ atajos de teclado */
function manejarTeclasPOS(e) {
  if (modalAbierto() || !$('#escaner')) return;
  const enEscaner = document.activeElement === $('#escaner');
  const escanerVacio = !$('#escaner').value;
  const teclas = {
    F2: () => dialogoCobro(),
    F4: () => dialogoBusqueda($('#escaner').value.trim()),
    F8: () => dialogoCliente(),
    F6: () => { const s = $(`tr[data-i="${POS.sel}"] select[data-lote]`); if (s) s.focus(); },
    Escape: () => { $('#escaner').value = ''; $('#escaner').focus(); },
  };
  if (teclas[e.key]) { e.preventDefault(); teclas[e.key](); return; }
  if (!(enEscaner && escanerVacio)) return;
  if (e.key === 'ArrowDown' && POS.carrito.length) { e.preventDefault(); POS.sel = Math.min(POS.sel + 1, POS.carrito.length - 1); renderCarrito(); }
  else if (e.key === 'ArrowUp' && POS.carrito.length) { e.preventDefault(); POS.sel = Math.max(POS.sel - 1, 0); renderCarrito(); }
  else if ((e.key === '+' || e.key === '-') && POS.sel >= 0) { e.preventDefault(); cambiarCantidad(POS.sel, POS.carrito[POS.sel].cantidad + (e.key === '+' ? 1 : -1)); }
  else if (e.key === 'Delete' && POS.sel >= 0) { e.preventDefault(); quitarLinea(POS.sel); }
}
