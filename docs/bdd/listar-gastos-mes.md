# US04 — Listar gastos de um mês/ano

Como usuário do termômetro de gastos
Quero visualizar a lista de gastos de um mês e ano informados, com padrão para o mês corrente
quando não informo nada
Para que eu possa conferir o detalhe do que compõe o total gasto daquele mês, inclusive gastos
lançados retroativamente em meses anteriores

> **Nota para o dev (contrato de data — revisado)**: esta listagem é a fonte de dados que a
> tela principal (US09) usa para exibir os gastos ao usuário. A API já retorna o campo `data`
> de cada gasto **formatado no padrão brasileiro `dd/mm/aaaa`** (ex: `"05/08/2026"`), e não mais
> em ISO — isso corrige uma inconsistência em que a resposta vinha como timestamp ISO completo
> (`"2026-08-05T00:00:00.000Z"`). A tela principal (US09) apenas **exibe** o valor de `data`
> exatamente como recebido da API, sem realizar nenhuma conversão de formato própria. Ver
> `docs/backlog/escopo-termometro-gastos.md`, regra de negócio 4, para o contrato completo. A
> ordenação "da data mais recente para a mais antiga" (ver cenário abaixo) continua sendo feita
> pela API antes da serialização, com base na data real, não na string já formatada.

## Cenário: Listar gastos do mês corrente, consultado sem informar mês/ano (padrão)

Dado que existem 3 gastos com data no mês e ano correntes, em datas diferentes
Quando eu consulto a lista de gastos sem informar mês/ano
Então o sistema assume o mês/ano corrente como referência e retorna os 3 gastos
E os gastos são ordenados da data mais recente para a mais antiga
E a resposta retorna status HTTP 200
E o campo `data` de cada gasto na resposta está no formato brasileiro `dd/mm/aaaa` (ex:
"12/08/2026"), não em ISO

## Cenário: Listar gastos de um mês anterior, informado explicitamente, incluindo lançamentos retroativos

Dado que o mês/ano corrente é mês 8, ano 2026
E existem 2 gastos com data no mês 6 e ano 2026, lançados retroativamente
Quando eu consulto a lista de gastos informando mês 6 e ano 2026
Então o sistema retorna os 2 gastos do mês 6 e ano 2026
E a resposta retorna status HTTP 200

## Cenário: Listar gastos quando não há nenhum gasto registrado no mês/ano consultado (limite)

Dado que não existe nenhum gasto com data no mês 8 e ano 2026
Quando eu consulto a lista de gastos do mês 8 e ano 2026
Então o sistema retorna uma lista vazia
E a resposta retorna status HTTP 200

## Cenário: Gastos de outros meses não aparecem misturados na listagem do mês consultado

Dado que existe 1 gasto com data no mês 8 e ano 2026 e 1 gasto com data no mês 7 e ano 2026
Quando eu consulto a lista de gastos do mês 8 e ano 2026
Então o sistema retorna apenas o gasto com data no mês 8 e ano 2026
E o gasto do mês 7 e ano 2026 não é incluído na resposta
