---
title: "Arquitectura hexagonal en React: un dominio, tres runtimes"
description: "Arquitectura hexagonal en React sin dogma: un carrito con puertos que corre igual en Next.js, el navegador y el edge, con contratos de test por adaptador."
tags: [react, arquitectura, typescript, nextjs]
chapter: 7
---

*Por el autor de Arquitectura frontend avanzada*

Si buscas "arquitectura hexagonal", casi todo lo que encuentras es de backend: Java, Spring, repositorios sobre una base de datos. En el frontend el patrón tiene mala fama, y con algo de razón. Se asocia a carpetas `domain/` vacías, a interfaces con una sola implementación y a tres capas de indirección para hacer un `fetch`.

Este artículo defiende un uso más estrecho. La arquitectura hexagonal paga en React cuando una misma regla de negocio tiene que ejecutarse en varios runtimes, y cada runtime la escribiría a su manera si nadie lo impide. El ejemplo es un carrito de compra que corre sin cambios en el servidor de Next.js, en el navegador y en un worker de edge. Todo el código sale de un repositorio público de TypeScript.

## El problema: una regla, tres copias

Las reglas de un carrito son pocas: un máximo de líneas, un máximo de unidades por producto, una línea por SKU, y el precio lo pone el catálogo, nunca el cliente. Escribirlas es fácil. Lo difícil es que vivan en un solo sitio.

En la práctica, el límite de unidades aparece primero en el `onClick` de un botón. Luego alguien lo repite en una Server Action, con otro número porque "el ticket decía cien". Después llega una API de edge para la app móvil, y alguien copia una de las dos versiones. Tres runtimes, tres reglas que divergen, y tests que solo cubren la copia que tenían a mano.

Hay un segundo problema. Cada runtime trae sus propios globals. El navegador tiene `window` y `localStorage`; Node tiene `process`; un worker de edge tiene `Request` y `Response` pero no `fs`. Una función de negocio que nombra cualquiera de ellos queda atada a ese entorno. Y una que llama a `Date.now()` ya no se puede probar sin falsear el reloj.

## Puertos y adaptadores en dos minutos

La idea es de Alistair Cockburn, de 2005. El núcleo de la aplicación no sabe nada de su entorno. Cuando necesita algo de fuera, declara una interfaz con lo justo: un **puerto**. Cada entorno aporta una implementación: un **adaptador**. Y en un único lugar por forma de arrancar, la **raíz de composición**, alguien conecta cada adaptador con su puerto.

Los adaptadores son de dos tipos. Los **conducidos** implementan un puerto que el núcleo declara: un repositorio sobre un almacén clave-valor, una lista de precios sobre el catálogo. Los **conductores** llaman al núcleo desde fuera: una server function, un handler HTTP, un componente. Los primeros cumplen un contrato; los segundos traducen entrada no confiable al lenguaje del núcleo.

```text
  conductores:  quoteCart (Next.js)   AddToCart (React)   handleCartRequest (edge)
                         \                  |                    /
                          +------- @afa/cart (núcleo) ----------+
                          dominio · casos de uso · puertos
                         /                                      \
  conducidos:   CartRepository (memoria, kv)    PriceList (catálogo, kv)
```

## El dominio: funciones puras

El núcleo es un paquete sin dependencias. Sus reglas son constantes exportadas y funciones puras sobre valores congelados. En `packages/cart/src/cart.ts`:

```ts
/** At most this many lines: a cart is a list a person reads, not a bulk order. */
export const MAX_LINES = 20;
/** At most this many units of one SKU. */
export const MAX_QUANTITY = 99;
```

Y la operación principal, del mismo archivo:

```ts
export function addItem(cart: Cart, sku: string, quantity: number): Result<Cart, CartError> {
  if (!isSku(sku)) return fail({ code: 'INVALID_SKU' });
  if (!isQuantity(quantity)) return fail({ code: 'INVALID_QUANTITY', max: MAX_QUANTITY });
  const index = cart.lines.findIndex((current) => current.sku === sku);
  if (index === -1) {
    if (cart.lines.length >= MAX_LINES) return fail({ code: 'CART_FULL', max: MAX_LINES });
    return ok(cartOf(cart.id, cart.version, [...cart.lines, line(sku, quantity)]));
  }
  const total = (cart.lines[index]?.quantity ?? 0) + quantity;
  if (total > MAX_QUANTITY) return fail({ code: 'QUANTITY_LIMIT', max: MAX_QUANTITY });
  return ok(cartOf(cart.id, cart.version, cart.lines.with(index, line(sku, total))));
}
```

Tres detalles. La función comprueba los valores aunque los tipos digan `string` y `number`, porque TypeScript no puede expresar "un entero de 1 a 99" y un adaptador apurado le pasará lo que llegó en un JSON. Devuelve un `Result` en lugar de lanzar. Y los errores llevan el límite (`max`), así que la interfaz puede mostrar "como mucho 99" sin importar la constante.

Como las constantes se exportan, los schemas de los bordes las importan en lugar de copiarlas. La regla existe una vez.

## Puertos del tamaño de quien los usa

El dominio declara dos puertos. En `packages/cart/src/ports.ts`:

```ts
export interface CartRepository {
  /** The stored cart, or `null` when there is none. A record it cannot read is `null` too. */
  load(id: string): Promise<Cart | null>;
  /**
   * Stores `cart` if the stored version is still `cart.version` (0: nothing stored yet), and
   * answers the stored cart at the next version. Otherwise it stores nothing: `conflict`. The
   * guarantees of concurrency are the store's: in one JavaScript thread a check and a write with
   * no `await` between them are atomic; across processes, only a conditional write is.
   */
  save(cart: Cart): Promise<SaveResult>;
}
```

Dos métodos, porque los casos de uso usan dos. No hay `findAll` ni `delete`. Cada método que "un repositorio suele tener" es trabajo para cada adaptador y una parte del contrato sin probar.

`save` incluye concurrencia optimista: el carrito lleva la versión con la que se cargó, y el adaptador solo escribe si la versión guardada no cambió. Es la misma idea que una columna `version` en SQL o un `If-Match` en HTTP.

## Inyección de dependencias sin contenedor

Los casos de uso reciben sus puertos como argumento. No hay decoradores ni registro por strings: es una función. En `packages/cart/src/service.ts`:

```ts
  const change = async (
    id: string,
    apply: (cart: Cart) => Result<Cart, CartError>,
  ): Promise<Result<Cart, CommandError>> => {
    if (!isCartId(id)) return invalidId;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const changed = apply(await load(id));
      if (!changed.ok) return changed;
      const saved = await carts.save(changed.value);
      if (saved.status === 'saved') return { ok: true, value: saved.cart };
    }
    return { ok: false, error: { code: 'CONFLICT' } };
  };
```

Cuando hay conflicto, el código no fusiona carritos: vuelve a cargar y aplica el mismo comando sobre la versión nueva. Funciona porque los comandos son intenciones ("añade dos tazas"), no estados. Si otro runtime añadió algo mientras tanto, las dos cosas cuentan.

Si una raíz de composición olvida pasar el repositorio, el error aparece en el compilador, en la línea de la llamada.

## Que el núcleo no nombre ningún runtime

La regla que más se erosiona es la de los globals. Nadie mete `localStorage` en el dominio a propósito; alguien añade `new Date()` para guardar una fecha de creación y el núcleo ya depende del reloj. El repositorio lo convierte en test. La lista de nombres prohibidos vive en `tooling/core-boundary.ts`:

```ts
/** Globals that only some runtime has: Node, the browser, a bundler. A port asks for them. */
const RUNTIME_GLOBALS = [
  'process',
  'window',
  'self',
  'document',
// ...
  'fetch',
  'crypto',
  'performance',
```

