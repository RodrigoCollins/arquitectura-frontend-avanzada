---
title: "Arquitectura frontend: decisiones ejecutables, no diagramas olvidados"
description: "Arquitectura frontend que se cumple sola: ADR en el repositorio, reglas convertidas en tests con mensajes útiles y criterios para saber qué decidir."
tags: [frontend, arquitectura, typescript, testing]
chapter: 1
---

*Por el autor de Arquitectura frontend avanzada*

Casi todo equipo de frontend tiene un diagrama de arquitectura. Suele estar en una presentación o en una página de la wiki, con cajas para los paquetes y flechas para las dependencias. Y casi todo equipo sabe, aunque no lo diga, que el código hace tiempo que no se parece a ese dibujo.

No es por descuido. Es porque el diagrama no participa en nada. Nadie lo ejecuta. Cada pull request que lo contradice entra sin que nada proteste, y la distancia entre el dibujo y el código crece un import cada vez.

Este artículo propone otra forma de pensar la arquitectura frontend: como un conjunto de decisiones, cada una con dos partes. Una explica por qué se tomó. La otra comprueba, en cada commit, que se sigue cumpliendo. Todo el código que verás sale de un repositorio público de TypeScript, React y Next.js donde esta idea se aplica de punta a punta.

## Una decisión que nadie tomó

Imagina un page builder sencillo. Las páginas se guardan como datos: una lista de bloques, cada uno con un campo `type` y sus props. Un componente recorre la lista y un `switch` sobre el tipo elige qué pintar. El `default` lanza un error, porque a alguien le pareció más seguro fallar en voz alta.

Un día, alguien de contenidos pega un bloque con el tipo escrito con mayúscula inicial. El panel lo acepta. El `switch` no lo reconoce, el error sube por el árbol de React y la página principal muestra una pantalla de error. El arreglo rápido es pasar el tipo a minúsculas. Pero ese `switch` contenía varias decisiones que nadie había discutido: quién puede producir una página, qué pasa con un dato desconocido, cómo cambia un bloque ya publicado, quién se entera de un fallo.

La alternativa es tratar esa frontera como lo que es. En el repositorio, las páginas se resuelven a través de un registry tipado que nunca lanza. Un tipo desconocido no rompe nada: se convierte en un fallback con un motivo. En `packages/registry/src/registry.ts`:

```ts
    const chain = chains.get(type);
    if (chain === undefined) return fallback(raw, { kind: 'unknown-type', type });
```

El motivo es parte de una unión de tipos, y el comentario deja claro para qué sirve. Del mismo archivo:

```ts
/** Why a raw block fell back. Every branch is meant to be logged and counted. */
export type FallbackReason =
  | { readonly kind: 'malformed'; readonly detail: string }
  | { readonly kind: 'unknown-type'; readonly type: string }
```

El cambio de código es pequeño. Lo importante es el cambio de pregunta: ya no es "cómo arreglo este bloque", sino "qué garantiza esta frontera y cómo sé que lo seguirá garantizando".

## Decisión y decisión ejecutable

Conviene separar dos conceptos.

Una **decisión de arquitectura** es una elección cara de revertir que da forma al sistema: qué paquete puede importar a cuál, qué hacer con un dato inválido, cuánto JavaScript puede enviar una página. Existe aunque nadie la haya escrito.

Una **decisión ejecutable** es una decisión que el propio sistema verifica en cada cambio y que, cuando se incumple, falla diciendo qué regla se rompió, dónde y qué hacer. No depende de la memoria de nadie.

La diferencia se nota con el tiempo. Una regla sin verificación se desgasta en pasos pequeños y razonables. Para ver dónde está cada decisión de tu equipo, ordénalas por lo que las sostiene:

- **En la cabeza de alguien.** Se pierde cuando esa persona no revisa el cambio, o cuando se va.
- **En la wiki.** Se desconecta del código el primer día que el código cambia.
- **En un ADR dentro del repositorio.** El porqué queda guardado, pero nada impide incumplirlo.
- **En un tipo.** El compilador la sostiene, pero solo hasta donde el tipo puede expresar.
- **En un test sobre el propio código base.** El CI la sostiene; falta el porqué.
- **En un test que enlaza su porqué.** Las dos mitades juntas.

No todo tiene que llegar al último escalón. Pero saber en cuál está cada decisión, y subir las caras, es de lo más rentable que puede hacer quien lidera un frontend.

## El ADR guarda el porqué

Los registros de decisiones de arquitectura (ADR) los propuso Michael Nygard en 2011: un archivo corto por decisión, numerado y guardado junto al código, con título, contexto, decisión, estado y consecuencias. Cuando una decisión cambia, el registro viejo no se reescribe; se marca como sustituido por uno nuevo.

