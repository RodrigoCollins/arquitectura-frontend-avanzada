---
layout: page
title: "Advanced Frontend Architecture, the book"
description: "Design patterns for moving from senior to tech lead in React and TypeScript: one typed page builder built across 16 chapters, with its public MIT code and more than 1,600 tests. EPUB and PDF, no DRM."
permalink: /book/
lang: en
image: /kit/cover-1600x2560.jpg
---

<img src="{{ '/kit/cover-1600x2560.jpg' | relative_url }}" alt="Cover of Advanced Frontend Architecture" width="220" height="352" style="float: right; margin: 0 0 1rem 1.5rem; max-width: 40%; height: auto;">

**Stop implementing decisions. Start making them.**

*Advanced Frontend Architecture: design patterns for moving from senior to tech lead (React and
TypeScript).* One real system, a typed page builder, grows chapter by chapter until it serves a CMS,
other teams and a language model. Every pattern comes with its TypeScript implementation, its
trade-offs, when not to use it, how it fails in production and the questions a tech lead asks about
it in an architecture review. All the code is open source, has more than 1,600 tests and runs in CI,
so you can judge the book before you pay.

**[Get the book](#buy)** · [Read chapter 2 free](#sample) · [Recommend it](#affiliates)

Edition: English. Also available in [Spanish]({{ '/libro/' | relative_url }}) and
[Portuguese]({{ '/livro/' | relative_url }}).

<div style="clear: both;"></div>

## Who it is for

- You are **senior in React and TypeScript** and want to step up to **tech lead** or frontend architect.
- You are already a tech lead and want arguments and code for the decisions you make today by intuition.
- You work on a product with **several teams on the same frontend**: a CMS, experiments, microfrontends, a shared design system.
- You have to decide **how AI enters your product** (generative UI, agents, MCP) without opening a security or cost hole.

## Who it is not for

- **Not for beginners.** It does not explain what a component is, how `useState` works or TypeScript syntax. It assumes you work with React, TypeScript and Next.js every day.
- Not a course on Next.js or any library. The pattern comes first and the framework second; the specific APIs are dated in boxes.
- Not an interview guide or a way to land a job.
- Not a quick read: more than 140,000 words of prose, not counting the code, and it asks you to open the repository and break things.

If in doubt, read chapter 2 free: if it feels comfortable, so will the rest.

## Table of contents

Every chapter follows the same path: the problem at scale, the design and the implementation in
real TypeScript taken from the repository, the trade-offs, when not to use it, how it fails in
production, a "With agents" section, a dated "State as of December 2026" box, and the questions of
an architecture review.

**Part I. Composing at scale**

1. **Architecture as executable decisions.** The difference between a decision and an executable decision: ADRs, fitness functions and guards in CI, told through a `switch` that takes down a home page on a Friday night.
2. **The typed component registry.** Standard Schema, inferred props, versions with migrations, an audited fallback and the same schema exported as a tool for an LLM.
3. **A page builder on Server Components.** Each block resolves, caches and streams on its own; a preview that publishes one block without invalidating the page.
4. **Slots and plugins.** Server-client inversion of control, failure isolation and a bundle test per route.
5. **The design system as a public API, on the platform.** DTCG tokens, contrast as a test, deprecation with a codemod and a popover without JavaScript.

**Part II. Boundaries**

6. **The server-client boundary is a security boundary.** Server functions with a contract, secrets that do not cross, model output as untrusted input and the React2Shell case.
7. **Hexagonal in the frontend: one domain, three runtimes.** Ports and adapters without dogma, adapter contracts and the same composition in Effect 4 as a contrast.
8. **Monorepos with real boundaries.** The import graph as data, written layers and a byte budget per route.
9. **Microfrontends with executable contracts.** Module Federation 2 contributing blocks to the registry, with admission and a fallback per block.

**Part III. Data, contracts and evolution**

10. **The URL as a public contract.** A versioned codec, link migrations and the Navigation API next to the Next.js 16 router.
11. **Server state, optimistic UI and sync engines.** Three kinds of state, mutations as data, a local-first engine, `useOptimistic` and an agent that edits the cart.
12. **Generative UI: the registry as a safe catalog for agents.** The model proposes and the registry decides: the agent loop, budgets, evals and MCP.
13. **Architecture and contract tests.** A taxonomy of guards, how to prove a guard guards, consumer-driven contracts and mutation testing.
14. **Performance and caching as architecture.** Cache tags as an API, static by declaration and Core Web Vitals as fitness functions.

**Part IV. Operating and leading**

15. **Frontend observability: one trace per interaction.** Your own port with OpenTelemetry at the edge, context as an argument, redaction as a contract and traces of model calls.
16. **Evolution without a big bang, and leadership in the age of agents.** `AGENTS.md`, skills and golden paths: how to organize a repository so people and agents change the system without breaking it.

## What you get

- **The book in EPUB and PDF, without DRM.** The PDF is 436 pages at 7 × 10 in.
- **Updates** of the 2026 edition at no extra cost: every correction, and the "State as of December 2026" boxes when a relevant version changes. A new edition would be a separate product.
- **The companion repository**, public and MIT-licensed, with all the agent configuration the book uses: `AGENTS.md` as the single source, adapters for Claude Code, Copilot and Cursor, skills for the common paths and the MCP configuration.
- **7-day guarantee on Hotmart.** Read the book, open the repository, try the patterns. If within 7 days you decide it is not for you, request a refund from Hotmart and get the full amount back, no questions asked. Leanpub applies its own refund policy (60 days).

## The code is public, and so are the tests

You do not have to trust the table of contents. The code is in plain sight before you pay, in the
[companion repository](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada):

- **One system that grows.** The registry from chapter 2 is the same one that receives blocks from another team in chapter 9 and from a model in chapter 12. Nothing is written just for the page.
- **More than 1,600 tests**: behavior, types, property-based with fast-check, and contracts.
- **Green CI on every push.** `npm ci && npm run verify` runs lint, `tsc`, the tests and the full build.
- **Tests that tell you what you forgot.** The steps kept by hand have a test that fails with a `Forgotten:` message naming the step.
- **A current, dated stack**: Next.js 16, React 19.3, strict TypeScript, Vitest, zod 4, Vite 8, Module Federation 2, Effect 4 as a contrast, Node 24.
- **All 16 chapters are in it.** The repository's README lists one piece per chapter, from chapter 2 to chapter 16 (chapter 1 is about decisions and has no package of its own).

The [articles]({{ '/' | relative_url }}) on this site each take one chapter and show its core with
code copied from the repository.

## Read chapter 2 free {#sample}

The sample has the book's table of contents, the full chapter 2 (the typed component registry) and
a closing page with the buy link. No sign-up, no email.

**[Download chapter 2 (PDF)]({{ '/kit/sample-chapter-2.pdf' | relative_url }})** · [EPUB]({{ '/kit/sample-chapter-2.epub' | relative_url }})

## Get the book {#buy}

EPUB + PDF, no DRM · updates of the 2026 edition · the MIT repository with more than 1,600 tests.

- **[Buy on Hotmart](https://pay.hotmart.com/R108820564W)**: US$29, 7-day guarantee, pay in your local currency.
- **[Buy on Leanpub](https://leanpub.com/advanced-frontend-architecture)**: Leanpub's own refund policy, chapter 2 also free there.

- **[Buy on Digistore24](https://www.checkout-ds24.com/product/786052)**: US$29 plus local VAT, card or PayPal, download link valid for 12 months.

Payment, download and refunds are handled by the store you choose. The book is the same in all three.

## Recommend this book {#affiliates}

If the book helped you and you know senior developers it would help too, you can recommend it as an
affiliate and earn **50 % of the net value of each sale** (after Hotmart's fee). The terms are the
same for the three editions:

- **Automatic affiliation**: anyone can join with one click on the
  [Hotmart product page](https://hotmart.com/en/marketplace/products/advanced-frontend-architecture/R108820564W), no approval wait.
- **180-day cookie**, **first-click attribution**: the sale is yours if you introduced the book.
- If a buyer gets a refund within the 7-day guarantee, the commission is cancelled. One price, no coupons or deadlines.
- The [affiliate kit]({{ '/kit/' | relative_url }}) has the covers, the banners and the free chapter 2 in the three languages. Share the sample unmodified and the images as they are.

The rules, in short: no invented testimonials, no fake scarcity, no promises of jobs or salaries, no
paid ads that bid on the book's title or the author's name, and say visibly that your link is an
affiliate link. The full list is in the program's description on Hotmart. Not for beginners: if your
audience is starting out, please do not recommend it.

## FAQ

**What language is it in?**
English. This is the English edition of a book first written in Spanish. The code, identifiers and
code comments are in English, as in a real repository; the repository's name is in Spanish, and its
README is in English.

**Which versions does it use?**
Next.js 16 (App Router and Cache Components), React 19.3, strict TypeScript, Node 24. Everything
that depends on a version is in a "State as of December 2026" box. The patterns do not depend on
those versions.

**I use Vite, Remix or TanStack Start, not Next.js. Is it for me?**
In the essentials, yes. Each pattern is presented first without a framework, and the repository's
cores do not import React or Next.js. The main implementation uses Next.js 16, and the book points
out where the story changes in other setups.

**Do I need a model API key to follow the AI chapters?**
No. The generative UI evals run in CI on recorded runs, without network or key. Running live is
optional.

**Is there a paperback or Kindle version?**
Not for now.

## About the author

**Rodrigo Collins** is a frontend tech lead. He works with React, Next.js and TypeScript, and
specializes in frontend architecture: clean and hexagonal architecture, testing and component
system design. All the book's code is in his
[public repository](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada).
