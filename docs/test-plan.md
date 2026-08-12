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

## US03 — Visualizar status do termômetro de um mês/ano

**BDD fonte**: [`docs/bdd/visualizar-termometro.md`](./bdd/visualizar-termometro.md)
**Escopo/regras de negócio**: [`docs/backlog/escopo-termometro-gastos.md`](./backlog/escopo-termometro-gastos.md), regra 3 (Cálculo do status do termômetro)
**Código validado**: `src/domain/termometro.ts`, `src/routes/termometro.ts`, `src/server.ts`
**Testes do dev (não duplicados aqui)**: `tests/unit/termometro-calculo.test.ts` (validação e
fórmulas puras: `resolveTermometroReferencia`, `calcularPercentualMesDecorrido`,
`classificarStatus`), `tests/unit/visualizar-termometro.test.ts` (API via Supertest, cobrindo os
5 cenários literais do BDD + 2 casos de validação de `mes`/`ano`)

### 1. Resumo: implementado vs. BDD

O endpoint `GET /api/termometro` implementa integralmente os 5 cenários do BDD:

| Cenário BDD | Implementado? | Onde |
|---|---|---|
| Status verde do mês corrente, sem informar mês/ano (padrão) | Sim | `resolveTermometroReferencia` assume mês/ano corrente quando ambos omitidos |
| Status amarelo no limite exato de tolerância (diferença == 15) | Sim | `classificarStatus`: `0 < diferenca <= 15` → amarelo |
| Status vermelho quando a meta é 100% consumida, mesmo com diferença ≤ 0 | Sim | `classificarStatus`: `percentualMetaGasta >= 100` tem prioridade sobre o cálculo de diferença |
| Gasto retroativo conta no termômetro do mês da sua `data`, não do mês corrente | Sim | `getTermometro` agrega gastos por intervalo `[inicioDoMes, inicioDoMesSeguinte)` derivado do `mes`/`ano` de referência, nunca da data da requisição |
| Estado "sem_meta" quando não há meta cadastrada (HTTP 200, sem cálculo de percentuais) | Sim | `getTermometro` retorna `{ kind: "sem_meta" }` antes de calcular qualquer percentual; rota responde 200 com `{ mes, ano, status: "sem_meta" }` |

A fórmula do status (núcleo de valor do produto) foi implementada exatamente como descrita na
regra de negócio 3, incluindo as duas extensões não cobertas por cenário BDD explícito, mas
descritas em prosa no escopo: `% do mês decorrido` = 100% para mês/ano de referência anterior
ao corrente, e 0% para mês/ano de referência posterior (futuro). Ambas são exercitadas por
`tests/unit/termometro-calculo.test.ts`.

**Divergência conhecida e já decidida (não é bug nem gap de QA)**: assim como em US01, a
validação de faixa numérica de `ano` (2000 a ano atual + 5, mencionada no documento de escopo)
foi deliberadamente **não implementada** em `resolveTermometroReferencia` — apenas a estrutura
(`ano` deve ser um inteiro) é validada, e `mes` continua validado no intervalo 1–12. O usuário
confirmou explicitamente que essa é uma decisão de produto válida para esta versão. A suíte de
negação do QA (`tests/qa/negacao/visualizar-termometro.negacao.test.ts`) documenta esse
comportamento como rede de segurança, não como defeito.

Nenhuma outra divergência entre BDD e código foi encontrada, e **nenhum defeito real** foi
identificado nesta US durante a exploração da fórmula do termômetro (ver seção 2).

### 2. Classificação dos testes por tipo

#### Funcional (caminho feliz)

Cobertos integralmente pelos testes do dev em `tests/unit/visualizar-termometro.test.ts` (via
API/Supertest, um teste por cenário do BDD) e `tests/unit/termometro-calculo.test.ts` (funções
puras). A suíte de regressão do QA (`tests/qa/regressao/`) complementa validando o **contrato de
resposta** nos três formatos possíveis (sucesso com meta, `sem_meta`, erro 422), sem repetir os
asserts de valor/fórmula já feitos pelo dev.

- Risco: **Baixo** para a cobertura funcional em si (já testada em 2 camadas pelo dev), mas ver
  abaixo o risco elevado atribuído especificamente à **fórmula de cálculo**.

#### Negação/erro

O BDD desta US **não nomeia nenhum cenário de erro HTTP literal** — o único "estado de risco"
descrito (`sem_meta`) é explicitamente um estado de negócio, não um erro. Os testes do dev já
cobrem, a nível de API, `mes` informado sem `ano` e `mes` fora de 1–12; a nível de domínio,
cobrem também `ano` não-inteiro ("abc") e `mes`/`ano` como string numérica. A suíte
`tests/qa/negacao/visualizar-termometro.negacao.test.ts` complementa com casos derivados
diretamente do código de validação (`resolveTermometroReferencia`) e do formato de query string
HTTP, não exercitados literalmente pelo dev:

- `mes`/`ano` como string não numérica (`"abc"`, `"xyz"`) individualmente;
- `mes`/`ano` decimal/fracionário (`"8.5"`, `"2026.5"`) — rejeitados por falha estrutural (não
  são inteiros), independentemente de qualquer faixa;
- `ano` informado sem `mes` a nível de API (o dev só cobre esse caso a nível de domínio/unitário);
- `mes` na borda inferior inválida (`0`), negativo (`-1`) e absurdamente grande (`999999999`) —
  todos rejeitados com 422, campo `mes`;
- `ano` negativo (`-2026`) e absurdamente grande (`99999999999`) — **aceitos** (200), por conta
  da decisão de produto já registrada na seção 1 (sem validação de faixa de `ano`). Documentado
  explicitamente como comportamento esperado, não como falha de teste nem como bug.

- Risco: **Médio** — entradas malformadas de query string (campo esquecido, formato numérico
  errado) são o erro mais comum vindo de um cliente HTTP real ou de uma futura tela com seletor
  de mês (US09); vale manter rede de segurança automatizada, especialmente para não confundir
  "estrutura inválida" (sempre rejeitada) com "fora de faixa de negócio" (não validado, por
  decisão de produto).

#### Exploratório/limite

O BDD cobre a borda exata do limiar amarelo/vermelho (diferença == 15) e o caso de meta 100%
consumida via o cenário "último dia do mês corrente". A suíte
`tests/qa/exploratorio/visualizar-termometro.exploratorio.test.ts` explora combinações de valor
da **fórmula do termômetro** (o núcleo de valor do produto, por isso tratado com risco mais alto
nesta US) não cobertas literalmente pelo BDD nem pelo dev:

- confirmação de que o status vermelho por "meta 100% consumida com diferença ≤ 0" também ocorre
  pelo caminho de código de um **mês passado encerrado** (`chaveReferencia < chaveCorrente`), não
  apenas pelo caminho já testado pelo dev (último dia do mês corrente,
  `chaveReferencia === chaveCorrente`). Resultado observado: comportamento idêntico nos dois
  caminhos de código, como esperado. A análise da fórmula também mostra, matematicamente, que
  `diferença <= 0` só pode coexistir com `percentualMetaGasta >= 100` no ponto exato em que os
  dois percentuais são iguais a 100 (já que `% do mês decorrido` nunca ultrapassa 100) — não há
  como um "ritmo muito favorável" (diferença bem negativa) coexistir com meta estourada;
- arredondamento de um percentual com dízima periódica (gasto = 100 sobre meta = 300 → 33.333...%
  → arredonda para `33.3`, sem resíduo de ponto flutuante visível na resposta da API);
- soma correta de **múltiplos gastos** do mesmo mês/ano compondo o `totalGasto` e o
  `percentualMetaGasta` (os testes do dev sempre usam um único gasto por cenário);
- `mes`/`ano` enviados como string vazia explícita (`?mes=&ano=`) na query string — hipótese
  confirmada de que são tratados como "omitidos" (por causa da checagem `!== ""` em
  `resolveTermometroReferencia`), caindo no padrão de mês/ano corrente, e não rejeitados como
  "faltando" nem como formato inválido.

- Risco: **Alto** para a fórmula de cálculo em si (é o núcleo de valor do produto — qualquer erro
  sutil aqui produz um status de termômetro incorreto sem nenhum sintoma óbvio de falha, já que
  a API sempre responde 200 com números plausíveis). **Baixo** para o caso de string vazia na
  query, que é uma curiosidade de parsing de HTTP sem impacto de negócio relevante hoje.

#### Regressão

Regras de negócio "sensíveis" desta US, que se mudarem devem disparar reexecução obrigatória de
`tests/qa/regressao/visualizar-termometro.regressao.test.ts`,
`tests/unit/visualizar-termometro.test.ts` e `tests/unit/termometro-calculo.test.ts`:

| Regra sensível | O que pode impactar se mudar |
|---|---|
| Fórmula de `% da meta gasta`, `% do mês decorrido` e `diferença`, e os limiares de status (verde/amarelo/vermelho, incluindo o limiar fixo de 15 pontos percentuais e a prioridade de `percentualMetaGasta >= 100` sobre a diferença) | É o núcleo de valor do produto. Qualquer ajuste (ex.: mudar o limiar de tolerância, trocar `>=` por `>`, inverter a prioridade das condições) muda silenciosamente o status exibido ao usuário sem gerar nenhum erro técnico — só teste automatizado pega essa regressão. |
| Pertencimento do gasto ao mês/ano de referência derivado da própria `data` do gasto (não da requisição) | Já é uma regra sensível herdada da US02; aqui ela é a base do cenário "gasto retroativo conta no termômetro do mês certo". Se a agregação passar a usar outro critério (ex.: `createdAt`), o termômetro de meses passados ficaria incorreto silenciosamente. |
| Extensões de `% do mês decorrido` para mês passado (100%) e mês futuro (0%) | Não têm cenário BDD literal — foram decisões de produto documentadas em prosa no escopo. Se alguém "corrigir" esses valores sem entender a decisão original, o cálculo de `diferença` para consultas de meses não-correntes ficaria incoerente. |
| Estado `sem_meta` retornado com HTTP 200 (não 404/422) e sem nenhum campo de percentual | É um contrato de API que distingue "estado de negócio" de "erro"; se algum consumidor futuro (US09) passar a tratar `sem_meta` como erro, ou se a rota passar a incluir percentuais zerados nesse estado, o contrato se rompe silenciosamente. |
| Ausência de validação de faixa de `ano` | Mesma observação já registrada na US01: se a validação de faixa (2000–ano atual+5) for implementada futuramente, os testes de negação que hoje esperam 200 para `ano` negativo/absurdo precisarão ser invertidos para esperar 422. |
| Contrato de resposta de `GET /api/termometro` (campos nos 3 formatos: sucesso, `sem_meta`, erro 422) | Será consumido pela tela principal (US09); qualquer alteração de campo (remover, renomear, mudar tipo) quebra esse consumidor futuro silenciosamente. |
| Arredondamento para 1 casa decimal dos percentuais retornados | Se o arredondamento for removido ou aplicado em outro ponto do cálculo (antes de somar a diferença, por exemplo), o resultado da fórmula pode variar em casos de dízima periódica, mudando o status perto das bordas exatas (verde/amarelo/vermelho). |

### 3. Decisão sobre automação de regressão

**Decisão: sim, testes de regressão automatizados são necessários agora, com prioridade máxima
entre as três US já implementadas**, pelos seguintes motivos:

1. Esta é a US que implementa o **núcleo de valor do produto** (a fórmula do termômetro em si).
   Diferente de bugs de validação de entrada (que geram um erro HTTP visível), um erro na
   fórmula de cálculo produz uma resposta HTTP 200 "plausível", porém com o status de negócio
   errado — o tipo de defeito mais perigoso de não pegar, porque não quebra nada de forma óbvia
   em produção, só engana o usuário sobre seu próprio orçamento.
2. A fórmula tem múltiplas condições combinadas (`diferenca <= 0`, `0 < diferenca <= 15`,
   `diferenca > 15`, `percentualMetaGasta >= 100` com prioridade sobre as demais) e dois ramos
   adicionais de `% do mês decorrido` (passado/futuro) sem cenário BDD literal — exatamente o
   tipo de lógica onde um refactor aparentemente inofensivo (trocar `>=` por `>`, inverter uma
   prioridade) quebra silenciosamente um caso de borda específico.
3. O contrato de resposta já será consumido pela tela principal (US09), que é a entrega visual
   final do produto — qualquer regressão de contrato aqui se propaga diretamente para a
   experiência do usuário final.

Não foi criada suíte de regressão para aspectos de performance/concorrência de leitura (ex.:
muitos gastos agregados simultaneamente) — fora de escopo desta US e desproporcional ao tamanho
da funcionalidade nesta versão.

### 4. Estrutura dos testes de QA criados

```
tests/qa/
  regressao/visualizar-termometro.regressao.test.ts       (5 testes)
  negacao/visualizar-termometro.negacao.test.ts            (10 testes)
  exploratorio/visualizar-termometro.exploratorio.test.ts  (4 testes)
```

### 5. Resultado da execução

`npm test` executado em 2026-08-12: **todos os 126 testes passaram** (81 já existentes de
US01+US02 + 24 do dev da US03 + 19 novos do QA da US03: 5 regressão + 10 negação + 4
exploratório — note que 2 dos casos exploratórios/negação reaproveitam a mesma suíte para
cobrir múltiplas asserções, então a contagem de arquivos/`describe` não bate 1:1 com a
contagem de `it`). Nenhuma regressão nas US01/US02 foi causada pela US03, e nenhum defeito real
foi encontrado na fórmula do termômetro durante a exploração — apenas o comportamento já
documentado e aceito de ausência de validação de faixa de `ano` (seção 1).

Nenhum gap de especificação novo foi identificado nesta US: as duas extensões de `% do mês
decorrido` (mês passado = 100%, mês futuro = 0%) que não têm cenário BDD literal já estão
documentadas em prosa no próprio documento de escopo (regra 3, "Decisão de ambiguidade"), então
não constituem um gap não resolvido — apenas uma decisão de produto já tomada e devidamente
registrada, agora também coberta por teste exploratório do QA.

---

## US04 — Listar gastos de um mês/ano

**BDD fonte**: [`docs/bdd/listar-gastos-mes.md`](./bdd/listar-gastos-mes.md)
**Escopo/regras de negócio**: [`docs/backlog/escopo-termometro-gastos.md`](./backlog/escopo-termometro-gastos.md), regra 2 (Gastos, "Consultas por mês/ano") e regra 4 (formato de datas)
**Código validado**: `src/domain/gastos-lista.ts`, `src/domain/mes-ano.ts`, `src/routes/gastos.ts`
**Testes do dev (não duplicados aqui)**: `tests/unit/listar-gastos-mes.test.ts` (API via Supertest,
cobrindo os 4 cenários literais do BDD)

> **Nota**: esta seção preenche uma lacuna de QA formal identificada durante a criação das
> seções de US05–US08 — a US04 já estava implementada e testada pelo dev, mas ainda não tinha
> seção própria neste documento. Segue o mesmo padrão das demais seções.

### 1. Resumo: implementado vs. BDD

O endpoint `GET /api/gastos` implementa integralmente os 4 cenários do BDD: mês/ano padrão
(corrente) quando omitido, listagem de mês anterior informado explicitamente (incluindo
lançamentos retroativos), lista vazia quando não há gastos, e isolamento de gastos de outros
meses. A resolução de mês/ano (`resolveMesAnoReferencia`) é compartilhada com o termômetro
(US03) via `src/domain/mes-ano.ts`, o que já foi validado extensivamente na seção de US03.

**Divergência conhecida e já decidida (não é bug nem gap de QA)**: mesma observação já
registrada em US01/US03 — não há validação de faixa numérica de `ano` (2000 a ano atual + 5)
nesta consulta, por ser a mesma função de resolução compartilhada. Não é reaberto aqui.

Nenhuma divergência entre BDD e código foi encontrada, e nenhum defeito real foi identificado
nesta US.

### 2. Classificação dos testes por tipo

#### Funcional (caminho feliz)

Cobertos integralmente por `tests/unit/listar-gastos-mes.test.ts`, incluindo a ordenação por
data mais recente e o formato `dd/mm/aaaa` na resposta. Risco: **Baixo**.

#### Negação/erro

O BDD desta US não nomeia nenhum cenário de erro HTTP literal (o "limite" descrito é lista
vazia, um estado de negócio válido, não um erro). A validação de `mes`/`ano` malformados já é
coberta pela suíte de negação da US03 (`tests/qa/negacao/visualizar-termometro.negacao.test.ts`),
já que ambos os endpoints reaproveitam `resolveMesAnoReferencia`. Risco: **Baixo** — não foi
criada uma suíte de negação dedicada à US04, para não duplicar exatamente os mesmos casos já
cobertos pela US03 sobre a mesma função de validação.

#### Exploratório/limite

Já coberto pela suíte exploratória de US08 (`tests/qa/exploratorio/remover-meta-mensal.exploratorio.test.ts`)
e de US05/US06/US07, que consultam `GET /api/gastos` como parte da verificação de integração
ponta a ponta (edição/remoção refletindo corretamente na listagem). Não foi criada uma suíte
exploratória isolada para a US04 além dessas.

#### Regressão

| Regra sensível | O que pode impactar se mudar |
|---|---|
| Pertencimento do gasto ao mês/ano derivado da própria `data` (não de uma coluna própria) | Base de "gastos de outros meses não aparecem misturados" — já coberta como regra sensível na US02/US03, e reexercitada nas suítes de integração das US05–US08 desta rodada. |
| Ordenação por data mais recente e formato `dd/mm/aaaa` na resposta | Consumido pela tela principal (US09). Coberto por `tests/unit/listar-gastos-mes.test.ts`. |

### 3. Decisão sobre automação de regressão

