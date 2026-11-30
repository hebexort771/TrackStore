/* TrackStore — Catálogo, categorías, lotes y mermas (RF-03, RF-04, RF-05, RF-13, RF-17). */
'use strict';

/* ================================================================== productos */
async function vistaProductos(raiz) {
  const puedeEditar = tieneRol('administrador', 'almacenero');
  const categorias = await api('GET', '/categorias');
  raiz.innerHTML = cabeceraVista('Productos', 'Catálogo maestro con stock consolidado de lotes vendibles.',
    puedeEditar ? '<button class="btn btn-primario" data-acc="nuevo">+ Nuevo producto</button>' : '') + `
    <div class="panel">
      <form class="filtros" id="filtros">
        <div class="campo crece"><label for="q">Buscar (o escanear)</label><input id="q" name="q" placeholder="Nombre, SKU o código de barras" autofocus></div>
        <div class="campo"><label for="cat">Categoría</label><select id="cat" name="categoria_id"><option value="">Todas</option>
          ${categorias.map(c => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select></div>
        <div class="campo"><label for="est">Estado de stock</label><select id="est" name="estado_stock">
          <option value="">Todos</option><option value="agotado">Agotado</option><option value="critico">Crítico (≤ mínimo)</option><option value="normal">Normal</option></select></div>
        ${puedeEditar ? '<label class="casilla"><input type="checkbox" name="incluir_inactivos"> Ver descontinuados</label>' : ''}
      </form>
      <div id="tabla"></div>
    </div>`;
  let filas = [];
  const cargar = async () => {
    const f = $('#filtros');
    filas = await api('GET', '/productos' + qs({ q: f.q.value.trim(), categoria_id: f.categoria_id.value, estado_stock: f.estado_stock.value,
      incluir_inactivos: f.incluir_inactivos ? f.incluir_inactivos.checked : false }));
    $('#tabla').innerHTML = htmlTabla([
      { t: 'Código', v: p => `<span class="mono">${esc(p.codigo_barras)}</span>` },
      { t: 'SKU', v: p => `<span class="mono">${esc(p.sku)}</span>` },
      { t: 'Producto', v: p => `<strong>${esc(p.nombre)}</strong>${p.descripcion ? `<div class="suave">${esc(p.descripcion)}</div>` : ''}` },
      { t: 'Categoría', v: p => esc(p.categoria) },
      { t: 'Precio (IGV inc.)', cls: 'derecha', v: p => soles(p.precio_unitario) },
      { t: 'Stock', cls: 'derecha', v: p => `${etiqueta(p.stock + ' u.', p.estado_stock)}<div class="suave">mín. ${p.stock_minimo}</div>` },
      { t: 'Estado', v: p => p.estado_activo ? etiqueta('Activo', 'activo') : etiqueta('Descontinuado', 'inactivo') },
      { t: '', cls: 'derecha', v: (p) => puedeEditar ? `<div class="acciones-celda">
          <button class="btn btn-chico" data-acc="lotes" data-id="${p.id}">Lotes</button>
          <button class="btn btn-chico" data-acc="editar" data-id="${p.id}">Editar</button>
          <button class="btn btn-chico" data-acc="estado" data-id="${p.id}">${p.estado_activo ? 'Descontinuar' : 'Reactivar'}</button></div>` : '' },
    ], filas, { vacio: 'No hay productos que coincidan.', claseFila: p => p.estado_activo ? '' : 'inactivo' });
  };
  const buscar = depurar(() => cargar().catch(avisoError));
  $('#filtros').addEventListener('input', buscar);
  $('#filtros').addEventListener('submit', e => { e.preventDefault(); cargar().catch(avisoError); });
  const porId = id => filas.find(p => p.id === Number(id));
  delegar(raiz, {
    nuevo: () => formularioProducto(null, categorias, cargar),
    editar: id => formularioProducto(porId(id), categorias, cargar),
    lotes: id => { sessionStorage.setItem('ts_filtro_lotes', porId(id).sku); irA('lotes'); },
    estado: async id => {
      const p = porId(id);
      if (!(await confirmar(p.estado_activo ? 'Descontinuar producto' : 'Reactivar producto',
        `${p.estado_activo ? 'El producto dejará de aparecer en el POS.' : 'El producto volverá a estar disponible.'} ¿Continuar con «${esc(p.nombre)}»?`))) return;
      await api('PATCH', `/productos/${p.id}/estado`, { estado_activo: !p.estado_activo });
      aviso('Estado actualizado.', 'exito');
      await cargar();
    },
  });
  await cargar();
}

