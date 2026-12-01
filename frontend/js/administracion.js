/* TrackStore — Clientes, ventas, caja, usuarios, auditoría, dashboard y perfil. */
'use strict';

/* ================================================================== clientes (RF-16) */
const CAMPOS_CLIENTE = [
  { nombre: 'tipo_documento', etiqueta: 'Tipo de documento', tipo: 'select', requerido: true,
    opciones: [['DNI', 'DNI'], ['RUC', 'RUC'], ['CE', 'Carné de extranjería'], ['PASAPORTE', 'Pasaporte']] },
  { nombre: 'numero_documento', etiqueta: 'Número de documento', requerido: true, ayuda: 'DNI 8 dígitos · RUC 11 dígitos', attrs: 'maxlength="12"' },
  { nombre: 'nombres_razon_social', etiqueta: 'Nombres y apellidos / Razón social', requerido: true, ancho: true, attrs: 'maxlength="150"' },
  { nombre: 'telefono', etiqueta: 'Teléfono', attrs: 'maxlength="15" inputmode="numeric"' },
  { nombre: 'email', etiqueta: 'Correo electrónico', tipo: 'email', attrs: 'maxlength="100"' },
  { nombre: 'direccion', etiqueta: 'Dirección', ancho: true, attrs: 'maxlength="200"' },
];

function formularioCliente(c, alTerminar) {
  abrirFormulario({
    titulo: c ? 'Editar cliente' : 'Registrar cliente', campos: CAMPOS_CLIENTE, valores: c || { tipo_documento: 'DNI' },
    alGuardar: async d => {
      const r = c ? await api('PUT', `/clientes/${c.id}`, d) : await api('POST', '/clientes', d);
      aviso(c ? 'Cliente actualizado.' : 'Cliente registrado.', 'exito');
      await alTerminar(r);
    },
  });
}

async function vistaClientes(raiz) {
  const esAdmin = tieneRol('administrador');
  raiz.innerHTML = cabeceraVista('Clientes', 'Registro opcional: las ventas pueden ser anónimas.', '<button class="btn btn-primario" data-acc="nuevo">+ Registrar cliente</button>') + `
    <div class="panel"><form class="filtros" id="filtros">
      <div class="campo crece"><label for="q">Buscar</label><input id="q" name="q" placeholder="DNI, RUC o nombre" autofocus></div>
      ${esAdmin ? '<label class="casilla"><input type="checkbox" name="inact"> Ver deshabilitados</label>' : ''}
    </form><div id="tabla"></div></div>`;
  let filas = [];
  const cargar = async () => {
    const f = $('#filtros');
    filas = await api('GET', '/clientes' + qs({ q: f.q.value.trim(), incluir_inactivos: f.inact ? f.inact.checked : false }));
    $('#tabla').innerHTML = htmlTabla([
      { t: 'Documento', v: c => `<span class="mono">${esc(c.tipo_documento)} ${esc(c.numero_documento)}</span>` },
      { t: 'Nombre / Razón social', v: c => `<strong>${esc(c.nombres_razon_social)}</strong>` },
      { t: 'Contacto', v: c => esc([c.telefono, c.email].filter(Boolean).join(' · ')) },
      { t: 'Estado', v: c => c.estado_activo ? etiqueta('Activo', 'activo') : etiqueta('Deshabilitado', 'inactivo') },
      { t: '', cls: 'derecha', v: c => `<div class="acciones-celda"><button class="btn btn-chico" data-acc="editar" data-id="${c.id}">Editar</button>
          ${esAdmin ? `<button class="btn btn-chico" data-acc="estado" data-id="${c.id}">${c.estado_activo ? 'Deshabilitar' : 'Reactivar'}</button>` : ''}</div>` },
    ], filas, { vacio: 'No hay clientes que coincidan.', claseFila: c => c.estado_activo ? '' : 'inactivo' });
  };
  $('#filtros').addEventListener('input', depurar(() => cargar().catch(avisoError)));
  $('#filtros').addEventListener('submit', e => e.preventDefault());
  delegar(raiz, {
    nuevo: () => formularioCliente(null, cargar),
    editar: id => formularioCliente(filas.find(c => c.id === Number(id)), cargar),
    estado: async id => { const c = filas.find(x => x.id === Number(id));
      await api('PATCH', `/clientes/${c.id}/estado`, { estado_activo: !c.estado_activo }); aviso('Estado actualizado.', 'exito'); await cargar(); },
  });
  await cargar();
}

