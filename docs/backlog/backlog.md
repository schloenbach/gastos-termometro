# Backlog Priorizado — Termômetro de Meta de Gastos

Referência de escopo: [`escopo-termometro-gastos.md`](./escopo-termometro-gastos.md)

Ordem de implementação sugerida: US01 → US02 → US03 → US04 → US05 → US06 → US07 → US08 → US09.
Cada US é pequena o suficiente para uma única sessão de desenvolvimento e tem BDD próprio em
`docs/bdd/`.

| ID   | User Story                                                                 | Prioridade | BDD |
|------|------------------------------------------------------------------------------|------------|-----|
| US01 | Definir meta de gastos de um mês/ano (informado explicitamente)              | Alta       | [definir-meta-mensal.md](../bdd/definir-meta-mensal.md) |
| US02 | Registrar gasto (com suporte a lançamento retroativo entre meses)            | Alta       | [registrar-gasto.md](../bdd/registrar-gasto.md) |
| US03 | Visualizar status do termômetro de um mês/ano (padrão: mês corrente)         | Alta       | [visualizar-termometro.md](../bdd/visualizar-termometro.md) |
| US04 | Listar gastos de um mês/ano (padrão: mês corrente)                           | Média      | [listar-gastos-mes.md](../bdd/listar-gastos-mes.md) |
| US05 | Editar meta de um mês/ano (informado explicitamente)                         | Média      | [editar-meta-mensal.md](../bdd/editar-meta-mensal.md) |
| US06 | Editar gasto                                                                  | Média      | [editar-gasto.md](../bdd/editar-gasto.md) |
| US07 | Remover gasto                                                                 | Média      | [remover-gasto.md](../bdd/remover-gasto.md) |
| US08 | Remover meta de um mês/ano (informado explicitamente)                        | Baixa      | [remover-meta-mensal.md](../bdd/remover-meta-mensal.md) |
| US09 | Visualizar tela principal (meta, total gasto, lista de gastos e termômetro do mês corrente) | Alta | [visualizar-tela-principal.md](../bdd/visualizar-tela-principal.md) |

## Detalhamento e justificativa de priorização

### US01 — Definir meta de gastos do mês corrente (Alta)

**Como** usuário do termômetro de gastos
**Quero** definir a meta de gastos informando explicitamente o mês e o ano a que ela se aplica
**Para que** eu tenha um valor de referência para acompanhar meu orçamento em qualquer mês, não
só no mês corrente

**Justificativa**: é o pré-requisito absoluto de todo o resto — sem meta, não há termômetro. É
a primeira US porque, sozinha, já produz valor incremental testável (persistir e consultar uma
meta via API), sem depender de nenhuma outra funcionalidade.
**Dependências**: nenhuma.

### US02 — Registrar gasto (Alta)

**Como** usuário do termômetro de gastos
**Quero** registrar um gasto com data, valor e descrição opcional — inclusive com data de um
mês anterior ao corrente (lançamento retroativo)
**Para que** meus gastos sejam considerados no cálculo do termômetro do mês a que a data do
gasto pertence, mesmo que eu registre com atraso

**Justificativa**: segunda peça fundamental de dados. Sem gastos registrados, o termômetro não
tem o que comparar com a meta. Também é testável de forma isolada (criar gasto e verificar
persistência), independente de haver ou não uma meta definida.
**Dependências**: nenhuma (funcionalmente independente de US01, mas o valor de negócio pleno só
aparece quando combinado com uma meta).

### US03 — Visualizar status do termômetro do mês corrente (Alta)

**Como** usuário do termômetro de gastos
**Quero** visualizar o status do termômetro (verde, amarelo, vermelho ou sem meta) de um mês e
ano informados, com padrão para o mês corrente quando não informo nada
**Para que** eu saiba se meu ritmo de gastos está dentro do esperado para o momento daquele mês,
inclusive de meses passados em que lancei gastos retroativamente