function formularioProducto(p, categorias, alTerminar) {
  abrirFormulario({
    titulo: p ? `Editar ${p.nombre}` : 'Nuevo producto',
    valores: p || {},
    campos: [
      { nombre: 'codigo_barras', etiqueta: 'Código de barras', requerido: true, ayuda: 'Puede escanearlo directamente.', attrs: 'maxlength="50" autofocus' },
      { nombre: 'sku', etiqueta: 'SKU', requerido: true, ayuda: 'Letras, números y guiones (se guarda en mayúsculas).', attrs: 'maxlength="40"' },
      { nombre: 'nombre', etiqueta: 'Nombre comercial', requerido: true, ancho: true, attrs: 'maxlength="100"' },
      { nombre: 'descripcion', etiqueta: 'Descripción / presentación', ancho: true, attrs: 'maxlength="255"' },
      { nombre: 'categoria_id', etiqueta: 'Categoría', tipo: 'select', requerido: true, entero: true, opciones: categorias.map(c => [c.id, c.nombre]) },
      { nombre: 'precio_unitario', etiqueta: 'Precio de venta S/ (IGV incluido)', tipo: 'number', requerido: true, comoTexto: true, attrs: 'step="0.01" min="0.01"' },
      { nombre: 'stock_minimo', etiqueta: 'Stock mínimo de seguridad', tipo: 'number', requerido: true, entero: true, attrs: 'step="1" min="1"' },
    ],
    alGuardar: async d => {
      if (p) await api('PUT', `/productos/${p.id}`, d); else await api('POST', '/productos', d);
      aviso(p ? 'Producto actualizado.' : 'Producto creado.', 'exito');
      await alTerminar();
    },
  });
}

/* ================================================================== categorías */
async function vistaCategorias(raiz) {
  raiz.innerHTML = cabeceraVista('Categorías', 'Clasificación del catálogo (RF-17).', '<button class="btn btn-primario" data-acc="nueva">+ Nueva categoría</button>') +
    '<div class="panel"><label class="casilla" style="margin-bottom:.6rem"><input type="checkbox" id="inact"> Ver deshabilitadas</label><div id="tabla"></div></div>';
  let filas = [];
  const cargar = async () => {
    filas = await api('GET', '/categorias' + qs({ incluir_inactivas: $('#inact').checked }));
    $('#tabla').innerHTML = htmlTabla([
      { t: 'Nombre', v: c => `<strong>${esc(c.nombre)}</strong>` },
      { t: 'Descripción', v: c => esc(c.descripcion || '') },
      { t: 'Productos activos', cls: 'derecha', v: c => c.productos_activos },
      { t: 'Estado', v: c => c.estado_activo ? etiqueta('Activa', 'activo') : etiqueta('Deshabilitada', 'inactivo') },
      { t: '', cls: 'derecha', v: c => `<div class="acciones-celda"><button class="btn btn-chico" data-acc="editar" data-id="${c.id}">Editar</button>
          <button class="btn btn-chico" data-acc="estado" data-id="${c.id}">${c.estado_activo ? 'Deshabilitar' : 'Reactivar'}</button></div>` },
    ], filas, { claseFila: c => c.estado_activo ? '' : 'inactivo' });
  };
  const campos = [{ nombre: 'nombre', etiqueta: 'Nombre', requerido: true, ancho: true, attrs: 'maxlength="50"' },
                  { nombre: 'descripcion', etiqueta: 'Descripción', ancho: true, attrs: 'maxlength="200"' }];
  $('#inact').addEventListener('change', () => cargar().catch(avisoError));
  delegar(raiz, {
    nueva: () => abrirFormulario({ titulo: 'Nueva categoría', campos, alGuardar: async d => { await api('POST', '/categorias', d); aviso('Categoría creada.', 'exito'); await cargar(); } }),
    editar: id => { const c = filas.find(x => x.id === Number(id));
      abrirFormulario({ titulo: 'Editar categoría', campos, valores: c, alGuardar: async d => { await api('PUT', `/categorias/${c.id}`, d); aviso('Categoría actualizada.', 'exito'); await cargar(); } }); },
    estado: async id => { const c = filas.find(x => x.id === Number(id));
      await api('PATCH', `/categorias/${c.id}/estado`, { estado_activo: !c.estado_activo }); aviso('Estado actualizado.', 'exito'); await cargar(); },
  });
  await cargar();
}

