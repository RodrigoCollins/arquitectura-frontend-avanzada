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
| 4. Slots y plugins | `packages/plugins`, los plugins de `apps/web` y la prueba de bundle | Disponible |
| 5. El design system como API pública | `packages/tokens`, `packages/ui` y el estilo de `apps/web` | Disponible |
| 6. La frontera servidor-cliente es una frontera de seguridad | `packages/server-functions`, las server functions de `apps/web` y los checks de `tooling/` | Disponible |
| 7. Hexagonal en el frontend: un dominio, tres runtimes | `packages/cart`, `apps/cart-api`, `apps/web/src/cart` y `packages/cart-effect` | Disponible |
| 8. Monorepos con límites reales | `tooling/architecture.ts`, el contrato del workspace y los presupuestos por ruta | Disponible |
| 9. Microfrontends con contratos ejecutables | `packages/federation`, `apps/reviews-remote` y `apps/web/src/remotes` | Disponible |
| 10. La URL como contrato público | `packages/url-state` y la vista del workspace en `apps/web/src/workspace-view` | Disponible |
| 11. Estado de servidor, UI optimista y sync engines | `packages/sync`, las mutaciones de `packages/cart` y el checkout de `apps/web` | Disponible |
| 12. UI generativa: el registry como catálogo seguro para agentes | `packages/agent`, `packages/registry/src/generative.ts`, `apps/web/src/ai` y `apps/registry-mcp` | Disponible |
| 13. Tests de arquitectura y de contrato | `tooling/guards.ts`, el contrato de núcleo compartido, las pruebas plantadas, los pacts del remote y Stryker | Disponible |
| 14. Rendimiento y caché como arquitectura | `apps/web/src/cache` y `apps/web/src/performance` | Disponible |
| 15. Observabilidad del frontend | `packages/telemetry` y la traza del carrito en `apps/web/src/telemetry` | Disponible |
| 16. Evolución sin big bang y liderazgo en la era de los agentes | `docs/adr`, `tooling/fitness.ts`, el libro mayor de presupuestos, `npm run review` y las skills | Disponible |

El resto de los capítulos se suma en el mismo orden que el libro.

## Qué hay hoy: `@afa/registry` (capítulo 2)

- `defineBlock({ type, version, schema, summary, migrate })`: el tipo de las props de `summary`
  (y de la vista de cada bloque) **es** `StandardSchemaV1.InferOutput` del schema. No hay
  interfaces de props escritas a mano. Hasta el capítulo 16, `summary` se llamaba `component`.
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

## Capítulo 4: slots y plugins

El page builder tiene ahora puntos de extensión tipados, y los plugins los rellenan sin que el
host los conozca:

- `@afa/plugins` (`packages/plugins`) no depende de React ni de Next.js. Exporta `definePlugin`,
  `createPluginHost` y dos interfaces vacías, `Slots` y `Register`, que la aplicación amplía con
  *module augmentation* (fusión de declaraciones). `apps/web/src/plugin-host/slots.ts` declara
  tres slots: `page.actions` (cabecera de la página), `block.toolbar` (marco de cada bloque) y
  `sidebar.panels` (pestañas de la barra lateral, cada una con su `label`). Si un plugin
  contribuye a un slot que no existe, lee props que el slot no pasa u omite la `label` de un
  panel, el código no compila. Los tests de tipos lo comprueban con `@ts-expect-error`.
- Las contribuciones se ordenan siempre igual, por `order` y después por id del plugin, sin que
  importe el orden en que la ruta los activa. Un test de propiedades lo comprueba con fast-check.
  Dos plugins con el mismo id lanzan `DUPLICATE_ID` al cargar el módulo.
- Cada contribución se renderiza en el servidor por defecto. Solo cruza a `'use client'` su parte
  interactiva, que recibe datos planos: el botón de compartir y el panel de notas.
- `host.render` nunca lanza. Si un `when` o un `render` falla, esa contribución se convierte en un
  fallback que se reporta igual que el de un bloque: en desarrollo es una nota accesible y en
  producción no se pinta. En el navegador cada contribución va dentro de un error boundary propio.