/* ================================================================== ventas (RF-10, RF-12) */
async function vistaVentas(raiz) {
  const esAdmin = tieneRol('administrador');
  raiz.innerHTML = cabeceraVista('Ventas', esAdmin ? 'Historial de tickets. Las ventas se pueden anular hasta 10 días después de emitidas.'
    : 'Tickets emitidos en su turno actual.') + `
    <div class="panel"><form class="filtros" id="filtros">
      <div class="campo"><label for="num">N.° ticket</label><input id="num" name="numero" placeholder="TCK-000123"></div>
      ${esAdmin ? `<div class="campo"><label for="desde">Desde</label><input type="date" id="desde" name="desde" value="${hoyISO().slice(0, 8)}01"></div>
      <div class="campo"><label for="hasta">Hasta</label><input type="date" id="hasta" name="hasta" value="${hoyISO()}"></div>` : ''}
      <div class="campo"><label for="estado">Estado</label><select id="estado" name="estado"><option value="">Todos</option>
        <option value="emitida">Emitida</option><option value="anulada">Anulada</option></select></div>
    </form><div id="tabla"></div></div>`;
  let filas = [];
  const cargar = async () => {
    const f = $('#filtros');
    filas = await api('GET', '/ventas' + qs({ numero: f.numero.value.trim(), estado: f.estado.value,
      desde: f.desde ? f.desde.value : '', hasta: f.hasta ? f.hasta.value : '' }));
    const total = filas.filter(v => v.estado === 'emitida').reduce((s, v) => s + aCentimos(v.monto_total), 0);
    $('#tabla').innerHTML = `<p class="suave">${filas.length} ticket(s) · total emitido ${soles(deCentimos(total))}</p>` + htmlTabla([
      { t: 'Ticket', v: v => `<strong class="mono">${esc(v.numero_ticket)}</strong>` },
      { t: 'Fecha', v: v => fechaHora(v.fecha_hora_venta) },
      { t: 'Caja / Cajero', v: v => `${esc(v.caja)} · ${esc(v.cajero)}` },
      { t: 'Cliente', v: v => esc(v.cliente) },
      { t: 'Total', cls: 'derecha', v: v => `<strong>${soles(v.monto_total)}</strong>` },
      { t: 'Estado', v: v => etiqueta(v.estado === 'emitida' ? 'Emitida' : 'Anulada', v.estado) },
      { t: '', cls: 'derecha', v: v => `<div class="acciones-celda"><button class="btn btn-chico" data-acc="ver" data-id="${v.id}">Ver ticket</button>
          ${esAdmin && v.anulable ? `<button class="btn btn-chico btn-peligro" data-acc="anular" data-id="${v.id}">Anular</button>` : ''}</div>` },
    ], filas, { vacio: 'No hay ventas en el periodo.' });
  };
  $('#filtros').addEventListener('input', depurar(() => cargar().catch(avisoError)));
  $('#filtros').addEventListener('submit', e => e.preventDefault());
  delegar(raiz, {
    ver: async id => mostrarTicket(await api('GET', `/ventas/${id}/ticket`)),
    anular: async id => {
      const v = filas.find(x => x.id === Number(id));
      abrirFormulario({
        titulo: `Anular ${v.numero_ticket} (${soles(v.monto_total)})`,
        nota: '<p class="suave">El stock volverá exactamente a los lotes de origen y el ticket quedará como ANULADO. Esta acción queda registrada en la auditoría.</p>',
        campos: [{ nombre: 'motivo', etiqueta: 'Motivo de la anulación', tipo: 'textarea', requerido: true, ancho: true, attrs: 'minlength="5" maxlength="255"' }],
        textoBoton: 'Anular venta',
        alGuardar: async d => { await api('POST', `/ventas/${v.id}/anular`, d); aviso(`Venta ${v.numero_ticket} anulada.`, 'exito'); await cargar(); },
      });
    },
  });
  await cargar();
}

