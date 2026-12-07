---
layout: page
title: "Arquitectura frontend avanzada, el libro"
description: "Patrones de diseño para pasar de senior a tech lead en React y TypeScript: un page builder tipado construido en 16 capítulos, con su código público MIT y más de 1.600 tests. EPUB y PDF, sin DRM."
permalink: /libro/
lang: es
image: /kit/tapa-1600x2560.jpg
---

<img src="{{ '/kit/tapa-1600x2560.jpg' | relative_url }}" alt="Tapa de Arquitectura frontend avanzada" width="220" height="352" style="float: right; margin: 0 0 1rem 1.5rem; max-width: 40%; height: auto;">

**Deja de implementar decisiones. Empieza a tomarlas.**

*Arquitectura frontend avanzada: patrones de diseño para pasar de senior a tech lead (React y
TypeScript).* Un solo sistema real, un page builder tipado, crece de capítulo en capítulo hasta
servir a un CMS, a otros equipos y a un modelo de lenguaje. Cada patrón llega con su implementación
en TypeScript, sus trade-offs, cuándo no usarlo, cómo falla en producción y las preguntas que un
tech lead hace sobre él en una revisión de arquitectura. Todo el código es abierto, tiene más de
1.600 tests y pasa por CI, así que puedes juzgar el libro antes de pagar.