Lo valioso no es el formato. Es que obliga a escribir lo que el código no cuenta: qué alternativas se descartaron y qué coste se aceptó a sabiendas. La decisión misma suele poder deducirse leyendo el código. El contexto, no.

Un buen filtro para no llenar la carpeta de ruido: escribe un ADR cuando la decisión cumpla al menos dos de estas condiciones. Revertirla es caro. Afecta a varios equipos o paquetes. Una persona razonable habría elegido otra cosa. Y dentro de un año alguien va a preguntar por qué.

El límite del ADR es obvio: es texto. Puede decir que las capas son cuatro mientras el código ya tiene cinco. Por eso, en el repositorio, cada ADR de `docs/adr/` lleva en su cabecera la lista de tests que lo hacen cumplir, y un test comprueba que esa relación existe en los dos sentidos. En `tooling/adr.contract.test.ts`:

```ts
  it('holds each record and its guards to each other, and every mention to a record', () => {
    expect(
      adrFindings({
        adrs,
        links: Object.fromEntries(
          Object.entries(GUARDS).map(([file, { adrs: linked }]) => [file, linked ?? []]),
        ),
        mentions: mentioned.flatMap((file) => mentionsIn(file, read(file))),
        exists: (file) => existsSync(join(repo, file)),
      }),
      'Forgotten: step 3 of "Recording a decision". A record and its guards name each other',
    ).toEqual([]);
  });
```

Ese fragmento falla si un registro aceptado no nombra ningún test que lo sostenga, si un test enlaza un registro sustituido o si algún archivo cita un ADR que no existe. Un registro sin nada que lo haga cumplir se queda como propuesta.

## La fitness function hace cumplir la decisión

La otra mitad viene de *Building Evolutionary Architectures*, de Neal Ford, Rebecca Parsons y Patrick Kua (2017; la segunda edición, de 2022, suma a Pramod Sadalage). Los autores llaman *fitness function* a una evaluación objetiva de alguna característica de la arquitectura. Puede ser un test, una métrica con umbral o un análisis del grafo de dependencias. Lo que importa es que no depende de una opinión y se puede automatizar.

El repositorio las llama **guardas**: tests cuyo sujeto es el código base y no una función. Hay un inventario de todas en `tooling/guards.ts`, y cada entrada dice qué protege y qué ADR enlaza:

```ts
  'tooling/workspace.contract.test.ts': {
    kind: 'graph',
    protects: 'declared dependencies, exports only, no cycles, the layers of architecture.ts',
    section: 'Workspace boundaries',
    proof: 'tooling/workspace-planted.test.ts',
    adrs: ['ADR-0002'],
  },
```

El campo `proof` señala un test que siembra una violación a propósito y demuestra que la guarda falla. Una guarda que nunca se vio fallar puede estar vigilando una carpeta vacía.

Tres guardas de tres tipos enseñan cómo se ve esto en la práctica.

### Un paso que no se puede olvidar

Añadir un bloque al registry tiene varios pasos, y uno es registrarlo a mano. En lugar de confiar en un README, un test compara las carpetas de bloques con lo registrado. En `packages/registry/src/blocks/blocks.contract.test.ts`:

```ts
  it('every block directory is registered in the example registry', () => {
    const missing = directories.filter((name) => !exampleRegistry.has(name));
    expect(
      missing,
      `Forgotten: step 4 of "Adding a block". Add the latest definition to createRegistry in src/blocks/index.ts: ${missing.join(', ')}`,
    ).toEqual([]);
  });
```

El mensaje es la parte valiosa. No dice "expected false to be true". Nombra el paso de la guía, el archivo y el bloque olvidado. Quien lo lee, sea una persona nueva o un agente de código, sabe qué hacer sin preguntar.

### Quién puede importar a quién

Las capas del monorepo no viven en un dibujo, sino en una tabla. En `tooling/architecture.ts`:

```ts
export const MAY_DEPEND_ON: Readonly<Record<Layer, readonly Layer[]>> = {
  core: [],
  view: ['core'],
  comparison: ['core'],
  app: ['core', 'view'],
};
```

Los núcleos no importan ningún paquete del workspace, las vistas importan núcleos y las aplicaciones componen ambos. Un test recorre cada import real y lo compara con esa tabla. En `tooling/workspace.contract.test.ts`:

```ts
  it('follows the layers of tooling/architecture.ts', () => {
    expect(
      layerViolations(edges, LAYERS, MAY_DEPEND_ON),
      'Forgotten: an import against the layers is an architecture change; it goes through LAYERS and MAY_DEPEND_ON, not around them',
    ).toEqual([]);
  });
```

