// Construye las partes del sitio que dependen del contenido.
//
// Fuente: contenido/publicaciones/*.json (con su cuerpo en *.html) y contenido/monitor/*.json.
// Fuente del sitio: fuente/sitio.html (todas las secciones en un archivo, con bloques marcados <!-- auto:... -->).
// Salida: index.html y una página por sección (metodo.html, publicaciones.html, ...), las páginas analisis/<slug>.html,
// contenido/feed.json, sitemap.xml y llms.txt.
//
// Uso: node scripts/construir.mjs   (lo ejecuta la acción de GitHub en cada cambio de contenido)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const leer = (r) => fs.readFileSync(path.join(RAIZ, r), 'utf8');
const escribir = (r, t) => fs.writeFileSync(path.join(RAIZ, r), t);

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const fechaTexto = (iso) => { const [a, m, d] = String(iso).split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${a}`; };
const mesTexto = (iso) => { const [a, m] = String(iso).split('-').map(Number); const t = `${MESES[m - 1]} ${a}`; return t[0].toUpperCase() + t.slice(1); };
const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()); // fecha de Chile, no UTC
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Texto con marcas simples permitidas (<strong>, <em>) que vienen del propio equipo.
const rico = (s) => esc(s).replace(/&lt;(\/?)(strong|em)&gt;/g, '<$1$2>');

function cargar(carpeta) {
  const dir = path.join(RAIZ, 'contenido', carpeta);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (!d.slug) d.slug = f.replace(/\.json$/, '');
    return d;
  }).filter((d) => !d.retirado);
}

const pubs = cargar('publicaciones').sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || (b.numero || 0) - (a.numero || 0));
const estudios = cargar('monitor').sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || (b.numero || 0) - (a.numero || 0));

function reemplazar(html, nombre, contenido) {
  const re = new RegExp(`(<!-- auto:${nombre} -->)[\\s\\S]*?(<!-- /auto:${nombre} -->)`);
  if (!re.test(html)) throw new Error(`Falta el marcador auto:${nombre} en fuente/sitio.html`);
  return html.replace(re, (_, a, b) => `${a}\n${contenido}\n${b}`);
}

const numeroTexto = (p) => (p.numero ? `N.° ${p.numero}` : (p.clase || ''));
const etiquetaSerie = (p) => [p.serie ? `Serie ${p.serie}` : '', p.serie ? numeroTexto(p) : p.clase, p.fecha ? fechaTexto(p.fecha) : ''].filter(Boolean).join(' · ');
// Ningún dato es obligatorio: lo que no viene no se muestra (ni su etiqueta).
const dato = (k, v) => (v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '');
// Párrafo con las frases que existan (escapadas) y lista de datos solo si hay alguno.
const lista = (frases) => { const t = frases.filter(Boolean).map(esc).join(' '); return t ? `<p>${t}</p>` : ''; };
const kv = (html) => (html ? `<dl class="kv">${html}</dl>` : '');
const parrafos = (p) => { const x = (p.presentacion || []).filter((t) => String(t || '').trim()); return x.length ? x : [p.bajada].filter(Boolean); };

/* ---------- index.html ---------- */
// En pantallas angostas, los plegables largos parten cerrados. Va justo después de cada <details open>.
const CIERRA_EN_CELULAR = "<script>matchMedia('(max-width:900px)').matches&&document.currentScript.previousElementSibling.removeAttribute('open')</script>";

function bloquePublicacion(p, i) {
  const filas = [
    ['Clase', p.clase], ['Autor', p.autor],
    p.original ? ['Publicación', `${fechaTexto(p.fecha)}, originalmente en ${p.original.sitio}`] : null,
    ['Marco declarado', p.marco], ['Fuentes', p.fuentes], ['Condición de refutación', p.condicion],
    ['Revisión', p.revision], ['Licencia', 'CC BY-SA 4.0'],
  ].filter((x) => x && x[1]);
  const [primero, ...resto] = parrafos(p).map((x) => `<p>${rico(x)}</p>`);
  return `      <article class="pub${i ? '' : ' pub-1'}" data-clase="${esc(p.clase)}" aria-labelledby="t-${p.slug}">
        <div class="pub-meta"><b>${esc(p.serie ? `Serie ${p.serie} · ${numeroTexto(p)}` : p.clase)}</b><span>${p.fecha ? fechaTexto(p.fecha) : ''}</span><span>${esc(p.autor)}</span></div>
        <div class="pub-t">
          <h2 id="t-${p.slug}"><a href="analisis/${p.slug}.html">${esc(p.titulo)}</a></h2>
          ${primero || ''}
          ${i ? `<a class="more" href="analisis/${p.slug}.html">` : `<a class="btn btn-ink" style="justify-self:start" href="analisis/${p.slug}.html">`}Leer el artículo completo <span class="arrow">→</span></a>
          <details aria-label="Ficha epistémica: ${esc(p.titulo)}"><summary>${resto.length ? 'Más detalle y ficha epistémica' : 'Ficha epistémica'}</summary>
            ${resto.join('\n            ')}
            <dl class="kv">
${filas.map(([k, v]) => `              <div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('\n')}
            </dl>
          </details>
        </div>
      </article>`;
}

// Todas las publicaciones en una lista. El filtro por clase lo activa sitio.js; sin él, la lista se ve completa.
function listaPublicaciones() {
  const clases = [...new Set(pubs.map((p) => p.clase))].map((c) => [c, pubs.filter((p) => p.clase === c).length]).sort((a, b) => b[1] - a[1]);
  const boton = (valor, texto, n) => `<button type="button" value="${esc(valor)}" aria-pressed="${valor ? 'false' : 'true'}">${esc(texto)} <span>${n}</span></button>`;
  return `  <section class="sec" aria-label="Publicaciones">
    <div class="wrap">
      <div class="filtros" role="group" aria-label="Filtrar por clase" hidden>${boton('', 'Todas', pubs.length)}${clases.map(([c, n]) => boton(c, c, n)).join('')}</div>
      <p class="vh" id="filtro-estado" role="status"></p>
${pubs.map(bloquePublicacion).join('\n')}
    </div>
  </section>`;
}

const ESTADOS = { pendiente: ['e-pend', 'Pendiente'], inmunizada: ['e-inm', 'Inmunizada'], corroborada: ['e-ok', 'Corroborada'], refutada: ['e-inm', 'Refutada'], indeterminada: ['e-pend', 'Indeterminada'] };
const origenDe = (p, x) => x.origen || (p.serie ? `${p.serie} ${numeroTexto(p)}` : p.titulo_corto || p.titulo);
const PREDICCIONES = [...pubs].reverse().flatMap((p) => (p.predicciones || []).map((x) => ({ ...x, p, origen: origenDe(p, x) })));

function registroPredicciones() {
  const grupos = new Map();
  PREDICCIONES.forEach((x) => grupos.set(x.origen, [...(grupos.get(x.origen) || []), x]));
  return [...grupos].map(([origen, xs]) => `      <details class="registro" open><summary><b>${esc(origen)}</b><span>${xs.length} ${xs.length === 1 ? 'predicción' : 'predicciones'}</span></summary>
        <ul>
${xs.map((x) => { const [cl, tx] = ESTADOS[x.estado] || ESTADOS.pendiente; return `          <li class="pred"><strong>${esc(x.afirmacion)}</strong>
            <p><small>Qué la refutaría</small>${esc(x.refuta)}</p>
            <div><small>Verificación</small>${esc(x.verificacion)}<br><span class="estado ${cl}">${tx}</span>${x.nota ? `<span class="nota"><button type="button" aria-label="Explicación del estado">!</button><span role="note">${esc(x.nota)}</span></span>` : ''}</div></li>`; }).join('\n')}
        </ul>
      </details>${CIERRA_EN_CELULAR}`).join('\n');
}

// Portada: predicciones pendientes con día de verificación, una columna por fecha. sitio.js oculta las que ya pasaron.
function proximasFechas() {
  const fechas = new Map();
  PREDICCIONES.filter((x) => x.estado === 'pendiente').forEach((x) => {
    const m = String(x.verificacion).match(/^(\d{1,2}) ([a-z]{3})[a-z]*\.?(?:.*?)(\d{4})$/);
    const mes = m ? MESES.findIndex((n) => n.startsWith(m[2])) + 1 : 0;
    if (!mes) return;
    const iso = `${m[3]}-${String(mes).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (iso >= hoy) fechas.set(iso, [...(fechas.get(iso) || []), x]);
  });
  if (!fechas.size) return '';
  return `      <div class="fechas">
        <div class="fechas-h"><h3>Próximas fechas de prueba</h3><a class="more" href="/publicaciones.html#t-registro">Ver el registro de predicciones <span class="arrow">→</span></a></div>
        <ol>
${[...fechas].sort().map(([iso, xs]) => { const [d, , mes, , anio] = fechaTexto(iso).split(' '); return `          <li data-fecha="${iso}"><time datetime="${iso}"><b>${d}</b>${mes} ${anio}</time>
            <p>${esc(xs[0].afirmacion)}${xs.length > 1 ? ` Y ${xs.length - 1} más.` : ''}</p>
            <a class="apoyo" href="analisis/${xs[0].p.slug}.html">${esc(xs[0].origen)}</a></li>`; }).join('\n')}
        </ol>
      </div>`;
}

function tarjetaEstudio(e) {
  return `      <article class="estudio">
        <div class="pila">
          <div class="rotulo"><span>Estudio ${esc(e.numero)}</span><span>${esc(e.etiqueta || mesTexto(e.fecha))}</span></div>
          <h3>${esc(e.titulo)}</h3>
${e.resumen ? `          <p>${esc(e.resumen)}</p>\n` : ''}${e.url ? `          <a class="btn btn-ink" href="${esc(e.url)}" target="_blank" rel="noopener">Ver el estudio completo <span class="arrow">→</span></a>\n` : ''}        </div>
        <div class="pila">
${(e.cifras || []).length ? `          <ul class="cifras">
${e.cifras.map((c) => `            <li><b>${esc(c.valor)}</b><span>${esc(c.texto)}</span></li>`).join('\n')}
          </ul>\n` : ''}          ${kv(dato('Autor', esc(e.autor)) + dato('Revisión', esc(e.revision)) + dato('Fuentes', esc(e.fuentes)))}
        </div>
      </article>`;
}

function portada() {
  const p = pubs[0], e = estudios[0];
  const out = [];
  if (p) {
    const anterior = p.serie && pubs.find((x) => x !== p && x.serie === p.serie);
    const datos = dato('Autor', esc(p.autor)) + dato('Fecha', p.fecha ? fechaTexto(p.fecha) : '') + dato('Próxima prueba', esc(p.proxima_prueba));
    out.push(`        <article class="destacada">
          <img src="img/biblioteca.jpg" alt="" aria-hidden="true" loading="lazy" width="960" height="720">
          <div>
            <div class="rotulo"><span>${esc(p.serie || p.clase || 'Publicación')}</span><span>${esc(p.serie ? numeroTexto(p) : '')}</span></div>
            <h3>${esc(p.titulo_corto || p.titulo)}</h3>
            ${lista([p.resumen_portada || p.bajada, anterior ? `La entrega ${numeroTexto(anterior)} está en Publicaciones.` : ''])}
            ${datos ? `<dl class="linea-datos">${datos}</dl>` : ''}
            <a class="btn btn-gold" href="analisis/${p.slug}.html">Leer el artículo <span class="arrow">→</span></a>
          </div>
        </article>`);
  }
  if (e) {
    const otros = estudios.slice(1).map((x) => x.titulo.charAt(0).toLowerCase() + x.titulo.slice(1));
    out.push(`        <article class="pieza">
          <div class="rotulo"><span>Monitor económico</span><span>${estudios.length} ${estudios.length === 1 ? 'estudio' : 'estudios'}</span></div>
          <h3>${esc(e.titulo)}</h3>
          ${lista([e.resumen_corto || e.resumen, otros.length ? `También en el Monitor: ${otros.join('; ')}.` : ''])}
          ${kv(dato('Autor', esc(e.autor)) + dato('Fuente base', esc(e.fuente_base)))}
          <a class="more" href="#monitor">Ver en el Monitor <span class="arrow">→</span></a>
        </article>`);
  }
  return out.join('\n');
}

// Enlace de pago del botón "Invítanos a un café" (Mercado Pago, $5.000). Se cambia solo aquí.
const APORTE = 'https://mpago.la/2s9FksH';
let index = leer('fuente/sitio.html').replaceAll('{{APORTE}}', APORTE);
index = reemplazar(index, 'publicaciones', listaPublicaciones());
index = reemplazar(index, 'predicciones', registroPredicciones());
index = reemplazar(index, 'fechas', proximasFechas());
index = reemplazar(index, 'monitor', estudios.map(tarjetaEstudio).join('\n\n'));
index = reemplazar(index, 'portada', portada());

/* ---------- páginas de artículo ---------- */
const i0 = index.lastIndexOf('<style>', index.indexOf('/* Layout'));
const cssSitio = index.slice(i0, index.indexOf('</style>', i0) + 8);
// Cada sección del sitio es una página propia; los enlaces internos #seccion apuntan a ella.
const SECCIONES = [
  ['inicio', 'Inicio', '/'], ['metodo', 'Método', '/metodo.html'], ['publicaciones', 'Publicaciones', '/publicaciones.html'],
  ['monitor', 'Monitor económico', '/monitor.html'], ['etica', 'Código ético', '/etica.html'], ['equipo', 'Equipo', '/equipo.html'],
  ['aportes', 'Aportes y contacto', '/aportes.html'], ['privacidad', 'Privacidad y datos personales', '/privacidad.html'],
];
const RUTA = Object.fromEntries(SECCIONES.map(([v, , r]) => [v, r]));
const enlaces = (html) => html.replace(/href="#([a-z]+)"/g, (m, v) => (RUTA[v] ? `href="${RUTA[v]}"` : m));
const cabecera = enlaces(index.slice(index.indexOf('<header class="top">'), index.indexOf('</header>') + 9));
const pie = enlaces(index.slice(index.indexOf('<footer class="foot">'), index.indexOf('</footer>') + 9));
const cssArticulo = leer('scripts/articulo.css');
// Hoja de estilos compartida por las páginas de artículo: se descarga una vez y queda en caché.
const cssPagina = cssSitio.replace(/^<style>\n?/, '').replace(/<\/style>$/, '') + '\n' + cssArticulo;
fs.mkdirSync(path.join(RAIZ, 'css'), { recursive: true });
escribir('css/pagina.css', cssPagina);
const versionCss = crypto.createHash('sha1').update(cssPagina).digest('hex').slice(0, 8);


/* ---------- SEO: URL canónica, datos estructurados, sitemap y llms.txt ---------- */
const SITIO = 'https://locomun.cl';
const textoPlano = (t) => String(t == null ? '' : t).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
// Una publicación con "original" declara como canónica la URL donde apareció primero.
// Codirectores: se leen de la sección Equipo de fuente/sitio.html (nombre y párrafo de funciones), sin texto nuevo.
const slugNombre = (t) => textoPlano(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const PERSONAS = [...index.matchAll(/<article class="persona">([\s\S]*?)<\/article>/g)].map((m) => {
  const nombre = textoPlano((m[1].match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/) || [])[1] || '');
  const cargo = textoPlano((m[1].match(/<span class="cargo">([\s\S]*?)<\/span>/) || [])[1] || '');
  const funciones = textoPlano(([...m[1].matchAll(/<p>([\s\S]*?)<\/p>/g)].map((x) => x[1]).find((x) => /^En Lo Común/.test(textoPlano(x)))) || '');
  return { nombre, cargo, funciones, slug: slugNombre(nombre) };
}).filter((x) => x.nombre);
index = index.replace(/<article class="persona">([\s\S]*?)<\/article>/g, (todo, dentro) => {
  const nombre = textoPlano((dentro.match(/<h[23][^>]*>([\s\S]*?)<\/h[23]>/) || [])[1] || '');
  return nombre ? `<article class="persona" id="${slugNombre(nombre)}">${dentro}</article>` : todo;
});
const idPersona = (nombre) => { const x = PERSONAS.find((q) => q.nombre === textoPlano(nombre)); return x ? `${SITIO}/equipo.html#${x.slug}` : null; };
const ldPersona = (x) => ({ '@type': 'Person', '@id': `${SITIO}/equipo.html#${x.slug}`, name: x.nombre, url: `${SITIO}/equipo.html#${x.slug}`,
  jobTitle: x.cargo, ...(x.funciones ? { description: x.funciones } : {}), worksFor: { '@id': `${SITIO}/#organizacion` } });
const urlPropia = (p) => `${SITIO}/analisis/${p.slug}.html`;
const urlDePagina = (p) => (p.original && p.original.url ? p.original.url : urlPropia(p));
function jsonLdArticulo(p, url, descripcion) {
  const dato = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: textoPlano(p.titulo),
    description: descripcion,
    inLanguage: 'es-CL',
    datePublished: p.fecha,
    dateModified: p.fecha_modificacion || p.fecha,
    author: { '@type': 'Person', ...(idPersona(p.autor) ? { '@id': idPersona(p.autor), url: idPersona(p.autor) } : {}), name: p.autor, ...(p.cargo_autor ? { jobTitle: p.cargo_autor } : {}) },
    publisher: { '@type': 'Organization', '@id': `${SITIO}/#organizacion`, name: 'Lo Común', url: `${SITIO}/`, logo: { '@type': 'ImageObject', url: `${SITIO}/img/marca/icono-512.png`, width: 512, height: 512 } },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    image: `${SITIO}/img/marca/compartir.jpg`,
    license: 'https://creativecommons.org/licenses/by-sa/4.0/',
    ...(p.doi ? { identifier: { '@type': 'PropertyValue', propertyID: 'DOI', value: p.doi }, sameAs: `https://doi.org/${p.doi}` } : {}),
    ...(p.serie ? { isPartOf: { '@type': 'CreativeWorkSeries', name: p.serie } } : {}),
  };
  const migas = {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Lo Común', item: `${SITIO}/` },
      { '@type': 'ListItem', position: 2, name: 'Publicaciones', item: `${SITIO}/publicaciones.html` },
      { '@type': 'ListItem', position: 3, name: textoPlano(p.titulo_corto || p.titulo), item: url },
    ],
  };
  return JSON.stringify([dato, migas]).replace(/</g, '\\u003c');
}

// Índice del artículo con sus títulos de mayor nivel (si hay al menos dos). Agrega id solo a los que no lo traen.
function conIndice(cuerpo) {
  // Las tablas anchas se desplazan de lado: deben poder recorrerse con el teclado.
  cuerpo = cuerpo.replace(/<div class="tbl-wrap">/g, '<div class="tbl-wrap" tabindex="0" role="group" aria-label="Tabla">');
  // Si el texto parte en h3 o h4, sus títulos suben para seguir al h1 de la página.
  const primero = [2, 3, 4].find((n) => cuerpo.includes(`<h${n}`));
  if (primero > 2) cuerpo = cuerpo.replace(/<(\/?)h([3-6])(?=[ >])/g, (_, c, n) => `<${c}h${n - primero + 2}`);
  const nivel = [2, 3, 4].find((n) => (cuerpo.match(new RegExp(`<h${n}[ >]`, 'g')) || []).length > 1);
  if (!nivel) return { indice: '', html: cuerpo };
  const items = [];
  const html = cuerpo.replace(new RegExp(`<h${nivel}([^>]*)>([\\s\\S]*?)</h${nivel}>`, 'g'), (todo, atr, t) => {
    const propio = (atr.match(/ id="([^"]+)"/) || [])[1];
    const id = propio || `parte-${items.length + 1}`;
    items.push(`<li><a href="#${id}">${t.replace(/<[^>]*>/g, '').trim()}</a></li>`);
    return propio ? todo : `<h${nivel}${atr} id="${id}">${t}</h${nivel}>`;
  });
  return { html, indice: `<details class="art-indice" open><summary>En este artículo</summary><nav aria-label="En este artículo"><ol>${items.join('')}</ol></nav></details>${CIERRA_EN_CELULAR}` };
}
function pagina(p) {
  const cuerpo = fs.existsSync(path.join(RAIZ, `contenido/publicaciones/${p.slug}.html`)) ? leer(`contenido/publicaciones/${p.slug}.html`) : '';
  const misma = pubs.filter((x) => x.serie && x.serie === p.serie).sort((a, b) => (a.numero || 0) - (b.numero || 0));
  const pos = misma.indexOf(p);
  const vecinos = [misma[pos - 1], misma[pos + 1]].filter(Boolean)
    .map((x) => `      <a class="btn btn-outline" href="${x.slug}.html">Leer la entrega ${esc(numeroTexto(x))} <span class="arrow">→</span></a>`);
  const filas = [
    ['Clase', p.clase], p.serie ? ['Serie', `${p.serie}, entrega ${numeroTexto(p)}`] : null, ['Autor', p.autor],
    ['Publicación', p.original ? `${fechaTexto(p.fecha)}, originalmente en <a href="${esc(p.original.url)}" target="_blank" rel="noopener">${esc(p.original.sitio)}</a>` : esc(fechaTexto(p.fecha))],
    ['Marco declarado', esc(p.marco)], ['Fuentes', esc(p.fuentes)], ['Condición de refutación', esc(p.condicion)],
    ['Conflictos', esc(p.conflictos)], ['Revisión', esc(p.revision)], ['Licencia', 'CC BY-SA 4.0'],
    // El código se corta con puntos suspensivos si no cabe en la ficha; completo queda en el enlace y al pasar el cursor.
    p.doi ? ['DOI', `<a class="doi" href="https://doi.org/${esc(p.doi)}" target="_blank" rel="noopener" title="DOI ${esc(p.doi)}" aria-label="DOI ${esc(p.doi)}">${esc(p.doi)}</a>`] : null,
  ].filter((x) => x && x[1]).map(([k, v]) => [k, k === 'Serie' || k === 'Clase' || k === 'Autor' ? esc(v) : v]);
  const ANCHAS = ['Marco declarado', 'Fuentes', 'Condición de refutación', 'Conflictos'];
  const { indice, html: texto } = conIndice(cuerpo.trim());
  const tituloPagina = p.serie ? `${p.serie} ${numeroTexto(p)}: ${p.titulo_corto || p.titulo}` : (p.titulo_corto || p.titulo);
  const descripcion = textoPlano(p.resumen_portada || p.bajada || p.titulo);
  const urlCanonica = urlDePagina(p);
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(tituloPagina)} · Lo Común</title>
<meta name="description" content="${esc(descripcion)}">
<meta property="og:title" content="${esc(tituloPagina)}">
<meta property="og:description" content="${esc(descripcion)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Lo Común">
<meta property="og:locale" content="es_CL">
<meta property="og:url" content="${esc(urlCanonica)}">
<meta property="og:image" content="${SITIO}/img/marca/compartir.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Logotipo de Lo Común: Laboratorio Político y Estratégico">
<meta property="article:published_time" content="${esc(p.fecha)}">
<meta property="article:author" content="${esc(p.autor)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(tituloPagina)}">
<meta name="twitter:description" content="${esc(descripcion)}">
<meta name="twitter:image" content="${SITIO}/img/marca/compartir.jpg">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/png" sizes="96x96" href="/img/marca/icono-96.png">
<link rel="icon" type="image/png" sizes="192x192" href="/img/marca/icono-192.png">
<link rel="apple-touch-icon" href="/img/marca/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#31266a">
<meta name="robots" content="index, follow, max-image-preview:large">
<link rel="canonical" href="${esc(urlCanonica)}">
<script type="application/ld+json">${jsonLdArticulo(p, urlCanonica, descripcion)}</script>
<link rel="preload" href="../fonts/montserrat-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="../fonts/playfair-display-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="../css/pagina.css?v=${versionCss}">
<script src="../analitica.js" defer></script>
<script src="/sitio.js" defer></script>
</head>
<body>
<a class="saltar" href="#contenido">Saltar al contenido</a>
${cabecera.replace('href="/publicaciones.html"', 'href="/publicaciones.html" aria-current="true"')}
<div class="avance" aria-hidden="true"></div>
<main id="contenido" tabindex="-1">
  <div class="art-head"><div class="wrap">
    <nav class="crumb" aria-label="Ruta"><a href="/publicaciones.html">Publicaciones</a><span aria-hidden="true">/</span><span>${esc(p.serie ? `Serie ${p.serie} · ${numeroTexto(p)}` : p.clase)}</span></nav>
    <h1>${esc(p.titulo)}</h1>
    ${p.bajada ? `<p class="lead-art">${rico(p.bajada)}</p>` : ''}
    <p class="meta">${esc([p.autor, p.cargo_autor, fechaTexto(p.fecha), p.lectura_minutos ? `Lectura de ${p.lectura_minutos} minutos` : ''].filter(Boolean).join(' · '))}</p>
  </div></div>
  <div class="wrap">
    <details class="ficha ficha-art" open aria-label="Ficha epistémica: ${esc(p.titulo)}"><summary>Ficha epistémica<span>${esc(numeroTexto(p))}</span></summary>
      <dl class="kv">
${filas.map(([k, v]) => `        <div${ANCHAS.includes(k) ? ' class="ancha"' : ''}><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('\n')}
      </dl>
    </details>${CIERRA_EN_CELULAR}
  </div>
  <div class="wrap art-grid${indice ? '' : ' sin-indice'}">
    ${indice ? `<div>${indice}</div>` : ''}
    <article class="art">
      ${texto}
      <p class="cafe">¿Te gustó este análisis o, al menos, te parece sano que exista? <a href="${APORTE}" target="_blank" rel="noopener">Invítanos a un café</a> con un aporte voluntario de $5.000.</p>
    </article>
  </div>
  <div class="wrap"><nav class="sigue" aria-label="Seguir leyendo">
${vecinos.join('\n')}
      <a class="btn btn-outline" href="/publicaciones.html">Volver a Publicaciones <span class="arrow">→</span></a>
  </nav></div>
</main>
${pie}
</body>
</html>
`;
}
fs.mkdirSync(path.join(RAIZ, 'analisis'), { recursive: true });
pubs.forEach((p) => escribir(`analisis/${p.slug}.html`, pagina(p)));
// Las publicaciones retiradas desde el panel dejan de tener página propia (y PDF), no solo de aparecer en los listados.
{
  const vigentes = new Set(pubs.map((p) => p.slug));
  const dirPub = path.join(RAIZ, 'contenido', 'publicaciones');
  const retiradas = fs.existsSync(dirPub) ? fs.readdirSync(dirPub).filter((f) => f.endsWith('.json')).map((f) => {
    const d = JSON.parse(fs.readFileSync(path.join(dirPub, f), 'utf8'));
    return d.retirado ? (d.slug || f.replace(/\.json$/, '')) : null;
  }).filter((s) => s && !vigentes.has(s)) : [];
  retiradas.forEach((s) => {
    [`analisis/${s}.html`, `pdf/${s}.pdf`].forEach((r) => {
      const abs = path.join(RAIZ, r);
      if (fs.existsSync(abs)) { fs.unlinkSync(abs); console.log(`Retirada: ${r}`); }
    });
  });
}


/* ---------- páginas por sección ---------- */
// Recorta el texto a una descripción breve: la primera oración si cabe; si no, hasta la última palabra completa.
function breve(t, max = 158) {
  const x = textoPlano(t);
  const m = x.match(/^.+?\.(?=\s|$)/);
  if (m && m[0].length <= max) return m[0];
  if (x.length <= max) return x;
  return x.slice(0, x.lastIndexOf(' ', max - 1)).replace(/[,;:]$/, '') + '…';
}
const iniciosVista = SECCIONES.map(([v]) => index.indexOf(`<section class="view" id="v-${v}"`));
const finMain = index.indexOf('</main>');
const vista = (k) => index.slice(iniciosVista[k], k + 1 < SECCIONES.length ? iniciosVista[k + 1] : finMain).replace(/\n*<!-- =+ [^>]*=+ -->\n*$/, '\n');
function paginaSeccion(k) {
  const [v, etiqueta, ruta] = SECCIONES[k];
  const url = `${SITIO}${ruta}`;
  const cuerpo = vista(k).replace(/(<section class="view"[^>]*?) hidden>/, '$1>');
  const h1 = textoPlano((cuerpo.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || etiqueta);
  const lead = (cuerpo.match(/<p class="lead"[^>]*>([\s\S]*?)<\/p>/) || cuerpo.match(/<p[^>]*>([\s\S]*?)<\/p>/) || [])[1] || '';
  const inicioMain = index.indexOf('>', index.indexOf('<main')) + 1;
  let html = index.slice(0, inicioMain) + '\n' + cuerpo + index.slice(finMain);
  if (v !== 'inicio') {
    const h = h1.replace(/\.$/, '');
    const titulo = `${etiqueta}: ${h[0].toLowerCase()}${h.slice(1)}`;
    const tituloCompleto = /Lo Común/.test(titulo) ? titulo : `${titulo} · Lo Común`;
    const desc = breve(lead);
    const ld = {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', '@id': url, url, name: titulo, description: desc, inLanguage: 'es-CL',
          isPartOf: { '@id': `${SITIO}/#sitio` }, publisher: { '@id': `${SITIO}/#organizacion` } },
        ...(v === 'equipo' ? PERSONAS.map(ldPersona) : []),
        { '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Lo Común', item: `${SITIO}/` },
          { '@type': 'ListItem', position: 2, name: etiqueta, item: url },
        ] },
      ],
    };
    html = html
      .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(tituloCompleto)}</title>`)
      .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(desc)}`)
      .replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
      .replace(/(<meta property="og:url" content=")[^"]*/, `$1${url}`)
      .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(titulo)}`)
      .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(desc)}`)
      .replace(/(<meta name="twitter:title" content=")[^"]*/, `$1${esc(titulo)}`)
      .replace(/(<meta name="twitter:description" content=")[^"]*/, `$1${esc(desc)}`)
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`);
  } else {
    // Los enlaces antiguos con ancla (locomun.cl/#metodo) llevan a la página de la sección.
    const mapa = JSON.stringify(Object.fromEntries(SECCIONES.slice(1).map(([s, , r]) => [s, r])));
    html = html.replace('</title>', `</title>\n<script>(function(){var r=${mapa},h=location.hash.slice(1);if(r[h])location.replace(r[h]);})();</script>`);
  }
  html = enlaces(html).replace(/<nav class="nav"[\s\S]*?<\/nav>/, (n) => n.replace(`href="${ruta}"`, `href="${ruta}" aria-current="page"`));
  return html;
}
SECCIONES.forEach(([v, , ruta], k) => escribir(v === 'inicio' ? 'index.html' : ruta.slice(1), paginaSeccion(k)));

/* ---------- feed compartido (lo lee Urgencias Kast) ---------- */
const feedRuta = 'contenido/feed.json';
const feedPrevio = fs.existsSync(path.join(RAIZ, feedRuta)) ? JSON.parse(leer(feedRuta)) : {};
const feed = {
  sitio: 'https://locomun.cl',
  descripcion: feedPrevio.descripcion || 'Resumen de la producción pública de Lo Común para que otros sitios la muestren.',
  actualizado: hoy,
  publicaciones: pubs.map((p) => ({
    serie: p.serie || '', numero: p.numero || null, titulo: p.titulo, autor: p.autor, fecha: p.fecha, fecha_texto: fechaTexto(p.fecha),
    minutos: p.lectura_minutos || null, proxima_prueba: p.proxima_prueba || '', resumen: p.resumen_feed || p.resumen_portada || p.bajada,
    url: `https://locomun.cl/analisis/${p.slug}.html`,
  })),
  monitor: estudios.map((e) => ({
    numero: e.numero, titulo: e.titulo, resumen: e.resumen, autor: e.autor, fecha_texto: e.fecha ? mesTexto(e.fecha).replace(' ', ' de ') : '',
    cifras: (e.cifras || []).slice(0, 3).map((c) => [c.valor, c.texto]), fuentes: e.fuentes, url: e.url,
  })),
};
const sinFecha = (f) => JSON.stringify({ ...f, actualizado: '' });
if (sinFecha(feed) !== sinFecha(feedPrevio)) escribir(feedRuta, JSON.stringify(feed, null, 1) + '\n');

