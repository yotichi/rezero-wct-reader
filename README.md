# Re:Zero WCT Reader

A [Tampermonkey](https://www.tampermonkey.net/) userscript that turns the Re:Zero web novel page on **ncode.syosetu.com** into a comfortable reader inspired by the old *Witch Cult Translations* site. It can translate the novel into any language, or show **your own translations** instead of machine translation.

> **[⬇ Install](https://raw.githubusercontent.com/yotichi/rezero-wct-reader/main/syosetu-wct-reader.user.js)** (with Tampermonkey installed, the link opens the install screen. Updates arrive automatically.)

*Español más abajo.*

![Index with the WCT-style layout and sidebar](screenshots/index.png)

## Features

- **WCT-style layout** for the index and chapters, with light and dark themes and adjustable font size, line height and width.
- **Arcs:** arc names in English plus your reading language. Each arc has its own page (`/n2267be/#arc=6`) with every episode from its start to the next arc, including side stories published in between. Each arc can show a cover image.
- **"Watched the anime?"** cards that take you to where each season ends.
- **Sidebar** with episode search (`6-29`, `50`, `#403`, a title…) and the latest uploads.
- **Translation** inside each chapter with free Google Translate, DeepL, an OpenAI-compatible API, Claude or DeepSeek (bring your own key). Three modes: on demand, as you read, or the whole chapter. Nothing starts until you press the button, and you can stop it or remove the translation.
- **Your own sources:** linked or copied folders, a server with a file listing, a GitHub repository, a site with a chapter index, a URL template, or a list of arc covers. Supported formats are Markdown, TXT, HTML, PDF (including compilations of several chapters) and EPUB. A file is only read when you open its chapter, and you can pick between several sources or the Japanese raw.
- **syosetu's ads** stay in the layout, in the same spots as on the original page, because syosetu hosts the novel for free. This can be turned off in the settings.
- **Interface** in English or Spanish.

## Screenshots

**"Watched the anime?" cards and arc navigation**
![Anime cards and arc list](screenshots/anime-and-arcs.png)

**Arc page:** every episode of the arc, plus its cover image if you set one
![Arc page](screenshots/arc-page.png)

**A chapter in the Japanese raw.** Pick the raw, one of your sources, or search for a file by hand
![Chapter in raw](screenshots/chapter-raw.png)
![Source picker](screenshots/source-picker.png)

**Translating the raw inside the chapter**, with the engine of your choice
![Translation engines](screenshots/chapter-engines.png)
![Translated raw](screenshots/chapter-raw-translated.png)

**Reading one of your own sources**, with a link to read it on the translator's site
![Own source](screenshots/chapter-own-source.png)

**📚 marks** on episodes that exist in your sources
![Source badges](screenshots/index-source-badges.png)

**Settings** and the **types of source** you can add
![Settings](screenshots/settings.png)
![Source types](screenshots/source-types.png)

## Note on permissions

When a source is on a website, Tampermonkey asks the first time whether the script may connect to that site. Choose **"Always allow domain"** so it doesn't ask again.

![Tampermonkey permission dialog](screenshots/tampermonkey-permission.png)

## Privacy

- Settings, API keys and saved translations stay in your browser (Tampermonkey storage and IndexedDB).
- The text you choose to translate is sent only to the engine you pick.
- No sources are included or recommended. You add your own, and should only use sites you are allowed to read.

## Disclaimer

This is an unofficial fan project. It is not affiliated with syosetu, the author Tappei Nagatsuki, the publishers, or Witch Cult Translations. It does not host or distribute any translation.

## Documentation

How the code works, section by section: [DOCUMENTATION.md](DOCUMENTATION.md) (English) · [DOCUMENTACION.md](DOCUMENTACION.md) (Español). The script itself is commented (comments in Spanish).

## License

[The Unlicense](LICENSE): public domain. Use it however you like, no credit needed.

---

## Español

Script de Tampermonkey que convierte la página de la novela web de Re:Zero en **ncode.syosetu.com** en un lector cómodo inspirado en el antiguo *Witch Cult Translations*. Puede traducirla a cualquier idioma o mostrar **tus propias traducciones** en lugar de la traducción automática.

**Instalación:** instala Tampermonkey y abre el enlace **[⬇ Instalar](https://raw.githubusercontent.com/yotichi/rezero-wct-reader/main/syosetu-wct-reader.user.js)**. Las actualizaciones llegan solas.

**Qué incluye:**
- Diseño estilo WCT.
- Páginas por arco con portadas.
- Tarjetas «¿Viste el anime?».
- Buscador y últimas subidas.
- Traducción dentro del capítulo (al pulsar, al ir leyendo o todo), que se puede detener y quitar.
- Fuentes propias (carpetas, servidor, GitHub, web, PDF, EPUB…) y raw japonés.
- Los anuncios de syosetu se mantienen dentro del diseño.

Las capturas están más arriba, en **Screenshots**. La primera vez que una fuente esté en un sitio web, Tampermonkey te preguntará si el script puede conectarse a ese sitio: elige **«Siempre permitir dominio»**.

Tus claves y traducciones se quedan en tu navegador. El script no incluye ni recomienda fuentes de traducción: tú agregas las tuyas. Es un proyecto no oficial, sin relación con syosetu, el autor, las editoriales ni Witch Cult Translations.

**Documentación del código:** [DOCUMENTACION.md](DOCUMENTACION.md) (español) · [DOCUMENTATION.md](DOCUMENTATION.md) (inglés).