**Justificativa**: é o núcleo de valor do produto — a razão de ser do "termômetro". Só faz
sentido depois de existir meta (US01) e gastos (US02) para comparar, por isso vem em terceiro
lugar, mas é a US que efetivamente entrega a proposta de valor central.
**Dependências**: US01 (meta) e US02 (gastos).

### US04 — Listar gastos do mês corrente (Média)

**Como** usuário do termômetro de gastos
**Quero** visualizar a lista de gastos de um mês e ano informados, com padrão para o mês
corrente quando não informo nada
**Para que** eu possa conferir o detalhe do que compõe o total gasto daquele mês, inclusive
gastos lançados retroativamente em meses anteriores

**Justificativa**: é importante para transparência e confiança no número exibido pelo
termômetro, mas o valor central do produto (US01–US03) já existe sem ela. Prioridade média
porque é uma funcionalidade de suporte/visualização, não de decisão.
**Dependências**: US02 (gastos).

### US05 — Editar meta do mês corrente (Média)

**Como** usuário do termômetro de gastos
**Quero** editar o valor da meta de um mês e ano que eu informar explicitamente
**Para que** eu possa corrigir ou ajustar o orçamento planejado de qualquer mês, não só do mês
corrente

**Justificativa**: operação de manutenção de dados. Importante para correção de erros de
digitação, mas não bloqueia o uso inicial do produto (o usuário só precisa definir a meta uma
vez corretamente para já ter valor).
**Dependências**: US01.

### US06 — Editar gasto (Média)

**Como** usuário do termômetro de gastos
**Quero** editar um gasto já registrado
**Para que** eu possa corrigir erros de valor, data ou descrição

**Justificativa**: mesma lógica de US05, aplicada a gastos — manutenção de dados que aumenta a
qualidade da informação, mas não é bloqueante para o valor central do produto.
**Dependências**: US02.

### US07 — Remover gasto (Média)

**Como** usuário do termômetro de gastos
**Quero** remover um gasto registrado incorretamente
**Para que** meu total gasto e o termômetro reflitam a realidade

**Justificativa**: complementa a manutenção de dados de gastos (junto com US06). Prioridade
média porque erros de lançamento duplicado ou incorreto são esperados no uso real, mas o
produto já é utilizável sem essa funcionalidade no primeiro incremento.
**Dependências**: US02.

### US08 — Remover meta do mês corrente (Baixa)

**Como** usuário do termômetro de gastos
**Quero** remover a meta definida para um mês e ano que eu informar explicitamente
**Para que** eu possa redefinir o orçamento do zero, para qualquer mês, quando necessário

**Justificativa**: é um caso de uso pouco frequente (na prática, o usuário tende a editar a
meta — US05 — em vez de removê-la e recriá-la). Prioridade baixa por ser conveniência, não
essencial ao fluxo principal.
**Dependências**: US01, US05 (mesma família de operações).

### US09 — Visualizar tela principal (Alta)

**Como** usuário do termômetro de gastos
**Quero** ver em uma única tela minha meta, meu total gasto, a lista de gastos e um termômetro
visual colorido
**Para que** eu tenha uma visão completa e imediata da minha situação financeira do mês

**Justificativa**: é a entrega explicitamente descrita no domínio do produto (a "tela" com o
termômetro visual em SVG) e materializa visualmente o valor de US01–US04. Prioridade alta
porque, sem ela, o produto não tem interface utilizável por um usuário final — mas
tecnicamente só pode ser implementada depois que as APIs de meta, gasto e termômetro (US01,
US02, US03, US04) já existirem.
**Dependências**: US01, US02, US03, US04.
**Nota**: as APIs consumidas por esta US já suportam `mes`/`ano` explícitos, mas a tela
principal, nesta rodada, sempre consome essas APIs com o mês/ano corrente como padrão — não há
seletor de mês na UI (decisão de escopo registrada em
[`escopo-termometro-gastos.md`](./escopo-termometro-gastos.md)).
