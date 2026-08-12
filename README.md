# Termômetro de Meta de Gastos — Piloto de Automação com Agentes

Ver `CLAUDE.md` para a descrição completa do produto, da stack e do fluxo de agentes
PM → Dev → QA.

## Setup local

Pré-requisitos: Node.js 20+ instalado.

```bash
# 1. Instalar dependências
npm install

# 2. Gerar o client do Prisma e criar o banco SQLite
npx prisma generate
npx prisma migrate dev --name init

# 3. Rodar o servidor em modo desenvolvimento
npm run dev
# abre em http://localhost:3000

# 4. Rodar os testes
npm test
```

## Usando o Claude Code neste projeto

Abra o Claude Code apontando para esta pasta (`claude` no terminal, dentro da pasta do
projeto). Os subagentes já estão definidos em `.claude/agents/` (pm, dev, qa).

Fluxo recomendado, um passo por vez:

```
Use o subagente pm para criar o escopo e o backlog priorizado do termômetro de gastos, com BDD completo
```

Depois de revisar o output:

```
Use o subagente dev para implementar a User Story [nome], lendo o BDD em docs/bdd/
```

Depois de revisar o código e rodar os testes:

```
Use o subagente qa para criar o plano de testes e os casos de teste da User Story [nome]
```

Repita implementação + QA para cada User Story do backlog.

## Estrutura

```
CLAUDE.md              instruções gerais do projeto para os agentes
.claude/agents/         definição dos 3 subagentes (pm, dev, qa)
docs/backlog/           escopo e backlog priorizado (saída do agente PM)
docs/bdd/               cenários BDD por User Story (saída do agente PM)
docs/test-plan.md       plano de testes classificado por risco (saída do agente QA)
prisma/schema.prisma    schema do banco (SQLite)
src/                    código do backend (Fastify + TypeScript)
src/domain/             lógica de negócio pura, testável sem HTTP
public/                 frontend estático (HTML/CSS/JS)
tests/unit/             testes unitários (saída do agente Dev)
tests/qa/               testes de negação/limite/regressão (saída do agente QA)
```