**[Quiero el libro](#comprar)** · [Lee el capítulo 2 gratis](#muestra) · [Recomiéndalo](#afiliados)

Edición: español neutro. También disponible en [inglés]({{ '/book/' | relative_url }}) y en
[portugués]({{ '/livro/' | relative_url }}).

<div style="clear: both;"></div>

## Para quién es

- Eres **senior en React y TypeScript** y quieres dar el paso a **tech lead** o a arquitecto frontend.
- Ya eres tech lead y quieres argumentos y código para las decisiones que hoy tomas por intuición.
- Trabajas en un producto con **varios equipos sobre el mismo frontend**: un CMS, experimentos, microfrontends, un design system compartido.
- Te toca decidir **cómo entra la IA en tu producto** (UI generativa, agentes, MCP) sin abrir un agujero de seguridad ni de coste.

## Para quién no es

- **No es para quien empieza.** No explica qué es un componente, cómo funciona `useState` ni la sintaxis de TypeScript. Da por hecho que trabajas con React, TypeScript y Next.js a diario.
- No es un curso de Next.js ni de ninguna librería. El patrón va primero y el framework después; las APIs concretas van fechadas en recuadros.
- No es una guía para entrevistas ni para conseguir trabajo.
- No es lectura rápida: son más de 140.000 palabras de texto, sin contar el código, y pide que abras el repositorio y rompas cosas.

Si dudas, lee el capítulo 2 gratis: si te resulta cómodo, el resto también.

## Índice

Cada capítulo sigue el mismo recorrido: el problema a escala, el diseño y la implementación en
TypeScript real extraída del repositorio, los trade-offs, cuándo no usarlo, cómo falla en
producción, una sección "Con agentes", un recuadro fechado "Estado a diciembre de 2026" y las
preguntas de una revisión de arquitectura.

**Parte I. Componer a escala**

1. **La arquitectura como decisiones ejecutables.** La diferencia entre una decisión y una decisión ejecutable: ADR, fitness functions y guards en CI, contada a partir de un `switch` que tumba una home un viernes a la noche.
2. **El registry de componentes tipado.** Standard Schema, props inferidas, versiones con migraciones, fallback auditado y el mismo schema exportado como herramienta para un LLM.
3. **Page builder sobre Server Components.** Cada bloque se resuelve, se cachea y se transmite por separado; vista previa que publica un bloque sin invalidar la página.
4. **Slots y plugins.** Inversión de control entre servidor y cliente, aislamiento de fallos y una prueba de bundle por ruta.
5. **El design system como API pública, sobre la plataforma.** Tokens DTCG, contraste como test, deprecación con codemod y un popover sin JavaScript.

**Parte II. Límites**

6. **La frontera servidor-cliente es una frontera de seguridad.** Server functions con contrato, secretos que no cruzan, salida del modelo como entrada no confiable y el caso React2Shell.
7. **Hexagonal en el frontend: un dominio, tres runtimes.** Puertos y adaptadores sin dogma, contratos de adaptador y la misma composición con Effect 4 como contraste.
8. **Monorepos con límites reales.** El grafo de imports como datos, capas escritas y un presupuesto de bytes por ruta.
9. **Microfrontends con contratos ejecutables.** Module Federation 2 aportando bloques al registry, con admisión y fallback por bloque.

**Parte III. Datos, contratos y evolución**

10. **La URL como contrato público.** Codec versionado, migraciones de enlaces y la Navigation API frente al router de Next.js 16.
11. **Estado de servidor, UI optimista y sync engines.** Tres clases de estado, mutaciones como datos, un motor local-first, `useOptimistic` y un agente que edita el carrito.
12. **UI generativa: el registry como catálogo seguro para agentes.** El modelo propone y el registry decide: bucle del agente, presupuestos, evals y MCP.
13. **Tests de arquitectura y de contrato.** Una taxonomía de guardas, cómo demostrar que una guarda guarda, contratos dirigidos por el consumidor y mutation testing.
14. **Rendimiento y caché como arquitectura.** Etiquetas de caché como API, estático por declaración y Core Web Vitals como fitness functions.

**Parte IV. Operar y liderar**

15. **Observabilidad del frontend: una traza por interacción.** Un puerto propio con OpenTelemetry en el borde, contexto como argumento, redacción como contrato y trazas de llamadas a modelos.
16. **Evolución sin big bang y liderazgo en la era de los agentes.** `AGENTS.md`, skills y golden paths: cómo se organiza un repositorio para que personas y agentes cambien el sistema sin romperlo.

## Qué incluye

- **El libro en EPUB y PDF, sin DRM.** El PDF tiene 443 páginas a 7 × 10 in.
- **Actualizaciones** de la edición 2026 sin coste: todas las correcciones y los recuadros "Estado a diciembre de 2026" cuando cambie una versión relevante. Una edición nueva sería un producto aparte.
- **El repositorio que acompaña al libro**, público y con licencia MIT, con toda la configuración para agentes que usa el libro: `AGENTS.md` como fuente única, adaptadores para Claude Code, Copilot y Cursor, skills para los caminos habituales y la configuración MCP.
- **Garantía de 7 días en Hotmart.** Lee el libro, abre el repositorio, prueba los patrones. Si en 7 días decides que no te sirve, pides el reembolso desde Hotmart y recibes el importe completo, sin preguntas. Leanpub aplica su propia política de reembolso (60 días).

## El código es público, y los tests también

No tienes que confiar en el índice. El código está a la vista antes de pagar, en el
[repositorio que acompaña al libro](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada):

- **Un solo sistema que crece.** El registry del capítulo 2 es el mismo que recibe bloques de otro equipo en el capítulo 9 y de un modelo en el capítulo 12. Nada se escribe solo para la página.
- **Más de 1.600 tests**: de comportamiento, de tipos, de propiedades con fast-check y de contrato.
- **CI en verde en cada push.** `npm ci && npm run verify` ejecuta lint, `tsc`, los tests y el build completo.
- **Tests que te dicen qué olvidaste.** Los pasos que se mantienen a mano tienen un test que falla con un mensaje `Forgotten:` que nombra el paso.
- **Stack actual y fechado**: Next.js 16, React 19.3, TypeScript estricto, Vitest, zod 4, Vite 8, Module Federation 2, Effect 4 como contraste, Node 24.
- **Los 16 capítulos están ahí.** El README del repositorio lista una pieza por capítulo, del 2 al 16 (el capítulo 1 trata de decisiones y no tiene paquete propio).

Los [artículos]({{ '/' | relative_url }}) de este sitio toman un capítulo cada uno y muestran su
núcleo con código copiado del repositorio.

## Lee el capítulo 2 gratis {#muestra}

La muestra tiene el índice del libro, el capítulo 2 completo (el registry de componentes tipado) y
una página de cierre con el enlace de compra. Sin registro, sin correo.

**[Descarga el capítulo 2 (PDF)]({{ '/kit/muestra-capitulo-2.pdf' | relative_url }})** · [EPUB]({{ '/kit/muestra-capitulo-2.epub' | relative_url }})

## Quiero el libro {#comprar}

EPUB + PDF, sin DRM · actualizaciones de la edición 2026 · el repositorio MIT con más de 1.600 tests.

- **[Comprar en Hotmart](https://pay.hotmart.com/I108816977I)**: US$29, garantía de 7 días, pagas en tu moneda local.
- **[Comprar en Leanpub](https://leanpub.com/arquitectura-frontend-avanzada)**: política de reembolso propia de Leanpub.

<!-- DIGISTORE24_BUY_URL: the Digistore24 order-form button goes here, as a third list item, once the product is approved. -->

El pago, la descarga y los reembolsos los gestiona la tienda que elijas. El libro es el mismo en las
dos.

## Recomienda este libro {#afiliados}

Si el libro te sirvió y conoces desarrolladores senior a los que también les serviría, puedes
recomendarlo como afiliado y ganar el **50 % del valor neto de cada venta** (después de la comisión
de Hotmart). Las condiciones son las mismas en las tres ediciones:

- **Afiliación automática**: cualquier persona se afilia con un clic desde la
  [página del producto en Hotmart](https://hotmart.com/es/marketplace/productos/arquitectura-frontend-avanzada/I108816977I), sin esperar aprobación.
- **Cookie de 180 días**, **atribución al primer clic**: la venta es tuya si fuiste tú quien presentó el libro.
- Si el comprador pide el reembolso dentro de la garantía de 7 días, la comisión se cancela. Precio único, sin cupones ni plazos.
- El [kit de afiliados]({{ '/kit/' | relative_url }}) tiene las tapas, los banners y el capítulo 2 gratis en los tres idiomas. Comparte la muestra sin modificar y las imágenes tal como están.

Las reglas, en corto: sin testimonios inventados, sin escasez falsa, sin promesas de empleo ni de
salario, sin anuncios pagados que pujen por el título del libro o el nombre del autor, y di de forma
visible que tu enlace es de afiliado. La lista completa está en la descripción del programa en
Hotmart. No es para quien empieza: si tu audiencia está empezando, no lo recomiendes.

## Preguntas frecuentes

**¿En qué idioma está?**
En español neutro. El código, los identificadores y los comentarios del código están en inglés,
como en un repositorio real; el README del repositorio está en inglés y en español.

**¿Qué versiones usa?**
Next.js 16 (App Router y Cache Components), React 19.3, TypeScript estricto, Node 24. Cada dato que
depende de una versión va en un recuadro "Estado a diciembre de 2026". Los patrones no dependen de
esas versiones.

**Uso Vite, Remix o TanStack Start, no Next.js. ¿Me sirve?**
Sí en lo esencial. Cada patrón se presenta primero sin framework y los núcleos del repositorio no
importan React ni Next.js. La implementación principal usa Next.js 16, y el libro señala dónde
cambia la historia en otros entornos.

**¿Necesito una clave de API de un modelo para seguir los capítulos de IA?**
No. Las evals de UI generativa corren en CI con ejecuciones grabadas, sin red ni clave. La
ejecución en vivo es opcional.

**¿Hay versión en papel o en Kindle?**
Por ahora no.

## Sobre el autor

**Rodrigo Collins** es tech lead frontend. Trabaja con React, Next.js y TypeScript, y se
especializa en la arquitectura del frontend: arquitectura limpia y hexagonal, testing y diseño de
sistemas de componentes. Todo el código del libro está en su
[repositorio público](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada).
