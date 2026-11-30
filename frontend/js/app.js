/* TrackStore — inicio de sesión, menú por rol y enrutador. */
'use strict';

const VISTAS = {
  pos:        { titulo: 'Punto de venta', icono: '🛒', roles: ['administrador', 'cajero'], fn: vistaPOS },
  ventas:     { titulo: 'Ventas',         icono: '🧾', roles: ['administrador', 'cajero'], fn: vistaVentas },
  clientes:   { titulo: 'Clientes',       icono: '👤', roles: ['administrador', 'cajero'], fn: vistaClientes },
  productos:  { titulo: 'Productos',      icono: '📦', roles: ['administrador', 'almacenero', 'cajero'], fn: vistaProductos },
  lotes:      { titulo: 'Lotes y vencimientos', icono: '🏷️', roles: ['administrador', 'almacenero'], fn: vistaLotes },
  categorias: { titulo: 'Categorías',     icono: '🗂️', roles: ['administrador', 'almacenero'], fn: vistaCategorias },
  mermas:     { titulo: 'Mermas',         icono: '⚠️', roles: ['administrador'], fn: vistaMermas },
  dashboard:  { titulo: 'Dashboard',      icono: '📊', roles: ['administrador'], fn: vistaDashboard },
  caja:       { titulo: 'Caja y arqueos', icono: '💵', roles: ['administrador'], fn: vistaCaja },
  usuarios:   { titulo: 'Usuarios',       icono: '🔐', roles: ['administrador'], fn: vistaUsuarios },
  auditoria:  { titulo: 'Auditoría',      icono: '📜', roles: ['administrador'], fn: vistaAuditoria },
  perfil:     { titulo: 'Mi perfil',      icono: '⚙️', roles: ['administrador', 'almacenero', 'cajero'], fn: vistaPerfil },
};
const INICIO_POR_ROL = { administrador: 'dashboard', almacenero: 'lotes', cajero: 'pos' };

function mostrarLogin(mensaje = '') {
  TS.limpiezaVista.forEach(fn => fn()); TS.limpiezaVista = [];
  $('#app').innerHTML = `
    <main class="pantalla-login">
      <form class="tarjeta-login" id="form-login" novalidate>
        <div class="marca"><div class="marca-logo">TS</div><div><h1>TrackStore</h1><small>Inventario · Lotes FEFO · Punto de venta</small></div></div>
        <div class="error-form" ${mensaje ? '' : 'hidden'}>${esc(mensaje)}</div>
        <div class="campo"><label for="l-usuario">Usuario o correo</label><input id="l-usuario" name="usuario" autocomplete="username" required autofocus></div>
        <div class="campo"><label for="l-clave">Contraseña</label><input id="l-clave" name="contrasena" type="password" autocomplete="current-password" required></div>
        <button class="btn btn-primario btn-grande btn-bloque">Ingresar</button>
      </form>
    </main>`;
  const f = $('#form-login');
  setTimeout(() => f.usuario.focus(), 30);
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('.error-form', f);
    err.hidden = true;
    const boton = $('button', f);
    boton.disabled = true;
    try {
      TS.usuario = await api('POST', '/sesion/iniciar', { usuario: f.usuario.value.trim(), contrasena: f.contrasena.value }, { sinRedireccion: true });
      TS.ultimaActividad = Date.now();
      montarLayout();
      const destino = location.hash.slice(2);
      irA(VISTAS[destino] && tieneRol(...VISTAS[destino].roles) ? destino : INICIO_POR_ROL[TS.usuario.rol], true);
    } catch (x) {
      err.textContent = x.message; err.hidden = false; f.contrasena.value = ''; f.contrasena.focus();
    } finally { boton.disabled = false; }
  });
}

function montarLayout() {
  const u = TS.usuario;
  const menu = Object.entries(VISTAS).filter(([, v]) => tieneRol(...v.roles))
    .map(([k, v]) => `<li><a href="#/${k}" data-vista="${k}"><span class="icono">${v.icono}</span>${esc(v.titulo)}</a></li>`).join('');
  $('#app').innerHTML = `
    <div class="layout">
      <nav class="lateral" aria-label="Menú principal">
        <div class="marca"><div class="marca-logo">TS</div><div><strong>TrackStore</strong><small>${esc(NOMBRES_ROL[u.rol])}</small></div></div>
        <ul class="menu">${menu}</ul>
        <div class="lateral-pie"><strong>${esc(u.nombre_completo)}</strong>${esc(u.username)}
          <button class="btn btn-chico" id="btn-salir">Cerrar sesión</button></div>
      </nav>
      <main class="contenido" id="contenido"></main>
    </div>`;
  $('#btn-salir').addEventListener('click', async () => {
    try { await api('POST', '/sesion/cerrar', undefined, { sinRedireccion: true }); } catch { /* ya cerrada */ }
    TS.usuario = null;
    history.replaceState(null, '', '#/');
    mostrarLogin('Sesión cerrada.');
  });
}

async function irA(vista, forzar = false) {
  if (!TS.usuario) return;
  if (!VISTAS[vista] || !tieneRol(...VISTAS[vista].roles)) vista = INICIO_POR_ROL[TS.usuario.rol];
  const hash = '#/' + vista;
  if (location.hash !== hash) { history.pushState(null, '', hash); }
  else if (!forzar && $('#contenido') && $('#contenido').dataset.vista === vista) return;
  TS.limpiezaVista.forEach(fn => fn()); TS.limpiezaVista = [];
  cerrarModal();
  const contenido = $('#contenido');
  contenido.dataset.vista = vista;
  $$('.menu a').forEach(a => a.classList.toggle('activo', a.dataset.vista === vista));
  document.title = `${VISTAS[vista].titulo} — TrackStore`;
  const raiz = document.createElement('div');          // contenedor nuevo: sin escuchas residuales
  contenido.replaceChildren(raiz);
  raiz.innerHTML = '<div class="vacio">Cargando…</div>';
  try {
    await VISTAS[vista].fn(raiz);
  } catch (e) {
    if (!(e instanceof ErrorApi && e.estado === 401)) {
      raiz.innerHTML = `<div class="panel error-form">${esc(e.message)}</div>`;
    }
  }
}

window.addEventListener('popstate', () => { if (TS.usuario) irA(location.hash.slice(2) || '', true); });
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-vista]');
  if (a) { e.preventDefault(); irA(a.dataset.vista); }
});

(async function iniciar() {
  try {
    TS.usuario = await api('GET', '/sesion/yo', undefined, { sinRedireccion: true });
    montarLayout();
    irA(location.hash.slice(2) || INICIO_POR_ROL[TS.usuario.rol], true);
  } catch {
    mostrarLogin();
  }
})();