- La barra lateral guarda cada panel en un `<Activity>` de React 19. Un panel oculto conserva su
  estado: una nota a medio escribir sigue ahí al volver a su pestaña. El HTML del servidor solo
  lleva el panel visible.
- Cada ruta activa sus plugins en su propio `plugins.ts`. `/` activa cuatro (`share`,
  `edit-in-cms`, `outline` y `notes`) y `/care` solo dos. Un test de contrato recorre el grafo de
  imports de cada ruta y demuestra que solo alcanza, en el servidor y en el bundle de cliente, los
  plugins que activa: el panel de notas no viaja con `/care`. El enlace al CMS solo aparece en la
  vista previa.

Para añadir un plugin, sigue "Adding a plugin" en `AGENTS.md` o la skill
`.claude/skills/add-plugin/`.

## Capítulo 5: el design system como API pública, sobre la plataforma

La identidad visual de la aplicación (la del libro: marcos de bloque, etiquetas en monoespaciada,
un azul de selección y un solo acento naranja) sale entera de tokens de diseño. `globals.css` ya
no elige ningún color: solo combina tokens.

- `@afa/tokens` (`packages/tokens`) guarda los tokens en el formato estable del W3C Design Tokens
  Community Group, DTCG 2025.10: primitivas (`core.tokens.json`), una capa por marca (`registry`
  y `mono`) y otra por tema (`light` y `dark`) con los tokens semánticos como alias. Un documento
  del módulo Resolver (`tokens.resolver.json`) dice en qué orden se combinan.
- Un compilador pequeño en TypeScript, sin Style Dictionary, genera `generated/tokens.css` y
  `generated/tokens.ts`. El CSS conserva cada alias como `var(--destino)`: la regla base fija todos
  los tokens y las demás (`[data-theme]`, `[data-brand]`, `prefers-color-scheme`) solo lo que
  cambia. El TypeScript da nombres tipados, el `var()` de cada token y sus valores por marca y
  tema; el layout los usa para el `theme-color` del navegador.
- El compilador nunca lanza: devuelve cada error con su código (`UNKNOWN_REFERENCE`,
  `CIRCULAR_REFERENCE`, `TYPE_MISMATCH`, `MISSING_IN_CONTEXT`...). Los tests de propiedades con
  fast-check comprueban que resolver alias es determinista, que se rechaza exactamente cada token
  de un ciclo y que la cascada del CSS da a cada marca y tema sus propios valores.
- Los tests de contrato comprueban que los archivos generados están al día, que cada token
  semántico tiene valor en cada marca y tema, y que los pares de texto y fondo cumplen el
  contraste AA de WCAG 2.2 en todas las combinaciones.
- Deprecación: `color.select-ink` pasó a llamarse `color.on-select`. El nombre viejo sigue un
  tiempo como alias con `$deprecated`. El tipo lo marca `@deprecated`, `npm run tokens` avisa de
  cada uso, `npm run tokens:codemod` los reescribe y un test falla si queda alguno en `apps/`. El
  alias se retiró en el capítulo 16, cuando su métrica de migración no contó ningún uso.
- `@afa/ui` (`packages/ui`) tiene un `Popover` headless sin una línea de JavaScript: el atributo
  `popover` de HTML abre, cierra (también con Escape o con un clic fuera) y gestiona el foco, y el
  botón que lo abre es su ancla implícita, así que CSS anchor positioning (`position-area`) lo
  coloca. Donde no hay anchor positioning, el navegador lo centra. El botón de compartir de la
  página lo usa.
- Base UI queda como comparación y no como dependencia: su `Popover` posiciona con Floating UI en
  JavaScript, y aquí lo hace el navegador. La apertura se anima en CSS con `@starting-style`,
  porque el estado abierto es del navegador. `<ViewTransition>` y `addTransitionType` de React
  19.3 animan lo que React sí controla: el mensaje de resultado de compartir, distinto si salió
  bien o mal.

Para añadir o renombrar un token, o una marca o un tema, sigue "Adding a token" en `AGENTS.md` o
la skill `.claude/skills/add-token/`.

