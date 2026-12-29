# Code documentation — Syosetu → Witch Cult Reader

This guide explains **what each part** of
[`syosetu-wct-reader.user.js`](syosetu-wct-reader.user.js) (version 1.18.0)
does. The script itself now has a header comment at the start of each
section; this document is the long version: responsibilities, key functions,
stored data and complete walkthroughs.

*Versión en español: [DOCUMENTACION.md](DOCUMENTACION.md).*

> The cited lines (`[L94]`, etc.) refer to this revision of the file. If you
> edit the script, recompute them: the links point to the start of each
> section, not to an exact line that has to be maintained. The code comments
> and the interface strings in the code are in Spanish (the interface is
> translated to English at runtime, see § 4).

## Contents

1. [Overview and how a page is processed](#1-overview-and-how-a-page-is-processed)
2. [Section map](#2-section-map)
3. [Configuration, state and Japanese titles](#3-configuration-state-and-japanese-titles)
4. [Interface language](#4-interface-language)
5. [Utilities and glossary](#5-utilities-and-glossary)
6. [Translation engines](#6-translation-engines)
7. [Own sources](#7-own-sources)
8. [Incremental translation controller](#8-incremental-translation-controller)
9. [Styles](#9-styles)
10. [Common skeleton](#10-common-skeleton)
11. [Settings panel](#11-settings-panel)
12. [Chapter page](#12-chapter-page)
13. [Index page](#13-index-page)
14. [Startup and errors](#14-startup-and-errors)
15. [Persistence: what is stored and where](#15-persistence-what-is-stored-and-where)
16. [Recipes and pitfalls when modifying the script](#16-recipes-and-pitfalls-when-modifying-the-script)
17. [Checks before publishing](#17-checks-before-publishing)

---

## 1. Overview and how a page is processed

The script is a **Tampermonkey userscript** for `ncode.syosetu.com` and
`novel18.syosetu.com`. It runs once the document has loaded
(`@run-at document-end`), in a single IIFE with `'use strict'`, with no
modules, no build step and no local dependencies. It replaces the syosetu page
with its own reader styled after *Witch Cult Translations*, and adds machine
translation, the user's own translation sources and reading tools.

External services it uses:

- `GM_getValue` / `GM_setValue` (Tampermonkey) for settings and small caches.
- `IndexedDB` (database `wct-reader`, version 3) for source indexes, file
  copies and folder permissions.
- `GM_xmlhttpRequest` (`http()`) to get around CORS for translations, source
  scans and EPUB/PDF/image downloads.
- PDF.js 3.11.174, loaded with `@require` (plus its worker).
- Google Fonts through `@import` in the CSS (Lora, Cormorant Garamond) and,
  once enabled, Open Sans, Atkinson Hyperlegible, Montserrat or OpenDyslexic.

### 1.1 How a page is processed

```
syosetu URL
 ├─ /ncode/N   → isChapter → renderChapter()          [L3494]
 │     ├─ extractChapter() → lines + .wct-mt-view
 │     ├─ sources: findCandidates() → useCandidate() → showSource() → readDoc()
 │     ├─ MT: newMT()/makeTranslator() → translateLines() → engines
 │     └─ three views: 'mt' (translation) | 'source' (own source) | 'raw' (Japanese)
 └─ /ncode/    → isIndex   → renderIndex()            [L3991]
       ├─ extractIndex() → drawList()/drawPager()
       ├─ showArc() → getFullIndex() → arcGroups()
       ├─ translateIndex() → translateLines()
       └─ markAvailable() (📚 on episodes that exist in your sources)
```

On load, the settings are read and the Tampermonkey menu commands are
registered. Then every function and constant is **declared**; nothing is
drawn in that phase. The real startup is at the end:

1. `ESQUELETO COMÚN` (common skeleton) validates the URL and that the page
   really is a novel, creates `#wct-root` and adds `.wct-on` to `<html>`.
2. `ARRANQUE` (startup) calls `renderChapter()` or `renderIndex()`.
3. If the renderer throws a synchronous error, the final `catch` logs it,
   removes `.wct-on` and deletes `#wct-root`: the original syosetu page is
   visible again.

### 1.2 Concepts to keep apart

| Concept | Values | Where it lives | Meaning |
|---|---|---|---|
| `S.mode` | `tr`, `bi`, `orig` | settings (GM `settings`) | **What** is shown: translation only, bilingual (translation + Japanese) or Japanese only. |
| `S.trMode` | `manual`, `scroll`, `auto` | settings / chapter bar | **When** to translate: on button press, in parts while reading, or everything at once. |
| `view` (chapter) | `mt`, `source`, `raw` | local variable of `renderChapter()` | Active view: machine translation, own source or original Japanese text. |
| `S.provider` | `google`, `deepl`, `openai`, `anthropic`, `deepseek` | settings | Translation engine. |
| `S.lang` | ISO code (`es`, `en`, `pt`…) | settings | Reading language / translation target. |
| `S.uiLang` | `auto`, `en`, `es` | settings | Language of the interface strings (`tr()`), not of the content. |
| `ncode` | e.g. `n2267be` | page constant | Novel identifier on syosetu. |
| `root` | `#wct-root` | page constant | Container of the whole reader interface. |

`S.mode` and `S.trMode` are different things even though the names look
alike. `S.mode === 'orig'` shows the Japanese and does not translate;
`S.trMode` only decides how much and when translation is requested when it is
shown.

---

## 2. Section map

| # | Section (banner in the code) | Lines | Responsible for |
|---|---|---|---|
| 0 | [Script map](syosetu-wct-reader.user.js#L43) | 43–93 | Header comment: walkthrough, section index and conventions. |
| 1 | [CONFIGURACIÓN](syosetu-wct-reader.user.js#L94) | 94–365 | Constants, default settings, state `S`, arcs, labels and Japanese titles. |
| 2 | [INTERFACE LANGUAGE](syosetu-wct-reader.user.js#L366) | 366–606 | Translation of interface strings Spanish → English. |
| 3 | [UTILIDADES](syosetu-wct-reader.user.js#L607) | 607–669 | `$`, `$$`, `esc`, `hash`, `http`, `pool`, `clearCache`… |
| 4 | [GLOSARIO](syosetu-wct-reader.user.js#L670) | 670–701 | Name replacement before translating. |
| 5 | [MOTORES DE TRADUCCIÓN](syosetu-wct-reader.user.js#L702) | 702–902 | Google, DeepL, OpenAI-compatible, Claude and DeepSeek clients; batches. |
| 6 | [FUENTES PROPIAS](syosetu-wct-reader.user.js#L903) | 903–2313 | Scanning, storage, format readers and matching with episodes. |
| 7 | [CONTROLADOR DE TRADUCCIÓN POR PARTES](syosetu-wct-reader.user.js#L2314) | 2314–2402 | `makeTranslator()`: queue, cache, lazy scroll mode, pause and cancellation. |
| 8 | [ESTILOS](syosetu-wct-reader.user.js#L2403) | 2403–2760 | All CSS in a single `GM_addStyle`. |
| 9 | [ESQUELETO COMÚN](syosetu-wct-reader.user.js#L2761) | 2761–3142 | Page detection, root, ads, sidebar, reading options, `shell()`. |
| 10 | [PANEL DE AJUSTES](syosetu-wct-reader.user.js#L3143) | 3143–3619 | Settings form and source management. |
| 11 | [PÁGINA DE CAPÍTULO](syosetu-wct-reader.user.js#L3620) | 3620–4148 | Extract and draw the chapter, translate, sources, raw, manual finder. |
| 12 | [PÁGINA DE ÍNDICE](syosetu-wct-reader.user.js#L4149) | 4149–4508 | List, arcs, "Watched the anime?", index translation, 📚, pagination. |
| 13 | [ARRANQUE](syosetu-wct-reader.user.js#L4509) | 4509–4524 | `try { renderChapter() or renderIndex() } catch { restore }`. |

The banners are block comments `/* ===== ... ===== */`; the uppercase title is
unique, so you can jump to a section with your editor's search.

---

## 3. Configuration, state and Japanese titles

### 3.1 Data and state

| Constant | Line | Purpose |
|---|---|---|
| `DEFAULT_GLOSSARY` | [L117](syosetu-wct-reader.user.js#L117) | Re:Zero name glossary shipped with the script (editable in Settings). |
| `DEFAULTS` | [L161](syosetu-wct-reader.user.js#L161) | Initial values of every setting: engine, language, theme, sizes, keys, sources, etc. |
| `LANGS` | [L193](syosetu-wct-reader.user.js#L193) | Languages offered in the dropdowns; it does not stop you from typing another ISO code. |
| `ARCS_BY_NOVEL` | [L214](syosetu-wct-reader.user.js#L214) | Known arc names of `n2267be` in English and Spanish. |
| `LABELS` | [L226](syosetu-wct-reader.user.js#L226) | Words used to build titles: "Arc", "Chapter", "Interlude", "Prologue"… per language. |
| `ANIME_BY_NOVEL` | [L245](syosetu-wct-reader.user.js#L245) | Point in the novel where each anime season continues (`season`, `arc`, `ch`, `ep`). |
| `S` | [L237](syosetu-wct-reader.user.js#L237) | **Live state**: `Object.assign({}, DEFAULTS, GM_getValue('settings', {}))`. It is a shallow merge: `reader` is normalized later by `roGet()`. |
| `save()` | [L364](syosetu-wct-reader.user.js#L364) | `GM_setValue('settings', S)`. Every settings change must be followed by `save()`. |

When `S` is loaded, sources from old versions that no longer have a valid type
but do have `cfg.url` are converted to the `catalog` type so the address is
not lost. The rest of the data is normalized later, in the sources section.

`S` also contains settings that no longer have a form field (for example
`fontSize`, `lineHeight`, `autoTranslate`, `keepTr`, `hideTitles`) but are
still read or used by the code.

### 3.2 Arc names

Arcs are identified by their number (`第N章`). The visible name is resolved
with this priority:

1. Built-in table `ARCS_BY_NOVEL[ncode][n]` (English and Spanish).
2. Cached name translated into the reading language: `arcLocal(n)`.
3. If there is no name, the Japanese name seen in the index (`arcJa`) is
   machine-translated into English (`arcEn`) and then into the reading
   language; `ensureArcTranslations()` does this.

| Function | Line | Use |
|---|---|---|
| `arcJaMap()` / `arcEnMap()` / `arcLocKey()` | 252–255 | GM maps: `arcja:ncode`, `arcen:ncode`, `arcs:ncode:language:provider`. |
| `arcLocal(n)` | [L259](syosetu-wct-reader.user.js#L259) | Name in the reading language (table → translated cache → `null`). |
| `arcNameHTML(n, jaFallback)` | [L266](syosetu-wct-reader.user.js#L266) | HTML of the index heading according to `S.arcNames` (`both`/`en`/`tr`). |
| `arcInline(n)` | [L273](syosetu-wct-reader.user.js#L273) | Short name for the chapter breadcrumb. |
| `refreshArcDom(container)` | [L279](syosetu-wct-reader.user.js#L279) | Redraws names that are already translated (`[data-arc]`, `[data-arc-en]`, `[data-arc-inline]`). |
| `ensureArcTranslations(nums, container)` | [L285](syosetu-wct-reader.user.js#L285) | Translates missing arcs Japanese → English → reading language and updates the DOM. |

### 3.3 Parsing syosetu's Japanese titles

`parseTitle(raw)` ([L327](syosetu-wct-reader.user.js#L327)) turns a title like
the ones in the index into a structure `{ kind, arc, num, inner, part }`. It
first converts full-width characters to normal ones and ideographic spaces to
spaces. It recognizes:

| Japanese form (summary) | `kind` | Fields |
|---|---|---|
| `第N章 M『Title』extra` | `ch` | `arc=N`, `num=M+A`, `inner='Title extra'` |
| `第N章 幕間『…』` / `終幕` / `番外編` / `蛇足` / `断章` | `inter` / `finale` / `side` / `extra` / `frag` | `arc=N`, `inner` |
| `プロローグ『…』` | `prologue` | `inner` |
| `第N章『…』` | `arc` | `arc=N`, `inner=arc name` |
| `番外編 …` | `side` | `inner` |
| `リゼロEX『…』前編/後編` | `ex` | `part` 1/2, `inner` |
| `特別編 上/下『…』` | `special` | `part` 1/2, `inner` |

It returns `null` if it does not recognize the format.
`kanjiNum()` ([L315](syosetu-wct-reader.user.js#L315)) converts kanji numerals
(`十`, `二`…) to an integer, and `prefixLabel(p)`
([L347](syosetu-wct-reader.user.js#L347)) builds the translated visible label:
"Arc 4, Chapter 5", "Arc 4, Interlude", "Prologue", "Re:Zero EX (Part 1)",
etc. `L()` returns the labels of the reading language.

These functions are also the basis for matching own sources (see § 7.2):
files are classified with equivalent rules.

---

## 4. Interface language

Section [L366](syosetu-wct-reader.user.js#L366)–[L606](syosetu-wct-reader.user.js#L606).
Not to be confused with `S.lang`: only the fixed interface strings (buttons,
labels, messages) are translated here. Reading content follows its own path.

- **Source language: Spanish.** The strings in the code are already in
  Spanish and are used as keys. `UI_EN` (L387) is the exact English
  dictionary; `UI_EN_RE` holds regular expressions for messages with numbers
  or variable parts. `UI_DICTS` (L547) registers the dictionary.
- `uiCode()` ([L548](syosetu-wct-reader.user.js#L548)): returns `S.uiLang` if
  it is not `auto`; otherwise `es` when the browser's first language starts
  with `es`, and `en` in any other case.
- `tr(s)` ([L555](syosetu-wct-reader.user.js#L555)): looks up the exact
  string; if it is not there, it tries the `UI_EN_RE` regexes (also
  translating the inner groups). Leading/trailing spaces are kept.
- `localize(node)` ([L576](syosetu-wct-reader.user.js#L576)): translates text
  nodes and `title`/`placeholder` attributes inside a node. It skips anything
  matching `I18N_SKIP` (L575): episode titles, paragraphs, source content,
  form fields, etc., so reading content is never touched.
- `watchI18n(rootEl)` ([L588](syosetu-wct-reader.user.js#L588)): calls
  `localize(root)` and sets up a `MutationObserver` that translates new or
  changed nodes again (lists, bars, modals created later).

To add a new interface string: write the Spanish key in the HTML/JS and add
it to `UI_EN` (or a regex to `UI_EN_RE` if it has variables). If you don't,
the English interface will show the Spanish text.

---

## 5. Utilities and glossary

### 5.1 Utilities ([L607](syosetu-wct-reader.user.js#L607)–[L669](syosetu-wct-reader.user.js#L669))

| Helper | Line | What it does |
|---|---|---|
| `$` / `$$` | 622–623 | `querySelector` / `querySelectorAll` converted to an array. |
| `esc(s)` | 624 | Escapes `& < > " '`. Used whenever external data is inserted into generated HTML. |
| `txt(el)` | 625 | `textContent` with normalized, trimmed whitespace. |
| `hash(s)` | 626 | djb2 → base36. The key of the line translation caches. |
| `uiLang(code)` | [L629](syosetu-wct-reader.user.js#L629) | Language name in the interface language (for display). |
| `langName(code)` | [L633](syosetu-wct-reader.user.js#L633) | Language name in English (for the AI prompts). |
| `httpMsg(r)` | [L638](syosetu-wct-reader.user.js#L638) | Turns an error response into a short message: `HTTP n` + title or trimmed text. |
| `http(opts)` | [L643](syosetu-wct-reader.user.js#L643) | Promise around `GM_xmlhttpRequest`, 90 s timeout. Resolves on 2xx; otherwise rejects with an `Error` that has `.status`. |
| `pool(items, n, fn)` | [L655](syosetu-wct-reader.user.js#L655) | Runs `fn` with `n` concurrent workers and returns the results in the original order. |
| `clearCache()` | [L664](syosetu-wct-reader.user.js#L664) | Deletes the GM keys starting with `ch:`, `idx:` or `src:` and reports it with `alert`. Does not touch IndexedDB or other keys. |

### 5.2 Glossary ([L670](syosetu-wct-reader.user.js#L670)–[L701](syosetu-wct-reader.user.js#L701))

Format of `S.glossary`: one entry per line, `japanese = translation`; lines
starting with `#` are comments. `glossary()` turns each entry into an object
`{ ja, tr, re }`, sorted from the longest Japanese string to the shortest.

Important detail: if the Japanese entry is katakana only, the regex requires
that no more katakana is attached before or after it. This way `ラム` is not
replaced inside `プログラム`. Other entries are replaced literally.
`applyGlossary(text)` applies all the regexes; the memoized result is
recomputed when `S.glossary` changes.

Usage:

- Google and DeepL receive the text **already replaced** by the glossary.
- The AIs receive the original text in the array and the list of equivalents
  inside `llmPrompt()`.

---

## 6. Translation engines

Section [L702](syosetu-wct-reader.user.js#L702)–[L902](syosetu-wct-reader.user.js#L902).

### 6.1 Pieces

| Piece | Line | What it does |
|---|---|---|
| `GQ`, `gNotify`, `gQueue`, `G_BACKOFF` | [L733](syosetu-wct-reader.user.js#L733) | Global queue for the free Google endpoint. |
| `googleOne` / `googleBatch` | [L746](syosetu-wct-reader.user.js#L746) / [L775](syosetu-wct-reader.user.js#L775) | Call `translate.googleapis.com/translate_a/single`. |
| `deeplLang` / `deeplBatch` | [L782](syosetu-wct-reader.user.js#L782) / [L786](syosetu-wct-reader.user.js#L786) | Translation with the DeepL API. |
| `llmPrompt(tl)` | [L798](syosetu-wct-reader.user.js#L798) | Literary translator prompt, glossary included. |
| `parseArr(t, n)` | [L806](syosetu-wct-reader.user.js#L806) | Extracts the JSON array from the AI response; requires exactly `n` elements. |
| `openaiBatch` | [L811](syosetu-wct-reader.user.js#L811) | `S.llmUrl` + `/chat/completions` (OpenAI, OpenRouter, LM Studio…). |
| `deepseekBatch` | [L824](syosetu-wct-reader.user.js#L824) | `api.deepseek.com/chat/completions`. |
| `anthropicBatch` | [L843](syosetu-wct-reader.user.js#L843) | `api.anthropic.com/v1/messages`. |
| `translateBatch(lines, tl, prov, sl)` | [L860](syosetu-wct-reader.user.js#L860) | Picks the engine and applies the retry policy. |
| `LIMITS` | [L874](syosetu-wct-reader.user.js#L874) | `[max characters, max lines]` per batch: Google `[1800, 80]`, DeepL `[6000, 50]`, AI `[2500, 60]`. |
| `translateLines(...)` | [L877](syosetu-wct-reader.user.js#L877) | Orchestrates splitting, parallelism, progress and cancellation. |

### 6.2 Free Google: queue and backoff

The free `translate.googleapis.com` endpoint sometimes returns HTTP 429 when
it receives many requests in a row. To avoid this:

- `gQueue(fn)` chains requests on a single global promise and waits until
  500 ms have passed since the previous one (`GQ.last + 500`) or until
  `GQ.until`.
- `googleOne()` first sends a `POST`; if it fails, the text is short
  (≤600 characters) and the error is not 429/503, it retries with `GET`.
- On 429/503 it waits and retries with `G_BACKOFF = [8, 20, 45, 90]` seconds.
  Meanwhile `GQ.until` holds back every consumer and `gNotify()` notifies the
  bars (`GQ.subs`) so they show "⏳ Google asked for a pause…".
- Once the retries are exhausted it throws the (Spanish-keyed) error the user
  sees.
- `googleBatch` joins the lines with `\n` into a single request. If the
  number of returned lines does not match (Google merged or split lines), it
  translates them one by one with concurrency 1.

### 6.3 Engine details

**DeepL** (`deeplBatch`): uses `https://api-free.deepl.com` if the key ends in
`:fx`; otherwise `https://api.deepl.com`. It sends repeated `text` fields,
`source_lang` in uppercase, a mapped `target_lang` (`en→EN-US`, `pt→PT-BR`,
`zh-CN→ZH-HANS`, `zh-TW→ZH-HANT`, everything else: base code in uppercase) and
`preserve_formatting=1`. Without a key it throws
`Falta la API key de DeepL (⚙ Ajustes)` ("DeepL API key missing"). A DeepL
error does **not** fall back to Google: it is propagated to the batch.

**OpenAI-compatible AI** (`openaiBatch`): `S.llmUrl.replace(/\/+$/,'') +
'/chat/completions'`, header `Authorization: Bearer S.llmKey`, model
`S.llmModel`, temperature 0.3. The prompt is sent as the `system` message and
the array of lines as JSON in the `user` message.

**DeepSeek** (`deepseekBatch`): uses `S.dsKey`, `S.dsModel` and always
`https://api.deepseek.com/chat/completions`. It sends `thinking: { type:
'disabled' }`; if the API answers HTTP 400, it retries once without that
field.

**Anthropic** (`anthropicBatch`): `S.anthKey`, `S.anthModel`, `max_tokens:
8000`, headers `x-api-key`, `anthropic-version: 2023-06-01` and
`anthropic-dangerous-direct-browser-access: true`. The response content is
joined before being passed to `parseArr`.

**Fallback policy of `translateBatch`:** for `openai`, `anthropic` and
`deepseek` it calls the engine; if it fails, it tries a second time and, if it
fails again, uses Google for that batch. The exception is when the message
contains `key`, `401` or `403`: then it rethrows the error (it is a
configuration problem, not a network one). DeepL has no fallback. Google is
the last resort.

### 6.4 `translateLines`: splitting and result

Signature: `translateLines(lines, onChunk, onProgress, sl='ja', tlOverride,
provOverride, isCancelled)`.

1. Resolves target and engine: `tl = tlOverride || S.lang`,
   `prov = provOverride || S.provider`.
2. Empty or whitespace-only lines are left as `''`; the rest are grouped into
   batches of at most `maxC` characters and `maxN` lines.
3. Calls `pool(batches, prov === 'google' ? 1 : 2, ...)`: Google one at a time
   (on top of `gQueue`), the others two batches in parallel.
4. For each batch: if `isCancelled()` is true, it is not requested. It is
   translated with `translateBatch`, the result is written at the original
   indices and reported with `onChunk(indices, result)`; then
   `onProgress(done, total)` is called.
5. Errors in one batch do not stop the others: the message is collected in
   `errors` and logged with `console.error`.
6. Returns `{ result, errors }`; `result` keeps the length of `lines`.

`translateLines` knows nothing about paragraphs, the DOM or views: only text.

---

## 7. Own sources

Section [L903](syosetu-wct-reader.user.js#L903)–[L2313](syosetu-wct-reader.user.js#L2313).
This is the largest part of the script. It lets you read your own
translations (or the Japanese raw) instead of the machine translation.

### 7.1 Source model

Sources live in `S.sources` (array). Each one:

```js
{
  id: 's...',            // 's' + Date.now().toString(36)
  type: 'folder',        // see table below
  name: 'My translation',
  lang: 'en',            // declared language
  policy: 'translate',   // 'translate' | 'asis'
  enabled: true,
  cfg: { /* url, repo, branch, token, list, selector… depending on type */ },
  scannedAt: 1712345678901
}
```

- `sources()` returns `S.sources`; `srcById(id)` finds one; `activeSources()`
  ([L1123](syosetu-wct-reader.user.js#L1123)) returns only the enabled ones and
  **only if `S.useSources` is true**.
- The array order is the priority (it can be changed with ↑/↓ in Settings).
- `policy: 'asis'` means "show as is": the source is shown but not translated
  automatically; the "Translate" button is still available.
- The declared language is a hint: `showSource()` calls `detectLang()` and,
  if the text looks like another language, uses the detected one.

### 7.2 Matching files to episodes (`KEYS-START` … `KEYS-END`)

Delimited by `/*KEYS-START*/` and `/*KEYS-END*/` (L940–L1033). Keep those
markers: they delimit the matching block.

An own file is identified by its path and name. `fileKey(path)`
([L967](syosetu-wct-reader.user.js#L967)) infers `{ arc, kind, num, from, to,
seq, ord }`:

- **Arc**: a segment or name with `Arc N`; also the `aN-...` pattern.
- **Chapter**: `Chapter N`, `Chapter N B`, `Ch. N`… (the letter is kept:
  `59B`); names like `a5-ph1-c14`. `kind='ch'`.
- **Interlude / finale / prologue / appendix**: the words `Interlude`,
  `Curtain` (finale), `Prologue`, `Appendix` (extra).
- **Compilations (`kind: 'multi'`)**: patterns like `a5-ph1-c01-c20`,
  `Chapters 1-20`, `Ch. 1 to 20` (`from`/`to` are stored; `end` means 99999),
  or a file with `Interludes`/`Intermissions`.
- **Whole volume**: an EPUB or PDF inside an arc folder with no chapter in its
  name is marked as `multi` from `0` to `99999` (decided by `buildDocs`).
- `arcOfImage(path)` ([L947](syosetu-wct-reader.user.js#L947)) recognizes arc
  covers: `arc6.jpg`, `Arco 6 portada.png`, `第六章.webp`, `Arc 6…/cover.jpg`…
  and returns the arc number. It rejects names that look like chapters.

`assignOrdinals(docs)` ([L994](syosetu-wct-reader.user.js#L994)) numbers the
interludes and finales within each group `source|folder|arc|type`, sorting by
the file's starting number and then by path. `keyString(k)`
([L1009](syosetu-wct-reader.user.js#L1009)) produces the canonical key:

| Type | Key |
|---|---|
| Chapter | `arc\|ch\|num` (e.g. `5\|ch\|14B`) |
| Interlude | `arc\|inter\|ordinal` |
| Finale | `arc\|finale\|ordinal` |
| Prologue / extra / side / frag | `arc\|type` |
| Cover image | `img\|arc` |

`episodeKey(title, n, eplist)` ([L1017](syosetu-wct-reader.user.js#L1017))
computes the equivalent key for a syosetu episode. For chapters it uses
`parseTitle` and the direct key. For interludes and finales it needs the full
episode list (`eplist`): it counts how many of the same type and arc exist up
to `n` and uses that ordinal. Without `eplist` it returns `null` (it cannot
match safely). The prologue counts as arc 1.

### 7.3 IndexedDB `wct-reader` (v3)

`DB` ([L1039](syosetu-wct-reader.user.js#L1039)) wraps the database:

| Store | Key | Content |
|---|---|---|
| `docs` | `id = sourceId + '\|' + path` | Source index: `source`, `path`, `fmt`, `key`, `keyStr`, `url`, `ver`, `multiArc`, `from`, `to`, `image`, `page`, `label`, `pref`, `arcImage`… **Never the text of the work.** |
| `content` | `doc.id` (or `arcimg:ncode:n`) | Binary copies: only `local` sources and covers uploaded by hand. A single file is read when its chapter is opened. |
| `handles` | `source.id` | `FileSystemDirectoryHandle` of linked folders (Chrome/Edge). |

Indexes on `docs`: `source`, `keyStr` and `multiArc` (multiEntry).
The 2→3 upgrade only changes the `multiArc` index; from older versions the
store is recreated (which is why sources have to be reindexed with ⟳).

`DB` methods: `putDocs`, `putContent`, `getDoc`, `getContent`, `byKey`,
`byKeyPrefix`, `byMultiArc`, `allMulti`, `docsOf`, `countOf`, `allKeys`
(`Map keyStr → Set<sourceId>` read from keys only), `getHandle`, `putHandle`,
`clearSource`, `replaceDocs`. Key ranges use
`IDBKeyRange.bound(src + '|', src + '|\uffff')`.

`buildDocs(src, entries)` ([L1127](syosetu-wct-reader.user.js#L1127)) is the
common point of all scanners: it receives `{path, url?, ver?, seq?, image?,
page?, label?}` and returns documents ready for `docs`, cover images
included.

### 7.4 Source types and scanners

| `type` | Scanner | How it gets the list | How content is read later |
|---|---|---|---|
| `folder` | `linkFolder()` + `scanFolder()` ([L1174](syosetu-wct-reader.user.js#L1174), [L1180](syosetu-wct-reader.user.js#L1180)) | `showDirectoryPicker()` (File System Access API). Walks names up to depth 6; only stores docs and the handle. | `loadRaw`/`loadBlob` request permission (`ensurePermission`) and read the file straight from disk. |
| `local` | `pickFolder()` + `importLocal()` ([L1151](syosetu-wct-reader.user.js#L1151), [L1163](syosetu-wct-reader.user.js#L1163)) | `<input type=file webkitdirectory>`; stores docs + `File` copies in `content`. | `DB.getContent(doc.id)`. |
| `catalog` | `scanCatalog()` ([L1253](syosetu-wct-reader.user.js#L1253)) | Reads a reader page that embeds its catalog as JSON; extracts folders and chapters with regexes and builds URLs from the configurable templates (`{base}`, `{id}`, `{imageId}`). | Downloads the doc URL (markdown/pdf) or the page. |
| `http` | `scanHttp()` ([L1206](syosetu-wct-reader.user.js#L1206)) | Walks linked directory listings (`python -m http.server`, nginx autoindex…) up to depth 5, concurrency 4. | `http()` GET of the doc URL. |
| `github` | `scanGithub()` ([L1233](syosetu-wct-reader.user.js#L1233)) | GitHub API (`/repos/.../git/trees/...?recursive=1`), default branch if none is given; filters by subfolder; `url` = raw.githubusercontent.com. Optional token. | GET of the raw URL (with the token for private repos). |
| `webindex` | `scanWebIndex()` ([L1295](syosetu-wct-reader.user.js#L1295)) | Downloads an index page and detects chapter links by URL, text, external host or the heading of their section (`Arc N`, `Volume N \| Arc N`). | Downloads each chapter and extracts the container with `htmlToContent` (configurable selector or heuristic). |
| `template` | no scanner; `templateUrl()` ([L1444](syosetu-wct-reader.user.js#L1444)) | Stores no docs: builds each episode's URL with `{arc}`, `{ch}`, `{CH}`, `{ep}`, `{ncode}`, `{kind}`. | Downloads that URL as HTML and extracts with `selector`/`titleSelector`. |
| `covers` | `parseCoverList()` + `scanCovers()` ([L1397](syosetu-wct-reader.user.js#L1397), [L1421](syosetu-wct-reader.user.js#L1421)) | Pasted list (`6 = https://…/arc6.jpg`) or URL of a `.txt`/JSON; also one `https://…` per line. Only creates image docs `img\|N`. | `arcImageURL()` downloads/uses the URL. |

#### Website with an index (`webindex`): how links are chosen

`scanWebIndex()` ([L1295](syosetu-wct-reader.user.js#L1295)) decides which links are chapters like
this:

1. **Area**: the whole page or, if there is `cfg.listSel` (CSS selector), only
   the links inside what that selector matches.
2. **Links kept**:
   - if there is `cfg.filter` (one or several texts separated by commas), the
     ones containing any of them;
   - otherwise, automatic detection: among same-site links that look like
     chapters (outside `nav/header/footer` when possible), it picks the
     **deepest** folder that gathers at least 80 % of them (e.g.
     `/novel/rezero`, or `/arc` on a site with one folder per arc) and drops
     addresses shallower than a typical chapter (arc index pages). If an area
     chosen by hand has no "chapter-like" links, all of its links are taken.
3. **Exclusions**: links containing any text in `cfg.exclude` are removed.

All of this is set without touching code in the form's *Advanced options* or
with ✎ on an existing source.

`scanSource(src)` ([L1433](syosetu-wct-reader.user.js#L1433)) dispatches to
the scanner for the type. Scanners call `buildDocs` and
`DB.replaceDocs(src.id, docs)`, which clears that source's docs+content and
writes in batches of 200.

`ensurePermission(handle, ask)` ([L1198](syosetu-wct-reader.user.js#L1198))
queries/requests read permission; if it is missing and not granted it throws
`NeedPermission`, which the chapter UI knows how to show with an "Allow
access" button.

Automatic reindexing of web sources is done by the index page: `catalog`,
`webindex`, `github`, `http` sources (or `covers` with a URL) whose
`scannedAt` is older than 24 h, one by one in the background; afterwards it
clears the 📚 marks and calls `markAvailable()` again.

### 7.5 Format readers

#### Sanitizing and conversion to HTML

- `sanitize(html)` ([L1454](syosetu-wct-reader.user.js#L1454)): parses with
  `DOMParser` and completely removes `SCRIPT`, `STYLE`, `IFRAME`, `OBJECT`,
  `EMBED`, `FORM`, `INPUT`, `BUTTON`, `NOSCRIPT`, `TEMPLATE`, `SVG`, `LINK`,
  `META`. Only tags in `ALLOWED` are kept; the rest are replaced by their
  children. Of attributes it only keeps `href` on `<a>` (http/https), `src` on
  `<img>` (http/https/data:image) and `alt` on `<img>`. It sets
  `target=_blank` and `rel=noopener noreferrer` on links and `loading=lazy` on
  images.
- `mdInline(s)` / `mdToHtml(md)` ([L1476](syosetu-wct-reader.user.js#L1476), [L1488](syosetu-wct-reader.user.js#L1488)):
  limited Markdown: headings `#`–`######`, paragraphs, `- * +` and numbered
  lists, `>` quotes, `---`, images, links, autolinks `<https://…>`, bold,
  italic, strikethrough `~~…~~`, line breaks with two trailing spaces. Not
  full CommonMark.
- `txtToHtml(t)` ([L1507](syosetu-wct-reader.user.js#L1507)): if there are no
  blank lines, each line is a `<p>`; if there are, blocks are split on blank
  lines and single line breaks become `<br>`.
- `htmlToContent(html, selector)` ([L1514](syosetu-wct-reader.user.js#L1514)):
  removes `script/style/nav/header/footer/form/button`. If there is a
  `selector` and it exists, that element is used. Otherwise it looks for the
  container with the most text in direct `<p>` children (at least 3), or falls
  back to `.entry-content, article .content, article, main, #novel_honbun`
  and, as a last resort, `body`.

#### PDF ([L1531](syosetu-wct-reader.user.js#L1531)–[L1707](syosetu-wct-reader.user.js#L1707))

- `pdfOpen(data)` uses `pdfjsLib` (via `getPdfLib()`) with
  `isEvalSupported: false`.
- `pdfPageLines(pdf, page)` groups text items by `y` coordinate
  (`transform[5]`) and height, and joins them into lines with `text`, `w`,
  `page`.
- `linesToParagraphs(L)` is a layout heuristic: it computes the vertical gaps
  between lines (10th and 90th percentiles), decides whether there is extra
  space between paragraphs, splits on gaps > 1.18× the normal one or on short
  lines / page changes, and joins end-of-line hyphens. It returns an array of
  paragraphs. The page turns paragraphs made only of `*※` into the
  `※ ※ ※` separator.
- `pdfToParagraphs(data)`: goes through every page and returns paragraphs.
- `pdfExtractPart(data, part, learn)` ([L1641](syosetu-wct-reader.user.js#L1641)):
  for compilations. It first looks for an internal table of contents in the
  first 6 pages (`Chapter N: title ... page`) and, if it doesn't find one,
  scans every page for headings with `parseHead`. It calls `learn` (see
  `learnCover`) with the detected headings, picks the chapter with
  `chooseHead`, corrects the difference between the TOC page and the real one
  by trying offsets `0, 1, -1, 2, -2, 3, 4`, cuts the pages between that
  heading and the next (dropping the heading line), removes repeated
  headers/footers and page numbers, and returns `{ paras, title }`.

#### EPUB ([L1708](syosetu-wct-reader.user.js#L1708)–[L1870](syosetu-wct-reader.user.js#L1870))

It uses no external ZIP library; it implements what it needs:

- `zipOpen(src)` ([L1709](syosetu-wct-reader.user.js#L1709)): locates the ZIP
  central directory (EOCD signature), walks its entries and exposes `has`,
  `bytes`, `text`. Supports method 0 (stored) and method 8 (`deflate-raw` with
  `DecompressionStream`). It only decompresses what is asked for.
- `epubOpen(raw)` ([L1748](syosetu-wct-reader.user.js#L1748)): reads
  `META-INF/container.xml` → OPF → `manifest` and `spine`; builds the `toc`
  (EPUB3 `nav` or EPUB2 `toc.ncx`), storing `{ label, arc, path, frag }` for
  each entry. The parent's arc is propagated to its children.
- `epubSlice(ep, from, to)` ([L1803](syosetu-wct-reader.user.js#L1803)): joins
  the HTML of the `spine` sections from `from` (respecting `#frag`) up to but
  not including `to`; inlines internal images as base64 `data:` URLs.
- `epubExtract(raw, part, learn)` ([L1836](syosetu-wct-reader.user.js#L1836)):
  without `part` it returns the whole book. With `part`, it gets headings from
  the TOC (or, if there are fewer than 2, from the first `h1/h2/h3/title` of
  each spine file), filters by arc, picks with `chooseHead`, cuts from the
  chosen entry to the next TOC entry (whatever its type) and removes the
  repeated heading at the start. Returns `{ html, title }`.
- `epubHead(entry)` ([L1796](syosetu-wct-reader.user.js#L1796)): strips the
  "Arc N," prefix from the label and passes it to `parseHead`.

#### Reader boundaries

The readers return HTML that is already sanitized or ready to sanitize; they
store no text anywhere. `readDoc` only removes the first heading if it looks
like the chapter title, and `getPdfLib()` checks the global `pdfjsLib`.

### 7.6 Compilations: `chooseHead`

A single file (PDF, EPUB, Markdown, HTML or TXT) can contain several
chapters. `chooseHead(heads, part)` ([L1611](syosetu-wct-reader.user.js#L1611))
picks the right one, in this order:

1. **Section chosen by hand** (`part.section` = `secId(h)`): exact match; this
   is what gets stored when the user picks a section.
2. **Numbered chapter** (`part.kind === 'ch'`): looks for `h.type === 'ch'`
   with the same number; if there is none and the number doesn't end in a
   letter, it tries `num + 'A'` (the "Chapter N A" appendices).
3. **Other types** (interlude, finale, prologue…): candidates of the same
   type.
   - If there is a Japanese title, it is translated into English
     (`part.titleEn()` → `titleEnOf()`) and compared with `titleScore()`
     (normalized words in common). The best one is accepted if it scores
     ≥ 0.34 or if it is the only one scoring > 0.
   - Otherwise, by position: it finds the previous chapter (`part.prevNum`)
     and takes the nth following candidate (`part.afterIdx`, counting from 1)
     with no other numbered chapter in between. This places interludes
     between chapters.
   - Last resort: if there is no English title and there is only one
     candidate of that type, it is accepted.
4. If nothing fits it returns `-1` and `notFound(heads)` is thrown: an error
   whose `.sections` carries the list of `{ id, label, title }` so the UI (if
   the link is manual) can ask the user to pick a section.

`parseHead(text)` ([L1590](syosetu-wct-reader.user.js#L1590)) recognizes
headings `Chapter N[A-Z]?: title`, `Interlude`, `Intermission`, `Prologue`,
`Epilogue`, `Appendix`, `Curtain's Close`, `Side Story`, `Extra`. `headType`
classifies them as `ch`, `inter`, `finale`, `extra`, `prologue` or `side`.

`htmlExtractPart(html, part)` ([L1871](syosetu-wct-reader.user.js#L1871)) is
the equivalent for HTML/Markdown/TXT: it looks for `h1–h4`, `p` and `strong`
(if the `strong` is the whole text of its paragraph) of up to 160 characters,
runs them through `parseHead`, picks with `chooseHead` and concatenates the
top-level siblings up to the next heading.

`episodePart(title, n, eplist)` ([L2230](syosetu-wct-reader.user.js#L2230))
builds the `part` object consumed by the functions above:
`{ kind, num, prevNum, afterIdx, titleEn() }`; `prevChapterNum()` computes the
last numbered chapter of the arc before `n`. To avoid repeated Google calls,
`titleEnOf()` and `toJaMany()` cache in GM (`ten:hash` and `tja:hash`).

### 7.7 Lazy reading: `loadRaw`, `loadBlob`, `readDoc`

| Function | Line | What it does |
|---|---|---|
| `loadRaw(src, doc, binary)` | [L1897](syosetu-wct-reader.user.js#L1897) | Gets the content of **one** doc: `doc.file` (opened by hand) → copy in `content` (`local`) → folder handle (`folder`) → `http()` GET (`github` with headers). Returns text or an `ArrayBuffer`. |
| `loadBlob(src, doc)` | [L1916](syosetu-wct-reader.user.js#L1916) | Same, but returns a `Blob`; required to read an EPUB in parts. |
| `readDoc(src, doc, part)` | [L1948](syosetu-wct-reader.user.js#L1948) | Reads the right format, extracts the requested part if it is a compilation, sanitizes, cleans the title, adds the doc's illustration if any and returns `{ html, title }`. If no text or image is left it throws `El archivo no tiene texto legible` ("The file has no readable text"). |
| `learnCover(doc)` | [L1930](syosetu-wct-reader.user.js#L1930) | Callback for compilations: when it sees the headings it stores `{ cover: {arc:[min,max]}, multiArc:[…] }` in the doc so the file doesn't have to be reread on later visits and can be marked in the index. |
| `cleanSourceTitle(t)` | [L1987](syosetu-wct-reader.user.js#L1987) | Extracts the clean title from "Arc 5, Chapter 14 – “The Sword Demon”". |
| `originalPage(src, doc)` | [L2097](syosetu-wct-reader.user.js#L2097) | Returns the chapter's public page (`page` field, template URL or GitHub blob) for the "Read on their site" link. |

`readDoc` dispatches:

- **PDF**: `pdfExtractPart` if it is multi and there is a `part`; otherwise
  `pdfToParagraphs`. Each paragraph goes into an escaped `<p>`; `*※`
  separators become `.wct-src-sep`.
- **EPUB**: `epubExtract(raw, multi ? part : null, learnCover(doc))`.
- **md / markdown / txt / html**: `loadRaw(..., false)`, converted with
  `mdToHtml` / `txtToHtml` / `htmlToContent`; if it is multi and there is a
  `part`, `htmlExtractPart`. If `doc.titleSelector` is set, it is applied to
  the original HTML to get the title.

Finally it runs `sanitize`, removes the first heading if it looks like the
title, adds `doc.image` as `<p class="wct-src-art"><img …></p>` and returns
the HTML.

### 7.8 Full index and arcs

- `fetchDocument(url)` uses a normal `fetch` (with cookies) and `DOMParser`.
- `getEpList(needN)` ([L2000](syosetu-wct-reader.user.js#L2000)) caches
  `{ max, items:[{n,title}], at }` in `eplist:ncode`. If the cache exists and
  reaches the requested episode it is used; otherwise every page is read
  (`?p=N`, 3 at a time) extracting only episodes. It is used to count
  interludes/finales.
- `getFullIndex({have,onProgress})` ([L2019](syosetu-wct-reader.user.js#L2019))
  caches `{ items, at }` in `fullidx:ncode` with a 6 h TTL (`FULLIDX_TTL`). It
  is reused if fresh and it contains the `have` episodes. Otherwise it
  downloads every page (3 in parallel, reporting progress), dedupes repeated
  headings (`dedupeHeads`), stores the items
  `{type,title,href,n,date,edited}` and also updates `eplist:ncode`.
- `arcGroups(items)` ([L2037](syosetu-wct-reader.user.js#L2037)): groups into
  arcs. An arc-type heading (`第N章『…』`, `parseTitle → kind 'arc'`) opens a
  new group; everything from that heading to the next one belongs to that
  group, including side stories published in between. Group 1 is created
  before the first arc if needed. Each group carries
  `{arc, ja, items, count, first, last, from, to}`.
- `arcOfEpisode(n)` ([L2053](syosetu-wct-reader.user.js#L2053)) looks up an
  episode's arc in the `fullidx:ncode` cache; returns `null` if the full
  index hasn't been loaded yet.

### 7.9 Arc covers

`arcImageURL(n)` ([L2062](syosetu-wct-reader.user.js#L2062)) resolves the
cover with this priority:

1. Manual setting in GM `arcimg:ncode` → `{ url }`, `{ local:true }` (blob in
   `DB` with key `arcimg:ncode:n`) or `{ hidden:true }` (none).
2. With no setting, it looks for image docs `img|n` in active sources, sorted
   by source priority, `pref` (cover-like names first) and path length. Local
   ones are read from disk/DB; remote ones with `http()`; an object URL or
   data URL is returned.
3. `arcImgCache` (Map n → promise/URL) avoids repeating the work on the page.

`fillArcImages(scope)` ([L2087](syosetu-wct-reader.user.js#L2087)) fills every
`[data-arcimg]` in scope and hides the empty ones. The index page lets you
set the cover by hand (file, URL, automatic or no image).

### 7.10 Source candidates for an episode

`findCandidates(title, n)` ([L2111](syosetu-wct-reader.user.js#L2111)) is the
heart of matching. It only queries the index (docs); it doesn't open files.

1. Sorts active sources by priority. If there is a manual link
   (`link:ncode:n` → `{id, section}` or an id), that doc goes first, marked
   `manual:true`.
2. `parseTitle(title)` + `episodeKey(...)`; looks for docs with that key in
   active sources.
3. **Interludes and finales:** since the ordinal can be wrong when the source
   is missing episodes, it tries to match by name. It gathers the
   `arc|type|*` docs of active sources that have an English name, translates
   the episode's Japanese title into English (`titleEnOf`) and the candidates'
   names into Japanese (`toJaMany`), and scores with `titleScore`/`jaScore`.
   If one source has a clearly better title (≥0.34 and no tie) that one wins;
   a doc that looks like another interlude of the same arc is discarded.
4. Sorts direct docs by source priority and `FMT_RANK` (Markdown first, then
   HTML/EPUB, TXT and PDF).
5. **Compilations:** looks for docs in `byMultiArc(arc)` of active sources
   that cover the episode: if the doc has a learned `cover` it uses its
   `[min,max]` range; otherwise `from/to`. For chapters the number must fall
   in the range; for interludes/finales any doc of the arc is valid. Sorted
   by source, by closeness to the previous chapter (to place interludes),
   penalizing `outdated` names (+4), no `cover` (+1), `full arc`/`complete`
   (+1), format and natural path order.
6. **Templates:** for each active `template` source it builds the URL with
   `templateUrl(src, k, n)` and creates a virtual doc `{fmt:'html', page:url}`.
7. Manual ones go first, then source order; if `pick:ncode:n` matches a
   candidate, it is moved to the top. If the saved preference is `'raw'`, the
   page doesn't open a source (the page checks this itself).

Returns `[{ src, doc, manual?, section? }]`.

### 7.11 Availability in the index, search and language

- `availableRanges()` ([L2252](syosetu-wct-reader.user.js#L2252)): compilation
  ranges of active sources (`{id, arc, from, to, name}`), using `cover` if it
  exists. Excludes the generic 0–99999 range.
- `availableKeys()` ([L2265](syosetu-wct-reader.user.js#L2265)): `Map
  keyStr → [source names]` read from the IndexedDB key index (without loading
  full records).
- `searchDocs(query)` ([L2277](syosetu-wct-reader.user.js#L2277)): searches by
  words (all must appear) in path + label of active sources, ignoring images;
  returns up to 200 results for the manual finder.
- `detectLang(text)` ([L2292](syosetu-wct-reader.user.js#L2292)): rough
  detection on the first 6000 characters: CJK ratio (>20 % → `ja` if there is
  kana, otherwise `zh`), hangul → `ko`, Cyrillic → `ru`; for Latin script it
  uses lists of frequent words for `en, es, pt, fr, it, de` and requires ≥30
  words, ≥15 % hits and a 1.4× lead over the runner-up. Returns `''` if
  unclear.

---

## 8. Incremental translation controller

Section [L2314](syosetu-wct-reader.user.js#L2314)–[L2402](syosetu-wct-reader.user.js#L2402).
`makeTranslator(o)` ([L2338](syosetu-wct-reader.user.js#L2338)) is a small
state machine reused by the chapter's machine translation and by the
translation of an own source.

### 8.1 Input

```js
makeTranslator({
  items,      // array of texts to translate
  apply(i, tr),// draws the translation of index i
  mark(i, on), // optional: marks the paragraph as "pending"
  cacheKey,    // optional: GM key where the result array is stored
  sl,          // source language, 'ja' by default
  onState(st), // optional: receives {total, left, running, lazy, error, wait}
})
```

On creation it loads the cache if it exists and has the same length as
`items`, and draws what is already translated with `apply()` without making
any request.

### 8.2 Returned API

| Method | What it does |
|---|---|
| `request(idxs, extend)` | Adds indices to the queue. With `extend=true` (reading mode) it also pulls in the following pending items up to ~1600 characters and 40 additions. Groups with a 250 ms `setTimeout` (450 with `extend`). |
| `all()` | Queues everything and calls `flush()` immediately. |
| `lazy(els, always)` | Disconnects the previous observer, marks the `[i, el]` pairs and creates an `IntersectionObserver` with `rootMargin: '900px 0px'`. When items come into view it calls `request(visible, true)`. `always` are indices queued from the start (titles). |
| `lazyActive()` | `true` if a scroll observer is active. |
| `pause()` | Pauses: stops queuing and sending; what is already translated stays. |
| `stop()` | Disconnects the observer (when changing view or ending a mode). Doesn't clear results. |
| `kill()` | Permanently cancels that translator: `dead=true`, disconnects, clears the timer and stops listening to `GQ`. Used when changing engine/language or destroying a translator. |
| `left()` | Number of non-empty texts still untranslated. |
| `state()` | Emits the state again through `onState`. |

### 8.3 Internals

- `flush()` takes the queue, filters what still needs translating (`need`:
  not in `res` and not empty), marks those indices, increments `running` and
  chains the batch onto `chain`. `translateLines` receives
  `isCancelled = () => dead || paused`.
- Each translated block updates `res` and calls `apply(i, tr)`; when a batch
  finishes it writes the whole cache (`GM_setValue(cacheKey, res)`), if there
  is a `cacheKey`.
- `GQ.subs.add(state)` makes the state be emitted when the global Google
  queue changes its wait; `kill()` removes it.
- If it is paused mid-batch, what has arrived is applied and the cache is
  saved when the batch closes; pending items can be requested again. If it is
  killed (`kill()`), anything arriving afterwards is no longer applied and
  that batch doesn't write the cache when it ends.

The section knows nothing about the chapter DOM or the source DOM: the
chapter page provides that through the callbacks.

---

## 9. Styles

Section [L2403](syosetu-wct-reader.user.js#L2403)–[L2760](syosetu-wct-reader.user.js#L2760).
All the CSS is in a single `GM_addStyle` template literal. **Do not put JS
comments inside that template**: they would be rendered as text. The CSS's
own comments (`/* Barra superior */`, etc.) are part of the CSS.

First rules: when `<html>` has `.wct-on`, everything that isn't `#wct-root` is
hidden or collapsed; if it also has `.wct-ads`, the original ads stay visible
and overlaid (`.wct-ad-float`). `#wct-root` uses `all: initial` and its own
fonts.

CSS variables on `html.wct-on`: `--wct-bg`, `--wct-bg2`, `--wct-fg`,
`--wct-head`, `--wct-muted`, `--wct-link`, `--wct-linkh`, `--wct-line`,
`--wct-accent`, `--wct-block`. `html.wct-light` switches to the light colors.
`applyView()` also sets `--wct-fs` (computed font size), `--wct-lh` (line
height), `--wct-w` (text width) and the attributes `data-rfont`,
`data-rspacing`, `data-rtracking`, `data-ralign`, `data-rimages`,
`data-rtitles` on `#wct-root`.

State classes: `.mode-tr` (translation only; hides `.o` when there is `.t`),
`.mode-bi` (shows the original small underneath), `.mode-orig` (hides the
translation), `.view-source` / `.view-raw` (on `#wct-root`: which chapter view
is visible), `.hide-titles` (titles covered in the index), `.wct-blurimg`
(anti-spoiler blurred images; `.rv` reveals them), `.pending`,
`.wct-orig-off`, `.wct-ad-gone`, `.wct-ad-collapsed`.

CSS groups (comments inside the template; their text is Spanish):

| Group | Line |
|---|---|
| Top bar (`Barra superior`) | [L2445](syosetu-wct-reader.user.js#L2445) |
| Hero (index) | [L2455](syosetu-wct-reader.user.js#L2455) |
| Theme toggle | [L2462](syosetu-wct-reader.user.js#L2462) |
| Sections / Phases | [L2471](syosetu-wct-reader.user.js#L2471) |
| Summary | [L2491](syosetu-wct-reader.user.js#L2491) |
| Recent posts / toolbar | [L2499](syosetu-wct-reader.user.js#L2499) |
| Chapter | [L2516](syosetu-wct-reader.user.js#L2516) |
| Own sources | [L2600](syosetu-wct-reader.user.js#L2600) |
| Raw view | [L2607](syosetu-wct-reader.user.js#L2607) |
| syosetu ads | [L2671](syosetu-wct-reader.user.js#L2671) |
| Support for the original translation | [L2678](syosetu-wct-reader.user.js#L2678) |
| Floating buttons | [L2685](syosetu-wct-reader.user.js#L2685) |
| "Reading options" panel | [L2692](syosetu-wct-reader.user.js#L2692) |
| Applying the options to the text | [L2717](syosetu-wct-reader.user.js#L2717) |
| Settings panel | [L2737](syosetu-wct-reader.user.js#L2737) |

---

## 10. Common skeleton

Section [L2761](syosetu-wct-reader.user.js#L2761)–[L3142](syosetu-wct-reader.user.js#L3142).

### 10.1 Page bootstrap

When execution reaches this section (not the end of the file):

1. `path = location.pathname`. `mCh = /^\/(n\w+)\/(\d+)\/?$/i`,
   `mIdx = /^\/(n\w+)\/?$/i`. If neither matches, `return`.
2. `isChapter = mCh && $('p[id^="L"]')`; `isIndex = mIdx &&` one of
   `.p-eplist`, `.index_box`, `.p-novel__summary` or `#novel_ex` exists. If
   the page has no real novel, `return`.
3. `ncode = (mCh || mIdx)[1].toLowerCase()`; `root` (`<div id="wct-root">`)
   is created with `translate="no"` and `.notranslate` so the browser's
   translator doesn't break the interface, `wct-on` is added to `<html>`,
   `.wct-ads` if there are ads, and `root` is appended to `body`.
4. `watchI18n(root)`.
5. `navPrev` / `navNext` and the keyboard shortcuts are registered: ← and →
   go to the previous/next chapter if they exist; Escape closes the settings
   modal. They are ignored when focus is in a field or Ctrl/Meta/Alt is held.

After that `placeAds`, the sidebar, the reading options, `buildRopts`,
`shell` and `status()` are defined.

### 10.2 Ads: `placeAds()` ([L2817](syosetu-wct-reader.user.js#L2817))

- Takes the `.c-ad` elements of the original page that are not inside
  `#wct-root`.
- `c-ad--leaderboard` ones go to the `top` slot; the first of the rest to
  `mid`; the others to `end`. The slots are `.wct-ad-top`, `.wct-ad-mid`,
  `.wct-ad-end`, created with `AD_SLOT(pos)` in each view's HTML.
- **It does not move the ads in the DOM** (moving them would reload their
  iframes): it adds `.wct-ad-float` and overlays them with absolute
  positioning on a reader box. It sets `position: static`/`transform: none` on
  ancestors that would prevent that and marks siblings that don't lead to any
  ad with `.wct-orig-off`.
- It only runs if `S.showAds` is on and there are `.c-ad` elements.
- `adHasContent` walks iframes (up to depth 4) looking for images, videos,
  canvas, svg, non-`data:` backgrounds, etc. An ad with no iframes is
  considered "loading" and is not removed. After 8 s empty (`EMPTY_MS`) it is
  marked `.wct-ad-off`/`.wct-ad-gone` and its slot collapses.
- `sync()` readjusts width (max 700 px), height and position; it listens to
  `ResizeObserver`, `resize` and a 700 ms interval; `checkEmpty` runs every
  2 s.

### 10.3 Sidebar: `buildSidebar(haveNums)` ([L2919](syosetu-wct-reader.user.js#L2919))

Shown if `S.sidebar`:

- **Search box**: on submit it interprets:
  - `#50` → exactly episode no. 50.
  - `6-29`, `6 29`, `arco 6 cap 29`, `arc 6 chapter 29`… → chapters of arc 6
    with number 29 (a letter suffix is accepted).
  - `capítulo 29`, `ch 29`, `29`… → chapters with that number; if it is digits
    only, syosetu episode no. 29 is added too.
  - Any other text → searches the Japanese title and "label + translated
    title".
  - At most 15 results, with the episode number.
- **Recent posts** `.wct-recent`: the 6 episodes with the most recent date
  (index dates parsed as JST with `JST()`; `timeAgo()` uses
  `Intl.RelativeTimeFormat` in Spanish or English).
- "Hide titles" switch: changes `S.reader.titles`, saves and applies
  `applyView()`; kept in sync with the one in the reading options.
- Position: `.float` on the right if the window is wide enough
  (`innerWidth >= S.width + 640`); otherwise it is placed after `.wct-wrap`.
- `sideTitle(it, trMap)` uses `prefixLabel` and looks up the title's
  translation in `idxTrMap()` (the same cache as the index translation).

### 10.4 Reading options

The `RO` constant ([L2981](syosetu-wct-reader.user.js#L2981)) declares:

- `keys`: `size, font, leading, spacing, tracking, align, images, titles`.
- `values`: valid values for each.
- `presets`: `default`, `comfortable`, `large-print`, `dyslexia`, `compact`
  (presets only group the typographic keys).
- `sizeMul`: size multipliers `small 0.88 … xxlarge 1.42`.
- `leading`: `snug 1.55`, `relaxed 2.05`, `loose 2.3` (the rest use
  `S.lineHeight`).
- `fontCss`: external stylesheets for Open Sans, Atkinson Hyperlegible,
  Montserrat and OpenDyslexic.

Functions:

| Function | Line | What it does |
|---|---|---|
| `roGet()` | [L3005](syosetu-wct-reader.user.js#L3005) | Returns a normalized copy of `S.reader` (falls back to defaults for unknown values). |
| `roPreset(name)` / `roMatch(r)` | 3013–3014 | Build a preset and detect which one matches the current state (or `'custom'`). |
| `roLoadFont(f)` | [L3015](syosetu-wct-reader.user.js#L3015) | Injects the font stylesheet once (`link[data-wct-font]`). |
| `roMarkImages()` | [L3020](syosetu-wct-reader.user.js#L3020) | Applies `.wct-blurimg` to all images or only the first, according to `images` (`show`/`first`/`all`). |
| `applyView()` | [L3028](syosetu-wct-reader.user.js#L3028) | Paints THE GLOBAL STATE: light theme, `--wct-fs`, `--wct-lh`, reading `data-*` attributes, font loading, images, width, `mode-*` and `hide-titles` classes. Called at startup and after settings change. |
| `status(msg, isErr)` | [L3044](syosetu-wct-reader.user.js#L3044) | Short floating message `.wct-status` (used for "Loading index…", source errors, etc.). |
| `buildRopts(panel)` | [L3050](syosetu-wct-reader.user.js#L3050) | Builds the "Reading options" panel: presets, size, font, fine-tuning, anti-spoilers and theme. Wires clicks, button sync, reset, Escape, close on outside click and revealing blurred images; a `MutationObserver` marks new images again. |

`isLightTheme()` treats `light`, or `system` with
`prefers-color-scheme: light`, as light; a `matchMedia` listener reapplies
when the system setting changes.

### 10.5 `shell(innerHTML, brandText)` ([L3114](syosetu-wct-reader.user.js#L3114))

This is the common HTML skeleton of the index and chapter pages:

```
.wct-top         fixed bar with logo/link to the index and ☰ settings button
innerHTML        the page's own content (hero/list or chapter)
.wct-ropts       reading options panel (hidden)
.wct-fab.l       floating button that opens/closes the reading options
.wct-fab.r       "back to top" button
.wct-status      floating messages
.wct-modal       settings modal
```

When done: it stores `statusEl`, calls `buildSettings()` and `buildRopts()`
and delegates `[data-act]` clicks: `settings` opens the modal, `top` scrolls
smoothly to the top, `theme` toggles dark/light and `ropts` opens/closes the
reading options.

---

## 11. Settings panel

Section [L3143](syosetu-wct-reader.user.js#L3143)–[L3619](syosetu-wct-reader.user.js#L3619).
`buildSettings(modal)` ([L3168](syosetu-wct-reader.user.js#L3168)) builds the
form and attaches all its logic.

### 11.1 Fields

- **Translation**: `lang`, `provider`, `deeplKey`, `llmUrl`, `llmKey`,
  `llmModel`, `anthKey`, `anthModel`, `dsKey`, `dsModel`, `arcNames`,
  `trMode`, `showAds`, `sidebar`, `keepTr`, `autoTranslate`, `uiLang`.
- **Reading**: `mode`, `theme`, `width` (range 520–1200). Size, font, line
  height, etc. are set in the floating reading options panel.
- **Own sources**: `useSources`, the list and the add form
  (`details.wct-src-add` with `[data-f]` per type), per-source buttons.
- **Glossary**: `textarea[name=glossary]`.
- Buttons: "View original page" (`data-s=original`), "Clear cache"
  (`data-s=cache`), "Close" (`data-s=close`), "Save and translate"
  (`data-s=apply`).

Each provider value shows only its own block (`data-prov`) through the
`data-provider` attribute of `.wct-panel`.

### 11.2 Live input and saving

- `input` on `mode`, `theme`, `fontSize`, `lineHeight`, `width` updates `S`,
  saves and calls `applyView()` live; `provider` only changes the visible
  block.
- "Save and translate": copies every `[name]` of the panel into `S`
  (checkbox → boolean, range → number, text → trimmed) and saves; if the
  sources or the view changed (`lang`, `arcNames`, `uiLang`, `showAds`,
  `sidebar`) it reloads; if language/provider/glossary/models changed it calls
  `onRetranslate(changed)` (index or chapter translation).
- On close: if sources were touched, the page reloads. `closeModal` is
  exposed as `closeSettings` (used by Escape).

### 11.3 Source management

| Piece | Line | What it does |
|---|---|---|
| `renderSourceList()` | [L3329](syosetu-wct-reader.user.js#L3329) | Draws each source with its order number, name, type, language, policy, doc count and the buttons ↑ ↓ Enable/Disable ✎ ⟳ 🗑. |
| `field(n)` | 3324 | Reads the `[data-f=n]` field of the selected source type (or the common add-form fields). |
| `fillSource(src, btn, isNew)` | [L3353](syosetu-wct-reader.user.js#L3353) | Runs the right scanner (linked folder, local folder or another `scanSource`), shows progress/result messages and returns the result or `null`. |
| `[data-s="src-add"]` | 3492 | Validates the URL/repository, creates the source object with `id: 's'+Date.now().toString(36)`, scans it, adds it to `S.sources`, enables `useSources`, saves and redraws the list. |
| `[data-sa]` | 3514 | `up`/`down` reorder (priority), `toggle`, `refresh` rescans, `del` asks for confirmation and deletes with `DB.clearSource`, `edit` shows a textarea for the cover list or, for `webindex`, the site options with "Test" and "Save and rescan"; `export` copies the configuration. |
| `formSource()` | [L3465](syosetu-wct-reader.user.js#L3465) | Reads the "Add source" form and returns `{ src }` or `{ error }`; used by "Add source" and "🔍 Test". |
| `previewSource(src, box, btn)` / `previewHTML(docs, r)` | [L3414](syosetu-wct-reader.user.js#L3414) / [L3388](syosetu-wct-reader.user.js#L3388) | "🔍 Test": scans with a temporary id (`preview-…`), summarizes what was detected (chapters per arc with examples, unrecognized, covers) and deletes the temporary docs. Available for `http`, `github`, `catalog`, `webindex` and `covers`. |
| `exportSource(s)` | [L3431](syosetu-wct-reader.user.js#L3431) | ⇪ button: copies `{ wctSource:1, type, name, lang, policy, cfg }` as JSON to the clipboard, **without the token** or empty fields. |
| `importSource(text)` | [L3439](syosetu-wct-reader.user.js#L3439) | "📋 Import a configuration": validates the JSON and only **fills in the form** (it doesn't add or scan anything). Rejects `folder`/`local` and unknown types; ignores `token`. |

`addBackButton()` ([L3601](syosetu-wct-reader.user.js#L3601)): when "View
original page" is pressed, `wct-on` is removed, `root` is hidden and a fixed
"✦ Back to Witch Cult Reader" button is added that restores the reader.

---

## 12. Chapter page

Section [L3620](syosetu-wct-reader.user.js#L3620)–[L4148](syosetu-wct-reader.user.js#L4148).

### 12.1 Extracting the chapter

`paraData(p)` ([L3665](syosetu-wct-reader.user.js#L3665)): clones the
paragraph, removes `<rt>`/`<rp>` (furigana) from the text to translate, keeps
the original `innerHTML`, and flags `img` and `blank`. `img` implies
`text=''`.

`extractChapter()` ([L3673](syosetu-wct-reader.user.js#L3673)):

- `num = +mCh[2]` (episode number from the URL).
- Titles: `.p-novel__title` / `.novel_subtitle` / first piece of
  `document.title`; novel: `.c-announce a…` / `.contents1 a` / the rest of
  `document.title`; visible number: `.p-novel__number` / `#novel_no`.
- Blocks: preface (`.p-novel__text--preface` or `#novel_p`), bodies
  (`.p-novel__text` minus preface and afterword; fallback `#novel_honbun`, or
  the parents of the `p[id^="L"]` elements), and afterword
  (`.p-novel__text--afterword` or `#novel_a`). Only `:scope > p` of each
  block is taken, converted with `paraData`.
- Navigation: `a.c-pager__item--before` / `a.c-pager__item--next`, with a
  fallback on the Japanese text `前へ` / `次へ`.
- Returns `{ num, novelTitle, subtitle, number, blocks, prev, next }`.

### 12.2 Drawing the chapter

`renderChapter()` ([L3703](syosetu-wct-reader.user.js#L3703)) does, in order:

1. `extractChapter()`, stores `navPrev`/`navNext`, records `last:ncode = num`
   in GM (for "Continue reading").
2. `parseTitle(d.subtitle)` → `pt`; if it has no arc, `arcOfEpisode(num)`.
   `subSrc = pt.inner`; `subLabel = prefixLabel(pt)`.
3. `lines = [novelTitle, subSrc]`; goes through the blocks and, for each
   paragraph:
   - empty → `<div class="wct-blank">`;
   - with an image → `<div class="wct-p"><div class="o">HTML</div></div>`
     (not translated);
   - text → `lines.push(text)` and `<div class="wct-p" data-i="i"><div
     class="t"></div><div class="o">original HTML</div></div>`.
   Each block is a `.wct-text`; preface and afterword go inside `.wct-note`
   with their title; blocks are separated by the `△▼△▼△▼△` separator.
4. Assembles with `shell(...)`: breadcrumb with arc, `.wct-tr-title` title,
   meta, ad slots, MT/source/raw credits, sources banner, translation bar,
   previous/next navigation, `.wct-source-view` (empty), `.wct-mt-view` (the
   paragraphs' HTML), support for the original site and ad slots.
5. `placeAds()`, `buildSidebar([d.num])`, tab title and `applyTitle()`.

### 12.3 The three views

`view` starts as `'mt'`; `setView(v)` ([L3895](syosetu-wct-reader.user.js#L3895))
updates `view`, the `.view-source`/`.view-raw` classes on `root`, the banner
selector, `applyTitle()` and `applyMode()`.

- **`mt`**: `.wct-mt-view` is visible with the machine translation in `.t`
  and the original Japanese in `.o`. According to `S.mode`: `tr` hides `.o`
  in already translated paragraphs (`has-t`), `bi` shows it small underneath,
  `orig` hides `.t`.
- **`source`**: `.wct-source-view` is visible with your file.
  `setupSourceTranslator` wraps each block in `.st` (translation) and `.so`
  (original); the same `mode-*` classes decide what is shown. `.wct-mt-view`
  is hidden by CSS.
- **`raw`**: not a separate HTML view: it adds `.view-raw` to show the
  Japanese `.o` elements of `.wct-mt-view` directly (`.t` is hidden). The
  "View translation" button goes back to `mt`.

The title (`mtTitle`, `srcTitle`, `srcTitleTr`) is chosen in `applyTitle()`:
translated source → source → MT for `source`; Japanese subtitle for `raw`;
`mtTitle` for `mt`.

### 12.4 Machine translation of the chapter

- `cacheKey()` = `ch:v2:${ncode}/${d.num}:${S.provider}:${S.lang}:${hash(S.glossary)}`
  (only if `S.keepTr`).
- `nodes` = `Map i → .wct-p[data-i]`.
- `fill(result, indices)` applies translations: `i=0` is the novel title
  (`.wct-tr-inline .t`), `i=1` the chapter title (updates `mtTitle` and the
  tab title if the view is `mt`), the rest go into `.t` plus the `has-t`
  class. `resetTr()` clears everything.
- `newMT()` ([L3788](syosetu-wct-reader.user.js#L3788)): kills the previous MT
  translator, updates the engine label and creates
  `makeTranslator({items: lines, cacheKey: S.keepTr ? cacheKey() : null, sl:
  'ja', apply: fill, mark: pending, onState: drawBar if view is mt/raw})`.
- `activeTC()` returns `srcTC` in `source`, `null` in `raw` and `mtTC` in
  `mt`.
- **Arming**: `ARM = 'wct-tr-on'` in `sessionStorage`. `applyMode()`
  ([L3805](syosetu-wct-reader.user.js#L3805)) translates nothing if
  `!armed()`; pressing "Translate" runs `arm(true)` when the mode isn't
  manual. Practical consequence: even if you pick "Everything on open" or "As
  I read", the first time you have to press the button; after that those
  modes act on their own in the other chapters of the same tab until "Stop"
  (`arm(false)` + `pause()`).
- `applyMode()` decides: `raw` view, or `S.mode==='orig'` in `mt` → no
  translation; `asis` source → waits for the button; `cleared` → waits for
  the button; not armed → waits for the button; `trMode==='auto'` →
  `tc.all()`; `'scroll'` → `startLazy(tc)` (title always + visible paragraphs
  with a 900 px margin); `'manual'` → requests nothing.
- `drawBar(st)` ([L3821](syosetu-wct-reader.user.js#L3821)) draws the bar
  (engine, language, mode, progress, Google wait, error, "as is" source
  notice, Raw/View translation buttons, Remove translation, Stop, Translate /
  Translate the rest / Keep translating as I read). In `source` without
  `srcTC` it shows "Loading your source…" and Raw.
- Bar changes:
  - mode → `S.trMode`, save, `cleared=false`, `applyMode()`.
  - engine → `S.provider`, save, warn if the key is missing,
    `retranslate(true)`.
  - language → `S.lang`, save, `trNow = location.pathname`, reload; on
    return, `once` makes this chapter translate once.
  - Translate click: if in raw it goes back to mt; `cleared=false`; if
    `S.mode==='orig'` and the view is mt it switches to `tr`; arms if the mode
    isn't manual; in scroll mode it starts `lazy`, otherwise `all()`.
  - Stop → `arm(false)` + `pause()`.
  - Remove translation → `clearTranslation()` ([L3856](syosetu-wct-reader.user.js#L3856)):
    kills the translator, deletes the GM cache of this chapter (MT) or of this
    source, restores the original texts and leaves everything ready to
    translate again; sets `cleared=true` so it doesn't resume on its own.
- `retranslate(changed)` ([L3885](syosetu-wct-reader.user.js#L3885)): if
  engine/glossary/model changed it recreates MT and clears; if a source is
  visible and something changed, it reads it again (`showSource`); then
  `applyMode()`.

### 12.5 Own sources inside the chapter

Local variables: `srcHit` (candidate shown), `cands` (candidates),
`loadToken` (discards stale loads), `banner`, `prevView`, `partInfo`.

- `getPart()`: for the current episode computes `episodePart(subtitle, num,
  eplist)` (the latter only if the title isn't a normal chapter); stores it in
  `partInfo`.
- `drawBanner(note)` ([L3915](syosetu-wct-reader.user.js#L3915)): candidate
  selector + Raw option, "Read on their site" link if available, "My
  source"/"Raw"/"🔍 Find file" buttons and an optional note. If there are no
  candidates, it says the chapter wasn't found.
- `showSource(hit, force)` ([L3929](syosetu-wct-reader.user.js#L3929)):
  1. `token = ++loadToken`, shows "Loading your source…".
  2. `readDoc(hit.src, hit.doc, part)` with the section chosen by hand, if
     any.
  3. If another load started meanwhile (`token !== loadToken`) it exits
     without drawing.
  4. Draws the HTML and stores `srcTitle`. Declared vs detected language:
     `detectLang(box.textContent)` wins over the label if they disagree.
     `sl` = source language; `srcAuto = policy !== 'asis'`;
     `needTr = sl != S.lang`.
  5. Fills the source credits (name, language, engine, file path, link to
     `originalPage`) and the support box for the original site.
  6. If translation is needed, `setupSourceTranslator(box, hit, sl, token)`;
     otherwise it kills `srcTC`. If the view is `source`, `applyMode()`.
- `setupSourceTranslator(box, hit, sl, token)` ([L3959](syosetu-wct-reader.user.js#L3959)):
  picks `p, li, h1–h6, blockquote, figcaption` blocks that contain no other
  blocks or images and have at least two letters (after removing URLs and
  "source url"). `all = [srcTitle, ...texts]`; `cacheKey = 'src:v2:' +
  doc.id + ':' + doc.ver + ':' + S.lang + ':' + S.provider + ':' +
  hash(glossary)` (never if `doc.file` or `!S.keepTr`). It creates a
  `makeTranslator` that, on apply, wraps the block once in `.st`/`.so` and
  writes the translation into `.st`; index 0 is the title. `srcEls` stores
  `[k+1, block]` for scroll mode (`always=[0]`).
- `useCandidate(i, remember)` ([L3986](syosetu-wct-reader.user.js#L3986)):
  tries `i` first and then the others; for each: `srcHit = cands[k]`, banner,
  `source` view, `showSource`. If it works and `remember` is set, it stores
  `pick:ncode:n = doc.id`. If it fails:
  - if the error carries `sections` and the link is manual → section selector
    in the banner (`.wct-sec-pick`) and back to `mt`;
  - if it is `NeedPermission` → "Allow access" button (`data-perm`);
  - everything else is collected in `fails`.
  When all are exhausted: back to `mt` with a message ("no compilation
  contains this episode" or the first real error).
- `openFinder()` ([L4036](syosetu-wct-reader.user.js#L4036)): modal with
  search by name/path (`searchDocs`, 200 ms `debounce`). Choosing a result
  stores `link:ncode:n = {id, section:''}` (manual link), puts it in front of
  `cands` and shows it. It also offers "Remove manual link" and "Open a file
  from this computer…" (file input; asks for the language with `prompt`; the
  file only lives for this visit as `doc.file`).
- Banner events: `<select class="wct-src-pick">` switches between candidates
  or Raw; `.wct-sec-pick` stores the section in `link:ncode:n`; `data-v`
  buttons change the view and remember Raw with `pick:ncode:n = 'raw'`;
  `data-find` opens the finder; `data-perm` requests permission and retries.
- At the end of `renderChapter`: `onRetranslate = retranslate`; if there is
  an arc, `ensureArcTranslations`; `newMT()` (draws the cache without
  translating anything new); one-shot handling of `trNow`; if there are
  active sources it looks for candidates (`findCandidates`) and uses the
  first one unless the preference is Raw; if there are no sources, `kick()`
  and done.

### 12.6 Notes on cache keys

Cache keys don't include the AI model: `ch:v2:…` and `src:v2:…` use provider
+ language + glossary (+ doc and version for sources). Changing the model
without changing the provider doesn't invalidate the cache by itself; to
force a fresh translation use "Remove translation" (chapter) or "Clear cache"
(Settings). They don't include the prompt text either: if you edit it, bump
the key's version prefix (`ch:v2` / `src:v2` / `idx:`) or clear the cache.

---

## 13. Index page

Section [L4149](syosetu-wct-reader.user.js#L4149)–[L4508](syosetu-wct-reader.user.js#L4508).

### 13.1 Extraction and first paint

- `extractIndex(doc)` ([L4174](syosetu-wct-reader.user.js#L4174)): walks
  `.p-eplist__chapter-title, .chapter_title, a.p-eplist__subtitle,
  dd.subtitle > a`. Links are `ep` episodes with `{title, href, n, date,
  edited}` (date from the `.p-eplist__update/.long_update` block, `edited` if
  改 appears); the rest are `ch` headings. If it finds nothing, it falls back
  to every link matching `^/ncode/N/?$`.
- `totalPages(doc)` ([L4194](syosetu-wct-reader.user.js#L4194)): highest
  `?p=N` in the pagers; minimum 1.
- `renderIndex()` ([L4200](syosetu-wct-reader.user.js#L4200)):
  - title, author and summary of the page (removes "read more" buttons and
    `続きを読む`, splits into non-empty lines);
  - `items = extractIndex(document)`, `curPage` from the `p` parameter,
    `pages = totalPages`, `lastRead = GM last:ncode`;
  - `shell(...)` with the hero (book, title, author, original title, theme
    switch), "Continue reading: Episode N ›" if there is `lastRead`, a
    collapsible summary with a "Read more ▾" button, ad slots, `hr`, a hidden
    `.wct-anime` section, the toolbar (hide titles, "Load all N indexes" when
    paginated, "Translate"), `.wct-arcnav`, a hidden `.wct-arc-head`,
    `.wct-chapters`, `.wct-pager` and bottom ads;
  - `document.title = title`; `placeAds()`; `buildSidebar`; stores
    `pageItems = items`, `arcView = 0`.

### 13.2 List, full index and arcs

- `trSrc(it)` ([L4253](syosetu-wct-reader.user.js#L4253)): text to translate
  for an item: `inner` if `parseTitle` recognizes it; `null` for arc headings
  (translated by `ensureArcTranslations`); if unrecognized, the title as is.
- `rememberArcs(list)`: stores the Japanese arc names seen
  (`parseTitle → kind 'arc'`) in `arcja:ncode`.
- `drawList(list)` ([L4267](syosetu-wct-reader.user.js#L4267)): walks the
  items and draws:
  - `.wct-section-title` headings with `prefixLabel` + arc name
    (`arcNameHTML`), adding `<div class="wct-arc-img" data-arcimg="N">` for
    covers;
  - episodes in `ul.wct-list`: `<li data-n data-t class="last-read?">` with
    the link, label (`prefixLabel`), title with `data-k="e:…"` for
    translation, date and an "(edit.)" mark;
  - calls `fillArcImages(listEl)`.
- `drawPager(all)` ([L4294](syosetu-wct-reader.user.js#L4294)): if `all` is
  true (e.g. in arc view) it draws no pager; otherwise `?p=N` links.
- `drawArcNav(groups)` ([L4382](syosetu-wct-reader.user.js#L4382)): numbered
  arc buttons. Without groups (no full index yet) it uses the arcs from the
  `fullidx` cache, the saved Japanese names and the known table.
- `showArc(n)` ([L4393](syosetu-wct-reader.user.js#L4393)):
  1. `arcView = n`, `drawAnime()` (hides the anime section in arc view),
     status "Loading index…".
  2. `getFullIndex({have, onProgress})`; if the arc changed meanwhile, the
     result is discarded.
  3. `arcGroups(full)`, `rememberArcs(full)`, `drawArcNav(groups)`.
  4. Finds group `n`; if it doesn't exist, shows "this arc doesn't appear in
     the index yet" and an empty list.
  5. Draws `.wct-arc-head`: links to the previous/next arc, "Full index"
     (`href="#"`), episode count, episode number range and dates, and the
     "🖼 Arc image…" button.
  6. `items = g.items`, `drawList`, `drawPager(true)`, removes 📚, calls
     `markAvailable()` again, translates (if `autoTranslate`) or applies the
     cache, and scrolls to the arc bar.
- `showAll()` ([L4443](syosetu-wct-reader.user.js#L4443)): goes back to the
  original page (`pageItems`), hides the arc header, redraws and marks
  availability again.
- `hashArc()` reads `#arc=N`; `hashchange` calls `showArc` or `showAll`. At
  startup, if the URL has an arc hash it is opened with `setTimeout`;
  otherwise `getFullIndex` is started in the background to complete the arc
  bar.

### 13.3 Arc cover

The "🖼 Arc image…" button opens a numbered `prompt`:
1. file from this computer → stored in `DB` as `arcimg:ncode:n` and in the GM
   map `arcimg:ncode[n] = { local:true, name }`;
2. URL → `{ url }` (validates `https?://`);
3. automatic → deletes the entry and searches the sources again (warns if
   nothing is found);
4. none → `{ hidden:true }`.

Then it deletes `arcImgCache[n]` and redraws with `fillArcImages(root)`.

### 13.4 Index translation

- `cacheName()` = `idx:${ncode}:${S.provider}:${S.lang}:${hash(S.glossary)}`;
  the map is `{ [hash(text)]: translation }`.
- `applyCached(map)` walks every `[data-k]`: `title` → novel title; `sumN` →
  `summary[N]`; `e:…`/`h:…` → the text after the prefix.
- `restoreOrig()` puts back all the original texts.
- `translateIndex(force)` ([L4362](syosetu-wct-reader.user.js#L4362)): if
  `S.mode==='orig'` it restores and exits. Otherwise it takes the map (empty
  if `force`), requests `ensureArcTranslations` for the arc headings,
  gathers `[title, ...summary, ...items.map(trSrc)]`, computes the missing
  unique texts, applies what is cached and, if anything is left, calls
  `translateLines` with an `onChunk` that accumulates into the map and
  redraws live, and an `onProgress` that writes "Translating index… d/t" via
  `status()`. It saves the cache and, if there were errors, shows the first.
- `onRetranslate(changed)` → if something changed it restores the originals
  and translates again; used by the settings panel.
- `S.autoTranslate` decides whether it is called at startup (yes by default).
  The toolbar's "Translate" button calls `translateIndex(false)`.

### 13.5 📚 marks and sources

`markAvailable()` ([L4303](syosetu-wct-reader.user.js#L4303)):

- If there are active sources, it shows a banner when any of them has no
  indexed docs (`DB.countOf(src.id) === 0`) and offers to open Settings.
- `avail = availableKeys()`, `ranges = availableRanges()`.
- If the list has interludes/finales (`幕間|終幕`), it requests `getEpList` to
  be able to count ordinals.
- For each `li[data-n]`: computes `episodeKey(title, n, eplist)`; if there
  are names in `avail`, it uses them; if not and it is a chapter, it looks
  for compilation ranges covering `(arc, number)` and uses "source
  (compilation)".
- Inserts `<span class="wct-src-badge" title="In your sources: …">📚</span>`
  after the link.

At the end of `renderIndex`, a background block rescans web sources older
than one day (see § 7.4) and calls `markAvailable()` again.

### 13.6 "Watched the anime?"

`drawAnime()` ([L4453](syosetu-wct-reader.user.js#L4453)): if the novel has no
entries in `ANIME_BY_NOVEL` or an arc is open, it hides the section.
Otherwise it draws one card per `season` with the arc cover (`data-arcimg`),
the text "After season N" and the destination:

- if the entry has `ch`, it looks up the episode for that arc/chapter in the
  `fullidx` cache and links to `/${ncode}/${ep}/`; if not found it uses
  `x.ep`;
- otherwise it links to `#arc=${x.arc}`.

It is redrawn on `hashchange`.

### 13.7 Buttons and pagination

The delegated `click` on `root`:

- `.wct-more`: expands/collapses `.wct-summary` and switches the text between
  "Read more ▾" and "Read less ▴".
- `[data-x="hide"]`: toggles `S.hideTitles`, saves and applies the view.
- `[data-x="tr"]`: translates the index now.
- `[data-x="all"]`: the "Load all N indexes" button. Downloads every page
  (`?p=1…pages`, 3 in parallel; reuses the current one), concatenates them,
  removes chapter headings repeated across pages, redraws the full list,
  removes the button, marks sources again and translates. It is equivalent to
  the full index used by `showArc`, but applied to the normal view.

Finally, if `S.autoTranslate`, `translateIndex(false)` is called.

---

## 14. Startup and errors

At the end of the file ([L4509](syosetu-wct-reader.user.js#L4509)):

```js
try {
  if (isChapter) renderChapter(); else renderIndex();
} catch (e) {
  console.error('[WCT] Error, restaurando página original', e);
  document.documentElement.classList.remove('wct-on');
  root.remove();
}
```

- It is the only entry point; everything else is declarations.
- The `catch` only covers **synchronous** errors from the renderer. Promises
  (translations, scans, file reads) have their own `catch` and show the error
  in the bar/status or in the console with the `[WCT]` prefix.
- If the script is disabled (`S.enabled === false`) it exits before defining
  most helpers, right after registering the Tampermonkey menu commands:
  - "❌ Disable / ✅ Enable Witch Cult Reader" → flips `S.enabled`, saves and
    reloads.
  - "🗑 Clear translation cache" → `clearCache()`.

---

## 15. Persistence: what is stored and where

### 15.1 `GM_setValue` / `GM_getValue` keys

| Key | Written/read in | Content |
|---|---|---|
| `settings` | `save()` / loading of `S` | The whole settings object `S`. |
| `trNow` | chapter bar → `renderChapter` | `location.pathname`, to translate that chapter once after changing the language. Deleted when consumed. |
| `last:${ncode}` | `renderChapter` / `renderIndex` | Number of the last episode opened ("Continue reading"). |
| `ch:v2:${ncode}/${ep}:${provider}:${lang}:${hash(glossary)}` | chapter machine translation | Array of translations by index of `lines` (titles included). |
| `src:v2:${doc.id}:${doc.ver}:${lang}:${provider}:${hash(glossary)}` | source translation | Array of translations by block; `[0]` is the title. |
| `idx:${ncode}:${provider}:${lang}:${hash(glossary)}` | index and sidebar | Map `{ hash(text): translation }`. |
| `eplist:${ncode}` | `getEpList`, `getFullIndex` | `{ max, items:[{n,title}], at }`. |
| `fullidx:${ncode}` | `getFullIndex` | `{ items:[{type,title,href,n,date,edited}], at }`; 6 h TTL. |
| `arcja:${ncode}` | `rememberArcs` | `{ [n]: Japanese arc name }`. |
| `arcen:${ncode}` | `ensureArcTranslations` | `{ [n]: English name }`. |
| `arcs:${ncode}:${lang}:${provider}` | `ensureArcTranslations` | `{ [n]: name in the reading language }`. |
| `arcimg:${ncode}` | manual covers | `{ [n]: {url} }`, `{ [n]: { local:true, name } }` or `{ [n]: { hidden:true } }`. |
| `link:${ncode}:${n}` | finder / manual section | Doc id or `{ id, section }` assigned by hand to the episode. |
| `pick:${ncode}:${n}` | source/raw choice | Preferred doc id or `'raw'`. |
| `ten:${hash(title)}` | `titleEnOf` | Japanese title translated into English (for matching interludes). |
| `tja:${hash(text)}` | `toJaMany` | English title translated into Japanese (for the same matching). |

`clearCache()` only deletes keys starting with `ch:`, `idx:` or `src:`. It
doesn't delete `settings`, the syosetu index, arc names, the `link:`/`pick:`
preferences, the `ten:`/`tja:` caches or IndexedDB.

### 15.2 `sessionStorage`

| Key | Use |
|---|---|
| `wct-tr-on` | `'1'` once the user has armed machine translation in this tab (auto/scroll modes). It is also set when the language is changed from the bar (`trNow`) if the mode isn't manual. It is only cleared by pressing Stop; changing the mode doesn't clear it. |

### 15.3 IndexedDB `wct-reader` (version 3)

See § 7.3. Summary:

- `docs`: index of files/images per source; deleted and rewritten when a
  source is scanned. Contains no text of the work.
- `content`: `File`/`Blob` copies (only `local` sources and covers uploaded
  by hand). Keys: `doc.id` or `arcimg:${ncode}:${n}`.
- `handles`: `FileSystemDirectoryHandle` per source id (`folder`).

### 15.4 In-memory data (lost on reload)

- `arcImgCache` (cover URLs/promises), `GQ` (Google queue), `_gl`/`_glSrc`
  (compiled glossary), `partInfo`, `cands`, `srcHit`, `mtTC`/`srcTC` and all
  the state of `renderChapter`/`renderIndex`.
- A file opened by hand with "Open a file from this computer…" only lives in
  `doc.file` during the visit; it is not stored.

---

## 16. Recipes and pitfalls when modifying the script

### 16.1 Adding or changing an interface string

Write the key in Spanish and add it to `UI_EN` (exact string) or `UI_EN_RE`
(regex with groups) in the language section. There is no need to touch
`localize()`/`watchI18n()`: new nodes are translated automatically. Remember
that text inside `I18N_SKIP` (reading content) is not translated by design.

### 16.2 Adding a translation engine

Find every place that lists providers:

1. `DEFAULTS` (if it needs a key/model/URL), `S.provider` and the `<select
   name="provider">` of `buildSettings` with its `data-prov` block.
2. `providerLabel` and `PROV`/`hasKey` inside `renderChapter` (chapter bar).
3. `translateBatch` (dispatch), `LIMITS` (batch size) and the `xxxBatch`
   function that calls `http()`; for AIs, use `llmPrompt`/`parseArr` and
   decide whether it falls back to Google.
4. `@connect` in the metadata header for the API's domain.
5. The `before` comparison of "Save and translate" (in `buildSettings`) so
   that a model/key change triggers `onRetranslate`.
6. Cache keys (`ch:v2`, `src:v2`, `idx:`) include provider, language and
   glossary, but not model or prompt: if you change the prompt, bump the
   version (`v2` → `v3`) or clear the cache; if you want invalidation per
   model, add it to the key string.

### 16.3 Adding a source type

1. Add the entry to `SRC_TYPES` (Spanish label; its translation in `UI_EN`).
2. Implement a `scanX(src)` that builds `entries`, ends with
   `buildDocs(src, entries)` + `await DB.replaceDocs(src.id, docs)` and
   returns `{ files, docs, total }`. Dispatch it in `scanSource`.
3. Add fields to the `details.wct-src-add` form (`<div data-t="type">
   ...<input data-f="...">`), read them in the `[data-s=src-add]` handler
   and, if it is a web source, keep the daily rescan in `renderIndex` in mind.
4. If the content needs a different way of reading, touch `loadRaw`,
   `loadBlob` and/or `readDoc`.

### 16.4 Changing file matching

The patterns are in `fileKey`/`arcOfImage` (the block between `KEYS-START`
and `KEYS-END`) and matching is in `episodeKey`, `findCandidates`,
`availableKeys`/`availableRanges` and `markAvailable`. After changing the key
format the sources must be reindexed (⟳) because `keyStr` is stored in
IndexedDB.

### 16.5 Adding or changing a reading option

1. Add it to `RO.keys` and `RO.values` (or to `presets`), and to
   `roDefaults()` if needed. `roGet()` already validates against `RO.values`.
2. Add the control in `buildRopts` (use `data-ro="key"` or
   `data-preset="..."`) and, if it is a new CSS treatment, apply it in
   `applyView()` as a `data-*` attribute/variable/class.
3. Write the rules in the corresponding CSS block (preferably using
   `#wct-root[data-x=...]`).

### 16.6 Known pitfalls

- **Don't put JS comments inside the CSS/HTML templates.** The CSS lives in a
  template literal; the `<div ...>` markup and interface messages do too. A
  `/* ... */` or `//` inside is rendered as is or breaks the output.
- **Always escape external data with `esc()`** when building HTML (titles,
  paths, URLs, source error messages). Text set through `textContent` doesn't
  need it.
- **Don't move the ads in the DOM**: `placeAds()` relies on leaving them in
  place and overlaying them; moving them would reload their iframes.
- **`ncode` and `root` are defined in `ESQUELETO COMÚN`**. The functions that
  use them are declared earlier but can only be called afterwards (don't use
  them in constants evaluated at load time).
- **`S.reader` is a nested object**: `Object.assign({}, DEFAULTS,
  GM_getValue(...))` is shallow; invalid values are normalized in `roGet()`.
  When saving changes use `S.reader = Object.assign(roGet(), patch)`, as
  `setR`/the sidebar switch do.
- **Two different modes**: don't confuse `S.mode` (what to show) with
  `S.trMode` (when to translate), nor with the local `view` (`mt`/`source`/
  `raw`).
- **Language helpers**: `tr()` is for the interface; `L()`/`prefixLabel`/
  `arc*` are for reading content. Don't mix them in one key.
- **Cache**: `clearCache()` doesn't delete everything (see § 15.1); if you
  add a new cache with its own prefix, take that into account or extend
  `clearCache`. Translation caches are not invalidated automatically when the
  model or prompt changes.
- **`/*KEYS-START*/` and `/*KEYS-END*/`** must be kept as they are: they mark
  the matching block. The `/* ===== ... ===== */` banners are ordinary
  comments.
- **`@version`**: when you publish changes, bump the version in the metadata
  block; Tampermonkey uses `@updateURL`/`@downloadURL` to update.
- **Network dependencies**: the header's `@connect` entries allow the
  engines' domains; `@connect *` covers the sources configured by the user.
  Tampermonkey asks for permission per domain the first time.

---

## 17. Checks before publishing

1. **Syntax**: `node --check syosetu-wct-reader.user.js`.
2. **That a comment-only change doesn't alter the logic**: `git diff
   --unified=0` should show only added/removed lines that are comments or
   whitespace (or review by hand the ones that aren't).
3. **Manual test in the browser** with Tampermonkey enabled:
   - index: loading, light/dark theme, summary, sidebar and search box;
     "Hide titles"; pager; "Load all N indexes"; `#arc=N` (there and back
     with "Full index"); anime cards.
   - chapter: formatting, translatable paragraphs, images, preface/afterword;
     previous/next and ←/→ arrows; "View original" and back.
   - translation: Translate button, progress, stop, remove translation,
     language/engine change; reload and check that what was translated
     persists (`keepTr`).
   - sources: adding each type, rescanning, priority ↑↓, enable/disable,
     deleting; opening a chapter and switching between sources/Raw; "Find
     file"; manual link; section chosen in a compilation.
   - reading options: presets, font, size, line height, blurred images, hide
     titles from the sidebar; window widths (sidebar floating or below).
   - ads: visible if `showAds`, with no gaps when they don't load.
4. **Errors**: browser console free of unexpected exceptions with the `[WCT]`
   prefix; when a renderer error is forced, the original page must come back.
5. **Documentation**: if the banners, key functions or lines change, update
   this file, [DOCUMENTACION.md](DOCUMENTACION.md) and the map in the
   script's header.
