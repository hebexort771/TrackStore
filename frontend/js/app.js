/* TrackStore — inicio de sesión, menú por rol y enrutador. */
'use strict';

const ICONOS = {
  pos: '<path d="M3 4h2l2.2 10.2a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.1L21 8H6.2"/><circle cx="9.5" cy="19.5" r="1.3"/><circle cx="17" cy="19.5" r="1.3"/>',
  ventas: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  clientes: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/>',
  productos: '<path d="M12 3 4 7v10l8 4 8-4V7z"/><path d="m4 7 8 4 8-4M12 11v10"/>',
  lotes: '<path d="M3 12V5a2 2 0 0 1 2-2h7l9 9-9 9z"/><circle cx="8" cy="8" r="1.5"/>',
  categorias: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  mermas: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  dashboard: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  caja: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 9.5v5M17.5 9.5v5"/>',
  usuarios: '<path d="M12 3 5 6v5c0 4.4 3 8.2 7 9.5 4-1.3 7-5.1 7-9.5V6z"/><path d="m9 12 2 2 4-4"/>',
  auditoria: '<path d="M8 4h8v3H8z"/><path d="M8 5.5H6a1.5 1.5 0 0 0-1.5 1.5v12.5A1.5 1.5 0 0 0 6 21h12a1.5 1.5 0 0 0 1.5-1.5V7A1.5 1.5 0 0 0 18 5.5h-2"/><path d="M8.5 12h7M8.5 16h5"/>',
  perfil: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
};
function icono(nombre, clase = 'icono') {
  return `<svg class="${clase}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS[nombre]}</svg>`;
}
const LOGO = `<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" rx="10" fill="#15504B"/>
  <rect x="10" y="11" width="12" height="4.2" rx="2.1" fill="#D9AE58"/>
  <rect x="10" y="18" width="20" height="4.2" rx="2.1" fill="#E8F0EE"/>
  <rect x="10" y="25" width="16" height="4.2" rx="2.1" fill="#E8F0EE" opacity=".6"/></svg>`;

const VISTAS = {
  pos:        { titulo: 'Punto de venta', grupo: 'Operación', roles: ['administrador', 'cajero'], fn: vistaPOS },
  ventas:     { titulo: 'Ventas',         grupo: 'Operación', roles: ['administrador', 'cajero'], fn: vistaVentas },
  clientes:   { titulo: 'Clientes',       grupo: 'Operación', roles: ['administrador', 'cajero'], fn: vistaClientes },
  productos:  { titulo: 'Productos',      grupo: 'Inventario', roles: ['administrador', 'almacenero', 'cajero'], fn: vistaProductos },
  lotes:      { titulo: 'Lotes y vencimientos', grupo: 'Inventario', roles: ['administrador', 'almacenero'], fn: vistaLotes },
  categorias: { titulo: 'Categorías',     grupo: 'Inventario', roles: ['administrador', 'almacenero'], fn: vistaCategorias },
  mermas:     { titulo: 'Mermas',         grupo: 'Inventario', roles: ['administrador'], fn: vistaMermas },
  dashboard:  { titulo: 'Dashboard',      grupo: 'Gestión', roles: ['administrador'], fn: vistaDashboard },
  caja:       { titulo: 'Caja y arqueos', grupo: 'Gestión', roles: ['administrador'], fn: vistaCaja },
  usuarios:   { titulo: 'Usuarios',       grupo: 'Gestión', roles: ['administrador'], fn: vistaUsuarios },
  auditoria:  { titulo: 'Auditoría',      grupo: 'Gestión', roles: ['administrador'], fn: vistaAuditoria },
  perfil:     { titulo: 'Mi perfil',      grupo: 'Cuenta', roles: ['administrador', 'almacenero', 'cajero'], fn: vistaPerfil },
};
const INICIO_POR_ROL = { administrador: 'dashboard', almacenero: 'lotes', cajero: 'pos' };

