# Arquitectura frontend avanzada: código del libro

Este repositorio es el código que acompaña al libro *Arquitectura frontend avanzada: patrones de
diseño para pasar de senior a tech lead (React y TypeScript)*. Cada fragmento de código del libro
sale de aquí: se ejecuta, tiene tests y pasa por CI. No hay código escrito solo para la página.

## Un solo sistema que crece

El libro construye un único sistema a lo largo de sus capítulos: un page builder tipado cuyo
registry de bloques sirve a tres productores, el CMS, los experimentos y un LLM. Cada capítulo
añade una pieza a este repositorio y no reemplaza lo anterior.

| Capítulo | Pieza | Estado |
| --- | --- | --- |
| 2. El registry de componentes tipado | `packages/registry` | Disponible |
| 3. Page builder sobre Server Components | `apps/web`, `packages/blocks-react` y los loaders del registry | Disponible |
| 4. Slots y plugins | `definePlugin` y puntos de extensión tipados | Pendiente |
| 12. UI generativa | servidor MCP que expone el registry | Pendiente |

El resto de los capítulos se suma en el mismo orden que el libro.

## Qué hay hoy: `@afa/registry` (capítulo 2)

- `defineBlock({ type, version, schema, component, migrate })`: el tipo de las props del
  componente **es** `StandardSchemaV1.InferOutput` del schema. No hay interfaces de props
  escritas a mano.
- `createRegistry([...])`: registra la última versión de cada bloque. `BlockDocument` y
  `PageDocument` son uniones discriminadas (tipo y versión) derivadas del registry.
- Versiones con migraciones tipadas y encadenables (v1 → v2 → v3). `up` recibe la salida validada
  de la versión anterior y su resultado se valida otra vez con el schema nuevo.
- `resolveBlock(raw)` y `resolvePage(raw)` validan (también con schemas asíncronos), migran a la
  última versión y nunca lanzan: un bloque desconocido, una versión no soportada o unas props
  inválidas se convierten en un fallback auditado que guarda el motivo y la entrada original.
- `toToolDefinitions(registry)`: exporta el schema de cada bloque como definición de herramienta
  para un LLM, mediante Standard JSON Schema. Si una librería no lo implementa, el bloque se omite
  y el catálogo dice por qué.
- El núcleo solo depende de los tipos de `@standard-schema/spec`. Los ejemplos usan zod 4 y un test
  usa valibot para demostrar que el registry no depende de una librería concreta.

Hay tres bloques de ejemplo en `packages/registry/src/blocks/`: `hero`, `product-grid` y
`testimonial` (con una migración de v1 a v2).

## Capítulo 3: page builder sobre Server Components

`apps/web` es una aplicación Next.js 16.4.6 (App Router, React 19.3.1) con Cache Components
activado. Renderiza una página de un CMS en memoria bloque a bloque:

- Un bloque puede declarar en el registry un `load(props, context)` de servidor y su estrategia de
  caché, `cache: { tags, life }`. El registry sigue sin depender de React ni de Next.js: guarda la
  función y los nombres, y la aplicación los aplica con `'use cache'`, `cacheTag` y `cacheLife`.
  `defineBlock` rechaza un loader sin estrategia de caché.
- `PageRenderer` resuelve la página con `resolvePage` y envuelve cada bloque en su propio
  `<Suspense>`. Los datos de cada bloque se cargan en paralelo y se guardan en caché con la etiqueta
  `block:<id>` más las que declara el bloque (`product:<id>`). Un bloque lento solo retrasa su
  hueco.
- Solo la parte interactiva cruza a `'use client'`: el botón de añadir al carrito, que recibe dos
  cadenas. Un test de contrato sigue los imports de cada módulo `'use client'` y falla si alcanza
  `server-only`, `next/cache`, `next/headers` o `node:*`.
- Un bloque desconocido o inválido, o un loader que falla, se muestra en desarrollo como una nota
  accesible y en producción no se pinta. Siempre se reporta, sin la entrada original.
- La vista previa usa Draft Mode. Publicar un bloque llama a `updateTag('block:<id>')` desde una
  Server Action: caduca ese bloque y los demás conservan su caché.
- El contenido llega por un puerto, `ContentSource`, con un adaptador en memoria. No hay CMS
  externo ni red.

Para verlo en local:

```sh
PREVIEW_SECRET=dev npm run dev
```

Abre http://localhost:3000 y, para la vista previa, http://localhost:3000/api/preview?secret=dev.

## Cómo ejecutarlo

Necesitas Node 24 (`.nvmrc`).

```sh
npm ci
npm run verify
```

`npm run verify` ejecuta, de la comprobación más barata a la más cara: Biome (lint y formato),
`tsc` sin emitir, Vitest (tests de comportamiento, de tipos con `expectTypeOf`, de propiedades con
fast-check y de contrato) y `next build`. También tienes `npm run lint`, `npm run typecheck`,
`npm test` y `npm run build` por separado.

## Tests de contrato

Algunos pasos se mantienen a mano, como registrar un bloque nuevo. Cada uno tiene un test que
falla con un mensaje `Forgotten:` que nombra el paso olvidado. Los pasos están en `AGENTS.md`.

## Configuración para agentes

`AGENTS.md` es la única fuente de instrucciones para agentes de código. `CLAUDE.md`,
`.github/copilot-instructions.md` y `.cursor/rules/agents.mdc` solo apuntan a ese archivo. La
skill `.claude/skills/add-block/` describe el camino para añadir un bloque. El capítulo 16 del
libro explica por qué está organizado así.

## Licencia

El código se publica bajo la licencia MIT (ver `LICENSE`). El texto del libro no forma parte de
este repositorio.

---

## English summary

Companion code for the Spanish book *Arquitectura frontend avanzada* (advanced frontend
architecture with React and TypeScript). One system, a typed page builder whose block registry
serves a CMS, experiments and an LLM, grows chapter by chapter; every code excerpt in the book
comes from this repository, tested in CI. Chapter 2 is `@afa/registry`, a block registry over
Standard Schema with inferred props, versioned blocks with typed migrations, an audited fallback
that never throws, and an export of block schemas as LLM tool definitions. Chapter 3 adds a
Next.js 16 app that renders each block in its own Suspense boundary. Each block's server loader
is cached under `block:<id>`, the only client island is one button, and preview publishes a single
block with `updateTag`. Run `npm ci && npm run verify` on Node 24. Agent instructions live in
`AGENTS.md`. Code under the MIT license.