/* ================================================================== lotes */
async function vistaLotes(raiz) {
  const filtroInicial = sessionStorage.getItem('ts_filtro_lotes') || '';
  sessionStorage.removeItem('ts_filtro_lotes');
  raiz.innerHTML = cabeceraVista('Lotes y vencimientos', 'Trazabilidad por lote con semáforo de caducidad (verde > 30 días · amarillo 1–30 · rojo vencido o vence hoy).',
    '<button class="btn btn-primario" data-acc="entrada">+ Registrar entrada de mercadería</button>') + `
    <div class="panel">
      <form class="filtros" id="filtros">
        <div class="campo crece"><label for="q">Producto o lote</label><input id="q" name="q" value="${esc(filtroInicial)}" placeholder="Nombre, SKU, código de barras o código de lote"></div>
        <div class="campo"><label for="sem">Semáforo</label><select id="sem" name="semaforo"><option value="">Todos</option>
          <option value="verde">Verde — vigente</option><option value="amarillo">Amarillo — por vencer</option><option value="rojo">Rojo — vencido</option></select></div>
        <label class="casilla"><input type="checkbox" name="solo_con_stock" checked> Solo con stock</label>
      </form>
      <div id="tabla"></div>
    </div>`;
  let filas = [];
  const cargar = async () => {
    const f = $('#filtros');
    filas = await api('GET', '/lotes' + qs({ q: f.q.value.trim(), semaforo: f.semaforo.value, solo_con_stock: f.solo_con_stock.checked }));
    $('#tabla').innerHTML = htmlTabla([
      { t: 'Producto', v: l => `<strong>${esc(l.producto)}</strong><div class="suave mono">${esc(l.sku)}</div>` },
      { t: 'Lote', v: l => `<span class="mono">${esc(l.codigo_lote)}</span>` },
      { t: 'Vencimiento', v: l => `${fecha(l.fecha_vencimiento)} ${etiqueta(l.dias_para_vencer > 0 ? `${l.dias_para_vencer} d` : NOMBRES_SEMAFORO.rojo, l.semaforo)}` },
      { t: 'Stock / ingresado', cls: 'derecha', v: l => `<strong>${l.stock_actual}</strong> / ${l.cantidad_ingresada}` },
      { t: 'Costo unit.', cls: 'derecha', v: l => soles(l.costo_unitario) },
      { t: 'Ingreso', v: l => fechaHora(l.fecha_hora_ingreso) },
      { t: 'Venta', v: l => l.vendible ? etiqueta('Vendible', 'verde') : etiqueta(l.estado_activo ? 'No vendible' : 'Bloqueado', l.estado_activo ? 'neutro' : 'rojo') },
      { t: '', cls: 'derecha', v: l => `<button class="btn btn-chico" data-acc="editar" data-id="${l.id}">Editar</button>` },
    ], filas, { vacio: 'No hay lotes que coincidan.' });
  };
  $('#filtros').addEventListener('input', depurar(() => cargar().catch(avisoError)));
  $('#filtros').addEventListener('submit', e => e.preventDefault());
  delegar(raiz, {
    entrada: () => dialogoEntradaLote(cargar),
    editar: id => {
      const l = filas.find(x => x.id === Number(id));
      abrirFormulario({
        titulo: `Editar lote ${l.codigo_lote} — ${l.producto}`,
        nota: '<p class="suave">El stock no se edita aquí: cambia solo con ventas, anulaciones y mermas.</p>',
        valores: l,
        campos: [
          { nombre: 'codigo_lote', etiqueta: 'Código de lote', requerido: true, attrs: 'maxlength="40"' },
          { nombre: 'costo_unitario', etiqueta: 'Costo unitario S/', tipo: 'number', requerido: true, comoTexto: true, attrs: 'step="0.01" min="0.01"' },
          { nombre: 'fecha_fabricacion', etiqueta: 'Fecha de fabricación', tipo: 'date' },
          { nombre: 'fecha_vencimiento', etiqueta: 'Fecha de vencimiento', tipo: 'date', requerido: true },
          { nombre: 'estado_activo', etiqueta: 'Lote habilitado para la venta (desmarque para bloquearlo, p. ej. retiro sanitario)', tipo: 'checkbox', ancho: true },
        ],
        alGuardar: async d => { await api('PUT', `/lotes/${l.id}`, d); aviso('Lote actualizado.', 'exito'); await cargar(); },
      });
    },
  });
  await cargar();
}