/* ================================================================== caja: turnos y terminales (RF-06, RF-18) */
async function vistaCaja(raiz) {
  raiz.innerHTML = cabeceraVista('Caja y arqueos', 'Turnos con su arqueo ciego y gestión de terminales POS.') + `
    <div class="panel"><div class="panel-titulo"><h2>Turnos de caja</h2>
      <select id="f-estado" style="width:auto"><option value="">Todos</option><option value="abierto">Abiertos</option><option value="cerrado">Cerrados</option></select></div>
      <div id="turnos"></div></div>
    <div class="panel"><div class="panel-titulo"><h2>Cajas (terminales)</h2><button class="btn btn-primario btn-chico" data-acc="nueva-caja">+ Nueva caja</button></div>
      <div id="cajas"></div></div>`;
  let cajas = [];
  const cargarTurnos = async () => {
    const t = await api('GET', '/turnos_caja' + qs({ estado: $('#f-estado').value }));
    $('#turnos').innerHTML = htmlTabla([
      { t: '#', v: x => x.id },
      { t: 'Caja', v: x => esc(x.codigo_caja) },
      { t: 'Cajero', v: x => esc(x.usuario) },
      { t: 'Apertura', v: x => fechaHora(x.fecha_hora_apertura) },
      { t: 'Cierre', v: x => fechaHora(x.fecha_hora_cierre) },
      { t: 'Fondo', cls: 'derecha', v: x => soles(x.monto_inicial) },
      { t: 'Efectivo sistema', cls: 'derecha', v: x => x.monto_ventas_sistema === null ? '—' : soles(x.monto_ventas_sistema) },
      { t: 'Declarado', cls: 'derecha', v: x => x.monto_declarado === null ? '—' : soles(x.monto_declarado) },
      { t: 'Diferencia', cls: 'derecha', v: x => x.diferencia === null ? '—'
          : etiqueta((x.diferencia > 0 ? '+' : '') + soles(x.diferencia), x.diferencia == 0 ? 'verde' : (x.diferencia < 0 ? 'rojo' : 'amarillo')) },
      { t: 'Estado', v: x => etiqueta(x.estado, x.estado) },
    ], t, { vacio: 'No hay turnos.' });
  };
  const cargarCajas = async () => {
    cajas = await api('GET', '/cajas' + qs({ incluir_inactivas: true }));
    $('#cajas').innerHTML = htmlTabla([
      { t: 'Código', v: c => `<strong>${esc(c.codigo_caja)}</strong>` },
      { t: 'Descripción', v: c => esc(c.descripcion || '') },
      { t: 'Turno abierto por', v: c => esc(c.turno_abierto_por || '—') },
      { t: 'Estado', v: c => c.estado_activo ? etiqueta('Activa', 'activo') : etiqueta('Deshabilitada', 'inactivo') },
      { t: '', cls: 'derecha', v: c => `<div class="acciones-celda"><button class="btn btn-chico" data-acc="editar-caja" data-id="${c.id}">Editar</button>
          <button class="btn btn-chico" data-acc="estado-caja" data-id="${c.id}">${c.estado_activo ? 'Deshabilitar' : 'Reactivar'}</button></div>` },
    ], cajas, { claseFila: c => c.estado_activo ? '' : 'inactivo' });
  };
  const campos = [{ nombre: 'codigo_caja', etiqueta: 'Código (ej. CAJA-03)', requerido: true, attrs: 'maxlength="20"' },
                  { nombre: 'descripcion', etiqueta: 'Ubicación / descripción', attrs: 'maxlength="100"' }];
  $('#f-estado').addEventListener('change', () => cargarTurnos().catch(avisoError));
  delegar(raiz, {
    'nueva-caja': () => abrirFormulario({ titulo: 'Nueva caja', campos, alGuardar: async d => { await api('POST', '/cajas', d); aviso('Caja creada.', 'exito'); await cargarCajas(); } }),
    'editar-caja': id => { const c = cajas.find(x => x.id === Number(id));
      abrirFormulario({ titulo: 'Editar caja', campos, valores: c, alGuardar: async d => { await api('PUT', `/cajas/${c.id}`, d); aviso('Caja actualizada.', 'exito'); await cargarCajas(); } }); },
    'estado-caja': async id => { const c = cajas.find(x => x.id === Number(id));
      await api('PATCH', `/cajas/${c.id}/estado`, { estado_activo: !c.estado_activo }); aviso('Estado actualizado.', 'exito'); await cargarCajas(); },
  });
  await Promise.all([cargarTurnos(), cargarCajas()]);
}