`fetch` y `crypto` existen en los tres runtimes, y aun así están en la lista. No es por portabilidad, sino por determinismo: un núcleo que genera ids o va a la red tiene tests que dependen del azar o de la red. Si el dominio necesitara la hora o un id, los pediría por un puerto, y el test pasaría uno fijo.

## Errores de dominio, fallos de infraestructura

Los casos de uso devuelven `Result` para lo que el dominio decide: SKU inválido, carrito lleno, conflicto sin resolver. Pero si el almacén falla, la promesa simplemente se rechaza.

¿Por qué no convertir también ese fallo en un código como `STORE_UNAVAILABLE`? Porque el núcleo no sabe qué hacer con él, y cada runtime sí. El servidor lo registra con un id de error. El edge responde un 500. En el navegador, el adaptador de la isla lo convierte en un motivo que el botón puede mostrar, porque un rechazo dentro de un manejador de eventos no llega a ningún error boundary de React: termina como un `unhandledrejection` y un botón que no hace nada.

## Un contrato de test por puerto

Una interfaz dice qué métodos existen, no cómo se comportan. Dos adaptadores pueden cumplir el tipo y comportarse distinto. Por eso el paquete publica una suite por puerto que cada adaptador ejecuta. De `packages/cart/src/testing/cart-repository.contract.ts`:

```ts
    it('answers conflict for a version that is not the stored one, and keeps the stored cart', async () => {
      const repository = await make();
      const first = await saved(repository, cartOf('c-1', 0, [{ sku: 'MUG-2', quantity: 1 }]));
      await saved(repository, cartOf('c-1', first.version, [{ sku: 'MUG-2', quantity: 2 }]));
      for (const version of [0, first.version, first.version + 5]) {
        const stale = cartOf('c-1', version, [{ sku: 'PAN-3', quantity: 9 }]);
        expect(await repository.save(stale), `version ${version}`).toEqual({ status: 'conflict' });
      }
```

La versión `first.version + 5` está ahí para atrapar un adaptador que compara con `<` en lugar de `!==`: aceptaría una versión "del futuro" y saltaría cualquier conflicto.

Cada adaptador ejecuta la suite desde su propio test, con una fábrica que devuelve uno vacío. El del edge, en `apps/cart-api/src/kv-cart-repository.test.ts`:

```ts
cartRepositoryContract('kvCartRepository', () => kvCartRepository(memoryKv().store));
```

Y otro test recorre los fuentes, encuentra cada módulo que construye un puerto y falla si su test no ejecuta la suite sobre ese mismo adaptador. Así, olvidarse de la suite no es una opción silenciosa.

La suite tiene un límite que conviene escribir: comprueba lo que ve un cliente en secuencia. Si dos clientes guardan a la vez, la atomicidad depende del almacén, no del adaptador. Un adaptador en memoria no tiene `await` entre leer y escribir, así que es atómico dentro de un hilo. Un almacén clave-valor sin escritura condicional deja una ventana entre `get` y `put`. Y si un día escribes uno sobre `localStorage`, recuerda que es síncrono, pero la especificación HTML no garantiza ningún bloqueo entre pestañas. Todos pueden pasar la misma suite sin ofrecer la misma garantía.

## Tres raíces de composición

Cada runtime construye el carrito en un solo archivo, con solo lo que usa.

**Servidor de Next.js.** No guarda carritos; pone precios con el catálogo real. En `apps/web/src/cart/server-cart.ts`:

```ts
export const serverCartPricing = cartPricing({ prices: catalogPriceList(catalog) });
```

**Edge.** Un módulo con `export default { fetch }` que recibe un almacén clave-valor del entorno. En `apps/cart-api/src/worker.ts`:

```ts
    return handleCartRequest(request, {
      commands: cartCommands({ carts: kvCartRepository(env.CART_KV) }),
      pricing: cartPricing({ prices: kvPriceList(env.CART_KV) }),
      errorId: () => crypto.randomUUID(),
```