let escenaActual = null;
function mostrarLogin(mensaje = '', { cerrando = false } = {}) {
  TS.limpiezaVista.forEach(fn => fn()); TS.limpiezaVista = [];
  $('#avisos').replaceChildren();
  document.title = 'TrackStore — Inventario, Lotes y Punto de Venta';
  const escena = Escena.montar($('#app'), { mensaje, cerrando });
  escenaActual = escena;
  TS.limpiezaVista.push(() => { escena.limpiar(); if (escenaActual === escena) escenaActual = null; });
  const f = $('#form-login');
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('.error-form', f);
    const boton = $('button', f);
    if (!f.usuario.value.trim() || !f.contrasena.value) {
      escena.sacudir(); (f.usuario.value.trim() ? f.contrasena : f.usuario).focus(); return;
    }
    err.hidden = true;
    boton.disabled = true;
    try {
      TS.usuario = await api('POST', '/sesion/iniciar', { usuario: f.usuario.value.trim(), contrasena: f.contrasena.value }, { sinRedireccion: true });
      TS.ultimaActividad = Date.now();
      await escena.entrar();
      montarLayout({ entrada: true });
      const destino = location.hash.slice(2);
      irA(VISTAS[destino] && tieneRol(...VISTAS[destino].roles) ? destino : INICIO_POR_ROL[TS.usuario.rol], true);
    } catch (x) {
      err.textContent = x.message; err.hidden = false; f.contrasena.value = ''; f.contrasena.focus();
      escena.sacudir();
    } finally { boton.disabled = false; }
  });
}

function montarLayout({ entrada = false } = {}) {
  const u = TS.usuario;
  let grupoActual = '';
  const menu = Object.entries(VISTAS).filter(([, v]) => tieneRol(...v.roles)).map(([k, v]) => {
    const cab = v.grupo !== grupoActual ? `<li class="grupo">${esc(v.grupo)}</li>` : '';
    grupoActual = v.grupo;
    return `${cab}<li><a href="#/${k}" data-vista="${k}">${icono(k)}${esc(v.titulo)}</a></li>`;
  }).join('');
  const iniciales = u.nombre_completo.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  $('#app').innerHTML = `
    <div class="layout${entrada ? ' layout-entrada' : ''}">
      <nav class="lateral" aria-label="Menú principal">
        <div class="marca"><div class="marca-logo">${LOGO}</div><div><span class="marca-nombre">TrackStore</span><small>${esc(NOMBRES_ROL[u.rol])}</small></div></div>
        <ul class="menu">${menu}<li class="menu-indicador" aria-hidden="true"></li></ul>
        <div class="lateral-pie">
          <div class="usuario"><span class="avatar">${esc(iniciales)}</span><div><strong>${esc(u.nombre_completo)}</strong>${esc(u.username)}</div></div>
          <button class="btn btn-chico" id="btn-salir">Cerrar sesión</button></div>
      </nav>
      <main class="contenido" id="contenido"></main>
    </div>`;
  $('#btn-salir').addEventListener('click', async () => {
    try { await api('POST', '/sesion/cerrar', undefined, { sinRedireccion: true }); } catch { /* ya cerrada */ }
    TS.usuario = null;
    history.replaceState(null, '', '#/');
    mostrarLogin('', { cerrando: true });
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
  Movimiento.moverIndicador();
  document.title = `${VISTAS[vista].titulo} — TrackStore`;
  const raiz = document.createElement('div');          // contenedor nuevo: sin escuchas residuales
  contenido.replaceChildren(raiz);
  raiz.innerHTML = '<div class="vacio">Cargando…</div>';
  try {
    await Movimiento.revelarVista(raiz, VISTAS[vista].fn(raiz));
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
  // Sin la marca de sesión no se consulta al servidor: evita un 401 innecesario en la consola (DEF-04)
  if (!document.cookie.split('; ').includes('trackstore_activa=1')) { mostrarLogin(); return; }
  try {
    TS.usuario = await api('GET', '/sesion/yo', undefined, { sinRedireccion: true });
    montarLayout();
    irA(location.hash.slice(2) || INICIO_POR_ROL[TS.usuario.rol], true);
  } catch {
    document.cookie = 'trackstore_activa=; Max-Age=0; path=/';
    mostrarLogin();
  }
})();