/* ================================================================== usuarios (RF-02) */
async function vistaUsuarios(raiz) {
  raiz.innerHTML = cabeceraVista('Usuarios', 'Cuentas del personal y asignación de roles. No se eliminan: se deshabilitan.',
    '<button class="btn btn-primario" data-acc="nuevo">+ Nuevo usuario</button>') + '<div class="panel"><div id="tabla"></div></div>';
  let filas = [];
  const roles = Object.entries(NOMBRES_ROL);
  const cargar = async () => {
    filas = await api('GET', '/usuarios');
    $('#tabla').innerHTML = htmlTabla([
      { t: 'Usuario', v: u => `<strong class="mono">${esc(u.username)}</strong>` },
      { t: 'Nombre', v: u => esc(u.nombre_completo) },
      { t: 'Correo', v: u => esc(u.email) },
      { t: 'Rol', v: u => esc(NOMBRES_ROL[u.rol]) },
      { t: 'Estado', v: u => (u.estado_activo ? etiqueta('Activo', 'activo') : etiqueta('Deshabilitado', 'inactivo'))
          + (u.bloqueado_hasta && new Date(u.bloqueado_hasta) > new Date() ? ' ' + etiqueta('Bloqueado', 'amarillo') : '') },
      { t: 'Alta', v: u => fechaHora(u.fecha_hora_creacion) },
      { t: '', cls: 'derecha', v: u => `<div class="acciones-celda"><button class="btn btn-chico" data-acc="editar" data-id="${u.id}">Editar</button>
          <button class="btn btn-chico" data-acc="estado" data-id="${u.id}">${u.estado_activo ? 'Deshabilitar' : 'Reactivar'}</button></div>` },
    ], filas, { claseFila: u => u.estado_activo ? '' : 'inactivo' });
  };
  const ayudaClave = 'Mínimo 8 caracteres, con letras y números.';
  delegar(raiz, {
    nuevo: () => abrirFormulario({
      titulo: 'Nuevo usuario',
      campos: [
        { nombre: 'username', etiqueta: 'Usuario (4–30, sin espacios)', requerido: true, attrs: 'maxlength="30" autocomplete="off"' },
        { nombre: 'rol', etiqueta: 'Rol', tipo: 'select', requerido: true, opciones: roles },
        { nombre: 'nombre_completo', etiqueta: 'Nombre completo', requerido: true, ancho: true, attrs: 'maxlength="100"' },
        { nombre: 'email', etiqueta: 'Correo', tipo: 'email', requerido: true, ancho: true, attrs: 'maxlength="100"' },
        { nombre: 'contrasena', etiqueta: 'Contraseña inicial', tipo: 'password', requerido: true, ancho: true, ayuda: ayudaClave, attrs: 'autocomplete="new-password"' },
      ],
      alGuardar: async d => { await api('POST', '/usuarios', d); aviso('Usuario creado.', 'exito'); await cargar(); },
    }),
    editar: id => { const u = filas.find(x => x.id === Number(id));
      abrirFormulario({
        titulo: `Editar ${u.username}`, valores: u,
        campos: [
          { nombre: 'nombre_completo', etiqueta: 'Nombre completo', requerido: true, ancho: true },
          { nombre: 'email', etiqueta: 'Correo', tipo: 'email', requerido: true },
          { nombre: 'rol', etiqueta: 'Rol', tipo: 'select', requerido: true, opciones: roles },
          { nombre: 'contrasena_nueva', etiqueta: 'Restablecer contraseña (opcional)', tipo: 'password', ancho: true, ayuda: ayudaClave + ' Cierra sus sesiones y lo desbloquea.', attrs: 'autocomplete="new-password"' },
        ],
        alGuardar: async d => { await api('PUT', `/usuarios/${u.id}`, d); aviso('Usuario actualizado.', 'exito'); await cargar(); },
      }); },
    estado: async id => { const u = filas.find(x => x.id === Number(id));
      if (!(await confirmar(u.estado_activo ? 'Deshabilitar usuario' : 'Reactivar usuario',
        u.estado_activo ? `«${esc(u.username)}» no podrá iniciar sesión y se cerrarán sus sesiones activas.` : `«${esc(u.username)}» podrá volver a iniciar sesión (también se desbloquea).`))) return;
      await api('PATCH', `/usuarios/${u.id}/estado`, { estado_activo: !u.estado_activo }); aviso('Estado actualizado.', 'exito'); await cargar(); },
  });
  await cargar();
}

