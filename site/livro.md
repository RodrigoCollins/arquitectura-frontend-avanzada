---
layout: page
title: "Arquitetura frontend avançada, o livro"
description: "Padrões de design para passar de sênior a tech lead em React e TypeScript: um page builder tipado construído em 16 capítulos, com seu código público MIT e mais de 1.600 testes. EPUB e PDF, sem DRM."
permalink: /livro/
lang: pt-BR
image: /kit/capa-1600x2560.jpg
---

<img src="{{ '/kit/capa-1600x2560.jpg' | relative_url }}" alt="Capa de Arquitetura frontend avançada" width="220" height="352" style="float: right; margin: 0 0 1rem 1.5rem; max-width: 40%; height: auto;">

**Pare de implementar decisões. Comece a tomá-las.**

*Arquitetura frontend avançada: padrões de design para passar de sênior a tech lead (React e
TypeScript).* Um único sistema real, um page builder tipado, cresce capítulo a capítulo até atender
a um CMS, a outras equipes e a um modelo de linguagem. Cada padrão vem com a implementação em
TypeScript, os trade-offs, quando não usá-lo, como ele falha em produção e as perguntas que um tech
lead faz sobre ele em uma revisão de arquitetura. Todo o código é aberto, tem mais de 1.600 testes
e roda no CI, então você pode avaliar o livro antes de pagar.