**Decisão: não foi criada uma suíte de regressão dedicada à US04 nesta rodada.** Os testes do
dev já cobrem os 4 cenários do BDD com boa qualidade, a validação de mês/ano é 100%
compartilhada e já travada pela suíte de regressão/negação da US03, e todas as novas suítes de
integração das US05–US08 (nesta mesma rodada de QA) exercitam `GET /api/gastos` como parte da
verificação "editar/remover reflete corretamente na listagem". Criar uma suíte adicional
dedicada só à US04 duplicaria cobertura já existente sem agregar valor de risco proporcional —
é o tipo de US pequena para a qual o processo explicitamente permite não criar uma suíte de
regressão isolada.

### 4. Estrutura dos testes de QA criados

Nenhum arquivo novo dedicado à US04 nesta rodada — cobertura via suítes de US03 (mês/ano
compartilhado) e das integrações ponta a ponta das US05–US08 (ver seções abaixo).

### 5. Resultado da execução

Nenhuma regressão observada em `tests/unit/listar-gastos-mes.test.ts` durante toda a rodada de
QA das US05–US08 (ver seção "Resultado da execução" de cada uma abaixo, e o resumo consolidado
ao final deste documento).

---

## US05 — Editar meta de um mês/ano

**BDD fonte**: [`docs/bdd/editar-meta-mensal.md`](./bdd/editar-meta-mensal.md)
**Escopo/regras de negócio**: [`docs/backlog/escopo-termometro-gastos.md`](./backlog/escopo-termometro-gastos.md), regra 1 (Meta mensal)
**Código validado**: `src/domain/meta.ts` (`updateMetaMensal`), `src/routes/metas.ts` (`PUT /api/metas/:mes/:ano`)
**Testes do dev (não duplicados aqui)**: `tests/unit/editar-meta-mensal.test.ts` (API via
Supertest, cobrindo os 5 cenários literais do BDD)

### 1. Resumo: implementado vs. BDD

O endpoint `PUT /api/metas/:mes/:ano` implementa integralmente os 5 cenários do BDD: edição
válida do mês corrente, edição de mês anterior (retroativa), edição para o menor valor positivo
permitido (0.01, limite), rejeição de valor zero/negativo (422, meta original preservada), e
rejeição quando não existe meta para o mês/ano informado (404, nenhuma meta é criada — a edição
nunca funciona como upsert).

`updateMetaMensal` reaproveita exatamente a mesma validação de "definir meta" (US01,
`validateDefinirMetaInput`), o que é coerente com o BDD (mesma regra de `valor > 0`) e explica
por que `mes`/`ano` também são revalidados estruturalmente na edição, mesmo já vindo do path
param que identifica qual meta editar — ver observação de comportamento na seção de Negação
abaixo (não é um bug, mas é uma nuance de design que vale documentar).

Nenhuma divergência entre BDD e código foi encontrada, e nenhum defeito real foi identificado
nesta US.

### 2. Classificação dos testes por tipo

#### Funcional (caminho feliz)

Cobertos pelos testes do dev em `tests/unit/editar-meta-mensal.test.ts`. A suíte de regressão do
QA (`tests/qa/regressao/editar-meta-mensal.regressao.test.ts`) complementa validando o contrato
de resposta (sucesso 200 e erro 404/422) e, principalmente, a **integração ponta a ponta com o
termômetro (US03)**: editar o valor de uma meta já cadastrada muda imediatamente o
`percentualMetaGasta` e o `valorMeta` retornados por `GET /api/termometro`, sem nenhuma ação
adicional — prova de que o termômetro nunca armazena um valor derivado, sempre recalcula em
tempo real a partir da meta vigente.

- Risco: **Baixo** para o caminho funcional em si; **Médio** para a integração com o
  termômetro, por ser a forma mais provável de um usuário perceber (ou não perceber) uma
  correção de orçamento que ele mesmo fez.

#### Negação/erro

O BDD nomeia 2 cenários de erro (valor ≤ 0; mês/ano sem meta cadastrada). A suíte
`tests/qa/negacao/editar-meta-mensal.negacao.test.ts` complementa com:

- payload de corpo malformado (`valor` ausente, string, `null`, zero);
- **mes/ano inválidos no path param** (`/api/metas/abc/2026`, `/api/metas/13/2026`,
  `/api/metas/8/2026.5`) — todos rejeitados com **422** (não 404), porque `mes`/`ano` do path
  são revalidados pela mesma `validateDefinirMetaInput` da criação, antes mesmo de se checar se
  a meta existe. Isso é um comportamento observado e documentado (**não é um bug**: `mes`/`ano`
  estruturalmente inválidos nunca poderiam identificar uma meta real, então 422 antes de 404 é
  defensável), mas é uma nuance de design que vale registrar como referência de comportamento
  esperado — e que **contrasta** com o comportamento das rotas de gasto (US06/US07), onde um
  `id` de path malformado é tratado explicitamente como "não encontrado" (404), não como erro
  de validação (422). Essa assimetria entre as duas famílias de rotas (meta vs. gasto) é uma
  inconsistência pequena de contrato de API entre US05 e US06/US07 — registrada como observação
  de qualidade, não como defeito bloqueante, já que ambos os comportamentos (422 e 404) são
  aceitáveis isoladamente e nenhum BDD exige um dos dois especificamente para este caso;
- **concorrência simples**: editar (PUT) um mês/ano que acabou de ser removido por uma operação
  de remoção (US08) retorna 404, exatamente como se a meta nunca tivesse existido — confirma que
  não há nenhuma condição de corrida ou cache que faria a edição "reviver" uma meta removida;
- editar a mesma meta duas vezes em sequência sempre aplica a última alteração enviada, sem erro
  na segunda edição (a edição, diferente da remoção, não tem um estado "já editado" que bloqueie
  reedições — isso é esperado e não é uma idempotência de erro, como seria o caso de um DELETE).

- Risco: **Médio** — a assimetria 422 vs. 404 entre meta e gasto para path params malformados é
  o achado mais relevante desta seção; vale a pena o PM decidir, em algum momento, se as duas
  famílias de rotas devem convergir para o mesmo comportamento por consistência de API, mesmo
  sem um cenário BDD que force isso hoje.

#### Exploratório/limite

O BDD cobre a borda do menor valor positivo (0.01), mas não outras bordas relevantes de edição
especificamente. A suíte `tests/qa/exploratorio/editar-meta-mensal.exploratorio.test.ts` explora:

- **editar a meta para o mesmo valor que ela já tinha** (hipótese de "no-op real"): resultado
  observado — não há checagem de "valor inalterado, pular update" no código; a linha é
  regravada no banco mesmo assim, mas o efeito observável pela API é idêntico a um no-op (200,
  mesmo valor final). Não é um problema, apenas uma confirmação de que não há otimização (nem
  necessidade dela) para esse caso;
- ausência de validação de faixa de `ano`, herdada da US01, também vale para a edição (mesma
  função de validação) — comportamento já aceito, não é um gap novo.

- Risco: **Baixo**.

#### Regressão

| Regra sensível | O que pode impactar se mudar |
|---|---|
| `updateMetaMensal` reaproveita `validateDefinirMetaInput` (mesma regra de `valor > 0` e mesma validação estrutural de `mes`/`ano`) | Se essa reutilização for quebrada (ex.: validações divergentes entre criar e editar), a US01 e a US05 podem passar a aceitar/rejeitar valores diferentes para o mesmo tipo de entrada, confundindo o usuário. |
| Edição não funciona como upsert (404 quando não existe meta, nunca cria) | Se isso mudar silenciosamente para um upsert, o usuário perderia a proteção contra "editar" por engano um mês/ano sem meta, criando uma meta não intencional. |
| Termômetro (US03) recalcula em tempo real a partir do valor de meta vigente, nunca armazenando um valor derivado | Se o termômetro passar a cachear ou armazenar o percentual calculado, editar a meta deixaria de refletir imediatamente — regressão silenciosa e de alto impacto perceptível pelo usuário. |
| Comportamento 422 (não 404) para mes/ano estruturalmente inválidos no path | Se corrigido para convergir com o padrão 404 de US06/US07 (ver observação na seção de negação), os testes que hoje esperam 422 para `/api/metas/abc/2026` precisam ser atualizados para esperar 404. |

### 3. Decisão sobre automação de regressão

**Decisão: sim, testes de regressão automatizados são necessários agora**, pelos seguintes
motivos:

1. É uma operação de escrita que afeta diretamente o cálculo do termômetro (núcleo de valor do
   produto, US03) — qualquer regressão na integração entre edição de meta e recálculo do
   termômetro é do tipo de defeito "silencioso" (a API responde 200 normalmente, só o número
   exibido fica errado).
2. A reutilização de validação entre criação (US01) e edição (US05) é um ponto de acoplamento
   que vale travar com teste, para detectar cedo se as duas operações divergirem sem intenção.

### 4. Estrutura dos testes de QA criados