## Capítulo 6: la frontera servidor-cliente es una frontera de seguridad

Una Server Action es un endpoint público: el cliente solo guarda su ID, y cualquiera que pueda
enviar el mismo POST la llama, muestre lo que muestre la interfaz. El caso de estudio es
React2Shell (CVE-2025-55182, diciembre de 2025): una ejecución remota de código sin autenticación
en la deserialización del protocolo de RSC. Las fuentes de cada dato están en
`docs/security-sources.md`. El repositorio no reproduce la vulnerabilidad.

- `@afa/server-functions` (`packages/server-functions`), sin framework:
  `defineServerFunction({ name, input, policy, handler })`. En cada llamada lee al usuario por un
  puerto (`Session`), responde `UNAUTHENTICATED` sin leer la entrada si la política lo exige,
  valida la entrada con Standard Schema (`INVALID_INPUT`), pregunta a la política (`FORBIDDEN`,
  `RATE_LIMITED`), ejecuta el handler y comprueba que la respuesta sea un `Result` de datos
  planos. Nunca lanza: un fallo inesperado es `INTERNAL` con un `errorId`, y el error real va al
  log del servidor con ese id.
- Los tipos llegan al cliente: el handler recibe la salida del schema, y quien llama ve el valor y
  los errores exactos (`ResultOf`). Devolver una función, un `Date` o una instancia de clase es un
  error de tipos, y también un `INTERNAL` en ejecución. No hay funciones públicas implícitas: la
  política es obligatoria, y `anyone()` es la forma explícita de decir "pública".
- `publishBlock` ya pasa por aquí: solo el editor en Draft Mode puede publicar, y la barra de
  vista previa muestra un mensaje por cada código de error. `app/actions.ts` es el único módulo
  `'use server'` y cada export solo delega en su server function.
- La salida de un LLM es entrada no confiable: `proposeBlock` recibe una llamada a herramienta y
  la resuelve con `toolCallToBlock` y `resolveBlock`. Los tests prueban herramientas inventadas,
  props enormes, un `javascript:` como enlace, props que el schema no declara e instrucciones de
  prompt injection dentro del texto, que quedan como texto escapado.
- Tests de contrato: ningún módulo que llegue a una isla lee `process.env` salvo
  `NEXT_PUBLIC_*`, la lista de módulos `'use server'` y la de server functions con su política
  están fijadas, y no se permite ningún `'use server'` dentro de una función.
- Lo que el diseño contiene y lo que no: la validación, la autorización y las respuestas planas
  protegen la lógica de la aplicación, pero React2Shell estaba en la deserialización, antes de
  que corra cualquier código de la aplicación. Contra eso solo sirve actualizar `next`, que trae
  su propia copia del servidor de React.

Para añadir una server function, sigue "Adding a server function" en `AGENTS.md` o la skill
`.claude/skills/add-server-function/`.

## Capítulo 7: hexagonal en el frontend, un dominio y tres runtimes

El carrito de la grilla de productos deja de ser un contador de la isla y pasa a ser un dominio con
puertos, que corre igual en el servidor de Next.js, en el navegador y en un worker de edge:

- `@afa/cart` (`packages/cart`) no importa nada ni nombra ningún global de un runtime: ni
  `process`, ni `window`, ni `fetch`, ni `Date.now`. Tiene el dominio (líneas, límites, precios en
  céntimos enteros), dos puertos (`CartRepository` y `PriceList`) y los casos de uso sobre ellos
  (`cartCommands` y `cartPricing`). Los errores del dominio son valores; un puerto que falla
  rechaza, y cada runtime decide cómo informarlo.
- Cada runtime tiene una raíz de composición que elige sus adaptadores. En el servidor,
  `quoteCart` (una server function pública) pone precio a un carrito con el catálogo de la grilla.
  En el navegador, el carrito vive en `localStorage` y llega a la isla por contexto, a través de un
  puerto que declara la propia isla; las páginas siguen siendo estáticas. En el edge,
  `apps/cart-api` es un `fetch` estándar sobre un almacén clave-valor, con un `tsconfig.json` sin
  tipos de Node.
