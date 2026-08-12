# Plano de Testes — Termômetro de Meta de Gastos

Este documento é escrito e mantido pelo agente QA. Cada seção cobre uma User Story já
implementada, com estratégia de teste, classificação de risco e rastreabilidade para o BDD de
origem em `docs/bdd/`.

---

## US01 — Definir meta de gastos de um mês/ano

**BDD fonte**: [`docs/bdd/definir-meta-mensal.md`](./bdd/definir-meta-mensal.md)
**Escopo/regras de negócio**: [`docs/backlog/escopo-termometro-gastos.md`](./backlog/escopo-termometro-gastos.md), regra 1 (Meta mensal)
**Código validado**: `src/domain/meta.ts`, `src/routes/metas.ts`, `src/server.ts`
**Testes do dev (não duplicados aqui)**: `tests/unit/meta-validation.test.ts` (validação pura),
`tests/unit/definir-meta-mensal.test.ts` (API via Supertest, cobrindo os 6 cenários literais do BDD)

### 1. Resumo: implementado vs. BDD

O endpoint `POST /api/metas` implementa integralmente os 6 cenários do BDD:

| Cenário BDD | Implementado? | Onde |
|---|---|---|
| Definir meta válida para o mês corrente | Sim | `createMetaMensal` → `status: "created"`, HTTP 201 |
| Definir meta para mês anterior (retroativa) | Sim | Não há restrição de passado/futuro para meta, conforme regra de negócio 1 |
| Definir meta com menor valor positivo (0.01) | Sim | validação é `valor > 0`, sem piso fixo (ver seção exploratória) |
| Rejeitar valor zero ou negativo | Sim | HTTP 422, campo `valor` |
| Rejeitar mes fora de 1–12 | Sim | HTTP 422, campo `mes` |
| Rejeitar meta duplicada (mesmo mes/ano) | Sim | HTTP 409, `error: "meta_ja_existe"`, meta existente preservada |

**Divergência conhecida e já decidida (não é bug nem gap de QA)**: o documento de escopo
(regra 1) menciona validar `ano` entre 2000 e "ano atual + 5", mas o BDD da US01 não tem
cenário para essa faixa, e o dev deliberadamente não implementou essa validação — apenas que
`ano` seja um número inteiro (`Number.isInteger`), sem checagem de faixa. O usuário já
confirmou que essa é uma decisão de escopo válida para esta versão e não deve ser reaberta
como pendência de QA. A suíte exploratória (`tests/qa/exploratorio/`) documenta esse
comportamento como rede de segurança de regressão, não como defeito.

Nenhuma outra divergência entre BDD e código foi encontrada. Não há gaps de especificação
novos a reportar nesta US.

### 2. Classificação dos testes por tipo

#### Funcional (caminho feliz)

Cobertos pelos testes do dev em `tests/unit/definir-meta-mensal.test.ts` (via API/Supertest) e
`tests/unit/meta-validation.test.ts` (validação pura). A suíte de regressão do QA
(`tests/qa/regressao/`) complementa validando o **contrato de resposta** (campos `id`, `mes`,
`ano`, `valor`, `createdAt`) e não repete os asserts já feitos pelo dev.

- Risco: **Baixo** — caminho simples, já coberto por 2 camadas de teste do dev.

#### Negação/erro

BDD só nomeia 2 cenários de erro (valor ≤ 0; mes fora de 1–12). A suíte
`tests/qa/negacao/definir-meta-mensal.negacao.test.ts` complementa com casos derivados das
regras de validação (`validateDefinirMetaInput`) e do formato de payload HTTP, não previstos
literalmente no BDD:

- payload vazio `{}`;
- campos ausentes (`mes`, `ano`, `valor` individualmente);
- tipos incorretos: string em vez de number (`mes`, `ano`, `valor`), boolean em `valor`;
- valores `null` em `mes`, `ano`, `valor`;
- `mes`/`ano` fracionários (ex.: `8.5`, `2026.5`) — a validação de `ano` exige inteiro mesmo
  sem validar faixa, então isso **é** coberto pelo código atual;
- valor muito negativo;
- múltiplos campos inválidos na mesma requisição (verifica que `details` reporta todos).

- Risco: **Médio** — entradas malformadas são o tipo de erro mais comum vindo de um cliente
  HTTP real (formulário mal serializado, campo esquecido, etc.); vale a pena ter rede de
  segurança automatizada aqui, mesmo a validação sendo simples hoje.

#### Exploratório/limite

BDD cobre valor mínimo com o exemplo `0.01`, e mes inválido nas bordas (`0` e `13`), mas não
os extremos **válidos** de `mes` nem o verdadeiro piso de `valor`. A suíte
`tests/qa/exploratorio/definir-meta-mensal.exploratorio.test.ts` explora:

- `mes = 1` e `mes = 12` (bordas válidas exatas, não testadas pelo BDD nem pelo dev);
- `valor = 0.001` (hipótese: a regra real é `valor > 0`, não `valor >= 0.01`; `0.01` no BDD é
  só um exemplo do "menor valor positivo". Resultado observado: aceito, confirmando a
  hipótese);