```
tests/qa/
  regressao/editar-meta-mensal.regressao.test.ts       (4 testes)
  negacao/editar-meta-mensal.negacao.test.ts            (9 testes)
  exploratorio/editar-meta-mensal.exploratorio.test.ts  (2 testes)
```

### 5. Resultado da execução

`npm test` executado em 2026-08-12: todos os testes desta US passaram (ver resumo consolidado ao
final deste documento). Nenhuma regressão nas US anteriores foi causada pela US05. Nenhum
defeito real foi encontrado; a única observação relevante é a assimetria de comportamento
(422 vs. 404) entre US05 e US06/US07 para path params malformados, documentada na seção 2 como
observação de qualidade, não como bug bloqueante.

---

## US06 — Editar gasto

**BDD fonte**: [`docs/bdd/editar-gasto.md`](./bdd/editar-gasto.md)
**Escopo/regras de negócio**: [`docs/backlog/escopo-termometro-gastos.md`](./backlog/escopo-termometro-gastos.md), regra 2 (Gastos) e regra 4 (formato de datas)
**Código validado**: `src/domain/gasto.ts` (`updateGasto`), `src/routes/gastos.ts` (`PUT /api/gastos/:id`)
**Testes do dev (não duplicados aqui)**: `tests/unit/editar-gasto.test.ts` (API via Supertest,
cobrindo os 4 cenários literais do BDD)

### 1. Resumo: implementado vs. BDD

O endpoint `PUT /api/gastos/:id` implementa integralmente os 4 cenários do BDD: edição de valor
e descrição com sucesso (com `data` retornada em `dd/mm/aaaa`), edição removendo a descrição
(campo opcional, resultando em `null`), rejeição de edição de gasto inexistente (404), e
rejeição de valor negativo (422, gasto original preservado).

