# Termômetro de Meta de Gastos — Projeto Piloto de Automação PM → Dev → QA

Este projeto é um **piloto de automação de ponta a ponta com agentes de IA**. O objetivo
principal NÃO é o app em si — é validar um pipeline onde:

1. Um **agente PM** escreve escopo, prioriza User Stories e detalha BDD.
2. Um **agente Dev** implementa código a partir do BDD.
3. Um **agente QA** cria casos de teste e valida a partir do BDD + do código, classificando
   os testes por tipo (regressão, negação, exploratório, etc).

Cada agente se comunica com o próximo através de **arquivos em disco** (não conversa direta
entre agentes). Isso dá rastreabilidade total: você consegue ver exatamente o que cada papel
produziu, em qualquer etapa.

## Domínio do produto (para contexto dos agentes)

App simples de controle de gastos mensais:
- Usuário define uma **meta de gastos** para o mês (um valor em R$).
- Usuário insere **gastos** ao longo do mês (data, valor, descrição opcional).
- O sistema calcula, a qualquer momento, o "status do termômetro": compara o **% da meta já
  gasto** com o **% do mês já decorrido**, e retorna um status (verde / amarelo / vermelho)
  mais os números que sustentam esse status.
- Uma tela mostra: valor da meta, total gasto, lista de gastos, e um termômetro visual (SVG)
  que muda de cor conforme o status.

## Stack

- Backend: Node.js + TypeScript + Fastify
- Banco: SQLite via Prisma ORM
- Frontend: HTML + CSS + JS puro (sem framework), servido como estático pelo Fastify
- Testes: Vitest + Supertest

## Estrutura de pastas e o fluxo de handoff

```
docs/backlog/        <- Agente PM escreve aqui: escopo + backlog priorizado
docs/bdd/            <- Agente PM escreve aqui: cenários BDD (Gherkin, em português)
src/                 <- Agente Dev implementa aqui, lendo docs/bdd/
tests/               <- Agente Dev escreve testes unitários; Agente QA escreve testes
                        de regressão/negação/exploratórios aqui, em subpastas
docs/test-plan.md    <- Agente QA escreve aqui: plano de testes e classificação de risco
```

## Convenções de BDD (obrigatório para o agente PM)

Todo BDD deve seguir o padrão em português já usado nos outros projetos:

```
Como [papel]
Quero [ação]
Para que [benefício]

Cenário: [nome do cenário]
Dado [contexto/pré-condição]
Quando [ação]
Então [resultado esperado]
```

Cada User Story deve ter no mínimo: 1 cenário de caminho feliz, 1 cenário de borda/limite,
1 cenário de erro/negação.

## Como invocar os agentes (subagentes definidos em .claude/agents/)

Rode em sequência, revisando o output de cada etapa antes de acionar a próxima:

1. `Use o subagente pm para criar o escopo e o backlog priorizado do termômetro de gastos, com BDD completo`
2. Revise `docs/backlog/` e `docs/bdd/` — ajuste manualmente se necessário.
3. `Use o subagente dev para implementar a primeira User Story do backlog, lendo o BDD correspondente`
4. Revise o código gerado e rode `npm test`.
5. `Use o subagente qa para criar o plano de testes e os casos de teste da US implementada, classificando por tipo de risco`
6. Revise `docs/test-plan.md` e os testes em `tests/qa/`.

Repita os passos 3–6 para cada User Story do backlog.

## Regras gerais para todos os agentes

- Nunca pule etapas: Dev só implementa o que está descrito em `docs/bdd/`. QA só valida o que
  está descrito em BDD + o que foi de fato implementado (não invente requisito).
- Todo output de agente deve ser escrito em arquivo, não apenas relatado em texto solto.
- Idioma: toda documentação de produto (escopo, US, BDD, plano de testes) em **português**.
  Código e comentários técnicos podem ser em inglês.
