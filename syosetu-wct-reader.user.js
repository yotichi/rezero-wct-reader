// ==UserScript==
// @name         Syosetu → Witch Cult Reader (translation + WCT style)
// @name:es      Syosetu → Witch Cult Reader (traducción + estilo WCT)
// @namespace    https://github.com/yotichi/rezero-wct-reader
// @version      1.18.1
// @description  Restyles ncode.syosetu.com like the old Witch Cult Translations site and translates the index and chapters into any language (free Google, DeepL, or AI with your own key). Can use your own translations (folders, EPUB, PDF, Markdown, GitHub, web).
// @description:es Rediseña ncode.syosetu.com al estilo del antiguo Witch Cult Translations y traduce índice y capítulos a cualquier idioma (Google gratis, DeepL o IA con tu clave). Puede usar tus propias traducciones (carpetas, EPUB, PDF, Markdown, GitHub, web).
// @author       yotichi
// @license      Unlicense
// @homepageURL  https://github.com/yotichi/rezero-wct-reader
// @supportURL   https://github.com/yotichi/rezero-wct-reader/issues
// @updateURL    https://raw.githubusercontent.com/yotichi/rezero-wct-reader/main/syosetu-wct-reader.user.js
// @downloadURL  https://raw.githubusercontent.com/yotichi/rezero-wct-reader/main/syosetu-wct-reader.user.js
// @match        https://ncode.syosetu.com/*
// @match        https://novel18.syosetu.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_addStyle
// @grant        GM_registerMenuCommand
// @connect      translate.googleapis.com
// @connect      api-free.deepl.com
// @connect      api.deepl.com
// @connect      api.openai.com
// @connect      api.anthropic.com
// @connect      api.deepseek.com
// @connect      openrouter.ai
// @connect      api.github.com
// @connect      raw.githubusercontent.com
// @connect      localhost
// @connect      127.0.0.1
// @connect      *
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js
// @require      https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js
// @run-at       document-end
// ==/UserScript==

(function () {
  'use strict';

  /* =====================================================================
   *  Syosetu → Witch Cult Reader — MAPA DEL SCRIPT
   * =====================================================================
   *  Userscript de una sola pieza (IIFE, sin módulos ni build). Todo corre
   *  en el navegador; lo que se guarda vive en GM_setValue (Tampermonkey)
   *  y en IndexedDB. La explicación larga está en DOCUMENTACION.md.
   *
   *  Recorrido de una página:
   *    1. Se lee el estado guardado (S) y se registran los menús de TM.
   *    2. Se declaran todas las funciones y constantes; nada toca el DOM.
   *    3. «ESQUELETO COMÚN» valida la URL, crea #wct-root y decide si es
   *       índice o capítulo.
   *    4. «ARRANQUE», al final, llama a renderIndex() o renderChapter().
   *    5. Si algo falla, el catch del arranque retira .wct-on y el root
   *       para devolver la página original de syosetu.
   *
   *  Mapa de secciones (buscar el título en mayúsculas):
   *    CONFIGURACIÓN ......... S (ajustes en GM), valores por defecto,
   *                            idiomas, arcos, títulos japoneses.
   *    INTERFACE LANGUAGE .... i18n de la interfaz (es → en).
   *    UTILIDADES ............ $, esc, http (GM_xhr), pool, limpiar caché.
   *    GLOSARIO .............. reemplazos de nombres antes de traducir.
   *    MOTORES DE TRADUCCIÓN . Google, DeepL, IA (OpenAI, Claude,
   *                            DeepSeek) y troceado de textos.
   *    FUENTES PROPIAS ....... fuentes locales/web, IndexedDB, lectores
   *                            (MD/TXT/HTML/PDF/EPUB), emparejamiento
   *                            con episodios y búsqueda de candidatos.
   *    CONTROLADOR DE
   *    TRADUCCIÓN POR PARTES . makeTranslator: cola, caché y scroll.
   *    ESTILOS ............... todo el CSS dentro de GM_addStyle.
   *    ESQUELETO COMÚN ....... detección de página, raíz, anuncios, barra
   *                            lateral, opciones de lectura y shell().
   *    PANEL DE AJUSTES ...... formulario de ajustes y CRUD de fuentes.
   *    PÁGINA DE CAPÍTULO .... extraer, pintar, traducir, fuentes, raw.
   *    PÁGINA DE ÍNDICE ...... lista, arcos, anime, traducción, paginado.
   *    ARRANQUE .............. try { renderChapter() | renderIndex() }.
   *
   *  Convenciones que conviene recordar al editar:
   *    · Los textos de la interfaz se escriben en español y se usan como
   *      clave de tr(); si añades uno, añádelo también a UI_EN / UI_EN_RE.
   *    · El contenido de lectura (títulos, párrafos, nombres de arco) no
   *      pasa por tr(): sigue S.lang.
   *    · S.mode = QUÉ mostrar: 'tr' | 'bi' | 'orig'.
   *      S.trMode = CUÁNDO traducir: 'manual' | 'scroll' | 'auto'.
   *    · Las funciones usan `ncode`, `root` y `S` definidos más abajo;
   *      los helpers que dependen de ellos sólo se invocan tras crearlos.
   *    · El HTML dinámico se construye con plantillas; todo dato externo
   *      pasa por esc(). No metas comentarios dentro de los template
   *      literals de CSS/HTML: se pintarían como texto.
   * ===================================================================== */

  /* =========================================================
   *  CONFIGURACIÓN
   * ---------------------------------------------------------
   *  Datos y estado; aquí todavía no se pinta nada:
   *    DEFAULT_GLOSSARY ... glosario de nombres editable en Ajustes.
   *    DEFAULTS ........... valores iniciales de S.
   *    LANGS .............. idiomas ofrecidos en los selectores.
   *    ARCS_BY_NOVEL ...... nombres conocidos de arcos (inglés/español).
   *    LABELS ............. etiquetas de títulos por idioma de lectura.
   *    ANIME_BY_NOVEL ..... «¿Viste el anime?»: arco/capítulo tras cada
   *                         temporada de la novela n2267be.
   *    S .................. estado vivo = DEFAULTS + GM 'settings'.
   *    save() ............. persiste S en GM ('settings').
   *
   *  `ncode` se define en ESQUELETO COMÚN. Los helpers de arcos
   *  (arcLocal, arcNameHTML, arcInline, ensureArcTranslations…) y los de
   *  títulos (parseTitle, prefixLabel…) se ejecutan después de eso.
   *
   *  Ver DOCUMENTACION.md § «Configuración y estado».
   * ========================================================= */

  // Glosario: "japonés = como quieres que aparezca". Se aplica antes de traducir
  // (Google/DeepL) o se le pasa a la IA. Edítalo desde ⚙ Ajustes.
  const DEFAULT_GLOSSARY = [
    '# japonés = traducción  (una por línea, # = comentario)',
    'ナツキ・スバル = Natsuki Subaru',
    '菜月・昴 = Natsuki Subaru',
    'スバル = Subaru',
    'エミリア = Emilia',
    'レム = Rem',
    'ラム = Ram',
    'ベアトリス = Beatrice',
    'ベアトリス様 = Lady Beatrice',
    'ロズワール = Roswaal',
    'パック = Puck',
    'フェルト = Felt',
    'ラインハルト = Reinhard',
    'ロム爺 = Old Man Rom',
    'オットー = Otto',
    'ガーフィール = Garfiel',
    'ペトラ = Petra',
    'フレデリカ = Frederica',
    'クルシュ = Crusch',
    'フェリス = Ferris',
    'ヴィルヘルム = Wilhelm',
    'アナスタシア = Anastasia',
    'ユリウス = Julius',
    'プリシラ = Priscilla',
    'アル = Al',
    'エキドナ = Echidna',
    'サテラ = Satella',
    'ペテルギウス = Petelgeuse',
    'レグルス = Regulus',
    'シリウス = Sirius',
    'ライ = Ley',
    'カペラ = Capella',
    'パトラッシュ = Patrasche',
    'ルグニカ = Lugunica',
    'ヴォラキア = Vollachia',
    'グステコ = Gusteko',
    'カララギ = Kararagi',
    'プレアデス監視塔 = Pleiades Watchtower',
    'シャウラ = Shaula',
    'メィリィ = Meili',
    'エルザ = Elsa',
  ].join('\n');

  const DEFAULTS = {
    enabled: true,
    lang: 'es',
    provider: 'google',     // google | deepl | openai | anthropic | deepseek
    mode: 'tr',             // tr (solo traducción) | bi (bilingüe) | orig (original)
    theme: 'dark',          // dark | light
    fontSize: 19,
    width: 760,
    lineHeight: 1.85,
    // Opciones de lectura (panel estilo WCT, engranaje inferior izquierdo)
    reader: { size: 'default', font: 'default', leading: 'default', spacing: 'default', tracking: 'default', align: 'default', images: 'show', titles: false },
    autoTranslate: true,    // títulos del índice
    trMode: 'manual',
    keepTr: true,
    showAds: true,          // mostrar los anuncios de syosetu dentro del diseño
    sidebar: true,          // barra lateral estilo WCT (buscador + últimas subidas)
    uiLang: 'auto',         // idioma de la interfaz: auto (navegador) | en | es           // recordar capítulos traducidos (si no, la traducción dura sólo la visita)       // capítulos: manual (al pulsar) | scroll (al ir leyendo) | auto (todo al abrir)
    arcNames: 'both',       // both (inglés + traducción) | en (solo inglés) | tr (solo traducción)
    hideTitles: false,
    deeplKey: '',
    llmUrl: 'https://api.openai.com/v1',
    llmKey: '',
    llmModel: 'gpt-4o-mini',
    anthKey: '',
    anthModel: 'claude-haiku-5-5',
    dsKey: '',
    dsModel: 'deepseek-flash',
    glossary: DEFAULT_GLOSSARY,
    useSources: false,
    sources: [],            // fuentes propias (ver ⚙ Ajustes → Fuentes propias)
  };

  const LANGS = [
    ['es', 'Español'], ['en', 'English'], ['pt', 'Português'], ['fr', 'Français'],
    ['de', 'Deutsch'], ['it', 'Italiano'], ['ru', 'Русский'], ['zh-CN', '中文 (简体)'],
    ['zh-TW', '中文 (繁體)'], ['ko', '한국어'], ['id', 'Bahasa Indonesia'],
    ['vi', 'Tiếng Việt'], ['pl', 'Polski'], ['tr', 'Türkçe'], ['ar', 'العربية'],
  ];

  // ---------------------------------------------------------------------
  // NOMBRES DE ARCO
  //  Tabla conocida (sólo n2267be), cachés y helpers de presentación:
  //    arcJaMap/arcEnMap/arcLocKey → GM: 'arcja:ncode', 'arcen:ncode',
  //                                  'arcs:ncode:idioma:proveedor'.
  //    arcEn/arcLocal .............. nombre en inglés / en el idioma leído.
  //    arcNameHTML ................. encabezado del índice (inglés + trad.).
  //    arcInline ................... texto corto de la migaja del capítulo.
  //    ensureArcTranslations ....... rellena los que falten traduciéndolos
  //                                  (japonés → inglés → idioma elegido).
  //  Un arco desconocido se nombra solo con su título japonés traducido.
  // ---------------------------------------------------------------------
  // Nombres conocidos de los arcos (第N章) por novela. Los arcos que no estén aquí
  // (o de otras novelas) se nombran solos: japonés → inglés → idioma elegido.
  const ARCS_BY_NOVEL = { n2267be: {
    1: { en: 'The Tumultuous First Day', es: 'El tumultuoso primer día' },
    2: { en: 'The Turbulent Week', es: 'La semana turbulenta' },
    3: { en: 'Return to the Royal Capital', es: 'Regreso a la Capital Real' },
    4: { en: 'The Everlasting Contract', es: 'El contrato eterno' },
    5: { en: 'The Stars That Engrave History', es: 'Las estrellas que graban la historia' },
    6: { en: 'The Corridor of Memories', es: 'El corredor de los recuerdos' },
    7: { en: 'The Land of Wolves', es: 'La tierra de los lobos' },
    8: { en: 'Vincent Vollachia', es: 'Vincent Vollachia' },
    9: { en: 'Light of the Nameless Star', es: 'La luz de la estrella sin nombre' },
    10: { en: 'Land of the Lion Kings', es: 'La tierra de los reyes león' },
  } };
  const LABELS = {
    es: { frag: 'Fragmento', finale: 'Telón final', extra: 'Extra', special: 'Especial', part1: 'Parte 1', part2: 'Parte 2', arc: 'Arco', ch: 'Capítulo', inter: 'Interludio', prologue: 'Prólogo', side: 'Historia paralela', ep: 'Episodio' },
    en: { frag: 'Fragment', finale: "Curtain's Close", extra: 'Extra', special: 'Special', part1: 'Part 1', part2: 'Part 2', arc: 'Arc', ch: 'Chapter', inter: 'Interlude', prologue: 'Prologue', side: 'Side Story', ep: 'Episode' },
    pt: { frag: 'Fragmento', finale: 'Encerramento', extra: 'Extra', special: 'Especial', part1: 'Parte 1', part2: 'Parte 2', arc: 'Arco', ch: 'Capítulo', inter: 'Interlúdio', prologue: 'Prólogo', side: 'História paralela', ep: 'Episódio' },
    fr: { frag: 'Fragment', finale: 'Tombée du rideau', extra: 'Extra', special: 'Spécial', part1: 'Partie 1', part2: 'Partie 2', arc: 'Arc', ch: 'Chapitre', inter: 'Interlude', prologue: 'Prologue', side: 'Histoire annexe', ep: 'Épisode' },
    it: { frag: 'Frammento', finale: 'Calo del sipario', extra: 'Extra', special: 'Speciale', part1: 'Parte 1', part2: 'Parte 2', arc: 'Arco', ch: 'Capitolo', inter: 'Interludio', prologue: 'Prologo', side: 'Storia extra', ep: 'Episodio' },
    de: { frag: 'Fragment', finale: 'Vorhang', extra: 'Extra', special: 'Spezial', part1: 'Teil 1', part2: 'Teil 2', arc: 'Arc', ch: 'Kapitel', inter: 'Zwischenspiel', prologue: 'Prolog', side: 'Nebengeschichte', ep: 'Episode' },
  };

  // Estado vivo: defaults + ajustes guardados por el usuario en GM.
  // La migración de abajo convierte fuentes antiguas con URL a tipo 'catalog'.
  const S = Object.assign({}, DEFAULTS, GM_getValue('settings', {}));
  // Tipos de versiones anteriores que ya no existen pero tienen URL → catálogo web
  if (Array.isArray(S.sources)) S.sources = S.sources.map((x) => (!['folder', 'local', 'catalog', 'webindex', 'http', 'github', 'template', 'covers'].includes(x.type) && x.cfg && x.cfg.url ? { ...x, type: 'catalog' } : x));
  const L = () => LABELS[S.lang.split('-')[0]] || LABELS.en;
  const baseLang = () => S.lang.split('-')[0];
  // Nota: usan `ncode`, que se define más abajo (sólo se llaman después).
  const ARCS = () => ARCS_BY_NOVEL[ncode] || {};
  // «¿Viste el anime?»: dónde sigue la novela web tras cada temporada (arc = página del arco; ch = capítulo concreto)
  const ANIME_BY_NOVEL = {
    n2267be: [
      { season: 1, arc: 4 },
      { season: 2, arc: 5 },
      { season: 3, arc: 5, ch: '77', ep: 394 },
      { season: 4, arc: 7, ch: '1', ep: 498 },
    ],
  };
  const arcJaMap = () => GM_getValue('arcja:' + ncode, {});   // n → nombre japonés (visto en el índice)
  const arcEnMap = () => GM_getValue('arcen:' + ncode, {});   // n → inglés traducido automáticamente
  const arcLocKey = () => `arcs:${ncode}:${S.lang}:${S.provider}`;
  const arcJa = (n) => arcJaMap()[n] || null;
  const arcEn = (n) => (ARCS()[n] && ARCS()[n].en) || arcEnMap()[n] || null;
  /** Nombre del arco en el idioma elegido: tabla propia → caché traducida → null */
  function arcLocal(n) {
    if (baseLang() === 'en') return arcEn(n);
    const t = ARCS()[n];
    return (t && (t[S.lang] || t[baseLang()])) || GM_getValue(arcLocKey(), {})[n] || null;
  }
  const showLocal = () => S.arcNames !== 'en' && baseLang() !== 'en';
  /** Encabezado del índice para un arco (第N章) */
  function arcNameHTML(n, jaFallback) {
    const en = arcEn(n) || jaFallback || arcJa(n) || '', loc = arcLocal(n);
    if (!showLocal()) return `<span class="wct-arc-name" data-arc-en="${n}">${esc(en)}</span>`;
    if (S.arcNames === 'tr') return `<span class="wct-arc-name" data-arc="${n}">${esc(loc || en)}</span>`;
    return `<span class="wct-arc-name" data-arc-en="${n}">${esc(en)}</span><span class="wct-arc-tr" data-arc="${n}">${esc(loc || '')}</span>`;
  }
  /** Texto corto (ruta superior del capítulo) */
  function arcInline(n) {
    const en = arcEn(n) || arcJa(n) || '', loc = arcLocal(n);
    if (!showLocal()) return en;
    if (S.arcNames === 'tr') return loc || en;
    return loc && loc !== en ? `${en} (${loc})` : en;
  }
  function refreshArcDom(container) {
    for (const el of container.querySelectorAll('[data-arc-en]')) { const n = +el.dataset.arcEn; el.textContent = arcEn(n) || arcJa(n) || ''; }
    for (const el of container.querySelectorAll('[data-arc]')) { const n = +el.dataset.arc; el.textContent = arcLocal(n) || (S.arcNames === 'tr' ? (arcEn(n) || arcJa(n) || '') : ''); }
    for (const el of container.querySelectorAll('[data-arc-inline]')) el.textContent = arcInline(+el.dataset.arcInline);
  }
  /** Completa los nombres que falten: 1) japonés → inglés (arcos nuevos)  2) inglés → idioma elegido */
  async function ensureArcTranslations(nums, container) {
    nums = [...new Set(nums)].filter((n) => n > 0);
    const needEn = nums.filter((n) => !arcEn(n) && arcJa(n));
    if (needEn.length) {
      const { result } = await translateLines(needEn.map(arcJa), null, null, 'ja', 'en');
      const map = arcEnMap();
      needEn.forEach((n, i) => { if (result[i]) map[n] = result[i]; });
      GM_setValue('arcen:' + ncode, map);
      refreshArcDom(container);
    }
    const needLoc = showLocal() ? nums.filter((n) => arcEn(n) && !arcLocal(n)) : [];
    if (needLoc.length) {
      const { result } = await translateLines(needLoc.map(arcEn), null, null, 'en');
      const map = GM_getValue(arcLocKey(), {});
      needLoc.forEach((n, i) => { if (result[i]) map[n] = result[i]; });
      GM_setValue(arcLocKey(), map);
    }
    refreshArcDom(container);
  }


  // ---------------------------------------------------------------------
  // TÍTULOS JAPONESES DE SYOSETU
  //  parseTitle() reconoce «第N章 M『…』», «幕間», «終幕», «番外編»,
  //  «蛇足», «断章», «プロローグ», «リゼロEX» y «特別編», y devuelve una
  //  estructura {kind, arc, num, inner}. kanjiNum() pasa números kanji a
  //  entero; prefixLabel() construye la etiqueta visible traducida
  //  («Arco 4, Capítulo 5»). Es la base para emparejar fuentes propias.
  // ---------------------------------------------------------------------
  const KNUM = { '〇': 0, '零': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  function kanjiNum(s) {
    if (/^\d+$/.test(s)) return +s;
    let n = 0, cur = 0;
    for (const c of s) {
      if (c === '十') { n += (cur || 1) * 10; cur = 0; }
      else if (c in KNUM) cur = KNUM[c];
      else return NaN;
    }
    return n + cur;
  }
  const halfWidth = (s) => s.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  /** Devuelve {kind, arc, num, inner} o null. kind: ch | inter | prologue | arc | side */
  function parseTitle(raw) {
    const s = halfWidth(raw).replace(/\u3000/g, ' ').trim();
    let m;
    const tail = (t) => (t || '').trim();
    const join = (a, t) => (tail(t) ? `${a} ${tail(t)}` : a);
    if ((m = s.match(/^第(.+?)章\s*(\d+)\s*([A-Za-z]?)\s*『(.*)』(.*)$/))) return { kind: 'ch', arc: kanjiNum(m[1]), num: m[2] + m[3], inner: join(m[4], m[5]) };
    if ((m = s.match(/^第(.+?)章\s*(幕間|終幕|番外編|蛇足|断章)\s*『(.*)』(.*)$/))) {
      const k = { '幕間': 'inter', '終幕': 'finale', '番外編': 'side', '蛇足': 'extra', '断章': 'frag' }[m[2]];
      return { kind: k, arc: kanjiNum(m[1]), inner: join(m[3], m[4]) };
    }
    if ((m = s.match(/^プロローグ\s*『(.*)』(.*)$/))) return { kind: 'prologue', inner: join(m[1], m[2]) };
    if ((m = s.match(/^第(.+?)章\s*『(.*)』$/))) return { kind: 'arc', arc: kanjiNum(m[1]), inner: m[2] };
    if ((m = s.match(/^番外編\s*(.*)$/))) return { kind: 'side', inner: m[1].replace(/^『(.*)』$/, '$1') };
    if ((m = s.match(/^リゼロEX\s*『(.*)』(.*)$/i))) {
      const part = /前編/.test(m[2]) ? 1 : /後編/.test(m[2]) ? 2 : 0;
      return { kind: 'ex', part, inner: part ? m[1] : join(m[1], m[2]) };
    }
    if ((m = s.match(/^特別編\s*([上下]?)\s*『(.*)』(.*)$/))) return { kind: 'special', part: m[1] === '上' ? 1 : m[1] === '下' ? 2 : 0, inner: join(m[2], m[3]) };
    return null;
  }
  function prefixLabel(p) {
    const l = L();
    const part = p.part ? ` (${p.part === 1 ? l.part1 : l.part2})` : '';
    switch (p.kind) {
      case 'ch': return `${l.arc} ${p.arc}, ${l.ch} ${p.num}`;
      case 'inter': return `${l.arc} ${p.arc}, ${l.inter}`;
      case 'finale': return `${l.arc} ${p.arc}, ${l.finale}`;
      case 'extra': return `${l.arc} ${p.arc}, ${l.extra}`;
      case 'frag': return `${l.arc} ${p.arc}, ${l.frag || 'Fragment'}`;
      case 'ex': return `Re:Zero EX${part}`;
      case 'special': return `${l.special}${part}`;
      case 'prologue': return l.prologue;
      case 'side': return p.arc ? `${l.arc} ${p.arc}, ${l.side}` : l.side;
      case 'arc': return `${l.arc} ${p.arc}`;
    }
    return '';
  }
  const save = () => GM_setValue('settings', S);

  /* =========================================================
   *  INTERFACE LANGUAGE / IDIOMA DE LA INTERFAZ
   *  UI strings are written in Spanish in the code and used as keys; this table
   *  provides English. The reading content (chapters, arc names, labels such as
   *  "Arc 4, Chapter 5") is NOT touched here: it follows the reading language.
   *  To add a language: copy UI_EN, translate the values and register it in UI_DICTS.
   * ---------------------------------------------------------
   *  Cómo funciona:
   *    uiCode() ........ 'es' | 'en': S.uiLang o el idioma del navegador.
   *    tr(s) ........... traduce una cadena: primero búsqueda exacta en
   *                      UI_EN y, si no, regex de UI_EN_RE (traduciendo
   *                      también los grupos internos que sean a su vez
   *                      cadenas de interfaz).
   *    localize(node) .. traduce nodos de texto y atributos title/placeholder;
   *                      se salta I18N_SKIP (contenido de lectura, campos…).
   *    watchI18n(root) . localize inicial + MutationObserver para lo que se
   *                      cree después (listas, barra de traducción, modales).
   *  El español no usa diccionario: las claves ya están en español.
   *  Para otro idioma: copia UI_EN, traduce los valores y registra el par
   *  { map, re } en UI_DICTS.
   * ========================================================= */
  const UI_EN = {
    // general
    'Ajustes': 'Settings', 'Ajustes de lectura': 'Reading settings', 'Volver arriba': 'Back to top', 'Cambiar tema': 'Toggle theme',
    'Índice': 'Index', '‹ Anterior': '‹ Previous', 'Siguiente ›': 'Next ›', 'Cerrar': 'Close', 'Quitar': 'Remove',
    'Leer más ▾': 'Read more ▾', 'Leer menos ▴': 'Read less ▴', 'Continuar leyendo:': 'Continue reading:',
    'Ocultar títulos (anti-spoilers)': 'Hide titles (spoiler-free)', 'Traducir': 'Translate',
    'Nota del autor (antes del capítulo)': "Author's note (before the chapter)", 'Nota del autor': "Author's note",
    'Abrir ajustes': 'Open settings', '⚠ La fuente': '⚠ The source', '⚠ Las fuentes': '⚠ The sources',
    'no tiene archivos indexados (al actualizar el script el índice se reinicia). Abre ⚙ Ajustes → Fuentes propias y pulsa ⟳.':
      'has no indexed files (updating the script resets the index). Open ⚙ Settings → My sources and press ⟳.',
    // settings: translation
    'Traducción': 'Translation', 'Idioma destino': 'Target language', 'Motor': 'Engine',
    'Cualquier código de idioma ISO (es, en, pt, fr, de, it, ru, zh-CN, ko, ca, eu, gl…).': 'Any ISO language code (es, en, pt, fr, de, it, ru, zh-CN, ko, ca, eu, gl…).',
    'es, en, pt, fr…': 'es, en, pt, fr…', 'Google Translate (gratis)': 'Google Translate (free)', 'DeepL (API key)': 'DeepL (API key)',
    'IA compatible OpenAI (OpenAI, OpenRouter, DeepSeek, LM Studio…)': 'OpenAI-compatible AI (OpenAI, OpenRouter, DeepSeek, LM Studio…)',
    'Claude (API de Anthropic)': 'Claude (Anthropic API)', 'IA (OpenAI compatible)': 'AI (OpenAI-compatible)', 'La cuenta gratuita de DeepL API da 500.000 caracteres/mes.': 'The free DeepL API plan gives 500,000 characters/month.',
    'URL base': 'Base URL', 'Modelo': 'Model',
    'Ej.: https://openrouter.ai/api/v1 o http://localhost:1234/v1. Si un bloque falla, se usa Google para ese bloque.': 'E.g. https://openrouter.ai/api/v1 or http://localhost:1234/v1. If a block fails, Google is used for that block.',
    'La clave se crea en platform.deepseek.com. «deepseek-flash» es rápido y barato; si un bloque falla, se usa Google para ese bloque.': 'Create the key at platform.deepseek.com. “deepseek-flash” is fast and cheap; if a block fails, Google is used for that block.',
    'Nombres de los arcos': 'Arc names', 'Inglés + traducción': 'English + translation', 'Solo inglés': 'English only', 'Solo traducción': 'Translation only',
    'Traducir capítulos': 'Translate chapters', 'Al pulsar el botón (dentro del capítulo)': 'When I press the button (inside the chapter)',
    'Por partes, al ir leyendo': 'Bit by bit, as I read', 'Todo al abrir el capítulo': 'Everything when the chapter opens',
    'Recordar capítulos traducidos': 'Remember translated chapters',
    'Si lo desactivas, la traducción dura sólo mientras estás en la página. En cada capítulo puedes usar «Quitar traducción».': 'If off, a translation only lasts while you stay on the page. In each chapter you can use “Remove translation”.',
    'Traducir títulos del índice': 'Translate index titles', 'Idioma de la interfaz': 'Interface language', 'Automático (navegador)': 'Automatic (browser)',
    // settings: reading
    'Lectura': 'Reading', 'Mostrar': 'Show', 'Solo traducción ': 'Translation only', 'Bilingüe (traducción + japonés)': 'Bilingual (translation + Japanese)',
    'Solo japonés': 'Japanese only', 'Tema': 'Theme', 'Oscuro (WCT)': 'Dark (WCT)', 'Claro (WCT)': 'Light (WCT)',
    'Tamaño de letra': 'Font size', 'Interlineado': 'Line spacing', 'Ancho del texto': 'Text width',
    // settings: sources
    'Fuentes propias': 'My sources', 'Usar mis fuentes': 'Use my sources',
    'Si un capítulo está en tus fuentes, se muestra en lugar de la traducción automática (prioridad: de arriba hacia abajo). Si la fuente está en otro idioma, se traduce desde ella.':
      'If a chapter is in your sources, it is shown instead of the machine translation (priority: top to bottom). If the source is in another language, it is translated from it.',
    'Todavía no tienes fuentes.': "You don't have any sources yet.", '➕ Añadir fuente': '➕ Add source', 'Añadir fuente': 'Add source',
    'Tipo': 'Type', 'Nombre': 'Name', 'Ej.: WN WCT': 'E.g. WN WCT', 'Idioma de la fuente': 'Source language',
    'Si no es mi idioma': "If it isn't my language", 'Traducir desde la fuente': 'Translate from the source', 'Mostrar tal cual': 'Show as is',
    'Carpeta vinculada (lee del disco, sin copiar)': 'Linked folder (reads from disk, no copy)', 'Carpeta local (copia en el navegador)': 'Local folder (copy in the browser)',
    'Catálogo web (lector con catálogo incrustado)': 'Web catalog (reader site with embedded catalog)', 'Servidor / web con listado': 'Server / web with file listing',
    'Repositorio GitHub': 'GitHub repository', 'Plantilla web (URL por capítulo)': 'Web template (URL per chapter)',
    'Recomendado en Chrome/Edge: el script sólo guarda los': 'Recommended in Chrome/Edge: the script only stores the',
    'nombres': 'names',
    'de los archivos y lee cada uno directo del disco cuando abres su capítulo. Nada se copia. Tras reiniciar el navegador puede pedirte permiso de nuevo con un clic.':
      'of the files and reads each one straight from disk when you open its chapter. Nothing is copied. After restarting the browser it may ask for permission again with one click.',
    'Elige una carpeta (con subcarpetas si quieres). Se reconocen .md, .txt, .html, .pdf y .epub cuyo nombre indique arco y capítulo ("Arc 5 Chapter 14", "Arc_7/…/Chapter_59B", "Interlude", "Curtain\'s Close"…). Se guarda una copia en el navegador; si cambias archivos usa ⟳. Las carpetas sincronizadas (Google Drive, OneDrive, Dropbox) también sirven.':
      'Choose a folder (subfolders are fine). .md, .txt, .html, .pdf and .epub files whose name shows the arc and chapter are recognized ("Arc 5 Chapter 14", "Arc_7/…/Chapter_59B", "Interlude", "Curtain\'s Close"…). A copy is kept in the browser; if you change files use ⟳. Synced folders (Google Drive, OneDrive, Dropbox) work too.',
    'URL del sitio': 'Site URL',
    'Para sitios de lectura cuya página principal incluye la lista de capítulos (id, carpeta y título). Sólo se lee esa lista; cada capítulo se descarga cuando lo abres. Se actualiza solo una vez al día. Usa sitios que tengas permiso de leer.':
      'For reading sites whose main page includes the chapter list (id, folder and title). Only that list is read; each chapter is downloaded when you open it. It refreshes itself once a day. Use sites you are allowed to read.',
    'Rutas avanzadas': 'Advanced paths', 'Texto': 'Text', 'Imagen': 'Image', 'Página': 'Page',
    'Variables: {base} (dominio), {id}, {imageId}. Déjalas vacías para usar las de ejemplo.': 'Variables: {base} (domain), {id}, {imageId}. Leave them empty to use the examples.',
    'Una carpeta servida con listado de archivos. Ej.: abre una terminal en la carpeta y ejecuta': 'A folder served with a file listing. E.g. open a terminal in the folder and run',
    '. Sirve también un NAS o tu propio sitio.': '. A NAS or your own site also works.',
    'Repositorio': 'Repository', 'Rama': 'Branch', 'Subcarpeta': 'Subfolder', 'Token': 'Token', 'usuario/repositorio': 'user/repository',
    '(la predeterminada)': '(default)', '(opcional)': '(optional)', 'sólo para repos privados': 'only for private repos',
    'Selector del texto': 'Text selector', 'Selector del título': 'Title selector', 'h1.entry-title (opcional)': 'h1.entry-title (optional)',
    'Variables: {arc} {ch} {CH} {ep} (n.º de episodio en syosetu) {ncode} {kind}. Sólo capítulos numerados, salvo que uses {ep}.': 'Variables: {arc} {ch} {CH} {ep} (syosetu episode no.) {ncode} {kind}. Numbered chapters only, unless you use {ep}.',
    'Más prioridad': 'Higher priority', 'Menos prioridad': 'Lower priority', 'Desactivar': 'Disable', 'Activar': 'Enable',
    'Reimportar / volver a escanear': 'Re-import / rescan', 'por URL': 'by URL', 'tal cual': 'as is',
    'Glosario de nombres': 'Name glossary', 'Formato': 'Format', 'japonés = traducción': 'Japanese = translation',
    '. Mantiene los nombres consistentes entre capítulos.': '. Keeps names consistent across chapters.',
    'Ver página original': 'View original page', 'Borrar caché': 'Clear cache', 'Guardar y traducir': 'Save and translate',
    'Escaneando…': 'Scanning…', 'Vinculando carpeta…': 'Linking folder…',
    'Escribe una URL que empiece con http:// o https://': 'Type a URL that starts with http:// or https://',
    'Escribe el repositorio como usuario/repositorio': 'Type the repository as user/repository',
    // chapter
    'Traducción automática:': 'Machine translation:', 'Traducción:': 'Translation:', 'archivo suelto': 'single file',
    'Mi fuente': 'My source', 'Traducción automática': 'Machine translation', '🔍 Buscar archivo': '🔍 Find file', 'Buscar el archivo a mano': 'Find the file manually',
    'Elegir fuente': 'Choose source', 'No encontré este capítulo en tus fuentes.': "I couldn't find this chapter in your sources.",
    'Buscando en tus fuentes…': 'Searching your sources…', 'Cargando tu fuente…': 'Loading your source…', '(La fuente está vacía)': '(The source is empty)',
    'ver en el sitio': 'view on the site', 'Permitir acceso': 'Allow access', '— elegir —': '— choose —',
    'Este archivo tiene varias secciones. ¿Cuál corresponde a este episodio?': 'This file has several sections. Which one is this episode?',
    'Traducir este capítulo': 'Translate this chapter', 'Cuándo traducir': 'When to translate', 'Idioma': 'Language',
    'Al pulsar': 'On demand', 'Al ir leyendo': 'As I read', 'Todo al abrir': 'All on open',
    'Traducir capítulo': 'Translate chapter', 'Opciones de lectura': 'Reading options', 'Texto': 'Text', 'Estilo de lectura': 'Reading style', 'Predeterminado': 'Default', 'Cómodo': 'Comfortable', 'Letra grande': 'Large print', 'Para dislexia': 'Dyslexia friendly', 'Compacto': 'Compact',
    'Tamaño de texto': 'Text size', 'Fuente': 'Font', 'Predeterminada': 'Default', 'Ajuste fino': 'Fine tune', 'Interlineado': 'Line height', 'Ajustado': 'Snug', 'Amplio': 'Roomy', 'Muy amplio': 'Loose',
    'Espaciado entre párrafos': 'Paragraph spacing', 'Espaciado entre letras': 'Letter spacing', 'Ancho': 'Wide', 'Alineación': 'Alignment', 'Del tema': 'Theme', 'Izquierda': 'Left', 'Justificado': 'Justified',
    'Evitar spoilers': 'Avoid spoilers', 'Imágenes': 'Images', 'Mostrar todas': 'Show all', 'Ocultar la primera': 'Hide first', 'Ocultar todas': 'Hide all',
    'Las imágenes ocultas se ven borrosas. Toca una para verla hasta que salgas de la página.': 'Hidden images are blurred. Tap one to show it until you leave the page.',
    'Ocultar títulos en Últimas subidas': 'Hide titles in Recent Posts', 'Tema': 'Theme', 'Sistema': 'System', 'Claro': 'Light', 'Oscuro': 'Dark', 'Restablecer todo': 'Reset everything', 'Cerrar': 'Close',
    'Tamaño de letra, fuente, interlineado y más: en «Opciones de lectura» (engranaje de abajo a la izquierda).': 'Text size, font, line height and more: in “Reading options” (gear at the bottom left).', 'Una línea por arco: «número = dirección de la imagen» (también vale «Arco 6: …»). El archivo en la web puede ser un .txt así o un JSON {"6": "https://…"}; sus rutas relativas se toman desde el propio archivo. Esta fuente no trae capítulos: sólo pone la imagen de cada arco. Puedes editarla después con ✎.': 'One line per arc: “number = image address” (“Arc 6: …” also works). The file on the web can be a .txt like that or a JSON {"6": "https://…"}; its relative paths are taken from the file itself. This source has no chapters: it only sets the image of each arc. You can edit it later with ✎.', 'Ver original': 'Show original', 'Ver traducción': 'Show translation', '📜 Ver original': '📜 Show original', '¿Viste el anime?': 'Watched the anime?', 'Retoma la historia justo donde terminó tu temporada.': 'Pick up the story right where your season ended.', 'Portadas de arcos (sólo imágenes)': 'Arc covers (images only)', 'Lista': 'List', 'o un archivo de lista en la web': 'or a list file on the web', 'Editar la lista de portadas': 'Edit the cover list', 'Guardar portadas': 'Save covers', 'Portadas': 'Covers',
    'Escribe al menos una línea (p. ej. «6 = https://…/arc6.jpg») o la dirección de un archivo de lista.': 'Write at least one line (e.g. “6 = https://…/arc6.jpg”) or the address of a list file.', '🖼 Imagen del arco…': '🖼 Arc image…', 'Dirección de la imagen (https://…):': 'Image address (https://…):', 'Últimas subidas': 'Recent Posts', 'Ocultar títulos': 'Hide Titles', 'Buscar': 'Search', 'Ej.: 6-29, 50, #403, Rem…': 'E.g.: 6-29, 50, #403, Rem…', 'Sin resultados.': 'No results.', 'Cargando…': 'Loading…', 'Barra lateral (buscador y últimas subidas)': 'Sidebar (search and recent posts)', 'Arcos:': 'Arcs:', 'Índice completo': 'Full index', 'Ver todo el arco': 'See the whole arc', 'Cargando índice…': 'Loading index…', '⏸ Detener': '⏸ Stop', '▶ Traducir al ir leyendo': '▶ Translate as I read', '▶ Seguir traduciendo al leer': '▶ Resume translating as I read', 'Dejar de traducir (lo ya traducido se queda)': 'Stop translating (what is already translated stays)', 'Traducir el resto': 'Translate the rest', '✓ Traducido': '✓ Translated', 'Traduciendo…': 'Translating…',
    'Quitar traducción': 'Remove translation', 'Volver al texto original y borrar lo guardado de este capítulo': 'Go back to the original text and delete what was saved for this chapter',
    'Esta fuente está configurada como «tal cual»: sólo se traduce si pulsas el botón.': 'This source is set to “as is”: it is only translated when you press the button.',
    'Ese motor necesita una clave: ponla en ⚙ Ajustes → Traducción.': 'That engine needs a key: add it in ⚙ Settings → Translation.',
    '(sólo si pulsas)': '(only when you press)',
    // finder
    'Buscar archivo': 'Find file', 'Buscar…': 'Search…', 'Sin resultados.': 'No results.',
    'Busca por palabras del nombre o la carpeta (ej.:': 'Search by words in the file or folder name (e.g.',
    '). Sólo se busca en nombres: no se abre ningún archivo hasta que eliges uno.': '). Only names are searched: no file is opened until you pick one.',
    'Quitar vínculo manual': 'Remove manual link', 'Abrir un archivo del equipo…': 'Open a file from this device…',
    // errors / status
    'Error de red': 'Network error', 'Tiempo de espera agotado': 'Request timed out',
    'Falta la API key de DeepL (⚙ Ajustes)': 'DeepL API key missing (⚙ Settings)', 'Falta la API key de la IA (⚙ Ajustes)': 'AI API key missing (⚙ Settings)',
    'Falta la API key de Anthropic (⚙ Ajustes)': 'Anthropic API key missing (⚙ Settings)', 'Falta la API key de DeepSeek (⚙ Ajustes)': 'DeepSeek API key missing (⚙ Settings)',
    'No encontré ese capítulo dentro del archivo': "I couldn't find that chapter inside the file", 'El archivo no tiene texto legible': 'The file has no readable text',
    'No se pudo cargar el lector de PDF (pdf.js)': "The PDF reader (pdf.js) couldn't be loaded", 'El EPUB no es un ZIP válido': 'The EPUB is not a valid ZIP',
    'Compresión no soportada dentro del EPUB': 'Unsupported compression inside the EPUB', 'No encontré un catálogo de capítulos en esa página': "I couldn't find a chapter catalog on that page",
    'Falta la URL del sitio': 'The site URL is missing', 'No hay carpeta vinculada': 'There is no linked folder',
    'Hay que volver a permitir el acceso a la carpeta': 'Folder access must be allowed again',
    'La carpeta ya no está vinculada (⟳ en Ajustes)': 'The folder is no longer linked (⟳ in Settings)',
    'El archivo ya no está en la copia (⟳ para reimportar)': 'The file is no longer in the copy (⟳ to re-import)',
    'Transacción abortada': 'Transaction aborted',
    'Publicidad · syosetu': 'Advertisement · syosetu', 'https://sitio.com/arc-{arc}-chapter-{ch}/': 'https://site.com/arc-{arc}-chapter-{ch}/', 'Mostrar anuncios de syosetu': 'Show syosetu ads',
    'Syosetu aloja la novela gratis; así sus anuncios se ven en tu lectura, en los mismos lugares que en la página original.': 'Syosetu hosts the novel for free; this shows its ads while you read, in the same places as on the original page.',
    'Esta traducción es de': 'This translation is from', 'Si te gusta, visita y apoya su sitio:': 'If you like it, visit and support their site:',
    '↗ Leer este capítulo en su sitio': '↗ Read this chapter on their site', '↗ Leer en su sitio': '↗ Read on their site',
    'Abrir este capítulo en el sitio de la traducción': "Open this chapter on the translator's site",
    'Raw': 'Raw', '📜 Raw': '📜 Raw', '📜 Raw — japonés original (syosetu)': '📜 Raw — original Japanese (syosetu)', 'Ver el texto japonés original': 'View the original Japanese text',
    'Mostrando el texto original en japonés (raw).': 'Showing the original Japanese text (raw).', 'Volver a la traducción': 'Back to the translation',
    'Texto original (raw):': 'Original text (raw):', 'japonés': 'Japanese',
    'Sitio web con índice de capítulos': 'Website with a chapter index', 'Página de la serie': 'Series page', 'Opciones avanzadas': 'Advanced options',
    'Excluir enlaces que contengan': 'Exclude links containing', 'Selector de la lista': 'List selector', 'main ul (opcional)': 'main ul (optional)',
    'Déjalas vacías para la detección automática. «Contener» y «Excluir» aceptan varios textos separados por comas. «Selector de la lista» (CSS) limita la búsqueda a una zona de la página. Usa 🔍 Probar para ver el resultado antes de añadir.': 'Leave them empty for automatic detection. “Contain” and “Exclude” accept several texts separated by commas. “List selector” (CSS) limits the search to one area of the page. Use 🔍 Test to see the result before adding.',
    '📋 Importar una configuración': '📋 Import a configuration', 'Pega una configuración copiada con ⇪ (tuya o de otra persona). Sólo rellena el formulario: revisa los datos y luego pulsa Probar o Añadir fuente.': 'Paste a configuration copied with ⇪ (yours or someone else’s). It only fills in the form: check the data, then press Test or Add source.',
    'Rellenar el formulario': 'Fill in the form', '🔍 Probar': '🔍 Test', 'Probando…': 'Testing…', 'Guardar y volver a escanear': 'Save and rescan',
    'Editar las opciones de este sitio': 'Edit this site’s options', 'Copiar la configuración para compartirla': 'Copy the configuration to share it',
    'capítulos reconocidos': 'chapters recognized', 'sin reconocer': 'not recognized', 'portadas': 'covers', 'enlaces o archivos revisados': 'links or files checked',
    'Arco': 'Arc', 'Capítulos': 'Chapters', 'Ejemplos': 'Examples', 'Sin arco': 'No arc', 'Sin reconocer': 'Not recognized', 'Cap.': 'Ch.', 'Compilación': 'Compilation',
    'Interludio': 'Interlude', 'Final': 'Finale', 'Prólogo': 'Prologue', 'Extra': 'Extra', 'Historia paralela': 'Side story', 'Fragmento': 'Fragment',
    'No se reconoció ningún capítulo. Prueba con las opciones avanzadas.': 'No chapter was recognized. Try the advanced options.',
    'Este tipo de fuente no tiene vista previa.': 'This source type has no preview.', 'Configuración copiada (sin el token).': 'Configuration copied (without the token).',
    'Configuración copiada. Pégala donde quieras compartirla.': 'Configuration copied. Paste it wherever you want to share it.', 'Copia esta configuración:': 'Copy this configuration:',
    'Eso no parece una configuración válida (JSON).': "That doesn't look like a valid configuration (JSON).", 'La configuración no tiene un tipo de fuente conocido.': "The configuration doesn't have a known source type.",
    'Las fuentes de carpetas de tu equipo no se pueden importar: añádelas eligiendo la carpeta.': "Sources from folders on your computer can't be imported: add them by choosing the folder.",
    'Ese tipo de fuente no está disponible en este navegador.': "That source type isn't available in this browser.",
    'Formulario rellenado: revisa los datos y pulsa 🔍 Probar o Añadir fuente.': 'Form filled in: check the data and press 🔍 Test or Add source.',
    'No quedó ningún enlace con esos filtros': 'No links left with those filters',
    'Los enlaces deben contener': 'Links must contain', '(automático)': '(automatic)', 'No encontré enlaces a capítulos en esa página': "I couldn't find chapter links on that page",
    'La página que lista los capítulos. El script detecta los enlaces y el arco de cada uno (por la dirección, el texto o el encabezado de su sección, p. ej. «Volume 2 | Arc 2»). Cada capítulo se descarga sólo cuando lo abres y el texto se extrae solo. Se actualiza una vez al día. Usa sitios que tengas permiso de leer.':
      'The page that lists the chapters. The script detects the links and the arc of each one (from the address, the link text or its section heading, e.g. “Volume 2 | Arc 2”). Each chapter is downloaded only when you open it and its text is extracted automatically. It refreshes once a day. Use sites you are allowed to read.',
    '❌ Desactivar': '❌ Disable', '✅ Activar': '✅ Enable', '🗑 Borrar caché de traducciones': '🗑 Clear translation cache',
    '✦ Volver a Witch Cult Reader': '✦ Back to Witch Cult Reader', '¿En qué idioma está este archivo? (código: en, es, ja…)': 'What language is this file in? (code: en, es, ja…)',
  };
  const UI_EN_RE = [
    [/^El selector de la lista no es válido: (.*)$/, 'The list selector is not valid: $1'], [/^El selector de la lista no encontró enlaces: (.*)$/, 'The list selector found no links: $1'],
    [/^Traduciendo… (\d+)\/(\d+)$/, 'Translating… $1/$2'], [/^⏳ Google pidió una pausa; sigo en (\d+) s…$/, '⏳ Google asked for a pause; resuming in $1 s…'],
    [/^⚠ Google limitó las traducciones por un rato \(HTTP 429\)\. Espera unos minutos o usa otro motor\.$/, '⚠ Google is limiting translations for a while (HTTP 429). Wait a few minutes or use another engine.'], [/^(\d+)\/(\d+) traducidos$/, '$1/$2 translated'],
    [/^(\d+) archivos$/, '$1 files'], [/^(\d+) capítulos$/, '$1 chapters'], [/^Cargar los (\d+) índices$/, 'Load all $1 index pages'],
    [/^Traduciendo índice… (\d+)\/(\d+)$/, 'Translating index… $1/$2'], [/^(\d+) episodios$/, '$1 episodes'], [/^Tras la temporada (\d+)$/, 'After Season $1'], [/^(\d+) portadas$/, '$1 covers'], [/^«(.+)»: (\d+) portadas de arco\.$/, '“$1”: $2 arc covers.'],
    [/^Imagen del (.+?):\n\n1 = Elegir un archivo de tu equipo\n2 = Pegar una dirección \(URL\) de imagen\n3 = Automática \(la que haya en tus fuentes\)\n4 = Sin imagen$/, 'Image for $1:\n\n1 = Choose a file from your computer\n2 = Paste an image address (URL)\n3 = Automatic (whatever is in your sources)\n4 = No image'],
    [/^No encontré una imagen del (.+?) en tus fuentes\. Nómbrala por ejemplo «(.+?)», «(.+?)» o «cover\.jpg» dentro de la carpeta del arco, y pulsa ⟳ en la fuente\.$/, 'No image for $1 found in your sources. Name it e.g. “$2”, “$3” or “cover.jpg” inside the arc folder, and press ⟳ on the source.'],
    [/^No se pudo cargar el índice: (.*)$/, 'Could not load the index: $1'], [/^(.+): este arco aún no aparece en el índice\.$/, '$1: this arc is not in the index yet.'], [/^Cargando índice… (\d+)\/(\d+)$/, 'Loading index… $1/$2'],
    [/^Algunos bloques fallaron: (.*)$/, 'Some blocks failed: $1'], [/^Episodio (\d+) ›$/, 'Episode $1 ›'], [/^por (.+)$/, 'by $1'],
    [/^En tus fuentes: (.*)$/, 'In your sources: $1'], [/^(.*) \(compilación\)$/, '$1 (compilation)'],
    [/^Revisé (\d+) compilación\(es\) \((.*)\) y ninguna trae este episodio\. Si sabes cuál es, usa 🔍 Buscar archivo\.$/, 'I checked $1 compilation(s) ($2) and none contains this episode. If you know which one it is, use 🔍 Find file.'],
    [/^⚠ No se pudo leer «(.*)» \((.*)\)\. Si moviste o cambiaste archivos, usa ⟳ en Ajustes → Fuentes propias\.$/, "⚠ Couldn't read “$1” ($2). If you moved or changed files, use ⟳ in Settings → My sources."],
    [/^🔒 Para leer «(.*)» hay que volver a permitir el acceso\.$/, '🔒 To read “$1”, access must be allowed again.'],
    [/^«(.+)»: (\d+) capítulos reconocidos \((\d+) archivos legibles de (\d+)\)\.(.*)$/, '“$1”: $2 chapters recognized ($3 readable files out of $4).$5'],
    [/^ \(GitHub truncó el árbol: usa una subcarpeta\)$/, ' (GitHub truncated the tree: use a subfolder)'],
    [/^Fuente «(.+)» añadida\.$/, 'Source “$1” added.'], [/^Importando (\d+) archivos…$/, 'Importing $1 files…'],
    [/^Error: (.*)$/, 'Error: $1'], [/^No se pudo leer tu fuente: (.*)$/, "Couldn't read your source: $1"], [/^Permiso denegado: (.*)$/, 'Permission denied: $1'],
    [/^\((.+)\) → (.+) con (.+?)(?: \(sólo si pulsas\))?$/, (m, a, b, c) => `(${a}) → ${b} with ${c}${/sólo si pulsas/.test(m) ? ' (only when you press)' : ''}`],
    [/^(.+) → (.+)$/, null], // "Google Translate → Spanish": ya está bien
    [/^Tu fuente está en (.+), igual que tu idioma de lectura: no hace falta traducir\.$/, 'Your source is in $1, the same as your reading language: no need to translate.'],
    [/^La fuente está marcada como (.+), pero el texto parece (.+)\.$/, 'The source is labeled $1, but the text looks like $2.'],
    [/^(.+) \(falta clave\)$/, '$1 (key missing)'], [/^La IA devolvió (.+) líneas en vez de (\d+)$/, 'The AI returned $1 lines instead of $2'],
    [/^Falta dentro del EPUB: (.*)$/, 'Missing inside the EPUB: $1'], [/^Caché borrada \((\d+) entradas\)\.$/, 'Cache cleared ($1 entries).'],
    [/^¿Quitar la fuente «(.+)»\? Se borra la copia guardada en el navegador \(tus archivos originales no se tocan\)\.$/, 'Remove the source “$1”? The copy saved in the browser is deleted (your original files are not touched).'],
    [/^No se pudo leer tus fuentes \((.*)\)\. Uso traducción automática\.$/, "Couldn't read your sources ($1). Using machine translation."],
  ];
  const UI_DICTS = { en: { map: UI_EN, re: UI_EN_RE } };
  function uiCode() {
    const v = S.uiLang || 'auto';
    if (v !== 'auto') return v;
    const nav = ((navigator.languages && navigator.languages[0]) || navigator.language || 'en').toLowerCase();
    return nav.startsWith('es') ? 'es' : 'en';
  }
  /** Translates one UI string (Spanish key) into the interface language. */
  function tr(s) {
    const d = UI_DICTS[uiCode()];
    if (!d || s == null) return s;
    const m = String(s).match(/^(\s*)([\s\S]*?)(\s*)$/);
    const core = m[2].replace(/\s+/g, ' ');
    if (!core) return s;
    let out = d.map[core];
    if (out == null) for (const [re, rep] of d.re) {
      if (!re.test(core)) continue;
      if (rep == null) break;
      // También se traducen las partes internas (p. ej. un mensaje de error dentro de otro)
      out = core.replace(re, (...args) => {
        const groups = args.slice(1, -2).map((g) => (g == null ? g : tr(g)));
        return typeof rep === 'function' ? rep(args[0], ...groups) : rep.replace(/\$(\d)/g, (x, n) => (groups[n - 1] ?? ''));
      });
      break;
    }
    return out == null ? s : m[1] + out + m[3];
  }
  // Lo que es contenido de lectura (no se traduce aquí)
  const I18N_SKIP = '.wct-season .next, .wct-side li a, .wct-side time, .wct-source-view, .wct-p, .wct-text, .wct-list a, .wct-arc-name, .wct-arc-tr, .wct-section-title, .wct-tr-title, .wct-summary, [data-k], .wct-tr-inline, textarea, .file, .wct-find-item b, .wct-find-item small, .wct-orig, .wct-brand span, .wct-crumb, .wct-meta, .wct-src-item b';
  function localize(node) {
    if (uiCode() === 'es' || !node) return;
    const doText = (t) => { const el = t.parentElement; if (!el || el.closest(I18N_SKIP)) return; const v = tr(t.nodeValue); if (v !== t.nodeValue) t.nodeValue = v; };
    const doAttrs = (el) => { if (el.closest(I18N_SKIP)) return; for (const a of ['title', 'placeholder']) { const v = el.getAttribute(a); if (v) { const nv = tr(v); if (nv !== v) el.setAttribute(a, nv); } } };
    if (node.nodeType === 3) return doText(node);
    if (node.nodeType !== 1) return;
    doAttrs(node);
    node.querySelectorAll('[title], [placeholder]').forEach(doAttrs);
    const tw = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let t; const list = []; while ((t = tw.nextNode())) list.push(t);
    list.forEach(doText);
  }
  function watchI18n(rootEl) {
    if (uiCode() === 'es') return;
    localize(rootEl);
    new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'childList') m.addedNodes.forEach(localize);
        else if (m.type === 'characterData') localize(m.target);
        else if (m.type === 'attributes') localize(m.target);
      }
    }).observe(rootEl, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder'] });
  }

  GM_registerMenuCommand(tr(S.enabled ? '❌ Desactivar' : '✅ Activar') + ' Witch Cult Reader', () => {
    S.enabled = !S.enabled; save(); location.reload();
  });
  GM_registerMenuCommand(tr('🗑 Borrar caché de traducciones'), clearCache);

  if (!S.enabled) return;

  /* =========================================================
   *  UTILIDADES
   * ---------------------------------------------------------
   *  $ / $$ ............... querySelector / querySelectorAll a array.
   *  esc(s) ............... escapa & < > " ' para insertar en HTML.
   *  txt(el) .............. textContent con espacios normalizados.
   *  hash(s) .............. djb2 → base36; identifica textos en cachés.
   *  uiLang(code) ......... nombre del idioma en el idioma de la interfaz.
   *  langName(code) ....... nombre del idioma en inglés (prompts de IA).
   *  httpMsg(r) ........... error corto a partir de una respuesta HTTP.
   *  http(opts) ........... promesa sobre GM_xmlhttpRequest (timeout 90 s;
   *                         rechaza con Error + .status si no es 2xx).
   *  pool(items,n,fn) ..... N workers concurrentes conservando el orden.
   *  clearCache() ......... borra las claves GM ch:*, idx:* y src:* y avisa.
   * ========================================================= */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

  /** Nombre del idioma en el idioma de lectura (para mostrar). langName() queda en inglés para los prompts. */
  function uiLang(code) {
    const ui = uiCode();
    try { const n = new Intl.DisplayNames([ui], { type: 'language' }).of(code); return n ? n.charAt(0).toLocaleUpperCase(ui) + n.slice(1) : code; } catch { return langName(code); }
  }
  function langName(code) {
    try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code; } catch { return code; }
  }

  // Mensaje de error corto: nunca volcar páginas HTML enteras en la barra
  function httpMsg(r) {
    const t = (r.responseText || '').trim();
    if (/^</.test(t)) { const m = t.match(/<title[^>]*>([^<]{1,80})<\/title>/i); return `HTTP ${r.status}${m ? ' (' + m[1].trim() + ')' : ''}`; }
    return `HTTP ${r.status}${t ? ': ' + t.replace(/\s+/g, ' ').slice(0, 160) : ''}`;
  }
  function http(opts) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        timeout: 90000, ...opts,
        onload: (r) => (r.status >= 200 && r.status < 300) ? resolve(r)
          : reject(Object.assign(new Error(httpMsg(r)), { status: r.status })),
        onerror: () => reject(new Error('Error de red')),
        ontimeout: () => reject(new Error('Tiempo de espera agotado')),
      });
    });
  }

  async function pool(items, n, fn) {
    const out = new Array(items.length); let i = 0;
    const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
    });
    await Promise.all(workers);
    return out;
  }

  function clearCache() {
    let n = 0;
    for (const k of GM_listValues()) if (k.startsWith('ch:') || k.startsWith('idx:') || k.startsWith('src:')) { GM_deleteValue(k); n++; }
    alert(tr(`Caché borrada (${n} entradas).`));
  }

  /* =========================================================
   *  GLOSARIO
   * ---------------------------------------------------------
   *  glossary() lee S.glossary («japonés = traducción», una por línea,
   *  # = comentario), ordena las entradas de más larga a más corta y
   *  compila cada una a regex. En katakana exige límites para no
   *  sustituir ラム dentro de プログラム. El resultado se memoiza
   *  mientras no cambie S.glossary.
   *  applyGlossary(t) aplica los reemplazos. Google y DeepL traducen el
   *  texto ya sustituido; las IA reciben además la lista en llmPrompt().
   *  Se edita en Ajustes → «Glosario de nombres».
   * ========================================================= */
  const KATA = '\\u30A1-\\u30FA\\u30FC';
  let _gl = null, _glSrc = null;
  function glossary() {
    if (_gl && _glSrc === S.glossary) return _gl;
    _glSrc = S.glossary;
    _gl = S.glossary.split('\n').map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && l.includes('='))
      .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })
      .filter(([a, b]) => a && b)
      .sort((x, y) => y[0].length - x[0].length)
      .map(([ja, tr]) => {
        const e = ja.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        // Para nombres en katakana, evita reemplazar dentro de otras palabras (p. ej. ラム en プログラム)
        const re = /^[\u30A1-\u30FC]+$/.test(ja) ? new RegExp(`(?<![${KATA}])${e}(?![${KATA}])`, 'g') : new RegExp(e, 'g');
        return { ja, tr, re };
      });
    return _gl;
  }
  const applyGlossary = (t) => glossary().reduce((acc, g) => acc.replace(g.re, g.tr), t);

  /* =========================================================
   *  MOTORES DE TRADUCCIÓN
   * ---------------------------------------------------------
   *  GQ / gQueue ......... cola global para el Google gratuito: una
   *                        petición cada 500 ms y esperas crecientes
   *                        [8,20,45,90] s ante HTTP 429/503. GQ.until
   *                        frena a todos; GQ.subs notifica a las barras
   *                        para mostrar «⏳ Google pidió una pausa…».
   *  googleOne/googleBatch  translate.googleapis.com (POST y, si el
   *                        texto es corto, reintento GET). Si Google
   *                        fusiona líneas, las traduce una a una.
   *  deeplBatch .......... api-free.deepl.com o api.deepl.com/v2/translate.
   *  openaiBatch ......... S.llmUrl + /chat/completions (OpenAI, OpenRouter,
   *                        LM Studio…), clave S.llmKey.
   *  anthropicBatch ...... api.anthropic.com/v1/messages, clave S.anthKey.
   *  deepseekBatch ....... api.deepseek.com; manda thinking desactivado y
   *                        reintenta sin ese campo si la API da HTTP 400.
   *  llmPrompt/parseArr .. prompt de traductor literario + lectura del
   *                        array JSON de respuesta (mismo nº de elementos).
   *  translateBatch ...... elige motor. Si una IA falla dos veces, cae a
   *                        Google para ese bloque (salvo error de clave).
   *  LIMITS .............. [caracteres, líneas] máximos por lote y motor.
   *  translateLines ...... trocea las líneas, forma lotes, los traduce en
   *                        paralelo (1 worker para Google, 2 para el resto),
   *                        avisa con onChunk/onProgress, consulta isCancelled
   *                        y devuelve { result, errors }.
   *  DeepL/Google reciben el texto con applyGlossary(); las IA reciben el
   *  prompt con el glosario y el array de líneas en JSON.
   * ========================================================= */
  // El Google gratuito corta (HTTP 429) si recibe muchas peticiones seguidas: van de una en una,
  // con una pausa mínima, y si corta se espera y se reintenta solo.
  const GQ = { last: 0, until: 0, chain: Promise.resolve(), subs: new Set() };
  const gNotify = () => GQ.subs.forEach((f) => { try { f(); } catch (_) {} });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function gQueue(fn) {
    const run = GQ.chain.then(async () => {
      const wait = Math.max(GQ.last + 500, GQ.until) - Date.now();
      if (wait > 0) await sleep(wait);
      try { return await fn(); } finally { GQ.last = Date.now(); }
    });
    GQ.chain = run.catch(() => {});
    return run;
  }
  const G_BACKOFF = [8, 20, 45, 90];
  async function googleOne(text, tl, sl = 'ja') {
    const base = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${encodeURIComponent(tl)}&dt=t`;
    const once = async () => {
      try {
        return await http({
          method: 'POST', url: base,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          data: 'q=' + encodeURIComponent(text),
        });
      } catch (e) {
        if (e.status === 429 || e.status === 503 || text.length > 600) throw e; // GET sólo para textos cortos
        return http({ method: 'GET', url: base + '&q=' + encodeURIComponent(text) });
      }
    };
    let r;
    for (let k = 0; ; k++) {
      try { r = await gQueue(once); break; } catch (e) {
        if ((e.status !== 429 && e.status !== 503) || k >= G_BACKOFF.length) {
          if (e.status === 429 || e.status === 503) throw new Error('Google limitó las traducciones por un rato (HTTP 429). Espera unos minutos o usa otro motor.');
          throw e;
        }
        GQ.until = Date.now() + G_BACKOFF[k] * 1000;
        const tick = setInterval(gNotify, 1000); gNotify();
        await sleep(G_BACKOFF[k] * 1000); clearInterval(tick); gNotify();
      }
    }
    const j = JSON.parse(r.responseText);
    return (j[0] || []).map((s) => s[0] || '').join('');
  }
  async function googleBatch(lines, tl, sl) {
    const out = (await googleOne(lines.join('\n'), tl, sl)).split('\n');
    if (out.length === lines.length) return out.map((s) => s.trim());
    // Si Google fusionó líneas, traducimos una por una
    return pool(lines, 1, (l) => googleOne(l, tl, sl).then((s) => s.trim()));
  }

  function deeplLang(tl) {
    const m = { en: 'EN-US', pt: 'PT-BR', 'zh-CN': 'ZH-HANS', 'zh-TW': 'ZH-HANT' };
    return m[tl] || tl.split('-')[0].toUpperCase();
  }
  async function deeplBatch(lines, tl, sl = 'ja') {
    const key = S.deeplKey.trim();
    if (!key) throw new Error('Falta la API key de DeepL (⚙ Ajustes)');
    const host = key.endsWith(':fx') ? 'api-free.deepl.com' : 'api.deepl.com';
    const r = await http({
      method: 'POST', url: `https://${host}/v2/translate`,
      headers: { Authorization: 'DeepL-Auth-Key ' + key, 'Content-Type': 'application/x-www-form-urlencoded' },
      data: lines.map((l) => 'text=' + encodeURIComponent(l)).join('&') + `&source_lang=${sl.toUpperCase()}&target_lang=${deeplLang(tl)}&preserve_formatting=1`,
    });
    return JSON.parse(r.responseText).translations.map((t) => t.text);
  }

  function llmPrompt(tl) {
    const gl = glossary().map((g) => `${g.ja} → ${g.tr}`).join('\n');
    return `You are a professional literary translator of Japanese web novels. Translate into ${langName(tl)}.
Keep the tone, character voices and emotional nuance. Adapt Japanese quotation brackets 「」『』 to the normal dialogue punctuation of the target language. Do not add notes or explanations.
${gl ? 'Always use this glossary for names and terms:\n' + gl + '\n' : ''}
You will receive a JSON array of strings: consecutive lines of the same chapter, use them as context for each other.
Reply ONLY with a JSON array of translated strings, with exactly the same number of elements, in the same order.`;
  }
  function parseArr(t, n) {
    const a = JSON.parse(t.slice(t.indexOf('['), t.lastIndexOf(']') + 1));
    if (!Array.isArray(a) || a.length !== n) throw new Error(`La IA devolvió ${a && a.length} líneas en vez de ${n}`);
    return a.map((x) => String(x));
  }
  async function openaiBatch(lines, tl) {
    if (!S.llmKey.trim()) throw new Error('Falta la API key de la IA (⚙ Ajustes)');
    const r = await http({
      method: 'POST', url: S.llmUrl.replace(/\/+$/, '') + '/chat/completions',
      headers: { Authorization: 'Bearer ' + S.llmKey.trim(), 'Content-Type': 'application/json' },
      data: JSON.stringify({
        model: S.llmModel, temperature: 0.3,
        messages: [{ role: 'system', content: llmPrompt(tl) }, { role: 'user', content: JSON.stringify(lines) }],
      }),
    });
    return parseArr(JSON.parse(r.responseText).choices[0].message.content, lines.length);
  }
  // DeepSeek: API compatible con OpenAI en https://api.deepseek.com
  async function deepseekBatch(lines, tl) {
    if (!S.dsKey.trim()) throw new Error('Falta la API key de DeepSeek (⚙ Ajustes)');
    const body = {
      model: S.dsModel || 'deepseek-flash', temperature: 0.3, stream: false,
      thinking: { type: 'disabled' },        // para traducir no hace falta "pensar": más rápido y barato
      messages: [{ role: 'system', content: llmPrompt(tl) }, { role: 'user', content: JSON.stringify(lines) }],
    };
    const call = (b) => http({
      method: 'POST', url: 'https://api.deepseek.com/chat/completions',
      headers: { Authorization: 'Bearer ' + S.dsKey.trim(), 'Content-Type': 'application/json' },
      data: JSON.stringify(b),
    });
    let r;
    try { r = await call(body); } catch (e) {
      if (!/HTTP 400/.test(e.message)) throw e;
      const b2 = { ...body }; delete b2.thinking; r = await call(b2);   // por si el modelo no acepta "thinking"
    }
    return parseArr(JSON.parse(r.responseText).choices[0].message.content, lines.length);
  }
  async function anthropicBatch(lines, tl) {
    if (!S.anthKey.trim()) throw new Error('Falta la API key de Anthropic (⚙ Ajustes)');
    const r = await http({
      method: 'POST', url: 'https://api.anthropic.com/v1/messages',
      headers: {
        'x-api-key': S.anthKey.trim(), 'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true', 'content-type': 'application/json',
      },
      data: JSON.stringify({
        model: S.anthModel, max_tokens: 8000, system: llmPrompt(tl),
        messages: [{ role: 'user', content: JSON.stringify(lines) }],
      }),
    });
    const j = JSON.parse(r.responseText);
    return parseArr(j.content.map((c) => c.text || '').join(''), lines.length);
  }

  async function translateBatch(lines, tl, prov, sl = 'ja') {
    if (prov === 'deepl') return deeplBatch(lines.map(applyGlossary), tl, sl);
    if (prov === 'openai' || prov === 'anthropic' || prov === 'deepseek') {
      const fn = prov === 'openai' ? openaiBatch : prov === 'deepseek' ? deepseekBatch : anthropicBatch;
      try { return await fn(lines, tl); } catch (e1) {
        try { return await fn(lines, tl); } catch (e2) {
          console.warn('[WCT] IA falló, uso Google para este bloque:', e2);
          if (/key|401|403/i.test(e2.message)) throw e2;
        }
      }
    }
    return googleBatch(lines.map(applyGlossary), tl, sl);
  }

  const LIMITS = { google: [1800, 80], deepl: [6000, 50], openai: [2500, 60], anthropic: [2500, 60], deepseek: [2500, 60] };

  /** Traduce un array de líneas. Llama onChunk(indices, result) a medida que llegan. */
  async function translateLines(lines, onChunk, onProgress, sl = 'ja', tlOverride, provOverride, isCancelled) {
    const tl = tlOverride || S.lang, prov = provOverride || S.provider;
    const [maxC, maxN] = LIMITS[prov] || LIMITS.google;
    const result = lines.map((l) => (l.trim() ? null : ''));
    const idx = []; lines.forEach((l, i) => { if (l.trim()) idx.push(i); });
    const groups = []; let cur = [], len = 0;
    for (const i of idx) {
      const L = lines[i].length;
      if (cur.length && (len + L > maxC || cur.length >= maxN)) { groups.push(cur); cur = []; len = 0; }
      cur.push(i); len += L + 1;
    }
    if (cur.length) groups.push(cur);
    let done = 0, errors = [];
    onProgress && onProgress(0, groups.length);
    await pool(groups, prov === 'google' ? 1 : 2, async (g) => {
      if (isCancelled && isCancelled()) return;   // se pulsó «Detener»
      try {
        const tr = await translateBatch(g.map((i) => lines[i].trim()), tl, prov, sl);
        g.forEach((i, j) => { result[i] = tr[j]; });
        onChunk && onChunk(g, result);
      } catch (e) { errors.push(e.message); console.error('[WCT]', e); }
      onProgress && onProgress(++done, groups.length);
    });
    return { result, errors };
  }

  /* =========================================================
   *  FUENTES PROPIAS (archivos locales, servidor, GitHub, web)
   * ---------------------------------------------------------
   *  Una fuente es { id, type, name, lang, policy, enabled, cfg, scannedAt }
   *  dentro de S.sources. activeSources() sólo devuelve las habilitadas y
   *  únicamente si S.useSources está activo. Tipos y su escáner:
   *    folder   → linkFolder/scanFolder  carpeta vinculada (File System API)
   *    local    → importLocal/pickFolder copia de archivos en IndexedDB
   *    catalog  → scanCatalog            catálogo JSON incrustado en la web
   *    http     → scanHttp               listado de directorios por HTTP
   *    github   → scanGithub             árbol de la API + raw.githubusercontent
   *    webindex → scanWebIndex           página-índice de capítulos
   *    template → templateUrl            URL por episodio, sin índice
   *    covers   → scanCovers             sólo portadas de arcos
   *
   *  Subapartados, en orden:
   *    1. [marcadores KEYS-START / KEYS-END] Emparejar archivos con
   *       episodios: fileKey(), assignOrdinals(), keyString() y episodeKey().
   *       Claves: «arco|ch|num», «arco|inter|ord», «arco|finale|ord»,
   *       «arco|prologue»… y «img|arco» para portadas.
   *    2. DB: IndexedDB 'wct-reader' v3 → docs (índice), content (copias de
   *       archivos) y handles (carpetas vinculadas). Nunca guarda texto
   *       de fuentes remotas: sólo metadatos.
   *    3. buildDocs() + un escáner por tipo de fuente.
   *    4. Lectores de formato: sanitize/mdToHtml/txtToHtml/htmlToContent,
   *       PDF (pdf.js), EPUB (ZIP por partes) y compilaciones de varios
   *       capítulos (chooseHead/pdfExtractPart/epubExtract/htmlExtractPart).
   *    5. loadRaw/loadBlob/readDoc(): lectura perezosa de UN archivo, sólo
   *       al abrir su capítulo; el resultado se sanea y vive en memoria.
   *    6. getEpList/getFullIndex/arcGroups: índice completo de syosetu y
   *       agrupación por arcos (incluye historias paralelas intermedias).
   *    7. Portadas (arcImageURL/fillArcImages), findCandidates() y su
   *       ranking, availableKeys/availableRanges, searchDocs/detectLang.
   *
   *  La UI para dar de alta o editar fuentes está en PANEL DE AJUSTES; la
   *  que las usa al leer un capítulo está en PÁGINA DE CAPÍTULO.
   * ========================================================= */
  /*KEYS-START*/
  // ---- Emparejar archivos propios con episodios de syosetu ----
  // Clave: "arco|tipo|número"  (ch = capítulo, inter/finale = n-ésimo del arco)
  const SRC_EXT = /\.(md|markdown|txt|html?|xhtml|pdf|epub)$/i;
  const IMG_EXT = /\.(jpe?g|png|webp|gif|avif)$/i;
  const IMG_NAME = /^(cover|portada|banner|art|arte|header|thumbnail|thumb|imagen|image|illustration|ilustracion|ilustración)\b/i;
  /** Número de arco si la imagen es la portada de un arco: «arc6.jpg», «Arco 6 portada.png», «第六章.webp», o «Arc 6…/cover.jpg». */
  function arcOfImage(path) {
    const segs = path.replace(/\\/g, '/').replace(/_+/g, ' ').split('/');
    const name = segs.pop().replace(/\.[^.]+$/, '').trim();
    if (/\b(chapter|cap[ií]tulo|cap|ch|interlude|interludio)\s*\d/i.test(name)) return null;   // imagen de un capítulo, no del arco
    let m = name.match(/\b(?:arc|arco)\s*[-.]?\s*(\d{1,2})(?!\d)/i) || name.match(/^arc(\d{1,2})(?!\d)/i);
    if (m) return +m[1];
    if ((m = name.match(/^第(.+?)章/))) { const n = kanjiNum(m[1]); return n > 0 ? n : null; }
    if (IMG_NAME.test(name)) {
      for (let i = segs.length - 1; i >= 0; i--) {
        const f = segs[i].match(/\b(?:arc|arco)\s*[-.]?\s*(\d{1,2})(?!\d)/i) || segs[i].match(/^第(.+?)章/);
        if (f) { const n = /^\d/.test(f[1]) ? +f[1] : kanjiNum(f[1]); if (n > 0) return n; }
      }
    }
    return null;
  }
  const isSrcFile = (p) => SRC_EXT.test(p) || (IMG_EXT.test(p) && arcOfImage(p) != null);
  const FMT_RANK = { md: 0, markdown: 0, html: 1, htm: 1, xhtml: 1, epub: 1, txt: 2, pdf: 3 };
  const fmtOf = (path) => (path.match(/\.([^.\/]+)$/) || [, ''])[1].toLowerCase();

  /** Deduce {arc, kind, num, seq} del nombre de archivo y sus carpetas. */
  function fileKey(path) {
    const clean = path.replace(/\\/g, '/').replace(/_+/g, ' ').replace(/[–—]/g, '-');
    const segs = clean.split('/');
    const file = segs.pop().replace(/\.[^.]+$/, '').trim();
    let m, arc = null, kind = null, num = '';
    const seq0 = +((file.match(/^(\d+)/) || [])[1] || 0);
    const arcFromPath = () => { for (const s of [file, ...segs.slice().reverse()]) { const a = s.match(/\bArc\s*(\d+)/i) || s.match(/^a(\d+)[-\s]/i); if (a) return +a[1]; } return null; };
    // Compilaciones: varios capítulos en un archivo
    if ((m = file.match(/^a(\d+)[-\s]ph\d+[-\s]c0*(\d+)[-\s](?:c0*(\d+)|end)\b/i))) return { arc: +m[1], kind: 'multi', from: +m[2], to: m[3] ? +m[3] : 99999, seq: seq0 };
    if ((m = file.match(/\bCh(?:apters?)?\.?\s*0*(\d+)\s*(?:-|~|to)\s*(?:Ch(?:apter)?\.?\s*)?0*(\d+|end)\b/i))) return { arc: arcFromPath(), kind: 'multi', from: +m[1], to: /end/i.test(m[2]) ? 99999 : +m[2], seq: seq0 };
    if (/\b(Interludes|Intermissions)\b/i.test(file)) return { arc: arcFromPath(), kind: 'multi', from: 0, to: -1, seq: seq0 };
    if ((m = file.match(/^a(\d+)[-\s]ph\d+[-\s]c(\d+)([a-z])?(?![a-z])/i))) {
      arc = +m[1]; kind = 'ch'; num = String(+m[2]) + (m[3] || '').toUpperCase();
    } else {
      for (const s of [file, ...segs.slice().reverse()]) if ((m = s.match(/\bArc\s*(\d+)/i))) { arc = +m[1]; break; }
      if ((m = file.match(/\bChapter\s*0*(\d+)([A-Za-z])?(?![A-Za-z])/i))) { kind = 'ch'; num = String(+m[1]) + (m[2] || '').toUpperCase(); }
      else if (/\bInterlude\b/i.test(file)) kind = 'inter';
      else if (/\bCurtain/i.test(file)) kind = 'finale';
      else if (/\bPrologue\b/i.test(file)) kind = 'prologue';
      else if (/\bAppendix\b/i.test(file)) kind = 'extra';
    }
    if (kind === 'prologue' && arc == null && !segs.length) arc = 1; // sólo si no está dentro de otra carpeta (IF, extras…)
    const seq = +((file.match(/^(\d+)/) || [])[1] || 0);
    return { arc, kind, num, seq };
  }

  /** Asigna el orden de interludios/finales dentro de cada arco (por número de archivo). */
  function assignOrdinals(docs) {
    const groups = {};
    for (const d of docs) if (d.key && (d.key.kind === 'inter' || d.key.kind === 'finale')) {
      // carpeta + arco + tipo: dos colecciones distintas no se mezclan
      const dir = d.path.includes('/') ? d.path.replace(/\/[^/]*$/, '').replace(/\/(Phase|Volume|Vol)\b[^/]*$/i, '') : '';
      const g = `${d.source || ''}|${dir}|${d.key.arc}|${d.key.kind}`;
      (groups[g] = groups[g] || []).push(d);
    }
    for (const list of Object.values(groups)) {
      list.sort((a, b) => (a.key.seq - b.key.seq) || a.path.localeCompare(b.path));
      list.forEach((d, i) => { d.key.ord = i + 1; });
    }
    return docs;
  }

  function keyString(k) {
    if (!k || k.arc == null || !k.kind || k.kind === 'multi') return null;
    if (k.kind === 'ch') return `${k.arc}|ch|${k.num}`;
    if (k.kind === 'inter' || k.kind === 'finale') return k.ord ? `${k.arc}|${k.kind}|${k.ord}` : null;
    return `${k.arc}|${k.kind}`;
  }

  /** Clave de un episodio de syosetu. eplist = [{n, title}] (para contar interludios). */
  function episodeKey(title, n, eplist) {
    const p = parseTitle(title);
    if (!p) return null;
    const k = { arc: p.kind === 'prologue' ? 1 : p.arc, kind: p.kind, num: (p.num || '').toUpperCase() };
    if (p.kind === 'inter' || p.kind === 'finale') {
      if (!eplist || !eplist.length) return null;
      let ord = 0;
      for (const e of eplist) {
        if (+e.n > +n) break;
        const q = parseTitle(e.title);
        if (q && q.kind === p.kind && q.arc === p.arc) ord++;
      }
      k.ord = ord;
    }
    return keyString(k);
  }
  /*KEYS-END*/

  // ---- Base de datos local (IndexedDB del sitio) ----
  //  docs:    sólo el ÍNDICE (ruta, formato, clave). Nunca contiene texto.
  //  content: copia de archivos (sólo fuentes de tipo "copia"); se lee de a un archivo, al abrir su capítulo.
  //  handles: carpetas vinculadas (Chrome/Edge), para leer directo del disco sin copiar.
  const DB = (() => {
    let opening;
    const open = () => opening || (opening = new Promise((res, rej) => {
      const r = indexedDB.open('wct-reader', 3);
      r.onupgradeneeded = (ev) => {
        const db = r.result;
        if (ev.oldVersion === 2) { // v2 → v3: sólo cambia el índice de compilaciones
          const st = r.transaction.objectStore('docs');
          st.deleteIndex('multiArc');
          st.createIndex('multiArc', 'multiArc', { multiEntry: true });
          return;
        }
        if (db.objectStoreNames.contains('docs')) db.deleteObjectStore('docs'); // formato v1 → reimportar
        const d = db.createObjectStore('docs', { keyPath: 'id' });
        d.createIndex('source', 'source');
        d.createIndex('keyStr', 'keyStr');
        d.createIndex('multiArc', 'multiArc', { multiEntry: true });
        if (!db.objectStoreNames.contains('content')) db.createObjectStore('content');
        if (!db.objectStoreNames.contains('handles')) db.createObjectStore('handles');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    }));
    const run = async (stores, mode, fn) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction(stores, mode);
        const req = fn(t);
        t.oncomplete = () => res(req && typeof req === 'object' && 'result' in req ? req.result : req);
        t.onerror = () => rej(t.error);
        t.onabort = () => rej(t.error || new Error('Transacción abortada'));
      });
    };
    const range = (src) => IDBKeyRange.bound(src + '|', src + '|\uffff');
    return {
      putDocs: (docs) => run('docs', 'readwrite', (t) => { const st = t.objectStore('docs'); docs.forEach((d) => st.put(d)); }),
      putContent: (pairs) => run('content', 'readwrite', (t) => { const st = t.objectStore('content'); pairs.forEach(([k, v]) => st.put(v, k)); }),
      getDoc: (id) => run('docs', 'readonly', (t) => t.objectStore('docs').get(id)),
      getContent: (id) => run('content', 'readonly', (t) => t.objectStore('content').get(id)),
      byKey: (ks) => run('docs', 'readonly', (t) => t.objectStore('docs').index('keyStr').getAll(ks)),
      byKeyPrefix: (pre) => run('docs', 'readonly', (t) => t.objectStore('docs').index('keyStr').getAll(IDBKeyRange.bound(pre, pre + '\uffff'))),
      byMultiArc: (arc) => run('docs', 'readonly', (t) => t.objectStore('docs').index('multiArc').getAll(arc)),
      allMulti: () => run('docs', 'readonly', (t) => t.objectStore('docs').index('multiArc').getAll()),
      docsOf: (src) => run('docs', 'readonly', (t) => t.objectStore('docs').index('source').getAll(src)),
      countOf: (src) => run('docs', 'readonly', (t) => t.objectStore('docs').index('source').count(src)),
      /** Recorre sólo las claves (sin cargar registros): Map keyStr → Set(sourceId) */
      allKeys: () => run('docs', 'readonly', (t) => {
        const map = new Map();
        const req = t.objectStore('docs').index('keyStr').openKeyCursor();
        req.onsuccess = () => {
          const c = req.result; if (!c) return;
          const sid = String(c.primaryKey).split('|')[0];
          if (!map.has(c.key)) map.set(c.key, new Set());
          map.get(c.key).add(sid);
          c.continue();
        };
        return map;
      }),
      getHandle: (src) => run('handles', 'readonly', (t) => t.objectStore('handles').get(src)),
      putHandle: (src, h) => run('handles', 'readwrite', (t) => { t.objectStore('handles').put(h, src); }),
      clearSource: (src) => run(['docs', 'content', 'handles'], 'readwrite', (t) => {
        t.objectStore('docs').delete(range(src));
        t.objectStore('content').delete(range(src));
        t.objectStore('handles').delete(src);
      }),
      async replaceDocs(src, docs) {
        await run(['docs', 'content'], 'readwrite', (t) => { t.objectStore('docs').delete(range(src)); t.objectStore('content').delete(range(src)); });
        for (let i = 0; i < docs.length; i += 200) await this.putDocs(docs.slice(i, i + 200));
      },
    };
  })();

  const canLinkFolder = () => typeof window.showDirectoryPicker === 'function';
  const SRC_TYPES = {
    folder: 'Carpeta vinculada (lee del disco, sin copiar)',
    local: 'Carpeta local (copia en el navegador)',
    catalog: 'Catálogo web (lector con catálogo incrustado)',
    http: 'Servidor / web con listado',
    github: 'Repositorio GitHub',
    webindex: 'Sitio web con índice de capítulos',
    template: 'Plantilla web (URL por capítulo)',
    covers: 'Portadas de arcos (sólo imágenes)',
  };
  const sources = () => (S.sources || []);
  const activeSources = () => (S.useSources ? sources().filter((s) => s.enabled) : []);
  const srcById = (id) => sources().find((s) => s.id === id);

  /** Índice (sin contenido) de todos los archivos compatibles. keyStr = null si no se reconoce: igual se puede buscar a mano. */
  function buildDocs(src, entries) {
    const imgs = entries.filter((e) => IMG_EXT.test(e.path)).map((e) => ({ e, arc: arcOfImage(e.path) })).filter((x) => x.arc != null)
      .map(({ e, arc }) => ({ id: src.id + '|' + e.path, source: src.id, path: e.path, url: e.url, ver: e.ver, fmt: 'img', arcImage: arc, keyStr: 'img|' + arc,
        pref: IMG_NAME.test(e.path.split('/').pop()) || /cover|portada/i.test(e.path) ? 0 : 1 }));
    const docs = entries.filter((e) => SRC_EXT.test(e.path)).map((e) => {
      const d = { id: src.id + '|' + e.path, source: src.id, path: e.path, url: e.url, ver: e.ver, fmt: fmtOf(e.path), key: fileKey(e.path) };
      if (e.seq != null) d.key.seq = e.seq;           // orden real (p. ej. el del sitio web)
      if (e.image) d.image = e.image;
      if (e.page) d.page = e.page;
      if (e.label) d.label = e.label;           // título visible (p. ej. el texto del enlace)
      return d;
    });
    assignOrdinals(docs);
    for (const d of docs) {
      const k = keyString(d.key); if (k) d.keyStr = k; // sin clave → no entra al índice keyStr
      // EPUB/PDF sin capítulo en el nombre pero dentro de una carpeta de arco: volumen o arco completo
      if (!d.key.kind && d.key.arc != null && (d.fmt === 'epub' || d.fmt === 'pdf')) d.key = { ...d.key, kind: 'multi', from: 0, to: 99999 };
      if (d.key.kind === 'multi' && d.key.arc != null) { d.multiArc = [d.key.arc]; d.from = d.key.from; d.to = d.key.to; }
    }
    return docs.concat(imgs);
  }
  const countKeyed = (docs) => docs.filter((d) => d.keyStr).length;

  // -- Tipo "local" (copia): la carpeta se elige con el selector de archivos; se copian al navegador --
  function pickFolder() {
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.multiple = true;
      inp.webkitdirectory = true; inp.setAttribute('webkitdirectory', ''); inp.setAttribute('directory', '');
      inp.style.display = 'none';
      inp.onchange = () => { resolve(Array.from(inp.files || [])); inp.remove(); };
      inp.addEventListener('cancel', () => { resolve([]); inp.remove(); });
      document.body.appendChild(inp);
      inp.click();
    });
  }
  async function importLocal(src, files) {
    const ok = files.filter((f) => isSrcFile(f.webkitRelativePath || f.name || ''));
    const docs = buildDocs(src, ok.map((f) => ({ path: f.webkitRelativePath || f.name, ver: `${f.size}-${f.lastModified}` })));
    await DB.replaceDocs(src.id, docs);
    // El navegador guarda los archivos sin que el script los lea (no se cargan en memoria)
    const byPath = new Map(ok.map((f) => [f.webkitRelativePath || f.name, f]));
    for (let i = 0; i < docs.length; i += 50) await DB.putContent(docs.slice(i, i + 50).map((d) => [d.id, byPath.get(d.path)]));
    return { files: files.length, docs: countKeyed(docs), total: docs.length };
  }

  // -- Tipo "folder" (vinculada): sólo se recorren nombres; cada archivo se lee al abrir su capítulo --
  async function linkFolder(src) {
    const dir = await window.showDirectoryPicker({ id: 'wct-sources', mode: 'read' });
    if (!src.name || src.name === SRC_TYPES.folder) src.name = dir.name;
    await DB.putHandle(src.id, dir);
    return scanFolder(src, dir);
  }
  async function scanFolder(src, dir) {
    dir = dir || await DB.getHandle(src.id);
    if (!dir) throw new Error('No hay carpeta vinculada');
    await ensurePermission(dir);
    const entries = [];
    async function walk(h, prefix, depth) {
      for await (const [name, child] of h.entries()) {
        if (child.kind === 'directory') { if (depth < 6) await walk(child, prefix + name + '/', depth + 1); }
        else if (isSrcFile(prefix + name)) entries.push({ path: prefix + name });
      }
    }
    await walk(dir, '', 0);
    const docs = buildDocs(src, entries);
    await DB.replaceDocs(src.id, docs);
    await DB.putHandle(src.id, dir);
    return { files: entries.length, docs: countKeyed(docs), total: docs.length };
  }
  class NeedPermission extends Error {}
  async function ensurePermission(h, ask) {
    if (!h.queryPermission) return;
    if ((await h.queryPermission({ mode: 'read' })) === 'granted') return;
    if (ask && (await h.requestPermission({ mode: 'read' })) === 'granted') return;
    throw new NeedPermission('Hay que volver a permitir el acceso a la carpeta');
  }

  // -- Tipo "http": listado de directorios (python -m http.server, nginx autoindex, etc.) --
  async function scanHttp(src) {
    const base = src.cfg.url.replace(/\/?$/, '/');
    const seen = new Set(), entries = [];
    async function crawl(url, depth) {
      if (seen.has(url) || depth > 5) return;
      seen.add(url);
      const r = await http({ method: 'GET', url });
      const doc = new DOMParser().parseFromString(r.responseText, 'text/html');
      const subdirs = [];
      for (const a of doc.querySelectorAll('a[href]')) {
        const href = a.getAttribute('href');
        if (!href || href.startsWith('?') || href.startsWith('#')) continue;
        let abs; try { abs = new URL(href, url).href.split('#')[0].split('?')[0]; } catch { continue; }
        if (!abs.startsWith(base) || abs === url) continue;
        if (abs.endsWith('/')) subdirs.push(abs);
        else if (isSrcFile(decodeURIComponent(abs.slice(base.length)))) entries.push({ path: decodeURIComponent(abs.slice(base.length)), url: abs });
      }
      await pool(subdirs, 4, (d) => crawl(d, depth + 1));
    }
    await crawl(base, 0);
    const docs = buildDocs(src, entries);
    await DB.replaceDocs(src.id, docs);
    return { files: entries.length, docs: countKeyed(docs), total: docs.length };
  }

  // -- Tipo "github": árbol del repositorio vía API, contenido desde raw.githubusercontent.com --
  const ghHeaders = (src) => (src.cfg.token ? { Authorization: 'token ' + src.cfg.token } : {});
  async function scanGithub(src) {
    const repo = src.cfg.repo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
    let branch = (src.cfg.branch || '').trim();
    if (!branch) branch = JSON.parse((await http({ method: 'GET', url: `https://api.github.com/repos/${repo}`, headers: ghHeaders(src) })).responseText).default_branch;
    const tree = JSON.parse((await http({ method: 'GET', url: `https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`, headers: ghHeaders(src) })).responseText);
    const prefix = (src.cfg.path || '').replace(/^\/+|\/+$/g, '');
    const entries = tree.tree.filter((t) => t.type === 'blob' && (!prefix || t.path.startsWith(prefix + '/')))
      .map((t) => ({
        path: prefix ? t.path.slice(prefix.length + 1) : t.path, ver: t.sha,
        url: `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch)}/${t.path.split('/').map(encodeURIComponent).join('/')}`,
      }));
    const docs = buildDocs(src, entries);
    await DB.replaceDocs(src.id, docs);
    return { files: entries.length, docs: countKeyed(docs), total: docs.length, truncated: tree.truncated };
  }

  // -- Tipo "catalog": sitio de lectura cuya portada trae el catálogo en JSON ({id, folderId, title, …}).
  //    La URL y las rutas las pone el usuario; el script no trae ningún sitio configurado.
  const jsonStr = (x) => { try { return JSON.parse('"' + x + '"'); } catch { return x; } };
  const fillTpl = (tpl, base, vars) => tpl.replace(/\{base\}/g, base).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  async function scanCatalog(src) {
    if (!/^https?:\/\//.test(src.cfg.url || '')) throw new Error('Falta la URL del sitio');
    const base = new URL(src.cfg.url).origin;
    const tpl = {
      text: src.cfg.textTpl || '{base}/api/download/{id}?format=md',
      pdf: src.cfg.pdfTpl || '{base}/api/pdf/{id}',
      image: src.cfg.imageTpl || '{base}/api/images/{imageId}',
      page: src.cfg.pageTpl || '{base}/read/{id}',
    };
    const r = await http({ method: 'GET', url: src.cfg.url });
    const t = r.responseText.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    const F = new Map();
    for (const m of t.matchAll(/\{"id":"([0-9a-f-]{36})","parentId":(null|"[0-9a-f-]{36}"),"name":"((?:[^"\\]|\\.)*)"/g)) {
      F.set(m[1], { parent: m[2] === 'null' ? null : m[2].slice(1, -1), name: jsonStr(m[3]) });
    }
    const chain = (fid) => { const out = [], seen = new Set(); while (fid && F.has(fid) && !seen.has(fid)) { seen.add(fid); out.unshift(F.get(fid).name.replace(/\//g, '∕')); fid = F.get(fid).parent; } return out; };
    const entries = [], seenIds = new Set();
    for (const m of t.matchAll(/\{"id":"([0-9a-f-]{36})","folderId":"([0-9a-f-]{36})","title":"((?:[^"\\]|\\.)*)","position":(\d+),"published":(\d)([^{}]*?)\}/g)) {
      if (seenIds.has(m[1]) || m[5] !== '1') continue;
      seenIds.add(m[1]);
      const rest = m[6];
      const ct = (rest.match(/"contentType":"(\w+)"/) || [])[1] || 'text';
      const img = (rest.match(/"imageId":"([0-9a-f-]{36})"/) || [])[1];
      const ch = chain(m[2]);
      let ph = 0; ch.forEach((n) => { const q = n.match(/Phase\s*(\d+)/i); if (q) ph = +q[1]; });
      entries.push({
        path: [...ch, jsonStr(m[3]).replace(/\//g, '∕')].join('/') + (ct === 'pdf' ? '.pdf' : '.md'),
        url: fillTpl(ct === 'pdf' ? tpl.pdf : tpl.text, base, { id: m[1] }),
        ver: (rest.match(/"updatedAt":"([^"]+)"/) || [])[1] || '',
        seq: ph * 10000 + (+m[4]),
        image: img && tpl.image ? fillTpl(tpl.image, base, { imageId: img, id: m[1] }) : '',
        page: tpl.page ? fillTpl(tpl.page, base, { id: m[1] }) : '',
      });
    }
    if (!entries.length) throw new Error('No encontré un catálogo de capítulos en esa página');
    const docs = buildDocs(src, entries);
    await DB.replaceDocs(src.id, docs);
    return { files: entries.length, docs: countKeyed(docs), total: docs.length };
  }

  // -- Tipo "webindex": página de una serie con enlaces a sus capítulos (el usuario pone la URL) --
  //    El arco sale de la URL ("arc-1/…"), del texto del enlace o del encabezado de su sección ("Volume 2 | Arc 2").
  async function scanWebIndex(src) {
    if (!/^https?:\/\//.test(src.cfg.url || '')) throw new Error('Falta la URL del sitio');
    const r = await http({ method: 'GET', url: src.cfg.url });
    const base = new URL(r.finalUrl || src.cfg.url);
    const doc = new DOMParser().parseFromString(r.responseText, 'text/html');
    doc.querySelectorAll('script, style, noscript, template').forEach((x) => x.remove());
    const CH = /(chapter|prologue|interlude|intermission|epilogue|curtain|episode|cap[ií]tulo|appendix)/i;
    const urlOf = (a) => { try { const u = new URL(a.getAttribute('href'), base); u.hash = ''; return u; } catch { return null; } };
    // Opciones avanzadas (todas opcionales; varias entradas separadas por comas o saltos de línea)
    const splitList = (s) => String(s || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
    const filters = splitList(src.cfg.filter), excludes = splitList(src.cfg.exclude);
    const listSel = (src.cfg.listSel || '').trim();
    // Zona de la página donde buscar: toda, o sólo lo que marque el «selector de la lista»
    let anchors;
    if (listSel) {
      let zone;
      try { zone = Array.from(doc.querySelectorAll(listSel)); } catch { throw new Error('El selector de la lista no es válido: ' + listSel); }
      const set = new Set();
      for (const z of zone) { if (z.matches('a[href]')) set.add(z); z.querySelectorAll('a[href]').forEach((x) => set.add(x)); }
      if (!set.size) throw new Error('El selector de la lista no encontró enlaces: ' + listSel);
      anchors = [...set];
    } else anchors = Array.from(doc.querySelectorAll('a[href]'));
    const links = anchors.map((a) => ({ a, u: urlOf(a) })).filter((x) => x.u && /^https?:$/.test(x.u.protocol));
    let keep;
    if (filters.length) keep = links.filter((x) => filters.some((f) => x.u.href.includes(f)));
    else {
      // Se elige el prefijo MÁS PROFUNDO que reúna al menos el 80 % de los enlaces que parecen capítulos.
      // Así "/novela/rezero/capitulo-1…" usa "/novela/rezero", y un sitio con una carpeta por arco
      // ("/arc/arc-1/…", "/arc/arc-2/…") usa "/arc" en vez de quedarse con el arco más largo.
      const chAll = links.filter((x) => x.u.host === base.host && CH.test(x.u.pathname));
      const chMain = chAll.filter((x) => !x.a.closest('nav, header, footer'));
      const chLinks = chMain.length ? chMain : chAll;   // si el índice vive dentro de un <nav>, se usa igual
      if (!chLinks.length && !listSel) throw new Error('No encontré enlaces a capítulos en esa página');
      const segsOf = (p) => p.split('/').filter(Boolean);
      if (!chLinks.length) keep = links;   // zona elegida a mano sin enlaces «de capítulo»: se toman todos los suyos
      else {
      let best = null;
      for (let d = 1; d <= 3; d++) {
        const count = new Map();
        for (const x of chLinks) { const s = segsOf(x.u.pathname); if (s.length > d) { const pre = '/' + s.slice(0, d).join('/'); count.set(pre, (count.get(pre) || 0) + 1); } }
        const top = [...count].sort((a, b) => b[1] - a[1])[0];
        if (top && top[1] >= chLinks.length * 0.8) best = top; else break;
      }
      if (!best) best = ['', chLinks.length];
      // Profundidad típica de un capítulo: descarta páginas de arco/índice que comparten prefijo ("/arc/arc-1")
      const depthCount = new Map();
      for (const x of chLinks) { const n = segsOf(x.u.pathname).length; depthCount.set(n, (depthCount.get(n) || 0) + 1); }
      const chDepth = [...depthCount].sort((a, b) => b[1] - a[1])[0][0];
      keep = links.filter((x) => (x.u.host === base.host && x.u.pathname.startsWith(best[0] + '/')
          && segsOf(x.u.pathname).length >= chDepth && (best[0] || CH.test(x.u.pathname)))   // sin carpeta común: sólo los que parecen capítulos
        // Capítulos alojados en otro sitio (el índice enlaza directo allí): también cuentan
        || (x.u.host !== base.host && CH.test(x.u.pathname.split('/').pop() || '') && !x.a.closest('nav, header, footer')));
      }
    }
    if (excludes.length) keep = keep.filter((x) => !excludes.some((f) => x.u.href.includes(f)));
    if (!keep.length) throw new Error('No quedó ningún enlace con esos filtros');
    const keepSet = new Set(keep.map((x) => x.a));
    // Recorrido en orden del documento, recordando el último "Arc N" visto en un encabezado
    let ctx = null, seq = 0;   // ctx = { arc, folder }: vale sólo para los enlaces de su sección
    const seen = new Set(), entries = [];
    for (const el of doc.body.querySelectorAll('*')) {
      if (keepSet.has(el)) {
        const u = urlOf(el); const key = u.host === base.host ? u.pathname : u.href;
        if (seen.has(key)) continue; seen.add(key);
        const label = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent).replace(/\s+/g, ' ')
          .replace(/\s*\((?:opens|abre)[^)]*\)\s*$/i, '').trim();
        const segs = decodeURIComponent(u.pathname).split('/').filter(Boolean).map((x) => x.replace(/-/g, ' ').replace(/[\\]/g, ' '));
        if (u.host !== base.host) segs.unshift(u.host.replace(/^www\./, ''));   // externo: se ve de dónde viene
        const inUrl = segs.some((x) => /\barc\s*\d+/i.test(x));
        const arcTxt = (label.match(/\bArc\s*(\d+)/i) || [])[1];
        const folder = segs.slice(0, -1).join('/');
        if (ctx && ctx.folder == null) ctx.folder = folder;             // la sección empieza con su primer enlace
        // El arco del encabezado vale para los enlaces de su bloque; si el bloque es casi toda la página, sólo para su carpeta
        const ctxArc = ctx && (ctx.scope ? ctx.scope.contains(el) : ctx.folder === folder) ? ctx.arc : null;
        const arc = inUrl ? null : (arcTxt || ctxArc);
        entries.push({ path: (arc ? `Arc ${arc}/` : '') + segs.join('/') + '.html', url: u.href, page: u.href, label, seq: ++seq });
        continue;
      }
      const isH = /^H[1-6]$/.test(el.tagName);
      if (!isH && (el.closest('a') || el.children.length)) continue;
      // Texto con espacios entre sus partes ("Arc 2" + "The Tumultuous Week" → "Arc 2 The Tumultuous Week")
      const parts = []; const tw = doc.createTreeWalker(el, 4); let tn; while ((tn = tw.nextNode())) parts.push(tn.nodeValue);
      const t = parts.join(' ').replace(/\s+/g, ' ').trim();
      // Sólo encabezados del tipo "Arc 2", "Arc 2: Título" o "Volume 2 | Arc 2" (no descripciones que mencionan un arco)
      const m = isH ? t.match(/^(?:(?:Volume|Vol\.?)\s*\d+\s*[|·:–—-]?\s*)?Arc\s*(\d+)\b/i)
        : t.match(/^(?:(?:Volume|Vol\.?)\s*\d+\s*[|·:–—-]?\s*)?Arc\s*(\d+)\s*(?:[:–—-].{0,60})?$/i);
      if (m && t.length <= 90) {
        let scope = null;
        for (let a = el.parentElement, k = 0; a && a !== doc.body && k < 8; a = a.parentElement, k++) {
          const n = Array.from(a.querySelectorAll('a[href]')).filter((x) => keepSet.has(x)).length;
          if (n) { scope = n <= keepSet.size * 0.6 ? a : null; break; }
        }
        ctx = { arc: m[1], folder: null, scope };
      }
    }
    if (!entries.length) throw new Error('No encontré enlaces a capítulos en esa página');
    const docs = buildDocs(src, entries);
    await DB.replaceDocs(src.id, docs);
    return { files: entries.length, docs: countKeyed(docs), total: docs.length };
  }

  // -- Tipo "covers": no trae capítulos, sólo qué imagen va en cada arco («6 = https://…») --
  function parseCoverList(text, baseUrl) {
    const out = new Map();
    const put = (n, u) => {
      n = +String(n).replace(/\D/g, ''); u = String(u || '').trim().replace(/^<|>$/g, '');
      if (!(n > 0) || !u) return;
      try { u = new URL(u, baseUrl || undefined).href; } catch { return; }
      if (/^(https?:|data:image\/)/i.test(u)) out.set(n, u);
    };
    const t = (text || '').trim();
    if (/^[[{]/.test(t)) {
      try {
        const j = JSON.parse(t);
        if (Array.isArray(j)) j.forEach((x) => x && put(x.arc ?? x.n, x.url ?? x.image ?? x.src));
        else Object.entries(j).forEach(([k, v]) => put(k, typeof v === 'string' ? v : v && (v.url || v.image)));
        return out;
      } catch { /* no es JSON: se lee como líneas */ }
    }
    for (const line of t.split(/\r?\n/)) {
      const l = line.trim(); if (!l || /^(#|\/\/)/.test(l)) continue;
      const m = l.match(/^(?:arc|arco|第)?\s*(\d{1,2})\s*(?:章)?\s*[:=|,\t>-]?\s*(\S+)$/i);
      if (m) put(m[1], m[2]);
    }
    return out;
  }
  async function scanCovers(src) {
    let text = src.cfg.list || '';
    const map = parseCoverList(text);
    if (src.cfg.url) {
      const r = await http({ method: 'GET', url: src.cfg.url, overrideMimeType: 'text/plain; charset=utf-8' });
      for (const [n, u] of parseCoverList(r.responseText, src.cfg.url)) if (!map.has(n)) map.set(n, u);
    }
    const docs = [...map].map(([n, url]) => ({ id: `${src.id}|cover-${n}`, source: src.id, path: `${L().arc} ${n}`, url, fmt: 'img', arcImage: n, keyStr: 'img|' + n, pref: 0 }));
    await DB.replaceDocs(src.id, docs);
    return { files: docs.length, docs: 0, total: docs.length, covers: docs.length };
  }

  async function scanSource(src) {
    if (src.type === 'covers') return scanCovers(src);
    if (src.type === 'webindex') return scanWebIndex(src);
    if (src.type === 'catalog') return scanCatalog(src);
    if (src.type === 'http') return scanHttp(src);
    if (src.type === 'github') return scanGithub(src);
    if (src.type === 'folder') return scanFolder(src);
    return { files: 0, docs: 0 };
  }

  // -- Tipo "template": URL construida con los datos del capítulo --
  function templateUrl(src, k, ep) {
    const t = src.cfg.url;
    if (k.kind !== 'ch' && !/\{ep\}/.test(t)) return null;
    return t.replace(/\{arc\}/g, k.arc).replace(/\{ch\}/g, (k.num || '').toLowerCase()).replace(/\{CH\}/g, k.num || '')
      .replace(/\{ep\}/g, ep).replace(/\{ncode\}/g, ncode).replace(/\{kind\}/g, k.kind);
  }

  // ---- Lectores de formato ----
  const ALLOWED = new Set(['P', 'BR', 'HR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'BLOCKQUOTE',
    'UL', 'OL', 'LI', 'A', 'IMG', 'SPAN', 'DIV', 'RUBY', 'RT', 'RP', 'SUP', 'SUB', 'CODE', 'PRE', 'FIGURE', 'FIGCAPTION', 'CENTER', 'SMALL']);
  function sanitize(html) {
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    const rootEl = doc.body.firstElementChild;
    (function walk(node) {
      for (const el of Array.from(node.children)) {
        if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|FORM|INPUT|BUTTON|NOSCRIPT|TEMPLATE|SVG|LINK|META)$/.test(el.tagName)) { el.remove(); continue; }
        walk(el);
        if (!ALLOWED.has(el.tagName)) { el.replaceWith(...el.childNodes); continue; }
        for (const at of Array.from(el.attributes)) {
          const n = at.name.toLowerCase(), v = at.value.trim();
          const okHref = n === 'href' && el.tagName === 'A' && /^https?:/i.test(v);
          const okSrc = n === 'src' && el.tagName === 'IMG' && /^(https?:|data:image\/)/i.test(v);
          const okAlt = n === 'alt' && el.tagName === 'IMG';
          if (!okHref && !okSrc && !okAlt) el.removeAttribute(at.name);
        }
        if (el.tagName === 'A') { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); }
        if (el.tagName === 'IMG') el.setAttribute('loading', 'lazy');
      }
    })(rootEl);
    return rootEl.innerHTML;
  }

  function mdInline(s) {
    return esc(s)
      .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^)]*&quot;)?\)/g, '<img alt="$1" src="$2">')
      .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^)]*&quot;)?\)/g, '<a href="$2">$1</a>')
      .replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, '<a href="$1">$1</a>')
      .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*(.+?)\*\*|__(.+?)__/g, (m, a, b) => `<strong>${a || b}</strong>`)
      .replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, '$1<em>$2</em>')
      .replace(/(^|\s)_(?!\s)(.+?)_(?=\s|$|[.,!?])/g, '$1<em>$2</em>')
      .replace(/~~(.+?)~~/g, '<s>$1</s>')
      .replace(/ {2,}$/, '<br>');
  }
  function mdToHtml(md) {
    const lines = md.replace(/\r\n?/g, '\n').split('\n');
    const out = []; let para = [], list = null;
    const flushP = () => { if (para.length) { out.push(`<p>${para.map(mdInline).join(' ').replace(/<br> /g, '<br>')}</p>`); para = []; } };
    const flushL = () => { if (list) { out.push(`<${list.t}>${list.items.map((i) => `<li>${mdInline(i)}</li>`).join('')}</${list.t}>`); list = null; } };
    let m;
    for (const raw of lines) {
      const l = raw.replace(/\s+$/, (sp) => (sp.length >= 2 ? '  ' : ''));
      if (!l.trim()) { flushP(); flushL(); continue; }
      if ((m = l.match(/^(#{1,6})\s+(.*)$/))) { flushP(); flushL(); out.push(`<h${m[1].length}>${mdInline(m[2])}</h${m[1].length}>`); continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { flushP(); flushL(); out.push('<hr>'); continue; }
      if ((m = l.match(/^>\s?(.*)$/))) { flushP(); flushL(); out.push(`<blockquote>${mdInline(m[1])}</blockquote>`); continue; }
      if ((m = l.match(/^\s*[-*+]\s+(.*)$/))) { flushP(); if (!list || list.t !== 'ul') { flushL(); list = { t: 'ul', items: [] }; } list.items.push(m[1]); continue; }
      if ((m = l.match(/^\s*\d+[.)]\s+(.*)$/))) { flushP(); if (!list || list.t !== 'ol') { flushL(); list = { t: 'ol', items: [] }; } list.items.push(m[1]); continue; }
      flushL(); para.push(l);
    }
    flushP(); flushL();
    return out.join('\n');
  }
  function txtToHtml(t) {
    const lines = t.replace(/\r\n?/g, '\n').split('\n');
    const hasBlank = lines.some((l) => !l.trim());
    if (!hasBlank) return lines.map((l) => `<p>${esc(l.trim())}</p>`).join('');
    return t.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean)
      .map((b) => `<p>${esc(b).replace(/\n/g, '<br>')}</p>`).join('');
  }
  function htmlToContent(html, selector) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, noscript, nav, header, footer, form, button').forEach((x) => x.remove());
    let el = selector && doc.querySelector(selector);
    if (!el) {
      // El contenedor con más texto en párrafos directos (sirve para casi cualquier lector web)
      let best = null, bestScore = 0;
      for (const c of doc.body ? doc.body.querySelectorAll('*') : []) {
        let sc = 0, n = 0;
        for (const ch of c.children) if (ch.tagName === 'P') { sc += ch.textContent.length; n++; }
        if (n >= 3 && sc > bestScore) { best = c; bestScore = sc; }
      }
      el = best || doc.querySelector('.entry-content, article .content, article, main, #novel_honbun') || doc.body;
    }
    return el ? el.innerHTML : '';
  }

  // ---- PDF: líneas → párrafos ----
  async function pdfOpen(data) {
    return getPdfLib().getDocument({ data: new Uint8Array(data), isEvalSupported: false }).promise;
  }
  async function pdfPageLines(pdf, p) {
    const tc = await (await pdf.getPage(p)).getTextContent();
    const lines = []; let cur = null;
    for (const it of tc.items) {
      if (!('str' in it)) continue;
      const y = it.transform[5], h = it.height || Math.abs(it.transform[3]) || 10;
      if (!cur || Math.abs(y - cur.y) > h * 0.6) { cur = { y, h, w: 0, text: '', page: p }; lines.push(cur); }
      cur.text += it.str; cur.w += it.width || 0;
      if (it.hasEOL) cur = null;
    }
    return lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text);
  }
  function linesToParagraphs(L) {
    const pct = (arr, q) => { const a = arr.slice().sort((x, y) => x - y); return a.length ? a[Math.floor((a.length - 1) * q)] : 0; };
    const gaps = [];
    for (let i = 1; i < L.length; i++) if (L[i].page === L[i - 1].page) gaps.push(L[i - 1].y - L[i].y);
    const g0 = pct(gaps, 0.1) || 14, g9 = pct(gaps, 0.9) || g0;
    const uniform = g9 < g0 * 1.15;          // sin espacio extra entre párrafos
    const maxW = pct(L.map((l) => l.w), 0.9);
    const paras = [];
    let buf = '';
    for (let i = 0; i < L.length; i++) {
      const l = L[i], prev = L[i - 1];
      let brk = !prev;
      if (prev) {
        if (prev.page === l.page && !uniform) brk = (prev.y - l.y) > g0 * 1.18;
        else brk = prev.w < maxW * 0.85 || /^[*※\s]+$/.test(prev.text) || /^[*※\s]+$/.test(l.text);
        if (prev.page !== l.page && !uniform) brk = /[.!?…"”’』」)\]―—*]$/.test(prev.text) && prev.w < maxW * 0.9;
      }
      if (brk && buf) { paras.push(buf); buf = ''; }
      buf = buf ? (/[-‐]$/.test(buf) && !/--$/.test(buf) ? buf.slice(0, -1) + l.text : buf + ' ' + l.text) : l.text;
    }
    if (buf) paras.push(buf);
    return paras;
  }
  async function pdfToParagraphs(data) {
    const pdf = await pdfOpen(data);
    let lines = [];
    for (let p = 1; p <= pdf.numPages; p++) lines = lines.concat(await pdfPageLines(pdf, p));
    return linesToParagraphs(lines);
  }

  // ---- Archivos con VARIOS capítulos (compilaciones) ----
  const normH = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  // Encabezados reconocidos: "Chapter 12: …", "Chapter 123B: …", "Interlude: …", "Intermission: …", etc.
  const HEAD_RE = /^(Chapter\s*(\d+)\s*([A-Za-z])?|Interlude(?:\s+[IVX]+)?|Intermission|Prologue|Epilogue|Appendix|Curtain'?’?s?\s*Close|Side\s*Story|Extra)\s*[:：.\-–—]\s*(.+)$/i;
  function headType(label) {
    if (/^chapter/i.test(label)) return 'ch';
    if (/^(interlude|intermission)/i.test(label)) return 'inter';
    if (/^(curtain|epilogue)/i.test(label)) return 'finale';
    if (/^appendix/i.test(label)) return 'extra';
    if (/^prologue/i.test(label)) return 'prologue';
    if (/^(side|extra)/i.test(label)) return 'side';
    return null;
  }
  function parseHead(text) {
    const m = text.replace(/\s+/g, ' ').trim().match(HEAD_RE);
    if (!m) return null;
    return { type: headType(m[1]), num: m[2] ? String(+m[2]) + (m[3] || '').toUpperCase() : '', title: m[4].trim(), label: m[1] };
  }
  /** Palabras en común entre dos títulos (0..1), para emparejar por título traducido. */
  function titleScore(a, b) {
    const stop = new Set(['the', 'a', 'an', 'of', 'on', 'in', 'to', 'and', 'at', 'for', 'is', 'el', 'la', 'de', 'en', 'y']);
    const words = (s) => new Set(s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !stop.has(w)).map((w) => w.replace(/s$/, '')));
    const A = words(a), B = words(b);
    if (!A.size || !B.size) return 0;
    let n = 0; A.forEach((w) => { if (B.has(w)) n++; });
    return n / Math.min(A.size, B.size);
  }
  /** Elige, de una lista de encabezados, el que corresponde al episodio. */
  const secId = (h) => normH(h.label + h.title).slice(0, 60);
  function notFound(heads) {
    const e = new Error('No encontré ese capítulo dentro del archivo');
    e.sections = heads.map((h) => ({ id: secId(h), label: h.label, title: h.title }));
    return e;
  }
  async function chooseHead(heads, part) {
    if (part.section) return heads.findIndex((h) => secId(h) === part.section);  // elegida a mano
    if (part.kind === 'ch') {
      let i = heads.findIndex((h) => h.type === 'ch' && h.num === part.num);
      if (i < 0 && !/[A-Z]$/.test(part.num)) i = heads.findIndex((h) => h.type === 'ch' && h.num === part.num + 'A');
      return i;
    }
    const want = part.kind === 'prologue' ? 'prologue' : part.kind;
    const opts = heads.map((h, i) => ({ h, i })).filter((o) => o.h.type === want);
    if (!opts.length) return -1;
    // 1) por título (japonés → inglés con el traductor)
    const en = part.titleEn ? await part.titleEn() : '';
    if (en) {
      const sc = opts.map((o) => ({ ...o, s: titleScore(en, o.h.title) })).sort((a, b) => b.s - a.s);
      if (sc[0].s >= 0.34 || (sc[0].s > 0 && (!sc[1] || sc[1].s === 0))) return sc[0].i;
    }
    // 2) por posición: el que viene justo después del capítulo anterior
    if (part.prevNum) {
      const pi = heads.findIndex((h) => h.type === 'ch' && h.num === part.prevNum);
      if (pi >= 0) {
        const after = opts.filter((o) => o.i > pi && !heads.slice(pi + 1, o.i).some((h) => h.type === 'ch'));
        const nx = after[(part.afterIdx || 1) - 1];
        if (nx) return nx.i;
      }
    }
    // Sin título traducido disponible, uno solo del tipo se acepta
    return !en && opts.length === 1 ? opts[0].i : -1;
  }

  /** Extrae de un PDF de compilación sólo el capítulo pedido. Lee el índice y las páginas necesarias. */
  async function pdfExtractPart(data, part, learn) {
    const pdf = await pdfOpen(data);
    const N = pdf.numPages;
    const cache = new Map();
    const lines = async (p) => { if (!cache.has(p)) cache.set(p, await pdfPageLines(pdf, p)); return cache.get(p); };

    // 1) Índice interno ("Chapter 1: Título ...... 3") en las primeras páginas
    let heads = [];
    for (let p = 1; p <= Math.min(6, N) && heads.length < 2; p++) {
      const raw = (await (await pdf.getPage(p)).getTextContent()).items.map((i) => i.str).join(' ');
      const re = /(Chapter\s*\d+\s*[A-Za-z]?|Interlude(?:\s+[IVX]+)?|Intermission|Prologue|Epilogue|Appendix|Curtain'?’?s?\s*Close|Side\s*Story)\s*[:：]\s*(.+?)\s+(\d{1,4})(?=\s+(?:Chapter|Interlude|Intermission|Prologue|Epilogue|Appendix|Curtain|Side\s*Story)\b|\s*$)/gi;
      let m; const found = [];
      while ((m = re.exec(raw))) { const h = parseHead(`${m[1]}: ${m[2]}`); if (h) found.push({ ...h, page: +m[3] }); }
      if (found.length >= 2) heads = found;
    }
    let mode = 'toc';
    if (heads.length < 2) {
      // 2) Sin índice: se recorren las páginas buscando encabezados
      mode = 'scan'; heads = [];
      for (let p = 1; p <= N; p++) {
        (await lines(p)).forEach((l, li) => { if (l.text.length < 160) { const h = parseHead(l.text); if (h) heads.push({ ...h, page: p, line: li }); } });
      }
    }
    if (learn) learn(heads);
    const t = await chooseHead(heads, part);
    if (t < 0) throw notFound(heads);
    const head = heads[t], next = heads.slice(t + 1).find((h) => h.page >= head.page);
    // ¿La línea i es el encabezado h? (tolera mayúsculas espaciadas y título en la línea siguiente)
    const compactU = (x) => x.replace(/\s+/g, '').toUpperCase();
    const isHead = (h) => {
      const lab = compactU(h.label).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp('^' + lab + '[:：.\\-–—]');
      const tt = normH(h.title).slice(0, 8);
      return (L, i) => re.test(compactU(L[i].text)) && (h.type === 'ch' || normH(L[i].text + ' ' + (L[i + 1] ? L[i + 1].text : '')).includes(tt));
    };
    const findHead = (L, h) => { const m = isHead(h); for (let i = 0; i < L.length; i++) if (m(L, i)) return i; return -1; };
    // Ajuste entre la página del índice y la real (portadas, etc.)
    let off = 0;
    if (mode === 'toc') {
      for (const o of [0, 1, -1, 2, -2, 3, 4]) {
        const p = head.page + o;
        if (p >= 1 && p <= N && findHead(await lines(p), head) >= 0) { off = o; break; }
      }
    }
    const start = head.page + off;
    const endPage = next ? Math.min(N, next.page + off) : N;
    let out = [];
    for (let p = start; p <= endPage; p++) {
      let L = await lines(p);
      if (p === start) {
        const i = findHead(L, head);
        if (i >= 0) { const titleNext = !normH(L[i].text).includes(normH(head.title).slice(0, 8)) && L[i + 1] && normH(L[i + 1].text).startsWith(normH(head.title).slice(0, 6)); L = L.slice(i + (titleNext ? 2 : 1)); }
      }
      if (next && p === next.page + off) {
        const j = findHead(L, next);
        if (j < 0 && p !== start) break;      // el siguiente empieza en página nueva
        if (j >= 0) L = L.slice(0, j);
      }
      out = out.concat(L);
    }
    // Quitar cabeceras/pies repetidos y números de página
    const pages = new Set(out.map((l) => l.page)).size;
    const freq = new Map(); out.forEach((l) => { const k = normH(l.text); if (k.length < 60) freq.set(k, (freq.get(k) || 0) + 1); });
    out = out.filter((l) => !/^\d{1,4}$/.test(l.text) && !(pages > 2 && (freq.get(normH(l.text)) || 0) >= Math.max(2, pages * 0.3)));
    return { paras: linesToParagraphs(out), title: head.title };
  }

  // ---- EPUB (ZIP leído por partes; sólo se descomprime lo que se muestra) ----
  async function zipOpen(src) {
    const blob = src instanceof Blob ? src : new Blob([src]);
    const size = blob.size, tailLen = Math.min(size, 65557);
    const tail = new DataView(await blob.slice(size - tailLen).arrayBuffer());
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('El EPUB no es un ZIP válido');
    const cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
    const cd = new DataView(await blob.slice(cdOff, cdOff + cdSize).arrayBuffer());
    const entries = new Map(), dec = new TextDecoder();
    for (let p = 0; p + 46 <= cd.byteLength && cd.getUint32(p, true) === 0x02014b50;) {
      const nlen = cd.getUint16(p + 28, true), xlen = cd.getUint16(p + 30, true), clen = cd.getUint16(p + 32, true);
      const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nlen));
      entries.set(name, { method: cd.getUint16(p + 10, true), csize: cd.getUint32(p + 20, true), lho: cd.getUint32(p + 42, true) });
      p += 46 + nlen + xlen + clen;
    }
    const find = (name) => entries.get(name) || entries.get(decodeURIComponent(name)) || [...entries].find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
    async function bytes(name) {
      const e = find(name);
      if (!e) throw new Error('Falta dentro del EPUB: ' + name);
      const lh = new DataView(await blob.slice(e.lho, e.lho + 30).arrayBuffer());
      const start = e.lho + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
      const raw = blob.slice(start, start + e.csize);
      if (e.method === 0) return new Uint8Array(await raw.arrayBuffer());
      if (e.method === 8) return new Uint8Array(await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      throw new Error('Compresión no soportada dentro del EPUB');
    }
    return { has: (n) => !!find(n), bytes, text: async (n) => new TextDecoder('utf-8').decode(await bytes(n)) };
  }
  const zipResolve = (baseDir, href) => {
    try { return decodeURIComponent(new URL(href, 'http://x/' + baseDir).pathname.slice(1)); } catch { return href; }
  };
  const dirOf = (p) => (p.includes('/') ? p.replace(/[^/]+$/, '') : '');
  const parseXml = (t) => new DOMParser().parseFromString(t, 'application/xml');
  const parseXhtml = (t) => {
    const d = new DOMParser().parseFromString(t, 'application/xhtml+xml');
    return d.querySelector('parsererror') ? new DOMParser().parseFromString(t, 'text/html') : d;
  };

  async function epubOpen(raw) {
    const z = await zipOpen(raw);
    const opfPath = parseXml(await z.text('META-INF/container.xml')).querySelector('rootfile').getAttribute('full-path');
    const base = dirOf(opfPath);
    const opf = parseXml(await z.text(opfPath));
    const manifest = new Map(Array.from(opf.querySelectorAll('manifest > item')).map((i) => [i.getAttribute('id'),
      { path: zipResolve(base, i.getAttribute('href')), type: i.getAttribute('media-type') || '', props: i.getAttribute('properties') || '' }]));
    const spine = Array.from(opf.querySelectorAll('spine > itemref')).map((r) => manifest.get(r.getAttribute('idref'))).filter(Boolean).map((m) => m.path);
    // Índice: EPUB3 (nav) o EPUB2 (toc.ncx). Cada entrada guarda el arco del padre si lo hay ("Arc 4" › "Chapter 5").
    const toc = [];
    const navItem = [...manifest.values()].find((m) => /\bnav\b/.test(m.props));
    const arcOf = (t) => { const m = t.match(/\bArc\s*(\d+)/i); return m ? +m[1] : null; };
    if (navItem) {
      const nav = parseXhtml(await z.text(navItem.path));
      const navs = Array.from(nav.querySelectorAll('nav'));
      const tocNav = navs.find((n) => /toc/.test(n.getAttribute('epub:type') || n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || n.id || '')) || navs[0];
      const walk = (ol, arcCtx) => {
        for (const li of Array.from(ol ? ol.children : []).filter((x) => x.localName === 'li')) {
          const a = Array.from(li.children).find((x) => x.localName === 'a' || x.localName === 'span');
          const label = a ? a.textContent.replace(/\s+/g, ' ').trim() : '';
          const href = a && a.getAttribute('href');
          const arc = arcOf(label) ?? arcCtx;
          if (label) toc.push({ label, arc, path: href ? zipResolve(dirOf(navItem.path), href.split('#')[0]) : null, frag: href && href.includes('#') ? href.split('#')[1] : '' });
          walk(Array.from(li.children).find((x) => x.localName === 'ol'), arc);
        }
      };
      walk(tocNav && Array.from(tocNav.children).find((x) => x.localName === 'ol'), null);
    } else {
      const ncxId = opf.querySelector('spine') && opf.querySelector('spine').getAttribute('toc');
      const ncx = (ncxId && manifest.get(ncxId)) || [...manifest.values()].find((m) => /ncx/.test(m.type));
      if (ncx) {
        const doc = parseXml(await z.text(ncx.path));
        const walk = (parent, arcCtx) => {
          for (const np of Array.from(parent.children).filter((x) => x.localName === 'navPoint')) {
            const label = (np.querySelector('navLabel text') || {}).textContent || '';
            const src = (np.querySelector('content') || { getAttribute: () => '' }).getAttribute('src') || '';
            const arc = arcOf(label) ?? arcCtx;
            toc.push({ label: label.replace(/\s+/g, ' ').trim(), arc, path: src ? zipResolve(dirOf(ncx.path), src.split('#')[0]) : null, frag: src.includes('#') ? src.split('#')[1] : '' });
            walk(np, arc);
          }
        };
        const map = doc.querySelector('navMap'); if (map) walk(map, null);
      }
    }
    return { z, spine, toc };
  }

  /** Convierte una entrada de índice en encabezado reconocible: quita "Arc N," del principio. */
  function epubHead(e) {
    const rest = e.label.replace(/^.*?\bArc\s*\d+\s*[,:：\-–—|›>]*\s*/i, '');
    const h = parseHead(rest) || parseHead(rest.replace(/^(Chapter\s*\d+[A-Za-z]?)\s+(?=\D)/i, '$1: '));
    return h ? { ...h, arc: e.arc, path: e.path, frag: e.frag, tocIdx: e.tocIdx } : null;
  }

  /** HTML de un tramo del EPUB: desde (path,frag) hasta (endPath,endFrag) sin incluirlo. Imágenes internas → data: */
  async function epubSlice(ep, from, to) {
    const i0 = Math.max(0, ep.spine.indexOf(from.path));
    let i1 = to ? ep.spine.indexOf(to.path) : ep.spine.length;
    if (i1 < 0) i1 = ep.spine.length;
    const parts = [];
    for (let i = i0; i <= Math.min(i1, ep.spine.length - 1); i++) {
      const path = ep.spine[i];
      if (to && i === i1 && !(to.frag && path === to.path)) break;   // el siguiente empieza al inicio de este archivo
      const doc = parseXhtml(await ep.z.text(path));
      const body = doc.querySelector('body') || doc.documentElement;
      const cutBefore = (el) => { for (let n = el; n && n !== body; n = n.parentNode) while (n.previousSibling) n.parentNode.removeChild(n.previousSibling); };
      const cutFrom = (el) => { for (let n = el; n && n !== body; n = n.parentNode) while (n.nextSibling) n.parentNode.removeChild(n.nextSibling); el.parentNode && el.parentNode.removeChild(el); };
      if (i === i0 && from.frag) { const s = doc.getElementById(from.frag); if (s) cutBefore(s); }
      if (to && i === i1 && to.frag) { const e = doc.getElementById(to.frag); if (e) cutFrom(e); }
      for (const img of Array.from(body.querySelectorAll('img, image'))) {
        const attr = img.getAttribute('src') ? 'src' : (img.getAttribute('xlink:href') ? 'xlink:href' : 'href');
        const ref = img.getAttribute(attr) || img.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
        if (!ref || /^(https?:|data:)/.test(ref)) continue;
        try {
          const p = zipResolve(dirOf(path), ref);
          const b = await ep.z.bytes(p);
          const mime = /\.png$/i.test(p) ? 'image/png' : /\.gif$/i.test(p) ? 'image/gif' : /\.svg$/i.test(p) ? 'image/svg+xml' : /\.webp$/i.test(p) ? 'image/webp' : 'image/jpeg';
          let bin = ''; for (let k = 0; k < b.length; k += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(k, k + 0x8000));
          const tag = document.createElement('img'); tag.setAttribute('src', `data:${mime};base64,${btoa(bin)}`);
          img.replaceWith(tag.cloneNode());
        } catch { /* imagen faltante: se omite */ }
      }
      parts.push(body.innerHTML);
    }
    return parts.join('\n');
  }

  /** Extrae del EPUB el episodio pedido (o todo, si es un EPUB de un solo capítulo). */
  async function epubExtract(raw, part, learn) {
    const ep = await epubOpen(raw);
    if (!part) return { html: await epubSlice(ep, { path: ep.spine[0], frag: '' }, null), title: '' };
    ep.toc.forEach((e, i) => { e.tocIdx = i; });
    let heads = ep.toc.map(epubHead).filter(Boolean);
    if (heads.length < 2) {
      // Sin índice útil: se mira el primer encabezado de cada archivo del libro
      heads = [];
      for (const path of ep.spine) {
        const doc = parseXhtml(await ep.z.text(path));
        const hEl = doc.querySelector('h1, h2, h3, title');
        const t = hEl ? hEl.textContent.replace(/\s+/g, ' ').trim() : '';
        const h = epubHead({ label: t, arc: null, path, frag: '' });
        if (h) heads.push(h);
      }
    }
    if (learn) learn(heads);
    const pool = heads.filter((h) => h.arc == null || part.arc == null || h.arc === part.arc);
    const t = await chooseHead(pool, part);
    if (t < 0) throw notFound(pool);
    const head = pool[t];
    const same = (x) => x.path === head.path && (x.frag || '') === (head.frag || '');
    // El final es la SIGUIENTE entrada del índice, sea cual sea (Fragment, extras, etc.)
    const next = head.tocIdx != null
      ? ep.toc.slice(head.tocIdx + 1).find((x) => x.path && !same(x))
      : heads.slice(heads.indexOf(head) + 1).find((x) => !same(x));
    let html = await epubSlice(ep, head, next || null);
    // Quitar el encabezado repetido al principio
    const box = document.createElement('div'); box.innerHTML = html;
    const first = box.querySelector('h1, h2, h3, h4');
    if (first && parseHead(first.textContent.replace(/^.*?\bArc\s*\d+\s*[,:：\-–—]*\s*/i, ''))) first.remove();
    return { html: box.innerHTML, title: head.title };
  }

  /** Igual para md/html/txt: corta entre encabezados. */
  async function htmlExtractPart(html, part) {
    const box = document.createElement('div'); box.innerHTML = html;
    const els = Array.from(box.querySelectorAll('h1, h2, h3, h4, p, strong'));
    const heads = [];
    for (const el of els) {
      if (el.tagName === 'STRONG' && el.parentElement && el.parentElement.textContent.trim() !== el.textContent.trim()) continue;
      const blk = el.tagName === 'STRONG' ? el.parentElement : el;
      if (blk.textContent.length > 160) continue;
      const h = parseHead(blk.textContent);
      if (h && !heads.some((x) => x.el === blk)) heads.push({ ...h, el: blk });
    }
    const t = await chooseHead(heads, part);
    if (t < 0) throw notFound(heads);
    const head = heads[t], next = heads[t + 1];
    const out = document.createElement('div');
    // Subir hasta el hijo directo de box para recorrer hermanos
    const top = (el) => { while (el.parentElement && el.parentElement !== box) el = el.parentElement; return el; };
    let n = top(head.el).nextSibling;
    const stop = next ? top(next.el) : null;
    while (n && n !== stop) { const nx = n.nextSibling; out.appendChild(n); n = nx; }
    return { html: out.innerHTML, title: head.title };
  }

  const getPdfLib = () => (typeof pdfjsLib !== 'undefined' ? pdfjsLib : globalThis.pdfjsLib);

  /** Lee los datos de UN documento, sólo cuando se necesita. */
  async function loadRaw(src, doc, binary) {
    let blob = doc.file || null;                       // archivo abierto a mano (vive sólo en esta página)
    if (!blob && src && src.type === 'local') blob = await DB.getContent(doc.id);
    if (!blob && src && src.type === 'folder') {
      const dir = await DB.getHandle(src.id);
      if (!dir) throw new Error('La carpeta ya no está vinculada (⟳ en Ajustes)');
      await ensurePermission(dir);
      let h = dir;
      const parts = doc.path.split('/');
      for (const part of parts.slice(0, -1)) h = await h.getDirectoryHandle(part);
      blob = await (await h.getFileHandle(parts[parts.length - 1])).getFile();
    }
    if (blob) return binary ? blob.arrayBuffer() : blob.text();
    if (src && src.type === 'local') throw new Error('El archivo ya no está en la copia (⟳ para reimportar)');
    const r = await http({ method: 'GET', url: doc.url, headers: src && src.type === 'github' ? ghHeaders(src) : {}, responseType: binary ? 'arraybuffer' : undefined, overrideMimeType: binary ? undefined : 'text/plain; charset=utf-8' });
    return binary ? r.response : r.responseText;
  }

  /** Igual que loadRaw pero devuelve un Blob (permite leer un EPUB por partes sin cargarlo entero). */
  async function loadBlob(src, doc) {
    if (doc.file) return doc.file;
    if (src && src.type === 'local') { const b = await DB.getContent(doc.id); if (b) return b; }
    if (src && src.type === 'folder') {
      const dir = await DB.getHandle(src.id);
      if (!dir) throw new Error('La carpeta ya no está vinculada (⟳ en Ajustes)');
      await ensurePermission(dir);
      let h = dir; const parts = doc.path.split('/');
      for (const part of parts.slice(0, -1)) h = await h.getDirectoryHandle(part);
      return (await h.getFileHandle(parts[parts.length - 1])).getFile();
    }
    return new Blob([await loadRaw(src, doc, true)]);
  }
  /** Aprende qué arcos/capítulos trae una compilación (la 1.ª vez que se abre) para no volver a abrirla sin necesidad. */
  function learnCover(doc) {
    return (heads) => {
      if (!doc.id || doc.file || doc.cover) return;
      const base = doc.key && doc.key.arc;
      const cover = {};
      for (const h of heads) {
        const arc = h.arc != null ? h.arc : base;
        if (arc == null) continue;
        const c = cover[arc] || (cover[arc] = [Infinity, -Infinity]);
        if (h.type === 'ch') { const x = parseInt(h.num, 10); c[0] = Math.min(c[0], x); c[1] = Math.max(c[1], x); }
      }
      const upd = { ...doc, cover, multiArc: Object.keys(cover).map(Number) };
      delete upd.file; delete upd.title; delete upd.titleSelector;
      DB.putDocs([upd]).catch(() => {});
    };
  }

  /** Devuelve {html, title} saneado. No se guarda en ningún lado: vive mientras estés en la página. */
  async function readDoc(src, doc, part) {
    let html;
    const multi = doc.multiArc != null || (doc.key && doc.key.kind === 'multi');
    if (doc.fmt === 'pdf') {
      const lib = getPdfLib();
      if (!lib) throw new Error('No se pudo cargar el lector de PDF (pdf.js)');
      let paras;
      if (multi && part) { const r = await pdfExtractPart(await loadRaw(src, doc, true), part, learnCover(doc)); paras = r.paras; doc = { ...doc, title: r.title }; }
      else paras = await pdfToParagraphs(await loadRaw(src, doc, true));
      html = paras.map((p) => (/^[*※\s]+$/.test(p) ? '<p class="wct-src-sep">※ ※ ※</p>' : `<p>${esc(p)}</p>`)).join('');
    } else if (doc.fmt === 'epub') {
      const r = await epubExtract(await loadBlob(src, doc), multi ? (part || null) : null, learnCover(doc));
      html = r.html; if (r.title) doc = { ...doc, title: r.title };
    } else {
      const text = await loadRaw(src, doc, false);
      if (doc.fmt === 'md' || doc.fmt === 'markdown') html = mdToHtml(text);
      else if (doc.fmt === 'txt') html = txtToHtml(text);
      else html = htmlToContent(text, (src && src.cfg && src.cfg.selector) || '');
      if (multi && part) { const r = await htmlExtractPart(html, part); html = r.html; doc = { ...doc, title: r.title }; }
      if (doc.titleSelector) {
        const tEl = new DOMParser().parseFromString(text, 'text/html').querySelector(doc.titleSelector);
        if (tEl) doc.title = tEl.textContent.trim();
      }
    }
    html = sanitize(html);
    const box = document.createElement('div');
    box.innerHTML = html;
    let title = doc.title ? (cleanSourceTitle(doc.title) || doc.title) : '';
    const addArt = () => { if (doc.image) box.insertAdjacentHTML('afterbegin', sanitize(`<p class="wct-src-art"><img src="${esc(doc.image)}" alt=""></p>`)); };
    const first = box.firstElementChild;
    if (first && (/^H[1-3]$/.test(first.tagName) || (first.tagName === 'P' && first.textContent.length < 180 && /\b(Arc|Chapter|Interlude|Prologue|Curtain|Appendix)\b/i.test(first.textContent)))) {
      if (!title) title = cleanSourceTitle(first.textContent.trim());
      first.remove();
    }
    if (!box.textContent.trim() && !box.querySelector('img')) throw new Error('El archivo no tiene texto legible');
    addArt();
    return { html: box.innerHTML, title };
  }
  /** "Arc 5, Chapter 14 – “The Sword Demon”" → "The Sword Demon" */
  function cleanSourceTitle(t) {
    if (!t) return '';
    let m = t.match(/[“"「『](.+)[”"」』]\s*$/);
    if (m) return m[1].trim();
    m = t.match(/(?:Chapter\s*\d+[A-Za-z]?|Interlude(?:\s+[IVX]+)?|Prologue|Curtain'?’?s Close|Appendix)\s*[:：–—-]\s*(.+)$/i);
    return m ? m[1].trim() : '';
  }

  // ---- Lista completa de episodios (para contar interludios por arco) ----
  async function fetchDocument(url) {
    const r = await fetch(url, { credentials: 'include' });
    return new DOMParser().parseFromString(await r.text(), 'text/html');
  }
  async function getEpList(needN) {
    const key = 'eplist:' + ncode;
    const c = GM_getValue(key, null);
    if (c && (!needN || c.max >= needN)) return c.items;
    const first = await fetchDocument(`/${ncode}/`);
    const pages = totalPages(first);
    const rest = await pool(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => i + 2), 3, (p) => fetchDocument(`/${ncode}/?p=${p}`));
    const items = [first, ...rest].flatMap(extractIndex).filter((i) => i.type === 'ep').map((i) => ({ n: +i.n, title: i.title })).sort((a, b) => a.n - b.n);
    GM_setValue(key, { max: items.length ? items[items.length - 1].n : 0, items, at: Date.now() });
    return items;
  }

  // ---- Índice completo (con encabezados) y agrupación por arcos ----
  // Un grupo de arco va desde su primer episodio hasta justo antes del primero del arco siguiente,
  // en el orden del índice: incluye las historias paralelas (番外編…) publicadas entremedio.
  const FULLIDX_TTL = 6 * 3600e3;
  function dedupeHeads(all) {
    return all.filter((it, i) => !(it.type === 'ch' && all.slice(Math.max(0, i - 400), i).some((p) => p.type === 'ch' && p.title === it.title)));
  }
  async function getFullIndex({ have, onProgress } = {}) {
    const key = 'fullidx:' + ncode;
    const c = GM_getValue(key, null);
    const known = c && new Set(c.items.filter((i) => i.type === 'ep').map((i) => +i.n));
    const fresh = c && Date.now() - c.at < FULLIDX_TTL && (!have || have.every((n) => known.has(+n)));
    if (fresh) return c.items;
    const first = location.search === '' && !isChapter ? document : await fetchDocument(`/${ncode}/`);
    const pages = totalPages(first);
    let done = 0;
    const rest = await pool(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => i + 2), 3, async (p) => {
      const d = await fetchDocument(`/${ncode}/?p=${p}`); onProgress && onProgress(++done, pages - 1); return d;
    });
    const items = dedupeHeads([first, ...rest].flatMap(extractIndex)).map(({ type, title, href, n, date, edited }) => ({ type, title, href, n, date, edited }));
    GM_setValue(key, { items, at: Date.now() });
    const eps = items.filter((i) => i.type === 'ep').map((i) => ({ n: +i.n, title: i.title })).sort((a, b) => a.n - b.n);
    GM_setValue('eplist:' + ncode, { max: eps.length ? eps[eps.length - 1].n : 0, items: eps, at: Date.now() });
    return items;
  }
  function arcGroups(items) {
    const groups = []; let cur = null;
    for (const it of items) {
      const p = it.type === 'ch' ? parseTitle(it.title) : null;
      if (p && p.kind === 'arc' && p.arc > 0) { cur = { arc: p.arc, ja: p.inner, items: [] }; groups.push(cur); }
      if (!cur) { cur = { arc: 1, ja: '', items: [] }; groups.push(cur); }
      cur.items.push(it);
    }
    for (const g of groups) {
      const eps = g.items.filter((i) => i.type === 'ep');
      g.count = eps.length; g.first = eps.length ? +eps[0].n : 0; g.last = eps.length ? +eps[eps.length - 1].n : 0;
      g.from = (eps.find((e) => e.date) || {}).date || ''; g.to = ([...eps].reverse().find((e) => e.date) || {}).date || '';
    }
    return groups;
  }
  /** Arco al que pertenece un episodio según el índice guardado (incluye historias paralelas entremedio). */
  function arcOfEpisode(n) {
    const c = GM_getValue('fullidx:' + ncode, null); if (!c) return null;
    const g = arcGroups(c.items).find((x) => n >= x.first && n <= x.last);
    return g ? g.arc : null;
  }

  // ---- Imagen de cada arco: puesta a mano (URL o archivo) o encontrada en tus fuentes ----
  const arcImgKey = () => 'arcimg:' + ncode;
  const arcImgCache = new Map();   // n → URL lista para <img> (vive sólo en esta página)
  async function arcImageURL(n) {
    if (arcImgCache.has(n)) return arcImgCache.get(n);
    const job = (async () => {
      const man = GM_getValue(arcImgKey(), {})[n];
      if (man && man.hidden) return '';
      if (man && man.url) return man.url;
      if (man && man.local) { const b = await DB.getContent(`arcimg:${ncode}:${n}`); if (b) return URL.createObjectURL(b); }
      const act = new Map(activeSources().map((x, i) => [x.id, i]));
      if (!act.size) return '';
      const docs = (await DB.byKey('img|' + n)).filter((d) => act.has(d.source))
        .sort((a, b) => act.get(a.source) - act.get(b.source) || (a.pref || 0) - (b.pref || 0) || a.path.length - b.path.length);
      for (const d of docs) {
        try {
          const src = srcById(d.source);
          if (src.type === 'local' || src.type === 'folder') return URL.createObjectURL(await loadBlob(src, d));
          if (/^data:image\//i.test(d.url)) return d.url;
          const r = await http({ method: 'GET', url: d.url, responseType: 'blob', headers: src.type === 'github' ? ghHeaders(src) : {} });
          return URL.createObjectURL(r.response);
        } catch (e) { console.warn('[WCT] imagen de arco', d.path, e.message); }
      }
      return '';
    })();
    arcImgCache.set(n, job);
    return job;
  }
  async function fillArcImages(scope) {
    for (const box of $$('[data-arcimg]', scope)) {
      const n = +box.dataset.arcimg;
      const url = await arcImageURL(n).catch(() => '');
      box.innerHTML = url ? `<img src="${esc(url)}" alt="${esc(L().arc + ' ' + n)}" loading="lazy">` : '';
      box.hidden = !url;
    }
  }

  /** Página pública del capítulo en el sitio de la traducción (si la hay). */
  function originalPage(src, doc) {
    if (!doc) return '';
    if (doc.page) return doc.page;
    if (src && src.type === 'template' && doc.url) return doc.url;
    if (src && src.type === 'github' && doc.url) {
      const m = doc.url.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/);
      if (m) return `https://github.com/${m[1]}/${m[2]}/blob/${m[3]}/${m[4]}`;
    }
    return '';
  }
  const linkKey = (n) => `link:${ncode}:${n}`;   // archivo elegido a mano para un episodio
  const pickKey = (n) => `pick:${ncode}:${n}`;   // fuente preferida entre varias

  /** Candidatos [{src, doc, manual?}] del episodio, por prioridad. Sólo consulta el índice: no abre archivos. */
  async function findCandidates(title, n) {
    const act = activeSources(), out = [];
    if (!act.length) return out;
    const order = new Map(act.map((s, i) => [s.id, i]));
    const linkV = GM_getValue(linkKey(n), null);
    const link = linkV && (typeof linkV === 'string' ? linkV : linkV.id);
    if (link) {
      const doc = await DB.getDoc(link);
      if (doc && order.has(doc.source)) out.push({ src: srcById(doc.source), doc, manual: true, section: linkV.section || '' });
    }
    const p = parseTitle(title);
    if (p) {
      const eplist = (p.kind === 'inter' || p.kind === 'finale') ? await getEpList(n) : null;
      const ks = episodeKey(title, n, eplist);
      if (ks) {
        let docs = (await DB.byKey(ks)).filter((d) => order.has(d.source) && d.id !== link);
        // Interludios / finales: si la fuente tiene nombres, se empareja por título (el orden falla si faltan episodios)
        if ((p.kind === 'inter' || p.kind === 'finale') && p.arc != null) {
          const pool = (await DB.byKeyPrefix(`${p.arc}|${p.kind}|`)).filter((d) => order.has(d.source) && d.id !== link);
          const nameOf = (d) => (d.label || d.path.split('/').pop().replace(/\.[^.]+$/, '')).replace(/[_]+/g, ' ')
            .replace(/^.*?\b(Interlude|Intermission|Curtain'?’?s?\s*Close)\b\s*(?:[IVX]+\b)?\s*[:：\-–—]?\s*/i, '');
          const named = pool.filter((d) => /[A-Za-z]{3}/.test(nameOf(d)));
          if (named.length) {
            const en = await titleEnOf(p.inner);
            const jas = await toJaMany(named.map(nameOf));
            const scoreOf = new Map(named.map((d, i) => [d.id, Math.max(en ? titleScore(en, nameOf(d)) : 0, jaScore(p.inner, jas[i]))]));
            const jaOk = new Map(named.map((d, i) => [d.id, !!jas[i]]));
            // Títulos de los otros interludios/finales del mismo arco (para detectar un capítulo que es de otro episodio)
            const others = (eplist || []).filter((e) => +e.n !== +n).map((e) => parseTitle(e.title)).filter((q) => q && q.kind === p.kind && q.arc === p.arc).map((q) => q.inner);
            const jaById = new Map(named.map((d, i) => [d.id, jas[i]]));
            const belongsElsewhere = (x) => {
              const ja = jaById.get(x.id); if (!ja) return false;
              const mine = scoreOf.get(x.id) || 0;
              return others.some((o) => { const sc = jaScore(o, ja); return sc >= 0.6 && sc > mine; });
            };
            const bySrc = new Map();
            for (const d of named) {
              const sc = scoreOf.get(d.id), cur = bySrc.get(d.source);
              if (!cur || sc > cur.sc) bySrc.set(d.source, { d, sc, tie: false });
              else if (sc === cur.sc) cur.tie = true;
            }
            for (const [sid, b] of bySrc) {
              if (b.sc >= 0.34 && !b.tie) docs = [b.d, ...docs.filter((x) => x.source !== sid)];   // el título manda en esa fuente
              else docs = docs.filter((x) => x.source !== sid || !belongsElsewhere(x));   // es claramente OTRO interludio del arco: fuera
            }
          }
        }
        docs.sort((a, b) => (order.get(a.source) - order.get(b.source)) || ((FMT_RANK[a.fmt] ?? 9) - (FMT_RANK[b.fmt] ?? 9)));
        docs.forEach((doc) => out.push({ src: srcById(doc.source), doc }));
        // Compilaciones del mismo arco (se recorta el capítulo al abrirlo)
        const arc = p.kind === 'prologue' ? 1 : p.arc;
        if (arc != null) {
          const want = parseInt(p.num, 10);
          const prev = prevChapterNum(eplist, n, arc);
          const rng = (d) => (d.cover ? d.cover[arc] : [d.from, d.to]);   // rango aprendido o el del nombre
          const fits = (d) => {
            if (d.cover && !d.cover[arc]) return false;
            if (p.kind !== 'ch') return true;
            const r = rng(d); return want >= r[0] && want <= r[1];
          };
          const multis = (await DB.byMultiArc(arc)).filter((d) => order.has(d.source) && d.id !== link && fits(d));
          const inRange = (d, x) => { const r = rng(d); return x != null && r && x >= r[0] && x <= r[1]; };
          const penalty = (d) => (/outdated/i.test(d.path) ? 4 : 0) + (d.cover ? 0 : 1) + (/full arc|complete/i.test(d.path) ? 1 : 0);
          multis.sort((a, b) => (order.get(a.source) - order.get(b.source)) || ((inRange(b, prev) ? 1 : 0) - (inRange(a, prev) ? 1 : 0))
            || (penalty(a) - penalty(b)) || ((FMT_RANK[a.fmt] ?? 9) - (FMT_RANK[b.fmt] ?? 9)) || a.path.localeCompare(b.path, undefined, { numeric: true }));
          multis.forEach((doc) => out.push({ src: srcById(doc.source), doc }));
        }
        // Plantillas: sólo se arma la URL; se descarga si eliges esa opción
        for (const src of act.filter((s) => s.type === 'template')) {
          const k = { arc: p.kind === 'prologue' ? 1 : p.arc, kind: p.kind, num: (p.num || '').toUpperCase() };
          const url = templateUrl(src, k, n);
          if (url) out.push({ src, doc: { id: src.id + '|' + url, source: src.id, path: url, url, page: url, fmt: 'html', titleSelector: src.cfg.titleSelector } });
        }
        out.sort((a, b) => (b.manual ? 1 : 0) - (a.manual ? 1 : 0) || order.get(a.src.id) - order.get(b.src.id));
      }
    }
    // La preferida (si la elegiste antes) va primero
    const pick = GM_getValue(pickKey(n), null);
    const i = out.findIndex((c) => c.doc.id === pick);
    if (i > 0) out.unshift(out.splice(i, 1)[0]);
    return out;
  }

  /** Último capítulo numerado del arco antes del episodio n (para ubicar interludios). */
  function prevChapterNum(eplist, n, arc) {
    if (!eplist) return null;
    let last = null;
    for (const e of eplist) { if (+e.n >= +n) break; const q = parseTitle(e.title); if (q && q.kind === 'ch' && q.arc === arc) last = parseInt(halfWidth(q.num), 10); }
    return last;
  }
  /** Varios textos ingleses traducidos al japonés (para comparar títulos). Quedan guardados. */
  async function toJaMany(list) {
    const out = list.map((x) => GM_getValue('tja:' + hash(x), null));
    const miss = list.map((x, i) => (out[i] == null ? i : -1)).filter((i) => i >= 0);
    if (miss.length) {
      try {
        const r = (await translateLines(miss.map((i) => list[i]), null, null, 'en', 'ja', 'google')).result;
        miss.forEach((i, k) => { out[i] = r[k] || ''; if (r[k]) GM_setValue('tja:' + hash(list[i]), r[k]); });
      } catch { /* sin conexión: se compara sólo en inglés */ }
    }
    return out.map((x) => x || '');
  }
  /** Coincidencia de caracteres entre dos títulos japoneses (0..1). */
  function jaScore(a, b) {
    const clean = (x) => new Set(Array.from((x || '').replace(/[\s\p{P}\p{S}ー―〜]/gu, '')));
    const A = clean(a), B = clean(b);
    if (!A.size || !B.size) return 0;
    let n = 0; A.forEach((c) => { if (B.has(c)) n++; });
    return n / Math.min(A.size, B.size);
  }
  /** Título japonés de un episodio traducido al inglés (una vez; queda guardado). */
  async function titleEnOf(inner) {
    if (!inner) return '';
    const k = 'ten:' + hash(inner);
    let v = GM_getValue(k, '');
    if (!v) { try { v = (await translateLines([inner], null, null, 'ja', 'en', 'google')).result[0] || ''; if (v) GM_setValue(k, v); } catch { v = ''; } }
    return v;
  }
  /** Datos del episodio para recortarlo de una compilación. */
  function episodePart(title, n, eplist) {
    const p = parseTitle(title);
    if (!p) return null;
    const prev = prevChapterNum(eplist, n, p.arc);
    // cuántos episodios del mismo tipo hay desde el último capítulo (1 = el primero)
    let afterIdx = 1;
    if (eplist && p.kind !== 'ch') {
      afterIdx = 0;
      for (const e of eplist) {
        if (+e.n > +n) break;
        const q = parseTitle(e.title);
        if (!q || q.arc !== p.arc) continue;
        if (q.kind === 'ch') afterIdx = 0; else if (q.kind === p.kind) afterIdx++;
      }
      afterIdx = afterIdx || 1;
    }
    return {
      kind: p.kind, num: (p.num || '').toUpperCase(), prevNum: prev != null ? String(prev) : '', afterIdx,
      titleEn: () => titleEnOf(p.inner),
    };
  }
  /** Rangos de compilaciones para marcar el índice: [{arc, from, to, names}] */
  async function availableRanges() {
    const act = new Map(activeSources().filter((s) => s.type !== 'template').map((s) => [s.id, s.name]));
    if (!act.size) return [];
    const out = [];
    for (const d of await DB.allMulti()) {
      if (!act.has(d.source) || out.some((o) => o.id === d.id)) continue;
      if (d.cover) { for (const [a, r] of Object.entries(d.cover)) if (r[1] >= r[0]) out.push({ id: d.id, arc: +a, from: r[0], to: r[1], name: act.get(d.source) }); }
      else if (d.to >= d.from && !(d.from === 0 && d.to === 99999)) out.push({ id: d.id, arc: d.key.arc, from: d.from, to: d.to, name: act.get(d.source) });
    }
    return out;
  }

  /** Para el índice: Map keyStr → [nombres de fuente]. Sólo lee claves, ningún archivo. */
  async function availableKeys() {
    const act = new Map(activeSources().filter((s) => s.type !== 'template').map((s) => [s.id, s.name]));
    const out = new Map();
    if (!act.size) return out;
    for (const [ks, ids] of await DB.allKeys()) {
      const names = [...ids].filter((id) => act.has(id)).map((id) => act.get(id));
      if (names.length) out.set(ks, names);
    }
    return out;
  }

  /** Búsqueda libre por nombre/ruta en las fuentes activas (para vincular a mano). */
  async function searchDocs(query) {
    const words = query.toLowerCase().replace(/[_–—-]+/g, ' ').split(/\s+/).filter(Boolean);
    const out = [];
    for (const src of activeSources().filter((s) => s.type !== 'template')) {
      for (const d of await DB.docsOf(src.id)) {
        if (d.fmt === 'img') continue;
        const hay = (d.path + ' ' + (d.label || '')).toLowerCase().replace(/[_–—-]+/g, ' ');
        if (words.every((w) => hay.includes(w))) out.push({ src, doc: d });
        if (out.length >= 200) return out;
      }
    }
    return out;
  }

  /** Idioma aproximado de un texto (palabras frecuentes). Devuelve código o '' si no está claro. */
  function detectLang(text) {
    const t = (text || '').slice(0, 6000);
    const cjk = (t.match(/[\u3040-\u30ff\u4e00-\u9fff]/g) || []).length;
    if (cjk > t.length * 0.2) return /[\u3040-\u30ff]/.test(t) ? 'ja' : 'zh';
    if ((t.match(/[\uac00-\ud7af]/g) || []).length > t.length * 0.2) return 'ko';
    if ((t.match(/[\u0400-\u04ff]/g) || []).length > t.length * 0.2) return 'ru';
    const words = t.toLowerCase().match(/[a-zà-ÿ']+/g) || [];
    if (words.length < 30) return '';
    const SW = {
      en: 'the and of to was that his her with he she it is you had for as not but they this were be at have from',
      es: 'el la los las que y de del en un una por con no se su lo como para pero más le era estaba',
      pt: 'o a os as que e de do da em um uma para com não se seu sua mas como ele ela estava era',
      fr: 'le la les des que et de du en un une est il elle pas ne se son sa mais pour avec dans était',
      it: 'il lo la gli le che e di del della un una per con non si suo sua ma come era sono',
      de: 'der die das und nicht ist ich sie er mit den ein eine zu von auf dem war es sich auch',
    };
    const score = {};
    for (const [lang, list] of Object.entries(SW)) { const set = new Set(list.split(' ')); score[lang] = words.filter((w) => set.has(w)).length / words.length; }
    const [best, second] = Object.entries(score).sort((a, b) => b[1] - a[1]);
    return best[1] >= 0.15 && best[1] >= second[1] * 1.4 ? best[0] : '';
  }

  /* =========================================================
   *  CONTROLADOR DE TRADUCCIÓN POR PARTES
   *  Traduce sólo lo pedido (todo, lo visible o nada) y guarda lo hecho.
   * ---------------------------------------------------------
   *  makeTranslator(o) recibe:
   *    items [texto], apply(i, tr), mark(i, on)?, cacheKey?, sl?, onState?
   *  y devuelve la API pública:
   *    request(idxs, extend) . encola; con extend adelanta párrafos
   *                            siguientes (hasta ~1600 caracteres / 40
   *                            extras) y agrupa con debounce 250/450 ms.
   *    all() ................. traduce todo lo pendiente.
   *    lazy(els, always) ..... IntersectionObserver con margen de 900 px:
   *                            pide lo visible y se adelanta.
   *    pause() ............... deja de pedir (lo ya traducido se conserva).
   *    stop() ................ desconecta el observer del modo lectura.
   *    kill() ................ cancela para siempre y libera su suscripción.
   *    state() / left() ...... { total, left, running, lazy, error, wait }.
   *
   *  Caché: cacheKey (clave GM) guarda el array de resultados; al abrir se
   *  pintan primero los valores cacheados. GQ.subs se usa para reflejar en
   *  las barras las esperas globales de Google. Los flags `dead` y `paused`
   *  se consultan en cada lote. Lo usan el capítulo (mtTC) y las fuentes
   *  propias (srcTC).
   * ========================================================= */
  function makeTranslator(o) {
    // o: { items: [texto], apply(i, tr), mark(i, on)?, cacheKey?, sl, onState(state)? }
    const res = new Array(o.items.length).fill(null);
    const need = (i) => res[i] == null && o.items[i] && o.items[i].trim();
    let queue = new Set(), timer = null, chain = Promise.resolve(), obs = null, dead = false, paused = false, running = 0, lastErr = '';
    const cached = o.cacheKey && GM_getValue(o.cacheKey, null);
    if (cached && cached.length === res.length) cached.forEach((t, i) => { if (t != null) { res[i] = t; o.apply(i, t); } });
    const pendingCount = () => res.reduce((n, _, i) => n + (need(i) ? 1 : 0), 0);
    const waitSec = () => (running > 0 && GQ.until > Date.now() ? Math.ceil((GQ.until - Date.now()) / 1000) : 0);
    const state = () => o.onState && o.onState({ total: o.items.filter((x) => x && x.trim()).length, left: pendingCount(), running: running > 0 && !paused, lazy: !!obs, error: lastErr, wait: paused ? 0 : waitSec() });
    GQ.subs.add(state);
    function flush() {
      timer = null;
      const want = [...queue].filter(need); queue.clear();
      if (!want.length) { state(); return chain; }
      want.forEach((i) => o.mark && o.mark(i, true));
      running++; state();
      chain = chain.then(async () => {
        if (dead || paused) { want.forEach((i) => o.mark && o.mark(i, false)); return; }
        const { errors } = await translateLines(want.map((i) => o.items[i]), (ix, r) => {
          if (dead) return;
          ix.forEach((k) => { const i = want[k]; if (r[k] != null) { res[i] = r[k]; o.apply(i, r[k]); } if (o.mark) o.mark(i, false); });
          state();
        }, null, o.sl || 'ja', undefined, undefined, () => dead || paused);
        if (dead) return;
        want.forEach((i) => o.mark && o.mark(i, false));
        lastErr = errors.length ? errors[0] : '';
        if (o.cacheKey) GM_setValue(o.cacheKey, res);
      }).catch((e) => { lastErr = e.message; }).finally(() => { running--; state(); });
      return chain;
    }
    const api = {
      left: pendingCount,
      request(idxs, extend) {
        paused = false;
        idxs.forEach((i) => queue.add(i));
        if (extend && idxs.length) {   // al ir leyendo: se adelantan los párrafos siguientes en el mismo lote
          let chars = idxs.reduce((n, i) => n + ((o.items[i] || '').length), 0), added = 0;
          for (let j = Math.max(...idxs) + 1; j < o.items.length && chars < 1600 && added < 40; j++) {
            if (need(j) && !queue.has(j)) { queue.add(j); chars += o.items[j].length; added++; }
          }
        }
        if (!timer) timer = setTimeout(flush, extend ? 450 : 250);
      },
      all() { paused = false; o.items.forEach((_, i) => queue.add(i)); clearTimeout(timer); return flush(); },
      lazyActive: () => !!obs,
      pause() { paused = true; api.stop(); queue.clear(); clearTimeout(timer); timer = null; state(); },
      lazy(els, always) {
        api.stop(); paused = false;
        if (typeof IntersectionObserver === 'undefined') return api.all();
        (always || []).forEach((i) => queue.add(i));
        obs = new IntersectionObserver((ents) => {
          const v = ents.filter((e) => e.isIntersecting).map((e) => +e.target.dataset.ti);
          if (v.length) api.request(v.filter(need), true);
        }, { rootMargin: '900px 0px' });
        els.forEach(([i, el]) => { el.dataset.ti = i; obs.observe(el); });
        if (queue.size) api.request([]);
      },
      stop() { if (obs) obs.disconnect(); obs = null; if (!dead) state(); },
      kill() { dead = true; api.stop(); clearTimeout(timer); GQ.subs.delete(state); },
      state,
    };
    return api;
  }

  /* =========================================================
   *  ESTILOS (look Witch Cult Translations)
   * ---------------------------------------------------------
   *  Todo el CSS va en un único GM_addStyle.
   *  Variables en html.wct-on: --wct-bg, --wct-bg2, --wct-fg, --wct-head,
   *  --wct-muted, --wct-link, --wct-linkh, --wct-line, --wct-accent,
   *  --wct-block; html.wct-light las cambia. #wct-root usa all:initial para
   *  aislar la interfaz del CSS de syosetu.
   *  Clases/atributos de estado: html.wct-on / wct-ads / wct-light;
   *  #wct-root.mode-tr|mode-bi|mode-orig; .view-source / .view-raw;
   *  .hide-titles; y data-rfont, data-rspacing, data-rtracking, data-ralign,
   *  data-rimages, data-rtitles para las opciones de lectura.
   *  El bloque está agrupado con comentarios: «Barra superior», «Hero»,
   *  «Capítulo», «Fuentes propias», «Anuncios…», «Flotantes», «Panel de
   *  ajustes»… Busca esas etiquetas para situarte.
   *  Las primeras reglas ocultan la página original (salvo los anuncios,
   *  que se superponen) y muestran sólo #wct-root.
   * ========================================================= */
  GM_addStyle(`
@import url('https://fonts.googleapis.com/css2?family=Lora:ital,wght@0,400;0,600;0,700;1,400&family=Cormorant+Garamond:wght@300;400;500&display=swap');
html.wct-on:not(.wct-ads) body > *:not(#wct-root) { display: none !important; }
html.wct-on.wct-ads body > *:not(#wct-root) { height:0 !important; min-height:0 !important; max-height:0 !important; overflow:hidden !important; pointer-events:none !important; margin:0 !important; padding:0 !important; border:0 !important; }
html.wct-on .wct-orig-off { display:none !important; }
html.wct-on.wct-ads .wct-ad-float { position:absolute !important; top:0; left:0; margin:0 !important; z-index:5; visibility:visible; pointer-events:auto !important; box-sizing:border-box; text-align:center; }
html.wct-on.wct-ads .wct-ad-float * { pointer-events:auto !important; }
html.wct-on.wct-ads .wct-ad-float.c-ad--layout-horizontal { display:flex !important; justify-content:center !important; align-items:flex-start; flex-wrap:nowrap; gap:40px; }
html.wct-on.wct-ads .wct-ad-float .wct-ad-off, html.wct-on.wct-ads .wct-ad-float.wct-ad-gone { position:absolute !important; left:-10000px !important; top:0 !important; pointer-events:none !important; }
#wct-root .wct-ad.wct-ad-collapsed { display:none !important; }
html.wct-on, html.wct-on body { background: var(--wct-bg) !important; margin: 0 !important; padding: 0 !important; }
html.wct-on { --wct-bg:#2a2c35; --wct-bg2:#32343e; --wct-fg:#d6d6d6; --wct-head:#c8c8c8; --wct-muted:#9a9ca5;
  --wct-link:#a9c8f5; --wct-linkh:#d3e3ff; --wct-line:#4a4c56; --wct-accent:#e48ae8; --wct-block:#7a7a7a; }
html.wct-on.wct-light { --wct-bg:#ffffff; --wct-bg2:#f6f5fa; --wct-fg:#3b3b3b; --wct-head:#555; --wct-muted:#8a8a8a;
  --wct-link:#796BAE; --wct-linkh:#5a4c94; --wct-line:#e2e2e2; --wct-accent:#e48ae8; --wct-block:#9a9a9a; }

#wct-root { all: initial; display:block; background:var(--wct-bg); color:var(--wct-fg); min-height:100vh;
  font-family: Lora, Georgia, 'Times New Roman', serif; font-size:var(--wct-fs); line-height:var(--wct-lh);
  -webkit-font-smoothing: antialiased; }
#wct-root * { box-sizing:border-box; }
#wct-root a { color:var(--wct-link); text-decoration:none; transition:color .15s; }
#wct-root a:hover { color:var(--wct-linkh); text-decoration:underline; }
#wct-root .wct-wrap { max-width:var(--wct-w); margin:0 auto; padding:0 22px 120px; }

/* Barra superior */
#wct-root .wct-top { position:sticky; top:0; z-index:5; background:var(--wct-bg); border-bottom:1px solid var(--wct-line);
  box-shadow:0 2px 8px rgba(0,0,0,.18); }
#wct-root .wct-top-in { max-width:1100px; margin:0 auto; display:flex; align-items:center; justify-content:space-between; padding:10px 18px; gap:12px; }
#wct-root .wct-brand { display:flex; align-items:center; gap:10px; font-family:'Cormorant Garamond', Georgia, serif; font-size:20px;
  letter-spacing:.12em; text-transform:uppercase; color:var(--wct-head); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
#wct-root .wct-brand svg { flex:none; }
#wct-root .wct-burger { border:1px solid var(--wct-muted); color:var(--wct-head); background:none; width:40px; height:36px; cursor:pointer;
  display:flex; align-items:center; justify-content:center; font-size:20px; border-radius:2px; }

/* Hero (índice) */
#wct-root .wct-hero { text-align:center; padding:34px 0 8px; }
#wct-root .wct-hero h1 { font-family:'Cormorant Garamond', Georgia, serif; font-weight:300; font-size:clamp(34px,6vw,58px);
  letter-spacing:.06em; text-transform:uppercase; color:var(--wct-head); margin:18px 0 6px; line-height:1.1; }
#wct-root .wct-hero .wct-sub { color:var(--wct-fg); font-size:.95em; margin:0 0 4px; }
#wct-root .wct-hero .wct-orig { color:var(--wct-muted); font-size:.8em; }

/* Toggle de tema estilo WCT */
#wct-root .wct-switch { display:inline-flex; align-items:center; width:64px; height:32px; border-radius:20px; background:#1d1e24;
  border:2px solid #44464f; position:relative; cursor:pointer; margin:18px auto 6px; padding:0; }
#wct-root .wct-light-mode .wct-switch, html.wct-light #wct-root .wct-switch { background:#ddd; border-color:#ccc; }
#wct-root .wct-switch .star { position:absolute; left:6px; top:4px; font-size:18px; line-height:20px; color:#e7b53c; }
#wct-root .wct-switch .knob { position:absolute; right:3px; top:2px; width:24px; height:24px; border-radius:50%; background:#fff; transition:all .25s; }
html.wct-light #wct-root .wct-switch .knob { right:33px; background:#796BAE; }
html.wct-light #wct-root .wct-switch .star { left:auto; right:8px; color:#e7b53c; }

/* Secciones / Phases */
#wct-root .wct-section-title { text-align:center; font-family:Lora, Georgia, serif; font-weight:700; color:var(--wct-head);
  font-size:1.6em; margin:1.6em 0 .5em; line-height:1.3; }
#wct-root .wct-section-title .wct-arc-num { display:block; }
#wct-root .wct-section-title .wct-arc-name { display:block; font-size:.62em; font-weight:400; font-style:italic; color:var(--wct-fg); margin-top:.15em; }
#wct-root .wct-section-title .wct-arc-tr { display:block; font-size:.48em; font-weight:400; color:var(--wct-muted); margin-top:.1em; }
#wct-root .wct-section-title .wct-arc-tr:empty { display:none; }
#wct-root.mode-orig .wct-lbl { display:none; }
#wct-root .wct-section-title small { display:block; font-weight:400; font-size:.5em; color:var(--wct-muted); margin-top:2px; }
#wct-root .wct-rule { border:0; height:3px; background:var(--wct-accent); margin:2.2em 0 1.4em; opacity:.85; }
#wct-root .wct-hr { border:0; border-top:1px solid var(--wct-line); margin:1.4em 0; }
#wct-root ul.wct-list { margin:0; padding-left:1.3em; }
#wct-root ul.wct-list li { margin:.28em 0; line-height:1.5; }
#wct-root ul.wct-list li .d { color:var(--wct-muted); font-size:.72em; margin-left:.5em; white-space:nowrap; }
#wct-root ul.wct-list li.last-read a { font-weight:700; }
#wct-root ul.wct-list li.last-read::marker { color:var(--wct-accent); }
#wct-root .wct-ep-title { transition:all .2s; border-radius:2px; }
#wct-root.hide-titles .wct-ep-title { background:var(--wct-block); color:transparent !important; user-select:none; }
#wct-root.hide-titles .wct-ep-title:hover { background:transparent; color:inherit !important; }

/* Resumen */
#wct-root .wct-summary { background:var(--wct-bg2); border:1px solid var(--wct-line); padding:1em 1.3em; margin:1.2em 0; font-size:.92em; }
#wct-root .wct-summary p { margin:.35em 0; }
#wct-root .wct-summary.collapsed { max-height:12em; overflow:hidden; position:relative; }
#wct-root .wct-summary.collapsed::after { content:''; position:absolute; left:0; right:0; bottom:0; height:4em;
  background:linear-gradient(transparent, var(--wct-bg2)); }
#wct-root .wct-more { display:block; margin:-.6em auto 1em; background:none; border:0; color:var(--wct-link); cursor:pointer; font:inherit; font-size:.85em; }

/* Recent posts / toolbar */
#wct-root .wct-toolbar { display:flex; flex-wrap:wrap; gap:10px 18px; align-items:center; justify-content:center; margin:1em 0;
  color:var(--wct-fg); font-size:.85em; }
#wct-root .wct-btn { background:transparent; color:var(--wct-link); border:1px solid var(--wct-line); padding:.35em .9em; cursor:pointer;
  font:inherit; font-size:.9em; border-radius:2px; }
#wct-root .wct-btn:hover { border-color:var(--wct-link); }
#wct-root .wct-btn.primary { background:var(--wct-link); color:var(--wct-bg); border-color:var(--wct-link); }
#wct-root .wct-mini-switch { display:inline-flex; align-items:center; gap:8px; cursor:pointer; user-select:none; }
#wct-root .wct-mini-switch i { width:46px; height:24px; border-radius:14px; background:#666; position:relative; display:inline-block; }
#wct-root .wct-mini-switch i::after { content:''; position:absolute; top:3px; left:4px; width:18px; height:18px; border-radius:50%; background:#ccc; transition:.2s; }
#wct-root .wct-mini-switch.on i { background:var(--wct-link); }
#wct-root .wct-mini-switch.on i::after { left:24px; background:#fff; }
#wct-root .wct-continue { text-align:center; margin:.6em 0 0; font-size:.9em; }
#wct-root .wct-pager { display:flex; justify-content:center; flex-wrap:wrap; gap:6px; margin:2em 0 0; font-size:.85em; }
#wct-root .wct-pager a, #wct-root .wct-pager span { padding:.2em .6em; border:1px solid var(--wct-line); }
#wct-root .wct-pager span.cur { border-color:var(--wct-link); color:var(--wct-link); }

/* Capítulo */
#wct-root .wct-crumb { font-size:.8em; color:var(--wct-muted); margin:26px 0 0; }
#wct-root { position:relative; }
#wct-root .wct-side { width:280px; margin:0 auto 60px; padding:0 10px; font-size:.86em; }
#wct-root .wct-side.float { position:absolute; left:calc(50% + var(--wct-w) / 2 + 24px); margin:0; }
#wct-root .wct-widget { border-top:1px solid var(--wct-line); padding:14px 0 10px; margin-bottom:14px; }
#wct-root .wct-widget:first-child { border-top:0; padding-top:0; }
#wct-root .wct-widget-title { text-align:center; font-family:Lora, Georgia, serif; font-weight:600; color:var(--wct-head); font-size:1.45em; margin:0 0 .5em;
  border-bottom:1px solid var(--wct-line); padding-bottom:.45em; }
#wct-root .wct-side-search { display:flex; gap:0; }
#wct-root .wct-side-search input { flex:1; min-width:0; background:transparent; border:0; border-bottom:1px solid var(--wct-line); color:var(--wct-fg);
  font:inherit; padding:.55em .4em; outline:none; }
#wct-root .wct-side-search button { background:#3b4552; color:#e8e8e8; border:0; font:inherit; padding:.55em 1em; cursor:pointer; }
#wct-root .wct-side ul { list-style:none; margin:.4em 0 0; padding:0; }
#wct-root .wct-side li { padding:.45em 0; border-bottom:1px dashed var(--wct-line); line-height:1.4; }
#wct-root .wct-side li:last-child { border-bottom:0; }
#wct-root .wct-side li a { display:block; font-weight:600; }
#wct-root .wct-side li a small.n { font-weight:400; color:var(--wct-muted); font-size:.8em; }
#wct-root .wct-side li time { display:block; color:var(--wct-muted); font-size:.85em; margin-top:.1em; }
#wct-root .wct-side li.muted { color:var(--wct-muted); font-style:italic; }
#wct-root .wct-side-switch { display:flex; justify-content:center; margin:.2em 0 .4em; }
#wct-root .wct-arcnav { display:flex; flex-wrap:wrap; gap:6px; align-items:center; justify-content:center; margin:1em 0 .4em; font-size:.85em; }
#wct-root .wct-arcnav:empty { display:none; }
#wct-root .wct-arcnav .lbl { color:var(--wct-muted); margin-right:4px; }
#wct-root .wct-arcnav a { border:1px solid var(--wct-line); border-radius:3px; padding:.1em .6em; min-width:2em; text-align:center; }
#wct-root .wct-arcnav a.on { background:var(--wct-accent); border-color:var(--wct-accent); color:#1d1e24; }
#wct-root .wct-arcnav a.all { margin-left:8px; }
#wct-root .wct-arc-head { text-align:center; margin:.6em 0 0; }
#wct-root .wct-arc-head .imgctl { margin:.5em 0 0; }
#wct-root .wct-arc-img { text-align:center; margin:.2em 0 1.2em; }
#wct-root .wct-anime { border:1px solid var(--wct-line); padding:18px 20px 22px; margin:0 0 1.6em; }
#wct-root .wct-anime-title { font-family:Lora, Georgia, serif; font-weight:700; color:var(--wct-head); font-size:1.35em; margin:0 0 .5em; padding-bottom:.45em; border-bottom:1px solid var(--wct-line); }
#wct-root .wct-anime-lede { font-size:.85em; margin:0 0 1em; }
#wct-root .wct-seasons { display:grid; grid-template-columns:repeat(auto-fit, minmax(130px, 1fr)); gap:12px; }
#wct-root a.wct-season { position:relative; display:block; aspect-ratio:3/4.2; overflow:hidden; border:1px solid var(--wct-line);
  background:linear-gradient(160deg, #2b2440 0%, #0d0b1a 70%); text-decoration:none; transition:transform .15s, border-color .15s; }
#wct-root a.wct-season:hover { transform:translateY(-2px); border-color:var(--wct-accent); text-decoration:none; }
#wct-root .wct-season-img, #wct-root .wct-season-img img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
#wct-root .wct-season-num { position:absolute; top:8%; left:0; right:0; text-align:center; font-family:'Cormorant Garamond', Georgia, serif; font-size:3.2em; color:rgba(255,255,255,.18); }
#wct-root .wct-season-img:not([hidden]) ~ .wct-season-num { display:none; }
#wct-root .wct-season-label { position:absolute; left:0; right:0; bottom:0; padding:2.2em .8em .9em; background:linear-gradient(transparent, rgba(8,6,18,.92) 45%); }
#wct-root .wct-season-label .after { display:block; color:#c9b8ff; font:700 .68em/1.3 Arial, sans-serif; letter-spacing:.06em; text-transform:uppercase; }
#wct-root .wct-season-label .next { display:block; color:#fff; font:700 .95em/1.3 Arial, sans-serif; margin-top:.2em; }
#wct-root .wct-arc-img img { max-width:100%; max-height:420px; border:1px solid var(--wct-line); border-radius:3px; box-shadow:0 4px 14px rgba(0,0,0,.25); }
#wct-root .wct-arc-head .nav { display:flex; justify-content:space-between; gap:12px; }
#wct-root .wct-arc-head .info { color:var(--wct-muted); font-size:.85em; margin:.4em 0 0; }
#wct-root a.wct-arc-link { color:inherit; }
#wct-root a.wct-arc-link:hover { color:var(--wct-linkh); }
#wct-root .wct-ch-title { font-family:Lora, Georgia, serif; font-weight:700; color:var(--wct-head); font-size:1.7em; line-height:1.3; margin:.4em 0 .3em; }
#wct-root .wct-meta { font-size:.78em; color:var(--wct-fg); margin-bottom:.4em; }
#wct-root .wct-meta .o { color:var(--wct-muted); }
#wct-root .wct-sep { text-align:center; color:var(--wct-muted); letter-spacing:.18em; margin:1.6em 0; font-size:.95em; user-select:none; }
#wct-root .wct-credits { font-size:.85em; margin:0 0 1em; }
#wct-root .wct-credits ul { margin:.2em 0 .6em; }
#wct-root .wct-note { background:var(--wct-bg2); border-left:3px solid var(--wct-accent); padding:.6em 1.1em; font-size:.88em; margin:1em 0; }
#wct-root .wct-note-h { font-style:italic; color:var(--wct-muted); font-size:.85em; margin-bottom:.3em; }
#wct-root .wct-text { word-wrap:break-word; }
#wct-root .wct-p { margin:0 0 .25em; display:flex; flex-direction:column; }
#wct-root .wct-p .t { order:1; }
#wct-root .wct-p .o { order:2; }
#wct-root .wct-blank { height:.9em; }
#wct-root.mode-tr .wct-p.has-t .o { display:none; }
#wct-root.mode-tr .wct-p.pending:not(.has-t) .o { opacity:.5; }
#wct-root .wct-source-view .pending { opacity:.55; }
#wct-root .wct-trbar { display:flex; flex-wrap:wrap; align-items:center; gap:6px 10px; background:var(--wct-bg2);
  border:1px solid var(--wct-line); padding:.45em .7em; margin:1em 0; font-size:.74em; }
#wct-root .wct-trbar select { background:var(--wct-bg); color:var(--wct-fg); border:1px solid var(--wct-line); padding:.2em .3em; font:inherit; max-width:46vw; }
#wct-root .wct-trbar button { background:var(--wct-link); color:var(--wct-bg); border:1px solid var(--wct-link); padding:.3em .9em; cursor:pointer; font:inherit; border-radius:2px; }
#wct-root .wct-trbar button:disabled { opacity:.6; cursor:default; }
#wct-root .wct-trbar button.sec { background:transparent; color:var(--wct-link); border-color:var(--wct-line); }
#wct-root .wct-trbar .prog { color:var(--wct-muted); }
#wct-root .wct-trbar .prog.err { color:#e05a7a; }
#wct-root .wct-trbar .sp { flex:1; }
#wct-root.mode-bi .wct-p .o { color:var(--wct-muted); font-size:.82em; margin:.1em 0 .55em; }
#wct-root.mode-orig .wct-p .t { display:none; }
#wct-root .wct-p img { max-width:100%; height:auto; display:block; margin:1em auto; }
#wct-root ruby rt { font-size:.5em; color:var(--wct-muted); }
#wct-root .wct-tr-title .o, #wct-root .wct-tr-inline .o { display:block; font-size:.55em; font-weight:400; color:var(--wct-muted); }
#wct-root.mode-orig .wct-tr-title .t { display:none; }
#wct-root.mode-orig .wct-tr-title .o { font-size:1em; color:inherit; font-weight:inherit; }

#wct-root .wct-nav { display:flex; justify-content:space-between; align-items:center; gap:10px; margin:2em 0; font-size:.95em; }
#wct-root .wct-nav .dis { color:var(--wct-muted); opacity:.5; }

/* Fuentes propias */
#wct-root .wct-source-view { display:none; }
#wct-root.view-source .wct-source-view { display:block; }
#wct-root.view-source .wct-mt-view { display:none; }
#wct-root .wct-credits.src { display:none; }
#wct-root.view-source .wct-credits.src { display:block; }
#wct-root.view-source .wct-credits.mt { display:none; }
/* Vista Raw: el texto japonés original de syosetu, sin traducción */
#wct-root .wct-credits.raw { display:none; }
#wct-root.view-raw .wct-credits.raw { display:block; }
#wct-root.view-raw .wct-credits.mt { display:none; }
#wct-root.view-raw .wct-mt-view .wct-p .t { display:none !important; }
#wct-root.view-raw .wct-mt-view .wct-p .o { display:block !important; opacity:1 !important; color:inherit !important; font-size:inherit !important; margin:0 !important; }
#wct-root.view-raw .wct-tr-title .t { display:none; }
#wct-root.view-raw .wct-tr-title .o { font-size:1em; color:inherit; font-weight:inherit; }
#wct-root .wct-trbar button.raw { background:transparent; color:var(--wct-link); border-color:var(--wct-line); }
#wct-root .wct-credits .file { color:var(--wct-muted); font-size:.85em; word-break:break-all; }
#wct-root .wct-source-view p { margin:0 0 .9em; }
#wct-root .wct-source-view h1, #wct-root .wct-source-view h2, #wct-root .wct-source-view h3 { color:var(--wct-head); line-height:1.3; }
#wct-root .wct-source-view img { max-width:100%; height:auto; display:block; margin:1em auto; }
#wct-root .wct-source-view hr { border:0; border-top:1px solid var(--wct-line); margin:1.5em 0; }
#wct-root .wct-source-view blockquote { border-left:3px solid var(--wct-line); margin:1em 0; padding:.2em 1em; color:var(--wct-muted); }
#wct-root .wct-source-view .wct-src-sep { text-align:center; color:var(--wct-muted); letter-spacing:.3em; }
#wct-root .wct-source-view .so { display:none; }
#wct-root.mode-bi .wct-source-view .so { display:block; color:var(--wct-muted); font-size:.82em; margin-top:.15em; }
#wct-root.mode-orig .wct-source-view .st { display:none; }
#wct-root.mode-orig .wct-source-view .so { display:inline; }
#wct-root .wct-src-banner { display:flex; flex-wrap:wrap; align-items:center; gap:8px 12px; background:var(--wct-bg2); border-left:3px solid var(--wct-accent);
  padding:.55em .9em; margin:1em 0; font-size:.78em; }
#wct-root .wct-src-banner[hidden] { display:none; }
#wct-root .wct-src-banner .sp { flex:1; }
#wct-root .wct-src-banner button { background:none; border:1px solid var(--wct-line); color:var(--wct-link); padding:.25em .7em; cursor:pointer; font:inherit; border-radius:2px; }
#wct-root .wct-src-banner button.on { background:var(--wct-link); color:var(--wct-bg); border-color:var(--wct-link); }
#wct-root .wct-src-badge { font-size:.72em; margin-left:.35em; cursor:help; }
#wct-root .wct-src-item { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; border:1px solid var(--wct-line); padding:.4em .6em; margin:.35em 0; font-size:13.5px; }
#wct-root .wct-src-item.off { opacity:.5; }
#wct-root .wct-src-item small { display:block; color:var(--wct-muted); }
#wct-root .wct-src-item .acts { display:flex; gap:4px; flex-wrap:wrap; justify-content:flex-end; }
#wct-root .wct-src-item button { background:none; border:1px solid var(--wct-line); color:var(--wct-link); cursor:pointer; padding:.15em .5em; font-size:12.5px; border-radius:2px; }
#wct-root .wct-src-add { border:1px dashed var(--wct-line); padding:.4em .7em; margin:.6em 0; }
#wct-root .wct-src-add summary { cursor:pointer; color:var(--wct-link); font-size:14px; }
#wct-root .wct-src-add [data-t] { display:none; }
#wct-root .wct-src-add[data-type=folder] [data-t=folder], #wct-root .wct-src-add[data-type=local] [data-t=local], #wct-root .wct-src-add[data-type=http] [data-t=http],
#wct-root .wct-src-add[data-type=github] [data-t=github], #wct-root .wct-src-add[data-type=catalog] [data-t=catalog], #wct-root .wct-src-add[data-type=webindex] [data-t=webindex], #wct-root .wct-src-add[data-type=template] [data-t=template], #wct-root .wct-src-add[data-type=covers] [data-t=covers] { display:block; }
#wct-root .wct-src-add[data-type=covers] > label:has([data-f=lang]), #wct-root .wct-src-add[data-type=covers] > label:has([data-f=policy]) { display:none; }
#wct-root .wct-src-add [data-t=covers] textarea, #wct-root .wct-src-item textarea.covers { width:100%; min-height:7em; font-family:monospace; font-size:.85em; }
#wct-root .wct-src-add[data-type=folder] [data-s=src-test], #wct-root .wct-src-add[data-type=local] [data-s=src-test], #wct-root .wct-src-add[data-type=template] [data-s=src-test] { display:none; }
#wct-root .wct-src-import textarea.imp { width:100%; font-family:monospace; font-size:.85em; }
#wct-root .wct-src-preview { font-size:13px; margin:.5em 0; max-height:22em; overflow:auto; }
#wct-root .wct-src-preview:empty { display:none; }
#wct-root .wct-src-preview .sum { margin:.3em 0; }
#wct-root .wct-src-preview table { border-collapse:collapse; width:100%; color:inherit; font-size:inherit; }
#wct-root .wct-src-preview th, #wct-root .wct-src-preview td { border-bottom:1px solid var(--wct-line); padding:.25em .4em; text-align:left; vertical-align:top; }
#wct-root .wct-src-preview ul { margin:0; padding-left:1.1em; }
#wct-root .wct-src-preview small { opacity:.65; }
#wct-root .wct-src-preview .err, #wct-root .wct-src-edit .err { color:#e57373; }
#wct-root .wct-src-edit, #wct-root .wct-cover-edit { flex:0 0 100%; width:100%; box-sizing:border-box; border-top:1px dashed var(--wct-line); padding-top:.5em; margin-top:.2em; }
#wct-root .wct-src-edit label { display:grid; grid-template-columns:150px 1fr; align-items:center; gap:10px; margin:.35em 0; }
#wct-root .wct-src-edit input { width:100%; box-sizing:border-box; }
#wct-root .wct-src-edit .row { display:flex; justify-content:flex-end; gap:6px; flex-wrap:wrap; }
@media (max-width:600px){ #wct-root .wct-src-edit label { grid-template-columns:1fr; gap:2px; } }
#wct-root .wct-src-pick { max-width:100%; flex:1 1 220px; background:var(--wct-bg); color:var(--wct-fg); border:1px solid var(--wct-line); padding:.2em .4em; font:inherit; }
#wct-root .wct-src-note { flex-basis:100%; color:var(--wct-muted); }
#wct-root .wct-src-note button, #wct-root .wct-src-note select { margin-left:.4em; }
#wct-root .wct-sec-pick { max-width:100%; background:var(--wct-bg); color:var(--wct-fg); border:1px solid var(--wct-line); font:inherit; }
#wct-root .wct-find-q { margin:.4em 0; }
#wct-root .wct-find-res { max-height:50vh; overflow:auto; border:1px solid var(--wct-line); }
#wct-root .wct-find-res:empty { display:none; }
#wct-root .wct-find-item { padding:.4em .6em; cursor:pointer; border-bottom:1px solid var(--wct-line); font-size:13.5px; }
#wct-root .wct-find-item:hover { background:var(--wct-bg2); }
#wct-root .wct-find-item small { display:block; color:var(--wct-muted); word-break:break-all; }
#wct-root .wct-src-msg { font-size:13px; color:var(--wct-link); min-height:1.2em; margin:.3em 0; }
#wct-root .wct-src-msg.err { color:#e05a7a; }

/* Anuncios de syosetu dentro del diseño */
#wct-root .wct-ad { margin:1.6em auto; text-align:center; overflow:hidden; }
#wct-root .wct-ad[hidden] { display:none; }
#wct-root .wct-ad-box { min-height:0; }
#wct-root .wct-ad-label { font-size:10.5px; letter-spacing:.12em; text-transform:uppercase; color:var(--wct-muted); opacity:.7; margin-bottom:.35em; }
#wct-root .wct-ad .c-ad { margin:0 auto !important; display:flex; flex-wrap:wrap; justify-content:center; gap:10px; }
#wct-root .wct-ad iframe { max-width:100%; }
/* Apoyo a la traducción original */
#wct-root .wct-src-support { display:none; text-align:center; margin:1.8em 0 .5em; padding:.8em 1em; border:1px dashed var(--wct-line); font-size:.82em; color:var(--wct-fg); }
#wct-root.view-source .wct-src-support:not(:empty) { display:block; }
#wct-root .wct-src-support a { font-weight:600; }
#wct-root .wct-src-banner a.wct-src-orig { border:1px solid var(--wct-link); color:var(--wct-link); padding:.25em .7em; border-radius:2px; text-decoration:none; }
#wct-root .wct-src-banner a.wct-src-orig:hover { background:var(--wct-link); color:var(--wct-bg); }

/* Flotantes */
#wct-root .wct-fab { position:fixed; bottom:18px; width:46px; height:46px; display:flex; align-items:center; justify-content:center;
  background:var(--wct-bg2); border:1px solid var(--wct-line); color:var(--wct-head); cursor:pointer; z-index:20; border-radius:6px;
  box-shadow:0 2px 10px rgba(0,0,0,.3); }
#wct-root .wct-fab:hover { color:var(--wct-link); }
#wct-root .wct-fab.l { left:18px; } #wct-root .wct-fab.r { right:18px; }
#wct-root .wct-fab.on { outline:2px solid var(--wct-link); outline-offset:2px; }
/* Panel «Opciones de lectura» */
#wct-root .wct-ropts { position:fixed; left:18px; bottom:76px; width:min(350px, calc(100vw - 36px)); max-height:calc(100vh - 110px); z-index:60;
  display:flex; flex-direction:column; background:var(--wct-bg); border:1px solid var(--wct-line); border-radius:6px; box-shadow:0 10px 30px rgba(0,0,0,.45);
  font-family:Lora, Georgia, serif; font-size:15px; line-height:1.4; color:var(--wct-fg); }
#wct-root .wct-ropts[hidden] { display:none; }
#wct-root .ro-head { display:flex; align-items:center; justify-content:space-between; padding:12px 14px; border-bottom:1px solid var(--wct-line); font-weight:700; color:var(--wct-head); font-size:1.1em; }
#wct-root .ro-head button { background:none; border:0; color:var(--wct-fg); font-size:1.2em; cursor:pointer; padding:2px 6px; }
#wct-root .ro-body { overflow-y:auto; padding:6px 14px 14px; }
#wct-root .ro-body h4 { margin:1em 0 .5em; font-size:1.05em; color:var(--wct-head); border-top:1px solid var(--wct-line); padding-top:.9em; }
#wct-root .ro-body h4:first-child { border-top:0; padding-top:.2em; }
#wct-root .ro-lbl { font-size:.85em; color:var(--wct-muted); margin:.7em 0 .35em; }
#wct-root .ro-hint { font-size:.8em; color:var(--wct-muted); margin:.4em 0 .6em; }
#wct-root .seg { display:flex; gap:4px; }
#wct-root .seg.wrap { flex-wrap:wrap; }
#wct-root .seg.eq button { flex:1; }
#wct-root .seg button { background:var(--wct-bg2); color:var(--wct-fg); border:1px solid var(--wct-line); padding:.45em .7em; font:inherit; font-size:.9em; cursor:pointer; border-radius:2px; }
#wct-root .seg button:hover { border-color:var(--wct-link); }
#wct-root .seg button.on { background:#a9c8f5; color:#1d1e24; border-color:#a9c8f5; }
html.wct-light #wct-root .seg button.on { background:#796BAE; color:#fff; border-color:#796BAE; }
#wct-root .ro-fine { margin-top:.6em; }
#wct-root .ro-fine summary { cursor:pointer; font-size:.9em; color:var(--wct-head); }
#wct-root .ro-fine[open] { border-left:2px solid var(--wct-line); padding-left:10px; }
#wct-root .ro-switch { display:flex; align-items:center; gap:8px; font-size:.9em; cursor:pointer; margin:.4em 0; }
#wct-root .ro-foot { border-top:1px solid var(--wct-line); padding:10px 14px; }
#wct-root .ro-foot button { background:none; border:0; color:var(--wct-fg); text-decoration:underline; font:inherit; font-size:.9em; cursor:pointer; padding:0; }
/* Aplicación de las opciones al texto de lectura */
#wct-root[data-rfont=serif] :is(.wct-mt-view, .wct-source-view) { font-family:Georgia, 'Times New Roman', serif; }
#wct-root[data-rfont=open-sans] :is(.wct-mt-view, .wct-source-view) { font-family:'Open Sans', Arial, sans-serif; }
#wct-root[data-rfont=atkinson] :is(.wct-mt-view, .wct-source-view) { font-family:'Atkinson Hyperlegible', Verdana, sans-serif; }
#wct-root[data-rfont=dyslexic] :is(.wct-mt-view, .wct-source-view) { font-family:'OpenDyslexic', 'Comic Sans MS', sans-serif; }
#wct-root[data-rfont=montserrat] :is(.wct-mt-view, .wct-source-view) { font-family:Montserrat, Arial, sans-serif; }
#wct-root[data-rfont=monospace] :is(.wct-mt-view, .wct-source-view) { font-family:ui-monospace, Consolas, 'Courier New', monospace; }
#wct-root[data-rspacing=compact] .wct-p { margin-bottom:.05em; } #wct-root[data-rspacing=compact] .wct-blank { height:.4em; } #wct-root[data-rspacing=compact] .wct-source-view p { margin-bottom:.45em; }
#wct-root[data-rspacing=roomy] .wct-p { margin-bottom:.7em; } #wct-root[data-rspacing=roomy] .wct-blank { height:1.4em; } #wct-root[data-rspacing=roomy] .wct-source-view p { margin-bottom:1.5em; }
#wct-root[data-rtracking=wide] :is(.wct-mt-view, .wct-source-view) { letter-spacing:.04em; word-spacing:.1em; }
#wct-root[data-ralign=left] :is(.wct-mt-view, .wct-source-view) :is(p, .wct-p) { text-align:left; }
#wct-root[data-ralign=justify] :is(.wct-mt-view, .wct-source-view) :is(p, .wct-p) { text-align:justify; hyphens:auto; }
#wct-root img.wct-blurimg:not(.rv) { filter:blur(22px); cursor:pointer; clip-path:inset(0); }
#wct-root[data-rtitles] .wct-recent .wct-ep-title { background:var(--wct-block); color:transparent !important; user-select:none; border-radius:2px; }
#wct-root[data-rtitles] .wct-recent a:hover .wct-ep-title { background:transparent; color:inherit !important; }
#wct-root .wct-status { position:fixed; top:62px; right:16px; z-index:30; background:var(--wct-bg2); border:1px solid var(--wct-line);
  color:var(--wct-fg); padding:.45em .9em; font-size:13px; border-radius:4px; box-shadow:0 2px 10px rgba(0,0,0,.3); max-width:340px; }
#wct-root .wct-status.err { border-color:#d26; }
#wct-root .wct-status:empty { display:none; }

/* Panel de ajustes */
#wct-root .wct-modal { position:fixed; inset:0; background:rgba(0,0,0,.55); z-index:40; display:none; align-items:flex-start; justify-content:center; overflow:auto; padding:40px 12px; }
#wct-root .wct-modal.open { display:flex; }
#wct-root .wct-panel { background:var(--wct-bg); color:var(--wct-fg); border:1px solid var(--wct-line); width:min(560px,100%);
  padding:22px 24px; font-size:15px; line-height:1.5; box-shadow:0 10px 40px rgba(0,0,0,.5); }
#wct-root .wct-panel h2 { font-family:'Cormorant Garamond', Georgia, serif; font-weight:400; letter-spacing:.1em; text-transform:uppercase;
  text-align:center; margin:0 0 .6em; color:var(--wct-head); font-size:26px; }
#wct-root .wct-panel h3 { font-size:14px; margin:1.2em 0 .4em; color:var(--wct-head); border-bottom:1px solid var(--wct-line); padding-bottom:.2em; }
#wct-root .wct-panel label { display:grid; grid-template-columns:150px 1fr; align-items:center; gap:10px; margin:.45em 0; font-size:14px; }
#wct-root .wct-panel input, #wct-root .wct-panel select, #wct-root .wct-panel textarea { width:100%; background:var(--wct-bg2); color:var(--wct-fg);
  border:1px solid var(--wct-line); padding:.35em .5em; font:inherit; font-size:14px; border-radius:2px; }
#wct-root .wct-panel input[type=checkbox] { width:auto; }
#wct-root .wct-panel input[type=range] { padding:0; }
#wct-root .wct-panel textarea { min-height:150px; font-family:Consolas, monospace; font-size:12.5px; }
#wct-root .wct-panel .hint { font-size:12px; color:var(--wct-muted); margin:.2em 0 .4em; }
#wct-root .wct-panel .row { display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap; margin-top:1.2em; }
#wct-root .wct-panel [data-prov] { display:none; }
#wct-root .wct-panel[data-provider=deepl] [data-prov~=deepl],
#wct-root .wct-panel[data-provider=openai] [data-prov~=openai],
#wct-root .wct-panel[data-provider=anthropic] [data-prov~=anthropic],
#wct-root .wct-panel[data-provider=deepseek] [data-prov~=deepseek] { display:block; }
@media (max-width:600px){ #wct-root .wct-panel label { grid-template-columns:1fr; gap:2px; } }
`);

  /* =========================================================
   *  ESQUELETO COMÚN
   * ---------------------------------------------------------
   *  Bootstrap de la página (se ejecuta al llegar aquí):
   *    · Filtra la URL: sólo /ncode/ (índice) o /ncode/N (capítulo).
   *    · Comprueba que el DOM contenga la novela (párrafos p[id^="L"] o
   *      el índice .p-eplist/.index_box/…). Si no, sale sin tocar nada.
   *    · Crea #wct-root, le pone translate="no", añade .wct-on a <html>,
   *      .wct-ads si hay anuncios y observa el DOM para la i18n.
   *  Deja definidos para el resto del script: ncode, root, mCh, mIdx,
   *  isChapter, isIndex, statusEl y status().
   *
   *  Subsistemas que se definen aquí:
   *    placeAds() .... superpone los anuncios originales sobre huecos del
   *                    diseño sin moverlos del DOM (moverlos recargaría sus
   *                    iframes). Retira los huecos vacíos tras 8 s y
   *                    reajusta posiciones con ResizeObserver/intervalo.
   *    buildSidebar() . buscador (nº de episodio, «arco-cap», título…) y
   *                    «Últimas subidas» (6 más recientes); flota a la
   *                    derecha si cabe o cae bajo el contenido.
   *    RO, roGet, roPreset, applyView, buildRopts ... opciones de lectura:
   *                    presets, tamaño, fuente, interlineado, espaciado,
   *                    alineación, imágenes anti-spoiler, títulos y tema.
   *                    Se aplican como variables CSS y atributos data-*.
   *    shell(html, marca) ... cabecera común, FABs (opciones de lectura y
   *                    volver arriba), estado, modal, y conecta [data-act].
   *                    Llama a buildSettings() y buildRopts().
   *  applyView() se invoca una vez al cargar la sección (aún sin shell).
   * ========================================================= */
  const BOOK_SVG = `<svg width="38" height="34" viewBox="0 0 38 34" aria-hidden="true"><path d="M5 3h24a3 3 0 0 1 3 3v22H8a3 3 0 0 0-3 3z" fill="#7b4a6e"/><path d="M8 3h21v22H8z" fill="#a46a8f"/><rect x="11" y="7" width="15" height="11" fill="#6f5a9c" opacity=".8"/><path d="M5 31a3 3 0 0 1 3-3h24v3H8" fill="#eee"/><text x="19" y="17" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="9" fill="#fff" stroke="#000" stroke-width=".6">WCT</text></svg>`;

  const path = location.pathname;
  const mCh = path.match(/^\/(n\w+)\/(\d+)\/?$/i);
  const mIdx = path.match(/^\/(n\w+)\/?$/i);
  if (!mCh && !mIdx) return;
  // Sólo actuar si la página realmente tiene novela
  const isChapter = !!(mCh && $('p[id^="L"]'));
  const isIndex = !!(mIdx && (document.querySelector('.p-eplist, .index_box, .p-novel__summary, #novel_ex')));
  if (!isChapter && !isIndex) return;

  const ncode = (mCh || mIdx)[1].toLowerCase();
  const root = document.createElement('div');
  root.id = 'wct-root';
  // los anuncios nunca deben quedar dentro de algo con display:none: un iframe que se dibuja oculto queda en blanco
  if (S.showAds && document.querySelector('.c-ad')) document.documentElement.classList.add('wct-ads');
  document.documentElement.classList.add('wct-on');
  // El traductor del navegador (Edge/Chrome) no debe tocar la interfaz: el script ya la traduce, y el de Edge
  // deja los textos de ejemplo de los campos como «null».
  root.setAttribute('translate', 'no'); root.classList.add('notranslate');
  document.body.appendChild(root);
  watchI18n(root);

  // ---- Anuncios de syosetu: se trasladan desde la página original a sus lugares en el diseño ----
  const AD_SLOT = (pos) => `<div class="wct-ad wct-ad-${pos}" hidden><div class="wct-ad-label">Publicidad · syosetu</div></div>`;
  // No se mueven del DOM (moverlos recarga sus iframes y quedan en blanco): se dejan en su sitio
  // original y se superponen, con posición absoluta, sobre un hueco reservado en el diseño.
  function placeAds() {
    if (!S.showAds) return;
    const ads = $$('.c-ad').filter((a) => !a.closest('#wct-root') && !a.parentElement.closest('.c-ad'));
    if (!ads.length) return;
    document.documentElement.classList.add('wct-ads');
    const lead = ads.filter((a) => a.classList.contains('c-ad--leaderboard'));
    const rest = ads.filter((a) => !a.classList.contains('c-ad--leaderboard'));
    const pairs = [];
    const put = (pos, el) => {
      const slot = $(`.wct-ad-${pos}`, root); if (!slot) return;
      const box = document.createElement('div'); box.className = 'wct-ad-box'; slot.appendChild(box); slot.hidden = false;
      // los ancestros posicionados atraparían el anuncio dentro de la página oculta
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.position !== 'static') a.style.setProperty('position', 'static', 'important');
        if (cs.transform !== 'none') a.style.setProperty('transform', 'none', 'important');
      }
      el.classList.add('wct-ad-float');
      const items = el.querySelectorAll('.c-ad__item-horizontal').length ? [...el.querySelectorAll('.c-ad__item-horizontal')] : [el];
      pairs.push({ el, box, slot, items: items.map((node) => ({ node, seen: 0, empty: false })) });
    };
    // todo lo que no conduce a un anuncio se quita con display:none (sin tocar la visibilidad de los anuncios)
    const keep = new Set(); ads.forEach((a) => { for (let n = a; n && n !== document.body; n = n.parentElement) keep.add(n); });
    keep.forEach((n) => { for (const sib of n.parentElement.children) if (!keep.has(sib) && sib !== root && !/^(SCRIPT|STYLE|LINK)$/.test(sib.tagName)) sib.classList.add('wct-orig-off'); });
    lead.forEach((el) => put('top', el));
    if (rest[0]) put('mid', rest[0]);
    rest.slice(1).forEach((el) => put('end', el));
    // ¿el anuncio dibujó algo visible? (iframes "amigables" se recorren; uno ajeno con tamaño cuenta como anuncio)
    const adHasContent = (node) => {
      const frames = node.querySelectorAll('iframe'); if (!frames.length) return null;
      const vis = (e, w) => { const r = e.getBoundingClientRect(); if (r.width < 50 || r.height < 50) return false;
        const c = w.getComputedStyle(e); return c.visibility !== 'hidden' && c.display !== 'none' && +c.opacity > 0.05; };
      let ok = false;
      const walk = (doc, depth) => {
        if (depth > 4) return; const w = doc.defaultView;
        for (const e of doc.querySelectorAll('img,video,canvas,svg,iframe,div')) {
          if (ok) return;
          if (e.tagName === 'DIV') { const bg = w.getComputedStyle(e).backgroundImage; if (bg && bg !== 'none' && !/url\(["']?data:/.test(bg) && vis(e, w)) ok = true; continue; }  // los data: son el iconito ⓘ
          if (e.tagName === 'IFRAME') { let d = null; try { d = e.contentDocument; } catch (_) {} if (d && d.body) walk(d, depth + 1); else if (vis(e, w)) ok = true; continue; }
          if (vis(e, w)) ok = true;
        }
      };
      for (const f of frames) { if (ok) break; if (!vis(f, window)) continue; let d = null; try { d = f.contentDocument; } catch (_) {} if (d && d.body) walk(d, 1); else ok = true; }
      return ok;
    };
    // espacios que siguen vacíos tras unos segundos se retiran (fuera de pantalla, sin destruirlos) y el diseño se reordena
    const EMPTY_MS = 8000;
    const checkEmpty = () => {
      const now = Date.now();
      for (const p of pairs) {
        for (const it of p.items) {
          const has = adHasContent(it.node);
          if (has === null) { it.seen = 0; continue; }          // aún sin cargar (carga diferida): se deja su lugar
          if (has) { it.seen = 0; if (it.empty) { it.empty = false; it.node.classList.remove('wct-ad-off'); } continue; }
          if (!it.seen) it.seen = now;
          if (!it.empty && now - it.seen >= EMPTY_MS) { it.empty = true; if (it.node !== p.el) it.node.classList.add('wct-ad-off'); }
        }
        const gone = p.items.every((it) => it.empty);
        p.el.classList.toggle('wct-ad-gone', gone);
        p.slot.classList.toggle('wct-ad-collapsed', gone);
      }
      sync();
    };
    const sync = () => {
      for (const { el, box } of pairs) {
        if (el.classList.contains('wct-ad-gone')) continue;
        const on = box.isConnected && box.offsetParent !== null;
        el.style.visibility = on ? '' : 'hidden';
        if (!on) continue;
        const w = Math.min(box.clientWidth, 700) + 'px'; if (el.style.width !== w) el.style.width = w;
        const h = el.offsetHeight + 'px'; if (box.style.height !== h) box.style.height = h;
        const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
        const dx = Math.round(b.left + (b.width - r.width) / 2 - r.left), dy = Math.round(b.top - r.top);
        if (dx || dy) { el.style.left = (parseFloat(el.style.left) || 0) + dx + 'px'; el.style.top = (parseFloat(el.style.top) || 0) + dy + 'px'; }
      }
    };
    sync();
    if (window.ResizeObserver) { const ro = new ResizeObserver(sync); ro.observe(root); pairs.forEach(({ el }) => ro.observe(el)); }
    window.addEventListener('resize', sync);
    setInterval(sync, 700);
    setInterval(checkEmpty, 2000);
  }

  // ---- Barra lateral estilo WCT: buscador + «Recent Posts» (últimos episodios publicados en syosetu) ----
  const JST = (d) => { const m = (d || '').match(/(\d{4})\/(\d{2})\/(\d{2})(?: (\d{2}):(\d{2}))?/); return m ? Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4] || '00'}:${m[5] || '00'}:00+09:00`) : NaN; };
  function timeAgo(ms) {
    if (!isFinite(ms)) return '';
    const lang = uiCode() === 'es' ? 'es' : 'en';
    const rtf = window.Intl && Intl.RelativeTimeFormat ? new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }) : null;
    const sec = (ms - Date.now()) / 1000, a = Math.abs(sec);
    const [v, u] = a < 3600 ? [sec / 60, 'minute'] : a < 86400 ? [sec / 3600, 'hour'] : a < 86400 * 7 ? [sec / 86400, 'day']
      : a < 86400 * 30 ? [sec / 604800, 'week'] : a < 86400 * 365 ? [sec / 2592000, 'month'] : [sec / 31536000, 'year'];
    return rtf ? rtf.format(Math.round(v), u) : new Date(ms).toLocaleDateString();
  }
  const idxTrMap = () => GM_getValue(`idx:${ncode}:${S.provider}:${S.lang}:${hash(S.glossary)}`, {});
  function sideTitle(it, trMap) {
    const p = parseTitle(it.title);
    const lbl = p ? prefixLabel(p) : `${L().ep} ${it.n}`;
    const inner = p ? p.inner : it.title;
    const t = inner ? (S.mode !== 'orig' && trMap[hash(inner)]) || inner : '';
    return { lbl, t };
  }
  function buildSidebar(haveNums) {
    if (!S.sidebar) return;
    const wrap = $('.wct-wrap', root); if (!wrap) return;
    const side = document.createElement('aside');
    side.className = 'wct-side';
    side.innerHTML = `
      <section class="wct-widget"><form class="wct-side-search"><input type="search" placeholder="Ej.: 6-29, 50, #403, Rem…" aria-label="Buscar"><button type="submit">Buscar</button></form>
        <ul class="wct-side-results" hidden></ul></section>
      <section class="wct-widget"><h2 class="wct-widget-title">Últimas subidas</h2>
        <div class="wct-side-switch"><span class="wct-mini-switch ${roGet().titles ? 'on' : ''}" data-side="hide"><i></i> Ocultar títulos</span></div>
        <ul class="wct-recent"><li class="muted">Cargando…</li></ul></section>`;
    root.appendChild(side);
    // a la derecha si cabe; si no, debajo del contenido
    const place = () => {
      const fits = window.innerWidth >= S.width + 2 * 320;
      side.classList.toggle('float', fits);
      if (!fits && side.previousElementSibling !== wrap) wrap.after(side);
      if (fits) side.style.top = (($('.wct-top', root) || {}).offsetHeight || 60) + 24 + 'px';
    };
    place(); window.addEventListener('resize', place);
    let full = [];
    const recentEl = $('.wct-recent', side), resEl = $('.wct-side-results', side);
    const li = (it, trMap) => { const { lbl, t } = sideTitle(it, trMap); const when = JST(it.date);
      return `<li><a href="/${ncode}/${it.n}/" title="${esc(it.title)} (#${esc(it.n)})">${esc(lbl)}${t ? ` – <span class="wct-ep-title">${esc(t)}</span>` : ''}</a>${isFinite(when) ? `<time datetime="${new Date(when).toISOString()}" title="${esc(it.date)}">${esc(timeAgo(when))}</time>` : ''}</li>`; };
    getFullIndex({ have: haveNums }).then((items) => {
      full = items.filter((i) => i.type === 'ep');
      const trMap = idxTrMap();
      const recent = [...full].sort((a, b) => (JST(b.date) || 0) - (JST(a.date) || 0) || b.n - a.n).slice(0, 6);
      recentEl.innerHTML = recent.map((it) => li(it, trMap)).join('');
    }).catch((e) => { recentEl.innerHTML = `<li class="muted">No se pudo cargar el índice: ${esc(e.message)}</li>`; });
    $('.wct-side-search', side).addEventListener('submit', (e) => {
      e.preventDefault();
      const q = $('input', side).value.trim(); const ql = q.toLowerCase();
      if (!q) { resEl.hidden = true; return; }
      const trMap = idxTrMap();
      // «#50» = episodio 50 de syosetu · «50» = todos los Capítulo 50 (+ episodio 50) · «6-29», «6 29», «arco 6 cap 29» = Arco 6, Capítulo 29
      const chNum = (it) => { const p = parseTitle(it.title); return p && p.kind === 'ch' ? { arc: p.arc, num: halfWidth(String(p.num)).toLowerCase() } : null; };
      const sameNum = (a, b) => a === b || parseInt(a, 10) === +b && /^\d+$/.test(b) && /^\d+$/.test(a);
      let hits, m;
      if ((m = q.match(/^#\s*(\d+)$/))) hits = full.filter((it) => +it.n === +m[1]);
      else if ((m = halfWidth(q).match(/^(?:arco|arc)?\s*(\d+)\s*(?:[-–—,:.\/]|\s)\s*(?:(?:cap[ií]tulo|capitulo|cap|chapter|ch)\.?\s*)?(\d+[a-z]?)$/i))) {
        hits = full.filter((it) => { const c = chNum(it); return c && c.arc === +m[1] && sameNum(c.num, m[2].toLowerCase()); });
      } else if ((m = halfWidth(q).match(/^(?:cap[ií]tulo|capitulo|cap|chapter|ch)?\.?\s*(\d+[a-z]?)$/i))) {
        const want = m[1].toLowerCase();
        hits = full.filter((it) => { const c = chNum(it); return c && sameNum(c.num, want); })
          .concat(/^\d+$/.test(want) ? full.filter((it) => +it.n === +want) : []);
        hits = hits.filter((it, i) => hits.indexOf(it) === i);
      } else {
        hits = full.filter((it) => { const { lbl, t } = sideTitle(it, trMap); return it.title.toLowerCase().includes(ql) || `${lbl} ${t}`.toLowerCase().includes(ql); });
      }
      hits = hits.slice(0, 15);
      resEl.hidden = false;
      resEl.innerHTML = hits.length ? hits.map((it) => li(it, trMap).replace('</a>', ` <small class="n">#${esc(it.n)}</small></a>`)).join('') : `<li class="muted">${full.length ? 'Sin resultados.' : 'Cargando…'}</li>`;
    });
    side.addEventListener('click', (e) => {
      if (!e.target.closest('[data-side="hide"]')) return;
      S.reader = Object.assign(roGet(), { titles: !roGet().titles }); save(); applyView();
      $$('[data-side="hide"], [data-ro-titles]', root).forEach((x) => x.classList.toggle('on', roGet().titles));
    });
  }

  // ---- Opciones de lectura (como las de Witch Cult Translations) ----
  const RO = {
    keys: ['size', 'font', 'leading', 'spacing', 'tracking', 'align', 'images', 'titles'],
    typography: ['size', 'font', 'leading', 'spacing', 'tracking', 'align'],
    values: {
      size: ['small', 'default', 'large', 'xlarge', 'xxlarge'], font: ['default', 'serif', 'open-sans', 'atkinson', 'dyslexic', 'montserrat', 'monospace'],
      leading: ['snug', 'default', 'relaxed', 'loose'], spacing: ['compact', 'default', 'roomy'], tracking: ['default', 'wide'],
      align: ['default', 'left', 'justify'], images: ['show', 'first', 'all'],
    },
    presets: {
      default: {}, comfortable: { size: 'large', leading: 'relaxed', spacing: 'roomy', align: 'left' },
      'large-print': { size: 'xxlarge', font: 'atkinson', leading: 'relaxed', spacing: 'roomy', align: 'left' },
      dyslexia: { size: 'large', font: 'dyslexic', leading: 'loose', spacing: 'roomy', tracking: 'wide', align: 'left' },
      compact: { size: 'small', leading: 'snug', spacing: 'compact' },
    },
    sizeMul: { small: 0.88, default: 1, large: 1.12, xlarge: 1.26, xxlarge: 1.42 },
    leading: { snug: 1.55, relaxed: 2.05, loose: 2.3 },
    fontCss: {
      'open-sans': 'https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600&display=swap',
      atkinson: 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&display=swap',
      montserrat: 'https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600&display=swap',
      dyslexic: 'https://fonts.cdnfonts.com/css/opendyslexic',
    },
  };
  const roDefaults = () => ({ size: 'default', font: 'default', leading: 'default', spacing: 'default', tracking: 'default', align: 'default', images: 'show', titles: false });
  function roGet() {
    const out = roDefaults(), cur = S.reader || {};
    for (const k of RO.keys) {
      if (k === 'titles') out.titles = !!cur.titles;
      else if (RO.values[k].includes(cur[k])) out[k] = cur[k];
    }
    return out;
  }
  const roPreset = (name) => Object.assign(Object.fromEntries(RO.typography.map((k) => [k, roDefaults()[k]])), RO.presets[name] || {});
  const roMatch = (r) => Object.keys(RO.presets).find((n) => { const w = roPreset(n); return RO.typography.every((k) => r[k] === w[k]); }) || 'custom';
  function roLoadFont(f) {
    const href = RO.fontCss[f]; if (!href || document.querySelector(`link[data-wct-font="${f}"]`)) return;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; l.dataset.wctFont = f; document.head.appendChild(l);
  }
  // Imágenes del texto: borrosas (todas o sólo la primera) hasta que se tocan
  function roMarkImages() {
    const mode = roGet().images;
    const imgs = $$('.wct-mt-view img, .wct-source-view img', root);
    imgs.forEach((im, i) => im.classList.toggle('wct-blurimg', mode === 'all' || (mode === 'first' && i === 0)));
  }
  const isLightTheme = () => S.theme === 'light' || (S.theme === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
  if (window.matchMedia) try { matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (S.theme === 'system') applyView(); }); } catch { /* navegador antiguo */ }

  function applyView() {
    const r = roGet();
    document.documentElement.classList.toggle('wct-light', isLightTheme());
    root.style.setProperty('--wct-fs', Math.round(S.fontSize * RO.sizeMul[r.size] * 10) / 10 + 'px');
    root.style.setProperty('--wct-lh', RO.leading[r.leading] || S.lineHeight);
    root.dataset.rfont = r.font; root.dataset.rspacing = r.spacing; root.dataset.rtracking = r.tracking; root.dataset.ralign = r.align;
    root.dataset.rimages = r.images; root.toggleAttribute('data-rtitles', r.titles);
    roLoadFont(r.font); roMarkImages();
    root.style.setProperty('--wct-w', S.width + 'px');
    root.classList.remove('mode-tr', 'mode-bi', 'mode-orig');
    root.classList.add('mode-' + S.mode);
    root.classList.toggle('hide-titles', !!S.hideTitles);
  }
  applyView();

  let statusEl;
  function status(msg, isErr) {
    statusEl.textContent = msg || '';
    statusEl.classList.toggle('err', !!isErr);
  }

  let openRopts = () => {}, closeRopts = () => {};
  function buildRopts(panel) {
    const L10 = {
      presets: [['default', 'Predeterminado'], ['comfortable', 'Cómodo'], ['large-print', 'Letra grande'], ['dyslexia', 'Para dislexia'], ['compact', 'Compacto']],
      size: [['small', 'S'], ['default', 'M'], ['large', 'L'], ['xlarge', 'XL'], ['xxlarge', 'XXL']],
      font: [['default', 'Predeterminada', 'Lora, Georgia, serif'], ['serif', 'Serif', "Georgia, 'Times New Roman', serif"], ['open-sans', 'Open Sans', "'Open Sans', Arial, sans-serif"],
        ['atkinson', 'Atkinson Hyperlegible', "'Atkinson Hyperlegible', Verdana, sans-serif"], ['dyslexic', 'OpenDyslexic', "'OpenDyslexic', 'Comic Sans MS', sans-serif"],
        ['montserrat', 'Montserrat', 'Montserrat, Arial, sans-serif'], ['monospace', 'Monospace', 'ui-monospace, Consolas, monospace']],
      leading: [['snug', 'Ajustado'], ['default', 'Normal'], ['relaxed', 'Amplio'], ['loose', 'Muy amplio']],
      spacing: [['compact', 'Compacto'], ['default', 'Normal'], ['roomy', 'Amplio']],
      tracking: [['default', 'Normal'], ['wide', 'Ancho']],
      align: [['default', 'Del tema'], ['left', 'Izquierda'], ['justify', 'Justificado']],
      images: [['show', 'Mostrar todas'], ['first', 'Ocultar la primera'], ['all', 'Ocultar todas']],
      theme: [['system', 'Sistema'], ['light', 'Claro'], ['dark', 'Oscuro']],
    };
    const seg = (key, list, cls = '') => `<div class="seg ${cls}">${list.map(([v, l, ff]) => `<button data-ro="${key}" data-v="${v}"${ff ? ` style="font-family:${ff}"` : ''}>${esc(l)}</button>`).join('')}</div>`;
    panel.innerHTML = `
      <div class="ro-head"><span>Opciones de lectura</span><button data-ro-close title="Cerrar">✕</button></div>
      <div class="ro-body">
        <h4>Texto</h4>
        <div class="ro-lbl">Estilo de lectura</div><div class="seg wrap">${L10.presets.map(([v, l]) => `<button data-preset="${v}">${esc(l)}</button>`).join('')}</div>
        <div class="ro-lbl">Tamaño de texto</div>${seg('size', L10.size, 'eq')}
        <div class="ro-lbl">Fuente</div>${seg('font', L10.font, 'wrap')}
        <details class="ro-fine"><summary>Ajuste fino</summary>
          <div class="ro-lbl">Interlineado</div>${seg('leading', L10.leading, 'eq')}
          <div class="ro-lbl">Espaciado entre párrafos</div>${seg('spacing', L10.spacing, 'eq')}
          <div class="ro-lbl">Espaciado entre letras</div>${seg('tracking', L10.tracking, 'eq')}
          <div class="ro-lbl">Alineación</div>${seg('align', L10.align, 'eq')}
        </details>
        <h4>Evitar spoilers</h4>
        <div class="ro-lbl">Imágenes</div>${seg('images', L10.images, 'eq')}
        <div class="ro-hint">Las imágenes ocultas se ven borrosas. Toca una para verla hasta que salgas de la página.</div>
        <label class="ro-switch"><span class="wct-mini-switch" data-ro-titles><i></i></span> Ocultar títulos en Últimas subidas</label>
        <h4>Tema</h4>${seg('theme', L10.theme, 'eq')}
      </div>
      <div class="ro-foot"><button data-ro-reset>Restablecer todo</button></div>`;
    const sync = () => {
      const r = roGet(), pre = roMatch(r);
      $$('[data-ro]', panel).forEach((b) => b.classList.toggle('on', b.dataset.ro === 'theme' ? S.theme === b.dataset.v : r[b.dataset.ro] === b.dataset.v));
      $$('[data-preset]', panel).forEach((b) => b.classList.toggle('on', b.dataset.preset === pre));
      $('[data-ro-titles]', panel).classList.toggle('on', r.titles);
      $$('[data-side="hide"]', root).forEach((x) => x.classList.toggle('on', r.titles));
    };
    const setR = (patch) => { S.reader = Object.assign(roGet(), patch); save(); applyView(); sync(); };
    panel.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ro], [data-preset], [data-ro-titles], [data-ro-reset], [data-ro-close]'); if (!b) return;
      if (b.hasAttribute('data-ro-close')) return closeRopts();
      if (b.dataset.preset) return setR(roPreset(b.dataset.preset));
      if (b.hasAttribute('data-ro-titles')) return setR({ titles: !roGet().titles });
      if (b.hasAttribute('data-ro-reset')) return setR(roDefaults());
      if (b.dataset.ro === 'theme') { S.theme = b.dataset.v; save(); applyView(); sync(); return; }
      setR({ [b.dataset.ro]: b.dataset.v });
    });
    const fab = () => $('.wct-fab.l', root);
    openRopts = () => { sync(); panel.hidden = false; fab() && fab().classList.add('on'); };
    closeRopts = () => { panel.hidden = true; fab() && fab().classList.remove('on'); };
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) closeRopts(); });
    document.addEventListener('click', (e) => { if (!panel.hidden && !panel.contains(e.target) && !e.target.closest('.wct-fab.l')) closeRopts(); }, true);
    // tocar una imagen borrosa la muestra hasta salir de la página
    root.addEventListener('click', (e) => { const im = e.target.closest('img.wct-blurimg:not(.rv)'); if (im) { e.preventDefault(); e.stopPropagation(); im.classList.add('rv'); } }, true);
    // imágenes que llegan después (fuente cargada, EPUB…)
    new MutationObserver((ms) => { if (roGet().images !== 'show' && ms.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && (n.tagName === 'IMG' || n.querySelector?.('img'))))) roMarkImages(); })
      .observe(root, { childList: true, subtree: true });
  }

  function shell(innerHTML, brandText) {
    root.innerHTML = `
      <div class="wct-top"><div class="wct-top-in">
        <a class="wct-brand" href="/${ncode}/" title="Índice">${BOOK_SVG}<span>${esc(brandText)}</span></a>
        <button class="wct-burger" data-act="settings" title="Ajustes">☰</button>
      </div></div>
      ${innerHTML}
      <div class="wct-ropts" hidden role="dialog" aria-label="Opciones de lectura"></div>
      <button class="wct-fab l" data-act="ropts" title="Opciones de lectura">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>
      </button>
      <button class="wct-fab r" data-act="top" title="Volver arriba">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M6 12l6-6 6 6M6 19l6-6 6 6"/></svg>
      </button>
      <div class="wct-status"></div>
      <div class="wct-modal"></div>`;
    statusEl = $('.wct-status', root);
    buildSettings($('.wct-modal', root));
    buildRopts($('.wct-ropts', root));
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'settings') $('.wct-modal', root).classList.add('open');
      if (act === 'top') window.scrollTo({ top: 0, behavior: 'smooth' });
      if (act === 'theme') { S.theme = isLightTheme() ? 'dark' : 'light'; save(); applyView(); }
      if (act === 'ropts') { const p = $('.wct-ropts', root); p.hidden ? openRopts() : closeRopts(); }
    });
  }

  /* =========================================================
   *  PANEL DE AJUSTES
   * ---------------------------------------------------------
   *  buildSettings(modal) construye el formulario y lo cablea entero:
   *    · Secciones: Traducción, Lectura, Fuentes propias y Glosario.
   *    · Al pulsar «Guardar y traducir» los campos [name] se vuelcan en S.
   *      Modo/tema/ancho/ancho de texto se aplican en vivo; si cambian
   *      idioma, proveedor, glosario o modelos se avisa a onRetranslate();
   *      si cambia la vista se recarga; si cambiaron las fuentes, se
   *      guarda y se recarga la página.
   *    · renderSourceList() .. lista de fuentes: contador, prioridad ↑↓,
   *                            activar/desactivar, reescanear ⟳, borrar 🗑,
   *                            editar portadas ✎ y escanear de nuevo.
   *    · fillSource() ........ ejecuta el escáner según el tipo y muestra
   *                            el resultado (capítulos reconocidos, etc.).
   *    · [data-s="src-add"] .. crea { id, type, name, lang, policy, cfg }
   *                            con los campos [data-f] del tipo elegido,
   *                            lo escanea y lo añade a S.sources.
   *    · [data-s=apply|close|original|cache] ... botones inferiores.
   *  addBackButton() permite volver al lector tras «Ver página original».
   *  closeSettings() y onRetranslate() son callbacks que usan otros
   *  módulos. Al final quedan los atajos de teclado (← → y Escape).
   * ========================================================= */
  let onRetranslate = () => {};
  let closeSettings = () => {};
  function buildSettings(modal) {
    modal.innerHTML = `
      <div class="wct-panel" data-provider="${esc(S.provider)}">
        <h2>Ajustes</h2>
        <h3>Traducción</h3>
        <label>Idioma destino
          <input name="lang" list="wct-langs" value="${esc(S.lang)}" placeholder="es, en, pt, fr…">
        </label>
        <datalist id="wct-langs">${LANGS.map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('')}</datalist>
        <div class="hint">Cualquier código de idioma ISO (es, en, pt, fr, de, it, ru, zh-CN, ko, ca, eu, gl…).</div>
        <label>Motor
          <select name="provider">
            <option value="google">Google Translate (gratis)</option>
            <option value="deepl">DeepL (API key)</option>
            <option value="openai">IA compatible OpenAI (OpenAI, OpenRouter, DeepSeek, LM Studio…)</option>
            <option value="anthropic">Claude (API de Anthropic)</option>
            <option value="deepseek">DeepSeek</option>
          </select>
        </label>
        <div data-prov="deepl">
          <label>DeepL API key <input name="deeplKey" type="password" value="${esc(S.deeplKey)}" placeholder="xxxx:fx"></label>
          <div class="hint">La cuenta gratuita de DeepL API da 500.000 caracteres/mes.</div>
        </div>
        <div data-prov="openai">
          <label>URL base <input name="llmUrl" value="${esc(S.llmUrl)}"></label>
          <label>API key <input name="llmKey" type="password" value="${esc(S.llmKey)}"></label>
          <label>Modelo <input name="llmModel" value="${esc(S.llmModel)}"></label>
          <div class="hint">Ej.: https://openrouter.ai/api/v1 o http://localhost:1234/v1. Si un bloque falla, se usa Google para ese bloque.</div>
        </div>
        <div data-prov="anthropic">
          <label>API key <input name="anthKey" type="password" value="${esc(S.anthKey)}"></label>
          <label>Modelo <input name="anthModel" value="${esc(S.anthModel)}"></label>
        </div>
        <div data-prov="deepseek">
          <label>API key <input name="dsKey" type="password" value="${esc(S.dsKey)}" placeholder="sk-…"></label>
          <label>Modelo <input name="dsModel" value="${esc(S.dsModel)}" list="wct-ds-models"></label>
          <datalist id="wct-ds-models"><option value="deepseek-flash"><option value="deepseek-v4-pro"></datalist>
          <div class="hint">La clave se crea en platform.deepseek.com. «deepseek-flash» es rápido y barato; si un bloque falla, se usa Google para ese bloque.</div>
        </div>
        <label>Nombres de los arcos
          <select name="arcNames">
            <option value="both">Inglés + traducción</option>
            <option value="en">Solo inglés</option>
            <option value="tr">Solo traducción</option>
          </select>
        </label>
        <label>Traducir capítulos
          <select name="trMode">
            <option value="manual">Al pulsar el botón (dentro del capítulo)</option>
            <option value="scroll">Por partes, al ir leyendo</option>
            <option value="auto">Todo al abrir el capítulo</option>
          </select>
        </label>
        <label>Mostrar anuncios de syosetu <input name="showAds" type="checkbox" ${S.showAds ? 'checked' : ''}></label>
        <label>Barra lateral (buscador y últimas subidas) <input name="sidebar" type="checkbox" ${S.sidebar ? 'checked' : ''}></label>
        <div class="hint">Syosetu aloja la novela gratis; así sus anuncios se ven en tu lectura, en los mismos lugares que en la página original.</div>
        <label>Recordar capítulos traducidos <input name="keepTr" type="checkbox" ${S.keepTr ? 'checked' : ''}></label>
        <div class="hint">Si lo desactivas, la traducción dura sólo mientras estás en la página. En cada capítulo puedes usar «Quitar traducción».</div>
        <label>Traducir títulos del índice <input name="autoTranslate" type="checkbox" ${S.autoTranslate ? 'checked' : ''}></label>

        <label>Idioma de la interfaz
          <select name="uiLang"><option value="auto">Automático (navegador)</option><option value="en">English</option><option value="es">Español</option></select>
        </label>

        <h3>Lectura</h3>
        <label>Mostrar
          <select name="mode">
            <option value="tr">Solo traducción</option>
            <option value="bi">Bilingüe (traducción + japonés)</option>
            <option value="orig">Solo japonés</option>
          </select>
        </label>
        <label>Tema
          <select name="theme"><option value="system">Sistema</option><option value="dark">Oscuro (WCT)</option><option value="light">Claro (WCT)</option></select>
        </label>
        <div class="hint">Tamaño de letra, fuente, interlineado y más: en «Opciones de lectura» (engranaje de abajo a la izquierda).</div>
        <label>Ancho del texto <input name="width" type="range" min="520" max="1200" step="20" value="${S.width}"></label>

        <h3>Fuentes propias</h3>
        <label>Usar mis fuentes <input name="useSources" type="checkbox" ${S.useSources ? 'checked' : ''}></label>
        <div class="hint">Si un capítulo está en tus fuentes, se muestra en lugar de la traducción automática (prioridad: de arriba hacia abajo). Si la fuente está en otro idioma, se traduce desde ella.</div>
        <div class="wct-src-list"></div>
        <div class="wct-src-msg"></div>
        <details class="wct-src-add" data-type="${canLinkFolder() ? 'folder' : 'local'}"><summary>➕ Añadir fuente</summary>
          <details class="wct-src-import"><summary class="hint">📋 Importar una configuración</summary>
            <textarea class="imp" rows="3" placeholder='{"wctSource":1,"type":"webindex", …}'></textarea>
            <div class="hint">Pega una configuración copiada con ⇪ (tuya o de otra persona). Sólo rellena el formulario: revisa los datos y luego pulsa Probar o Añadir fuente.</div>
            <div class="row"><button class="wct-btn" data-s="src-import">Rellenar el formulario</button></div>
          </details>
          <label>Tipo <select data-f="type">${Object.entries(SRC_TYPES).filter(([k]) => k !== 'folder' || canLinkFolder()).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></label>
          <label>Nombre <input data-f="name" placeholder="Ej.: WN WCT"></label>
          <label>Idioma de la fuente <input data-f="lang" list="wct-langs" value="en"></label>
          <label>Si no es mi idioma <select data-f="policy"><option value="translate">Traducir desde la fuente</option><option value="asis">Mostrar tal cual</option></select></label>
          <div data-t="folder"><div class="hint">Recomendado en Chrome/Edge: el script sólo guarda los <b>nombres</b> de los archivos y lee cada uno directo del disco cuando abres su capítulo. Nada se copia. Tras reiniciar el navegador puede pedirte permiso de nuevo con un clic.</div></div>
          <div data-t="local"><div class="hint">Elige una carpeta (con subcarpetas si quieres). Se reconocen .md, .txt, .html, .pdf y .epub cuyo nombre indique arco y capítulo ("Arc 5 Chapter 14", "Arc_7/…/Chapter_59B", "Interlude", "Curtain's Close"…). Se guarda una copia en el navegador; si cambias archivos usa ⟳. Las carpetas sincronizadas (Google Drive, OneDrive, Dropbox) también sirven.</div></div>
          <div data-t="webindex"><label>Página de la serie <input data-f="url" placeholder="https://…/series/…"></label>
            <div class="hint">La página que lista los capítulos. El script detecta los enlaces y el arco de cada uno (por la dirección, el texto o el encabezado de su sección, p. ej. «Volume 2 | Arc 2»). Cada capítulo se descarga sólo cuando lo abres y el texto se extrae solo. Se actualiza una vez al día. Usa sitios que tengas permiso de leer.</div>
            <details class="wct-adv"><summary class="hint">Opciones avanzadas</summary>
              <label>Los enlaces deben contener <input data-f="filter" placeholder="/reader/mi-serie/"></label>
              <label>Excluir enlaces que contengan <input data-f="exclude" placeholder="/tag/, /comments/"></label>
              <label>Selector de la lista <input data-f="listSel" placeholder="main ul (opcional)"></label>
              <label>Selector del texto <input data-f="selector" placeholder="(automático)"></label>
              <div class="hint">Déjalas vacías para la detección automática. «Contener» y «Excluir» aceptan varios textos separados por comas. «Selector de la lista» (CSS) limita la búsqueda a una zona de la página. Usa 🔍 Probar para ver el resultado antes de añadir.</div>
            </details></div>
          <div data-t="catalog"><label>URL del sitio <input data-f="url" placeholder="https://…"></label>
            <div class="hint">Para sitios de lectura cuya página principal incluye la lista de capítulos (id, carpeta y título). Sólo se lee esa lista; cada capítulo se descarga cuando lo abres. Se actualiza solo una vez al día. Usa sitios que tengas permiso de leer.</div>
            <details><summary class="hint">Rutas avanzadas</summary>
              <label>Texto <input data-f="textTpl" placeholder="{base}/api/download/{id}?format=md"></label>
              <label>PDF <input data-f="pdfTpl" placeholder="{base}/api/pdf/{id}"></label>
              <label>Imagen <input data-f="imageTpl" placeholder="{base}/api/images/{imageId}"></label>
              <label>Página <input data-f="pageTpl" placeholder="{base}/read/{id}"></label>
              <div class="hint">Variables: {base} (dominio), {id}, {imageId}. Déjalas vacías para usar las de ejemplo.</div>
            </details></div>
          <div data-t="http"><label>URL <input data-f="url" placeholder="http://localhost:8000/"></label>
            <div class="hint">Una carpeta servida con listado de archivos. Ej.: abre una terminal en la carpeta y ejecuta <code>python -m http.server 8000</code>. Sirve también un NAS o tu propio sitio.</div></div>
          <div data-t="github"><label>Repositorio <input data-f="repo" placeholder="usuario/repositorio"></label>
            <label>Rama <input data-f="branch" placeholder="(la predeterminada)"></label>
            <label>Subcarpeta <input data-f="path" placeholder="(opcional)"></label>
            <label>Token <input data-f="token" type="password" placeholder="sólo para repos privados"></label></div>
          <div data-t="template"><label>URL <input data-f="url" placeholder="https://sitio.com/arc-{arc}-chapter-{ch}/"></label>
            <label>Selector del texto <input data-f="selector" placeholder=".entry-content"></label>
            <label>Selector del título <input data-f="titleSelector" placeholder="h1.entry-title (opcional)"></label>
            <div class="hint">Variables: {arc} {ch} {CH} {ep} (n.º de episodio en syosetu) {ncode} {kind}. Sólo capítulos numerados, salvo que uses {ep}.</div></div>
          <div data-t="covers"><label>Lista <textarea data-f="list" rows="5" placeholder="1 = https://…/arc1.jpg&#10;6 = https://…/arc6.png"></textarea></label>
            <label>o un archivo de lista en la web <input data-f="url" placeholder="https://…/covers.txt"></label>
            <div class="hint">Una línea por arco: «número = dirección de la imagen» (también vale «Arco 6: …»). El archivo en la web puede ser un .txt así o un JSON {"6": "https://…"}; sus rutas relativas se toman desde el propio archivo. Esta fuente no trae capítulos: sólo pone la imagen de cada arco. Puedes editarla después con ✎.</div></div>
          <div class="row"><button class="wct-btn" data-s="src-test">🔍 Probar</button><button class="wct-btn primary" data-s="src-add">Añadir fuente</button></div>
          <div class="wct-src-preview"></div>
        </details>

        <h3>Glosario de nombres</h3>
        <div class="hint">Formato <code>japonés = traducción</code>. Mantiene los nombres consistentes entre capítulos.</div>
        <textarea name="glossary">${esc(S.glossary)}</textarea>

        <div class="row">
          <button class="wct-btn" data-s="original">Ver página original</button>
          <button class="wct-btn" data-s="cache">Borrar caché</button>
          <button class="wct-btn" data-s="close">Cerrar</button>
          <button class="wct-btn primary" data-s="apply">Guardar y traducir</button>
        </div>
      </div>`;
    const panel = $('.wct-panel', modal);
    $('[name=provider]', panel).value = S.provider;
    $('[name=mode]', panel).value = S.mode;
    $('[name=arcNames]', panel).value = S.arcNames;
    $('[name=trMode]', panel).value = S.trMode;
    $('[name=uiLang]', panel).value = S.uiLang || 'auto';
    $('[name=theme]', panel).value = S.theme;

    let sourcesChanged = false;
    const closeModal = () => { modal.classList.remove('open'); if (sourcesChanged) location.reload(); };
    closeSettings = closeModal;
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    const srcMsg = (t, err) => { const m = $('.wct-src-msg', panel); m.textContent = t || ''; m.classList.toggle('err', !!err); };
    const addBox = $('.wct-src-add', panel);
    $('[data-f=type]', addBox).addEventListener('change', (e) => { addBox.dataset.type = e.target.value; });
    const field = (n) => {
      const el = $(`[data-t="${addBox.dataset.type}"] [data-f="${n}"]`, addBox) || $(`:scope > label [data-f="${n}"]`, addBox);
      return el ? el.value.trim() : '';
    };

    async function renderSourceList() {
      const box = $('.wct-src-list', panel);
      if (!sources().length) { box.innerHTML = '<div class="hint">Todavía no tienes fuentes.</div>'; return; }
      box.innerHTML = sources().map((s, i) => `
        <div class="wct-src-item ${s.enabled ? '' : 'off'}" data-id="${esc(s.id)}">
          <div><b>${i + 1}. ${esc(s.name)}</b><small><span>${esc(SRC_TYPES[s.type] || s.type)}</span>${s.type === 'covers' ? '' : ` · <span>${esc(uiLang(s.lang))}</span>`}${s.policy === 'asis' ? ' · <span>tal cual</span>' : ''} · <span class="cnt">…</span></small></div>
          <div class="acts">
            <button data-sa="up" title="Más prioridad">↑</button><button data-sa="down" title="Menos prioridad">↓</button>
            <button data-sa="toggle">${s.enabled ? 'Desactivar' : 'Activar'}</button>
            ${s.type === 'covers' ? '<button data-sa="edit" title="Editar la lista de portadas">✎</button>' : ''}
            ${s.type === 'webindex' ? '<button data-sa="edit" title="Editar las opciones de este sitio">✎</button>' : ''}
            ${s.type !== 'folder' && s.type !== 'local' ? '<button data-sa="export" title="Copiar la configuración para compartirla">⇪</button>' : ''}
            ${s.type !== 'template' ? '<button data-sa="refresh" title="Reimportar / volver a escanear">⟳</button>' : ''}
            <button data-sa="del" title="Quitar">🗑</button>
          </div>
        </div>`).join('');
      for (const s of sources()) {
        const el = $(`[data-id="${s.id}"] .cnt`, box);
        if (s.type === 'template') el.textContent = 'por URL';
        else DB.countOf(s.id).then((n) => { el.textContent = s.type === 'covers' ? `${n} portadas` : `${n} archivos`; }).catch(() => { el.textContent = '?'; });
      }
    }
    renderSourceList();

    async function fillSource(src, btn, isNew) {
      if (btn) btn.disabled = true;
      try {
        let r;
        if (src.type === 'folder') {
          srcMsg('Vinculando carpeta…');
          r = isNew ? await linkFolder(src) : await scanFolder(src, await DB.getHandle(src.id).then(async (h) => { if (h) await ensurePermission(h, true); return h; }));
        } else if (src.type === 'local') {
          const files = await pickFolder();
          if (!files.length) { srcMsg(''); return null; }
          if (!src.name || src.name === SRC_TYPES.local) src.name = (files[0].webkitRelativePath || '').split('/')[0] || src.name;
          srcMsg(`Importando ${files.length} archivos…`);
          r = await importLocal(src, files);
        } else if (src.type !== 'template') {
          srcMsg('Escaneando…');
          r = await scanSource(src);
        }
        src.scannedAt = Date.now();
        if (r && r.covers != null) { srcMsg(`«${src.name}»: ${r.covers} portadas de arco.`); return r; }
        srcMsg(r ? `«${src.name}»: ${r.docs} capítulos reconocidos (${r.total ?? r.docs} archivos legibles de ${r.files}).${r.truncated ? ' (GitHub truncó el árbol: usa una subcarpeta)' : ''}` : `Fuente «${src.name}» añadida.`);
        return r || {};
      } catch (e) {
        console.error('[WCT]', e); srcMsg('Error: ' + e.message, true); return null;
      } finally { if (btn) btn.disabled = false; }
    }

    // -- Vista previa («🔍 Probar»): escanea con un id temporal, resume lo detectado y lo borra --
    const PREVIEW_TYPES = ['http', 'github', 'catalog', 'webindex', 'covers'];
    function keyBrief(k) {
      if (!k || !k.kind) return '';
      if (k.kind === 'ch') return `<span>Cap.</span> ${esc(String(k.num))}`;
      if (k.kind === 'multi') return `<span>Compilación</span> ${k.from}–${k.to >= 99999 ? '∞' : k.to}`;
      const names = { inter: 'Interludio', finale: 'Final', prologue: 'Prólogo', extra: 'Extra', side: 'Historia paralela', frag: 'Fragmento' };
      return `<span>${names[k.kind] || esc(k.kind)}</span>${k.ord ? ' ' + k.ord : ''}`;
    }
    function previewHTML(docs, r) {
      const imgs = docs.filter((d) => d.fmt === 'img');
      const texts = docs.filter((d) => d.fmt !== 'img');
      const known = texts.filter((d) => d.keyStr || d.key?.kind === 'multi');
      const unknown = texts.filter((d) => !(d.keyStr || d.key?.kind === 'multi'));
      const groups = new Map();
      const ord = (d) => d.key?.seq ?? (parseFloat(d.key?.num) || 0);
      for (const d of known.sort((x, y) => ord(x) - ord(y) || x.path.localeCompare(y.path))) { const a = d.key?.arc ?? '?'; if (!groups.has(a)) groups.set(a, []); groups.get(a).push(d); }
      const arcs = [...groups.keys()].sort((x, y) => (x === '?') - (y === '?') || x - y);
      const nameOf = (d) => esc(d.label || d.path.split('/').pop());
      const sample = (list) => list.slice(0, 3).map((d) => `<li>${keyBrief(d.key)} · ${nameOf(d)}</li>`).join('')
        + (list.length > 4 ? '<li>…</li>' : '') + (list.length > 3 ? `<li>${keyBrief(list[list.length - 1].key)} · ${nameOf(list[list.length - 1])}</li>` : '');
      let h = `<div class="sum"><b>${known.length}</b> <span>capítulos reconocidos</span>`
        + (unknown.length ? ` · <b>${unknown.length}</b> <span>sin reconocer</span>` : '')
        + (imgs.length ? ` · <b>${imgs.length}</b> <span>portadas</span>` : '')
        + (r && r.files != null ? ` · <b>${r.files}</b> <span>enlaces o archivos revisados</span>` : '') + '</div>';
      if (arcs.length) {
        h += '<table><tr><th>Arco</th><th>Capítulos</th><th>Ejemplos</th></tr>' + arcs.map((a) => {
          const list = groups.get(a);
          return `<tr><td>${a === '?' ? '<span>Sin arco</span>' : a}</td><td>${list.length}</td><td><ul>${sample(list)}</ul></td></tr>`;
        }).join('') + '</table>';
      }
      if (unknown.length) h += `<details><summary><span>Sin reconocer</span> (${unknown.length})</summary><ul>${unknown.slice(0, 30).map((d) => `<li>${nameOf(d)} <small>${esc(d.path)}</small></li>`).join('')}${unknown.length > 30 ? '<li>…</li>' : ''}</ul></details>`;
      if (!known.length && !imgs.length) h += '<div class="err">No se reconoció ningún capítulo. Prueba con las opciones avanzadas.</div>';
      return h;
    }
    async function previewSource(src, box, btn) {
      const tmp = { ...src, id: 'preview-' + Date.now().toString(36), cfg: { ...src.cfg } };
      if (btn) btn.disabled = true;
      box.innerHTML = '<div class="hint">Probando…</div>';
      try {
        const r = await scanSource(tmp);
        box.innerHTML = previewHTML(await DB.docsOf(tmp.id), r);
      } catch (e) {
        console.error('[WCT]', e);
        box.innerHTML = `<div class="err">${esc('Error: ' + e.message)}</div>`;
      } finally {
        await DB.clearSource(tmp.id).catch(() => {});
        if (btn) btn.disabled = false;
      }
    }

    // -- Exportar / importar la configuración de una fuente (sólo datos; nunca el token) --
    function exportSource(s) {
      const cfg = { ...s.cfg }; const hadToken = !!cfg.token; delete cfg.token;
      for (const k of Object.keys(cfg)) if (cfg[k] === '' || cfg[k] == null) delete cfg[k];
      const json = JSON.stringify({ wctSource: 1, type: s.type, name: s.name, lang: s.lang, policy: s.policy, cfg });
      const done = () => srcMsg(hadToken ? 'Configuración copiada (sin el token).' : 'Configuración copiada. Pégala donde quieras compartirla.');
      const fallback = () => { prompt(tr('Copia esta configuración:'), json); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(json).then(done, fallback); else fallback();
    }
    function importSource(text) {
      let o;
      try { o = JSON.parse(String(text || '').trim()); } catch { return srcMsg('Eso no parece una configuración válida (JSON).', true); }
      if (!o || typeof o !== 'object' || !o.type || !SRC_TYPES[o.type]) return srcMsg('La configuración no tiene un tipo de fuente conocido.', true);
      if (o.type === 'folder' || o.type === 'local') return srcMsg('Las fuentes de carpetas de tu equipo no se pueden importar: añádelas eligiendo la carpeta.', true);
      const sel = $('[data-f=type]', addBox);
      if (![...sel.options].some((x) => x.value === o.type)) return srcMsg('Ese tipo de fuente no está disponible en este navegador.', true);
      sel.value = o.type; addBox.dataset.type = o.type;
      const put = (el, v) => { if (el && (typeof v === 'string' || typeof v === 'number')) el.value = String(v).slice(0, 4000); };
      put($(':scope > label [data-f="name"]', addBox), o.name);
      put($(':scope > label [data-f="lang"]', addBox), o.lang);
      if (o.policy === 'asis' || o.policy === 'translate') put($(':scope > label [data-f="policy"]', addBox), o.policy);
      const cfg = o.cfg && typeof o.cfg === 'object' ? o.cfg : {};
      let adv = false;
      for (const [k, v] of Object.entries(cfg)) {
        if (k === 'token') continue;
        const el = $(`[data-t="${o.type}"] [data-f="${k}"]`, addBox);
        if (el) { put(el, v); if (el.closest('details.wct-adv, details:not(.wct-src-add):not(.wct-src-import)')) adv = true; }
      }
      $$(`[data-t="${o.type}"] details`, addBox).forEach((d) => { if (adv) d.open = true; });
      $('.wct-src-import', addBox).open = false;
      $('.wct-src-preview', addBox).innerHTML = '';
      srcMsg('Formulario rellenado: revisa los datos y pulsa 🔍 Probar o Añadir fuente.');
    }

    // Lee el formulario «Añadir fuente» y arma el objeto fuente; devuelve { src } o { error }
    function formSource() {
      const err = (m) => ({ error: m });
      const type = addBox.dataset.type;
      const src = { id: 's' + Date.now().toString(36), type, name: field('name') || SRC_TYPES[type], lang: field('lang') || 'en', policy: field('policy') || 'translate', enabled: true, cfg: {} };
      if (type === 'http') src.cfg.url = field('url');
      if (type === 'webindex') {
        Object.assign(src.cfg, { url: field('url'), filter: field('filter'), exclude: field('exclude'), listSel: field('listSel'), selector: field('selector') });
        if (!field('name')) { try { src.name = new URL(src.cfg.url).hostname.replace(/^www\./, ''); } catch { /* se avisa abajo */ } }
      }
      if (type === 'catalog') {
        Object.assign(src.cfg, { url: field('url'), textTpl: field('textTpl'), pdfTpl: field('pdfTpl'), imageTpl: field('imageTpl'), pageTpl: field('pageTpl') });
        if (!field('name')) { try { src.name = new URL(src.cfg.url).hostname.replace(/^www\./, ''); } catch { /* URL inválida: se avisa abajo */ } }
      }
      if (type === 'github') Object.assign(src.cfg, { repo: field('repo'), branch: field('branch'), path: field('path'), token: field('token') });
      if (type === 'template') Object.assign(src.cfg, { url: field('url'), selector: field('selector'), titleSelector: field('titleSelector') });
      if (type === 'covers') {
        Object.assign(src.cfg, { list: field('list'), url: field('url') });
        if (!src.cfg.list && !src.cfg.url) return err('Escribe al menos una línea (p. ej. «6 = https://…/arc6.jpg») o la dirección de un archivo de lista.', true);
        if (src.cfg.url && !/^https?:\/\//.test(src.cfg.url)) return err('Escribe una URL que empiece con http:// o https://', true);
        if (src.name === SRC_TYPES.covers) src.name = 'Portadas';
      }
      if ((type === 'http' || type === 'template' || type === 'catalog' || type === 'webindex') && !/^https?:\/\//.test(src.cfg.url || '')) return err('Escribe una URL que empiece con http:// o https://', true);
      if (type === 'github' && !/^[\w.-]+\/[\w.-]+/.test(src.cfg.repo.replace(/^https?:\/\/github\.com\//, ''))) return err('Escribe el repositorio como usuario/repositorio', true);
      return { src };
    }

    panel.addEventListener('click', async (e) => {
      const add = e.target.closest('[data-s="src-add"]');
      if (add) {
        const f = formSource();
        if (f.error) return srcMsg(f.error, true);
        const src = f.src;
        const r = await fillSource(src, add, true);
        if (!r) return;
        S.sources = [...sources(), src]; S.useSources = true; save(); sourcesChanged = true;
        $('[name=useSources]', panel).checked = true;
        addBox.open = false;
        renderSourceList();
        return;
      }
      const test = e.target.closest('[data-s="src-test"]');
      if (test) {
        const f = formSource();
        if (f.error) return srcMsg(f.error, true);
        if (!PREVIEW_TYPES.includes(f.src.type)) return srcMsg('Este tipo de fuente no tiene vista previa.', true);
        srcMsg('');
        return previewSource(f.src, $('.wct-src-preview', addBox), test);
      }
      if (e.target.closest('[data-s="src-import"]')) return importSource($('.wct-src-import .imp', addBox).value);
      const sa = e.target.closest('[data-sa]'); if (!sa) return;
      const id = sa.closest('[data-id]').dataset.id;
      const list = sources().slice(); const i = list.findIndex((s) => s.id === id); if (i < 0) return;
      const act = sa.dataset.sa;
      if (act === 'export') return exportSource(list[i]);
      if (act === 'edit' && list[i].type === 'webindex') {   // editar las opciones de un sitio web con índice
        const item = sa.closest('.wct-src-item');
        if ($('.wct-src-edit', item)) return;
        item.insertAdjacentHTML('beforeend', `<div class="wct-src-edit" style="flex-basis:100%">
          <label>Página de la serie <input data-e="url"></label>
          <label>Los enlaces deben contener <input data-e="filter" placeholder="/reader/mi-serie/"></label>
          <label>Excluir enlaces que contengan <input data-e="exclude" placeholder="/tag/, /comments/"></label>
          <label>Selector de la lista <input data-e="listSel" placeholder="main ul (opcional)"></label>
          <label>Selector del texto <input data-e="selector" placeholder="(automático)"></label>
          <div class="row"><button class="wct-btn" data-e-test>🔍 Probar</button><button class="wct-btn primary" data-e-save>Guardar y volver a escanear</button></div>
          <div class="wct-src-preview"></div></div>`);
        const ed = $('.wct-src-edit', item);
        for (const k of ['url', 'filter', 'exclude', 'listSel', 'selector']) $(`[data-e="${k}"]`, ed).value = list[i].cfg[k] || '';
        const edited = () => {
          const cfg = { ...list[i].cfg };
          for (const k of ['url', 'filter', 'exclude', 'listSel', 'selector']) cfg[k] = $(`[data-e="${k}"]`, ed).value.trim();
          return { ...list[i], cfg };
        };
        $('[data-e-test]', ed).onclick = (ev) => {
          const src = edited();
          if (!/^https?:\/\//.test(src.cfg.url)) return srcMsg('Escribe una URL que empiece con http:// o https://', true);
          previewSource(src, $('.wct-src-preview', ed), ev.target);
        };
        $('[data-e-save]', ed).onclick = async (ev) => {
          const src = edited();
          if (!/^https?:\/\//.test(src.cfg.url)) return srcMsg('Escribe una URL que empiece con http:// o https://', true);
          if (!(await fillSource(src, ev.target))) return;
          S.sources = sources().map((x) => (x.id === src.id ? src : x)); save(); sourcesChanged = true; renderSourceList();
        };
        return;
      }
      if (act === 'edit') {   // editar la lista de portadas en el mismo panel
        const item = sa.closest('.wct-src-item');
        if ($('textarea.covers', item)) return;
        item.insertAdjacentHTML('beforeend', `<div class="wct-cover-edit" style="flex-basis:100%"><textarea class="covers">${esc(list[i].cfg.list || '')}</textarea>
          <div class="row"><button class="wct-btn primary" data-cover-save>Guardar portadas</button></div></div>`);
        $('[data-cover-save]', item).onclick = async (ev) => {
          const src = { ...list[i], cfg: { ...list[i].cfg, list: $('textarea.covers', item).value } };
          if (!(await fillSource(src, ev.target))) return;
          S.sources = sources().map((x) => (x.id === src.id ? src : x)); save(); sourcesChanged = true; renderSourceList();
        };
        return;
      }
      if (act === 'up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
      if (act === 'down' && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
      if (act === 'toggle') list[i] = { ...list[i], enabled: !list[i].enabled };
      if (act === 'refresh') { if (!(await fillSource(list[i], sa))) return; }
      if (act === 'del') {
        if (!confirm(tr(`¿Quitar la fuente «${list[i].name}»? Se borra la copia guardada en el navegador (tus archivos originales no se tocan).`))) return;
        await DB.clearSource(id); list.splice(i, 1);
      }
      S.sources = list; save(); sourcesChanged = true; renderSourceList();
    });
    panel.addEventListener('input', (e) => {
      const el = e.target, n = el.name; if (!n) return;
      if (n === 'provider') panel.dataset.provider = el.value;
      // Cambios visuales en vivo
      if (['mode', 'theme', 'fontSize', 'lineHeight', 'width'].includes(n)) {
        S[n] = ['fontSize', 'lineHeight', 'width'].includes(n) ? +el.value : el.value;
        save(); applyView();
      }
    });
    panel.addEventListener('click', (e) => {
      const b = e.target.closest('[data-s]'); if (!b) return;
      const a = b.dataset.s;
      if (a === 'close') closeModal();
      if (a === 'cache') clearCache();
      if (a === 'original') { document.documentElement.classList.remove('wct-on'); root.style.display = 'none'; addBackButton(); }
      if (a === 'apply') {
        const before = JSON.stringify([S.lang, S.provider, S.glossary, S.llmModel, S.anthModel, S.dsModel]);
        const beforeView = JSON.stringify([S.lang, S.arcNames, S.uiLang, S.showAds, S.sidebar]);
        for (const el of $$('[name]', panel)) S[el.name] = el.type === 'checkbox' ? el.checked : (el.type === 'range' ? +el.value : el.value.trim ? el.value.trim() : el.value);
        S.glossary = $('[name=glossary]', panel).value;
        save(); applyView(); modal.classList.remove('open');
        if (sourcesChanged) { location.reload(); return; }
        if (beforeView !== JSON.stringify([S.lang, S.arcNames, S.uiLang, S.showAds, S.sidebar])) { location.reload(); return; }
        const changed = before !== JSON.stringify([S.lang, S.provider, S.glossary, S.llmModel, S.anthModel, S.dsModel]);
        if (S.mode !== 'orig') onRetranslate(changed);
      }
    });
  }

  function addBackButton() {
    if ($('#wct-back')) return;
    const b = document.createElement('button');
    b.id = 'wct-back'; b.textContent = tr('✦ Volver a Witch Cult Reader');
    b.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:99999;padding:10px 14px;background:#2a2c35;color:#a9c8f5;border:1px solid #555;font:14px Georgia,serif;cursor:pointer;border-radius:4px';
    b.onclick = () => { document.documentElement.classList.add('wct-on'); root.style.display = ''; b.remove(); };
    document.body.appendChild(b);
  }

  // Atajos de teclado
  let navPrev = null, navNext = null;
  document.addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input,textarea,select')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowLeft' && navPrev) location.href = navPrev;
    if (e.key === 'ArrowRight' && navNext) location.href = navNext;
    if (e.key === 'Escape' && $('.wct-modal.open', root)) closeSettings();
  });

  /* =========================================================
   *  PÁGINA DE CAPÍTULO
   * ---------------------------------------------------------
   *  renderChapter() sustituye la página de syosetu por el lector:
   *    extractChapter() .. lee título de novela/capítulo, número, bloques
   *                        (prefacio, cuerpo, nota final) y enlaces
   *                        anterior/siguiente. paraData() separa texto, HTML,
   *                        imágenes y huecos; quita furigana del texto a
   *                        traducir (<rt>/<rp>).
   *    Se construye `lines` = [título novela, título capítulo, …párrafos]
   *    y el HTML de .wct-mt-view. Cada párrafo traducible es
   *    .wct-p[data-i] con .t (traducción) y .o (original); las imágenes y
   *    notas van aparte. `nodes` mapea i → elemento.
   *
   *    TRES vistas excluyentes: 'mt' (traducción automática sobre el texto
   *    de syosetu), 'source' (fuente propia) y 'raw' (japonés original).
   *    setView(v) cambia clases y botones; applyTitle() el h1 y el título
   *    de la pestaña.
   *
   *    Traducción automática (MT):
   *      newMT() ...... makeTranslator sobre `lines`. Cache key
   *                     ch:v2:ncode/episodio:proveedor:idioma:hash(glosario).
   *      fill()/resetTr() pintan o limpian la traducción (también título).
   *      applyMode() .. traduce ya (auto), al hacer scroll (lazy) o espera
   *                     al botón (manual). Los modos auto/scroll sólo se
   *                     «arman» al pulsar Traducir (ARM en sessionStorage)
   *                     y siguen solos en los capítulos de esta pestaña
   *                     hasta pulsar Detener.
   *      drawBar(st) .. barra: motor, idioma, cuándo, progreso, avisos y
   *                     botones Traducir / Detener / Quitar / Raw.
   *      clearTranslation() borra caché y resultados; retranslate() rehace
   *                     MT o recarga la fuente si cambió motor/glosario.
   *
   *    Fuentes propias:
   *      findCandidates() (en FUENTES) propone candidatos; useCandidate()
   *      los prueba en orden; showSource() lee con readDoc(), pinta
   *      .wct-source-view, detecta el idioma real y, si hace falta, llama a
   *      setupSourceTranslator() para traducir los nodos de la fuente
   *      (caché src:v2:…). `.wct-src-banner` cambia entre candidatos y Raw.
   *      openFinder() .. buscador manual por nombre/ruta; también abre un
   *                     archivo suelto del equipo (sólo esta visita).
   *      pickKey()/linkKey() recuerdan la elección para el episodio (GM).
   *    Al final se conecta onRetranslate con los ajustes y se decide la
   *    vista inicial según las fuentes activas y la preferencia guardada.
   * ========================================================= */
  function paraData(p) {
    const c = p.cloneNode(true);
    $$('rt,rp', c).forEach((x) => x.remove());
    const text = c.textContent.replace(/\u00a0/g, ' ');
    const img = !!p.querySelector('img');
    return { html: p.innerHTML, text: img ? '' : text, img, blank: !img && !text.trim() };
  }

  function extractChapter() {
    const num = +mCh[2];
    const [tSub, ...tRest] = document.title.split(' - ');
    const novelTitle = txt($(`.c-announce a[href*="/${ncode}/"]`)) || txt($('.c-announce a')) || txt($('.contents1 a')) || tRest.join(' - ');
    const subtitle = txt($('.p-novel__title')) || txt($('.novel_subtitle')) || tSub;
    const number = txt($('.p-novel__number')) || txt($('#novel_no'));

    const blocks = [];
    const pre = $('.p-novel__text--preface') || $('#novel_p');
    const aft = $('.p-novel__text--afterword') || $('#novel_a');
    let bodies = $$('.p-novel__text').filter((el) => el !== pre && el !== aft);
    if (!bodies.length && $('#novel_honbun')) bodies = [$('#novel_honbun')];
    if (!bodies.length) { // respaldo genérico
      const parents = new Set($$('p[id^="L"]').map((p) => p.parentElement));
      bodies = [...parents].filter((el) => el !== pre && el !== aft);
    }
    const take = (el, kind) => el && blocks.push({ kind, paras: $$(':scope > p', el).map(paraData) });
    take(pre, 'preface');
    bodies.forEach((b) => take(b, 'body'));
    take(aft, 'afterword');

    let prev = $('a.c-pager__item--before'), next = $('a.c-pager__item--next');
    if (!prev || !next) for (const a of $$('a')) {
      const t = a.textContent.trim();
      if (!prev && /^[<＜«‹]?\s*前へ/.test(t)) prev = a;
      if (!next && /次へ\s*[>＞»›]?$/.test(t)) next = a;
    }
    return { num, novelTitle, subtitle, number, blocks, prev: prev && prev.href, next: next && next.href };
  }

  function renderChapter() {
    const d = extractChapter();
    navPrev = d.prev; navNext = d.next;
    GM_setValue('last:' + ncode, d.num);

    // Lista plana de líneas: [0]=título novela, [1]=título capítulo, luego párrafos
    const pt = parseTitle(d.subtitle);
    const crumbArc = (pt && pt.arc > 0 ? pt.arc : null) || arcOfEpisode(+d.num);   // historias paralelas: el arco en que se publicaron
    const subSrc = pt ? pt.inner : d.subtitle;
    const subLabel = pt ? prefixLabel(pt) : '';
    const lines = [d.novelTitle, subSrc];
    const blockHTML = d.blocks.map((b) => {
      const ps = b.paras.map((p) => {
        if (p.blank) return '<div class="wct-blank"></div>';
        if (p.img) return `<div class="wct-p"><div class="o">${p.html}</div></div>`;
        const i = lines.push(p.text) - 1;
        return `<div class="wct-p" data-i="${i}"><div class="t"></div><div class="o">${p.html}</div></div>`;
      }).join('');
      if (b.kind === 'body') return `<div class="wct-text">${ps}</div>`;
      return `<div class="wct-note"><div class="wct-note-h">${b.kind === 'preface' ? 'Nota del autor (antes del capítulo)' : 'Nota del autor'}</div><div class="wct-text">${ps}</div></div>`;
    }).join('<div class="wct-sep">△▼△▼△▼△</div>');

    const providerLabel = { google: 'Google Translate', deepl: 'DeepL', openai: S.llmModel, anthropic: S.anthModel, deepseek: 'DeepSeek ' + S.dsModel };
    const navHTML = `
      <nav class="wct-nav">
        ${d.prev ? `<a href="${esc(d.prev)}">‹ Anterior</a>` : '<span class="dis">‹ Anterior</span>'}
        <a href="/${ncode}/">Índice</a>
        ${d.next ? `<a href="${esc(d.next)}">Siguiente ›</a>` : '<span class="dis">Siguiente ›</span>'}
      </nav>`;

    shell(`
      <div class="wct-wrap">
        <div class="wct-crumb"><a href="/${ncode}/" class="wct-tr-inline" data-line="0"><span class="t">${esc(d.novelTitle)}</span></a>${crumbArc ? ` › <a href="/${ncode}/#arc=${crumbArc}" title="Ver todo el arco">${esc(L().arc)} ${crumbArc}</a>${arcEn(crumbArc) || arcJa(crumbArc) ? `: <span data-arc-inline="${crumbArc}">${esc(arcInline(crumbArc))}</span>` : ''}` : ''}</div>
        <h1 class="wct-ch-title wct-tr-title" data-line="1"><span class="t">${subLabel ? `<span class="wct-lbl">${esc(subLabel)} – </span>“<span class="tt">${esc(subSrc)}</span>”` : `<span class="tt">${esc(subSrc)}</span>`}</span><span class="o">${esc(d.subtitle)}</span></h1>
        <div class="wct-meta">${esc(L().ep)} ${esc(d.number || d.num)} · <a href="${esc(location.href)}">ncode.syosetu.com</a></div>
        ${AD_SLOT('top')}
        <div class="wct-sep">△▼△▼△▼△</div>
        <div class="wct-credits mt">Traducción automática:<ul><li class="wct-engine">${esc(providerLabel[S.provider] || S.provider)} → ${esc(uiLang(S.lang))}</li></ul></div>
        <div class="wct-credits src"></div>
        <div class="wct-credits raw">Texto original (raw): <a href="${esc(location.href.split('#')[0])}">ncode.syosetu.com</a> · <span>japonés</span></div>
        <div class="wct-src-banner" hidden></div>
        <div class="wct-trbar"></div>
        ${navHTML}
        <div class="wct-source-view" translate="yes"></div>
        <div class="wct-mt-view" translate="yes">${blockHTML}</div>
        <div class="wct-src-support"></div>
        ${AD_SLOT('mid')}
        <div class="wct-sep">△▼△▼△▼△</div>
        ${navHTML}
        ${AD_SLOT('end')}
      </div>`, d.novelTitle);
    placeAds();
    buildSidebar([d.num]);
    const docTitle = (tr) => { document.title = (subLabel ? subLabel + ' – ' : '') + tr + ' – ' + d.novelTitle; };
    docTitle(subSrc);
    // Título visible según la vista (traducción automática o fuente propia)
    let view = 'mt', mtTitle = subSrc, srcTitle = '', srcTitleTr = '';
    function applyTitle() {
      const t = view === 'source' ? (srcTitleTr || srcTitle || mtTitle) : view === 'raw' ? subSrc : mtTitle;
      const el = $('[data-line="1"] .tt', root); if (el) el.textContent = t;
      docTitle(t);
    }

    const cacheKey = () => `ch:v2:${ncode}/${d.num}:${S.provider}:${S.lang}:${hash(S.glossary)}`;
    const nodes = new Map($$('.wct-p[data-i]', root).map((n) => [+n.dataset.i, n]));

    function fill(result, indices) {
      for (const i of indices || result.keys()) {
        const tr = result[i]; if (tr == null) continue;
        if (i === 0) { const t = $('[data-line="0"] .t', root); if (t && tr) t.textContent = tr; continue; }
        if (i === 1) {
          if (tr) { mtTitle = tr; if (view === 'mt') applyTitle(); }
          continue;
        }
        const n = nodes.get(i); if (!n) continue;
        $('.t', n).textContent = tr; n.classList.toggle('has-t', !!tr);
      }
    }
    function resetTr() {
      nodes.forEach((n) => { $('.t', n).textContent = ''; n.classList.remove('has-t', 'pending'); });
      mtTitle = subSrc; const t0 = $('[data-line="0"] .t', root); if (t0) t0.textContent = d.novelTitle;
      if (view === 'mt') applyTitle();
    }
    // Traducción automática del capítulo (por partes, según el modo elegido)
    let mtTC = null, srcTC = null, srcEls = [], barMsg = '', srcAuto = true, srcNote = '', lastSrc = null, cleared = false;
    function newMT() {
      if (mtTC) mtTC.kill();
      $('.wct-engine', root).textContent = `${providerLabel[S.provider] || S.provider} → ${uiLang(S.lang)}`;
      mtTC = makeTranslator({
        items: lines, cacheKey: S.keepTr ? cacheKey() : null, sl: 'ja',
        apply: (i, tr) => fill({ [i]: tr }, [i]),
        mark: (i, on) => { const n = nodes.get(i); if (n) n.classList.toggle('pending', on); },
        onState: (st) => { if (view === 'mt' || view === 'raw') drawBar(st); },
      });
    }
    const activeTC = () => (view === 'source' ? srcTC : view === 'raw' ? null : mtTC);
    // Los modos «al ir leyendo» y «todo al abrir» sólo arrancan tras pulsar el botón; después siguen
    // solos en los siguientes capítulos de esta pestaña, hasta pulsar «Detener».
    const ARM = 'wct-tr-on';
    const armed = () => { try { return sessionStorage.getItem(ARM) === '1'; } catch { return false; } };
    const arm = (on) => { try { on ? sessionStorage.setItem(ARM, '1') : sessionStorage.removeItem(ARM); } catch { /* sin sessionStorage */ } };
    const startLazy = (tc) => tc.lazy(view === 'source' ? srcEls : [...nodes].map(([i, n]) => [i, n]), view === 'source' ? [0] : [0, 1]);
    function applyMode() {
      if (view === 'raw') { mtTC?.stop(); srcTC?.stop(); drawBar(); return; }   // raw: nada que traducir
      const tc = activeTC(); if (!tc) { drawBar(); return; }
      (view === 'source' ? mtTC : srcTC)?.stop();
      if (S.mode === 'orig' && view === 'mt') { tc.stop(); tc.state(); return; }
      if (view === 'source' && !srcAuto) { tc.stop(); tc.state(); return; }   // fuente "tal cual": sólo con el botón
      if (cleared) { tc.stop(); tc.state(); return; }                        // se quitó la traducción: esperar al botón
      if (!armed()) { tc.stop(); tc.state(); return; }                       // esperar a que se pulse el botón
      if (S.trMode === 'auto') tc.all();
      else if (S.trMode === 'scroll') startLazy(tc);
      else { tc.stop(); tc.state(); }
    }
    // ---- Barra de traducción dentro del capítulo ----
    const bar = $('.wct-trbar', root);
    const PROV = [['google', 'Google Translate'], ['deepl', 'DeepL'], ['openai', 'IA (OpenAI compatible)'], ['anthropic', 'Claude (Anthropic)'], ['deepseek', 'DeepSeek']];
    const hasKey = (p) => p === 'google' || (p === 'deepl' && S.deeplKey) || (p === 'openai' && S.llmKey) || (p === 'anthropic' && S.anthKey) || (p === 'deepseek' && S.dsKey);
    function drawBar(st) {
      const tc = activeTC() || (view === 'raw' ? mtTC : null);   // en el raw se traduce el propio japonés
      if (view === 'source' && !srcTC) { bar.innerHTML = `<span>🌐 ${esc(barMsg || 'Cargando tu fuente…')}</span><span class="sp"></span><button data-tb="raw" class="raw" title="Ver el texto japonés original">📜 Raw</button>`; return; }
      st = st || (tc ? null : { total: 0, left: 0 });
      if (!st && tc) { tc.state(); return; }
      const langs = LANGS.some(([c]) => c === S.lang) ? LANGS : [[S.lang, S.lang], ...LANGS];
      const doneAll = st.total && !st.left;
      bar.innerHTML = `<span title="Traducir este capítulo">🌐</span>
        <select data-tb="provider" title="Motor">${PROV.map(([v, l]) => `<option value="${v}" ${v === S.provider ? 'selected' : ''}>${esc(l)}${hasKey(v) ? '' : ' (falta clave)'}</option>`).join('')}</select>
        <select data-tb="lang" title="Idioma">${langs.map(([c, n]) => `<option value="${c}" ${c === S.lang ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <select data-tb="mode" title="Cuándo traducir">
          <option value="manual" ${S.trMode === 'manual' ? 'selected' : ''}>Al pulsar</option>
          <option value="scroll" ${S.trMode === 'scroll' ? 'selected' : ''}>Al ir leyendo</option>
          <option value="auto" ${S.trMode === 'auto' ? 'selected' : ''}>Todo al abrir</option>
        </select>
        <span class="sp"></span>
        <span class="prog ${st.error ? 'err' : ''}">${st.wait ? `⏳ Google pidió una pausa; sigo en ${st.wait} s…` : st.error ? '⚠ ' + esc(st.error) : st.running ? `Traduciendo… ${st.total - st.left}/${st.total}` : st.total && st.left < st.total ? `${st.total - st.left}/${st.total} traducidos` : ''}</span>
        ${view === 'source' && (srcNote || !srcAuto) ? `<span class="prog" style="flex-basis:100%">${srcNote ? `<span>${esc(srcNote)}</span> ` : ''}${!srcAuto ? '<span>Esta fuente está configurada como «tal cual»: sólo se traduce si pulsas el botón.</span>' : ''}</span>` : ''}
        ${view === 'raw' ? '' : `<button data-tb="raw" class="raw" title="Ver el texto japonés original">📜 ${view === 'mt' ? 'Ver original' : 'Raw'}</button>`}
        ${st.total && st.left < st.total && !st.running ? '<button data-tb="clear" class="sec" title="Volver al texto original y borrar lo guardado de este capítulo">Quitar traducción</button>' : ''}
        ${(st.running || st.lazy) && st.left ? '<button data-tb="stop" class="sec" title="Dejar de traducir (lo ya traducido se queda)">⏸ Detener</button>' : ''}
        <button data-tb="go" ${st.running || (doneAll && view !== 'raw') ? 'disabled' : ''}>${doneAll ? (view === 'raw' ? 'Ver traducción' : '✓ Traducido') : st.running ? 'Traduciendo…'
          : S.trMode === 'scroll' && !st.lazy ? (st.left < st.total ? '▶ Seguir traduciendo al leer' : '▶ Traducir al ir leyendo')
          : (st.left < st.total ? 'Traducir el resto' : 'Traducir capítulo')}</button>`;
    }
    bar.addEventListener('change', (e) => {
      const t = e.target.dataset.tb; if (!t) return;
      if (t === 'mode') { S.trMode = e.target.value; save(); cleared = false; applyMode(); return; }
      if (t === 'provider') {
        S.provider = e.target.value; save(); cleared = false;
        if (!hasKey(S.provider)) status('Ese motor necesita una clave: ponla en ⚙ Ajustes → Traducción.', true);
        retranslate(true); return;
      }
      if (t === 'lang') { S.lang = e.target.value; save(); GM_setValue('trNow', location.pathname); location.reload(); }
    });
    function clearTranslation() {
      cleared = true;
      if (view === 'source' && srcTC && lastSrc) {
        srcTC.kill();
        if (lastSrc.ck) GM_deleteValue(lastSrc.ck);
        $$('[data-tr]', lastSrc.box).forEach((b) => { const so = b.querySelector('.so'); if (so) b.innerHTML = so.innerHTML; delete b.dataset.tr; b.classList.remove('pending'); });
        srcTitleTr = ''; applyTitle();
        setupSourceTranslator(lastSrc.box, lastSrc.hit, lastSrc.sl, lastSrc.token);   // queda listo para volver a traducir
      } else if (mtTC) {
        mtTC.kill();
        GM_deleteValue(cacheKey());
        resetTr();
        newMT();
      }
      applyMode();
    }
    bar.addEventListener('click', (e) => {
      if (e.target.closest('[data-tb="clear"]')) { clearTranslation(); return; }
      if (e.target.closest('[data-tb="raw"]')) { setView('raw'); return; }
      if (e.target.closest('[data-tb="back"]')) { setView(srcHit && prevView === 'source' ? 'source' : 'mt'); return; }
      if (e.target.closest('[data-tb="stop"]')) { arm(false); activeTC()?.pause(); return; }
      if (!e.target.closest('[data-tb="go"]')) return;
      if (view === 'raw') setView('mt');   // traducir el raw: se muestra su traducción, el selector sigue en «Raw»
      const tc = activeTC(); if (!tc) return;
      cleared = false;
      if (S.mode === 'orig' && view === 'mt') { S.mode = 'tr'; save(); applyView(); }
      if (S.trMode !== 'manual') arm(true);
      if (S.trMode === 'scroll' && !tc.lazyActive()) startLazy(tc); else tc.all();
    });
    function retranslate(changed) {
      if (changed) { newMT(); resetTr(); fill(new Array(lines.length).fill(null)); }
      if (srcHit && changed) { showSource(srcHit).catch((e) => status('No se pudo leer tu fuente: ' + e.message, true)); return; }
      applyMode();
    }
    // ---------- Fuentes propias ----------
    // Sólo se lee el archivo elegido; todo vive en memoria mientras estés en esta página.
    let srcHit = null, cands = [], loadToken = 0;
    const banner = $('.wct-src-banner', root);
    let prevView = 'mt';
    function setView(v) {
      if (v !== 'raw' && view !== 'raw') prevView = view;
      if (v !== 'raw') prevView = v;
      view = v;
      root.classList.toggle('view-source', v === 'source');
      root.classList.toggle('view-raw', v === 'raw');
      const pickSel = $('.wct-src-pick', banner);
      if (pickSel) pickSel.value = v === 'raw' || v === 'mt' ? 'raw' : String(Math.max(0, cands.indexOf(srcHit)));
      $$('button[data-v]', banner).forEach((b) => b.classList.toggle('on', b.dataset.v === (v === 'mt' ? 'raw' : v)));
      applyTitle();
      applyMode();
    }
    const candLabel = (c) => `${c.manual ? '📌 ' : ''}${c.src ? c.src.name : 'Archivo suelto'} — ${c.doc.label || c.doc.path.split('/').pop()}${c.doc.multiArc != null ? ' (compilación)' : ''}`;
    let partInfo = null;
    const getPart = async () => {
      if (partInfo) return partInfo;
      const p0 = parseTitle(d.subtitle);
      const eplist = p0 && p0.kind !== 'ch' ? await getEpList(d.num).catch(() => null) : null;
      return (partInfo = episodePart(d.subtitle, d.num, eplist));
    };
    function drawBanner(note) {
      banner.hidden = false;
      // El raw (japonés original de syosetu) es una opción más, como otra fuente
      const sel = cands.length
        ? `<select class="wct-src-pick" title="Elegir fuente">${cands.map((c, i) => `<option value="${i}" ${view === 'source' && c === srcHit ? 'selected' : ''}>${esc(candLabel(c))}</option>`).join('')}<option value="raw" ${view !== 'source' ? 'selected' : ''}>📜 Raw — japonés original (syosetu)</option></select>`
        : (note ? '' : '<span>No encontré este capítulo en tus fuentes.</span>');
      const orig = srcHit && view === 'source' ? originalPage(srcHit.src, srcHit.doc) : '';
      banner.innerHTML = `<span>📚</span>${sel}<span class="sp"></span>
        ${orig ? `<a class="wct-src-orig" href="${esc(orig)}" target="_blank" rel="noopener" title="Abrir este capítulo en el sitio de la traducción">↗ Leer en su sitio</a>` : ''}
        ${srcHit || cands.length ? '<button data-v="source">Mi fuente</button>' : ''}<button data-v="raw">Raw</button>
        <button data-find="1" title="Buscar el archivo a mano">🔍 Buscar archivo</button>
        ${note ? `<div class="wct-src-note">${note}</div>` : ''}`;
      $$('button[data-v]', banner).forEach((b) => b.classList.toggle('on', b.dataset.v === (view === 'mt' ? 'raw' : view)));
    }
    async function showSource(hit, force) {
      const token = ++loadToken;
      const box = $('.wct-source-view', root);
      box.innerHTML = '<p style="opacity:.6">Cargando tu fuente…</p>';
      const part = await getPart();
      const { html, title } = await readDoc(hit.src, hit.doc, part && hit.section ? { ...part, section: hit.section } : part);
      if (token !== loadToken) return;               // se eligió otra mientras cargaba
      box.innerHTML = html;
      srcTitle = title; srcTitleTr = '';
      const declared = (hit.src && hit.src.lang) || hit.lang || 'en';
      const base = (x) => (x || '').split('-')[0].toLowerCase();
      // Se comprueba el idioma real del texto: manda el texto, no la etiqueta
      const detected = detectLang(box.textContent);
      const sl = detected && base(detected) !== base(declared) ? detected : declared;
      srcAuto = (hit.src ? hit.src.policy : 'translate') !== 'asis';   // "tal cual" = no traducir solo; el botón sigue
      const needTr = base(sl) !== base(S.lang);
      barMsg = needTr ? '' : `Tu fuente está en ${uiLang(sl)}, igual que tu idioma de lectura: no hace falta traducir.`;
      srcNote = detected && base(detected) !== base(declared) ? `La fuente está marcada como ${uiLang(declared)}, pero el texto parece ${uiLang(detected)}.` : '';
      $('.wct-credits.src', root).innerHTML = `Traducción: <b>${esc(hit.src ? hit.src.name : 'archivo suelto')}</b> (${esc(uiLang(sl))})${needTr ? ` → ${esc(uiLang(S.lang))} con ${esc(providerLabel[S.provider] || S.provider)}${srcAuto ? '' : ' (sólo si pulsas)'}` : ''}<br><span class="file">${esc(hit.doc.path)}</span>${originalPage(hit.src, hit.doc) ? ` · <a href="${esc(originalPage(hit.src, hit.doc))}" target="_blank" rel="noopener">ver en el sitio</a>` : ''}`;
      // Recuadro al final del capítulo: invita a leer/apoyar en el sitio original
      const orig = originalPage(hit.src, hit.doc);
      let host = ''; try { host = orig ? new URL(orig).hostname.replace(/^www\./, '') : ''; } catch { /* sin sitio */ }
      $('.wct-src-support', root).innerHTML = orig
        ? `<span>Esta traducción es de</span> <b>${esc(host)}</b>. <span>Si te gusta, visita y apoya su sitio:</span> <a href="${esc(orig)}" target="_blank" rel="noopener">↗ Leer este capítulo en su sitio</a>`
        : '';
      if (view === 'source') applyTitle();
      if (needTr) setupSourceTranslator(box, hit, sl, token);
      else { if (srcTC) srcTC.kill(); srcTC = null; }
      if (view === 'source') applyMode();
    }
    function setupSourceTranslator(box, hit, sl, token) {
      const blocks = $$('p, li, h1, h2, h3, h4, h5, h6, blockquote, figcaption', box)
        .filter((b) => {
          if (b.querySelector('p, li, blockquote, h1, h2, h3, h4, h5, h6, img')) return false;
          const t = b.textContent.replace(/https?:\/\/\S+/g, '').replace(/\bsource url\s*:?/i, '');
          return /\p{L}{2}/u.test(t); // sin letras (separadores, URLs) no se traduce
        });
      const texts = blocks.map((b) => b.textContent.replace(/\s+/g, ' ').trim());
      const all = [srcTitle || '', ...texts];          // [0] = título (puede ir vacío)
      const ck = hit.doc.file || !S.keepTr ? null : `src:v2:${hit.doc.id}:${hit.doc.ver || ''}:${S.lang}:${S.provider}:${hash(S.glossary)}`;
      srcEls = blocks.map((b, k) => [k + 1, b]);
      lastSrc = { box, hit, sl, token, ck };
      if (srcTC) srcTC.kill();
      srcTC = makeTranslator({
        items: all, cacheKey: ck, sl,
        apply: (i, tr) => {
          if (token !== loadToken) return;
          if (i === 0) { srcTitleTr = tr; if (view === 'source') applyTitle(); return; }
          const b = blocks[i - 1];
          if (!b.dataset.tr) { b.dataset.tr = '1'; b.innerHTML = `<span class="st"></span><span class="so">${b.innerHTML}</span>`; }
          b.firstChild.textContent = tr;
        },
        mark: (i, on) => { if (i > 0 && blocks[i - 1]) blocks[i - 1].classList.toggle('pending', on); },
        onState: (st) => { if (view === 'source') drawBar(st); },
      });
    }
    /** Intenta mostrar el candidato i; si falla, sigue con los demás. */
    async function useCandidate(i, remember) {
      const order = [i, ...cands.map((_, k) => k).filter((k) => k !== i)];
      const fails = [];
      for (const k of order) {
        srcHit = cands[k];
        drawBanner(); setView('source');
        try {
          await showSource(srcHit);
          if (remember && k === i && srcHit.doc && !srcHit.doc.file) GM_setValue(pickKey(d.num), srcHit.doc.id);
          else if (GM_getValue(pickKey(d.num), null) === 'raw') GM_deleteValue(pickKey(d.num));
          return true;
        } catch (e) {
          console.warn('[WCT] fuente falló', srcHit.doc.path, e);
          if (e.sections && e.sections.length && srcHit.manual) {
            // Compilación vinculada a mano: que el usuario elija la sección
            drawBanner(`Este archivo tiene varias secciones. ¿Cuál corresponde a este episodio?
              <select class="wct-sec-pick"><option value="">— elegir —</option>${e.sections.map((x) => `<option value="${esc(x.id)}">${esc(x.label + ': ' + x.title)}</option>`).join('')}</select>`);
            setView('mt'); return false;
          }
          if (e instanceof NeedPermission) {
            drawBanner(`🔒 Para leer «${esc(srcHit.src.name)}» hay que volver a permitir el acceso. <button data-perm="${k}">Permitir acceso</button>`);
            setView('mt'); return false;
          }
          fails.push({ name: srcHit.src ? srcHit.src.name : 'archivo', file: srcHit.doc.path.split('/').pop(), msg: e.message, notFound: !!e.sections });
        }
      }
      srcHit = null; setView('mt');
      if (fails.length && fails.every((f) => f.notFound)) {
        drawBanner(`Revisé ${fails.length} compilación(es) (${esc(fails.map((f) => f.file).join(', '))}) y ninguna trae este episodio. Si sabes cuál es, usa 🔍 Buscar archivo.`);
      } else {
        const f = fails.find((x) => !x.notFound) || fails[0] || {};
        drawBanner(`⚠ No se pudo leer «${esc(f.file || '')}» (${esc(f.msg || '')}). Si moviste o cambiaste archivos, usa ⟳ en Ajustes → Fuentes propias.`);
      }
      return false;
    }

    // ---- Buscador manual de archivos ----
    const finder = document.createElement('div');
    finder.className = 'wct-modal wct-finder';
    root.appendChild(finder);
    function suggestQuery() {
      const p = pt;
      if (!p) return '';
      if (p.kind === 'ch') return `arc ${p.arc} chapter ${p.num}`;
      if (p.kind === 'inter') return `arc ${p.arc} interlude`;
      if (p.kind === 'finale') return `arc ${p.arc} curtain`;
      if (p.kind === 'prologue') return 'prologue';
      if (p.kind === 'extra') return `arc ${p.arc} appendix`;
      return p.inner || '';
    }
    function openFinder() {
      const hasLink = !!GM_getValue(linkKey(d.num), null);
      finder.innerHTML = `<div class="wct-panel">
        <h2>Buscar archivo</h2>
        <div class="hint">Busca por palabras del nombre o la carpeta (ej.: <code>arc 5 chapter 14</code>, <code>interlude</code>, <code>priscilla</code>). Sólo se busca en nombres: no se abre ningún archivo hasta que eliges uno.</div>
        <input class="wct-find-q" placeholder="Buscar…" value="${esc(suggestQuery())}">
        <div class="wct-find-res"></div>
        <div class="row">
          ${hasLink ? '<button class="wct-btn" data-fa="unlink">Quitar vínculo manual</button>' : ''}
          <button class="wct-btn" data-fa="file">Abrir un archivo del equipo…</button>
          <button class="wct-btn" data-fa="close">Cerrar</button>
        </div></div>`;
      finder.classList.add('open');
      const q = $('.wct-find-q', finder), res = $('.wct-find-res', finder);
      let timer, found = [];
      const doSearch = async () => {
        const v = q.value.trim();
        if (!v) { res.innerHTML = ''; return; }
        found = await searchDocs(v);
        res.innerHTML = found.length
          ? found.map((c, i) => `<div class="wct-find-item" data-i="${i}"><b>${esc(c.doc.label || c.doc.path.split('/').pop())}${c.doc.multiArc != null ? ' (compilación)' : ''}</b><small>${esc(c.src.name)} · ${esc(c.doc.path)}</small></div>`).join('')
          : '<div class="hint">Sin resultados.</div>';
      };
      q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(doSearch, 200); });
      q.focus(); doSearch();
      finder.onclick = async (e) => {
        if (e.target === finder) { finder.classList.remove('open'); return; }
        const it = e.target.closest('.wct-find-item');
        if (it) {
          const c = found[+it.dataset.i];
          GM_setValue(linkKey(d.num), { id: c.doc.id, section: '' });   // vínculo manual para este episodio
          cands = [{ ...c, manual: true, section: '' }, ...cands.filter((x) => x.doc.id !== c.doc.id && !x.manual)];
          finder.classList.remove('open');
          useCandidate(0, false);
          return;
        }
        const fa = e.target.closest('[data-fa]'); if (!fa) return;
        if (fa.dataset.fa === 'close') finder.classList.remove('open');
        if (fa.dataset.fa === 'unlink') {
          GM_deleteValue(linkKey(d.num)); finder.classList.remove('open');
          cands = cands.filter((x) => !x.manual);
          if (cands.length) useCandidate(0, false); else { srcHit = null; drawBanner(); setView('mt'); }
        }
        if (fa.dataset.fa === 'file') {
          const inp = document.createElement('input');
          inp.type = 'file'; inp.accept = '.md,.markdown,.txt,.html,.htm,.xhtml,.pdf,.epub';
          inp.onchange = () => {
            const f = inp.files && inp.files[0]; if (!f) return;
            const lang = prompt(tr('¿En qué idioma está este archivo? (código: en, es, ja…)'), 'en') || 'en';
            // Archivo suelto: sólo para esta visita, no se guarda
            const c = { src: null, lang, doc: { id: 'file|' + f.name, path: f.name, fmt: fmtOf(f.name), file: f } };
            cands = [c, ...cands.filter((x) => !x.doc.file)];
            finder.classList.remove('open');
            useCandidate(0, false);
          };
          inp.click();
        }
      };
    }

    banner.addEventListener('change', (e) => {
      if (e.target.classList.contains('wct-src-pick')) {
        if (e.target.value === 'raw') { GM_setValue(pickKey(d.num), 'raw'); setView('raw'); }
        else useCandidate(+e.target.value, true);
      }
      if (e.target.classList.contains('wct-sec-pick') && e.target.value && srcHit) {
        srcHit.section = e.target.value;
        GM_setValue(linkKey(d.num), { id: srcHit.doc.id, section: srcHit.section });
        useCandidate(cands.indexOf(srcHit), false);
      }
    });
    banner.addEventListener('click', async (e) => {
      const v = e.target.closest('button[data-v]');
      if (v) {
        // Recordar el raw para este capítulo (o dejar de recordarlo)
        if (v.dataset.v === 'raw') GM_setValue(pickKey(d.num), 'raw');
        else if (GM_getValue(pickKey(d.num), null) === 'raw') GM_deleteValue(pickKey(d.num));
        if (v.dataset.v === 'source' && !srcHit && cands.length) useCandidate(0, false);
        else setView(v.dataset.v);
      }
      if (e.target.closest('[data-find]')) openFinder();
      const perm = e.target.closest('[data-perm]');
      if (perm) {
        const c = cands[+perm.dataset.perm];
        try { await ensurePermission(await DB.getHandle(c.src.id), true); useCandidate(+perm.dataset.perm, false); }
        catch (err) { status('Permiso denegado: ' + err.message, true); }
      }
    });

    onRetranslate = (changed) => retranslate(changed);
    if (pt && pt.arc && S.mode !== 'orig') ensureArcTranslations([pt.arc], root);
    newMT();                                   // muestra lo ya traducido antes (caché) sin traducir nada nuevo
    // Si se cambió el idioma desde la barra, traducir este capítulo al recargar
    const once = GM_getValue('trNow', '') === location.pathname;
    if (once) GM_deleteValue('trNow');
    const kick = () => { if (once && S.trMode !== 'manual') arm(true); applyMode(); if (once) activeTC()?.all(); };
    if (activeSources().length) {
      status('Buscando en tus fuentes…');
      drawBar();
      findCandidates(d.subtitle, d.num).then(async (found) => {
        status('');
        cands = found;
        if (!cands.length) { drawBanner(); kick(); return; }
        if (GM_getValue(pickKey(d.num), null) === 'raw') {   // eligió el raw: no se abre la fuente
          const hasTr = mtTC && mtTC.left() < lines.filter((l) => l && l.trim()).length;
          drawBanner(); setView(hasTr ? 'mt' : 'raw'); return;
        }
        await useCandidate(0, false);
        if (once) activeTC()?.all();
      }).catch((e) => { console.error('[WCT]', e); status(''); drawBanner(); kick(); });
    } else { kick(); status(''); }
  }

  /* =========================================================
   *  PÁGINA DE ÍNDICE
   * ---------------------------------------------------------
   *  renderIndex() reconstruye la portada de la novela:
   *    extractIndex(doc) .. títulos de sección/arco (type 'ch') y episodios
   *                         ('ep': { title, href, n, date, edited });
   *                         respaldo genérico por enlaces si falla.
   *    drawList() ......... pinta el índice: encabezados de sección, lista
   *                         de episodios, marcas de leído y portadas.
   *    trSrc/translateIndex traducen título, resumen, arcos y títulos de
   *                         episodio con caché GM idx:… (por líneas).
   *    rememberArcs() ..... guarda los nombres japoneses de arco vistos.
   *    markAvailable() .... añade 📚 a los episodios presentes en fuentes
   *                         activas (por clave o por rango de compilación)
   *                         y avisa de fuentes sin índice.
   *    Reindexado en segundo plano de fuentes web con más de 1 día.
   *    Navegación por arcos: showArc(n) / showAll() con el hash #arc=N:
   *    getFullIndex() trae todas las páginas y arcGroups() reparte los
   *    episodios; la portada de cada arco se fija con un prompt (archivo,
   *    URL, automática o ninguna).
   *    drawAnime() ........ tarjetas «¿Viste el anime?» (ANIME_BY_NOVEL).
   *    Botones: ocultar títulos, «Cargar los N índices» (descarga todas las
   *    páginas), «Traducir»; resumen expandible; paginador original.
   *    Al final arranca la traducción automática si S.autoTranslate.
   * ========================================================= */
  function extractIndex(doc) {
    const items = [];
    for (const el of $$('.p-eplist__chapter-title, .chapter_title, a.p-eplist__subtitle, dd.subtitle > a', doc)) {
      if (el.tagName === 'A') {
        const box = el.closest('.p-eplist__sublist, dl.novel_sublist2');
        const upd = box && $('.p-eplist__update, .long_update', box);
        const date = upd ? (upd.textContent.match(/\d{4}\/\d{2}\/\d{2}(?: \d{2}:\d{2})?/) || [''])[0] : '';
        const href = el.getAttribute('href');
        const n = (href.match(/\/(\d+)\/?$/) || [])[1];
        items.push({ type: 'ep', title: el.textContent.trim(), href, n, date, edited: !!(upd && /改/.test(upd.textContent)) });
      } else items.push({ type: 'ch', title: el.textContent.trim() });
    }
    if (!items.length) { // respaldo genérico
      for (const a of $$('a[href]', doc)) {
        const h = a.getAttribute('href'); const m = h.match(new RegExp(`^/${ncode}/(\\d+)/?$`, 'i'));
        if (m && a.textContent.trim()) items.push({ type: 'ep', title: a.textContent.trim(), href: h, n: m[1], date: '' });
      }
    }
    return items;
  }
  function totalPages(doc) {
    let max = 1;
    for (const a of $$('a[href*="?p="]', doc)) { const m = a.getAttribute('href').match(/[?&]p=(\d+)/); if (m) max = Math.max(max, +m[1]); }
    return max;
  }

  function renderIndex() {
    const title = txt($('.p-novel__title')) || txt($('.novel_title')) || document.title;
    const author = (txt($('.p-novel__author')) || txt($('.novel_writername'))).replace(/^作者[：:]\s*/, '');
    const exEl = $('#novel_ex') || $('.p-novel__summary');
    let summary = [];
    if (exEl) {
      const c = exEl.cloneNode(true);
      $$('.c-readmore, .p-novel__summary-toggle, button, script', c).forEach((x) => x.remove());
      c.innerHTML = c.innerHTML.replace(/<br\s*\/?>/gi, '\n');
      summary = c.textContent.replace(/>>\s*続きを読む|続きを読む/g, '').split('\n').map((s) => s.trim()).filter(Boolean);
    }
    const curPage = +(new URLSearchParams(location.search).get('p') || 1);
    const pages = totalPages(document);
    let items = extractIndex(document);
    const lastRead = GM_getValue('last:' + ncode, 0);

    shell(`
      <div class="wct-wrap">
        <header class="wct-hero">
          ${BOOK_SVG.replace('width="38" height="34"', 'width="96" height="86"')}
          <h1 class="wct-tr-title" data-k="title"><span class="t">${esc(title)}</span></h1>
          <p class="wct-sub">por ${esc(author)}</p>
          <div class="wct-orig">${esc(title)}</div>
          <button class="wct-switch" data-act="theme" title="Cambiar tema"><span class="star">✶</span><span class="knob"></span></button>
          ${lastRead ? `<p class="wct-continue">Continuar leyendo: <a href="/${ncode}/${lastRead}/">Episodio ${lastRead} ›</a></p>` : ''}
        </header>
        ${summary.length ? `<div class="wct-summary collapsed">${summary.map((s, i) => `<p data-k="sum${i}"><span class="t">${esc(s)}</span></p>`).join('')}</div>
        <button class="wct-more">Leer más ▾</button>` : ''}
        ${AD_SLOT('top')}
        <hr class="wct-rule">
        <section class="wct-anime" hidden></section>
        <div class="wct-toolbar">
          <span class="wct-mini-switch ${S.hideTitles ? 'on' : ''}" data-x="hide"><i></i> Ocultar títulos (anti-spoilers)</span>
          ${pages > 1 ? `<button class="wct-btn" data-x="all">Cargar los ${pages} índices</button>` : ''}
          <button class="wct-btn" data-x="tr">Traducir</button>
        </div>
        <nav class="wct-arcnav"></nav>
        <div class="wct-arc-head" hidden></div>
        <div class="wct-chapters"></div>
        <div class="wct-pager"></div>
        ${AD_SLOT('mid')}
        ${AD_SLOT('end')}
      </div>`, title);
    document.title = title;
    placeAds();
    buildSidebar(items.filter((i) => i.n).map((i) => i.n));

    const listEl = $('.wct-chapters', root);
    const pagerEl = $('.wct-pager', root);
    const pageItems = items;
    let arcView = 0;

    // Texto que realmente hay que traducir de cada elemento (null = nada)
    function trSrc(it) {
      const p = it.p !== undefined ? it.p : (it.p = parseTitle(it.title));
      if (!p) return it.title;
      if (p.kind === 'arc' && p.arc > 0) return null; // los arcos se nombran aparte // nombre de arco conocido
      return p.inner || null;
    }
    function rememberArcs(list) {
      const map = arcJaMap(); let changed = false;
      for (const it of list) if (it.type === 'ch') {
        const p = it.p !== undefined ? it.p : (it.p = parseTitle(it.title));
        if (p && p.kind === 'arc' && p.arc > 0 && map[p.arc] !== p.inner) { map[p.arc] = p.inner; changed = true; }
      }
      if (changed) GM_setValue('arcja:' + ncode, map);
    }
    function drawList(list) {
      rememberArcs(list);
      let html = '', open = false;
      const close = () => { if (open) { html += '</ul>'; open = false; } };
      for (const it of list) {
        const src = trSrc(it), p = it.p;
        if (it.type === 'ch') {
          close();
          const head = p ? (p.kind === 'arc' && p.arc > 0 && !arcView
            ? `<a class="wct-arc-num wct-arc-link" href="#arc=${p.arc}" title="Ver todo el arco">${esc(prefixLabel(p))}</a>`
            : `<span class="wct-arc-num">${esc(prefixLabel(p))}</span>`) : '';
          const name = p && p.kind === 'arc' && p.arc > 0
            ? arcNameHTML(p.arc, p.inner)
            : `<span class="wct-arc-name" data-k="${esc('h:' + src)}"><span class="t">${esc(src)}</span></span>`;
          html += `<h2 class="wct-section-title" id="arc-${p && p.arc ? p.arc : ''}">${head}${name}<small>${esc(it.title)}</small></h2>`;
          if (p && p.kind === 'arc' && p.arc > 0) html += `<div class="wct-arc-img" data-arcimg="${p.arc}" hidden></div>`;
        } else {
          if (!open) { html += '<ul class="wct-list">'; open = true; }
          const lbl = p ? prefixLabel(p) : `${L().ep} ${it.n}`;
          const t = src ? `<span class="wct-ep-title" data-k="${esc('e:' + src)}"><span class="t">${esc(src)}</span></span>` : '';
          html += `<li data-n="${esc(it.n)}" data-t="${esc(it.title)}" class="${+it.n === +lastRead ? 'last-read' : ''}"><a href="${esc(it.href)}" title="${esc(it.title)} (#${esc(it.n)})">${esc(lbl)}${t ? ' – ' + t : ''}</a>${it.date ? `<span class="d">${esc(it.date)}${it.edited ? ' (edit.)' : ''}</span>` : ''}</li>`;
        }
      }
      close();
      listEl.innerHTML = html;
      fillArcImages(listEl);
    }
    function drawPager(all) {
      if (all || pages <= 1) { pagerEl.innerHTML = ''; return; }
      let h = '';
      for (let p = 1; p <= pages; p++) h += p === curPage ? `<span class="cur">${p}</span>` : `<a href="/${ncode}/?p=${p}">${p}</a>`;
      pagerEl.innerHTML = h;
    }
    drawList(items); drawPager(false);

    // Marca con 📚 los episodios que existen en tus fuentes
    async function markAvailable() {
      if (!activeSources().length) return;
      // Aviso si alguna fuente activa quedó sin índice (p. ej. tras actualizar el script)
      try {
        const empty = [];
        for (const src of activeSources().filter((x) => x.type !== 'template')) if (!(await DB.countOf(src.id))) empty.push(src.name);
        if (empty.length && !$('.wct-src-warn', root)) {
          $('.wct-toolbar', root).insertAdjacentHTML('afterend', `<div class="wct-src-banner wct-src-warn"><span>⚠ ${empty.length > 1 ? 'Las fuentes' : 'La fuente'} <b>${esc(empty.join(', '))}</b> no tiene archivos indexados (al actualizar el script el índice se reinicia). Abre ⚙ Ajustes → Fuentes propias y pulsa ⟳.</span><span class="sp"></span><button data-act="settings">Abrir ajustes</button></div>`);
        }
      } catch (e) { console.warn('[WCT]', e); }
      try {
        const avail = await availableKeys();
        const ranges = await availableRanges();
        if (!avail.size && !ranges.length) return;
        let eplist = null;
        if (items.some((i) => i.type === 'ep' && /幕間|終幕/.test(i.title))) {
          eplist = await getEpList(Math.max(0, ...items.filter((i) => i.n).map((i) => +i.n)));
        }
        for (const li of $$('li[data-n]', listEl)) {
          const ks = episodeKey(li.dataset.t, +li.dataset.n, eplist);
          let names = ks && avail.get(ks);
          const q = parseTitle(li.dataset.t);
          if (!names && q && q.kind === 'ch') {
            const x = parseInt(halfWidth(q.num), 10);
            const rs = ranges.filter((r) => r.arc === q.arc && x >= r.from && x <= r.to);
            if (rs.length) names = rs.map((r) => r.name + ' (compilación)');
          }
          if (names && !li.querySelector('.wct-src-badge')) li.querySelector('a').insertAdjacentHTML('afterend', `<span class="wct-src-badge" title="En tus fuentes: ${esc(names.join(', '))}">📚</span>`);
        }
      } catch (e) { console.warn('[WCT] marcas de fuentes', e); }
    }
    markAvailable();
    // Fuentes web: reindexar en segundo plano si el índice tiene más de un día (capítulos nuevos)
    (async () => {
      const stale = activeSources().filter((x) => (['catalog', 'webindex', 'github', 'http'].includes(x.type) || (x.type === 'covers' && x.cfg.url)) && Date.now() - (x.scannedAt || 0) > 864e5);
      for (const src of stale) {
        try {
          await scanSource(src);
          S.sources = sources().map((x) => (x.id === src.id ? { ...x, scannedAt: Date.now() } : x)); save();
          $$('.wct-src-badge', root).forEach((b) => b.remove()); markAvailable();
        } catch (e) { console.warn('[WCT] no se pudo actualizar', src.name, e.message); }
      }
    })();

    // --- Traducción del índice (caché por línea) ---
    const cacheName = () => `idx:${ncode}:${S.provider}:${S.lang}:${hash(S.glossary)}`;
    function applyCached(map) {
      for (const el of $$('[data-k]', root)) {
        const src = el.dataset.k === 'title' ? title : el.dataset.k.startsWith('sum') ? summary[+el.dataset.k.slice(3)] : el.dataset.k.slice(2);
        const tr = map[hash(src)];
        if (tr) $('.t', el).textContent = tr;
      }
    }
    function restoreOrig() {
      for (const el of $$('[data-k]', root)) {
        const src = el.dataset.k === 'title' ? title : el.dataset.k.startsWith('sum') ? summary[+el.dataset.k.slice(3)] : el.dataset.k.slice(2);
        $('.t', el).textContent = src;
      }
    }
    async function translateIndex(force) {
      if (S.mode === 'orig') { restoreOrig(); return; }
      const map = force ? {} : GM_getValue(cacheName(), {});
      ensureArcTranslations(items.filter((i) => i.type === 'ch' && i.p && i.p.kind === 'arc').map((i) => i.p.arc), root);
      const srcs = [title, ...summary, ...items.map(trSrc)];
      const missing = [...new Set(srcs)].filter((s) => s && !map[hash(s)]);
      applyCached(map);
      if (!missing.length) return;
      const { result, errors } = await translateLines(missing, (idx, res) => {
        idx.forEach((i) => { if (res[i]) map[hash(missing[i])] = res[i]; });
        applyCached(map);
      }, (d, t) => status(d < t ? `Traduciendo índice… ${d}/${t}` : ''));
      GM_setValue(cacheName(), map);
      if (errors.length) status('Algunos bloques fallaron: ' + errors[0], true);
    }
    onRetranslate = (changed) => { if (changed) restoreOrig(); translateIndex(changed); };

    // ---- Páginas por arco: /ncode/#arc=N ----
    const navEl = $('.wct-arcnav', root), headEl = $('.wct-arc-head', root);
    const arcLabel = (n) => `${L().arc} ${n}`;
    function drawArcNav(groups) {
      let nums;
      if (groups) nums = groups.map((g) => g.arc);
      else {   // sin índice completo todavía: lo guardado + arcos vistos + tabla conocida de la novela
        const c = GM_getValue('fullidx:' + ncode, null);
        const set = new Set([...(c ? arcGroups(c.items).map((g) => g.arc) : []), ...Object.keys(arcJaMap()), ...Object.keys(ARCS())].map(Number).filter((n) => n > 0));
        nums = [...set].sort((a, b) => a - b);
      }
      if (!nums.length) { navEl.innerHTML = ''; return; }
      navEl.innerHTML = `<span class="lbl">Arcos:</span>${nums.map((n) => `<a href="#arc=${n}" class="${n === arcView ? 'on' : ''}" title="${esc(arcEn(n) || arcJa(n) || '')}">${n}</a>`).join('')}`;
    }
    async function showArc(n) {
      arcView = n; drawAnime();
      status('Cargando índice…');
      let full;
      try { full = await getFullIndex({ have: pageItems.filter((i) => i.n).map((i) => i.n), onProgress: (d, t) => status(`Cargando índice… ${d}/${t}`) }); }
      catch (e) { status('No se pudo cargar el índice: ' + e.message, true); return; }
      if (arcView !== n) return;   // se cambió de arco mientras cargaba
      status('');
      const groups = arcGroups(full);
      rememberArcs(full);
      drawArcNav(groups);
      const i = groups.findIndex((g) => g.arc === n), g = groups[i];
      if (!g) { headEl.hidden = false; headEl.innerHTML = `<p>${esc(arcLabel(n))}: este arco aún no aparece en el índice.</p>`; listEl.innerHTML = ''; drawPager(true); return; }
      const prev = groups[i - 1], next = groups[i + 1];
      headEl.hidden = false;
      headEl.innerHTML = `<div class="nav">${prev ? `<a href="#arc=${prev.arc}">‹ ${esc(arcLabel(prev.arc))}</a>` : '<span></span>'}<a href="#">Índice completo</a>${next ? `<a href="#arc=${next.arc}">${esc(arcLabel(next.arc))} ›</a>` : '<span></span>'}</div>
        <p class="info"><span>${g.count} episodios</span> · #${g.first}–#${g.last}${g.from ? ` · ${esc(g.from.slice(0, 10))} – ${esc(g.to.slice(0, 10))}` : ''}</p>
        <p class="imgctl"><button class="wct-btn" data-arcimg-set="${n}">🖼 Imagen del arco…</button></p>`;
      items = g.items;
      drawList(items); drawPager(true);
      $$('.wct-src-badge', root).forEach((b) => b.remove()); markAvailable();
      if (S.autoTranslate) translateIndex(false); else applyCached(GM_getValue(cacheName(), {}));
      if (navEl.scrollIntoView) navEl.scrollIntoView({ block: 'start' });
    }
    // Elegir la imagen del arco: archivo, URL, de tus fuentes (automática) o ninguna
    headEl.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-arcimg-set]'); if (!b) return;
      const n = +b.dataset.arcimgSet;
      const map = GM_getValue(arcImgKey(), {});
      const pick = prompt(tr(`Imagen del ${L().arc} ${n}:\n\n1 = Elegir un archivo de tu equipo\n2 = Pegar una dirección (URL) de imagen\n3 = Automática (la que haya en tus fuentes)\n4 = Sin imagen`), '1');
      if (pick == null) return;
      if (pick.trim() === '1') {
        const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
        inp.onchange = async () => {
          const f = inp.files && inp.files[0]; if (!f) return;
          await DB.putContent([[`arcimg:${ncode}:${n}`, f]]);
          map[n] = { local: true, name: f.name }; GM_setValue(arcImgKey(), map); arcImgCache.delete(n); fillArcImages(root);
        };
        inp.click();
      } else if (pick.trim() === '2') {
        const url = (prompt(tr('Dirección de la imagen (https://…):'), (map[n] && map[n].url) || '') || '').trim();
        if (!/^https?:\/\//i.test(url)) return;
        map[n] = { url }; GM_setValue(arcImgKey(), map); arcImgCache.delete(n); fillArcImages(root);
      } else if (pick.trim() === '3') {
        delete map[n]; GM_setValue(arcImgKey(), map); arcImgCache.delete(n); fillArcImages(root);
        if (!(await arcImageURL(n))) alert(tr(`No encontré una imagen del ${L().arc} ${n} en tus fuentes. Nómbrala por ejemplo «arc${n}.jpg», «Arco ${n} portada.png» o «cover.jpg» dentro de la carpeta del arco, y pulsa ⟳ en la fuente.`));
      } else if (pick.trim() === '4') {
        map[n] = { hidden: true }; GM_setValue(arcImgKey(), map); arcImgCache.delete(n); fillArcImages(root);
      }
    });
    function showAll() {
      arcView = 0; headEl.hidden = true; headEl.innerHTML = '';
      items = pageItems; drawList(items); drawPager(false); drawArcNav(null);
      $$('.wct-src-badge', root).forEach((b) => b.remove()); markAvailable();
      if (S.autoTranslate) translateIndex(false); else applyCached(GM_getValue(cacheName(), {}));
    }
    const hashArc = () => +((location.hash.match(/^#arc=(\d+)/) || [])[1] || 0);
    window.addEventListener('hashchange', () => { const n = hashArc(); if (n) showArc(n); else if (arcView) showAll(); });
    // ---- «¿Viste el anime?»: tarjetas para seguir donde terminó cada temporada ----
    const animeEl = $('.wct-anime', root);
    function drawAnime() {
      const list = ANIME_BY_NOVEL[ncode];
      if (!list || arcView) { animeEl.hidden = true; return; }
      const full = (GM_getValue('fullidx:' + ncode, null) || {}).items || [];
      const epOf = (arc, ch) => { const it = full.find((i) => { if (i.type !== 'ep') return false; const p = parseTitle(i.title); return p && p.kind === 'ch' && p.arc === arc && halfWidth(String(p.num)) === ch; }); return it ? +it.n : null; };
      animeEl.hidden = false;
      animeEl.innerHTML = `<h2 class="wct-anime-title">¿Viste el anime?</h2>
        <p class="wct-anime-lede">Retoma la historia justo donde terminó tu temporada.</p>
        <div class="wct-seasons">${list.map((x) => {
          const ep = x.ch ? (epOf(x.arc, x.ch) || x.ep) : null;
          const href = ep ? `/${ncode}/${ep}/` : `#arc=${x.arc}`;
          const what = x.ch ? `${L().arc} ${x.arc}, ${L().ch} ${x.ch}` : `${L().arc} ${x.arc}`;
          return `<a class="wct-season" href="${href}" title="${esc(what)}"><span class="wct-season-img" data-arcimg="${x.arc}" hidden></span><span class="wct-season-num">${x.arc}</span>
            <span class="wct-season-label"><span class="after">Tras la temporada ${x.season}</span><span class="next">${esc(what)}</span></span></a>`;
        }).join('')}</div>`;
      fillArcImages(animeEl);
    }
    drawAnime();
    window.addEventListener('hashchange', drawAnime);

    drawArcNav(null);
    if (hashArc()) setTimeout(() => showArc(hashArc()), 0);
    else {   // en segundo plano: completar la lista de arcos (y dejar listo el índice para las páginas de arco)
      getFullIndex({ have: pageItems.filter((i) => i.n).map((i) => i.n) })
        .then((full) => { rememberArcs(full); if (!arcView) drawArcNav(arcGroups(full)); })
        .catch((e) => console.warn('[WCT] índice completo', e.message));
    }

    root.addEventListener('click', async (e) => {
      const more = e.target.closest('.wct-more');
      if (more) { const s = $('.wct-summary', root); s.classList.toggle('collapsed'); more.textContent = s.classList.contains('collapsed') ? 'Leer más ▾' : 'Leer menos ▴'; }
      const x = e.target.closest('[data-x]'); if (!x) return;
      if (x.dataset.x === 'hide') { S.hideTitles = !S.hideTitles; save(); x.classList.toggle('on', S.hideTitles); applyView(); }
      if (x.dataset.x === 'tr') translateIndex(false);
      if (x.dataset.x === 'all') {
        x.disabled = true;
        const all = [];
        let done = 0;
        const pageItems = await pool(Array.from({ length: pages }, (_, i) => i + 1), 3, async (p) => {
          if (p === curPage) return items;
          const r = await fetch(`/${ncode}/?p=${p}`, { credentials: 'include' });
          const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
          status(`Cargando índice… ${++done}/${pages - 1}`);
          return extractIndex(doc);
        });
        pageItems.forEach((arr) => all.push(...arr));
        // quitar encabezados de capítulo repetidos al cortar páginas
        items = all.filter((it, i) => !(it.type === 'ch' && all.slice(0, i).some((p) => p.type === 'ch' && p.title === it.title)));
        status(''); drawList(items); drawPager(true); x.remove(); markAvailable();
        translateIndex(false);
      }
    });

    if (S.autoTranslate) translateIndex(false);
  }

  /* =========================================================
   *  ARRANQUE
   * ---------------------------------------------------------
   *  Único punto de entrada: si la página es un capítulo se ejecuta
   *  renderChapter(); si es el índice, renderIndex(). Cualquier error
   *  síncrono de esos renderizadores se registra y se deshace el cambio
   *  de clases, retirando #wct-root para dejar la página de syosetu.
   * ========================================================= */
  try {
    if (isChapter) renderChapter(); else renderIndex();
  } catch (e) {
    console.error('[WCT] Error, restaurando página original', e);
    document.documentElement.classList.remove('wct-on');
    root.remove();
  }
})();
