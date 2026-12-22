/* Comportamiento compartido por todas las páginas. Sin este archivo, el sitio se lee completo igual. */
(function () {
  'use strict';
  var $ = function (q, e) { return Array.prototype.slice.call((e || document).querySelectorAll(q)); };

  // Menú en pantallas angostas
  var nav = document.getElementById('nav'), btn = document.getElementById('menu-btn');
  function menu(abrir) {
    nav.classList.toggle('open', abrir);
    btn.setAttribute('aria-expanded', String(abrir));
    btn.textContent = abrir ? 'Cerrar' : 'Menú';
    document.documentElement.style.overflow = abrir ? 'hidden' : '';
  }
  if (nav && btn) {
    btn.addEventListener('click', function () { menu(btn.getAttribute('aria-expanded') !== 'true'); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('open')) { menu(false); btn.focus(); }
    });
    matchMedia('(min-width:1101px)').addEventListener('change', function (m) { if (m.matches) menu(false); });
  }

  // Portada: solo las próximas cuatro fechas que aún no llegan (fecha de Chile)
  var fechas = $('.fechas li[data-fecha]');
  if (fechas.length) {
    var hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()), n = 0;
    fechas.forEach(function (li) {
      li.hidden = li.dataset.fecha < hoy || n >= 4;
      if (!li.hidden) li.classList.toggle('primera', n++ === 0);
    });
    if (!n) document.querySelector('.fechas').hidden = true;
  }

  // Publicaciones: filtro por clase
  var filtros = document.querySelector('.filtros');
  if (filtros) {
    var pubs = $('.pub'), estado = document.getElementById('filtro-estado');
    filtros.hidden = false;
    filtros.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var n = 0;
      $('button', filtros).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      pubs.forEach(function (p) { p.hidden = !!b.value && p.dataset.clase !== b.value; if (!p.hidden) n++; });
      estado.textContent = n === 1 ? '1 publicación' : n + ' publicaciones';
    });
  }

  // Registro: Escape cierra la explicación de un resultado; vuelve a abrirse al entrar de nuevo
  var notas = $('.nota');
  if (notas.length) {
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') notas.forEach(function (n) { n.classList.add('cerrada'); }); });
    notas.forEach(function (n) { ['mouseenter', 'focusin'].forEach(function (t) { n.addEventListener(t, function () { n.classList.remove('cerrada'); }); }); });
  }

  // Contacto: cada vía deja elegido su motivo en el formulario
  $('[data-motivo]').forEach(function (a) {
    a.addEventListener('click', function () {
      var s = document.getElementById('fc-tipo'); if (!s) return;
      s.value = a.dataset.motivo;
      s.setAttribute('aria-invalid', 'false');
      setTimeout(function () { document.getElementById('fc-nombre').focus({ preventScroll: true }); }, 0);
    });
  });

  if (!('IntersectionObserver' in window)) return;

  // Método: la línea de las fases se dibuja al llegar a ella
  $('.fases').forEach(function (f) {
    if (f.getBoundingClientRect().top < innerHeight * 0.7) return;
    f.classList.add('espera');
    new IntersectionObserver(function (e, o) {
      if (e[0].isIntersecting) { f.classList.remove('espera'); o.disconnect(); }
    }, { rootMargin: '0px 0px -25% 0px' }).observe(f);
  });

  // Artículos: el índice marca la parte que se está leyendo
  var enlaces = $('.art-indice a');
  if (enlaces.length) {
    var ver = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        enlaces.forEach(function (a) {
          if (a.hash.slice(1) === e.target.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        });
      });
    }, { rootMargin: '-90px 0px -70% 0px' });
    enlaces.forEach(function (a) { var t = document.getElementById(a.hash.slice(1)); if (t) ver.observe(t); });
  }
})();
