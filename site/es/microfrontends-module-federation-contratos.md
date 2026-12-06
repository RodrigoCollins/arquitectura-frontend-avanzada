---
title: "Microfrontends con Module Federation y contratos ejecutables"
description: "Microfrontends con Module Federation 2 y Next.js 16: qué funciona con el App Router, el contrato del remoto, la negociación de singletons y cuándo evitarlos."
tags: [microfrontends, nextjs, react, webdev]
chapter: 9
---

*Por el autor de Arquitectura frontend avanzada*

La mayoría de los artículos sobre microfrontends muestran un diagrama de cajas, un archivo de configuración y un "funciona". Lo que casi nunca cuentan es qué pasa en la costura: el punto donde el código de otro equipo entra en tu página en tiempo de ejecución, sin que tu compilador lo haya visto nunca.

Este artículo empieza por esa costura. El ejemplo es real y está en un repositorio público: una aplicación Next.js 16 con App Router (el host) carga en el servidor bloques que publica otro equipo (el remoto de reseñas) con Module Federation 2. Verás qué funciona y qué no con Next.js a diciembre de 2026, cómo se escribe un contrato que el remoto cumple antes de publicar y el host comprueba antes de ejecutar, y cuánto cuesta todo, medido en bytes.

## Primero: ¿necesitas microfrontends?

Muchos equipos llegan a los microfrontends por un problema de organización: un tren de despliegue único, revisiones que bloquean, equipos que se pisan. Y lo resuelven con una herramienta de runtime. A veces es correcto. Otras veces, un monorepo con límites entre paquetes y despliegues por ruta resuelve lo mismo sin pagar la costura.

Un criterio concreto: hay caso para microfrontends cuando dos equipos necesitan desplegar a ritmos distintos **y** sus piezas se componen en la misma página. Si solo necesitan no pisarse, no lo hay.

## Lo que pierdes al cruzar la costura

Cuando compilas todo junto, el build te da cuatro garantías gratis. Con un remoto, las pierdes:

- **Tipos.** El compilador del host no ve el código del remoto. Un campo renombrado se descubre cuando una página lo usa.
- **Dependencias compartidas.** Si el remoto trae su propia copia de React, hay dos en el proceso, y los hooks dejan de funcionar. Si trae su propio zod, pagas cientos de kilobytes extra.
- **Disponibilidad.** El remoto es otro despliegue: puede faltar, tardar o estar en una versión que el host no entiende.
- **Confianza.** Si lo cargas en el servidor, su código corre con los privilegios del servidor.

Module Federation resuelve el transporte: cómo el host encuentra el código y cómo negocian los módulos compartidos. Las otras garantías son trabajo de arquitectura.

## Next.js 16 y Module Federation: qué funciona a diciembre de 2026

La vía clásica era `@module-federation/nextjs-mf`, un plugin de webpack. A diciembre de 2026 no es una opción para un proyecto con App Router, por dos razones independientes:

- Next.js 16 usa Turbopack por defecto, también en `next build`, y la documentación de Turbopack dice que no admite plugins de webpack.
- El README de `nextjs-mf` declara el soporte de Next.js en modo de mantenimiento, y el issue que enlaza (#3153, de noviembre de 2024) dice que el App Router no está soportado.

Podrías volver a webpack con `next build --webpack` y usar el Pages Router. Sería elegir el framework por una herramienta. La alternativa que usa el repositorio: **el host no usa plugin**. Usa solo el runtime de Module Federation 2 (`@module-federation/runtime`, con `createInstance` y `loadRemote`), que no depende del bundler. El remoto sí se construye con plugin, pero con Vite 8 y `@module-federation/vite`.

Sin plugin en el host, Turbopack no debe intentar resolver la importación del remoto al compilar, porque el remoto ni siquiera existe en ese momento. En `apps/web/src/remotes/load-remote.ts`:

```ts
const importEntry = (url: string): Promise<unknown> =>
  import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
```

Y el remoto se carga **en el servidor**. Sus bloques son Server Components, así que llegan al navegador como HTML. La ruta no gana ni un byte de JavaScript de cliente. El precio es la confianza: el código del remoto corre en tu proceso, y solo deberías cargar remotos que tu propia configuración lista.

Lo que el plugin habría hecho en build (resolver el remoto, declarar lo compartido, generar tipos), aquí lo hace el host en tiempo de ejecución con funciones puras y probadas. Es más código, y es código que puedes testear.

## El contrato del remoto

El build del remoto declara qué expone y qué comparte. En `apps/reviews-remote/vite.config.ts`:

```ts
    federation({
      name: 'reviews',
      filename: 'remoteEntry.js',
      manifest: true,
      dts: false,
      exposes: { './blocks-v1': './src/blocks-v1.ts' },
      shared: {
        react: { singleton: true, requiredVersion: '^19.3.0' },
        'react/jsx-runtime': { singleton: true, requiredVersion: '^19.3.0' },
        zod: { singleton: false, requiredVersion: '^4.6.0' },
      },
    }),
```

Hay tres decisiones en ese bloque.

**La versión del contrato va en el nombre.** El host pide `./blocks-v1`. Un cambio incompatible se publica como `./blocks-v2` al lado del primero, y conviven hasta que el host migra. Nunca se edita lo ya publicado.

**React es singleton; zod no.** Tiene que haber un solo React en el proceso, el del host, porque los elementos que crea el remoto se renderizan en el árbol del host. Zod se toma del host si su versión encaja en el rango; si no, el remoto carga su copia.

**Cada remoto tiene un espacio de nombres.** Este equipo es dueño de todos los tipos `reviews-*` y de ninguno más. Un bloque guardado en el CMS dice con su tipo qué equipo lo sirve.

Lo interesante es dónde se verifica. El remoto ejecuta en su propio CI **la misma función de admisión que usará el host**, importada del paquete del registry. En `apps/reviews-remote/src/remote.contract.test.ts`:

```ts
  it('passes the host admission: its namespace, a description, no loader, no type twice', () => {
    const admitted = admitRemoteBlocks('reviews', exposed, []);
    expect(admitted.ok ? [] : admitted.error).toEqual([]);
  });
```

Si el equipo añade un bloque fuera de su espacio de nombres, su CI falla antes de publicar, con el mismo mensaje que vería el host.

El build también es parte del contrato. Un test construye el remoto como lo haría el CI y busca la marca con la que React 19 identifica sus elementos en los archivos que el host cargará. Del mismo directorio, `apps/reviews-remote/src/build.contract.test.ts`:

```ts
    const withReact = remoteBytes(read.value, agreement.value, built.sizeOf).files.filter((file) =>
      readFileSync(join(built.dir, file), 'utf8').includes('react.transitional.element'),
    );
```

Ese test existe por un tropiezo real. Construido desde un runner de tests, el plugin de Vite se desactivaba solo, el JSX salía con el runtime de desarrollo y una copia de React acababa dentro del remoto. La lección vale para cualquier stack: el build que prueba tu CI tiene que ser el que despliegas, y conviene probar el resultado, no la configuración.

## Negociar los singletons antes de ejecutar

Module Federation 2 publica un `mf-manifest.json` con lo que el remoto expone y comparte, y con qué versiones. El host lo lee como un dato no confiable y decide **antes de importar nada**. En `packages/federation/src/negotiate.ts`:

```ts
  for (const { name, singleton, requiredVersion } of manifest.shared) {
    // Own keys only: `constructor` or `toString` are not modules the host provides.
    const provided = Object.hasOwn(host, name) ? host[name] : undefined;
    const mustBeSingleton = contract.singletons.includes(name);
    if (mustBeSingleton && !singleton) {
      issues.push({
        code: 'NOT_SINGLETON',
        name,
        detail: `the remote shares ${name} as a copy of its own: there is one ${name} per process`,
      });
      continue;
    }
```

El resultado es un acuerdo (qué módulos vienen del host y de cuáles carga su copia el remoto) o una lista completa de problemas: un singleton que no se comparte, una versión fuera de rango, un rango que el host no sabe leer. El host solo entiende rangos exactos, `~` y `^`; cualquier otro es desacuerdo.

¿Por qué negociar si el runtime ya negocia? Porque el repositorio comprobó qué hace el runtime cuando la versión de un singleton no encaja: avisa en la consola y comparte la copia del host igualmente. Un test de caracterización en `apps/web/src/remotes/mf-runtime.characterization.test.ts` fija ese comportamiento:

```ts
    expect(element?.fromHost).toBe(true);
    expect(warn.mock.calls.flat().join(' ')).toContain(
      'Version 18.3.1 from lenient-host of shared singleton module react/jsx-runtime does not satisfy the requirement of reviews which needs ^19.3.0',
    );
```

Para un runtime genérico es razonable. Para un servidor en producción, un aviso en la consola es un mensaje que nadie lee hasta el incidente. La negociación propia lo convierte en un rechazo antes de ejecutar una línea del remoto. Y como es comportamiento de una librería ajena, queda fijado en un test: si una versión futura cambia, lo sabrás.

## Admitir, federar y caer con nombre

Cargar el módulo no es aceptarlo. El host copia lo que exporta el remoto y le aplica las mismas reglas que a un bloque local, más tres propias: el tipo dentro de su espacio de nombres, una descripción y ningún loader de datos. El comentario de la función es honesto sobre el alcance: la admisión comprueba forma, no intención. No es un sandbox; la protección real es quién puede añadir un remoto a la lista.

Después, el registry del host enruta por espacio de nombres: los tipos `reviews-*` al registry del remoto, el resto al local. En `packages/registry/src/federation.ts`:

```ts
    if (route === undefined || type === null) return local.resolveBlock(raw);
    if (route.registry === null) {
      const detail = route.state.status === 'unavailable' ? route.state.detail : 'not loaded';
      return fallback(raw, { kind: 'remote-unavailable', type, remote: route.name, detail });
    }
```

Si el remoto no cargó, sus bloques se convierten en un fallback con motivo `remote-unavailable`, bloque a bloque. El resto de la página se renderiza. Sin el remoto, el build no falla: registra el motivo y publica la página sin ese bloque.

Dos dueños para un mismo tipo, en cambio, sí deben romper el build y no una página. La comprobación ocurre al cargar el módulo de configuración. En `apps/web/src/remotes/remotes.ts`:

```ts
export const REMOTES = [{ name: 'reviews' }] as const;
```

Justo debajo, una llamada a `federateRegistry` con esa lista lanza `NAMESPACE_TAKEN` durante `next build` si un nombre de remoto se solapa con un tipo local.

## El contrato del consumidor

Falta un caso: el remoto cambia su schema y actualiza sus propios ejemplos. Sus tests pasan, pero el contenido que el host ya guardó deja de validar. Por eso el host tiene su propio test, que construye el remoto, lo carga con la configuración de producción y resuelve cada bloque guardado de ese espacio de nombres. En `apps/web/src/remotes/remote-content.contract.test.ts`:

```ts
const host = { shared: hostShared, contract: blocksContract, timeoutMs: 5_000 };
const composed = composeRemotes(appRegistry.types, [
  { name: 'reviews', loaded: await loadRemote('reviews', built.dir, host) },
]);
const registry = federateRegistry(appRegistry, composed.registrations);
```

Es un contrato dirigido por el consumidor en su forma más simple: ejecutar al proveedor contra los datos reales. Con el remoto en otro repositorio, la misma idea correría contra la versión publicada antes de promoverla.

## Cuánto cuesta, medido

El repositorio mide lo que el host carga del remoto, en el commit `b894739`, con Vite 8.4.0 y `@module-federation/vite` 1.25.2:

```text
host shares zod: 9 files, 103765 B, 33292 B gzip; own copies: none
host keeps zod to itself: 10 files, 497142 B, 126224 B gzip; own copies: zod
```

Dos lecturas. Casi todo es infraestructura: el runtime de Module Federation y el contenedor suman unos 87 kB minificados, un coste fijo por remoto. Y compartir importa: si el host no ofrece zod, el remoto carga su copia de 393.377 B y el total pasa de unos 104 kB a casi 500 kB. La negociación no es un trámite.

## Cómo falla en producción

- **El remoto despliega y no aparece.** La página está prerenderizada y en caché, y el proceso del host tiene la versión vieja en memoria. El runtime guarda cada entrada importada por su URL durante toda la vida del proceso.
- **Una versión nueva en la misma URL.** Un proceso sigue con la vieja y otro arranca con la nueva. Trata cada versión como una carpeta que se escribe una vez.
- **El remoto tarda.** El host espera un tiempo límite y renderiza sin él; si pasa durante el prerender, el fallback queda en la página estática.
- **Alguien convierte la lista de remotos en configuración del CMS.** A partir de ahí, quien edita contenido decide qué código corre en tu servidor.

## Cuándo no usar microfrontends

- **Equipos que despliegan juntos.** Un monorepo con límites resuelve el pisarse sin runtime ni segundo build.
- **Piezas que no se componen.** Si cada equipo tiene páginas enteras, rutas servidas por aplicaciones distintas bajo un mismo dominio separan los despliegues sin compartir proceso.
- **Código de terceros.** Un remoto corre con tus privilegios; para un widget ajeno, un iframe en otro origen aísla mejor.
- **El remoto necesita tu estado.** Si un bloque necesita la sesión o el carrito del host, la costura atraviesa el dominio, y eso es un diseño entre equipos, no una línea en `shared`.

## Para ir más lejos

Este artículo resume el capítulo 9 de *Arquitectura frontend avanzada*. El capítulo desarrolla lo que aquí queda en una línea: cómo el host lee el manifiesto sin dejar que apunte fuera de su carpeta, la copia del schema para que el remoto no pueda cambiarlo después de la admisión, el renderizado en caché etiquetada por remoto, por qué los mensajes de error del remoto nunca van al log y los cinco fallos que encontró una revisión adversaria. El repositorio, con licencia MIT, está en [github.com/RodrigoCollins/arquitectura-frontend-avanzada](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada): ejecuta `npm run measure:remote` y prueba a subir el `requiredVersion` de React en el remoto. La edición en español del libro está en [Hotmart](https://go.hotmart.com/I108816977I).
