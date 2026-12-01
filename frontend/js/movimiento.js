/* TrackStore — movimiento: transiciones que responden a lo que hace el usuario.
   Regla: solo se anima transform y opacity, nada bloquea la operación (el cajero puede seguir
   escaneando mientras algo se mueve) y todo se desactiva con "reducir movimiento". */
'use strict';

const Movimiento = (() => {
  const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Indicador del menú: una sola pieza que se desliza hasta la opción activa. */
  function moverIndicador(instantaneo = false) {
    const ind = $('.menu-indicador');
    const activo = $('.menu a.activo');
    if (!ind) return;
    if (!activo) { ind.style.opacity = '0'; return; }
    if (!ind.dataset.colocado) { instantaneo = true; ind.dataset.colocado = '1'; }
    if (instantaneo || reducido()) ind.classList.add('sin-transicion');
    ind.style.opacity = '1';
    ind.style.width = activo.offsetWidth + 'px';
    ind.style.height = activo.offsetHeight + 'px';
    ind.style.transform = `translate(${activo.offsetLeft}px, ${activo.offsetTop}px)`;
    if (instantaneo || reducido()) { void ind.offsetWidth; ind.classList.remove('sin-transicion'); }
  }
  window.addEventListener('resize', () => moverIndicador(true));

  /* Entrada de una vista: aparece cuando ya tiene su contenido (o a los 250 ms si tarda). */
  function revelarVista(raiz, promesa) {
    if (reducido()) return promesa;
    raiz.classList.add('vista');
    const mostrar = () => raiz.classList.add('vista-lista');
    const espera = setTimeout(mostrar, 250);
    return Promise.resolve(promesa).finally(() => { clearTimeout(espera); requestAnimationFrame(mostrar); });
  }

  /* Montos que ruedan hasta su nuevo valor (total del POS, KPIs). */
  function animarMonto(el, centimos, { formato = c => soles(deCentimos(c)), duracion = 420 } = {}) {
    const desde = Number(el.dataset.valor ?? centimos);
    el.dataset.valor = centimos;
    if (reducido() || desde === centimos) { el.textContent = formato(centimos); return; }
    el.classList.remove('sube', 'baja'); void el.offsetWidth;
    el.classList.add(centimos > desde ? 'sube' : 'baja');
    const inicio = performance.now();
    cancelAnimationFrame(Number(el.dataset.raf || 0));
    const paso = ahora => {
      const t = Math.min(1, (ahora - inicio) / duracion);
      const e = 1 - Math.pow(1 - t, 4);
      el.textContent = formato(Math.round(desde + (centimos - desde) * e));
      if (t < 1) el.dataset.raf = requestAnimationFrame(paso);
    };
    el.dataset.raf = requestAnimationFrame(paso);
  }

  /* Cuenta desde cero los números de un contenedor (KPIs del dashboard). */
  function contar(raiz, selector) {
    $$(selector, raiz).forEach((el, i) => {
      const texto = el.textContent.trim();
      const esSoles = texto.startsWith('S/');
      const n = Number(texto.replace(/[^\d.,-]/g, '').replace(/,/g, ''));
      if (!Number.isFinite(n)) return;
      const c = esSoles ? Math.round(n * 100) : n;
      el.dataset.valor = 0;
      el.textContent = esSoles ? soles(0) : '0';
      setTimeout(() => animarMonto(el, c, {
        formato: esSoles ? undefined : v => String(Math.round(v)), duracion: 900,
      }), 60 + i * 45);
    });
  }

  /* Salida de un modal: se anima una copia sin ids mientras el modal real ya quedó libre. */
  function salidaModal(capa) {
    if (reducido()) return;
    const copia = capa.cloneNode(true);
    copia.removeAttribute('id');
    copia.hidden = false;
    copia.inert = true;
    $$('[id]', copia).forEach(n => n.removeAttribute('id'));
    copia.classList.add('fantasma');
    document.body.appendChild(copia);
    const quitar = () => copia.remove();
    copia.addEventListener('animationend', e => { if (e.target === copia) quitar(); });
    setTimeout(quitar, 400);
  }

  /* Salida de un aviso. */
  function retirarAviso(el) {
    if (reducido()) { el.remove(); return; }
    el.classList.add('saliendo');
    setTimeout(() => el.remove(), 260);
  }

  return { moverIndicador, revelarVista, animarMonto, contar, salidaModal, retirarAviso, reducido };
})();
