# Puente Científico

App de escritorio para Windows, en español, que reúne varios proyectos de código abierto en una sola herramienta para investigadores, estudiantes y profesionales que necesitan acceder, traducir y organizar literatura científica.

## Capturas de pantalla

![Lector con traducción y exportación](docs/screenshots/puente_cientifico.png)

*Lector de PDF con vista comparar (original/traducción), panel de miniaturas y opciones de exportación.*

## Proyectos integrados

| Proyecto original | Qué aporta |
|---|---|
| [PageBridge](https://github.com/txp666/PageBridge) | Biblioteca PDF, traducción que conserva la maquetación, vista original/comparar/traducción, glosarios, asistente con citas de página, búsqueda de literatura en OpenAlex |
| [SciHubEVA](https://github.com/leovan/SciHubEVA) | Cliente de Sci-Hub: DOI, PMID, URL y rangos `{1-10}`, rotación de espejos, XPath configurables, CAPTCHA asistido, DDoS-Guard, proxy HTTP/SOCKS5, formato de nombre `{id}_{year}_{author}_{title}` |
| [libgen-api-enhanced](https://github.com/onurhanak/libgen-api-enhanced) | Búsqueda en Library Genesis por todo, título o autor; temas (libros, ficción, cómics, revistas, normas), filtros y enlace directo de descarga |
| [zlib](https://github.com/heartleo/zlib) | Cliente de la API de Z-Library (EAPI). La app replica sus peticiones: búsqueda sin cuenta y, con sesión, enlace de descarga directo; sin sesión descarga por md5 desde LibGen |
| [Tor](https://www.torproject.org/) | Túnel de privacidad opcional, solo para literatura y sin permisos de administrador; resuelve bloqueos de DNS o de dominio |
| [science-hub](https://github.com/goldruma/science-hub) | Agregador de noticias y convocatorias con fuentes RSS/HTML, etiquetas por nivel, área y categoría, y deduplicación. Adaptado a fuentes científicas en español y actualizado en segundo plano en vez de GitHub Actions |

---

## Módulos

### Biblioteca

Gestiona tu colección de documentos PDF de forma inteligente:

- **Importación flexible:** arrastra y suelta archivos o carpetas completas, o usa el botón de importar
- **Organización:** crea subcarpetas para clasificar por tema, proyecto o cualquier criterio; marca favoritos y accede a documentos recientes
- **Deduplicación automática:** detecta archivos repetidos por hash SHA-256 antes de importarlos
- **Metadatos enriquecidos:** completa automáticamente título, autores, año, revista y DOI consultando OpenAlex
- **Búsqueda de texto completo:** encuentra cualquier término dentro de tus PDFs originales y sus traducciones usando SQLite FTS5
- **Papelera:** recupera documentos eliminados por error antes de borrarlos definitivamente

### Lector de PDF

Visualiza y anota documentos con herramientas pensadas para lectura académica:

- **Renderizado eficiente:** carga diferida de páginas para abrir documentos grandes sin esperar
- **Texto seleccionable:** copia fragmentos directamente del PDF
- **Navegación:** panel de miniaturas, índice extraído del documento y búsqueda dentro del archivo
- **Anotaciones persistentes:**
  - Resaltados en múltiples colores para categorizar información
  - Subrayados para énfasis
  - Notas vinculadas a posiciones específicas del texto
  - Marcadores para saltar a secciones importantes
- **Exportación de notas:** genera un archivo Markdown con todas tus anotaciones organizadas por página

### Traducción con maquetación

Traduce artículos científicos conservando el diseño original del documento:

- **Preservación del formato:** columnas, figuras, tablas, ecuaciones y fondos se mantienen en su lugar
- **Modelos de IA:**
  - **Ollama (local):** traducción privada sin enviar datos a Internet
  - **APIs compatibles con OpenAI:** GPT-4, Claude u otros proveedores
  - **FreeLLMAPI:** proxy local que agrega claves gratuitas de múltiples proveedores. Si no está en el equipo, Ajustes lo instala con un botón (app de escritorio oficial, verificada por SHA-256); también se puede conectar a otro equipo por su IP e iniciar sesión con el correo de su panel (solo se guarda la clave unificada)
- **Control granular:**
  - Traduce rangos de páginas específicos (`1-5, 8, 12-15`)
  - Reintenta párrafos individuales que no quedaron bien
  - Edita manualmente cualquier párrafo traducido
  - Retraducir solo los párrafos que contienen términos de un glosario activo
- **Vistas:** original, traducción o comparación lado a lado

### Exportación

Genera archivos listos para compartir o imprimir:

- **PDF traducido:** documento completo en el idioma destino
- **PDF bilingüe lado a lado:** original e idioma destino en páginas enfrentadas
- **PDF bilingüe intercalado:** cada párrafo seguido de su traducción
- **PDF anotado:** documento original con todos tus resaltados y notas visibles
- **Notas en Markdown:** archivo de texto con todas las anotaciones, listo para usar en Obsidian, Notion o cualquier editor

### Asistente IA

Haz preguntas sobre tus documentos y recibe respuestas con citas verificables:

- **Contextos de pregunta:**
  - Sobre el documento completo
  - Sobre la página actual
  - Sobre texto seleccionado
  - Preguntas libres (sin contexto de documento)
- **Citas con referencia:** cada respuesta incluye marcadores `[p. N]` que enlazan directamente a la página fuente
- **Mismo modelo que traducción:** usa Ollama local o tu API preferida

### Glosarios

Mantén consistencia terminológica en tus traducciones:

- **8 glosarios integrados** de inglés a español:
  - Medicina general
  - Virología
  - Estadística
  - Inteligencia Artificial
  - Redacción académica
  - Química
  - Física
  - Ingeniería
- **Glosarios personalizados:** importa y exporta en formato TXT o CSV
- **Extracción automática:** analiza un documento para sugerir términos candidatos a incluir en tu glosario
- **Retraducción selectiva:** actualiza solo los párrafos afectados cuando modificas el glosario

### Literatura (artículos)

Busca y descarga artículos científicos de múltiples fuentes:

- **OpenAlex:** base de datos abierta con más de 250 millones de obras académicas
  - Búsqueda por título, autor o texto libre
  - Filtros por año, tipo de documento, acceso abierto
  - Un clic en cualquier autor muestra todas sus publicaciones (usando su ID único de OpenAlex, sin confundir homónimos)
- **Descarga inteligente:**
  - Prioriza copias de acceso abierto cuando existen
  - Sci-Hub como alternativa con rotación automática de espejos
  - Manejo de CAPTCHAs y protección DDoS-Guard
- **Búsqueda con IA:** describe lo que buscas en lenguaje natural y el asistente genera consultas optimizadas, busca en múltiples fuentes y puntúa la relevancia de cada resultado
- **Cola de descargas:** procesa múltiples artículos en segundo plano con registro en vivo del progreso

### Libros

Accede a libros y documentos desde Library Genesis y Z-Library:

- **LibGen:** búsqueda por título, autor o tema en las categorías de libros, ficción, cómics, revistas y normas técnicas
- **Z-Library:** búsqueda por título, autor, idioma, año y orden sin necesidad de cuenta; con sesión iniciada (opcional, solo se guarda la sesión, nunca la contraseña) usa su descarga directa, y si no, LibGen por md5
- **Búsqueda con IA:** igual que en artículos, describe lo que necesitas y el asistente optimiza la búsqueda
- **Conversión automática:** EPUB, MOBI, FB2, CBZ y XPS se convierten a PDF al importarlos a la biblioteca
- **Filtros:** idioma, tipo de contenido, año de publicación

### Noticias

Mantente al día con las últimas novedades científicas en español:

- **16 fuentes verificadas:**
  - Periódicos: El País, El Mundo, La Vanguardia, Europa Press
  - Divulgación: The Conversation, UNAM, Naukas
  - Convocatorias: becas, SECIHTI, olimpiadas científicas (vía Google Noticias)
- **Fuentes personalizadas:** añade cualquier feed RSS o página HTML con noticias
- **Etiquetas automáticas:** clasificación por nivel académico, área de conocimiento y categoría
- **Deduplicación:** elimina noticias repetidas de diferentes fuentes
- **Actualización en segundo plano:** las fuentes se refrescan automáticamente según el intervalo configurado

### Túnel de red

Evita bloqueos de acceso sin instalar software adicional:

- **Conexión directa:** usa tu conexión normal de Internet
- **Tor integrado:** 
  - Se ejecuta como proceso hijo, sin necesidad de instalar el navegador Tor
  - No requiere permisos de administrador
  - Puentes Snowflake u obfs4 para países con censura
  - Selección de país de salida (`de,nl,us...`)
- **Proxy externo:** usa el SOCKS5 o HTTP de tu VPN existente
- **Alcance configurable:** aplica el túnel solo a sitios bloqueados (Sci-Hub, LibGen, Z-Library) o a todo el tráfico de literatura

---

## Interfaz

- **Dos skins:** brutalista (bordes marcados, colores sólidos) y minimalista (líneas finas, espacios amplios)
- **Temas:** claro y oscuro, con color de acento personalizable
- **Ventana nativa:** WebView2 con barra de título integrada
- **Atajos:**
  - `Ctrl+B`: oculta/muestra el menú lateral
  - Doble clic en borde de panel: oculta/muestra el panel
  - Arrastrar borde: redimensiona paneles
- **Controles de densidad:** ajusta el tamaño de tarjetas y el ancho de columnas

---

## Instalar

Descarga `PuenteCientifico-Setup-<versión>.exe` desde [Releases](https://github.com/humanx123/puente-cientifico/releases).

- No necesita permisos de administrador
- Se instala en `%LOCALAPPDATA%\Programs\PuenteCientifico`
- El instalador puede instalar Ollama y un modelo de traducción de forma opcional

**Datos del usuario:** se guardan en `%APPDATA%\PuenteCientifico` (biblioteca, traducciones, notas, ajustes). Desinstalar la app no los borra.

**Problemas al abrir:** ejecuta **Diagnóstico de Puente Científico** desde el menú Inicio. Genera un informe en el Escritorio con información para reportar el problema.

---

## Servidor de IA propio (`puente-ia`)

Desde la 1.6, Windows y Android pueden tener **su propio FreeLLMAPI**, nuevo y único para cada equipo (cuenta y clave creadas en el equipo, escucha solo en `127.0.0.1`):

- **Windows:** Ajustes → Traducción e IA → **«Instalar y activar»** abre una ventana de cmd que instala el servidor (incluido en el instalador; descarga Node.js si falta), pide una clave gratuita y conecta la app. Los botones *Claves*, *Actualizar*, *Probar*, *Panel* y *Apagar* abren la misma terminal. Sin la app: `irm https://humanx123.github.io/puente-cientifico/instalar/puente-ia-windows.ps1 | iex` y luego `puente-ia`.
- **Android:** Ajustes → Motor de IA → En este teléfono → **«Instalar o activar»** abre Termux y hace lo mismo; al terminar, Termux devuelve la conexión a la app (que pregunta antes de guardarla).
- Paquete: [`docs/instalar/servidor.tgz`](docs/instalar/servidor.tgz) (FreeLLMAPI precompilado + [`servidor/puente-ia.mjs`](servidor/puente-ia.mjs)), verificado por SHA-256 en ambos instaladores. Se regenera con `node servidor/empaquetar.mjs <servidor base.tgz>`.

## Versión web y Android (FreeLLMAPI)

Además de la app de escritorio hay una versión ligera para el navegador y para Android (carpeta `movil/`). Usa **FreeLLMAPI** como motor de IA: traduce página a página con glosario, resume y responde preguntas sobre el PDF. Los PDF, traducciones y ajustes se guardan solo en el dispositivo.

Guía con capturas: **[Configurar FreeLLMAPI](https://humanx123.github.io/puente-cientifico/guia-freellmapi.html)**.

- **Motor de IA:** *Servidor propio en el teléfono* (un toque abre Termux e instala, activa o actualiza FreeLLMAPI con el comando `puente-ia`; cada teléfono crea el suyo y la app queda conectada sola), *FreeLLMAPI en el PC* (búsqueda automática en la Wi-Fi y administración remota de sus proveedores y claves con la cuenta del panel; la contraseña no se guarda) o *Motor integrado* (el teléfono usa directamente proveedores gratuitos con tus claves, con respaldo automático; Pollinations funciona sin clave).
- **Filtro por editorial** en la búsqueda de libros (LibGen y Z-Library), en Windows y Android: escribe parte del nombre o elige una de las editoriales de los resultados.
- **Búsqueda de artículos:** OpenAlex, Crossref, Europe PMC, PubMed, arXiv, DOAJ, Zenodo y Open Library, por separado o todas a la vez; filtros por título, autor, año y tipo de archivo; búsqueda con IA (describe lo que buscas en lenguaje natural).
- **Literatura (solo Android):** LibGen, Z-Library (sesión opcional) y descarga directa por DOI, PMID, URL o título (acceso abierto primero y luego Sci-Hub), con Tor a través de Orbot. Espejos y Tor en Ajustes → Literatura.

- **Android:** descarga [`PuenteCientifico-movil-1.6.0.apk`](https://github.com/humanx123/puente-cientifico/releases/download/v1.6.0/PuenteCientifico-movil-1.6.0.apk) (o la última versión en [Releases](https://github.com/humanx123/puente-cientifico/releases)). En **Ajustes → Motor de IA** hay tres modos: **FreeLLMAPI en el PC** (se instala con `irm https://humanx123.github.io/puente-cientifico/instalar/freellmapi-pc.ps1 | iex` en PowerShell, que también activa el acceso por Wi-Fi y autoriza la app web), **En este teléfono** (servidor propio en Termux: «Instalar o activar», «Claves», «Actualizar» y «Apagar» con un toque; la primera vez puede pedir pegar `curl -fsSL https://humanx123.github.io/puente-cientifico/instalar/puente-ia-termux.sh | bash -s -- --botones`) y **Motor integrado** (Pollinations y LLM7 sin registro; Groq, Gemini, Api.Airforce/Kimi y otros con clave gratuita; modelos automáticos y traducción combinada entre proveedores). Guía: [guia-freellmapi.html](https://humanx123.github.io/puente-cientifico/guia-freellmapi.html).
- **Lector (móvil y web):** barra compacta, **modo libro** a pantalla completa (desliza o toca los bordes para pasar página, toca el centro para ocultar los controles, botón Atrás para salir), tamaño y tipo de letra, «Traducir al pasar página» y glosario automático del documento. **Exportar** la traducción como **EPUB** (índice por secciones y salto a cada página del original) o **PDF A5** (índice enlazado y marcadores), también en edición bilingüe; en Android se guarda en `Descargas/Puente Cientifico` y se puede abrir o compartir.
- **Calidad de traducción:** método inspirado en [translate-book](https://github.com/deusyu/translate-book): contexto de las páginas vecinas, glosario de términos del documento, comprobación de que no falten párrafos y reglas de puntuación del idioma. **DeepL opcional** (solo APK, clave gratuita de [DeepL API](https://www.deepl.com/es/pro-api), la misma API que usa [deepl-node](https://github.com/DeepL/deepl-node)): «DeepL + revisión IA» o «Solo DeepL». La clave se guarda solo en el dispositivo.
- **Web:** https://humanx123.github.io/puente-cientifico/app/ — para usarla con FreeLLMAPI en el mismo PC, autoriza la página una vez y reinicia FreeLLMAPI:

  ```powershell
  [Environment]::SetEnvironmentVariable('DASHBOARD_ORIGINS', 'https://humanx123.github.io', 'User')
  ```

  En el navegador muchas revistas bloquean la descarga directa de PDF; en ese caso ábrelo, guárdalo e impórtalo (en Android la descarga funciona).
- Sci-Hub, Z-Library, libros y noticias solo están en la app de escritorio.

Compilar: `cd movil && npm install && npm run build && npx cap sync android && cd android && gradlew assembleRelease` (la firma lee `keystore.properties` de `PC_KEYSTORE_PROPS` o `~/keys/puente-movil/`, fuera del repo). `npm run pages` genera la web en `docs/app`.

---

## Compilar desde el código

**Requisitos:** Windows 10/11 x64, Node 18+, Python 3.11, Inno Setup 6.

```powershell
powershell -ExecutionPolicy Bypass -File build\build.ps1
```

El instalador queda en `build\dist\`.

---

## Desarrollo

```powershell
# Backend
py -3.11 -m venv .venv
.venv\Scripts\pip install -r backend\requirements.txt
.venv\Scripts\python backend\run.py --navegador     # API en http://127.0.0.1:8777

# Frontend (en otra terminal)
cd frontend
npm install
npm run dev    # Interfaz con recarga en caliente en http://localhost:5173
```

---

## Arquitectura

```
backend/
  run.py            lanzador: elige puerto, arranca uvicorn y abre la ventana pywebview (WebView2)
  server.py         API FastAPI y servidor de la interfaz compilada
  puente/
    library.py      biblioteca, renderizado, búsqueda FTS5, notas, exportación
    translate.py    extracción por bloques, traducción por lotes y reconstrucción del PDF
    llm.py          Ollama o API compatible con OpenAI
    assistant.py    preguntas con recuperación de páginas y citas
    glossary.py     glosarios y extracción de términos
    literature.py   OpenAlex, acceso abierto y Sci-Hub (lógica de SciHubEVA)
    news.py         RSS/HTML, etiquetas y programador (lógica de science-hub)
frontend/           React + Vite, se compila a backend/static
build/              Python embebido, instalador Inno Setup, icono
```

---

## Aviso legal

Usa Sci-Hub y Library Genesis conforme a la legislación de derechos de autor de tu país. La app prioriza las copias de acceso abierto cuando existen.

---

## Donar

Si esta app te ayuda en tu investigación, considera apoyar su desarrollo:

**Bitcoin:** `bc1qd9j45f4t0jwyhjhqh2kvz2cr7k8xye460rr2y7`