**Decisão de produto já confirmada e implementada (não é divergência)**: a edição é um REPLACE
completo — `data` e `valor` são obrigatórios em toda edição (reaproveitando
`validateRegistrarGastoInput`, a mesma validação da criação, US02); só `descricao` é opcional,
resultando em `null` quando omitida. Isso está coerente com a nota do BDD ("reaproveita
exatamente a mesma validação de 'registrar gasto'"), então não é reaberto como divergência.

Nenhuma divergência entre BDD e código foi encontrada, e nenhum defeito real foi identificado
nesta US.

### 2. Classificação dos testes por tipo

#### Funcional (caminho feliz)

Cobertos pelos testes do dev em `tests/unit/editar-gasto.test.ts`. A suíte de regressão do QA
(`tests/qa/regressao/editar-gasto.regressao.test.ts`) complementa validando o contrato de
resposta (incluindo o formato `dd/mm/aaaa` do campo `data`) e a **integração ponta a ponta**:
editar o valor de um gasto reflete imediatamente no total agregado retornado por
`GET /api/gastos` (US04) **e** no `totalGasto`/`percentualMetaGasta` de `GET /api/termometro`
(US03), sem duplicar nem deixar registro fantasma.

- Risco: **Baixo** para o caminho funcional; **Médio** para a integração com listagem e
  termômetro, pelo mesmo motivo já registrado na US05.

#### Negação/erro

O BDD nomeia 2 cenários de erro (gasto inexistente; valor negativo). A suíte
`tests/qa/negacao/editar-gasto.negacao.test.ts` complementa com:

- confirmação explícita, via HTTP, de que o **REPLACE completo é obrigatório**: editar enviando
  só `valor` (sem `data`) é rejeitado com 422 campo `data`, e vice-versa — mesmo o gasto já
  tendo uma data válida cadastrada. Isso não é um bug: é o comportamento de produto já decidido
  (não é um PATCH parcial), mas vale ter teste de contrato explícito para essa decisão, já que é
  fácil de "corrigir" por engano no futuro (ex.: alguém assumir que deveria ser um PATCH e tornar
  `data`/`valor` opcionais na edição);
- tipos incorretos e data futura na edição — reaproveitam a mesma validação já testada
  exaustivamente na US02, então cobertos aqui apenas com 1-2 casos representativos, sem
  duplicar toda a suíte de negação da US02;
- **`id` no path com tipo/formato inesperado** (`"abc"`, `"8.5"`) — ambos tratados como gasto
  inexistente e retornam **404** (não 422, não 500), por uma checagem explícita
  `Number.isInteger(id)` na rota. Este é o comportamento correto e serve de contraste positivo
  com o defeito real encontrado na US08 (ver seção daquela US) — aqui, diferente da meta, o
  contrato de "id malformado = 404" é implementado corretamente e de forma consistente entre
  PUT (US06) e DELETE (US07);
- **concorrência simples**: editar um gasto que acabou de ser removido (US07) retorna 404,
  exatamente como se o gasto nunca tivesse existido;
- editar o mesmo gasto duas vezes em sequência aplica sempre a última alteração enviada.

- Risco: **Médio** — o ponto de maior valor é confirmar formalmente, com teste automatizado, o
  contrato de "REPLACE completo" (campos obrigatórios), pois é a regra mais fácil de ser
  alterada por engano em uma futura refatoração.

#### Exploratório/limite

A suíte `tests/qa/exploratorio/editar-gasto.exploratorio.test.ts` explora:

- **editar um gasto trocando a data para outro mês** (caso explicitamente sugerido): hipótese
  confirmada — como o pertencimento de um gasto a um mês/ano é sempre derivado do campo `data`
  (não existe coluna própria de mês/ano no modelo `Gasto`), editar a data para outro mês faz o
  gasto "migrar" de mês imediatamente, tanto na listagem (US04) quanto no termômetro (US03): sai
  do mês antigo e passa a contar no mês novo, sem nenhuma ação extra de sincronização
  necessária;
- `descricao: ""` (string vazia) vs. omitida também na edição: confirmado que ambos resultam em
  `null`, mesma normalização já decidida para a criação (US02).

- Risco: **Alto** para o caso de "migração de mês" — é a prova mais direta de que a regra
  central "pertencimento sempre derivado da data" (usada por US02, US03 e US04) continua
  coerente também quando o dado é editado, não só quando é criado; um erro aqui poderia deixar
  um gasto "contando duas vezes" ou "não contando em lugar nenhum" de forma sutil.

#### Regressão

| Regra sensível | O que pode impactar se mudar |
|---|---|
| REPLACE completo (data e valor obrigatórios em toda edição, só descricao é opcional) | Se um refactor tornar `data`/`valor` opcionais na edição (virando um PATCH parcial), o comportamento mudaria silenciosamente sem quebrar nenhum teste do dev — só os testes de negação do QA pegam essa regressão. |
| Pertencimento do gasto ao mês/ano derivado da `data` atual (após a edição, não da data original) | Base do cenário "editar trocando a data para outro mês" — se a agregação do termômetro/listagem passar a usar algum campo cacheado de mês/ano em vez de reconsultar a `data`, a migração de mês pararia de funcionar. |
| `id` malformado no path tratado como 404 (Number.isInteger explícito na rota) | Consistente com US07; se removido, `PUT /api/gastos/abc` passaria a tentar consultar o Prisma com `NaN`, resultando no mesmo tipo de defeito (500) já documentado na US08 para meta. |
| Contrato de resposta com `data` em `dd/mm/aaaa` | Consumido pela tela principal (US09). |

### 3. Decisão sobre automação de regressão

**Decisão: sim, testes de regressão automatizados são necessários agora**, pelos mesmos motivos
da US05, com um agravante: a "migração de mês" ao editar a `data` de um gasto é um cenário de
alto risco silencioso (nenhum erro HTTP, só um número errado em algum lugar) e não tinha nenhum
teste, do dev ou do QA, antes desta rodada.

### 4. Estrutura dos testes de QA criados

```
tests/qa/
  regressao/editar-gasto.regressao.test.ts       (4 testes)
  negacao/editar-gasto.negacao.test.ts            (9 testes)
  exploratorio/editar-gasto.exploratorio.test.ts  (3 testes)
```

### 5. Resultado da execução

`npm test` executado em 2026-08-12: todos os testes desta US passaram (ver resumo consolidado ao
final deste documento). Nenhuma regressão nas US anteriores foi causada pela US06, e nenhum
defeito real foi encontrado.

---

## US07 — Remover gasto

**BDD fonte**: [`docs/bdd/remover-gasto.md`](./bdd/remover-gasto.md)
**Escopo/regras de negócio**: [`docs/backlog/escopo-termometro-gastos.md`](./backlog/escopo-termometro-gastos.md), regra 2 (Gastos)
**Código validado**: `src/domain/gasto.ts` (`deleteGasto`), `src/routes/gastos.ts` (`DELETE /api/gastos/:id`)
**Testes do dev (não duplicados aqui)**: `tests/unit/remover-gasto.test.ts` (API via Supertest,
cobrindo os 3 cenários literais do BDD)

### 1. Resumo: implementado vs. BDD

O endpoint `DELETE /api/gastos/:id` implementa integralmente os 3 cenários do BDD: remoção com
sucesso (204, total remanescente correto na listagem), remoção do único gasto do mês (limite,
total passa a 0.00), e rejeição de remoção de gasto inexistente (404, nenhum gasto existente é
alterado).

Diferente da rota equivalente de meta (US08, ver defeito na seção correspondente), a rota de
gasto **valida explicitamente** que o `id` do path é um inteiro (`Number.isInteger(id)`) antes
de consultar o Prisma, retornando 404 controlado para qualquer `id` malformado — este é o
comportamento correto e serve de referência para a correção sugerida na US08.

Nenhuma divergência entre BDD e código foi encontrada, e nenhum defeito real foi identificado
nesta US (a operação destrutiva é implementada de forma robusta).

### 2. Classificação dos testes por tipo

#### Funcional (caminho feliz)

Cobertos pelos testes do dev em `tests/unit/remover-gasto.test.ts`. A suíte de regressão do QA
(`tests/qa/regressao/remover-gasto.regressao.test.ts`) complementa validando o contrato de
resposta (204 sem corpo; 404 com código de erro estável) e, com foco em **integridade de dados**
(operação destrutiva): após a remoção, o gasto não existe mais em nenhuma consulta (Prisma
direto, listagem US04 e agregação do termômetro US03) — sem nenhum registro fantasma — e remover
um gasto entre outros dois não afeta os remanescentes (nenhum id trocado, nenhum valor
alterado).

- Risco: **Baixo** para o caminho funcional; **Médio** para a garantia de integridade de dados
  de uma operação destrutiva, que é justamente o tipo de defeito que passaria despercebido em
  revisão de código superficial (ex.: um `deleteMany` acidentalmente amplo, ou um filtro
  incorreto).

#### Negação/erro

O BDD nomeia 1 cenário de erro (gasto inexistente). A suíte
`tests/qa/negacao/remover-gasto.negacao.test.ts` complementa com:

- `id` no path com tipo/formato inesperado (`"abc"`, `"8.5"`, `"-1"`) — todos tratados como
  gasto inexistente e retornam 404 de forma controlada, sem erro de banco;
- **idempotência do 404 na segunda tentativa**: remover o mesmo gasto duas vezes — a primeira
  tentativa retorna 204, a segunda (recurso já removido) retorna 404, nunca 204 novamente nem um
  erro 500.

- Risco: **Baixo** — todos os casos já são tratados corretamente pelo código atual; o valor
  desta suíte é sobretudo de rede de segurança de regressão para uma implementação que já está
  correta.

#### Exploratório/limite

O BDD cobre "remover o único gasto do mês" via a listagem (US04). A suíte
`tests/qa/exploratorio/remover-gasto.exploratorio.test.ts` explora o caso sugerido
explicitamente: **remover todos os gastos de um mês, um por um, até o termômetro mostrar 0%
corretamente** — hipótese confirmada: o `totalGasto` converge corretamente a cada remoção
intermediária (300 → 200 → 0), e o status final é `"verde"` (não `"sem_meta"`, já que a meta
continua cadastrada; só os gastos são removidos) com `percentualMetaGasta = 0`.

- Risco: **Médio** — é a confirmação mais direta de que a agregação do termômetro (`SUM`) se
  comporta corretamente no caso extremo de zero linhas remanescentes, sem nenhum resíduo do
  estado anterior (ex.: um cache incorretamente não invalidado, o que não é o caso aqui, já que
  o termômetro sempre recalcula em tempo real).

#### Regressão

| Regra sensível | O que pode impactar se mudar |
|---|---|
| Remoção real (não soft-delete) do registro `Gasto` | Se `deleteGasto` passar a fazer soft-delete (ex.: marcar um campo `removido: true`), a listagem (US04) e o termômetro (US03) precisariam ser atualizados para filtrar esses registros, ou passariam a contar gastos "removidos" indevidamente. |
| Validação explícita `Number.isInteger(id)` na rota, antes de consultar o Prisma | Se removida, `DELETE /api/gastos/abc` passaria a tentar consultar o Prisma com `NaN`, resultando no mesmo tipo de defeito (500) já documentado na US08 para meta — ver aquela seção. |
| Agregação do termômetro (`SUM`) com zero linhas remanescentes retorna 0, não `null`/erro | `agregado._sum.valor ?? 0` já trata esse caso (US03); se essa coalescência for removida, o termômetro quebraria exatamente no caso "remover o último gasto do mês". |

### 3. Decisão sobre automação de regressão

**Decisão: sim, testes de regressão automatizados são necessários agora**, principalmente pela
natureza destrutiva e irreversível da operação — qualquer regressão de integridade de dados
(remoção incompleta, remoção de mais de um registro, remoção que não reflete na listagem/
termômetro) tem impacto direto e imediato na confiança do usuário nos números exibidos.

### 4. Estrutura dos testes de QA criados

```
tests/qa/
  regressao/remover-gasto.regressao.test.ts       (4 testes)
  negacao/remover-gasto.negacao.test.ts            (4 testes)
  exploratorio/remover-gasto.exploratorio.test.ts  (1 teste)
```

### 5. Resultado da execução

`npm test` executado em 2026-08-12: todos os testes desta US passaram (ver resumo consolidado ao
final deste documento). Nenhuma regressão nas US anteriores foi causada pela US07, e nenhum
defeito real foi encontrado — a implementação da remoção de gasto é robusta e serve de
referência de comportamento correto para a US08 (ver defeito real encontrado naquela seção).

---

## US08 — Remover meta de um mês/ano

**BDD fonte**: [`docs/bdd/remover-meta-mensal.md`](./bdd/remover-meta-mensal.md)
**Escopo/regras de negócio**: [`docs/backlog/escopo-termometro-gastos.md`](./backlog/escopo-termometro-gastos.md), regra 1 (Meta mensal)
**Código validado**: `src/domain/meta.ts` (`deleteMetaMensal`), `src/routes/metas.ts` (`DELETE /api/metas/:mes/:ano`)
**Testes do dev (não duplicados aqui)**: `tests/unit/remover-meta-mensal.test.ts` (API via
Supertest, cobrindo os 4 cenários literais do BDD)

### 1. Resumo: implementado vs. BDD — DEFEITO REAL ENCONTRADO

O endpoint `DELETE /api/metas/:mes/:ano` implementa corretamente os 4 cenários literais do BDD:
remoção com sucesso do mês corrente (204, termômetro passa a `sem_meta`), remoção de mês
anterior ao corrente, remoção que não apaga os gastos já registrados no mês (limite, gastos e
listagem preservados), e rejeição de remoção quando não existe meta cadastrada (404).

**Defeito real encontrado** (fora dos cenários literais do BDD, mas dentro da regra de negócio 1
do escopo — "editar/remover uma meta só é permitido informando `mes`/`ano` explicitamente"):
diferente de `PUT /api/metas/:mes/:ano` (US05, que revalida `mes`/`ano` do path com
`validateDefinirMetaInput`) e diferente de `DELETE`/`PUT /api/gastos/:id` (US06/US07, que
validam explicitamente `Number.isInteger(id)` antes de consultar o Prisma), a rota
`DELETE /api/metas/:mes/:ano` **não valida em nenhum momento** que os segmentos `mes`/`ano` do
path sejam números inteiros — ela apenas faz `Number(params.mes)` / `Number(params.ano)` e
repassa o resultado direto para `deleteMetaMensal`, que por sua vez chama
`prisma.metaMensal.findUnique({ where: { mes_ano: { mes, ano } } })` sem nenhuma validação
prévia.

Quando o segmento do path não é numérico (ex.: `DELETE /api/metas/abc/2026`), `Number("abc")`
produz `NaN`. O Prisma rejeita `NaN` como argumento de um campo `Int` obrigatório da chave
composta com uma `PrismaClientValidationError`, que **não é capturada em nenhum lugar** — o
Fastify converte essa exceção não tratada em uma resposta **HTTP 500 (Internal Server Error)**,
em vez do 404 (recurso não encontrado, análogo ao comportamento correto de US06/US07) ou 422
(parâmetro malformado, análogo ao comportamento de US05 para o mesmo tipo de entrada) que seriam
os comportamentos controlados esperados.

Confirmado empiricamente (via chamada direta à API, não só leitura de código) nos dois
segmentos do path:

```
DELETE /api/metas/abc/2026 -> 500 (PrismaClientValidationError: Argument `mes` is missing)
DELETE /api/metas/8/abc    -> 500 (PrismaClientValidationError: Argument `ano` is missing)
```

Por outro lado, `mes`/`ano` **válidos como inteiros, porém fora do intervalo de negócio** (ex.:
`mes=13`) **não** disparam esse defeito — `deleteMetaMensal` simplesmente não encontra a meta e
retorna 404 corretamente, já que `13` é um `Int` válido para o Prisma, só não corresponde a
nenhuma linha existente. O defeito é especificamente sobre valores que falham a conversão
`Number(...)` (resultando em `NaN`), não sobre valores fora de faixa.

**Este é um defeito real de robustez de API, não corrigido pelo QA** (conforme regra do
processo — QA não altera código de produção), documentado com 2 testes `it.fails` em
`tests/qa/negacao/remover-meta-mensal.negacao.test.ts`, que afirmam o comportamento correto
esperado (`status !== 500`) — hoje essa asserção falha (por isso `it.fails` "passa": o teste
interno falhar é o resultado esperado e documentado). Se o defeito for corrigido no futuro
(ex.: adicionando a mesma validação `Number.isInteger` já usada nas rotas de gasto, ou
reaproveitando `validateDefinirMetaInput` como a rota PUT já faz), esses 2 testes devem ser
convertidos de `it.fails` para `it` normal.

**Sugestão de correção para o time de Dev** (não é uma ordem, é o registro de contexto do QA):
aplicar na rota `DELETE /api/metas/:mes/:ano` a mesma validação estrutural que `PUT
/api/metas/:mes/:ano` já aplica (reaproveitando `validateDefinirMetaInput`, retornando 422 para
`mes`/`ano` inválidos) — o que também resolveria, de forma unificada, a assimetria 422 vs. 404
entre US05 e US06/US07 já registrada na seção de negação da US05.

Fora desse defeito, nenhuma outra divergência entre BDD e código foi encontrada.

### 2. Classificação dos testes por tipo

#### Funcional (caminho feliz)

Cobertos pelos testes do dev em `tests/unit/remover-meta-mensal.test.ts`. A suíte de regressão
do QA (`tests/qa/regressao/remover-meta-mensal.regressao.test.ts`) complementa validando o
contrato de resposta (204 sem corpo; 404 com código de erro estável) e, com foco em
**integridade de dados de uma operação destrutiva**: após remover a meta, é possível **definir
(POST)** uma nova meta para o mesmo mês/ano com outro valor, sem conflito 409 — prova de que a
restrição `@@unique([mes, ano])` foi de fato liberada (remoção real, não soft-delete); e o
cenário do BDD "remover a meta não apaga os gastos" é revalidado também via `GET /api/termometro`
e `GET /api/gastos` consultados com mês/ano **corrente padrão** (sem informar `mes`/`ano` na
query), não só com os parâmetros explícitos já usados pelo dev.

- Risco: **Baixo** para o caminho funcional; **Alto** para a garantia de integridade de dados
  (liberação real da unicidade), já que uma falha aqui (ex.: meta "fantasma" bloqueando
  recriação) frustraria diretamente o propósito de negócio desta US ("redefinir o orçamento do
  zero").

#### Negação/erro

O BDD nomeia 1 cenário de erro literal (mês/ano sem meta cadastrada). A suíte
`tests/qa/negacao/remover-meta-mensal.negacao.test.ts` complementa com:

- **os 2 testes `it.fails` do defeito real** descrito na seção 1 (`mes`/`ano` não numéricos no
  path causam 500);
- confirmação de que `mes`/`ano` válidos como inteiros mas fora do intervalo de negócio (ex.:
  `mes=13`) **não** crasham — retornam 404 controlado, contrastando com o defeito acima e
  confirmando que o problema é especificamente sobre `NaN`, não sobre valores fora de faixa;
- **idempotência do 404 na segunda tentativa**: remover a mesma meta duas vezes — primeira
  tentativa 204, segunda tentativa 404;
- **concorrência simples**: editar (PUT, US05) um mês/ano que acabou de ser removido retorna
  404.

- Risco: **Alto** — esta é a US com o defeito real mais sério encontrado nesta rodada (uma
  exceção não tratada retornando 500 para uma entrada de usuário plausível, como um erro de
  digitação em uma URL construída manualmente ou por um cliente mal implementado).

#### Exploratório/limite

O BDD cobre o caso de remover a meta sem apagar os gastos (limite). A suíte
`tests/qa/exploratorio/remover-meta-mensal.exploratorio.test.ts` explora:

- **remover e recriar imediatamente** uma meta para o mesmo mês/ano, com novo valor: hipótese
  confirmada — o termômetro passa a usar o novo valor como `valorMeta` na consulta seguinte, sem
  nenhum resquício do valor antigo (reforça, de outro ângulo, a garantia de integridade de dados
  já testada na regressão);
- remover a meta de um **mês passado (encerrado)** não tem nenhum efeito colateral sobre a meta
  e o termômetro do mês corrente — confirmado, sem surpresas, graças à unicidade composta
  `(mes, ano)`.

- Risco: **Baixo/Médio** — nenhum comportamento inesperado encontrado; o valor é sobretudo de
  documentação de comportamento correto.

#### Regressão

| Regra sensível | O que pode impactar se mudar |
|---|---|
| **Ausência de validação de `mes`/`ano` do path em `DELETE /api/metas/:mes/:ano`** (defeito real, seção 1) | Enquanto não corrigido, qualquer cliente que envie um path malformado recebe 500 em vez de um erro controlado — deve ser tratado como item de correção, não apenas de teste. |
| Remoção real (não soft-delete) do registro `MetaMensal`, liberando a unicidade `(mes, ano)` | Se `deleteMetaMensal` passar a fazer soft-delete, uma recriação (POST) subsequente para o mesmo mês/ano voltaria a colidir com 409 indevidamente, quebrando o propósito de negócio desta US. |
| Ausência de relação entre `Gasto` e `MetaMensal` no schema | Base de "remover a meta não apaga os gastos". Se uma relação (ex.: FK com `onDelete: Cascade`) for introduzida futuramente sem cuidado, essa garantia de negócio se romperia silenciosamente. |
| Estado `sem_meta` do termômetro (US03) recalculado em tempo real, também via resolução de mês/ano PADRÃO (sem query params) | Reexercitado nesta US com a consulta padrão, não só explícita — se a resolução padrão de mês/ano corrente (US03/US04) divergir da lógica usada pela remoção, o "sem_meta" poderia não aparecer quando esperado. |

### 3. Decisão sobre automação de regressão

**Decisão: sim, testes de regressão automatizados são necessários agora, apesar da baixa
prioridade de produto desta US**, pelos seguintes motivos, que se sobrepõem à justificativa
original de prioridade baixa do backlog:

1. **O defeito real encontrado (500 em vez de erro controlado) justifica, por si só, manter uma
   rede de segurança automatizada** — os 2 testes `it.fails` são o mecanismo escolhido para
   isso, permitindo rastrear o defeito sem bloquear a suíte nem alterar código de produção fora
   do escopo do QA.
2. É uma operação destrutiva e irreversível sobre uma restrição de unicidade de banco
   (`@@unique([mes, ano])`) — qualquer regressão de integridade de dados aqui (remoção
   incompleta, ou pior, remoção que não libera a unicidade) bloquearia o próprio propósito de
   negócio da US ("redefinir o orçamento do zero").

### 4. Estrutura dos testes de QA criados

```
tests/qa/
  regressao/remover-meta-mensal.regressao.test.ts       (4 testes)
  negacao/remover-meta-mensal.negacao.test.ts            (5 testes, incluindo 2 it.fails de defeito real documentado)
  exploratorio/remover-meta-mensal.exploratorio.test.ts  (2 testes)
```

### 5. Resultado da execução

`npm test` executado em 2026-08-12: **todos os 199 testes do repositório passaram** (32
arquivos de teste), incluindo os 2 testes `it.fails` que documentam o defeito de `mes`/`ano`
não numéricos em `DELETE /api/metas/:mes/:ano` retornando 500 (eles "passam" porque a asserção
interna falha como esperado — mesmo mecanismo já usado na US02 para o defeito histórico de
`valor: Infinity`, hoje corrigido). Nenhuma regressão nas US01–US07 foi causada pela US08.

**Defeito real encontrado** (não corrigido pelo QA, ver seção 1 para detalhes completos e
sugestão de correção): `DELETE /api/metas/:mes/:ano` com `mes` ou `ano` não numéricos no path
retorna HTTP 500 (exceção não tratada do Prisma) em vez de um erro controlado (404 ou 422).
Reportado para correção futura do time de Dev.

Nenhum gap de especificação novo foi identificado nas US05–US08: todas as decisões de produto já
documentadas em US01/US02/US03 (ausência de validação de faixa de `ano`, normalização de
`descricao: ""` para `null`) se propagam coerentemente para edição e remoção, sem nenhuma
ambiguidade nova introduzida por essas operações.

---

## Resumo consolidado da rodada de QA — US04 (gap-fill) e US05–US08

| US | Testes do dev (não duplicados) | Testes novos do QA | Resultado |
|---|---|---|---|
| US04 | 4 (`tests/unit/listar-gastos-mes.test.ts`) | 0 (cobertura via US03 e integrações de US05–US08) | Sem divergência, sem defeito |
| US05 | 5 (`tests/unit/editar-meta-mensal.test.ts`) | 15 (4 regressão + 9 negação + 2 exploratório) | Sem defeito; observação de assimetria 422/404 com US06/07 |
| US06 | 4 (`tests/unit/editar-gasto.test.ts`) | 16 (4 regressão + 9 negação + 3 exploratório) | Sem defeito |
| US07 | 3 (`tests/unit/remover-gasto.test.ts`) | 9 (4 regressão + 4 negação + 1 exploratório) | Sem defeito; implementação de referência para US08 |
| US08 | 4 (`tests/unit/remover-meta-mensal.test.ts`) | 11 (4 regressão + 5 negação + 2 exploratório) | **1 defeito real** (500 em vez de erro controlado) |

`npm test` executado em 2026-08-12 (rodada completa do repositório, incluindo US01–US08):
**32 arquivos de teste, 199 testes, todos passando** — nenhuma regressão nas US já existentes
(US01–US04) foi causada pelas suítes novas desta rodada (US05–US08).

---

## US09 — Visualizar tela principal (roteiro de teste manual)

**BDD fonte**: [`docs/bdd/visualizar-tela-principal.md`](./bdd/visualizar-tela-principal.md)
**Escopo/regras de negócio**: [`docs/backlog/escopo-termometro-gastos.md`](./backlog/escopo-termometro-gastos.md), regra 4 (formato de datas) e critérios gerais de aceite
**Código validado**: `public/index.html`, `public/app.js`, `public/style.css`, `src/server.ts` (serving estático via `@fastify/static`)
**Produto de QA desta US**: roteiro de teste manual em [`tests/qa/manual/visualizar-tela-principal.roteiro-manual.md`](../tests/qa/manual/visualizar-tela-principal.roteiro-manual.md) — **não** há testes automatizados Vitest/Supertest para esta US (ver justificativa abaixo).

### 0. Por que esta US não tem testes automatizados (limitação de stack)

Todas as demais US deste projeto expõem uma **API HTTP**, testável de ponta a ponta com
Vitest + Supertest (requisição HTTP → resposta JSON, sem necessidade de um DOM real). A US09 é
diferente por natureza: é uma tela HTML/CSS/JS puro, sem framework, cujo comportamento observável
(o que aparece na tela, em qual cor, com qual atributo de acessibilidade) só existe depois que um
**navegador real** baixa `index.html`, executa `app.js` como módulo ES e manipula o DOM. O
projeto, por decisão de escopo explícita em `CLAUDE.md` ("Frontend: HTML + CSS + JS puro (sem
framework), servido como estático pelo Fastify"), não inclui nenhuma dependência de teste de UI
em navegador (ex.: Playwright, Testing Library + jsdom, Cypress) — `package.json` só tem Vitest e
Supertest como dependências de teste, ambos inadequados para asserção de DOM renderizado ou de
CSS computado.

Seria tecnicamente possível escrever testes unitários "de função pura" para as funções exportadas
de `app.js` (`formatarMoeda`, `buildTermometroSvg`, `formatarItemGasto`) usando Vitest puro, sem
DOM — e essas funções já são projetadas para isso (comentários no próprio código: "Função pura...
para ser testável de forma isolada"). Esse tipo de teste, no entanto, cobriria apenas a lógica de
formatação/montagem de string, não o comportamento fim-a-fim que o BDD desta US realmente
descreve (o que aparece na tela, em qual dos 3 estados mutuamente exclusivos, reagindo a que
resposta de API) — por isso o produto de QA escolhido aqui é o roteiro manual, que cobre o
comportamento real de ponta a ponta, e não uma suíte parcial que daria uma falsa sensação de
cobertura completa desta US.

**Classificação de risco desta lacuna de automação**: **Médio**. Justificativa:

- **Fator que reduz o risco**: a lógica de negócio mais sensível a erro silencioso (a fórmula do
  termômetro, os limiares de cor, o pertencimento de gasto a mês/ano, o formato `dd/mm/aaaa`) já
  vive inteiramente no backend (US01–US04) e já está coberta por testes automatizados extensivos
  (ver seções anteriores deste documento). A tela apenas **exibe** o que a API já calculou — não
  há cálculo próprio de risco alto do lado do cliente, exceto o preenchimento visual do SVG
  (função pura, de baixa complexidade, já revisada por leitura de código nesta rodada).
- **Fator que aumenta o risco**: por não haver nenhuma automação, qualquer regressão visual ou de
  fluxo introduzida por uma futura alteração em `app.js`/`index.html`/`style.css` (ex.: um
  refactor que troque a ordem de checagem dos 3 estados, ou que quebre a limpeza de `hidden` entre
  eles) só será percebida se **alguém rodar manualmente** este roteiro — não há rede de segurança
  de CI para esta camada. Como a tela principal é a entrega visual final do produto (a única
  camada que o usuário de fato vê), um defeito aqui é o mais visível de todos para o usuário
  final, mesmo sendo o menos provável estatisticamente de ocorrer.
- **Recomendação de produto (não bloqueante)**: se o projeto crescer além do piloto atual (ex.:
  mais estados de tela, seletor de mês em versão futura), vale reavaliar a inclusão de uma
  dependência de teste de UI em navegador (ex.: Playwright) para pelo menos os 3 fluxos
  mutuamente exclusivos desta US. Não é necessário agora, dado o tamanho pequeno da tela e a
  natureza de piloto do projeto.

### 1. Resumo: implementado vs. BDD

O BDD desta US descreve 5 cenários. Todos os 5 estão implementados, sem divergência:

| Cenário BDD | Implementado? | Onde |
|---|---|---|
| Tela completa (meta, total, lista de gastos, termômetro) quando há meta e gastos | Sim | `carregarTelaPrincipal` busca `/api/termometro` + `/api/gastos` e popula `#estado-dados` |
| Estado "sem meta" (CTA, sem termômetro, sem erro) | Sim | `termometro.status === "sem_meta"` → `showOnly(elements, "sem_meta")`, retorna antes de buscar gastos ou desenhar o SVG |
| Mensagem de erro amigável quando a consulta ao termômetro falha | Sim | `catch` em torno de `fetchJson("/api/termometro")` e de `fetchJson("/api/gastos")` → `showOnly(elements, "erro")` em ambos os casos |
| Data com zero à esquerda exibida exatamente como a API entrega, sem manipulação própria da tela | Sim | `formatarItemGasto` usa `gasto.data` diretamente, sem nenhum parsing/formatação de data no frontend |
| Tela exibe por padrão o mês corrente, sem seletor de mês | Sim | `fetchJson("/api/termometro")` e `fetchJson("/api/gastos")` são chamados sem query string; `index.html` não tem nenhum controle de navegação entre meses |

**Funcionalidade implementada além do BDD literal (não é divergência, é uma decisão de
implementação razoável do dev para tornar o estado "sem_meta" utilizável)**: o BDD descreve
apenas que a tela deve exibir "uma chamada para ação convidando o usuário a cadastrar uma meta" no
estado sem_meta, sem especificar se essa CTA é um link, um texto informativo ou um formulário
funcional. O dev implementou um formulário funcional completo (`cadastrarMetaMesCorrente`, via
`POST /api/metas`) com validação de erro própria. Isso **não contradiz** o BDD (a CTA existe e
convida o cadastro), mas estende o comportamento para além do que está literalmente escrito. Por
isso o roteiro manual (seção 3.3–3.4) testa esse formulário como parte da cobertura desta US,
tratando-o como comportamento a validar, não como requisito re-derivado do BDD.

Nenhuma divergência entre BDD e código foi encontrada. Um **achado de comportamento** (não um
bug bloqueante) foi identificado durante a validação exploratória via `curl` desta rodada — ver
seção 2.

### 2. Achado da validação exploratória (curl + leitura de código)

Antes de finalizar o roteiro manual, o QA validou via `curl` (sem navegador) que os dados
consumidos pela tela estão corretos, criando e removendo temporariamente meta e gastos de teste
no mês corrente (08/2026) e confirmando, a cada passo, os valores retornados por
`GET /api/termometro` e `GET /api/gastos`:

- `percentualMesDecorrido` para o dia 12/08/2026 (mês de 31 dias) = `38.7`, exatamente conforme a
  fórmula da regra de negócio 3 (`12 ÷ 31 × 100`, arredondado a 1 casa).
- Com meta de R$ 1.000,00, um total gasto de R$ 300,00 (30%) produziu `diferenca = -8.7` e
  `status: "verde"`; R$ 450,00 (45%) produziu `diferenca = 6.3` e `status: "amarelo"`; R$ 700,00
  (70%) produziu `diferenca = 31.3` e `status: "vermelho"` — todos consistentes com os limiares já
  testados automaticamente na US03.
- Um gasto cadastrado com `data: "2026-08-01"` foi retornado por `GET /api/gastos` como
  `"01/08/2026"` (zero à esquerda, sem timestamp) — confirmando que a tela não precisa (e não
  faz) nenhuma manipulação própria de formato de data, conforme a nota do BDD e a regra de
  negócio 4 do escopo.
- A listagem retornou os gastos ordenados do mais recente para o mais antigo, consistente com a
  US04.

**Achado (comportamento observado, registrado como observação de qualidade, não como bug
bloqueante)**: ao testar o formulário de cadastro de meta do estado "sem_meta" com um valor
inválido (`0` ou negativo) diretamente via `POST /api/metas`, o corpo de erro retornado pela API
é:
```json
{"error":"validation_error","message":"Dados inválidos para definir a meta.","details":[{"field":"valor","message":"valor deve ser um número positivo maior que zero"}]}
```
A função `cadastrarMetaMesCorrente` em `app.js` exibe apenas `body?.message` (o texto genérico
"Dados inválidos para definir a meta."), e **não** itera `body.details` para mostrar a mensagem
específica do campo ("valor deve ser um número positivo maior que zero"). O usuário vê que algo
deu errado, mas não vê exatamente por quê. O BDD desta US não especifica o conteúdo exato da
mensagem de erro do formulário (só descreve a mensagem de erro da consulta ao termômetro, um
cenário diferente), então isso é registrado como um **gap de especificação**, não como defeito:
não há requisito BDD que a mensagem deva incluir o detalhe de campo, então a implementação atual
não o viola. Fica documentado para eventual refinamento futuro do PM/dev, e o roteiro manual
(passo 3.4.4) instrui o executor a verificar apenas que "alguma mensagem de erro aparece", sem
exigir o texto específico.

**Achado adicional de usabilidade (também não é bug)**: o campo de valor do formulário
(`<input type="number" min="0.01" required>`) tem validação nativa do HTML5, que impede o
navegador de sequer enviar o formulário com valor `0` ou negativo — a chamada a
`cadastrarMetaMesCorrente` (e, portanto, o código de tratamento de erro descrito acima) só é
alcançada na prática se o usuário contornar essa validação nativa (ex.: editando o atributo `min`
via DevTools) ou se um cliente não-navegador chamar a função diretamente. Isso significa que, no
fluxo real de uso mais comum (usuário digitando no formulário em um navegador padrão), o
comportamento de erro documentado acima é **efetivamente inatingível** — o que é, na prática, uma
proteção adicional (dupla validação: nativa do HTML5 e da API), não um problema. Documentado no
roteiro manual (passo 3.4.2–3.4.3) como uma nuance de execução: o testador precisa contornar
deliberadamente a validação nativa para exercitar o caminho de erro da aplicação.

### 3. Classificação dos testes necessários por tipo (no roteiro manual)

#### Funcional (caminho feliz)

Passos 2.1–2.3 (tela completa nas 3 cores), passo 3.3 (cadastro de meta válido pelo formulário) e
seção 5 (mês corrente por padrão, sem seletor) do roteiro manual. Risco: **Baixo** — a lógica de
cálculo por trás já está exaustivamente testada de forma automatizada (US01–US04); o que resta
verificar manualmente é apenas se a tela "liga os pontos" corretamente (chama a API certa, no
estado certo, mostra o dado certo no lugar certo).

#### Negação/erro

Passos 3.4 (formulário de meta com valor `0`/negativo) e seção 4 (falha de `/api/termometro` e de
`/api/gastos`) do roteiro manual. Risco: **Médio** — é o tipo de cenário mais fácil de "esquecer"
de testar manualmente (ninguém bloqueia sua própria conexão de rede por acidente durante o
desenvolvimento normal), mas é exatamente o cenário que, se quebrado, deixaria o usuário com uma
tela em branco, travada, ou com um erro JS cru estampado — a pior experiência possível para uma
US cujo objetivo é justamente dar clareza visual ao usuário.

#### Exploratório/limite

Passo 2.3 Variação B (meta exatamente 100% e acima de 100%, confirmando que o preenchimento visual
do SVG é limitado a 100% mesmo com a meta ultrapassada) e passo 2.1 (borda de zero à esquerda em
datas de um dígito). Risco: **Médio** — o `Math.min(100, Math.max(0, percentualMetaGasta))` em
`buildTermometroSvg` é a única lógica de "cálculo" que vive genuinamente no frontend (toda a
matemática do termômetro em si vem pronta da API); um erro aqui produziria um SVG visualmente
incorreto (coluna "vazando" do desenho) sem nenhum erro técnico associado — vale a pena confirmar
manualmente pelo menos uma vez.

#### Regressão

Não há suíte automatizada de regressão para esta US (ver seção 0). O roteiro manual funciona como
"checklist de regressão manual" a ser reexecutado sempre que qualquer uma das regras abaixo for
alterada:

| Regra sensível | O que pode impactar se mudar |
|---|---|
| Os 3 estados de tela (`#estado-erro`, `#estado-sem-meta`, `#estado-dados`) são mutuamente exclusivos, controlados só por `showOnly` | Se um refactor futuro permitir dois estados visíveis simultaneamente (ex.: esquecer de ocultar um deles em algum `catch`), o usuário veria uma combinação incoerente (ex.: mensagem de erro E dados desatualizados ao mesmo tempo) — só percebido reexecutando o roteiro manual, seção 2–4. |
| A tela nunca formata/parseia a própria data — sempre exibe `gasto.data` como recebido | Se alguém "corrigir" isso adicionando um `new Date(gasto.data)` no frontend (achando que está ajudando), quebraria silenciosamente com o formato `dd/mm/aaaa` (que não é parseável nativamente por `Date` em todos os navegadores/locales) — roteiro manual, passo 2.1, item de verificação de data. |
| `buildTermometroSvg` limita o preenchimento visual a 0–100% mesmo com `percentualMetaGasta` acima de 100 | Se essa limitação for removida, o SVG poderia desenhar um retângulo maior que o próprio tubo do termômetro — roteiro manual, passo 2.3 Variação B. |
| Chamadas às APIs sempre sem `mes`/`ano` na query string | Base do requisito "sem seletor de mês nesta versão"; se uma futura US de seletor de mês for adicionada sem atualizar este roteiro, a seção 5 precisa ser revista. |
| Contrato de resposta de `GET /api/termometro` e `GET /api/gastos` (campos consumidos pela tela: `status`, `valorMeta`, `totalGasto`, `percentualMetaGasta`, `gastos[].data/valor/descricao`) | Qualquer alteração de campo nesses dois endpoints (feita por uma futura mudança na US01–US04) quebra a tela silenciosamente — a API responderia 200 normalmente, mas a tela mostraria `undefined`/`NaN`/"R$ NaN" em algum lugar. Este é o ponto de maior valor de reexecutar o roteiro manual após qualquer mudança de contrato de API. |

### 4. Decisão sobre automação de regressão

**Decisão: não são necessários testes de regressão automatizados para esta US agora**, apesar de
ela ser a entrega visual final do produto, pelos seguintes motivos:

1. A stack de teste do projeto (Vitest + Supertest) não tem, por decisão de escopo do piloto,
   nenhuma ferramenta de automação de UI em navegador. Introduzir uma (ex.: Playwright) só para
   esta única US seria desproporcional ao tamanho do piloto atual e ao tamanho da própria tela
   (3 estados simples, sem lógica de negócio própria relevante).
2. A lógica de maior risco (fórmula do termômetro, limiares de cor, formato de data,
   pertencimento de gasto a mês/ano) já vive no backend e já está coberta por testes automatizados
   robustos nas seções US01–US04 deste documento — a tela é, em essência, uma camada de
   apresentação fina sobre dados já validados.
3. O roteiro manual desta seção cobre os 5 cenários do BDD de forma executável e rastreável, e
   pode ser reexecutado a qualquer momento por um humano em poucos minutos — é uma rede de
   segurança suficiente para o tamanho e a criticidade atual desta US, dado o contexto de piloto.

Se o produto crescer (mais estados de tela, mais interatividade), a recomendação registrada na
seção 0 (avaliar Playwright ou equivalente) deve ser revisitada.

### 5. Estrutura do produto de QA criado

```
tests/qa/manual/visualizar-tela-principal.roteiro-manual.md   (roteiro de teste manual, 8 seções,
                                                                 22 itens no checklist final)
```

Nenhum arquivo `.test.ts` foi criado para esta US, por decisão explícita registrada na seção 0.

### 6. Resultado da execução

`npm test` não é aplicável a esta US (nenhum teste automatizado foi criado; a suíte completa do
repositório continua com os mesmos 199 testes, todos passando, sem nenhuma alteração). A
validação exploratória via `curl` realizada pelo QA nesta rodada (seção 2) confirmou que os dados
consumidos pela tela estão corretos e consistentes com US01–US04, sem nenhum defeito real
encontrado — apenas os dois achados de comportamento (mensagem de erro genérica no formulário de
meta; validação nativa do HTML5 tornando o caminho de erro da aplicação de difícil alcance no uso
normal) documentados na seção 2, ambos classificados como gap de especificação/observação de
qualidade, não como bugs bloqueantes. O roteiro manual completo (`tests/qa/manual/
visualizar-tela-principal.roteiro-manual.md`) ainda precisa ser executado por um humano em um
navegador real para validação visual/de acessibilidade final (cores do SVG, `aria-label`,
responsividade, ausência de erros de console) — isso está fora do que o agente QA consegue
confirmar por leitura de código e `curl`.

---