- `ano` fora de qualquer faixa razoável (`ano = 1`, `ano = 9999`) — documenta o comportamento
  atual (aceito) decorrente da decisão de escopo de não validar faixa de `ano` nesta versão.
  **Não é reportado como bug**, por instrução explícita já validada com o usuário.

- Risco: **Baixo/Médio** — o valor de negócio de explorar essas bordas é sobretudo
  documentar precisamente a regra real (evitar que alguém no futuro assuma erroneamente que
  `0.01` é um piso de negócio) e criar uma rede de segurança para quando a validação de faixa
  de `ano` for eventualmente implementada.

#### Regressão

Regras de negócio "sensíveis" desta US, que se mudarem devem disparar reexecução obrigatória
de `tests/qa/regressao/`, `tests/unit/definir-meta-mensal.test.ts` e
`tests/unit/meta-validation.test.ts`:

| Regra sensível | O que pode impactar se mudar |
|---|---|
| Unicidade composta `@@unique([mes, ano])` | Se alguém trocar por unicidade só de `mes` ou só de `ano` (erro comum de schema), metas de meses/anos diferentes passariam a colidir indevidamente. Coberto por 2 testes de regressão dedicados (mesmo mês/anos diferentes; mesmo ano/meses diferentes). |
| Separação criar (POST) vs. editar (US05, upsert não permitido) | Se essa separação for removida (virar upsert), o cenário de conflito 409 do BDD deixaria de existir e passaria a sobrescrever meta silenciosamente — mudança de contrato de API que quebraria expectativa do usuário. |
| Validação `valor > 0` (sem piso além de zero) | Se um piso mínimo (ex.: 0.01) for introduzido no futuro, o teste exploratório de `valor = 0.001` passaria a falhar — é o gatilho para atualizar o test-plan e os testes. |
| Ausência de validação de faixa de `ano` | Se a validação de faixa (2000–ano atual+5) do documento de escopo for implementada futuramente, os testes exploratórios de `ano = 1` e `ano = 9999` (hoje esperam 201) precisarão ser invertidos para esperar 422. |
| Contrato de resposta de `POST /api/metas` (campos retornados) | Qualquer alteração nos campos do objeto `MetaMensal` retornado (ex.: remover `createdAt`, renomear campo) quebra clientes (incluindo a futura tela principal, US09) — coberto pelo teste de contrato em `tests/qa/regressao/`. |

### 3. Decisão sobre automação de regressão

**Decisão: sim, testes de regressão automatizados são necessários agora**, apesar de a US ser
pequena, pelos seguintes motivos:

1. US01 é a **base de todas as outras US** (US02–US09 dependem, direta ou indiretamente, de
   meta existir) — qualquer regressão silenciosa aqui propaga erro para o resto do sistema.
2. A regra de unicidade composta (`mes`, `ano`) é fácil de quebrar acidentalmente ao alterar o
   schema Prisma (ex.: trocar para chave única simples), e esse tipo de erro não é óbvio em
   revisão de código superficial — vale a pena ter teste automatizado permanente.
3. O contrato de resposta da API já é consumido por testes e será consumido pela tela
   principal (US09); mudar campos sem perceber quebraria integração futura.

Não foi criada uma suíte de regressão separada para toda a superfície do domínio (ex.:
performance, concorrência) — isso está fora do escopo desta US e seria desproporcional ao
tamanho da funcionalidade.

### 4. Estrutura dos testes de QA criados

```
tests/qa/
  regressao/definir-meta-mensal.regressao.test.ts       (4 testes)
  negacao/definir-meta-mensal.negacao.test.ts            (15 testes)
  exploratorio/definir-meta-mensal.exploratorio.test.ts  (4 testes)
```

### 5. Nota de infraestrutura de teste (não é defeito de produção)

Ao adicionar as novas suítes de integração (que usam Supertest + o mesmo `DATABASE_URL`
SQLite compartilhado por `tests/unit/definir-meta-mensal.test.ts`), surgiu uma falha
intermitente: o Vitest, por padrão, roda arquivos de teste em paralelo, e como todas as
suítes de integração fazem `beforeEach` com `deleteMany()` no mesmo arquivo `.db`, uma suíte
podia limpar a tabela enquanto outra estava no meio de uma asserção, quebrando contagens
esperadas. Isso não é um bug de `src/` — é uma característica do isolamento de teste que só
aparece quando existe mais de um arquivo de teste de integração rodando contra o mesmo banco.
Foi criado `vitest.config.ts` (fora de `src/`) com `test.fileParallelism: false` para rodar os
arquivos de teste em sequência, eliminando a condição de corrida sem alterar nenhum código de
produção.

### 6. Resultado da execução

`npm test` executado em 2026-08-12: **todos os 35 testes passaram** (12 do dev + 23 do QA),
nenhuma regressão nem defeito de produção encontrado nesta rodada. Ver detalhes no relatório
final do agente QA.

---