Fíjate en lo que distingue el mensaje. Hay fallos que se arreglan en el código y fallos que piden una decisión. Este es del segundo tipo: si de verdad necesitas ese import, el camino es cambiar la tabla en un commit propio, con el motivo, donde quien revisa lo vea.

### Cuánto puede pesar una página

La tercera guarda es la *fitness function* más clásica: un número contra un techo. Cada ruta de la aplicación tiene un presupuesto de bytes de código de cliente, y el presupuesto solo cambia añadiendo una línea a un registro con la medida y el motivo. En `apps/web/src/route-budgets.ledger.ts`:

```ts
  {
    key: '/',
    budget: 16_384,
    measured: 9_369,
    date: '2026-12-03',
    owner: OWNER,
    reason:
      'Chapter 8, the first budgets: a power of two with room for the optimistic checkout of chapter 11, not for a runtime library.',
    adr: 'ADR-0003',
    backfilled: '270be65',
  },
```

El número es la parte que el CI comprueba. La razón, la fecha y el ADR son la parte que explica. Además, el test que lee este registro no deja que un presupuesto quede muy por encima de lo que la ruta envía: un techo que nadie baja deja de ser una decisión y pasa a ser holgura que nadie eligió.

## Lo que tienen en común

Las tres guardas comprueban cosas distintas, pero comparten forma:

1. **La regla es un dato.** Una tabla de capas, un registro de presupuestos, una lista de carpetas. Cambiar la decisión es cambiar el dato, y eso se ve en un diff.
2. **La comprobación es una función pura**, probada con violaciones sembradas.
3. **El fallo dice qué hacer**: el paso, el archivo, el nombre.
4. **El porqué está a un salto**: en el comentario junto a la regla o en el ADR enlazado.

## En el mismo comando que todo lo demás

Una guarda que corre una vez por trimestre llega tarde. En el repositorio, todas corren con los tests normales. En `package.json`:

```json
    "verify": "npm run lint && npm run typecheck && npm test && npm run build && npm run check:shell",
```

Y el CI no hace otra cosa. En `.github/workflows/ci.yml`:

```yaml
      - run: npm ci
      - run: npm run verify
```

No hay un job aparte de "tests de arquitectura" que alguien pueda marcar como opcional el día que molesta. Si una regla no merece romper el build, probablemente tampoco merece ser una guarda: basta un aviso o una línea en un ADR.

La regla complementaria: una guarda equivocada se arregla, nunca se salta. Si da un falso positivo, ese caso se convierte en un test que la guarda debe aceptar. Si la regla cambió, se cambia el dato en su propio commit.

## Qué decidir y qué no

Escribir una guarda cuesta: hay que probarla, mantenerla y soportar la fricción de cada fallo. Compensa cuando se dan varias de estas condiciones:

- **Violarla es caro y no hace ruido.** Un import entre capas no rompe nada el día que entra.
- **Violarla es fácil.** El autocompletado sugiere rutas relativas entre paquetes sin pestañear.
- **La regla es objetiva.** Si para saber si se cumple hay que discutir, es tema de revisión, no de CI.
- **Comprobarla es barato.** Una guarda que tarda minutos acaba fuera del comando diario.

Y hay casos en los que no conviene. Un equipo pequeño, con un código joven y una persona que revisa todo, necesita escribir sus cuatro o cinco porqués importantes, no veinte guardas. Una guarda prematura congela una decisión que aún no entiendes bien. Tampoco conviertas una preferencia de estilo en guarda: si no puedes nombrar qué se rompe sin ella, enseñas al equipo que las guardas son arbitrarias.

## Cómo se rompen

- **La guarda sin porqué.** Falla con un caso legítimo, nadie sabe por qué existe y alguien la borra.
- **El ADR desactualizado.** Dice algo que el código dejó de hacer hace meses, y alguien decide sobre una arquitectura que ya no existe.
- **Las excepciones que crecen** hasta que la regla protege una fracción del código.
- **La guarda ciega.** Recorre una carpeta que alguien movió, no encuentra nada y pasa en verde. Por eso conviene que compruebe también que encontró algo.

## Para ir más lejos

Este texto resume el capítulo 1 de *Arquitectura frontend avanzada*. El capítulo cuenta la historia completa del `switch` y su incidente, explica por qué el mismo registry que protege al equipo de sus errores sirve también para recibir bloques generados por un modelo, y presenta el recorrido del libro. Los capítulos posteriores construyen cada guarda que aquí aparece: las capas del monorepo, los presupuestos con trinquete y los ADR como código. El repositorio, con licencia MIT, está en [github.com/RodrigoCollins/arquitectura-frontend-avanzada](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada): clónalo, ejecuta `npm ci && npm run verify` y rompe una regla a propósito para leer el mensaje. La edición en español del libro está en [Hotmart](https://go.hotmart.com/I108816977I).
