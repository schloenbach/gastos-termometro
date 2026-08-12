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

## US02 — Registrar gasto

**BDD fonte**: [`docs/bdd/registrar-gasto.md`](./bdd/registrar-gasto.md)
**Escopo/regras de negócio**: [`docs/backlog/escopo-termometro-gastos.md`](./backlog/escopo-termometro-gastos.md), regra 2 (Gastos)
**Código validado**: `src/domain/gasto.ts`, `src/routes/gastos.ts`, `src/server.ts`
**Testes do dev (não duplicados aqui)**: `tests/unit/gasto-validation.test.ts` (validação pura),
`tests/unit/registrar-gasto.test.ts` (API via Supertest, cobrindo os 8 cenários literais do BDD)

### 1. Resumo: implementado vs. BDD

O endpoint `POST /api/gastos` implementa integralmente os 8 cenários do BDD:

| Cenário BDD | Implementado? | Onde |
|---|---|---|
| Registrar gasto válido com descrição | Sim | `createGasto` → `status: "created"`, HTTP 201 |
| Registrar gasto sem descrição (opcional) | Sim | `descricao` persistida como `null` quando omitida |
| Registrar gasto com data igual à data atual (limite) | Sim | só `data > hoje` é rejeitada; igual é aceita |
| Registrar gasto retroativo (mês anterior ao corrente) | Sim | não há validação de "mês corrente" para gasto, só de data futura |
| Registrar gasto com descrição de exatamente 200 caracteres (limite) | Sim | `descricao.length > 200` é o único corte |
| Rejeitar gasto com valor zero ou negativo | Sim | HTTP 422, campo `valor` |
| Rejeitar gasto com data futura (mesmo entre meses) | Sim | HTTP 422, campo `data` |
| Rejeitar gasto com descrição acima de 200 caracteres | Sim | HTTP 422, campo `descricao` |

**Decisão técnica já registrada e confirmada (não é divergência)**: o contrato da API usa
`data` em formato ISO `YYYY-MM-DD`, comparada em UTC contra a data do servidor
(`startOfUtcDay`). Isso é o contrato esperado para esta versão, não um gap.

Nenhuma divergência entre BDD e código foi encontrada nos 8 cenários. Um **defeito real** foi
encontrado ao explorar valores numéricos fora do domínio de negócio esperado (não coberto pelo
BDD) — ver seção 2, "Negação/erro", e o registro de defeito abaixo.