**[Quero o livro](#comprar)** · [Leia o capítulo 2 de graça](#amostra) · [Recomende](#afiliados)

Edição: português do Brasil. Também disponível em [inglês]({{ '/book/' | relative_url }}) e em
[espanhol]({{ '/libro/' | relative_url }}).

<div style="clear: both;"></div>

## Para quem é

- Você é **sênior em React e TypeScript** e quer dar o passo para **tech lead** ou arquiteto frontend.
- Você já é tech lead e quer argumentos e código para as decisões que hoje toma por intuição.
- Você trabalha em um produto com **várias equipes no mesmo frontend**: um CMS, experimentos, microfrontends, um design system compartilhado.
- Você precisa decidir **como a IA entra no seu produto** (UI generativa, agentes, MCP) sem abrir um buraco de segurança ou de custo.

## Para quem não é

- **Não é para quem está começando.** Não explica o que é um componente, como `useState` funciona nem a sintaxe de TypeScript. Pressupõe que você trabalha com React, TypeScript e Next.js todos os dias.
- Não é um curso de Next.js nem de nenhuma biblioteca. O padrão vem primeiro e o framework depois; as APIs específicas vêm datadas em quadros.
- Não é um guia de entrevistas nem um caminho para conseguir emprego.
- Não é leitura rápida: mais de 140.000 palavras de texto, sem contar o código, e pede que você abra o repositório e quebre coisas.

Na dúvida, leia o capítulo 2 de graça: se ele for confortável, o resto também será.

## Sumário

Cada capítulo segue o mesmo percurso: o problema em escala, o design e a implementação em
TypeScript real extraída do repositório, os trade-offs, quando não usar, como falha em produção,
uma seção "Com agentes", um quadro datado "Estado em dezembro de 2026" e as perguntas de uma revisão
de arquitetura.

**Parte I. Compor em escala**

1. **A arquitetura como decisões executáveis.** A diferença entre uma decisão e uma decisão executável: ADRs, fitness functions e guards no CI, contada a partir de um `switch` que derruba uma home numa sexta à noite.
2. **O registry de componentes tipado.** Standard Schema, props inferidas, versões com migrações, fallback auditado e o mesmo schema exportado como ferramenta para um LLM.
3. **Page builder sobre Server Components.** Cada bloco se resolve, é cacheado e transmitido separadamente; uma pré-visualização que publica um bloco sem invalidar a página.
4. **Slots e plugins.** Inversão de controle entre servidor e cliente, isolamento de falhas e um teste de bundle por rota.
5. **O design system como API pública, sobre a plataforma.** Tokens DTCG, contraste como teste, descontinuação com codemod e um popover sem JavaScript.

**Parte II. Fronteiras**

6. **A fronteira servidor-cliente é uma fronteira de segurança.** Server functions com contrato, segredos que não cruzam, saída do modelo como entrada não confiável e o caso React2Shell.
7. **Hexagonal no frontend: um domínio, três runtimes.** Portas e adaptadores sem dogma, contratos de adaptador e a mesma composição com Effect 4 como contraste.
8. **Monorepos com limites reais.** O grafo de imports como dados, camadas escritas e um orçamento de bytes por rota.
9. **Microfrontends com contratos executáveis.** Module Federation 2 contribuindo blocos ao registry, com admissão e fallback por bloco.

**Parte III. Dados, contratos e evolução**

10. **A URL como contrato público.** Codec versionado, migrações de links e a Navigation API ao lado do router do Next.js 16.
11. **Estado de servidor, UI otimista e sync engines.** Três tipos de estado, mutações como dados, um motor local-first, `useOptimistic` e um agente que edita o carrinho.
12. **UI generativa: o registry como catálogo seguro para agentes.** O modelo propõe e o registry decide: o loop do agente, orçamentos, evals e MCP.
13. **Testes de arquitetura e de contrato.** Uma taxonomia de guardas, como provar que uma guarda guarda, contratos dirigidos pelo consumidor e mutation testing.
14. **Desempenho e cache como arquitetura.** Tags de cache como API, estático por declaração e Core Web Vitals como fitness functions.

**Parte IV. Operar e liderar**

15. **Observabilidade do frontend: um trace por interação.** Uma porta própria com OpenTelemetry na borda, contexto como argumento, redação como contrato e traces de chamadas a modelos.
16. **Evolução sem big bang e liderança na era dos agentes.** `AGENTS.md`, skills e golden paths: como organizar um repositório para que pessoas e agentes mudem o sistema sem quebrá-lo.

## O que está incluído

- **O livro em EPUB e PDF, sem DRM.** O PDF tem 442 páginas em 7 × 10 in.
- **Atualizações** da edição 2026 sem custo extra: todas as correções e os quadros "Estado em dezembro de 2026" quando uma versão relevante mudar. Uma nova edição seria um produto à parte.
- **O repositório que acompanha o livro**, público e com licença MIT, com toda a configuração para agentes que o livro usa: `AGENTS.md` como fonte única, adaptadores para Claude Code, Copilot e Cursor, skills para os caminhos comuns e a configuração MCP.
- **Garantia de 7 dias na Hotmart.** Leia o livro, abra o repositório, teste os padrões. Se em 7 dias você decidir que não é para você, peça o reembolso na Hotmart e receba o valor integral, sem perguntas. A Leanpub aplica a própria política de reembolso (60 dias).

## O código é público, e os testes também

Você não precisa confiar no sumário. O código está à vista antes de pagar, no
[repositório que acompanha o livro](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada):

- **Um único sistema que cresce.** O registry do capítulo 2 é o mesmo que recebe blocos de outra equipe no capítulo 9 e de um modelo no capítulo 12. Nada é escrito só para a página.
- **Mais de 1.600 testes**: de comportamento, de tipos, de propriedades com fast-check e de contrato.
- **CI verde em cada push.** `npm ci && npm run verify` roda lint, `tsc`, os testes e o build completo.
- **Testes que dizem o que você esqueceu.** Os passos mantidos à mão têm um teste que falha com uma mensagem `Forgotten:` nomeando o passo.
- **Stack atual e datada**: Next.js 16, React 19.3, TypeScript estrito, Vitest, zod 4, Vite 8, Module Federation 2, Effect 4 como contraste, Node 24.
- **Os 16 capítulos estão lá.** O README do repositório lista uma peça por capítulo, do 2 ao 16 (o capítulo 1 trata de decisões e não tem pacote próprio).

Os [artigos]({{ '/' | relative_url }}) deste site (em inglês e espanhol) tomam um capítulo cada e
mostram seu núcleo com código copiado do repositório.

## Leia o capítulo 2 de graça {#amostra}

A amostra tem o sumário do livro, o capítulo 2 completo (o registry de componentes tipado) e uma
página de fechamento com o link de compra. Sem cadastro, sem e-mail.

**[Baixar o capítulo 2 (PDF)]({{ '/kit/amostra-capitulo-2.pdf' | relative_url }})** · [EPUB]({{ '/kit/amostra-capitulo-2.epub' | relative_url }})

## Quero o livro {#comprar}

EPUB + PDF, sem DRM · atualizações da edição 2026 · o repositório MIT com mais de 1.600 testes.

- **[Comprar na Hotmart](https://pay.hotmart.com/E108821262F)**: garantia de 7 dias, pagamento em reais.
- **[Comprar na Leanpub](https://leanpub.com/arquitetura-frontend-avancada)**: política de reembolso própria da Leanpub.

<!-- DIGISTORE24_BUY_URL: the Digistore24 order-form button goes here, as a third list item, once the product is approved. -->

Pagamento, download e reembolsos são tratados pela loja que você escolher. O livro é o mesmo nas
duas.

## Recomende este livro {#afiliados}

Se o livro ajudou você e você conhece desenvolvedores sênior que ele também ajudaria, pode
recomendá-lo como afiliado e ganhar **50 % do valor líquido de cada venda** (depois da taxa da
Hotmart). As condições são as mesmas nas três edições:

- **Afiliação automática**: qualquer pessoa se afilia com um clique na
  [página do produto na Hotmart](https://hotmart.com/pt-br/marketplace/produtos/arquitetura-frontend-avancada/E108821262F), sem esperar aprovação.
- **Cookie de 180 dias**, **atribuição ao primeiro clique**: a venda é sua se foi você quem apresentou o livro.
- Se o comprador pedir reembolso dentro da garantia de 7 dias, a comissão é cancelada. Preço único, sem cupons nem prazos.
- O [kit de afiliados]({{ '/kit/' | relative_url }}) tem as capas, os banners e o capítulo 2 gratuito nos três idiomas. Compartilhe a amostra sem modificar e as imagens como estão.

As regras, em resumo: nada de depoimentos inventados, nada de escassez falsa, nada de promessas de
emprego ou salário, nada de anúncios pagos que deem lance no título do livro ou no nome do autor, e
informe de forma visível que o seu link é de afiliado. A lista completa está na descrição do
programa na Hotmart. Não é para iniciantes: se o seu público está começando, não recomende o livro.

## Perguntas frequentes

**Em que idioma está?**
Português do Brasil. É a edição em português de um livro escrito primeiro em espanhol. O código, os
identificadores e os comentários do código estão em inglês, como em um repositório real; o nome do
repositório está em espanhol e o README, em inglês.

**Quais versões usa?**
Next.js 16 (App Router e Cache Components), React 19.3, TypeScript estrito, Node 24. Tudo o que
depende de uma versão está em um quadro "Estado em dezembro de 2026". Os padrões não dependem dessas
versões.

**Uso Vite, Remix ou TanStack Start, não Next.js. Serve para mim?**
No essencial, sim. Cada padrão é apresentado primeiro sem framework, e os núcleos do repositório não
importam React nem Next.js. A implementação principal usa Next.js 16, e o livro aponta onde a
história muda em outros ambientes.

**Preciso de uma chave de API de um modelo para acompanhar os capítulos de IA?**
Não. As evals de UI generativa rodam no CI com execuções gravadas, sem rede nem chave. Rodar ao vivo
é opcional.

**Existe versão impressa ou para Kindle?**
Por enquanto, não.

## Sobre o autor

**Rodrigo Collins** é tech lead frontend. Trabalha com React, Next.js e TypeScript e se
especializa em arquitetura frontend: arquitetura limpa e hexagonal, testes e design de sistemas de
componentes. Todo o código do livro está em seu
[repositório público](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada).