function dialogoEntradaLote(alTerminar) {
  let producto = null;
  const cuerpo = abrirModal('Registrar entrada de mercadería (RF-05)', `
    <form id="form-lote" novalidate>
      <div class="error-form" hidden></div>
      <div class="campo"><label for="lt-cod">Producto — escanee el código de barras o escriba nombre/SKU y pulse Enter *</label>
        <input id="lt-cod" autofocus autocomplete="off"><div class="ayuda" id="lt-prod">Ningún producto seleccionado.</div></div>
      <div class="rejilla-form">
        ${htmlCampo({ nombre: 'codigo_lote', etiqueta: 'Código de lote del fabricante', requerido: true, attrs: 'maxlength="40"' })}
        ${htmlCampo({ nombre: 'cantidad', etiqueta: 'Cantidad recibida', tipo: 'number', requerido: true, attrs: 'step="1" min="1"' })}
        ${htmlCampo({ nombre: 'fecha_vencimiento', etiqueta: 'Fecha de vencimiento', tipo: 'date', requerido: true, attrs: `min="${hoyISO()}"` })}
        ${htmlCampo({ nombre: 'fecha_fabricacion', etiqueta: 'Fecha de fabricación (opcional)', tipo: 'date', attrs: `max="${hoyISO()}"` })}
        ${htmlCampo({ nombre: 'costo_unitario', etiqueta: 'Costo unitario de adquisición S/', tipo: 'number', requerido: true, attrs: 'step="0.01" min="0.01"' })}
      </div>
      <div class="acciones-form"><button type="button" class="btn" data-cerrar-modal>Cancelar</button>
        <button type="submit" class="btn btn-primario">Registrar lote</button></div>
    </form>`);
  const f = $('#form-lote', cuerpo);
  const err = $('.error-form', f);
  const fijar = p => {
    producto = p;
    $('#lt-prod', cuerpo).innerHTML = p ? `<strong>${esc(p.nombre)}</strong> · ${esc(p.sku)} · stock actual ${p.stock}` : 'Ningún producto seleccionado.';
    if (p) f.codigo_lote.focus();
  };
  $('#lt-cod', cuerpo).addEventListener('keydown', async e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const t = e.target.value.trim();
    if (!t) return;
    try {
      let p = null;
      if (/^[A-Za-z0-9]+$/.test(t)) { try { p = await api('GET', `/productos/codigo_barras/${encodeURIComponent(t)}`); } catch (x) { if (x.estado !== 404) throw x; } }
      if (!p) {
        const r = await api('GET', '/productos' + qs({ q: t }));
        if (r.length === 1) p = r[0];
        else if (r.length > 1) { err.textContent = `Hay ${r.length} coincidencias; sea más específico o escanee el código.`; err.hidden = false; return; }
      }
      err.hidden = true;
      if (!p) { err.textContent = 'Producto no encontrado. Regístrelo primero en Productos.'; err.hidden = false; }
      fijar(p);
    } catch (x) { avisoError(x); }
  });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    err.hidden = true;
    if (!producto) { err.textContent = 'Seleccione el producto.'; err.hidden = false; return; }
    try {
      const l = await api('POST', '/lotes', {
        producto_id: producto.id, codigo_lote: f.codigo_lote.value.trim(), cantidad: parseInt(f.cantidad.value, 10),
        fecha_vencimiento: f.fecha_vencimiento.value || null, fecha_fabricacion: f.fecha_fabricacion.value || null,
        costo_unitario: f.costo_unitario.value,
      });
      cerrarModal();
      aviso(`Lote ${l.codigo_lote} registrado: ${l.cantidad_ingresada} u. de ${l.producto}.`, 'exito');
      await alTerminar();
    } catch (x) { if (x.estado !== 401) { err.textContent = x.message; err.hidden = false; } }
  });
}