/* ================================================================== auditoría (RF-14) */
async function vistaAuditoria(raiz) {
  raiz.innerHTML = cabeceraVista('Auditoría', 'Bitácora inmutable (append-only) de eventos críticos. No contiene contraseñas ni hashes.') + `
    <div class="panel"><form class="filtros" id="filtros">
      <div class="campo"><label for="acc">Acción</label><select id="acc" name="accion"><option value="">Todas</option></select></div>
      <div class="campo"><label for="res">Resultado</label><select id="res" name="resultado"><option value="">Todos</option>
        <option value="exitoso">Exitoso</option><option value="denegado">Denegado</option><option value="error">Error</option></select></div>
      <div class="campo"><label for="desde">Desde</label><input type="date" id="desde" name="desde"></div>
      <div class="campo"><label for="hasta">Hasta</label><input type="date" id="hasta" name="hasta"></div>
    </form><div id="tabla"></div>
    <div class="acciones-form"><button class="btn" data-acc="ant">← Anteriores</button><span id="pag" class="suave"></span><button class="btn" data-acc="sig">Siguientes →</button></div></div>`;
  const POR_PAGINA = 50;
  let desplazamiento = 0, total = 0, accionesCargadas = false;
  const cargar = async () => {
    const f = $('#filtros');
    const r = await api('GET', '/auditoria' + qs({ accion: f.accion.value, resultado: f.resultado.value, desde: f.desde.value,
      hasta: f.hasta.value, limite: POR_PAGINA, desplazamiento }));
    total = r.total;
    if (!accionesCargadas) {
      f.accion.insertAdjacentHTML('beforeend', r.acciones.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join(''));
      accionesCargadas = true;
    }
    const json = v => v ? `<details><summary class="suave">ver</summary><pre class="json">${esc(JSON.stringify(v, null, 1))}</pre></details>` : '';
    $('#tabla').innerHTML = htmlTabla([
      { t: 'Fecha y hora', v: a => `<span class="nowrap">${esc(new Date(a.fecha_hora_evento).toLocaleString('es-PE', { timeZone: 'America/Lima' }))}</span>` },
      { t: 'Usuario', v: a => esc(a.usuario || '—') },
      { t: 'Acción', v: a => `<strong class="mono">${esc(a.accion)}</strong>` },
      { t: 'Registro', v: a => `${esc(a.tabla_afectada)}${a.registro_afectado_id ? ' #' + a.registro_afectado_id : ''}` },
      { t: 'Resultado', v: a => etiqueta(a.estado_resultado, a.estado_resultado) },
      { t: 'Anterior', v: a => json(a.valor_anterior) },
      { t: 'Nuevo', v: a => json(a.valor_nuevo) },
      { t: 'IP', v: a => `<span class="mono">${esc(a.direccion_ip || '')}</span>` },
    ], r.registros, { vacio: 'Sin eventos.' });
    $('#pag').textContent = total ? `${desplazamiento + 1}–${Math.min(desplazamiento + POR_PAGINA, total)} de ${total}` : '';
  };
  $('#filtros').addEventListener('change', () => { desplazamiento = 0; cargar().catch(avisoError); });
  delegar(raiz, {
    ant: async () => { if (desplazamiento > 0) { desplazamiento = Math.max(0, desplazamiento - POR_PAGINA); await cargar(); } },
    sig: async () => { if (desplazamiento + POR_PAGINA < total) { desplazamiento += POR_PAGINA; await cargar(); } },
  });
  await cargar();
}