/* ---------- sitemap.xml y llms.txt ---------- */
const propias = pubs.filter((p) => !(p.original && p.original.url));
const ultimaPub = (pubs[0] && pubs[0].fecha) || hoy;
const ultimoEst = (estudios[0] && estudios[0].fecha) || ultimaPub;
const urlsMapa = [`  <url><loc>${SITIO}/</loc><lastmod>${ultimaPub}</lastmod><priority>1.0</priority></url>`]
  .concat(SECCIONES.slice(1).map(([v, , r]) => `  <url><loc>${SITIO}${r}</loc>${v === 'publicaciones' ? `<lastmod>${ultimaPub}</lastmod>` : v === 'monitor' ? `<lastmod>${ultimoEst}</lastmod>` : ''}<priority>0.9</priority></url>`))
  .concat(propias.map((p) => `  <url><loc>${urlPropia(p)}</loc><lastmod>${esc(p.fecha_modificacion || p.fecha)}</lastmod><priority>0.8</priority></url>`));
escribir('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlsMapa.join('\n')}\n</urlset>\n`);

const lineaPub = (p) => {
  const t = p.serie ? `${p.serie} ${numeroTexto(p)}: ${p.titulo_corto || p.titulo}` : (p.titulo_corto || p.titulo);
  return `- [${textoPlano(t)}](${urlDePagina(p)}): ${textoPlano(p.resumen_portada || p.bajada || p.titulo)} (${p.autor}, ${fechaTexto(p.fecha)})`;
};
const lineaEst = (e) => `- [${textoPlano(e.titulo)}](${e.url}): ${textoPlano(e.resumen_corto || e.resumen)} (${e.autor})`;
const llms = `# Lo Común

> Lo Común: Laboratorio de Relato y Producción Narrativa. Traduce la teoría política en relato, dispositivos de comunicación pública y medición para el trabajo parlamentario del espacio progresista y liberal chileno, con método público y verdad de hecho.

Lo Común publica su producción bajo licencia CC BY-SA 4.0 y la expone a la crítica con ficha epistémica, condiciones de refutación y fechas de verificación. Sus codirectores son Bernardo de Las Heras y Esteban Pinto. Es una entidad independiente del Congreso Nacional y de la Biblioteca del Congreso Nacional.

## Secciones del sitio

- [Inicio](${SITIO}/): tesis, diagnósticos, funciones y condiciones de una acción comunicativa correcta.
- [Método](${SITIO}/metodo.html): cómo se convierte un concepto teórico en una herramienta; quince herramientas y cuatro secuencias de aplicación.
- [Publicaciones](${SITIO}/publicaciones.html): serie Prueba pública, registro público de predicciones, protocolo de aportes e índice de coherencia.
- [Monitor económico](${SITIO}/monitor.html): estudios de mercado de materias que discute el Congreso.
- [Código ético](${SITIO}/etica.html): reglas de trabajo verificables, compromisos con clientes y límites.
- [Equipo](${SITIO}/equipo.html): biografías de los codirectores.
- [Aportes y contacto](${SITIO}/aportes.html): encargos, aportes de autores y aportes voluntarios.
- [Privacidad y datos personales](${SITIO}/privacidad.html): qué datos personales se guardan, dónde, con qué servicios y cómo pedir su borrado.

## Publicaciones

${pubs.map(lineaPub).join('\n')}

## Monitor económico

${estudios.map(lineaEst).join('\n')}

## Producto relacionado

- [Urgencias Kast](https://urgenciaskast.cl/): seguimiento gratuito de los proyectos con urgencia del Ejecutivo y de la agenda legislativa de dos semanas, con fichas por proyecto.

## Texto completo

- [llms-full.txt](${SITIO}/llms-full.txt): texto completo de las secciones y de las publicaciones.

## Contacto y licencia

- Correo: contacto@locomun.cl
- Licencia de la producción pública: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
`;
escribir('llms.txt', llms);

// llms-full.txt: el texto completo del sitio y de las publicaciones propias, en un solo archivo para agentes de IA.
const textoBloques = (html) => html.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, '')
  .replace(/<\/(p|li|h[1-6]|dt|dd|tr|blockquote|figcaption)>/g, '\n').replace(/<br\s*\/?>/g, '\n')
  .replace(/<h([1-6])[^>]*>/g, (m, n) => '\n' + '#'.repeat(Math.min(+n + 1, 6)) + ' ')
  .replace(/<li[^>]*>/g, '- ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');