- Cada adaptador pasa la suite de contrato de su puerto (`@afa/cart/testing`), y un test deriva de
  los fuentes la lista de adaptadores y falla si alguno no la ejecuta.
- `@afa/cart-effect` escribe el mismo caso de uso con servicios y layers de Effect 4, para
  comparar: los errores de infraestructura pasan a estar en el tipo, y el bundle mínimo pasa de
  unos 2 KB a unos 41 KB (`npm run measure:cart`).

Para añadir un adaptador, sigue "Adding a cart adapter" en `AGENTS.md` o la skill
`.claude/skills/add-cart-adapter/`.

## Capítulo 8: monorepos con límites reales

Los límites entre paquetes dejan de ser una convención y pasan a ser un contrato que corre en
`npm test`:

- `tooling/architecture.ts` coloca cada paquete en una capa (`core`, `view`, `comparison`, `app`)
  y dice qué capas puede importar cada una. `tooling/workspace.contract.test.ts` lee el workspace
  entero y falla si un módulo importa un paquete que su `package.json` no declara (una dependencia
  fantasma que solo resuelve el hoisting de npm), si importa otro paquete por una ruta y no por sus
  `exports`, si un manifiesto declara un paquete del workspace que nadie importa, si hay un ciclo
  o si un import va contra las capas.
- `apps/web/src/route-budgets.contract.test.ts` empaqueta con Rolldown el código de cliente de cada
  ruta (minificado para producción, sin el framework) y lo compara con un presupuesto de bytes por
  ruta. Si se pasa, nombra los módulos más pesados. Además, falla si una isla importa un archivo de
  datos JSON o si el bundle nombra una URL absoluta.
- `npm run measure:routes` imprime los bytes de cada ruta.

El contrato encontró dos dependencias fantasma reales: los bloques que exporta `@afa/registry`
usaban zod, declarado solo en `devDependencies`, y `tooling/` usaba `effect` sin declararlo.

Para añadir un paquete, sigue "Adding a package" en `AGENTS.md` o la skill
`.claude/skills/add-package/`.

## Capítulo 9: microfrontends con contratos ejecutables

Otro equipo aporta bloques al registry sin desplegar la web: un remote de Module Federation 2 que
el page builder carga en tiempo de ejecución, en el servidor.

- `apps/reviews-remote` es la aplicación de ese equipo. Vite 8 y `@module-federation/vite` la
  construyen como remote: expone `./blocks-v1` (las definiciones de los bloques `reviews-*` y sus
  vistas, Server Components) y comparte React como singleton. Sus tests ejecutan el contrato de
  bloque del registry (`@afa/registry/testing`), la admisión del host y un presupuesto de bytes
  de su build.
- `@afa/federation` (`packages/federation`) lee el `mf-manifest.json` del remote como dato no
  confiable y negocia los módulos compartidos antes de ejecutar ni una línea del remote.
- `apps/web/src/remotes` carga el remote con el runtime de Module Federation (Next.js 16 compila
  con Turbopack, que no tiene plugin de Module Federation), admite sus bloques y sus vistas, y
  federa el registry: un tipo `reviews-*` se resuelve con el remote. Si el remote no carga, sus
  bloques caen al fallback auditado (`remote-unavailable`) y la página se publica igual.
- `npm run measure:remote` imprime lo que el remote cuesta al host, compartiendo zod y sin
  compartirlo.

Para añadir un bloque a un remote, o un remote nuevo, sigue "Adding a remote block" y "Adding a
remote" en `AGENTS.md` o la skill `.claude/skills/add-remote/`.
## Capítulo 10: la URL como contrato público

La vista del editor (qué panel está abierto, qué bloques están seleccionados) vive en la URL, y un
enlace compartido se trata como una API pública:

- `@afa/url-state` (`packages/url-state`) define consultas tipadas y versionadas: tipos de valor
  sin caracteres que escapar, versiones con migraciones tipadas (`{ from, up }`, como las de los
  bloques) y un codec cuyo `decode` lee cualquier consulta sin lanzar y cuyo `encode` escribe la
  única forma canónica.