**Defeito encontrado**: a regra de negócio 2 do escopo exige "valor deve ser um número
positivo (> 0)". A validação atual (`typeof valor !== "number" || Number.isNaN(valor) || valor
<= 0`) trata `Infinity` como válido, pois `Infinity` é `typeof "number"`, não é `NaN` e não é
`<= 0`. Isso não viola nenhum cenário literal do BDD (que não menciona `Infinity`), mas viola a
regra de negócio de "valor monetário positivo" em espírito. Consequência observada: como a
validação aceita `Infinity`, `createGasto` tenta persistir esse valor via Prisma, e a chamada
**rejeita com uma exceção não tratada** (`PrismaClientValidationError: Argument valor is
missing`) em vez de retornar um `422` controlado. Esse caminho **não é alcançável através de um
corpo HTTP JSON padrão** (JSON não representa o literal `Infinity`; `JSON.stringify` o converte
para `null`, que já cai no caminho de erro esperado), então o risco prático em produção é baixo
hoje, mas o código de validação está, na prática, incorreto para essa entrada caso algum
chamador interno (não-HTTP) do domínio venha a existir. Documentado com dois testes
`it.fails` em `tests/qa/negacao/registrar-gasto.negacao.test.ts`, que continuam servindo de
alarme automático: se o comportamento mudar (bug corrigido ou piorado), esses testes passam a
falhar, sinalizando a necessidade de atualizar este registro. **Não foi corrigido pelo QA**,
conforme regra do processo (QA não altera código de produção).

### 2. Classificação dos testes por tipo

#### Funcional (caminho feliz)

Cobertos pelos testes do dev em `tests/unit/registrar-gasto.test.ts` (via API/Supertest) e
`tests/unit/gasto-validation.test.ts` (validação pura). A suíte de regressão do QA
(`tests/qa/regressao/`) complementa validando o **contrato de resposta** (`id`, `data`, `valor`,
`descricao`, `createdAt`) e o **contrato do corpo de erro** de validação, sem repetir os
asserts já feitos pelo dev.

- Risco: **Baixo** — caminho simples, já coberto por 2 camadas de teste do dev.

#### Negação/erro

BDD só nomeia 3 cenários de erro (valor ≤ 0; data futura; descrição > 200 caracteres). A suíte
`tests/qa/negacao/registrar-gasto.negacao.test.ts` complementa com casos derivados das regras
de validação (`validateRegistrarGastoInput`) e do formato de payload HTTP, não previstos
literalmente no BDD:

- payload vazio `{}`; campos ausentes (`data`, `valor` individualmente);
- tipos incorretos: `valor` como string/boolean, `data` como number, `descricao` como
  number/boolean;
- formatos de data inválidos/não-ISO: formato brasileiro (`12/08/2026`), separador errado
  (`2026/08/12`), string arbitrária, string vazia, mês inexistente (`2026-13-01`), dia
  inexistente (`2026-02-30`);
- múltiplos campos inválidos simultaneamente (`data` futura + `valor` negativo), validando que
  `details` reporta ambos;
- valores numéricos especiais `NaN`/`Infinity` — testados diretamente na função de domínio
  (não via HTTP, já que JSON não representa esses literais; ver nota de método no próprio
  arquivo de teste). `NaN` já é corretamente rejeitado; `Infinity` **não é** — ver defeito
  registrado na seção 1.

- Risco: **Médio** — entradas malformadas são o tipo de erro mais comum vindo de um cliente
  HTTP real; a maioria dos casos já está coberta corretamente, mas o caso `Infinity` mostra que
  vale a pena manter rede de segurança para valores numéricos fora do domínio esperado.

#### Exploratório/limite

BDD cobre a borda de "data igual a hoje" e "descrição com exatamente 200 caracteres", mas não
outras bordas relevantes. A suíte `tests/qa/exploratorio/registrar-gasto.exploratorio.test.ts`
explora:

- fronteira de "data futura" em relação à hora exata dentro do dia UTC — hipótese: como a
  comparação trunca para `startOfUtcDay`, a hora exata do "agora" (23:59:59.999Z vs.
  00:00:00.001Z) não deveria mudar o resultado, e o instante 1ms antes da meia-noite UTC de
  hoje ainda deveria tratar "hoje" como futuro. Resultado observado: confirmado em ambos os
  casos — a implementação usa corretamente o dia calendário UTC, não a hora exata, e não há
  dependência de fuso horário do cliente (a API nunca recebe fuso horário, só `YYYY-MM-DD`);
- precisão numérica do `valor` com 15 casas decimais — hipótese: não há arredondamento
  aplicado no domínio. Resultado observado: aceito e devolvido sem nenhuma perda de precisão
  (dentro do que `Float`/JS permite);
- `descricao: ""` (string vazia explícita) vs. `descricao` omitida — hipótese: como a
  validação só entra no bloco de checagem quando `descricao !== undefined && descricao !==
  null`, uma string vazia é "válida" e é persistida literalmente como `""`, diferente de
  omitir o campo (que persiste `null`). Resultado observado: confirmado — são dois valores
  finais diferentes no banco (`""` vs. `null`) para uma intenção de usuário provavelmente
  equivalente ("não tenho descrição para este gasto").

- Risco: **Baixo/Médio** — a fronteira de data/UTC é a mais crítica de documentar (é a base de
  toda a regra de "sem data futura" e de pertencimento de gasto a mês/ano); o caso de
  `descricao: ""` vs. omitida é um **gap de especificação** (ver abaixo), não um bug.

**Gap de especificação (não é bug)**: o BDD não define se `descricao: ""` deveria ser
normalizada para `null` (mesmo significado de "sem descrição") ou mantida como string vazia.
O comportamento atual (mantém `""`) é uma implementação razoável na ausência de uma regra
explícita, mas pode gerar inconsistência de exibição futura (ex.: US04/US09 mostrando uma
"descrição em branco" em vez de omitir o campo visualmente) caso o PM decida que os dois casos
devem ser equivalentes. Registrado aqui para eventual esclarecimento futuro do PM, não como
defeito de QA.

#### Regressão

Regras de negócio "sensíveis" desta US, que se mudarem devem disparar reexecução obrigatória
de `tests/qa/regressao/registrar-gasto.regressao.test.ts`, `tests/unit/registrar-gasto.test.ts`
e `tests/unit/gasto-validation.test.ts`:

| Regra sensível | O que pode impactar se mudar |
|---|---|
| Contrato de resposta de `POST /api/gastos` (`id`, `data`, `valor`, `descricao`, `createdAt`) | Consumido futuramente pela listagem de gastos (US04) e pela tela principal (US09); remover/renomear um campo quebra esses consumidores silenciosamente. |
| Contrato do corpo de erro de validação (`error`, `message`, `details[].field/message`) | Se o formato mudar (ex.: `details` virar um objeto em vez de array), qualquer client que hoje itera `details` para exibir mensagens de campo quebra. |
| Pertencimento do gasto ao mês/ano derivado do campo `data` (não da data da requisição) | É a base do "lançamento retroativo" (US02) e de todo o cálculo do termômetro por mês/ano (US03) e listagem por mês (US04). Se a lógica passar a gravar/normalizar a data para o mês corrente da requisição, o cálculo do termômetro de meses passados ficaria incorreto silenciosamente. |
| Comparação de "data futura" via `startOfUtcDay` (truncamento para dia UTC, não hora exata) | Se a comparação passar a considerar hora/fuso horário do cliente, o teste exploratório de fronteira UTC deixaria de refletir o comportamento real e a regra "data igual a hoje é permitida" poderia ficar inconsistente perto da virada do dia. |
| Validação `valor > 0` sem tratar `Infinity` | Já é um defeito conhecido (ver seção 1); se uma correção for feita, os dois testes `it.fails` devem passar a `it` normal (ver nota nos próprios testes). |

### 3. Decisão sobre automação de regressão

**Decisão: sim, testes de regressão automatizados são necessários agora**, pelos mesmos
motivos estruturais da US01, com um agravante específico desta US:

1. US02 é uma das duas fontes de dados fundamentais do produto (a outra é a meta, US01) — o
   pertencimento de um gasto ao seu mês/ano (derivado da própria `data`, não da requisição) é
   uma regra sutil e fácil de quebrar por engano (ex.: alguém "simplificar" o código e passar a
   usar a data corrente do servidor por padrão), com impacto silencioso e só perceptível no
   cálculo do termômetro (US03) — por isso vale travar essa regra com teste automatizado agora,
   antes que US03 seja implementada em cima dela.
2. O contrato de resposta já será consumido por US03/US04/US09; mudanças não intencionais nos
   campos retornados devem ser pegas imediatamente.

Não foi criada suíte de regressão para aspectos de performance/concorrência de escrita — fora
de escopo desta US e desproporcional ao tamanho da funcionalidade.

### 4. Estrutura dos testes de QA criados

```
tests/qa/
  regressao/registrar-gasto.regressao.test.ts       (5 testes)
  negacao/registrar-gasto.negacao.test.ts            (18 testes, incluindo 2 it.fails de defeito documentado)
  exploratorio/registrar-gasto.exploratorio.test.ts  (4 testes)
```

### 5. Resultado da execução

`npm test` executado em 2026-08-12: **todos os 81 testes passaram** (35 já existentes da US01
+ 9 do dev da US02 + 27 novos do QA da US02), incluindo os 2 testes `it.fails` que documentam o
defeito de `valor: Infinity` (eles "passam" porque a asserção interna falha como esperado — é o
mecanismo usado para registrar um defeito conhecido sem quebrar a suíte nem exigir alteração de
código de produção). Nenhuma regressão na US01 foi causada pela US02.

**Defeito real encontrado** (não corrigido pelo QA, ver seção 1 para detalhes completos):
`valor: Infinity` passa pela validação (`validateRegistrarGastoInput` retorna `valid: true`) e
depois quebra de forma não controlada em `createGasto` (exceção do Prisma, não um `422`
limpo). Não é alcançável via um corpo HTTP JSON padrão hoje, mas é um bug real na função de
validação, reportado para correção futura do time de Dev.

**Gap de especificação encontrado** (não é bug, ver seção 2): comportamento de
`descricao: ""` (string vazia) vs. `descricao` omitida não é definido pelo BDD; a implementação
atual os trata de forma diferente (`""` persistida vs. `null`).

---