const seccionesFull = SECCIONES.map(([, etiqueta, r], k) => `## ${etiqueta}\n\nURL: ${SITIO}${r}\n\n${textoBloques(vista(k))}`).join('\n\n');
const pubsFull = pubs.map((p) => {
  const cuerpo = fs.existsSync(path.join(RAIZ, `contenido/publicaciones/${p.slug}.html`)) ? leer(`contenido/publicaciones/${p.slug}.html`) : '';
  const datos = [['Autor', p.autor], ['Fecha', fechaTexto(p.fecha)], ['Clase', p.clase], p.serie ? ['Serie', `${p.serie} ${numeroTexto(p)}`] : null,
    ['Marco declarado', p.marco], ['Fuentes', p.fuentes], ['Condición de refutación', p.condicion], ['Revisión', p.revision], p.doi ? ['DOI', 'https://doi.org/' + p.doi] : null, ['URL', urlDePagina(p)]]
    .filter((x) => x && x[1]).map(([k, v]) => `- ${k}: ${textoPlano(v)}`).join('\n');
  return `## ${textoPlano(p.titulo)}\n\n${datos}\n\n${p.bajada ? textoPlano(p.bajada) + '\n\n' : ''}${textoBloques(cuerpo)}`;
}).join('\n\n');
escribir('llms-full.txt', `# Lo Común: texto completo\n\n> Texto completo de locomun.cl para lectura por agentes de IA. Índice breve en ${SITIO}/llms.txt. Licencia CC BY-SA 4.0.\n\n# Secciones del sitio\n\n${seccionesFull}\n\n# Publicaciones\n\n${pubsFull}\n`);

console.log(`Construido: ${pubs.length} publicaciones, ${estudios.length} estudios.`);