- `@afa/url-state/testing` publica `urlContract`: las versiones publicadas no cambian (una
  instantánea de solo agregado), cada enlace fijado sigue abriendo la misma vista, y tres
  propiedades con fast-check (ida y vuelta, enlaces de versiones anteriores, cualquier consulta).
- En el navegador, la barra de direcciones es un puerto con dos adaptadores: la Navigation API
  donde existe y la History API donde no. Las páginas siguen siendo estáticas.

Para cambiar la URL sin romper enlaces, sigue "Changing a URL" en `AGENTS.md` o la skill
`.claude/skills/change-url/`.

## Capítulo 11: estado de servidor, UI optimista y sync engines

El carrito del navegador deja de vivir solo en `localStorage` y se sincroniza con una copia en el
servidor:

- `@afa/sync` (`packages/sync`) es un núcleo sin framework: una máquina de estados tipada como
  tabla (`defineMachine`), un receptor que aplica cada mutación una sola vez (`receive`,
  `createReceiver`) y un motor local-first (`createSyncEngine`): una cola de mutaciones con clave
  de idempotencia, un push en vuelo cada vez, reintentos con backoff y una vista optimista que se
  deshace sola cuando el servidor rechaza un cambio.
- `syncCart` es la server function que recibe la cola; `quoteCart` pone precio al checkout de
  `/cart`, que usa `useOptimistic` para mostrar una estimación mientras el servidor responde.
- Los tests corren sobre un reloj falso y una red simulada que se parte, pierde respuestas y
  duplica peticiones; un test de propiedades comprueba que dos motores convergen con el servidor
  sin aplicar nada dos veces.
- `CART_TOOLS` expone el carrito a un modelo como herramientas: su edición entra en la misma cola.

Para añadir un tipo de mutación, sigue "Adding a cart mutation kind" en `AGENTS.md`.

## Capítulo 12: UI generativa, el registry como catálogo seguro para agentes

Un modelo propone bloques y el registry decide cuáles llegan a una página:

- `packages/registry/src/generative.ts` admite la salida de un modelo como bloques: la copia una
  vez como datos planos, con límites de tamaño, profundidad y número de valores, antes de que el
  schema la lea (`copyModelInput`, `admitToolCall`), y llena un borrador de página con un límite
  de bloques (`createDraft`).
- `@afa/agent` (`packages/agent`) pone el modelo detrás de un puerto: el bucle del agente
  (`runAgent`), presupuestos de pasos, tokens, coste y tiempo (`createMeter`), prompts versionados
  con huella (`definePrompt`) y las métricas de las evals (`scoreEval`).
- `apps/web/src/ai` lo compone: el módulo del proveedor (`provider.ts`, con el AI SDK), el prompt
  `compose-page` como archivo publicado y las evals de UI generativa, que en CI reproducen
  ejecuciones grabadas sin red ni clave (`npm run eval`) y, a demanda, llaman al modelo
  (`npm run eval:live`, con `ANTHROPIC_API_KEY` en el entorno).
- `apps/registry-mcp` sirve el registry por MCP: el catálogo como recurso, cada bloque como
  herramienta con su propio schema y una vista previa como MCP App. `.mcp.json` lo arranca.

Para cambiar un prompt o añadir un caso de evaluación, sigue "Changing a prompt" y "Adding an eval
case" en `AGENTS.md`.

## Capítulo 13: tests de arquitectura y de contrato

Los tests de arquitectura que fueron llegando capítulo a capítulo pasan a ser un sistema:

- `tooling/guards.ts` lista cada guarda con su tipo, la regla que protege, la sección de
  `AGENTS.md` que la explica y el test que demuestra que puede fallar; `guards.contract.test.ts`
  comprueba la lista, los mensajes `Forgotten:` contra los pasos de `AGENTS.md` y que ninguna
  guarda se salte un test.
- Los nueve núcleos y el worker de edge declaran su frontera como datos y la comprueban con un solo contrato
  (`tooling/core-boundary-contract.ts`), que recorre cada subcarpeta y lee el AST.