/* ================================================================== dashboard (RF-15) */
function graficoBarras(datos) {
  const W = 720, H = 220, M = { t: 10, r: 10, b: 28, l: 52 };
  const max = Math.max(1, ...datos.map(d => Number(d.total)));
  const ancho = (W - M.l - M.r) / datos.length;
  const y = v => M.t + (H - M.t - M.b) * (1 - v / max);
  const marcas = [0, .5, 1].map(f => `<line x1="${M.l}" x2="${W - M.r}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="#eef0f3"/>
    <text x="${M.l - 6}" y="${y(max * f) + 3}" text-anchor="end">${esc(fmtSoles.format(max * f))}</text>`).join('');
  const barras = datos.map((d, i) => {
    const x = M.l + i * ancho + ancho * .15, h = (H - M.b) - y(Number(d.total));
    const et = (i % Math.ceil(datos.length / 10) === 0) ? `<text x="${x + ancho * .35}" y="${H - 10}" text-anchor="middle">${esc(fecha(d.fecha).slice(0, 5))}</text>` : '';
    return `<rect class="barra" style="--i:${i}" x="${x}" y="${y(Number(d.total))}" width="${ancho * .7}" height="${Math.max(0, h)}" rx="2">
      <title>${esc(fecha(d.fecha))}: ${esc(soles(d.total))} · ${d.tickets} ticket(s)</title></rect>${et}`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Ventas por día">${marcas}${barras}</svg>`;
}

async function vistaDashboard(raiz) {
  const d = await api('GET', '/metricas/dashboard');
  const lista = (items, fn, vacio = 'Nada que mostrar.') => items.length ? `<ul class="lista-simple">${items.map(fn).join('')}</ul>` : `<div class="vacio">${vacio}</div>`;
  raiz.innerHTML = cabeceraVista('Dashboard', `Indicadores al ${fecha(d.fecha)} · ventas anuladas excluidas.`,
    '<button class="btn" data-acc="respaldo">Descargar respaldo de BD</button>') + `
    <div class="kpis">
      <div class="kpi"><span>Ventas hoy</span><strong>${soles(d.hoy.total)}</strong></div>
      <div class="kpi"><span>Tickets hoy</span><strong>${d.hoy.tickets}</strong></div>
      <div class="kpi"><span>Ticket promedio (mes)</span><strong>${soles(d.mes.ticket_promedio)}</strong></div>
      <div class="kpi"><span>Ventas del mes</span><strong>${soles(d.mes.total)}</strong></div>
      <div class="kpi"><span>Margen bruto est. (mes)</span><strong>${soles(d.mes.margen_bruto)}</strong></div>
      <div class="kpi"><span>Mermas del mes</span><strong>${soles(d.mermas_mes.costo)}</strong></div>
    </div>
    <div class="panel grafico"><div class="panel-titulo"><h2>Ventas de los últimos ${d.dias} días</h2></div>${graficoBarras(d.ventas_por_dia)}</div>
    <div class="rejilla-2" style="margin-top:1rem">
      <div class="panel"><div class="panel-titulo"><h2>Semáforo de vencimientos</h2></div>
        <div class="semaforo">
          <div class="e-verde"><strong>${d.semaforo.verde}</strong>Vigentes</div>
          <div class="e-amarillo"><strong>${d.semaforo.amarillo}</strong>Por vencer</div>
          <div class="e-rojo"><strong>${d.semaforo.rojo}</strong>Vencidos</div></div>
        <h3 style="margin:1rem 0 .4rem">Lotes que requieren atención</h3>
        ${lista(d.lotes_por_vencer, l => `<li><span>${esc(l.producto)} · <span class="mono">${esc(l.codigo_lote)}</span> (${l.stock_actual} u.)</span>
          ${etiqueta(l.dias_para_vencer > 0 ? `vence en ${l.dias_para_vencer} d` : 'Vencido', l.semaforo)}</li>`, 'Ningún lote por vencer en 30 días.')}
      </div>
      <div class="panel"><div class="panel-titulo"><h2>Más vendidos (${d.dias} días)</h2></div>
        ${lista(d.top_productos, p => `<li><span>${esc(p.producto)}</span><span>${p.unidades} u. · ${soles(p.importe)}</span></li>`)}</div>
      <div class="panel"><div class="panel-titulo"><h2>Bajo stock mínimo</h2></div>
        ${lista(d.bajo_minimo, p => `<li><span>${esc(p.producto)}</span>${etiqueta(`${p.stock} / mín. ${p.stock_minimo}`, p.stock ? 'critico' : 'agotado')}</li>`, 'Todo el catálogo está sobre su mínimo.')}</div>
      <div class="panel"><div class="panel-titulo"><h2>Productos estancados</h2></div>
        <p class="suave" style="margin-top:0">Con stock pero sin ventas en ${d.dias} días.</p>
        ${lista(d.estancados, p => `<li><span>${esc(p.producto)}</span><span>${p.stock} u.</span></li>`)}</div>
      <div class="panel"><div class="panel-titulo"><h2>Descuadres de caja</h2></div>
        ${lista(d.descuadres, t => `<li><span>Turno #${t.turno_id} · ${esc(t.cajero)} · ${fechaHora(t.fecha_hora_cierre)}</span>
          ${etiqueta(soles(t.diferencia), Number(t.diferencia) < 0 ? 'rojo' : 'amarillo')}</li>`, 'Sin descuadres en el periodo.')}</div>
      <div class="panel"><div class="panel-titulo"><h2>Anulaciones posteriores al cierre</h2></div>
        <p class="suave" style="margin-top:0">Requieren conciliación manual (RN-12.5).</p>
        ${lista(d.anulaciones_post_cierre, a => `<li><span class="mono">${esc(a.numero_ticket)}</span><span>${soles(a.monto_total)} · ${fechaHora(a.fecha_hora_anulacion)}</span></li>`, 'Ninguna.')}</div>
    </div>`;
  Movimiento.contar(raiz, '.kpi strong, .semaforo strong');
  delegar(raiz, {
    respaldo: async (_, b) => {
      b.disabled = true;
      try {
        const resp = await api('POST', '/respaldos', undefined, { archivo: true });
        const nombre = (resp.headers.get('content-disposition') || '').match(/filename="?([^"]+)"?/)?.[1] || 'trackstore.sql';
        const url = URL.createObjectURL(await resp.blob());
        const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
        a.click(); URL.revokeObjectURL(url);
        aviso('Respaldo generado: ' + nombre, 'exito');
      } finally { b.disabled = false; }
    },
  });
}

/* ================================================================== perfil */
async function vistaPerfil(raiz) {
  const u = TS.usuario;
  raiz.innerHTML = cabeceraVista('Mi perfil') + `
    <div class="panel" style="max-width:520px">
      <p><strong>${esc(u.nombre_completo)}</strong><br><span class="suave">${esc(u.username)} · ${esc(u.email)} · ${esc(NOMBRES_ROL[u.rol])}</span></p>
      <h2 style="margin:1rem 0 .6rem">Cambiar contraseña</h2>
      <form id="form-clave" novalidate><div class="error-form" hidden></div>
        ${htmlCampo({ nombre: 'contrasena_actual', etiqueta: 'Contraseña actual', tipo: 'password', requerido: true, attrs: 'autocomplete="current-password"' })}
        ${htmlCampo({ nombre: 'contrasena_nueva', etiqueta: 'Nueva contraseña', tipo: 'password', requerido: true, ayuda: 'Mínimo 8 caracteres, con letras y números.', attrs: 'autocomplete="new-password"' })}
        ${htmlCampo({ nombre: 'repetir', etiqueta: 'Repetir nueva contraseña', tipo: 'password', requerido: true, attrs: 'autocomplete="new-password"' })}
        <button class="btn btn-primario">Actualizar contraseña</button></form></div>`;
  $('#form-clave').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, err = $('.error-form', f);
    err.hidden = true;
    if (f.contrasena_nueva.value !== f.repetir.value) { err.textContent = 'Las contraseñas nuevas no coinciden.'; err.hidden = false; return; }
    try {
      await api('PUT', '/perfil/contrasena', { contrasena_actual: f.contrasena_actual.value, contrasena_nueva: f.contrasena_nueva.value });
      f.reset(); aviso('Contraseña actualizada.', 'exito');
    } catch (x) { if (x.estado !== 401) { err.textContent = x.message; err.hidden = false; } }
  });
}
