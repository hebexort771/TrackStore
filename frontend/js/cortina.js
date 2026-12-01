/* TrackStore — escena de inicio de sesión: la cortina metálica de la bodega.
   La tienda empieza cerrada y a oscuras. El usuario sube la cortina (arrastrando, con un clic en la
   manija o con cualquier tecla), los fluorescentes se encienden y aparece el formulario.
   Toda la animación es transform/opacity; con "reducir movimiento" la tienda se muestra ya abierta. */
'use strict';

const Escena = (() => {
  const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------------------- texturas generadas */
  let urlGrano = null;
  function grano() {
    if (urlGrano) return urlGrano;
    const lado = 180;
    const c = document.createElement('canvas');
    c.width = c.height = lado;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(lado, lado);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 120 + Math.random() * 30;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.random() * 34;
    }
    ctx.putImageData(img, 0, 0);
    urlGrano = c.toDataURL('image/png');
    return urlGrano;
  }

  // Generador pseudoaleatorio con semilla: la estantería se ve igual en cada visita.
  function azar(semilla) {
    return () => {
      semilla |= 0; semilla = semilla + 0x6D2B79F5 | 0;
      let t = Math.imul(semilla ^ semilla >>> 15, 1 | semilla);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* Estantería de bodega dibujada en SVG: latas, botellas, cajas y bolsas en "frentes"
     (varias unidades iguales seguidas), como se acomoda la mercadería de verdad. */
  let svgEstantes = null;
  function estanteria() {
    if (svgEstantes) return svgEstantes;
    const r = azar(20261130);
    const W = 1600, H = 900;
    const tonos = [
      ['#9C3B2E', '#E9DCC4'], ['#C9A23A', '#3A2A12'], ['#2F5D7C', '#E8EEF0'], ['#2E5E4E', '#D8C79A'],
      ['#B8642E', '#F3E6CF'], ['#D9D2C3', '#7A3B2A'], ['#5B3A5E', '#E4D3B5'], ['#7C8B3A', '#F0EAD2'],
      ['#A8271F', '#F6E7C8'], ['#E3C77A', '#1F4A3F'], ['#3D4B6B', '#F0C75E'], ['#EDE6D8', '#2F5D7C'],
    ];
    const baldas = [212, 424, 636, 848];
    let partes = '', cenefas = '';
    const sombraBase = (x, base, w) => `<ellipse cx="${x + w / 2}" cy="${base}" rx="${w * .55}" ry="3.5" fill="#000" opacity=".35"/>`;
    const producto = (tipo, x, base, w, h, [c1, c2]) => {
      const y = base - h;
      if (tipo === 'lata') {
        return `<g>${sombraBase(x, base, w)}<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${c1}"/>
          <rect x="${x}" y="${y + h * .32}" width="${w}" height="${h * .36}" fill="${c2}" opacity=".92"/>
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="url(#cil)"/>
          <rect x="${x + 1}" y="${y}" width="${w - 2}" height="3" rx="1.5" fill="#E8ECEA" opacity=".8"/></g>`;
      }
      if (tipo === 'botella') {
        const cuello = w * .34, hc = h * .3;
        const d = `M${x + (w - cuello) / 2} ${y} h${cuello} v${hc * .55} q${(w - cuello) / 2} ${hc * .2} ${(w - cuello) / 2} ${hc * .5} V${base - 3} q0 3 -3 3 H${x + 3} q-3 0 -3 -3 V${y + hc * 1.05} q0 -${hc * .3} ${(w - cuello) / 2} -${hc * .5} z`;
        return `<g>${sombraBase(x, base, w)}<path d="${d}" fill="${c1}" opacity=".95"/>
          <rect x="${x + (w - cuello) / 2 - 1}" y="${y - 6}" width="${cuello + 2}" height="7" rx="1.5" fill="${c2}"/>
          <rect x="${x + 1}" y="${y + h * .5}" width="${w - 2}" height="${h * .24}" fill="${c2}" opacity=".9"/>
          <path d="${d}" fill="url(#cil)"/>
          <rect x="${x + w * .2}" y="${y + hc * 1.1}" width="${w * .09}" height="${h * .5}" rx="2" fill="#fff" opacity=".35"/></g>`;
      }
      if (tipo === 'caja') {
        return `<g>${sombraBase(x, base, w)}<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${c1}"/>
          <rect x="${x}" y="${y + h * .58}" width="${w}" height="${h * .16}" fill="${c2}" opacity=".88"/>
          <rect x="${x + w * .12}" y="${y + h * .14}" width="${w * .5}" height="${h * .12}" rx="2" fill="${c2}" opacity=".75"/>
          <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="url(#caja)"/></g>`;
      }
      const d = `M${x + 4} ${base} q-4 0 -4 -6 V${y + 14} q0 -10 ${w * .2} -14 h${w * .6} q${w * .2} 4 ${w * .2} 14 V${base - 6} q0 6 -4 6 z`;
      return `<g>${sombraBase(x, base, w)}<path d="${d}" fill="${c1}"/>
        <ellipse cx="${x + w / 2}" cy="${y + h * .55}" rx="${w * .3}" ry="${h * .16}" fill="${c2}" opacity=".88"/>
        <path d="${d}" fill="url(#cil)" opacity=".8"/></g>`;
    };
    baldas.forEach(base => {
      let x = 30 + r() * 20;
      while (x < W - 40) {
        const tipo = ['lata', 'lata', 'botella', 'caja', 'bolsa'][Math.floor(r() * 5)];
        const tono = tonos[Math.floor(r() * tonos.length)];
        const medidas = {
          lata: [34 + r() * 14, 46 + r() * 20], botella: [26 + r() * 10, 104 + r() * 40],
          caja: [58 + r() * 40, 70 + r() * 60], bolsa: [60 + r() * 26, 78 + r() * 34],
        }[tipo];
        const [w, h] = [Math.round(medidas[0]), Math.round(Math.min(medidas[1], 176))];
        const frentes = 2 + Math.floor(r() * (tipo === 'caja' ? 2 : 4));
        const x0 = x;
        for (let i = 0; i < frentes && x < W - 40; i++) {
          partes += producto(tipo, x, base, w, h, tono);
          x += w + 3;
        }
        // etiqueta de precio en la cenefa, centrada bajo cada grupo de productos
        const cx = (x0 + x) / 2;
        cenefas += `<g><rect x="${cx - 22}" y="${base + 7}" width="44" height="16" rx="1.5" fill="${r() < .3 ? '#F2D46E' : '#FBFAF5'}"/>
          <rect x="${cx - 16}" y="${base + 11}" width="${14 + r() * 12}" height="2.5" fill="#3A3A36" opacity=".55"/>
          <rect x="${cx - 16}" y="${base + 16.5}" width="20" height="3.5" fill="#1F1F1C" opacity=".75"/></g>`;
        x += 10 + r() * 16;
      }
      cenefas += `<rect x="0" y="${base}" width="${W}" height="6" fill="#B9BDB8"/>
        <rect x="0" y="${base}" width="${W}" height="1.5" fill="#F2F4F1" opacity=".8"/>
        <rect x="0" y="${base + 6}" width="${W}" height="20" fill="#E7E5DE"/>
        <rect x="0" y="${base + 26}" width="${W}" height="9" fill="#000" opacity=".3"/>`;
    });
    // los parantes de la góndola
    let parantes = '';
    for (let x = 0; x <= W; x += 400) parantes += `<rect x="${x - 6}" y="0" width="12" height="${H}" fill="#9EA39F"/><rect x="${x - 6}" y="0" width="3" height="${H}" fill="#E0E3DF" opacity=".6"/>`;
    // las cenefas van después de los productos para que las etiquetas queden delante
    partes = `<rect x="0" y="0" width="${W}" height="${H}" fill="#857F72"/>` + parantes + partes + cenefas;
    svgEstantes = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="cil" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#000" stop-opacity=".42"/><stop offset=".28" stop-color="#fff" stop-opacity=".22"/>
          <stop offset=".42" stop-color="#fff" stop-opacity=".05"/><stop offset=".8" stop-color="#000" stop-opacity=".12"/>
          <stop offset="1" stop-color="#000" stop-opacity=".48"/></linearGradient>
        <linearGradient id="caja" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/>
          <stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient>
        <linearGradient id="est-luz" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#FFF6E2" stop-opacity=".26"/><stop offset=".5" stop-color="#FFF6E2" stop-opacity="0"/>
          <stop offset="1" stop-color="#000" stop-opacity=".38"/></linearGradient>
        <radialGradient id="est-vineta" cx=".5" cy=".36" r=".78">
          <stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
      </defs>
      ${partes}
      <rect width="${W}" height="${H}" fill="url(#est-luz)"/><rect width="${W}" height="${H}" fill="url(#est-vineta)"/></svg>`;
    return svgEstantes;
  }

  /* ---------------------------------------------------------------- polvo en la luz */
  function polvo(canvas, escena) {
    const ctx = canvas.getContext('2d');
    let ancho = 0, alto = 0, raf = 0, vivo = true;
    const motas = Array.from({ length: 46 }, () => ({
      x: Math.random(), y: Math.random(), r: .5 + Math.random() * 1.5,
      vx: (Math.random() - .5) * .006, vy: (Math.random() - .3) * .004, f: Math.random() * 6.28,
    }));
    const medir = () => {
      const d = Math.min(devicePixelRatio || 1, 2);
      ancho = canvas.clientWidth; alto = canvas.clientHeight;
      canvas.width = ancho * d; canvas.height = alto * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(canvas);
    let previo = performance.now();
    const cuadro = ahora => {
      if (!vivo) return;
      const dt = Math.min(.05, (ahora - previo) / 1000); previo = ahora;
      const luz = Number(escena.style.getPropertyValue('--luz')) || 0;
      ctx.clearRect(0, 0, ancho, alto);
      if (luz > .02) {
        for (const m of motas) {
          m.f += dt * .7;
          m.x += (m.vx + Math.sin(m.f) * .002) * dt; m.y += (m.vy + Math.cos(m.f * .8) * .0015) * dt;
          if (m.x < -.02) m.x = 1.02; if (m.x > 1.02) m.x = -.02;
          if (m.y < -.02) m.y = 1.02; if (m.y > 1.02) m.y = -.02;
          // más visibles bajo los tubos (parte alta) que cerca del piso
          const a = luz * (.12 + .5 * Math.max(0, 1 - m.y * 1.1)) * (.6 + .4 * Math.sin(m.f * 1.7));
          const g = ctx.createRadialGradient(m.x * ancho, m.y * alto, 0, m.x * ancho, m.y * alto, m.r * 2.4);
          g.addColorStop(0, `rgba(255,244,220,${a})`); g.addColorStop(1, 'rgba(255,244,220,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(m.x * ancho, m.y * alto, m.r * 2.4, 0, 6.283); ctx.fill();
        }
      }
      raf = requestAnimationFrame(cuadro);
    };
    raf = requestAnimationFrame(cuadro);
    return () => { vivo = false; cancelAnimationFrame(raf); ro.disconnect(); };
  }

  /* ---------------------------------------------------------------- fluorescentes */
  // Cada tubo arranca con su propio parpadeo, como un fluorescente real al encenderse.
  const PARPADEO = [
    { retraso: 0, pasos: [[0, 1], [55, 0], [130, .8], [175, 0], [400, 1]] },
    { retraso: 170, pasos: [[0, .9], [45, 0], [240, 1], [280, .1], [340, 1]] },
    { retraso: 390, pasos: [[0, .5], [70, 0], [250, 1], [295, .25], [350, 1]] },
  ];

  /* ---------------------------------------------------------------- montaje */
  function saludo() {
    const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Lima', hour: 'numeric', hour12: false }).format(new Date()));
    return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
  }

  function html(mensaje) {
    return `
    <main class="escena" data-estado="cerrada">
      <header class="letrero">
        <div class="marca"><div class="marca-logo">${LOGO}</div><span class="marca-nombre">TrackStore</span></div>
      </header>
      <div class="vano">
        <div class="interior">
          <div class="estantes">${estanteria()}</div>
          <div class="tubos" aria-hidden="true"><i></i><i></i><i></i></div>
          <div class="haces" aria-hidden="true"></div>
          <div class="oscuridad" aria-hidden="true"></div>
          <canvas class="polvo" aria-hidden="true"></canvas>
          <section class="panel-login" inert>
            <form class="tarjeta-login" id="form-login" novalidate>
              <h1>${saludo()}</h1>
              <p>Ingresa con tu usuario del negocio.</p>
              <div class="error-form" ${mensaje ? '' : 'hidden'}>${esc(mensaje)}</div>
              <div class="campo"><label for="l-usuario">Usuario o correo</label><input id="l-usuario" name="usuario" autocomplete="username" required></div>
              <div class="campo"><label for="l-clave">Contraseña</label><input id="l-clave" name="contrasena" type="password" autocomplete="current-password" required></div>
              <button class="btn btn-primario btn-grande btn-bloque">Ingresar</button>
            </form>
          </section>
        </div>
        <div class="cortina">
          <div class="cortina-metal"></div>
          <div class="cortina-zocalo">
            <button type="button" class="manija" aria-label="Subir la cortina para abrir la tienda"><span></span></button>
          </div>
        </div>
        <div class="tambor" aria-hidden="true"></div>
      </div>
      <div class="vereda">
        <p class="indicacion"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 14 6-6 6 6"/></svg>
          <span>${mensaje ? esc(mensaje) + ' ' : ''}Sube la cortina para abrir la tienda</span></p>
      </div>
    </main>`;
  }

  /* Monta la escena en #app. opciones.cerrando: la tienda aparece abierta y la cortina baja
     (al cerrar sesión). Devuelve una función de limpieza. */
  function montar(contenedor, { mensaje = '', cerrando = false } = {}) {
    contenedor.innerHTML = html(mensaje);
    const escena = $('.escena', contenedor);
    const vano = $('.vano', escena);
    const cortina = $('.cortina', escena);
    const panel = $('.panel-login', escena);
    const tubos = $$('.tubos i', escena);
    const indicacion = $('.indicacion', escena);
    escena.style.setProperty('--grano', `url(${grano()})`);

    let p = 0, v = 0;                 // posición (0 cerrada, 1 abierta) y velocidad en alturas/s
    let modo = 'quieta';              // quieta | arrastre | resorte | caida
    let objetivo = 0, raf = 0, previo = 0;
    let lucesEncendidas = false, panelVisible = false, inicioLuces = 0, permitePanel = !cerrando;
    const timers = [];
    const estadoTubos = [0, 0, 0];

    const pintarLuz = () => {
      const luz = estadoTubos.reduce((s, x) => s + x, 0) / 3;
      escena.style.setProperty('--luz', luz.toFixed(3));
      tubos.forEach((t, i) => t.style.setProperty('--on', estadoTubos[i]));
      escena.classList.toggle('iluminada', luz > .95);
    };
    const encenderLuces = () => {
      if (lucesEncendidas) return;
      lucesEncendidas = true; inicioLuces = performance.now();
      PARPADEO.forEach((tubo, i) => tubo.pasos.forEach(([t, nivel]) =>
        timers.push(setTimeout(() => { estadoTubos[i] = nivel; pintarLuz(); }, tubo.retraso + t))));
    };
    const apagarLuces = () => {
      if (!lucesEncendidas) return;
      lucesEncendidas = false;
      [2, 1, 0].forEach((i, k) => timers.push(setTimeout(() => { estadoTubos[i] = 0; pintarLuz(); }, k * 90)));
    };
    const mostrarPanel = mostrar => {
      if (mostrar === panelVisible) return;
      panelVisible = mostrar;
      panel.inert = !mostrar;
      escena.classList.toggle('con-panel', mostrar);
    };

    const pintar = () => {
      const temblor = modo === 'quieta' ? 0 : (Math.random() - .5) * Math.min(1, Math.abs(v)) * 1.1;
      cortina.style.transform = `translate3d(${temblor.toFixed(2)}px, ${(-p * 100).toFixed(3)}%, 0)`;
      escena.style.setProperty('--p', p.toFixed(4));
      if (p > .28) encenderLuces();
      if (p > .7 && lucesEncendidas && !panelVisible && permitePanel) {
        const espera = Math.max(0, inicioLuces + 380 - performance.now());
        timers.push(setTimeout(() => { if (p > .6) mostrarPanel(true); }, espera));
      }
      if (p < .45) mostrarPanel(false);
      if (modo === 'caida' && p < .22) apagarLuces();
    };

    const golpe = fuerza => {
      escena.style.setProperty('--golpe', `${Math.min(4, 1 + fuerza * 3).toFixed(1)}px`);
      escena.classList.remove('golpe'); void escena.offsetWidth; escena.classList.add('golpe');
    };

    const asentar = () => {
      modo = 'quieta'; v = 0;
      escena.dataset.estado = p >= .999 ? 'abierta' : 'cerrada';
      pintar();
      if (p >= .999) {
        mostrarPanel(true);
        const u = $('#l-usuario', escena);
        if (u && !$('.panel-login', escena).contains(document.activeElement)) u.focus({ preventScroll: true });
      }
    };

    const paso = ahora => {
      const dt = Math.max(0, Math.min(1 / 30, (ahora - previo) / 1000)); previo = ahora;
      if (modo === 'resorte') {
        // el muelle del tambor tira la cortina hacia arriba hasta que choca con el tope
        const k = 64, c = 12;
        v += (-k * (p - objetivo) - c * v) * dt;
        p += v * dt;
        if (p >= 1) { const fuerza = v; p = 1; if (fuerza > .7) golpe(.15); asentar(); return; }
      } else if (modo === 'caida') {
        // cae por su peso, frenada por las guías, y rebota al tocar el piso
        v += (-3.4 - v * 1.1) * dt;
        p += v * dt;
        if (p <= 0) {
          const impacto = -v;
          p = 0; v = impacto * .14;
          if (impacto > .35) golpe(impacto);
          if (impacto < .12) { asentar(); return; }
        }
      }
      pintar();
      raf = requestAnimationFrame(paso);
    };
    const animar = nuevoModo => {
      modo = nuevoModo;
      escena.dataset.estado = 'moviendo';
      cancelAnimationFrame(raf);
      previo = performance.now();
      raf = requestAnimationFrame(paso);
    };
    const abrir = (impulso = 1.1) => {
      if (reducido()) { p = 1; estadoTubos.fill(1); lucesEncendidas = true; pintarLuz(); asentar(); return; }
      objetivo = 1.08; v = Math.max(v, impulso); permitePanel = true;
      animar('resorte');
    };
    const bajar = () => { v = Math.min(v, 0); animar('caida'); };

    /* arrastre con el dedo o el mouse */
    let inicioY = 0, inicioP = 0, muestras = [];
    const alto = () => vano.clientHeight || 1;
    cortina.addEventListener('pointerdown', e => {
      if (e.button !== 0 || escena.dataset.estado === 'abierta') return;
      cancelAnimationFrame(raf);
      modo = 'arrastre'; escena.dataset.estado = 'moviendo'; escena.classList.add('tocada');
      inicioY = e.clientY; inicioP = p; muestras = [[performance.now(), p]]; permitePanel = true;
      cortina.setPointerCapture(e.pointerId);
    });
    cortina.addEventListener('pointermove', e => {
      if (modo !== 'arrastre') return;
      let n = inicioP + (inicioY - e.clientY) / alto();
      if (n < 0) n = -Math.min(.012, -n * .08);           // el piso no cede: apenas un roce
      p = Math.min(1, n);
      const t = performance.now();
      muestras.push([t, p]); muestras = muestras.filter(m => t - m[0] < 90);
      v = muestras.length > 1 ? (p - muestras[0][1]) / Math.max(.016, (t - muestras[0][0]) / 1000) : 0;
      pintar();
    });
    const soltar = e => {
      if (modo !== 'arrastre') return;
      if (cortina.hasPointerCapture(e.pointerId)) cortina.releasePointerCapture(e.pointerId);
      const recorrido = Math.abs(p - inicioP);
      if (recorrido < .01 && e.type === 'pointerup') { abrir(1.25); return; }   // un toque: tirón hacia arriba
      if (v > .45 || (p > .3 && v > -.25)) abrir(.2); else { p = Math.max(0, p); bajar(); }
    };
    cortina.addEventListener('pointerup', soltar);
    cortina.addEventListener('pointercancel', soltar);
    $('.manija', escena).addEventListener('keydown', e => {
      if (['Enter', ' ', 'ArrowUp'].includes(e.key)) { e.preventDefault(); abrir(1.25); }
    });
    // Quien llega escribiendo (o con el lector de códigos) no tiene que arrastrar nada.
    const alTeclear = e => {
      if (escena.dataset.estado !== 'cerrada' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length === 1 || e.key === 'ArrowUp' || e.key === 'Enter') {
        if (document.activeElement !== $('.manija', escena)) { e.preventDefault(); abrir(1.25); }
      }
    };
    document.addEventListener('keydown', alTeclear);

    const detenerPolvo = reducido() ? () => {} : polvo($('.polvo', escena), escena);

    if (cerrando && !reducido()) {
      p = 1; estadoTubos.fill(1); lucesEncendidas = true; pintarLuz(); pintar();
      escena.dataset.estado = 'moviendo';
      escena.classList.add('llegando');
      timers.push(setTimeout(() => { escena.classList.remove('llegando'); bajar(); }, 380));
    } else if (reducido()) {
      abrir();
    } else {
      pintarLuz(); pintar();
    }
    indicacion.addEventListener('click', () => abrir(1.25));

    /* resultado del formulario */
    const api = {
      sacudir() {
        panel.classList.remove('sacudida'); void panel.offsetWidth; panel.classList.add('sacudida');
      },
      entrar() {
        return new Promise(resolve => {
          if (reducido()) { resolve(); return; }
          escena.classList.add('entrando');
          timers.push(setTimeout(resolve, 420));
        });
      },
      limpiar() {
        cancelAnimationFrame(raf);
        timers.forEach(clearTimeout);
        document.removeEventListener('keydown', alTeclear);
        detenerPolvo();
      },
    };
    return api;
  }

  return { montar };
})();