- Los `*.planted.test.ts` corren las suites de contrato contra implementaciones con un bug
  plantado, y `tooling/planted.test.ts` fija qué test falla con cada uno.
- El remote de reseñas guarda el pact de cada consumidor (`apps/reviews-remote/consumers/`) y lo
  verifica en cada release.
- Los presupuestos por ruta tienen trinquete y `npm run mutation` pasa Stryker por el código de
  las guardas.

## Capítulo 14: rendimiento y caché como arquitectura

La caché deja de ser una llamada suelta a `cacheTag` y pasa a ser un contrato:

- `apps/web/src/cache/` declara las familias de etiquetas (qué cubre cada una y quién es su
  dueño), cada ámbito `'use cache'` con su clave y las familias que lleva, y cada mutación que
  caduca etiquetas, cómo y desde qué módulo. `tagScope` y `expire` son la única puerta a
  `cacheTag`, `updateTag` y `revalidateTag`, y sus tipos solo aceptan lo declarado.
- Un test de contrato encuentra los ámbitos en el código, comprueba que ninguno compartido tenga en
  la clave o alcance datos de un visitante, y que cada familia tenga quien la caduque.
- `POST /api/catalog-changed` caduca `product:<sku>` en segundo plano cuando cambia el catálogo.
- Cada ruta exporta `ensureStatic = 'navigation'`, y `npm run check:shell` mide, sobre la salida
  de `next build`, el HTML, el JavaScript que carga (framework incluido), el CSS, las fronteras de
  Suspense que el HTML deja esperando y las etiquetas de cada ruta.

Para añadir un ámbito de caché, sigue "Adding a cache scope" en `AGENTS.md`.

## Capítulo 15: observabilidad del frontend

Una traza por interacción, del clic al receptor del carrito:

- `@afa/telemetry` (`packages/telemetry`) es un núcleo sin framework: un tracer con buffers
  acotados y muestreo por id de traza, el `traceparent` del W3C leído como entrada no confiable,
  una lista de atributos permitidos que es el contrato de redacción, un adaptador a OTLP/JSON y un
  span por llamada a un modelo, con tokens y coste.
- Añadir al carrito es la interacción `cart.add`; el push de la cola la enlaza y envía su
  `traceparent` a `syncCart`, cuyo span de servidor continúa la traza. Cada server function
  responde dentro de su span; cada fallback y cada incidente se registran aunque la traza no esté
  muestreada.
- El navegador envía sus spans con `sendBeacon` a `/api/telemetry`, que los vuelve a leer como
  entrada no confiable. El servidor los exporta por OTLP/HTTP a `AFA_OTLP_TRACES_URL` o, sin ella,
  como una línea por span.

Para añadir un span, sigue "Adding a span" en `AGENTS.md`.

## Capítulo 16: evolución sin big bang y liderazgo en la era de los agentes

El sistema cambia sin reescribirse, y las decisiones quedan donde el código las hace cumplir:

- Decisiones como código: `docs/adr/` guarda los registros de decisión, cada uno con su dueño y
  las guardas que lo sostienen; cada guarda de `GUARDS` nombra los registros que sostiene, y
  `tooling/adr.contract.test.ts` exige que las dos listas coincidan.
- Expand and contract con métrica: el `component` de un bloque pasó a llamarse `summary` en
  pasos (ampliar, contar, migrar con un codemod, contraer). `tooling/fitness.ts` cuenta lo que
  queda del camino viejo y `tooling/ratchet.json` solo deja que baje. `npm run fitness` lo lista;
  `npm run codemod -- block-summary` migra lo que puede probar. Un remote que todavía envía
  `component` aparece en el log como `[remote-deprecated]`.
- Presupuestos con historia: cada cambio del presupuesto de una ruta es una línea de
  `apps/web/src/route-budgets.ledger.ts`, con la medida, el dueño y el motivo; una deriva de más
  del 10 % sobre la última decisión aceptada exige un registro propio (ADR-0006).
- Revisión: `npm run review -- origin/main` ordena un cambio como conviene leerlo (decisiones,
  guardas, código) y `.github/CODEOWNERS` da al dueño la revisión de cada archivo que es una
  decisión.

