# Documentación del código — Syosetu → Witch Cult Reader

Esta guía explica **qué hace cada apartado** de
[`syosetu-wct-reader.user.js`](syosetu-wct-reader.user.js) (versión 1.18.0).
El propio script lleva ahora comentarios de cabecera en cada sección; este
documento es la versión larga: responsabilidades, funciones clave, datos que
se guardan y recorridos completos.

*English version: [DOCUMENTATION.md](DOCUMENTATION.md).*

> Las líneas citadas (`[L94]`, etc.) son las de esta revisión del archivo.
> Si editas el script, vuelve a calcularlas: los enlaces llevan al inicio de
> cada sección, no a una línea exacta que deba mantenerse.

## Índice

1. [Visión general y recorrido de una página](#1-visión-general-y-recorrido-de-una-página)
2. [Mapa de secciones](#2-mapa-de-secciones)
3. [Configuración, estado y títulos japoneses](#3-configuración-estado-y-títulos-japoneses)
4. [Idioma de la interfaz](#4-idioma-de-la-interfaz)
5. [Utilidades y glosario](#5-utilidades-y-glosario)
6. [Motores de traducción](#6-motores-de-traducción)
7. [Fuentes propias](#7-fuentes-propias)
8. [Controlador de traducción por partes](#8-controlador-de-traducción-por-partes)
9. [Estilos](#9-estilos)
10. [Esqueleto común](#10-esqueleto-común)
11. [Panel de ajustes](#11-panel-de-ajustes)
12. [Página de capítulo](#12-página-de-capítulo)
13. [Página de índice](#13-página-de-índice)
14. [Arranque y errores](#14-arranque-y-errores)
15. [Persistencia: qué se guarda y dónde](#15-persistencia-qué-se-guarda-y-dónde)
16. [Recetas y trampas al modificar el script](#16-recetas-y-trampas-al-modificar-el-script)
17. [Comprobaciones antes de publicar](#17-comprobaciones-antes-de-publicar)

---

## 1. Visión general y recorrido de una página

El script es un **userscript de Tampermonkey** para `ncode.syosetu.com` y
`novel18.syosetu.com`. Se ejecuta al terminar de cargar el documento
(`@run-at document-end`), en una única IIFE con `'use strict'` y sin módulos,
build ni dependencias locales. Sustituye la página de syosetu por un lector
propio con estilo *Witch Cult Translations*, y añade traducción automática,
fuentes propias de traducción y utilidades de lectura.

Servicios externos que usa:

- `GM_getValue` / `GM_setValue` (Tampermonkey) para ajustes y cachés pequeñas.
- `IndexedDB` (base `wct-reader`, versión 3) para índices de fuentes, copias de
  archivos y permisos de carpetas.
- `GM_xmlhttpRequest` (`http()`) para saltar CORS en traducciones, escaneos de
  fuentes y descargas de EPUB/PDF/imágenes.
- PDF.js 3.11.174, cargado con `@require` (y su worker).
- Google Fonts vía `@import` en el CSS (Lora, Cormorant Garamond) y, tras
  activarlas, Open Sans, Atkinson Hyperlegible, Montserrat u OpenDyslexic.

### 1.1 Recorrido de una página

```
URL de syosetu
 ├─ /ncode/N   → isChapter → renderChapter()          [L3494]
 │     ├─ extractChapter() → lines + .wct-mt-view
 │     ├─ fuentes: findCandidates() → useCandidate() → showSource() → readDoc()
 │     ├─ MT: newMT()/makeTranslator() → translateLines() → motores
 │     └─ tres vistas: 'mt' (traducción) | 'source' (fuente) | 'raw' (japonés)
 └─ /ncode/    → isIndex   → renderIndex()            [L3991]
       ├─ extractIndex() → drawList()/drawPager()
       ├─ showArc() → getFullIndex() → arcGroups()
       ├─ translateIndex() → translateLines()
       └─ markAvailable() (📚 en episodios que están en tus fuentes)
```

Al cargar, se leen los ajustes y se registran los comandos del menú de
Tampermonkey. Después se **declaran** todas las funciones y constantes; en esa
fase no se pinta nada. El arranque real está al final:

1. `ESQUELETO COMÚN` valida la URL y que la página sea de verdad una novela,
   crea `#wct-root` y activa `.wct-on` en `<html>`.
2. `ARRANQUE` llama a `renderChapter()` o a `renderIndex()`.
3. Si el renderizador lanza un error síncrono, el `catch` final registra el
   error, quita `.wct-on` y elimina `#wct-root`: la página original de syosetu
   queda visible otra vez.

### 1.2 Conceptos que hay que distinguir

| Concepto | Valores | Dónde vive | Significado |
|---|---|---|---|
| `S.mode` | `tr`, `bi`, `orig` | ajustes (GM `settings`) | **Qué** se muestra: sólo traducción, bilingüe (traducción + japonés) o sólo japonés. |
| `S.trMode` | `manual`, `scroll`, `auto` | ajustes / barra del capítulo | **Cuándo** se traduce: al pulsar, por partes al leer, o todo de una vez. |
| `view` (capítulo) | `mt`, `source`, `raw` | variable local de `renderChapter()` | Vista activa: traducción automática, fuente propia o texto original japonés. |
| `S.provider` | `google`, `deepl`, `openai`, `anthropic`, `deepseek` | ajustes | Motor de traducción. |
| `S.lang` | código ISO (`es`, `en`, `pt`…) | ajustes | Idioma de lectura/destino de la traducción. |
| `S.uiLang` | `auto`, `en`, `es` | ajustes | Idioma de los textos de la interfaz (`tr()`), no del contenido. |
| `ncode` | p. ej. `n2267be` | constante de la página | Identificador de la novela en syosetu. |
| `root` | `#wct-root` | constante de la página | Contenedor de toda la interfaz del lector. |

`S.mode` y `S.trMode` son cosas distintas aunque los nombres se parezcan.
`S.mode === 'orig'` enseña el japonés y no traduce; `S.trMode` sólo decide
cuánto y cuándo se pide la traducción cuando ésta se muestra.

---

## 2. Mapa de secciones

| # | Sección (banner en el código) | Líneas | De qué se encarga |
|---|---|---|---|
| 0 | [Mapa del script](syosetu-wct-reader.user.js#L43) | 43–93 | Comentario de cabecera: recorrido, índice de secciones y convenciones. |
| 1 | [CONFIGURACIÓN](syosetu-wct-reader.user.js#L94) | 94–365 | Constantes, ajustes por defecto, estado `S`, arcos, etiquetas y títulos japoneses. |
| 2 | [INTERFACE LANGUAGE](syosetu-wct-reader.user.js#L366) | 366–606 | Traducción de los textos de la interfaz español → inglés. |
| 3 | [UTILIDADES](syosetu-wct-reader.user.js#L607) | 607–669 | `$`, `$$`, `esc`, `hash`, `http`, `pool`, `clearCache`… |
| 4 | [GLOSARIO](syosetu-wct-reader.user.js#L670) | 670–701 | Reemplazo de nombres antes de traducir. |
| 5 | [MOTORES DE TRADUCCIÓN](syosetu-wct-reader.user.js#L702) | 702–902 | Clientes de Google, DeepL, OpenAI-compatible, Claude y DeepSeek; lotes. |
| 6 | [FUENTES PROPIAS](syosetu-wct-reader.user.js#L903) | 903–2313 | Escaneo, almacenamiento, lectura de formatos y emparejamiento con episodios. |
| 7 | [CONTROLADOR DE TRADUCCIÓN POR PARTES](syosetu-wct-reader.user.js#L2314) | 2314–2402 | `makeTranslator()`: cola, caché, pereza por scroll, pausa y cancelación. |
| 8 | [ESTILOS](syosetu-wct-reader.user.js#L2403) | 2403–2760 | Todo el CSS en un `GM_addStyle`. |
| 9 | [ESQUELETO COMÚN](syosetu-wct-reader.user.js#L2761) | 2761–3142 | Detección de página, raíz, anuncios, barra lateral, opciones de lectura, `shell()`. |
| 10 | [PANEL DE AJUSTES](syosetu-wct-reader.user.js#L3143) | 3143–3619 | Formulario de ajustes y gestión de fuentes. |
| 11 | [PÁGINA DE CAPÍTULO](syosetu-wct-reader.user.js#L3620) | 3620–4148 | Extraer y pintar el capítulo, traducir, fuentes, raw, buscador manual. |
| 12 | [PÁGINA DE ÍNDICE](syosetu-wct-reader.user.js#L4149) | 4149–4508 | Lista, arcos, «¿Viste el anime?», traducción del índice, 📚, paginado. |
| 13 | [ARRANQUE](syosetu-wct-reader.user.js#L4509) | 4509–4524 | `try { renderChapter() o renderIndex() } catch { restaurar }`. |

Los banners son comentarios de bloque `/* ===== ... ===== */`; el título en
mayúsculas es único y sirve para saltar a la sección con buscar en el editor.

---

## 3. Configuración, estado y títulos japoneses

### 3.1 Datos y estado

| Constante | Línea | Para qué sirve |
|---|---|---|
| `DEFAULT_GLOSSARY` | [L117](syosetu-wct-reader.user.js#L117) | Glosario de nombres de Re:Zero que trae el script de fábrica (editable en Ajustes). |
| `DEFAULTS` | [L161](syosetu-wct-reader.user.js#L161) | Valores iniciales de todos los ajustes: motor, idioma, tema, tamaños, claves, fuentes, etc. |
| `LANGS` | [L193](syosetu-wct-reader.user.js#L193) | Lista de idiomas que se ofrecen en los desplegables; no impide escribir otro código ISO. |
| `ARCS_BY_NOVEL` | [L214](syosetu-wct-reader.user.js#L214) | Nombres conocidos de los arcos de `n2267be` en inglés y español. |
| `LABELS` | [L226](syosetu-wct-reader.user.js#L226) | Palabras para construir títulos: «Arco», «Capítulo», «Interludio», «Prólogo»… por idioma. |
| `ANIME_BY_NOVEL` | [L245](syosetu-wct-reader.user.js#L245) | Punto de la novela donde continúa cada temporada del anime (`season`, `arc`, `ch`, `ep`). |
| `S` | [L237](syosetu-wct-reader.user.js#L237) | **Estado vivo**: `Object.assign({}, DEFAULTS, GM_getValue('settings', {}))`. Es una mezcla superficial: `reader` se normaliza luego con `roGet()`. |
| `save()` | [L364](syosetu-wct-reader.user.js#L364) | `GM_setValue('settings', S)`. Cualquier cambio de ajuste debe ir seguido de `save()`. |

Al cargar `S`, las fuentes de versiones antiguas que ya no tienen un tipo
vigente pero sí `cfg.url` se convierten al tipo `catalog` para no perder la
dirección. Después, en la sección de fuentes, se normalizan los demás datos.

`S` también incluye ajustes que ya no tienen campo en el formulario (por
ejemplo `fontSize`, `lineHeight`, `autoTranslate`, `keepTr`, `hideTitles`),
pero que siguen leyéndose o usándose desde el código.

### 3.2 Nombres de arco

Los arcos se identifican por su número (`第N章`). El nombre visible se resuelve
con esta prioridad:

1. Tabla propia `ARCS_BY_NOVEL[ncode][n]` (inglés y español).
2. Caché de nombre traducido al idioma de lectura: `arcLocal(n)`.
3. Si no hay nombre, se usa el japonés que se haya visto en el índice
   (`arcJa`) y se traduce automáticamente al inglés (`arcEn`), y después al
   idioma de lectura; lo hace `ensureArcTranslations()`.

| Función | Línea | Uso |
|---|---|---|
| `arcJaMap()` / `arcEnMap()` / `arcLocKey()` | 252–255 | Mapas en GM: `arcja:ncode`, `arcen:ncode`, `arcs:ncode:idioma:proveedor`. |
| `arcLocal(n)` | [L259](syosetu-wct-reader.user.js#L259) | Nombre en el idioma de lectura (tabla → caché traducida → `null`). |
| `arcNameHTML(n, jaFallback)` | [L266](syosetu-wct-reader.user.js#L266) | HTML del encabezado del índice según `S.arcNames` (`both`/`en`/`tr`). |
| `arcInline(n)` | [L273](syosetu-wct-reader.user.js#L273) | Nombre corto para la migaja del capítulo. |
| `refreshArcDom(container)` | [L279](syosetu-wct-reader.user.js#L279) | Repinta los nombres ya traducidos (`[data-arc]`, `[data-arc-en]`, `[data-arc-inline]`). |
| `ensureArcTranslations(nums, container)` | [L285](syosetu-wct-reader.user.js#L285) | Traduce japonés → inglés → idioma de lectura los arcos que falten y actualiza el DOM. |

### 3.3 Interpretar los títulos japoneses de syosetu

`parseTitle(raw)` ([L327](syosetu-wct-reader.user.js#L327)) convierte un título
como los del índice en una estructura `{ kind, arc, num, inner, part }`. Antes
pasa los caracteres de ancho completo a normales y los espacios ideográficos a
espacios. Reconoce:

| Forma japonesa (resumen) | `kind` | Campos |
|---|---|---|
| `第N章 M『Título』algo` | `ch` | `arc=N`, `num=M+A`, `inner='Título algo'` |
| `第N章 幕間『…』` / `終幕` / `番外編` / `蛇足` / `断章` | `inter` / `finale` / `side` / `extra` / `frag` | `arc=N`, `inner` |
| `プロローグ『…』` | `prologue` | `inner` |
| `第N章『…』` | `arc` | `arc=N`, `inner=nombre del arco` |
| `番外編 …` | `side` | `inner` |
| `リゼロEX『…』前編/後編` | `ex` | `part` 1/2, `inner` |
| `特別編 上/下『…』` | `special` | `part` 1/2, `inner` |

Devuelve `null` si no reconoce el formato. `kanjiNum()` ([L315](syosetu-wct-reader.user.js#L315)) convierte números kanji (`十`, `二`…)
a entero y `prefixLabel(p)` ([L347](syosetu-wct-reader.user.js#L347)) arma la
etiqueta visible traducida: «Arco 4, Capítulo 5», «Arco 4, Interludio»,
«Prólogo», «Re:Zero EX (Parte 1)», etc. `L()` devuelve las etiquetas del
idioma de lectura.

Estas funciones son también la base del emparejamiento con fuentes propias
(ver § 7.2): los archivos se clasifican con reglas equivalentes.

---

## 4. Idioma de la interfaz

Sección [L366](syosetu-wct-reader.user.js#L366)–[L606](syosetu-wct-reader.user.js#L606).
No confundir con `S.lang`: aquí sólo se traducen los textos fijos de la
interfaz (botones, etiquetas, mensajes). El contenido de lectura sigue su
propio camino.

- **Idioma fuente: español.** Las cadenas del código ya están en español y se
  usan como clave. `UI_EN` (L387) es el diccionario inglés exacto; `UI_EN_RE`
  son expresiones regulares para mensajes con números o partes variables.
  `UI_DICTS` (L547) registra el diccionario.
- `uiCode()` ([L548](syosetu-wct-reader.user.js#L548)): devuelve `S.uiLang`
  si no es `auto`; si lo es, `es` cuando el primer idioma del navegador empieza
  por `es` y `en` en cualquier otro caso.
- `tr(s)` ([L555](syosetu-wct-reader.user.js#L555)): busca la cadena exacta;
  si no está, prueba las regex de `UI_EN_RE` (traduciendo también los grupos
  internos). Conserva los espacios de los extremos.
- `localize(node)` ([L576](syosetu-wct-reader.user.js#L576)): traduce nodos de
  texto y atributos `title`/`placeholder` dentro de un nodo. Se salta lo que
  coincida con `I18N_SKIP` (L575): títulos de episodios, párrafos, contenido
  de fuentes, campos de formulario, etc., para no tocar contenido de lectura.
- `watchI18n(rootEl)` ([L588](syosetu-wct-reader.user.js#L588)): llama a
  `localize(root)` y deja un `MutationObserver` que vuelve a traducir los
  nodos nuevos o modificados (listas, barras, modales creados después).

Al añadir un texto nuevo a la interfaz: escribe la clave en español en el
HTML/JS y añádela a `UI_EN` (o una regex a `UI_EN_RE` si lleva variables). Si
no se añade, en inglés se verá el texto en español.

---

## 5. Utilidades y glosario

### 5.1 Utilidades ([L607](syosetu-wct-reader.user.js#L607)–[L669](syosetu-wct-reader.user.js#L669))

| Helper | Línea | Qué hace |
|---|---|---|
| `$` / `$$` | 622–623 | `querySelector` / `querySelectorAll` convertido a array. |
| `esc(s)` | 624 | Escapa `& < > " '`. Se usa al insertar cualquier dato externo en HTML generado. |
| `txt(el)` | 625 | `textContent` con espacios normalizados y recortados. |
| `hash(s)` | 626 | djb2 → base36. Es la clave de las cachés de traducción de líneas. |
| `uiLang(code)` | [L629](syosetu-wct-reader.user.js#L629) | Nombre del idioma en el idioma de la interfaz (para mostrar). |
| `langName(code)` | [L633](syosetu-wct-reader.user.js#L633) | Nombre del idioma en inglés (para los prompts de IA). |
| `httpMsg(r)` | [L638](syosetu-wct-reader.user.js#L638) | Convierte una respuesta de error en un mensaje corto: `HTTP n` + título o texto recortado. |
| `http(opts)` | [L643](syosetu-wct-reader.user.js#L643) | Promesa sobre `GM_xmlhttpRequest`, timeout de 90 s. Resuelve si 2xx; si no, rechaza con `Error` y `.status`. |
| `pool(items, n, fn)` | [L655](syosetu-wct-reader.user.js#L655) | Ejecuta `fn` con `n` workers concurrentes y devuelve los resultados en el orden original. |
| `clearCache()` | [L664](syosetu-wct-reader.user.js#L664) | Borra las claves de GM que empiezan por `ch:`, `idx:` o `src:` y avisa con `alert`. No toca IndexedDB ni las demás claves. |

### 5.2 Glosario ([L670](syosetu-wct-reader.user.js#L670)–[L701](syosetu-wct-reader.user.js#L701))

Formato de `S.glossary`: una entrada por línea, `japonés = traducción`, líneas
con `#` como comentario. `glossary()` convierte cada entrada en un objeto
`{ ja, tr, re }`, ordenado de la cadena japonesa más larga a la más corta.

Detalle importante: si la entrada japonesa es sólo katakana, la regex exige
que no haya más katakana pegado antes o después. Así `ラム` no se sustituye
dentro de `プログラム`. Para el resto de entradas se sustituye literalmente.
`applyGlossary(texto)` aplica todas las regex; el resultado memoizado se
recalcula cuando cambia `S.glossary`.

Uso:

- Google y DeepL reciben el texto **ya sustituido** por el glosario.
- Las IA reciben el texto original en el array y la lista de equivalencias
  dentro de `llmPrompt()`.

---

## 6. Motores de traducción

Sección [L702](syosetu-wct-reader.user.js#L702)–[L902](syosetu-wct-reader.user.js#L902).

### 6.1 Piezas

| Pieza | Línea | Qué hace |
|---|---|---|
| `GQ`, `gNotify`, `gQueue`, `G_BACKOFF` | [L733](syosetu-wct-reader.user.js#L733) | Cola global del Google gratuito. |
| `googleOne` / `googleBatch` | [L746](syosetu-wct-reader.user.js#L746) / [L775](syosetu-wct-reader.user.js#L775) | Llaman a `translate.googleapis.com/translate_a/single`. |
| `deeplLang` / `deeplBatch` | [L782](syosetu-wct-reader.user.js#L782) / [L786](syosetu-wct-reader.user.js#L786) | Traducción con la API de DeepL. |
| `llmPrompt(tl)` | [L798](syosetu-wct-reader.user.js#L798) | Prompt de traductor literario con el glosario incluido. |
| `parseArr(t, n)` | [L806](syosetu-wct-reader.user.js#L806) | Extrae el array JSON de la respuesta de la IA; exige exactamente `n` elementos. |
| `openaiBatch` | [L811](syosetu-wct-reader.user.js#L811) | `S.llmUrl` + `/chat/completions` (OpenAI, OpenRouter, LM Studio…). |
| `deepseekBatch` | [L824](syosetu-wct-reader.user.js#L824) | `api.deepseek.com/chat/completions`. |
| `anthropicBatch` | [L843](syosetu-wct-reader.user.js#L843) | `api.anthropic.com/v1/messages`. |
| `translateBatch(lines, tl, prov, sl)` | [L860](syosetu-wct-reader.user.js#L860) | Elige motor y aplica la política de reintento. |
| `LIMITS` | [L874](syosetu-wct-reader.user.js#L874) | `[máx. caracteres, máx. líneas]` por lote: Google `[1800, 80]`, DeepL `[6000, 50]`, IA `[2500, 60]`. |
| `translateLines(...)` | [L877](syosetu-wct-reader.user.js#L877) | Orquesta el troceado, paralelismo, progreso y cancelación. |

### 6.2 Google gratuito: cola y backoff

El endpoint gratuito `translate.googleapis.com` devuelve a veces HTTP 429 si
recibe muchas peticiones seguidas. Para evitarlo:

- `gQueue(fn)` encadena las peticiones en una única promesa global y espera a
  que pasen 500 ms desde la anterior (`GQ.last + 500`) o hasta `GQ.until`.
- `googleOne()` hace primero un `POST`; si falla y el texto es corto (≤600
  caracteres) y el error no es 429/503, reintenta con `GET`.
- Ante 429/503 espera y reintenta con `G_BACKOFF = [8, 20, 45, 90]` segundos.
  Mientras tanto `GQ.until` frena a todos los consumidores y `gNotify()`
  avisa a las barras (`GQ.subs`) para que muestren «⏳ Google pidió una pausa…».
- Tras agotar los reintentos lanza el error en español que ve el usuario.
- `googleBatch` une las líneas con `\n` en una sola petición. Si el número de
  líneas devueltas no coincide (Google fusionó o partió), traduce una a una
  con concurrencia 1.

### 6.3 Detalles por motor

**DeepL** (`deeplBatch`): usa `https://api-free.deepl.com` si la clave termina
en `:fx`; si no, `https://api.deepl.com`. Envía `text` repetido, `source_lang`
en mayúsculas, `target_lang` mapeado (`en→EN-US`, `pt→PT-BR`, `zh-CN→ZH-HANS`,
`zh-TW→ZH-HANT`, resto: código base en mayúsculas) y
`preserve_formatting=1`. Si no hay clave lanza
`Falta la API key de DeepL (⚙ Ajustes)`. Un error de DeepL **no** cae a Google:
se propaga al bloque.

**IA compatible con OpenAI** (`openaiBatch`): `S.llmUrl.replace(/\/+$/,'') +
'/chat/completions'`, cabecera `Authorization: Bearer S.llmKey`, modelo
`S.llmModel`, temperatura 0.3. El prompt va como mensaje `system` y el array
de líneas en JSON como mensaje `user`.

**DeepSeek** (`deepseekBatch`): usa `S.dsKey`, `S.dsModel` y siempre
`https://api.deepseek.com/chat/completions`. Manda `thinking: { type:
'disabled' }`; si la API responde HTTP 400, reintenta una vez sin ese campo.

**Anthropic** (`anthropicBatch`): `S.anthKey`, `S.anthModel`, `max_tokens:
8000`, cabeceras `x-api-key`, `anthropic-version: 2023-06-01` y
`anthropic-dangerous-direct-browser-access: true`. El contenido de la
respuesta se une antes de pasarlo a `parseArr`.

**Política de fallback de `translateBatch`:** para `openai`, `anthropic` y
`deepseek` llama al motor; si falla, lo intenta una segunda vez y, si vuelve a
fallar, usa Google para ese bloque. La excepción es que el mensaje contenga
`key`, `401` o `403`: entonces relanza el error (es un problema de
configuración, no de red). DeepL no tiene fallback. Google es el último
recurso.

### 6.4 `translateLines`: troceado y resultado

Firma: `translateLines(lines, onChunk, onProgress, sl='ja', tlOverride,
provOverride, isCancelled)`.

1. Resuelve destino y motor: `tl = tlOverride || S.lang`,
   `prov = provOverride || S.provider`.
2. Las líneas vacías o sólo con espacios se dejan como `''`; las demás se
   agrupan en lotes sin pasar de `maxC` caracteres ni de `maxN` líneas.
3. Llama a `pool(lotes, prov === 'google' ? 1 : 2, ...)`: Google de uno en uno
   (además de `gQueue`), el resto con dos lotes en paralelo.
4. Por cada lote: si `isCancelled()` es verdadero, no lo pide. Traduce con
   `translateBatch`, escribe el resultado en los índices originales y avisa
   con `onChunk(indices, result)`; después llama a `onProgress(hechos, total)`.
5. Los errores de un lote no detienen los demás: se recoge el mensaje en
   `errors` y se hace `console.error`.
6. Devuelve `{ result, errors }`; `result` conserva la longitud de `lines`.

`translateLines` no sabe nada de párrafos, DOM ni vistas: sólo texto.

---

## 7. Fuentes propias

Sección [L903](syosetu-wct-reader.user.js#L903)–[L2313](syosetu-wct-reader.user.js#L2313).
Es la parte más grande del script. Permite leer traducciones propias (o el raw
japonés) en lugar de la traducción automática.

### 7.1 Modelo de una fuente

Las fuentes viven en `S.sources` (array). Cada una:

```js
{
  id: 's...',            // 's' + Date.now().toString(36)
  type: 'folder',        // ver tabla inferior
  name: 'Mi traducción',
  lang: 'en',            // idioma declarado
  policy: 'translate',   // 'translate' | 'asis'
  enabled: true,
  cfg: { /* url, repo, branch, token, list, selector… según el tipo */ },
  scannedAt: 1712345678901
}
```

- `sources()` devuelve `S.sources`; `srcById(id)` busca una; `activeSources()`
  ([L1123](syosetu-wct-reader.user.js#L1123)) devuelve sólo las habilitadas y
  **sólo si `S.useSources` es verdadero**.
- El orden del array es la prioridad (se puede cambiar con ↑/↓ en Ajustes).
- `policy: 'asis'` significa «mostrar tal cual»: la fuente se muestra pero no
  se traduce automáticamente; el botón «Traducir» sigue disponible.
- El idioma declarado es una pista: `showSource()` llama a `detectLang()` y,
  si el texto parece otro idioma, usa el detectado.

### 7.2 Emparejar archivos con episodios (`KEYS-START` … `KEYS-END`)

Delimitado por `/*KEYS-START*/` y `/*KEYS-END*/` (L940–L1033). Conserva esos
marcadores: delimitan el bloque de emparejamiento.

Un archivo propio se identifica por su ruta y nombre. `fileKey(path)`
([L967](syosetu-wct-reader.user.js#L967)) deduce `{ arc, kind, num, from, to,
seq, ord }`:

- **Arco**: segmento o nombre con `Arc N`; también el patrón `aN-...`.
- **Capítulo**: `Chapter N`, `Chapter N B`, `Ch. N`… (la letra se conserva:
  `59B`); nombres `a5-ph1-c14`. `kind='ch'`.
- **Interludio / final / prólogo / apéndice**: palabras `Interlude`,
  `Curtain` (final), `Prologue`, `Appendix` (extra).
- **Compilaciones (`kind: 'multi'`)**: patrones como
  `a5-ph1-c01-c20`, `Chapters 1-20`, `Ch. 1 to 20` (se guardan `from`/`to`;
  `end` equivale a 99999), o un archivo con `Interludes`/`Intermissions`.
- **Volumen completo**: un EPUB o PDF dentro de una carpeta de arco sin
  capítulo en el nombre se marca como `multi` de `0` a `99999` (lo decide
  `buildDocs`).
- `arcOfImage(path)` ([L947](syosetu-wct-reader.user.js#L947)) reconoce
  portadas de arco: `arc6.jpg`, `Arco 6 portada.png`, `第六章.webp`,
  `Arc 6…/cover.jpg`… y devuelve el número de arco. Descarta nombres que
  parezcan de capítulo.

`assignOrdinals(docs)` ([L994](syosetu-wct-reader.user.js#L994)) numera los
interludios y finales dentro de cada grupo
`fuente|carpeta|arco|tipo` ordenando por el número inicial del archivo y luego
por ruta. `keyString(k)` ([L1009](syosetu-wct-reader.user.js#L1009)) produce la
clave canónica:

| Tipo | Clave |
|---|---|
| Capítulo | `arco\|ch\|num` (p. ej. `5\|ch\|14B`) |
| Interludio | `arco\|inter\|orden` |
| Final | `arco\|finale\|orden` |
| Prólogo / extra / side / frag | `arco\|tipo` |
| Imagen de portada | `img\|arco` |

`episodeKey(title, n, eplist)` ([L1017](syosetu-wct-reader.user.js#L1017))
calcula la clave equivalente para un episodio de syosetu. Para capítulos usa
`parseTitle` y la clave directa. Para interludios y finales necesita la lista
completa de episodios (`eplist`): cuenta cuántos del mismo tipo y arco hay
hasta `n` y usa ese ordinal. Si no hay `eplist`, devuelve `null` (no se puede
emparejar con seguridad). El prólogo cuenta como arco 1.

### 7.3 IndexedDB `wct-reader` (v3)

`DB` ([L1039](syosetu-wct-reader.user.js#L1039)) encapsula la base:

| Almacén | Clave | Contenido |
|---|---|---|
| `docs` | `id = sourceId + '\|' + ruta` | Índice de la fuente: `source`, `path`, `fmt`, `key`, `keyStr`, `url`, `ver`, `multiArc`, `from`, `to`, `image`, `page`, `label`, `pref`, `arcImage`… **Nunca texto de la obra.** |
| `content` | `doc.id` (o `arcimg:ncode:n`) | Copias binarias: sólo fuentes de tipo `local` y portadas subidas a mano. Se lee un solo archivo al abrir su capítulo. |
| `handles` | `source.id` | `FileSystemDirectoryHandle` de las carpetas vinculadas (Chrome/Edge). |

Índices de `docs`: `source`, `keyStr` y `multiArc` (multiEntry).
La versión 2→3 sólo cambia el índice `multiArc`; de versiones anteriores se
recrea el almacén (por eso las fuentes hay que reindexarlas con ⟳).

Métodos de `DB`: `putDocs`, `putContent`, `getDoc`, `getContent`, `byKey`,
`byKeyPrefix`, `byMultiArc`, `allMulti`, `docsOf`, `countOf`, `allKeys`
(`Map keyStr → Set<sourceId>` leído sólo de claves), `getHandle`, `putHandle`,
`clearSource`, `replaceDocs`. Los rangos de clave usan
`IDBKeyRange.bound(src + '|', src + '|\uffff')`.

`buildDocs(src, entries)` ([L1127](syosetu-wct-reader.user.js#L1127)) es el
punto común de todos los escáneres: recibe `{path, url?, ver?, seq?, image?,
page?, label?}` y devuelve los documentos listos para `docs`, incluidas las
imágenes de portada.

### 7.4 Tipos de fuente y escáneres

| `type` | Escáner | Cómo obtiene la lista | Cómo se lee el contenido luego |
|---|---|---|---|
| `folder` | `linkFolder()` + `scanFolder()` ([L1174](syosetu-wct-reader.user.js#L1174), [L1180](syosetu-wct-reader.user.js#L1180)) | `showDirectoryPicker()` (File System Access API). Recorre nombres hasta profundidad 6; sólo guarda docs y el handle. | `loadRaw`/`loadBlob` piden permiso (`ensurePermission`) y leen el archivo directo del disco. |
| `local` | `pickFolder()` + `importLocal()` ([L1151](syosetu-wct-reader.user.js#L1151), [L1163](syosetu-wct-reader.user.js#L1163)) | `<input type=file webkitdirectory>`; guarda docs + copias `File` en `content`. | `DB.getContent(doc.id)`. |
| `catalog` | `scanCatalog()` ([L1253](syosetu-wct-reader.user.js#L1253)) | Lee una página de lector que incrusta su catálogo en JSON; extrae carpetas y capítulos con regex, arma las URL con las plantillas configurables (`{base}`, `{id}`, `{imageId}`). | Descarga la URL del doc (markdown/pdf) o la página. |
| `http` | `scanHttp()` ([L1206](syosetu-wct-reader.user.js#L1206)) | Recorre listados de directorios enlazados (`python -m http.server`, nginx autoindex…) hasta profundidad 5, concurrencia 4. | `http()` GET de la URL del doc. |
| `github` | `scanGithub()` ([L1233](syosetu-wct-reader.user.js#L1233)) | API de GitHub (`/repos/.../git/trees/...?recursive=1`), rama predeterminada si no se indica; filtra por subcarpeta; `url` = raw.githubusercontent.com. Token opcional. | GET de la URL raw (con token si es repo privado). |
| `webindex` | `scanWebIndex()` ([L1295](syosetu-wct-reader.user.js#L1295)) | Descarga una página-índice y detecta enlaces a capítulos por la URL, el texto, el host externo o el encabezado de su sección (`Arc N`, `Volume N \| Arc N`). | Descarga cada capítulo y extrae el contenedor con `htmlToContent` (selector configurable o heurística). |
| `template` | no tiene escáner; `templateUrl()` ([L1444](syosetu-wct-reader.user.js#L1444)) | No guarda docs: arma la URL de cada episodio con `{arc}`, `{ch}`, `{CH}`, `{ep}`, `{ncode}`, `{kind}`. | Descarga esa URL como HTML y extrae con `selector`/`titleSelector`. |
| `covers` | `parseCoverList()` + `scanCovers()` ([L1397](syosetu-wct-reader.user.js#L1397), [L1421](syosetu-wct-reader.user.js#L1421)) | Lista pegado (`6 = https://…/arc6.jpg`) o URL a `.txt`/JSON; también `https://…` por línea. Sólo crea docs de imagen `img\|N`. | `arcImageURL()` descarga/usa la URL. |

#### Sitio web con índice (`webindex`): cómo elige los enlaces

`scanWebIndex()` ([L1295](syosetu-wct-reader.user.js#L1295)) decide qué enlaces son capítulos así:

1. **Zona**: toda la página o, si hay `cfg.listSel` (selector CSS), sólo los
   enlaces dentro de lo que marque ese selector.
2. **Enlaces que se conservan**:
   - si hay `cfg.filter` (uno o varios textos separados por comas), los que
     contengan alguno;
   - si no, detección automática: entre los enlaces del mismo sitio que parecen
     capítulos (fuera de `nav/header/footer` cuando es posible), elige la
     carpeta **más profunda** que reúna al menos el 80 % (p. ej.
     `/novela/rezero`, o `/arc` en un sitio con una carpeta por arco) y descarta
     las direcciones menos profundas que un capítulo típico (índices de arco).
     Si la zona elegida a mano no tiene enlaces «de capítulo», se toman todos
     los suyos.
3. **Exclusiones**: se quitan los que contengan algún texto de `cfg.exclude`.

Todo esto se configura sin tocar código en *Opciones avanzadas* del formulario
o con ✎ en una fuente ya creada.

`scanSource(src)` ([L1433](syosetu-wct-reader.user.js#L1433)) despacha al
escáner según el tipo. Los escáneres llaman a `buildDocs` y a
`DB.replaceDocs(src.id, docs)`, que limpia docs+content de esa fuente y
escribe en tandas de 200.

`ensurePermission(handle, ask)` ([L1198](syosetu-wct-reader.user.js#L1198))
consulta/requesta permiso de lectura; si falta y no se concede lanza
`NeedPermission`, que la UI del capítulo sabe mostrar con un botón «Permitir
acceso».

El reindexado automático de las fuentes web lo hace la página de índice:
fuentes `catalog`, `webindex`, `github`, `http` (o `covers` con URL) cuyo
`scannedAt` tenga más de 24 h, una por una en segundo plano; después limpia
las marcas 📚 y vuelve a llamar a `markAvailable()`.

### 7.5 Lectores de formato

#### Saneado y conversión a HTML

- `sanitize(html)` ([L1454](syosetu-wct-reader.user.js#L1454)): parsea con
  `DOMParser`, elimina por completo `SCRIPT`, `STYLE`, `IFRAME`, `OBJECT`,
  `EMBED`, `FORM`, `INPUT`, `BUTTON`, `NOSCRIPT`, `TEMPLATE`, `SVG`, `LINK`,
  `META`. Sólo admite las etiquetas de `ALLOWED`; las demás se sustituyen por
  sus hijos. De atributos sólo deja `href` en `<a>` (http/https), `src` en
  `<img>` (http/https/data:image) y `alt` en `<img>`. Pone `target=_blank` y
  `rel=noopener noreferrer` a los enlaces y `loading=lazy` a las imágenes.
- `mdInline(s)` / `mdToHtml(md)` ([L1476](syosetu-wct-reader.user.js#L1476), [L1488](syosetu-wct-reader.user.js#L1488)):
  Markdown limitado: encabezados `#`–`######`, párrafos, listas `- * +` y
  numeradas, citas `>`, `---`, imágenes, enlaces, autollenlaces `<https://…>`,
  negrita, cursiva, tachado `~~…~~`, saltos con dos espacios finales. No es
  CommonMark completo.
- `txtToHtml(t)` ([L1507](syosetu-wct-reader.user.js#L1507)): si no hay líneas
  en blanco, cada línea es un `<p>`; si las hay, separa bloques por líneas
  vacías y convierte saltos simples en `<br>`.
- `htmlToContent(html, selector)` ([L1514](syosetu-wct-reader.user.js#L1514)):
  quita `script/style/nav/header/footer/form/button`. Si hay `selector` y
  existe, usa ese elemento. Si no, busca el contenedor con más texto en `<p>`
  hijos directos (al menos 3) o cae a `.entry-content, article .content,
  article, main, #novel_honbun` y, en último caso, `body`.

#### PDF ([L1531](syosetu-wct-reader.user.js#L1531)–[L1707](syosetu-wct-reader.user.js#L1707))

- `pdfOpen(data)` usa `pdfjsLib` (vía `getPdfLib()`) con
  `isEvalSupported: false`.
- `pdfPageLines(pdf, página)` agrupa los items de texto por coordenada `y`
  (`transform[5]`) y altura; los une en líneas con `text`, `w`, `page`.
- `linesToParagraphs(L)` es una heurística de maquetación: calcula los huecos
  verticales entre líneas (percentiles 10 y 90), decide si hay espacio extra
  entre párrafos, parte por huecos > 1,18× el normal o por líneas cortas /
  cambios de página, y une guiones de fin de línea. Devuelve array de
  párrafos. La página convierte los párrafos formados sólo por `*※` en el
  separador `※ ※ ※`.
- `pdfToParagraphs(data)`: recorre todas las páginas y devuelve párrafos.
- `pdfExtractPart(data, part, learn)` ([L1641](syosetu-wct-reader.user.js#L1641)):
  para compilaciones. Busca primero un índice interno en las primeras 6
  páginas (`Chapter N: título ... página`), y si no lo encuentra escanea
  todas las páginas buscando encabezados con `parseHead`. Llama a `learn`
  (ver `learnCover`) con los encabezados detectados, elige el capítulo con
  `chooseHead`, corrige la diferencia entre la página del índice y la real
  probando desplazamientos `0, 1, -1, 2, -2, 3, 4`, recorta las páginas entre
  ese encabezado y el siguiente (quitando la línea del encabezado), elimina
  cabeceras/pies repetidos y números de página, y devuelve `{ paras, title }`.

#### EPUB ([L1708](syosetu-wct-reader.user.js#L1708)–[L1870](syosetu-wct-reader.user.js#L1870))

No usa ninguna librería ZIP externa; implementa lo necesario:

- `zipOpen(src)` ([L1709](syosetu-wct-reader.user.js#L1709)): localiza el
  directorio central del ZIP (firma EOCD), recorre sus entradas y expone
  `has`, `bytes`, `text`. Soporta método 0 (almacenado) y método 8
  (`deflate-raw` con `DecompressionStream`). Sólo descomprime lo que se pide.
- `epubOpen(raw)` ([L1748](syosetu-wct-reader.user.js#L1748)): lee
  `META-INF/container.xml` → OPF → `manifest` y `spine`; construye el índice
  `toc` (EPUB3 `nav` o EPUB2 `toc.ncx`), guardando para cada entrada
  `{ label, arc, path, frag }`. El arco del padre se propaga a los hijos.
- `epubSlice(ep, from, to)` ([L1803](syosetu-wct-reader.user.js#L1803)): junta
  el HTML de las secciones del `spine` desde `from` (respetando `#frag`) hasta
  `to` sin incluirlo; incrusta las imágenes internas como `data:` base64.
- `epubExtract(raw, part, learn)` ([L1836](syosetu-wct-reader.user.js#L1836)):
  sin `part` devuelve el libro entero. Con `part`, obtiene encabezados del TOC
  (o, si hay menos de 2, del primer `h1/h2/h3/title` de cada archivo del
  spine), filtra por arco, elige con `chooseHead`, recorta desde la entrada
  elegida hasta la siguiente del TOC (sea del tipo que sea) y quita el
  encabezado repetido del principio. Devuelve `{ html, title }`.
- `epubHead(entry)` ([L1796](syosetu-wct-reader.user.js#L1796)): quita el
  prefijo «Arc N,» de la etiqueta y la pasa a `parseHead`.

#### Margen de los lectores

Los lectores devuelven HTML ya saneado o listo para sanear; no guardan texto
en ningún sitio. `readDoc` sólo elimina el primer encabezado si parece el
título del capítulo, y `getPdfLib()` comprueba `pdfjsLib` global.

### 7.6 Compilaciones: `chooseHead`

Un mismo archivo (PDF, EPUB, Markdown, HTML o TXT) puede traer varios
capítulos. `chooseHead(heads, part)` ([L1611](syosetu-wct-reader.user.js#L1611))
elige el correcto, en este orden:

1. **Sección elegida a mano** (`part.section` = `secId(h)`): coincidencia
   exacta; es lo que se guarda cuando el usuario escoge una sección.
2. **Capítulo numerado** (`part.kind === 'ch'`): busca `h.type === 'ch'` con
   el mismo número; si no hay y el número no acaba en letra, prueba `num +
   'A'` (los anexos «Capítulo N A»).
3. **Otros tipos** (interludio, final, prólogo…): candidatos del mismo tipo.
   - Si hay título japonés, se traduce al inglés (`part.titleEn()` →
     `titleEnOf()`) y se compara con `titleScore()` (palabras en común,
     normalizadas). Acepta la mejor si puntúa ≥ 0,34 o si es la única con
     puntuación > 0.
   - Si no, por posición: busca el capítulo anterior (`part.prevNum`) y toma
     el enésimo candidato posterior (`part.afterIdx`, contando desde 1) sin
     otro capítulo numerado en medio. Así se colocan interludios entre
     capítulos.
   - Último recurso: si no hay título en inglés y sólo hay un candidato de ese
     tipo, lo acepta.
4. Si nada encaja devuelve `-1` y se lanza `notFound(heads)`: un error cuyo
   `.sections` lleva la lista de `{ id, label, title }` para que la UI (si el
   vínculo es manual) pida elegir una sección.

`parseHead(text)` ([L1590](syosetu-wct-reader.user.js#L1590)) reconoce
encabezados `Chapter N[A-Z]?: título`, `Interlude`, `Intermission`,
`Prologue`, `Epilogue`, `Appendix`, `Curtain's Close`, `Side Story`, `Extra`.
`headType` los clasifica en `ch`, `inter`, `finale`, `extra`, `prologue` o
`side`.

`htmlExtractPart(html, part)` ([L1871](syosetu-wct-reader.user.js#L1871)) es
el equivalente para HTML/Markdown/TXT: busca `h1–h4`, `p` y `strong` (si el
`strong` es todo el texto de su párrafo) de hasta 160 caracteres, los pasa por
`parseHead`, elige con `chooseHead` y concatena los hermanos superiores hasta
el siguiente encabezado.

`episodePart(title, n, eplist)` ([L2230](syosetu-wct-reader.user.js#L2230))
arma el objeto `part` que consumen los anteriores:
`{ kind, num, prevNum, afterIdx, titleEn() }`; `prevChapterNum()` calcula el
último capítulo numerado del arco antes de `n`. Para no repetir llamadas a
Google, `titleEnOf()` y `toJaMany()` cachean en GM (`ten:hash` y `tja:hash`).

### 7.7 Lectura perezosa: `loadRaw`, `loadBlob`, `readDoc`

| Función | Línea | Qué hace |
|---|---|---|
| `loadRaw(src, doc, binary)` | [L1897](syosetu-wct-reader.user.js#L1897) | Obtiene el contenido de **un** doc: `doc.file` (abierto a mano) → copia en `content` (`local`) → handle de carpeta (`folder`) → `http()` GET (`github` con cabeceras). Devuelve texto o `ArrayBuffer`. |
| `loadBlob(src, doc)` | [L1916](syosetu-wct-reader.user.js#L1916) | Lo mismo pero devuelve un `Blob`; imprescindible para leer un EPUB por partes. |
| `readDoc(src, doc, part)` | [L1948](syosetu-wct-reader.user.js#L1948) | Lee el formato adecuado, extrae la parte pedida si es compilación, sanea, limpia el título, añade la ilustración del doc si la hay y devuelve `{ html, title }`. Si no queda texto ni imagen lanza `El archivo no tiene texto legible`. |
| `learnCover(doc)` | [L1930](syosetu-wct-reader.user.js#L1930) | Callback para compilaciones: al ver los encabezados aprendidos guarda en el doc `{ cover: {arco:[mín,máx]}, multiArc:[…] }` para no releer el archivo en próximas visitas y poder marcarlo en el índice. |
| `cleanSourceTitle(t)` | [L1987](syosetu-wct-reader.user.js#L1987) | Extrae el título bonito de «Arc 5, Chapter 14 – “The Sword Demon”». |
| `originalPage(src, doc)` | [L2097](syosetu-wct-reader.user.js#L2097) | Devuelve la página pública del capítulo (campo `page`, URL de plantilla o blob de GitHub) para el enlace «Leer en su sitio». |

`readDoc` despacha:

- **PDF**: `pdfExtractPart` si es multi y hay `part`; si no, `pdfToParagraphs`.
  Cada párrafo va a `<p>` escapado; los separadores `*※` a `.wct-src-sep`.
- **EPUB**: `epubExtract(raw, multi ? part : null, learnCover(doc))`.
- **md / markdown / txt / html**: `loadRaw(..., false)`, conversión con
  `mdToHtml` / `txtToHtml` / `htmlToContent`; si es multi y hay `part`,
  `htmlExtractPart`. Si `doc.titleSelector` está definido, lo aplica sobre el
  HTML original para el título.

Al final `sanitize`, saca el primer encabezado si parece título, añade
`doc.image` como `<p class="wct-src-art"><img …></p>` y devuelve el HTML.

### 7.8 Índice completo y arcos

- `fetchDocument(url)` usa `fetch` normal (con cookies) y `DOMParser`.
- `getEpList(needN)` ([L2000](syosetu-wct-reader.user.js#L2000)) cachea en
  `eplist:ncode` `{ max, items:[{n,title}], at }`. Si la caché existe y llega
  al episodio pedido, la usa; si no, lee todas las páginas (`?p=N`, 3 a la
  vez) extrayendo sólo episodios. Sirve para contar interludios/finales.
- `getFullIndex({have,onProgress})` ([L2019](syosetu-wct-reader.user.js#L2019))
  cachea `fullidx:ncode` `{ items, at }` con TTL de 6 h (`FULLIDX_TTL`).
  Reutiliza si está fresco y contiene los episodios `have`. Si no, descarga
  todas las páginas (3 en paralelo, informando progreso), deduplica
  encabezados repetidos (`dedupeHeads`), guarda los items
  `{type,title,href,n,date,edited}` y actualiza también `eplist:ncode`.
- `arcGroups(items)` ([L2037](syosetu-wct-reader.user.js#L2037)): agrupa en
  arcos. Un encabezado de tipo arco (`第N章『…』`, `parseTitle → kind 'arc'`)
  abre un grupo nuevo; todo lo que va desde ese encabezado hasta el siguiente
  pertenece a ese grupo, incluidas las historias paralelas publicadas
  entretanto. Antes del primer arco se crea el grupo 1 si hace falta. Cada
  grupo lleva `{arc, ja, items, count, first, last, from, to}`.
- `arcOfEpisode(n)` ([L2053](syosetu-wct-reader.user.js#L2053)) busca el arco
  de un episodio en la caché `fullidx:ncode`; devuelve `null` si aún no se
  cargó el índice completo.

### 7.9 Portadas de arco

`arcImageURL(n)` ([L2062](syosetu-wct-reader.user.js#L2062)) resuelve la
portada con esta prioridad:

1. Ajuste manual en GM `arcimg:ncode` → `{ url }`, `{ local:true }` (blob en
   `DB` con clave `arcimg:ncode:n`) o `{ hidden:true }` (ninguna).
2. Si no hay ajuste, busca docs de imagen `img|n` en fuentes activas,
   ordenados por prioridad de fuente, `pref` (nombres tipo portada primero) y
   longitud de ruta. Los locales se leen del disco/DB; los remotos por
   `http()`; se devuelve un object URL o data URL.
3. `arcImgCache` (Map n → promesa/URL) evita repetir el trabajo en la página.

`fillArcImages(scope)` ([L2087](syosetu-wct-reader.user.js#L2087)) rellena
todos los `[data-arcimg]` del ámbito y oculta los vacíos. La página de índice
permite fijar la portada a mano (archivo, URL, automática o sin imagen).

### 7.10 Candidatos de fuente para un episodio

`findCandidates(title, n)` ([L2111](syosetu-wct-reader.user.js#L2111)) es el
corazón del emparejamiento. Sólo consulta el índice (docs), no abre archivos.

1. Ordena las fuentes activas por prioridad. Si hay vínculo manual
   (`link:ncode:n` → `{id, section}` o id), ese doc va primero marcado
   `manual:true`.
2. `parseTitle(title)` + `episodeKey(...)`; busca docs con esa clave en
   fuentes activas.
3. **Interludios y finales:** como el ordinal puede fallar si a la fuente le
   faltan episodios, intenta emparejar por nombre. Junta los docs
   `arco|tipo|*` de fuentes activas que tengan nombre en inglés; traduce el
   título japonés del episodio al inglés (`titleEnOf`) y los nombres de los
   candidatos al japonés (`toJaMany`), y puntúa con `titleScore`/`jaScore`.
   Si una fuente tiene un título claramente mejor (≥0,34 y sin empate) manda
   ése; si un doc parece de otro interludio del mismo arco, se descarta.
4. Ordena los docs directos por prioridad de fuente y `FMT_RANK` (Markdown
   primero, luego HTML/EPUB, TXT y PDF).
5. **Compilaciones:** busca docs en `byMultiArc(arco)` de fuentes activas que
   cubran el episodio: si el doc tiene `cover` aprendido usa su rango
   `[mín,máx]`; si no, `from/to`. Para capítulos exige que el número caiga en
   el rango; para interludios/finales vale cualquiera del arco. Ordena por
   fuente, por estar cerca del capítulo anterior (para colocar interludios),
   penalizando nombres `outdated` (+4), sin `cover` (+1), `full arc`/`complete`
   (+1), formato y ruta natural.
6. **Plantillas:** para cada fuente `template` activa arma la URL con
   `templateUrl(src, k, n)` y crea un doc virtual `{fmt:'html', page:url}`.
7. Coloca primero los manuales, luego el orden de fuente; si `pick:ncode:n`
   coincide con un candidato, lo sube al principio. Si la preferencia
   guardada es `'raw'`, la página no abre fuente (lo consulta ella).

Devuelve `[{ src, doc, manual?, section? }]`.

### 7.11 Disponibilidad en el índice, búsqueda e idioma

- `availableRanges()` ([L2252](syosetu-wct-reader.user.js#L2252)): rangos de
  compilaciones de fuentes activas (`{id, arc, from, to, name}`), usando
  `cover` si existe. Excluye el rango genérico 0–99999.
- `availableKeys()` ([L2265](syosetu-wct-reader.user.js#L2265)): `Map
  keyStr → [nombres de fuente]` leído del índice de claves de IndexedDB (sin
  cargar registros completos).
- `searchDocs(query)` ([L2277](syosetu-wct-reader.user.js#L2277)): busca por
  palabras (todas deben aparecer) en ruta + etiqueta de las fuentes activas,
  ignorando imágenes; devuelve hasta 200 resultados para el buscador manual.
- `detectLang(text)` ([L2292](syosetu-wct-reader.user.js#L2292)): detección
  aproximada con los primeros 6000 caracteres: proporción de CJK (>20 % → `ja`
  si hay kana, si no `zh`), hangul → `ko`, cirílico → `ru`; para alfabeto
  latino usa listas de palabras frecuentes de `en, es, pt, fr, it, de` y
  exige ≥30 palabras, ≥15 % de aciertos y ventaja de 1,4× sobre el segundo.
  Devuelve `''` si no está claro.

---

## 8. Controlador de traducción por partes

Sección [L2314](syosetu-wct-reader.user.js#L2314)–[L2402](syosetu-wct-reader.user.js#L2402).
`makeTranslator(o)` ([L2338](syosetu-wct-reader.user.js#L2338)) es una pequeña
máquina de estados reutilizada por la traducción automática del capítulo y
por la traducción de una fuente propia.

### 8.1 Entrada

```js
makeTranslator({
  items,      // array de textos a traducir
  apply(i, tr),// pinta la traducción del índice i
  mark(i, on), // opcional: marca el párrafo como «pendiente»
  cacheKey,    // opcional: clave GM donde se guarda el array de resultados
  sl,          // idioma de origen, por defecto 'ja'
  onState(st), // opcional: recibe {total, left, running, lazy, error, wait}
})
```

Al crearse, carga la caché si existe y tiene la misma longitud que `items`, y
pinta lo ya traducido con `apply()` sin hacer ninguna petición.

### 8.2 API devuelta

| Método | Qué hace |
|---|---|
| `request(idxs, extend)` | Añade índices a la cola. Con `extend=true` (modo lectura) adelanta también los siguientes pendientes hasta ~1600 caracteres y 40 añadidos. Agrupa con un `setTimeout` de 250 ms (450 si es `extend`). |
| `all()` | Encola todo y llama a `flush()` inmediatamente. |
| `lazy(els, always)` | Desconecta el observer anterior, marca los `[i, el]` y crea un `IntersectionObserver` con `rootMargin: '900px 0px'`. Al entrar en pantalla llama a `request(visibles, true)`. `always` son índices que se encolan desde el principio (títulos). |
| `lazyActive()` | `true` si hay observer de scroll activo. |
| `pause()` | Pausa: deja de encolar y de enviar; lo ya traducido se queda. |
| `stop()` | Desconecta el observer (al cambiar de vista o al terminar un modo). No borra resultados. |
| `kill()` | Cancela de forma definitiva ese traductor: `dead=true`, desconecta, limpia el temporizador y deja de escuchar a `GQ`. Se usa al cambiar de motor/idioma o al destruir un traductor. |
| `left()` | Nº de textos con contenido que siguen sin traducción. |
| `state()` | Vuelve a emitir el estado por `onState`. |

### 8.3 Funcionamiento interno

- `flush()` toma la cola, filtra lo que aún necesita traducción (`need`: no
  está en `res` y no está vacío), marca esos índices, incrementa `running` y
  encadena el lote a `chain`. `translateLines` recibe `isCancelled = () =>
  dead || paused`.
- Cada bloque traducido actualiza `res` y llama a `apply(i, tr)`; al terminar
  un lote escribe la caché completa (`GM_setValue(cacheKey, res)`), si hay
  `cacheKey`.
- `GQ.subs.add(state)` hace que el estado se emita cuando la cola global de
  Google cambia su espera; `kill()` la quita.
- Si se pausa a mitad de lote, lo que ya llegó se aplica y la caché se guarda
  al cerrar el lote; los pendientes se pueden volver a pedir. Si se mata
  (`kill()`), se deja de aplicar lo que llegue después y ese lote ya no
  escribe la caché al terminar.

La sección no conoce ni el DOM del capítulo ni el de la fuente: eso lo ponen
los callbacks de la página de capítulo.

---

## 9. Estilos

Sección [L2403](syosetu-wct-reader.user.js#L2403)–[L2760](syosetu-wct-reader.user.js#L2760).
Todo el CSS está en un único `GM_addStyle` de plantilla literal. **No se deben
insertar comentarios JS dentro de esa plantilla**: se pintarían como texto.
Los comentarios propios del CSS (`/* Barra superior */`, etc.) sí son parte
del CSS.

Primeras reglas: cuando `<html>` tiene `.wct-on`, todo lo que no es
`#wct-root` se oculta o se colapsa; si también tiene `.wct-ads`, los anuncios
originales quedan visibles y superpuestos (`.wct-ad-float`). `#wct-root` usa
`all: initial` y fuentes propias.

Variables CSS en `html.wct-on`: `--wct-bg`, `--wct-bg2`, `--wct-fg`,
`--wct-head`, `--wct-muted`, `--wct-link`, `--wct-linkh`, `--wct-line`,
`--wct-accent`, `--wct-block`. `html.wct-light` cambia los colores claros.
`applyView()` define además `--wct-fs` (tamaño de letra calculado), `--wct-lh`
(interlineado), `--wct-w` (ancho del texto) y atributos `data-rfont`,
`data-rspacing`, `data-rtracking`, `data-ralign`, `data-rimages`,
`data-rtitles` en `#wct-root`.

Clases de estado: `.mode-tr` (sólo traducción; oculta `.o` cuando hay `.t`),
`.mode-bi` (muestra original pequeño debajo), `.mode-orig` (oculta la
traducción), `.view-source` / `.view-raw` (en `#wct-root`: qué vista del
capítulo se ve), `.hide-titles` (títulos tapados en el índice),
`.wct-blurimg` (imágenes borrosas anti-spoiler; `.rv` las revela),
`.pending`, `.wct-orig-off`, `.wct-ad-gone`, `.wct-ad-collapsed`.

Grupos del CSS (comentarios dentro de la plantilla):

| Grupo | Línea |
|---|---|
| Barra superior | [L2445](syosetu-wct-reader.user.js#L2445) |
| Hero (índice) | [L2455](syosetu-wct-reader.user.js#L2455) |
| Toggle de tema | [L2462](syosetu-wct-reader.user.js#L2462) |
| Secciones / Phases | [L2471](syosetu-wct-reader.user.js#L2471) |
| Resumen | [L2491](syosetu-wct-reader.user.js#L2491) |
| Recent posts / toolbar | [L2499](syosetu-wct-reader.user.js#L2499) |
| Capítulo | [L2516](syosetu-wct-reader.user.js#L2516) |
| Fuentes propias | [L2600](syosetu-wct-reader.user.js#L2600) |
| Vista Raw | [L2607](syosetu-wct-reader.user.js#L2607) |
| Anuncios de syosetu | [L2671](syosetu-wct-reader.user.js#L2671) |
| Apoyo a la traducción original | [L2678](syosetu-wct-reader.user.js#L2678) |
| Flotantes | [L2685](syosetu-wct-reader.user.js#L2685) |
| Panel «Opciones de lectura» | [L2692](syosetu-wct-reader.user.js#L2692) |
| Aplicación de las opciones al texto | [L2717](syosetu-wct-reader.user.js#L2717) |
| Panel de ajustes | [L2737](syosetu-wct-reader.user.js#L2737) |

---

## 10. Esqueleto común

Sección [L2761](syosetu-wct-reader.user.js#L2761)–[L3142](syosetu-wct-reader.user.js#L3142).

### 10.1 Bootstrap de la página

Al llegar a esta sección (no al final del archivo) se ejecuta:

1. `path = location.pathname`. `mCh = /^\/(n\w+)\/(\d+)\/?$/i`,
   `mIdx = /^\/(n\w+)\/?$/i`. Si ninguna coincide, `return`.
2. `isChapter = mCh && $('p[id^="L"]')`; `isIndex = mIdx &&` existe
   `.p-eplist`, `.index_box`, `.p-novel__summary` o `#novel_ex`. Si la página
   no tiene novela de verdad, `return`.
3. `ncode = (mCh || mIdx)[1].toLowerCase()`; se crea `root` (`<div
   id="wct-root">`), se añade `translate="no"` y `.notranslate` para que el
   traductor del navegador no estropee la interfaz, se añade `wct-on` a
   `<html>`, `.wct-ads` si hay anuncios y se cuelga `root` de `body`.
4. `watchI18n(root)`.
5. Se registran `navPrev` / `navNext` y los atajos de teclado: ← y → navegan
   al capítulo anterior/siguiente si existen; Escape cierra el modal de
   ajustes. Se ignoran si el foco está en un campo o hay Ctrl/Meta/Alt.

Después se definen `placeAds`, la barra lateral, las opciones de lectura,
`buildRopts`, `shell` y `status()`.

### 10.2 Anuncios: `placeAds()` ([L2817](syosetu-wct-reader.user.js#L2817))

- Toma los `.c-ad` de la página original que no estén dentro de `#wct-root`.
- Los `c-ad--leaderboard` van al hueco `top`; el primero del resto al `mid`;
  los demás al `end`. Los huecos son `.wct-ad-top`, `.wct-ad-mid`,
  `.wct-ad-end`, creados con `AD_SLOT(pos)` en el HTML de cada vista.
- **No mueve los anuncios en el DOM** (moverlos recargaría sus iframes): les
  añade `.wct-ad-float` y los superpone con posición absoluta sobre una caja
  del lector. Pone `position: static`/`transform: none` a los ancestros que
  lo impedirían y marca con `.wct-orig-off` a los hermanos que no llevan a
  ningún anuncio.
- `README`/comentario: sólo si `S.showAds` está activo y hay `.c-ad`.
- `adHasContent` recorre iframes (hasta profundidad 4) buscando imágenes,
  vídeos, canvas, svg, fondos no-data, etc. Un anuncio sin iframes se
  considera «cargando» y no se retira. Tras 8 s vacío (`EMPTY_MS`) se marca
  `.wct-ad-off`/`.wct-ad-gone` y el hueco se colapsa.
- `sync()` reajusta ancho (máx. 700 px), alto y posición; escucha
  `ResizeObserver`, `resize` y un intervalo de 700 ms; `checkEmpty` corre
  cada 2 s.

### 10.3 Barra lateral: `buildSidebar(haveNums)` ([L2919](syosetu-wct-reader.user.js#L2919))

Se muestra si `S.sidebar`:

- **Buscador**: al enviar el formulario interpreta:
  - `#50` → episodio nº 50 exacto.
  - `6-29`, `6 29`, `arco 6 cap 29`, `arc 6 chapter 29`… → capítulos del arco
    6 con número 29 (acepta sufijo con letra).
  - `capítulo 29`, `ch 29`, `29`… → capítulos con ese número; si es sólo
    dígitos, añade también el episodio nº 29 de syosetu.
  - Cualquier otro texto → busca en el título japonés y en «etiqueta +
    título traducido».
  - Máximo 15 resultados, con el nº de episodio.
- **Últimas subidas** `.wct-recent`: los 6 episodios con fecha más reciente
  (fechas del índice parseadas como JST con `JST()`; `timeAgo()` usa
  `Intl.RelativeTimeFormat` en español o inglés).
- Interruptor «Ocultar títulos»: modifica `S.reader.titles`, guarda y aplica
  `applyView()`; sincronizado con el de las opciones de lectura.
- Posición: `.float` a la derecha si la ventana tiene ancho suficiente
  (`innerWidth >= S.width + 640`); si no, se coloca después de `.wct-wrap`.
- `sideTitle(it, trMap)` usa `prefixLabel` y busca la traducción del título en
  `idxTrMap()` (la misma caché que la traducción del índice).

### 10.4 Opciones de lectura

La constante `RO` ([L2981](syosetu-wct-reader.user.js#L2981)) declara:

- `keys`: `size, font, leading, spacing, tracking, align, images, titles`.
- `values`: valores válidos de cada uno.
- `presets`: `default`, `comfortable`, `large-print`, `dyslexia`, `compact`
  (los presets sólo agrupan las claves tipográficas).
- `sizeMul`: multiplicadores de tamaño `small 0.88 … xxlarge 1.42`.
- `leading`: `snug 1.55`, `relaxed 2.05`, `loose 2.3` (el resto usa
  `S.lineHeight`).
- `fontCss`: hojas externas de Open Sans, Atkinson Hyperlegible, Montserrat y
  OpenDyslexic.

Funciones:

| Función | Línea | Qué hace |
|---|---|---|
| `roGet()` | [L3005](syosetu-wct-reader.user.js#L3005) | Devuelve una copia normalizada de `S.reader` (cae a los valores por defecto si hay valores desconocidos). |
| `roPreset(name)` / `roMatch(r)` | 3013–3014 | Crear un preset y detectar cuál cumple el estado actual (o `'custom'`). |
| `roLoadFont(f)` | [L3015](syosetu-wct-reader.user.js#L3015) | Inyecta la hoja de fuentes de una sola vez (`link[data-wct-font]`). |
| `roMarkImages()` | [L3020](syosetu-wct-reader.user.js#L3020) | Aplica `.wct-blurimg` a todas o sólo a la primera imagen según `images` (`show`/`first`/`all`). |
| `applyView()` | [L3028](syosetu-wct-reader.user.js#L3028) | Pinta EL ESTADO GLOBAL: tema claro, `--wct-fs`, `--wct-lh`, `data-*` de lectura, carga de fuente, imágenes, ancho, clases `mode-*` y `hide-titles`. Se llama al arrancar y tras cambiar ajustes. |
| `status(msg, isErr)` | [L3044](syosetu-wct-reader.user.js#L3044) | Mensaje breve flotante `.wct-status` (se usa para «Cargando índice…», errores de fuentes, etc.). |
| `buildRopts(panel)` | [L3050](syosetu-wct-reader.user.js#L3050) | Construye el panel «Opciones de lectura»: presets, tamaño, fuente, ajuste fino, anti-spoilers y tema. Cablea clics, sincronización de botones, reset, Escape, cierre al pulsar fuera y revelado de imágenes borrosas; un `MutationObserver` vuelve a marcar imágenes nuevas. |

`isLightTheme()` considera `light` o `system` con
`prefers-color-scheme: light`; un listener de `matchMedia` reaplica cuando
cambia el sistema.

### 10.5 `shell(innerHTML, brandText)` ([L3114](syosetu-wct-reader.user.js#L3114))

Es el esqueleto HTML común de índice y capítulo:

```
.wct-top         barra fija con logo/enlace al índice y botón ☰ de ajustes
innerHTML        contenido propio de la página (hero/lista o capítulo)
.wct-ropts       panel de opciones de lectura (oculto)
.wct-fab.l       botón flotante que abre/cierra opciones de lectura
.wct-fab.r       botón «volver arriba»
.wct-status      mensajes flotantes
.wct-modal       modal de ajustes
```

Al terminar: guarda `statusEl`, llama a `buildSettings()` y `buildRopts()` y
delega los clics de `[data-act]`: `settings` abre el modal, `top` hace scroll
suave arriba, `theme` alterna oscuro/claro y `ropts` abre/cierra las opciones
de lectura.

---

## 11. Panel de ajustes

Sección [L3143](syosetu-wct-reader.user.js#L3143)–[L3619](syosetu-wct-reader.user.js#L3619).
`buildSettings(modal)` ([L3168](syosetu-wct-reader.user.js#L3168)) construye el
formulario y le asocia toda la lógica.

### 11.1 Campos

- **Traducción**: `lang`, `provider`, `deeplKey`, `llmUrl`, `llmKey`,
  `llmModel`, `anthKey`, `anthModel`, `dsKey`, `dsModel`, `arcNames`,
  `trMode`, `showAds`, `sidebar`, `keepTr`, `autoTranslate`, `uiLang`.
- **Lectura**: `mode`, `theme`, `width` (rango 520–1200). Tamaño, fuente,
  interlineado, etc. se ajustan en el panel flotante de opciones de lectura.
- **Fuentes propias**: `useSources`, lista y formulario de alta
  (`details.wct-src-add` con `[data-f]` según el tipo), botones por fuente.
- **Glosario**: `textarea[name=glossary]`.
- Botones: «Ver página original» (`data-s=original`), «Borrar caché»
  (`data-s=cache`), «Cerrar» (`data-s=close`), «Guardar y traducir»
  (`data-s=apply`).

Los valores de proveedor muestran sólo su bloque (`data-prov`) mediante el
atributo `data-provider` del `.wct-panel`.

### 11.2 Live-input y guardado

- `input` en `mode`, `theme`, `fontSize`, `lineHeight`, `width` actualiza `S`,
  guarda y llama a `applyView()` en vivo; `provider` cambia sólo el bloque
  visible.
- «Guardar y traducir»: copia todo `[name]` del panel a `S` (checkbox →
  booleano, range → número, texto → recortado), guarda; si cambiaron las
  fuentes o la vista (`lang`, `arcNames`, `uiLang`, `showAds`, `sidebar`)
  recarga; si cambiaron idioma/proveedor/glosario/modelos llama a
  `onRetranslate(changed)` (traducción del índice o del capítulo).
- Al cerrar: si se tocaron fuentes, recarga la página. `closeModal` queda en
  `closeSettings` (lo usa Escape).

### 11.3 Gestión de fuentes

| Pieza | Línea | Qué hace |
|---|---|---|
| `renderSourceList()` | [L3329](syosetu-wct-reader.user.js#L3329) | Pinta cada fuente con nº de orden, nombre, tipo, idioma, política, contador de docs y botones ↑ ↓ Activar/Desactivar ✎ ⟳ 🗑. |
| `field(n)` | 3324 | Lee el campo `[data-f=n]` del tipo de fuente seleccionado (o de los campos comunes del alta). |
| `fillSource(src, btn, isNew)` | [L3353](syosetu-wct-reader.user.js#L3353) | Ejecuta el escáner correcto (carpeta vinculada, carpeta local, u otro `scanSource`), muestra mensajes de progreso/resultado y devuelve el resultado o `null`. |
| `[data-s="src-add"]` | 3492 | Valida URL/repositorio, crea el objeto fuente con `id: 's'+Date.now().toString(36)`, lo escanea, lo añade a `S.sources`, activa `useSources`, guarda y recarga la lista. |
| `[data-sa]` | 3514 | `up`/`down` reordenan (prioridad), `toggle`, `refresh` reescanea, `del` pide confirmación y borra con `DB.clearSource`, `edit` muestra un textarea para la lista de portadas o, en `webindex`, las opciones del sitio con «Probar» y «Guardar y volver a escanear»; `export` copia la configuración. |
| `formSource()` | [L3465](syosetu-wct-reader.user.js#L3465) | Lee el formulario «Añadir fuente» y devuelve `{ src }` o `{ error }`; lo usan «Añadir fuente» y «🔍 Probar». |
| `previewSource(src, box, btn)` / `previewHTML(docs, r)` | [L3414](syosetu-wct-reader.user.js#L3414) / [L3388](syosetu-wct-reader.user.js#L3388) | «🔍 Probar»: escanea con un id temporal (`preview-…`), resume lo detectado (capítulos por arco con ejemplos, sin reconocer, portadas) y borra los docs temporales. Disponible para `http`, `github`, `catalog`, `webindex` y `covers`. |
| `exportSource(s)` | [L3431](syosetu-wct-reader.user.js#L3431) | Botón ⇪: copia `{ wctSource:1, type, name, lang, policy, cfg }` en JSON al portapapeles, **sin el token** ni campos vacíos. |
| `importSource(text)` | [L3439](syosetu-wct-reader.user.js#L3439) | «📋 Importar una configuración»: valida el JSON y sólo **rellena el formulario** (no añade ni escanea nada). Rechaza `folder`/`local` y tipos desconocidos; ignora `token`. |

`addBackButton()` ([L3601](syosetu-wct-reader.user.js#L3601)): al pulsar «Ver
página original» se quita `wct-on`, se oculta `root` y se añade un botón fixed
«✦ Volver a Witch Cult Reader» que restaura el lector.

---

## 12. Página de capítulo

Sección [L3620](syosetu-wct-reader.user.js#L3620)–[L4148](syosetu-wct-reader.user.js#L4148).

### 12.1 Extraer el capítulo

`paraData(p)` ([L3665](syosetu-wct-reader.user.js#L3665)): clona el párrafo,
quita `<rt>`/`<rp>` (furigana) para el texto a traducir, guarda el
`innerHTML` original, marca `img` y `blank`. `img` implica `text=''`.

`extractChapter()` ([L3673](syosetu-wct-reader.user.js#L3673)):

- `num = +mCh[2]` (nº de episodio en la URL).
- Títulos: `.p-novel__title` / `.novel_subtitle` / primer trozo de
  `document.title`; novela: `.c-announce a…` / `.contents1 a` / resto de
  `document.title`; número visible: `.p-novel__number` / `#novel_no`.
- Bloques: prefacio (`.p-novel__text--preface` o `#novel_p`), cuerpos
  (`.p-novel__text` menos prefacio y nota final; respaldo `#novel_honbun`, o
  los padres de los `p[id^="L"]`), y nota final
  (`.p-novel__text--afterword` o `#novel_a`). Sólo toma `:scope > p` de cada
  bloque, convertidos con `paraData`.
- Navegación: `a.c-pager__item--before` / `a.c-pager__item--next`, con
  respaldo por texto japonés `前へ` / `次へ`.
- Devuelve `{ num, novelTitle, subtitle, number, blocks, prev, next }`.

### 12.2 Pintar el capítulo

`renderChapter()` ([L3703](syosetu-wct-reader.user.js#L3703)) hace, en orden:

1. `extractChapter()`, guarda `navPrev`/`navNext`, apunta `last:ncode = num`
   en GM (para «Continuar leyendo»).
2. `parseTitle(d.subtitle)` → `pt`; si no tiene arco, `arcOfEpisode(num)`.
   `subSrc = pt.inner`; `subLabel = prefixLabel(pt)`.
3. `lines = [novelTitle, subSrc]`; recorre los bloques y, por cada párrafo:
   - vacío → `<div class="wct-blank">`;
   - con imagen → `<div class="wct-p"><div class="o">HTML</div></div>` (no se
     traduce);
   - texto → `lines.push(text)` y `<div class="wct-p" data-i="i"><div
     class="t"></div><div class="o">HTML original</div></div>`.
   Cada bloque es `.wct-text`; prefacio y nota final van dentro de `.wct-note`
   con su título; los bloques se separan con el separador
   `△▼△▼△▼△`.
4. Arma con `shell(...)`: migaja con arco, título `.wct-tr-title`, meta,
   huecos de anuncios, créditos MT/fuente/raw, banner de fuentes, barra de
   traducción, navegación anterior/siguiente, `.wct-source-view` (vacío),
   `.wct-mt-view` (el HTML de los párrafos), soporte al sitio original y
   huecos de anuncios.
5. `placeAds()`, `buildSidebar([d.num])`, título de pestaña y `applyTitle()`.

### 12.3 Las tres vistas

`view` empieza en `'mt'`; `setView(v)` ([L3895](syosetu-wct-reader.user.js#L3895))
actualiza `view`, las clases `.view-source`/`.view-raw` de `root`, el selector
del banner, `applyTitle()` y `applyMode()`.

- **`mt`**: se ve `.wct-mt-view` con la traducción automática en `.t` y el
  japonés original en `.o`. Según `S.mode`: `tr` oculta `.o` en párrafos ya
  traducidos (`has-t`), `bi` lo muestra pequeño debajo, `orig` oculta `.t`.
- **`source`**: se ve `.wct-source-view` con tu archivo. `setupSourceTranslator`
  envuelve cada bloque en `.st` (traducción) y `.so` (original); las mismas
  clases `mode-*` deciden qué se ve. `.wct-mt-view` se oculta con CSS.
- **`raw`**: no es una vista separada de HTML: añade `.view-raw` para mostrar
  directamente los `.o` japoneses de `.wct-mt-view` (`.t` se oculta). El
  botón «Ver traducción» vuelve a `mt`.

El título (`mtTitle`, `srcTitle`, `srcTitleTr`) se elige en `applyTitle()`:
fuente traducida → fuente → MT para `source`; subtítulo japonés para `raw`;
`mtTitle` para `mt`.

### 12.4 Traducción automática del capítulo

- `cacheKey()` = `ch:v2:${ncode}/${d.num}:${S.provider}:${S.lang}:${hash(S.glossary)}`
  (sólo si `S.keepTr`).
- `nodes` = `Map i → .wct-p[data-i]`.
- `fill(result, indices)` aplica las traducciones: `i=0` título de la novela
  (`.wct-tr-inline .t`), `i=1` título del capítulo (actualiza `mtTitle` y el
  título de la pestaña si la vista es `mt`), resto `.t` + clase `has-t`.
  `resetTr()` limpia todo.
- `newMT()` ([L3788](syosetu-wct-reader.user.js#L3788)): mata el traductor MT
  anterior, actualiza la etiqueta del motor y crea
  `makeTranslator({items: lines, cacheKey: S.keepTr ? cacheKey() : null, sl:
  'ja', apply: fill, mark: pending, onState: drawBar si vista mt/raw})`.
- `activeTC()` devuelve `srcTC` en `source`, `null` en `raw` y `mtTC` en `mt`.
- **Armado**: `ARM = 'wct-tr-on'` en `sessionStorage`. `applyMode()`
  ([L3805](syosetu-wct-reader.user.js#L3805)) no traduce nada si `!armed()`;
  al pulsar «Traducir» se ejecuta `arm(true)` cuando el modo no es manual.
  Consecuencia práctica: aunque elijas «Todo al abrir» o «Al ir leyendo», la
  primera vez hay que pulsar el botón; después esos modos actúan solos en los
  demás capítulos de la misma pestaña hasta «Detener» (`arm(false)` +
  `pause()`).
- `applyMode()` decide: vista `raw` o `S.mode==='orig'` en `mt` → no traduce;
  fuente `asis` → espera botón; `cleared` → espera botón; sin armar → espera
  botón; `trMode==='auto'` → `tc.all()`; `'scroll'` → `startLazy(tc)` (título
  siempre + párrafos visibles con margen de 900 px); `'manual'` → no pide.
- `drawBar(st)` ([L3821](syosetu-wct-reader.user.js#L3821)) pinta la barra
  (motor, idioma, modo, progreso, espera de Google, error, aviso de fuente
  «tal cual», botones Raw/Ver traducción, Quitar traducción, Detener,
  Traducir / Traducir el resto / Seguir traduciendo al leer). En `source` sin
  `srcTC` muestra «Cargando tu fuente…» y Raw.
- Cambios en la barra:
  - modo → `S.trMode`, guarda, `cleared=false`, `applyMode()`.
  - motor → `S.provider`, guarda, avisa si falta clave, `retranslate(true)`.
  - idioma → `S.lang`, guarda, `trNow = location.pathname`, recarga; al
    volver, `once` hace traducir este capítulo una vez.
  - clic en Traducir: si está en raw vuelve a mt; `cleared=false`; si
    `S.mode==='orig'` y vista mt la pasa a `tr`; arma si el modo no es manual;
    en scroll arranca `lazy`, si no `all()`.
  - Detener → `arm(false)` + `pause()`.
  - Quitar traducción → `clearTranslation()` ([L3856](syosetu-wct-reader.user.js#L3856)):
    mata el traductor, borra la caché GM de este capítulo (MT) o de esta
    fuente, restaura los textos originales y deja todo listo para volver a
    traducir; marca `cleared=true` para no reanudar solo.
- `retranslate(changed)` ([L3885](syosetu-wct-reader.user.js#L3885)): si
  cambiaron motor/glosario/modelo recrea MT y limpia; si hay fuente visible y
  cambió algo, la vuelve a leer (`showSource`); después `applyMode()`.

### 12.5 Fuentes propias dentro del capítulo

Variables locales: `srcHit` (candidato mostrado), `cands` (candidatos),
`loadToken` (descarta cargas viejas), `banner`, `prevView`, `partInfo`.

- `getPart()`: para el episodio actual calcula `episodePart(subtitle, num,
  eplist)` (éste sólo si el título no es un capítulo normal); lo guarda en
  `partInfo`.
- `drawBanner(note)` ([L3915](syosetu-wct-reader.user.js#L3915)): selector de
  candidatos + opción Raw, enlace «Leer en su sitio» si existe, botones
  «Mi fuente»/«Raw»/«🔍 Buscar archivo» y nota opcional. Si no hay
  candidatos, dice que no encontró el capítulo.
- `showSource(hit, force)` ([L3929](syosetu-wct-reader.user.js#L3929)):
  1. `token = ++loadToken`, pone «Cargando tu fuente…».
  2. `readDoc(hit.src, hit.doc, part)` con la posible `section` elegida a mano.
  3. Si llegó otra carga mientras tanto (`token !== loadToken`) sale sin pintar.
  4. Pinta el HTML, guarda `srcTitle`. Idioma declarado vs detectado:
     `detectLang(box.textContent)` manda sobre la etiqueta si discrepan. `sl` =
     idioma de origen; `srcAuto = policy !== 'asis'`; `needTr = sl != S.lang`.
  5. Rellena créditos de la fuente (nombre, idioma, motor, ruta del archivo,
     enlace a `originalPage`) y el recuadro de apoyo al sitio original.
  6. Si hay que traducir, `setupSourceTranslator(box, hit, sl, token)`; si no,
     mata `srcTC`. Si la vista es `source`, `applyMode()`.
- `setupSourceTranslator(box, hit, sl, token)` ([L3959](syosetu-wct-reader.user.js#L3959)):
  elige bloques `p, li, h1–h6, blockquote, figcaption` que no contengan otros
  bloques ni imágenes y tengan al menos dos letras (tras quitar URLs y
  «source url»). `all = [srcTitle, ...textos]`; `cacheKey = 'src:v2:' +
  doc.id + ':' + doc.ver + ':' + S.lang + ':' + S.provider + ':' +
  hash(glosario)` (nunca si `doc.file` o `!S.keepTr`). Crea `makeTranslator`
  que al aplicar envuelve el bloque una sola vez en `.st`/`.so` y escribe la
  traducción en `.st`; el índice 0 es el título. `srcEls` guarda `[k+1,
  bloque]` para el modo scroll (`always=[0]`).
- `useCandidate(i, remember)` ([L3986](syosetu-wct-reader.user.js#L3986)):
  prueba primero `i` y luego los demás; por cada uno: `srcHit = cands[k]`,
  banner, vista `source`, `showSource`. Si funciona y `remember`, guarda
  `pick:ncode:n = doc.id`. Si falla:
  - si el error trae `sections` y el vínculo es manual → selector de sección
    en el banner (`.wct-sec-pick`) y vuelta a `mt`;
  - si es `NeedPermission` → botón «Permitir acceso» (`data-perm`);
  - el resto se acumula en `fails`.
  Al agotar todos: vuelve a `mt` y muestra un mensaje («ninguna compilación
  trae este episodio» o el primer error real).
- `openFinder()` ([L4036](syosetu-wct-reader.user.js#L4036)): modal con
  búsqueda por nombre/ruta (`searchDocs`, con `debounce` de 200 ms). Al elegir
  un resultado guarda `link:ncode:n = {id, section:''}` (vínculo manual), lo
  antepone a `cands` y lo muestra. Permite «Quitar vínculo manual» y «Abrir un
  archivo del equipo…» (input file; pide idioma con `prompt`; el archivo vive
  sólo en esta visita como `doc.file`).
- Eventos del banner: `<select class="wct-src-pick">` cambia entre candidatos
  o Raw; `.wct-sec-pick` guarda la sección en `link:ncode:n`; botones
  `data-v` cambian de vista y recuerdan Raw con `pick:ncode:n = 'raw'`;
  `data-find` abre el buscador; `data-perm` pide permiso y reintenta.
- Al final de `renderChapter`:
  `onRetranslate = retranslate`; si hay arco, `ensureArcTranslations`; `newMT()`
  (pinta caché sin traducir nada nuevo); gestión del `trNow` de una sola
  vez; si hay fuentes activas busca candidatos (`findCandidates`) y usa el
  primero salvo que la preferencia sea Raw; si no hay fuentes, `kick()` y
  listo.

### 12.6 Notas sobre las claves de caché

Las claves de caché no incluyen el modelo de IA: `ch:v2:…` y `src:v2:…` usan
proveedor + idioma + glosario (+ doc y versión en fuentes). Cambiar de modelo
sin cambiar de proveedor no invalida la caché por sí solo; para forzar
traducción nueva está «Quitar traducción» (capítulo) o «Borrar caché»
(Ajustes). Tampoco incluyen el texto del prompt: si lo editas, sube el prefijo
de versión de la clave (`ch:v2` / `src:v2` / `idx:`) o borra la caché.

---

## 13. Página de índice

Sección [L4149](syosetu-wct-reader.user.js#L4149)–[L4508](syosetu-wct-reader.user.js#L4508).

### 13.1 Extracción y pintura inicial

- `extractIndex(doc)` ([L4174](syosetu-wct-reader.user.js#L4174)): recorre
  `.p-eplist__chapter-title, .chapter_title, a.p-eplist__subtitle,
  dd.subtitle > a`. Los enlaces son episodios `ep` con `{title, href, n,
  date, edited}` (fecha del bloque `.p-eplist__update/.long_update`, `edited`
  si aparece 改); el resto son encabezados `ch`. Si no encuentra nada, usa
  como respaldo todos los enlaces `^/ncode/N/?$`.
- `totalPages(doc)` ([L4194](syosetu-wct-reader.user.js#L4194)): mayor `?p=N`
  de los paginadores; mínimo 1.
- `renderIndex()` ([L4200](syosetu-wct-reader.user.js#L4200)):
  - título, autor y resumen de la página (quita botones «leer más» y
    `続きを読む`, parte por líneas no vacías);
  - `items = extractIndex(document)`, `curPage` del parámetro `p`,
    `pages = totalPages`, `lastRead = GM last:ncode`;
  - `shell(...)` con hero (libro, título, autor, título original, interruptor
    de tema), «Continuar leyendo: Episodio N ›» si hay `lastRead`, resumen
    colapsable con botón «Leer más ▾», huecos de anuncios, `hr`, sección
    `.wct-anime` oculta, barra de herramientas (ocultar títulos, «Cargar los N
    índices» si hay paginación, «Traducir»), `.wct-arcnav`, `.wct-arc-head`
    oculto, `.wct-chapters`, `.wct-pager` y anuncios inferiores;
  - `document.title = title`; `placeAds()`; `buildSidebar`; guarda
    `pageItems = items`, `arcView = 0`.

### 13.2 Lista, índice completo y arcos

- `trSrc(it)` ([L4253](syosetu-wct-reader.user.js#L4253)): texto que se traduce de un item: `inner` si
  `parseTitle` lo reconoce; `null` para encabezados de arco (se traducen por
  `ensureArcTranslations`); si no se reconoce, el título tal cual.
- `rememberArcs(list)`: guarda en `arcja:ncode` los nombres japoneses de arco
  vistos (`parseTitle → kind 'arc'`).
- `drawList(list)` ([L4267](syosetu-wct-reader.user.js#L4267)): recorre los
  items y pinta:
  - encabezados `.wct-section-title` con `prefixLabel` + nombre del arco
    (`arcNameHTML`), y añade `<div class="wct-arc-img" data-arcimg="N">` para
    las portadas;
  - episodios en `ul.wct-list`: `<li data-n data-t class="last-read?">` con
    enlace, etiqueta (`prefixLabel`), título con `data-k="e:…"` para la
    traducción, fecha y marca «(edit.)»;
  - llama a `fillArcImages(listEl)`.
- `drawPager(all)` ([L4294](syosetu-wct-reader.user.js#L4294)): si `all` es
  verdadero (p. ej. en vista de arco) no pinta paginador; si no, enlaces
  `?p=N`.
- `drawArcNav(groups)` ([L4382](syosetu-wct-reader.user.js#L4382)): botones
  numerados de arco. Sin grupos (aún no hay índice completo) usa los arcos de
  la caché `fullidx`, los nombres japoneses guardados y la tabla conocida.
- `showArc(n)` ([L4393](syosetu-wct-reader.user.js#L4393)):
  1. `arcView = n`, `drawAnime()` (oculta la sección de anime en vista de arco),
     estado «Cargando índice…».
  2. `getFullIndex({have, onProgress})`; si se cambió de arco mientras tanto,
     descarta.
  3. `arcGroups(full)`, `rememberArcs(full)`, `drawArcNav(groups)`.
  4. Busca el grupo `n`; si no existe, mensaje «este arco aún no aparece en el
     índice» y lista vacía.
  5. Pinta `.wct-arc-head`: enlaces al arco anterior/siguiente, «Índice
     completo» (`href="#"`), recuento de episodios, rango de nº de episodio y
     fechas, y botón «🖼 Imagen del arco…».
  6. `items = g.items`, `drawList`, `drawPager(true)`, quita 📚, vuelve a
     `markAvailable()`, traduce (si `autoTranslate`) o aplica la caché, y hace
     scroll hasta la barra de arcos.
- `showAll()` ([L4443](syosetu-wct-reader.user.js#L4443)): vuelve a la página
  original (`pageItems`), oculta la cabecera de arco, redibuja y vuelve a
  marcar disponibilidad.
- `hashArc()` lee `#arc=N`; `hashchange` llama a `showArc` o `showAll`. Al
  arrancar, si la URL trae hash de arco se abre con `setTimeout`; si no, se
  lanza `getFullIndex` en segundo plano para completar la barra de arcos.

### 13.3 Portada de arco

El botón «🖼 Imagen del arco…» abre un `prompt` numerado:
1. archivo del equipo → se guarda en `DB` como `arcimg:ncode:n` y el mapa GM
   `arcimg:ncode[n] = { local:true, name }`;
2. URL → `{ url }` (valida `https?://`);
3. automática → borra la entrada y vuelve a buscar en las fuentes (avisa si
   no encuentra);
4. ninguna → `{ hidden:true }`.

Después borra `arcImgCache[n]` y repinta con `fillArcImages(root)`.

### 13.4 Traducción del índice

- `cacheName()` = `idx:${ncode}:${S.provider}:${S.lang}:${hash(S.glossary)}`;
  el mapa es `{ [hash(texto)]: traducción }`.
- `applyCached(map)` recorre todos los `[data-k]`: `title` → título de la
  novela; `sumN` → `summary[N]`; `e:…`/`h:…` → el texto tras el prefijo.
- `restoreOrig()` repone todos los textos originales.
- `translateIndex(force)` ([L4362](syosetu-wct-reader.user.js#L4362)):
  si `S.mode==='orig'` restaura y sale. Si no, toma el mapa (vacío si
  `force`), pide `ensureArcTranslations` para los encabezados de arco, reúne
  `[title, ...summary, ...items.map(trSrc)]`, calcula los textos únicos que
  faltan, aplica lo cacheado y, si queda algo, llama a `translateLines` con
  `onChunk` que acumula en el mapa y repinta en vivo, y `onProgress` que
  escribe «Traduciendo índice… d/t» en `status()`. Guarda la caché y, si hubo
  errores, muestra el primero.
- `onRetranslate(changed)` → si cambió algo restaura los originales y vuelve a
  traducir; lo usa el panel de ajustes.
- `S.autoTranslate` decide si se llama al arrancar (por defecto sí). El botón
  «Traducir» de la barra llama a `translateIndex(false)`.

### 13.5 Marcas 📚 y fuentes

`markAvailable()` ([L4303](syosetu-wct-reader.user.js#L4303)):

- Si hay fuentes activas, avisa con un banner si alguna no tiene docs
  indexados (`DB.countOf(src.id) === 0`) y ofrece abrir Ajustes.
- `avail = availableKeys()`, `ranges = availableRanges()`.
- Si la lista tiene interludios/finales (`幕間|終幕`), pide `getEpList` para
  poder contar ordinales.
- Por cada `li[data-n]`: calcula `episodeKey(title, n, eplist)`; si hay
  nombres en `avail`, los usa; si no y es un capítulo, busca rangos de
  compilación que cubran `(arco, número)` y usa «fuente (compilación)».
- Inserta después del enlace un `<span class="wct-src-badge"
  title="En tus fuentes: …">📚</span>`.

Al final de `renderIndex`, un bloque en segundo plano reescanea las fuentes
web con más de un día (ver § 7.4) y vuelve a llamar a `markAvailable()`.

### 13.6 «¿Viste el anime?»

`drawAnime()` ([L4453](syosetu-wct-reader.user.js#L4453)): si la novela no
tiene entradas en `ANIME_BY_NOVEL` o hay un arco abierto, oculta la sección.
Si no, pinta una tarjeta por temporada (`season`) con la portada del arco
(`data-arcimg`), el texto «Tras la temporada N» y el destino:

- si la entrada tiene `ch`, busca el episodio de ese arco/capítulo en la
  caché `fullidx` y enlaza a `/${ncode}/${ep}/`; si no lo encuentra usa `x.ep`;
- si no, enlaza a `#arc=${x.arc}`.

Se vuelve a pintar en `hashchange`.

### 13.7 Botones y paginación

El `click` delegado en `root`:

- `.wct-more`: despliega/colapsa `.wct-summary` y cambia el texto entre «Leer
  más ▾» y «Leer menos ▴».
- `[data-x="hide"]`: alterna `S.hideTitles`, guarda y aplica vista.
- `[data-x="tr"]`: traduce el índice ya.
- `[data-x="all"]`: botón «Cargar los N índices». Descarga todas las páginas
  (`?p=1…pages`, 3 en paralelo; reutiliza la actual), las concatena, elimina
  encabezados de capítulo repetidos entre páginas, redibuja la lista completa,
  quita el botón, vuelve a marcar fuentes y traduce. Es equivalente al índice
  completo que usa `showArc`, pero aplicado a la vista normal.

Al final, si `S.autoTranslate`, se llama a `translateIndex(false)`.

---

## 14. Arranque y errores

Al final del archivo ([L4509](syosetu-wct-reader.user.js#L4509)):

```js
try {
  if (isChapter) renderChapter(); else renderIndex();
} catch (e) {
  console.error('[WCT] Error, restaurando página original', e);
  document.documentElement.classList.remove('wct-on');
  root.remove();
}
```

- Es el único punto de entrada; el resto de funciones son declaraciones.
- El `catch` sólo cubre errores **síncronos** del renderizador. Las promesas
  (traducciones, escaneos, lectura de archivos) tienen sus propios `catch` y
  muestran el error en la barra/estado o en consola con el prefijo `[WCT]`.
- Si el script se desactiva (`S.enabled === false`) sale antes de definir la
  mayoría de helpers, justo después de registrar los comandos del menú de
  Tampermonkey:
  - «❌ Desactivar / ✅ Activar Witch Cult Reader» → invierte `S.enabled`,
    guarda y recarga.
  - «🗑 Borrar caché de traducciones» → `clearCache()`.

---

## 15. Persistencia: qué se guarda y dónde

### 15.1 Claves de `GM_setValue` / `GM_getValue`

| Clave | Escrita/leída en | Contenido |
|---|---|---|
| `settings` | `save()` / carga de `S` | Todo el objeto de ajustes `S`. |
| `trNow` | barra del capítulo → `renderChapter` | `location.pathname` para traducir una vez ese capítulo tras cambiar el idioma. Se borra al consumirla. |
| `last:${ncode}` | `renderChapter` / `renderIndex` | Número del último episodio abierto («Continuar leyendo»). |
| `ch:v2:${ncode}/${ep}:${provider}:${lang}:${hash(glosario)}` | traducción automática del capítulo | Array de traducciones por índice de `lines` (incluye títulos). |
| `src:v2:${doc.id}:${doc.ver}:${lang}:${provider}:${hash(glosario)}` | traducción de una fuente | Array de traducciones por bloque; `[0]` es el título. |
| `idx:${ncode}:${provider}:${lang}:${hash(glosario)}` | índice y barra lateral | Mapa `{ hash(texto): traducción }`. |
| `eplist:${ncode}` | `getEpList`, `getFullIndex` | `{ max, items:[{n,title}], at }`. |
| `fullidx:${ncode}` | `getFullIndex` | `{ items:[{type,title,href,n,date,edited}], at }`; TTL de 6 h. |
| `arcja:${ncode}` | `rememberArcs` | `{ [n]: nombre japonés del arco }`. |
| `arcen:${ncode}` | `ensureArcTranslations` | `{ [n]: nombre en inglés }`. |
| `arcs:${ncode}:${lang}:${provider}` | `ensureArcTranslations` | `{ [n]: nombre en el idioma de lectura }`. |
| `arcimg:${ncode}` | portadas manuales | `{ [n]: {url} }`, `{ [n]: { local:true, name } }` o `{ [n]: { hidden:true } }`. |
| `link:${ncode}:${n}` | buscador/sección manual | Id del doc o `{ id, section }` asignado a mano al episodio. |
| `pick:${ncode}:${n}` | elección de fuente/raw | Id del doc preferido o `'raw'`. |
| `ten:${hash(título)}` | `titleEnOf` | Título japonés traducido al inglés (para emparejar interludios). |
| `tja:${hash(texto)}` | `toJaMany` | Título inglés traducido al japonés (para el mismo emparejamiento). |

`clearCache()` borra sólo las claves que empiezan por `ch:`, `idx:` o `src:`.
No borra `settings`, el índice de syosetu, los nombres de arcos, las
preferencias `link:`/`pick:`, las cachés `ten:`/`tja:` ni IndexedDB.

### 15.2 `sessionStorage`

| Clave | Uso |
|---|---|
| `wct-tr-on` | `'1'` cuando el usuario ha armado la traducción automática en esta pestaña (modos auto/scroll). También se pone al cambiar el idioma desde la barra (`trNow`) si el modo no es manual. Sólo se borra al pulsar Detener; cambiar de modo no lo borra. |

### 15.3 IndexedDB `wct-reader` (versión 3)

Ver § 7.3. Resumen:

- `docs`: índice de archivos/imágenes por fuente; se borra y reescribe al
  escanear una fuente. No contiene texto de la obra.
- `content`: copias `File`/`Blob` (sólo fuentes `local` y portadas subidas a
  mano). Claves: `doc.id` o `arcimg:${ncode}:${n}`.
- `handles`: `FileSystemDirectoryHandle` por id de fuente (`folder`).

### 15.4 Datos en memoria (se pierden al recargar)

- `arcImgCache` (URLs/promesas de portadas), `GQ` (cola de Google),
  `_gl`/`_glSrc` (glosario compilado), `partInfo`, `cands`, `srcHit`,
  `mtTC`/`srcTC` y todo el estado de `renderChapter`/`renderIndex`.
- Un archivo abierto a mano con «Abrir un archivo del equipo…» sólo vive en
  `doc.file` durante la visita; no se guarda.

---

## 16. Recetas y trampas al modificar el script

### 16.1 Añadir o cambiar un texto de interfaz

Escribe la clave en español y añádela a `UI_EN` (cadena exacta) o a
`UI_EN_RE` (regex con grupos) en la sección de idioma. No hace falta tocar
`localize()`/`watchI18n()`: los nodos nuevos se traducen solos. Recuerda que
los textos dentro de `I18N_SKIP` (contenido de lectura) no se traducen por
diseño.

### 16.2 Añadir un motor de traducción

Busca todos los puntos que enumeran proveedores:

1. `DEFAULTS` (si necesita clave/modelo/URL), `S.provider` y el `<select
   name="provider">` de `buildSettings` con su bloque `data-prov`.
2. `providerLabel` y `PROV`/`hasKey` dentro de `renderChapter` (barra del
   capítulo).
3. `translateBatch` (despacho), `LIMITS` (tamaño de lote) y la función
   `xxxBatch` que llame a `http()`; para IA, usa `llmPrompt`/`parseArr` y
   decide si cae a Google.
4. `@connect` en la cabecera de metadatos para el dominio del API.
5. La comparación `before` de «Guardar y traducir» (en `buildSettings`) para
   que un cambio de modelo/clave dispare `onRetranslate`.
6. Las claves de caché (`ch:v2`, `src:v2`, `idx:`) incluyen proveedor, idioma
   y glosario, pero no modelo ni prompt: si cambias el prompt, sube la
   versión (`v2` → `v3`) o borra la caché; si quieres invalidez por modelo,
   añádelo a la cadena de la clave.

### 16.3 Añadir un tipo de fuente

1. Añade la entrada en `SRC_TYPES` (etiqueta en español; su traducción en
   `UI_EN`).
2. Implementa un `scanX(src)` que devuelva `entries` y termine con
   `buildDocs(src, entries)` + `await DB.replaceDocs(src.id, docs)` y devuelva
   `{ files, docs, total }`. Despáchalo en `scanSource`.
3. Añade campos en el formulario `details.wct-src-add` (`<div data-t="tipo">
   ...<input data-f="...">`), su lectura en el manejador `[data-s=src-add]` y,
   si es web, ten en cuenta el reescaneo diario de `renderIndex`.
4. Si el contenido necesita una forma de lectura distinta, toca `loadRaw`,
   `loadBlob` y/o `readDoc`.

### 16.4 Cambiar el emparejamiento de archivos

Los patrones están en `fileKey`/`arcOfImage` (bloque entre `KEYS-START` y
`KEYS-END`) y el emparejamiento en `episodeKey`, `findCandidates`,
`availableKeys`/`availableRanges` y `markAvailable`. Tras cambiar el formato
de claves hay que reindexar las fuentes (⟳) porque `keyStr` está guardado en
IndexedDB.

### 16.5 Añadir o cambiar una opción de lectura

1. Añádela a `RO.keys` y `RO.values` (o a `presets`), y a `roDefaults()` si
   hace falta. `roGet()` ya valida contra `RO.values`.
2. Añade el control en `buildRopts` (usa `data-ro="clave"` o
   `data-preset="..."`), y si es un tratamiento CSS nuevo, aplícalo en
   `applyView()` como `data-*`/variable/clase.
3. Escribe las reglas en el bloque CSS correspondiente (preferiblemente
   usando `#wct-root[data-x=...]`).

### 16.6 Trampas conocidas

- **No metas comentarios JS dentro de las plantillas de CSS/HTML.** El CSS
  vive en un template literal; los `<div ...>` y los mensajes de interfaz
  también. Un `/* ... */` o `//` dentro se renderiza tal cual o rompe la
  salida.
- **Escapa siempre los datos externos con `esc()`** al construir HTML
  (títulos, rutas, URLs, mensajes de error de fuentes). El texto que va por
  `textContent` no lo necesita.
- **No muevas los anuncios en el DOM**: `placeAds()` depende de dejarlos en su
  sitio y superponerlos; moverlos recargaría sus iframes.
- **`ncode` y `root` se definen en `ESQUELETO COMÚN`**. Las funciones que los
  usan están declaradas antes, pero sólo se pueden invocar después (no los
  uses en constantes que se evalúen al cargar).
- **`S.reader` es un objeto anidado**: `Object.assign({}, DEFAULTS,
  GM_getValue(...))` es superficial; los valores inválidos se normalizan en
  `roGet()`. Al guardar cambios usa `S.reader = Object.assign(roGet(),
  patch)` como hacen `setR`/el interruptor de la barra lateral.
- **Dos modos distintos**: no confundas `S.mode` (qué mostrar) con `S.trMode`
  (cuándo traducir) ni con el modificador local `view` (`mt`/`source`/`raw`).
- **Los helpers de idioma**: `tr()` es para la interfaz; `L()`/`prefixLabel`/
  `arc*` son para el contenido de lectura. No mezcles ambos en una clave.
- **Caché**: `clearCache()` no lo borra todo (ver § 15.1); si añades una caché
  nueva con prefijo propio, considéralo o amplía `clearCache`. Las cachés de
  traducción no se invalidan solas al cambiar de modelo ni de prompt.
- **`/*KEYS-START*/` y `/*KEYS-END*/`** deben conservarse tal cual: marcan el
  bloque de emparejamiento. Los banners `/* ===== ... ===== */` son
  comentarios normales.
- **`@version`**: si publicas cambios sube la versión del bloque de
  metadatos; Tampermonkey usa `@updateURL`/`@downloadURL` para actualizar.
- **Dependencias de red**: los `@connect` de la cabecera permiten los dominios
  de los motores; `@connect *` cubre las fuentes configuradas por el usuario.
  Tampermonkey pedirá permiso por dominio la primera vez.

---

## 17. Comprobaciones antes de publicar

1. **Sintaxis**: `node --check syosetu-wct-reader.user.js`.
2. **Que un cambio de comentarios no altere la lógica**: `git diff
   --unified=0` debe mostrar sólo líneas añadidas/quitadas que sean
   comentarios o espacios (o revisar a mano las que no).
3. **Prueba manual en el navegador** con Tampermonkey activado:
   - índice: carga, tema claro/oscuro, resumen, barra lateral y buscador;
     «Ocultar títulos»; paginador; «Cargar los N índices»; `#arc=N` (ida y
     vuelta con «Índice completo»); tarjetas de anime.
   - capítulo: formato, párrafos traducibles, imágenes, prefacio/nota final;
     anterior/siguiente y flechas ←/→; «Ver original» y vuelta.
   - traducción: botón Traducir, progreso, detener, quitar traducción, cambio
     de idioma/motor; recarga y comprobación de que persiste lo traducido
     (`keepTr`).
   - fuentes: alta de cada tipo, reescaneo, prioridad ↑↓, activar/desactivar,
     borrado; abrir un capítulo y cambiar entre fuentes/Raw; «Buscar archivo»;
     vínculo manual; sección elegida en compilación.
   - opciones de lectura: presets, fuente, tamaño, interlineado, imágenes
     borrosas, ocultar títulos en la barra lateral; anchos de ventana
     (barra lateral flotando o debajo).
   - anuncios: visibles si `showAds`, sin huecos si no cargan.
4. **Errores**: consola del navegador sin excepciones con prefijo `[WCT]`
   inesperadas; al forzar un error del renderizador la página original debe
   volver.
5. **Documentación**: si cambian los banners, funciones clave o líneas,
   actualiza este archivo y el mapa de la cabecera del script.