Aquí `crypto` sí está permitido: esto es un adaptador, no el núcleo. Lo que hace de él un runtime distinto es su `tsconfig.json`, sin tipos de Node, de modo que un `process.env` en el worker es un error de compilación. En `apps/cart-api/tsconfig.json`:

```json
    "lib": ["es2024", "webworker"],
    "types": []
```

**Navegador.** El componente que añade al carrito está en un paquete de vistas que no conoce el dominio, y no debe. La isla declara su propio puerto, más pequeño. En `packages/blocks-react/src/cart-port.ts`:

```ts
export interface CartPort {
  /** Units of this product in the cart; 0 when it cannot tell. */
  quantityOf(sku: string): Promise<number>;
  /** Adds one unit. Never rejects: a failure is a reason the island can show. */
  add(sku: string): Promise<AddAnswer>;
}
```

La aplicación adapta su carrito a ese puerto (en la versión actual del repositorio, un motor de sincronización que usa las mismas reglas del dominio) y lo entrega con un contexto de React, desde un Client Component montado en el layout. La regla práctica para React: inyecta capacidades, no datos. El valor del contexto es un puerto que no cambia, así que no hay estado que partir en varios contextos. Y como la identidad de ese objeto es un requisito y no una optimización, constrúyelo con `useState` o fuera de React, nunca confiando en `useMemo`: la documentación de React dice que `useMemo` solo debe usarse como optimización de rendimiento.

Un beneficio extra: si el carrito vive en el navegador y no en una cookie que lee el servidor, las páginas con productos siguen siendo estáticas.

## ¿Y con Effect?

El repositorio escribe el mismo caso de uso con Effect 4 para comparar. Ahí un puerto es un servicio y el fallo del almacén aparece en el tipo, no como un rechazo invisible. En `packages/cart-effect/src/effect-cart.test-d.ts`:

```ts
    expectTypeOf(addToCart('c-1', 'MUG-2', 1)).toEqualTypeOf<
      Effect.Effect<Cart, CartRefused | StoreFailed, Carts>
    >();
```

Es una garantía que la versión con funciones no tiene. Tiene un coste medible: en el commit `fabf11f` del repositorio, la composición con funciones ocupa 2.099 B minificados (991 B con gzip) y la de Effect, 41.463 B (14.210 B con gzip). Casi todo es runtime fijo, no coste por caso de uso. Para una isla con presupuesto de bytes, pesa. Para un worker o un equipo que ya usa Effect en el backend, puede valer la pena. La arquitectura es la misma en ambos casos.

## Cuándo no usar arquitectura hexagonal en React

- **Un solo runtime y poca lógica.** Una pantalla que lee un endpoint y pinta una tabla no tiene dominio que proteger.
- **La regla es del servidor.** Permisos o facturación viven en el backend. Copiarlos al cliente duplica la autoridad, y la copia del cliente es la manipulable.
- **El framework ya es la frontera.** Un Server Component que lee con un cliente tipado no necesita un repositorio "por si cambiamos de base de datos". Un puerto se justifica con un segundo adaptador real, como el fake de los tests u otro runtime.
- **Nadie va a mantener los contratos.** Puertos sin suites son interfaces cuyas implementaciones se separan en silencio.

## Para ir más lejos

Este artículo resume el capítulo 7 de *Arquitectura frontend avanzada*. El capítulo entra en lo que aquí solo se menciona: cómo el dominio valida datos que llegan de fuera hasta en sus getters, el adaptador entre el modelo del catálogo y el del carrito, el handler HTTP con su mapa exhaustivo de errores, lo que cambia React Compiler en la inyección por contexto, y los fallos reales que encontró una revisión adversaria del código. El repositorio, con licencia MIT, está en [github.com/RodrigoCollins/arquitectura-frontend-avanzada](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada): prueba a llamar a `Date.now()` en el dominio o a comparar versiones con `<` en un adaptador, y lee qué falla. La edición en español del libro está en [Hotmart](https://go.hotmart.com/I108816977I).