Para cambiar una API publicada, sigue "Evolving an API" en `AGENTS.md`; para registrar una
decisión o mover un presupuesto, "Recording a decision" y "Changing a route budget".

## Cómo ejecutarlo

Necesitas Node 24 (`.nvmrc`).

```sh
npm ci
npm run verify
```

`npm run verify` ejecuta, de la comprobación más barata a la más cara: Biome (lint y formato),
`tsc` sin emitir, Vitest (tests de comportamiento, de tipos con `expectTypeOf`, de propiedades con
fast-check y de contrato), el build (el remote de reseñas con Vite y la web con `next build`) y
`npm run check:shell`, que mide la salida del build contra los presupuestos de cada ruta. También tienes `npm run lint`, `npm run typecheck`,
`npm test` y `npm run build` por separado, y `npm run tokens` para regenerar los tokens.

## Tests de contrato

Algunos pasos se mantienen a mano, como registrar un bloque nuevo. Cada uno tiene un test que
falla con un mensaje `Forgotten:` que nombra el paso olvidado. Los pasos están en `AGENTS.md`.

## Configuración para agentes

`AGENTS.md` es la única fuente de instrucciones para agentes de código. `CLAUDE.md`,
`.github/copilot-instructions.md` y `.cursor/rules/agents.mdc` solo apuntan a ese archivo. Las
skills `.claude/skills/add-block/`, `.claude/skills/add-plugin/`, `.claude/skills/add-token/`,
`.claude/skills/add-server-function/`, `.claude/skills/add-cart-adapter/`,
`.claude/skills/add-package/`, `.claude/skills/add-remote/`, `.claude/skills/change-url/`,
`.claude/skills/change-prompt/`, `.claude/skills/add-guard/`, `.claude/skills/add-cache-scope/`,
`.claude/skills/add-span/`, `.claude/skills/evolve-api/` y `.claude/skills/record-decision/`
describen el camino para añadir un bloque, un plugin, un token, una server function, un adaptador
del carrito, un paquete, un bloque de un remote, una guarda, un ámbito de caché y un span, para
cambiar una URL, un prompt o una API publicada, y para registrar una decisión. `.mcp.json` arranca el servidor MCP
del registry para los agentes que trabajan en el repositorio. El capítulo 16 del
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
is cached under `block:<id>`, the only block island is one button, and preview publishes a single
block with `updateTag`. Chapter 4 adds `@afa/plugins`: typed extension points declared by module
augmentation, plugins that render on the server and ship only their interactive part, sidebar
panels kept in `<Activity>`, and a contract test proving a route ships only the plugins it
enables. Chapter 5 adds `@afa/tokens`, DTCG 2025.10 tokens compiled by a small tested TypeScript
compiler into CSS custom properties per brand and theme and a typed module, with contrast checks
and a deprecation codemod, and `@afa/ui`, a headless Popover on the HTML popover attribute,
placed by CSS anchor positioning with no JavaScript. Chapter 6 adds `@afa/server-functions`:
server functions as public endpoints with a contract (Standard Schema validation, an
authorization policy through a session port, a typed Result that never throws, an error id
instead of an internal message), the preview's publish action and an LLM tool call migrated to
it, and contract tests that keep server variables out of client bundles. Chapter 7 adds
`@afa/cart`, a cart domain with ports and no runtime, run by three composition roots (a server
function in Next.js, the browser over localStorage, an edge fetch handler over a key-value store),
with a contract suite every adapter passes, and the same command written with Effect 4 layers
for comparison. Chapter 8 holds the workspace to a declared graph (declared dependencies, imports
through `exports` only, no cycles, layers in `tooling/architecture.ts`) and each route's client
code, bundled by Rolldown, to a byte budget. Chapter 9 adds a Module Federation 2 remote, built
with Vite 8, that contributes blocks to the registry at run time: the host reads its manifest,
negotiates shared versions before running any of its code, admits its blocks by the registry's
rules, and falls back per block when the remote is unavailable. Run `npm ci && npm run verify` on Node 24. Agent instructions live in
`AGENTS.md`. Code under the MIT license.