/* ================================================================== mermas (RF-13, solo Administrador) */
async function vistaMermas(raiz) {
  raiz.innerHTML = cabeceraVista('Mermas y ajustes', 'Baja documentada de mercadería vencida, rota o deteriorada (imputada a pérdidas).',
    '<button class="btn btn-peligro" data-acc="nueva">Registrar merma</button>') + '<div class="panel"><div id="tabla"></div></div>';
  const cargar = async () => {
    const filas = await api('GET', '/mermas');
    $('#tabla').innerHTML = htmlTabla([
      { t: 'Fecha', v: m => fechaHora(m.fecha_hora_merma) },
      { t: 'Producto', v: m => `<strong>${esc(m.producto)}</strong>` },
      { t: 'Lote', v: m => `<span class="mono">${esc(m.codigo_lote)}</span>` },
      { t: 'Cant.', cls: 'derecha', v: m => m.cantidad },
      { t: 'Motivo', v: m => etiqueta(m.motivo, m.motivo === 'vencimiento' ? 'rojo' : 'amarillo') },
      { t: 'Justificación', v: m => esc(m.justificacion) },
      { t: 'Pérdida', cls: 'derecha', v: m => `<strong>${soles(m.costo_total_perdida)}</strong>` },
      { t: 'Autorizó', v: m => esc(m.usuario) },
    ], filas, { vacio: 'No se han registrado mermas.' });
  };
  delegar(raiz, {
    nueva: async () => {
      const lotes = await api('GET', '/lotes' + qs({ solo_con_stock: true }));
      if (!lotes.length) { aviso('No hay lotes con stock.', 'error'); return; }
      abrirFormulario({
        titulo: 'Registrar merma',
        campos: [
          { nombre: 'lote_id', etiqueta: 'Lote', tipo: 'select', requerido: true, ancho: true, entero: true,
            opciones: lotes.map(l => [l.id, `${l.producto} · lote ${l.codigo_lote} · vence ${fecha(l.fecha_vencimiento)} · stock ${l.stock_actual}${l.semaforo === 'rojo' ? ' · VENCIDO' : ''}`]) },
          { nombre: 'cantidad', etiqueta: 'Cantidad a dar de baja', tipo: 'number', requerido: true, entero: true, attrs: 'step="1" min="1"' },
          { nombre: 'motivo', etiqueta: 'Motivo', tipo: 'select', requerido: true, opciones: [['vencimiento', 'Vencimiento'], ['rotura', 'Rotura'], ['deterioro', 'Deterioro']] },
          { nombre: 'justificacion', etiqueta: 'Justificación (mín. 10 caracteres)', tipo: 'textarea', requerido: true, ancho: true, attrs: 'maxlength="255"' },
        ],
        textoBoton: 'Registrar baja',
        alGuardar: async d => {
          const m = await api('POST', '/mermas', d);
          aviso(`Merma registrada: pérdida de ${soles(m.costo_total_perdida)}.`, 'exito');
          await cargar();
        },
      });
    },
  });
  await cargar();
}
