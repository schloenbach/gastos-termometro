# Escopo: Termômetro de Meta de Gastos

## Contexto e problema

Pessoas que tentam controlar seus gastos mensais frequentemente só percebem que estouraram o
orçamento no fim do mês, quando já não há mais o que fazer a respeito. Falta um sinal simples e
visual, disponível a qualquer momento, que responda à pergunta: "meu ritmo de gasto está
compatível com o quanto do mês já passou, ou estou gastando rápido demais?".

## Objetivo de negócio

Fornecer, em uma tela única, um indicador visual (termômetro) que compare o quanto da meta
mensal de gastos já foi consumido com o quanto do mês já decorreu, permitindo que o usuário
ajuste seu comportamento de consumo antes de estourar o orçamento planejado.

## Escopo funcional (o que este documento cobre)

- Definição, edição e remoção de uma meta de gastos mensal (valor em R$) para um mês/ano
  informado explicitamente pelo usuário na requisição (não mais travado no mês corrente).
- Registro, edição, remoção e listagem de gastos individuais (data, valor, descrição
  opcional), incluindo lançamento retroativo de gastos em meses anteriores ao corrente.
- Cálculo do status do termômetro (verde / amarelo / vermelho / sem meta) para um mês/ano
  informado (com padrão de mês/ano corrente quando não informado), comparando o % da meta já
  gasto com o % do mês já decorrido naquele mês/ano.
- Tela principal exibindo o valor da meta, o total gasto, a lista de gastos e o termômetro
  visual (SVG) colorido conforme o status, referentes ao mês corrente.

## Fora de escopo (nesta rodada)

- Autenticação/autorização de usuários. O aplicativo é single-user, sem login, nesta versão.
- Múltiplos usuários ou múltiplas contas.
- Seletor de mês/ano na interface da tela principal (US09): as APIs de meta, gasto e
  termômetro já suportam `mes`/`ano` explícitos (ver regras de negócio 1, 2 e 3), mas a tela
  principal, nesta rodada, sempre exibe o mês/ano corrente por padrão, sem controles de
  navegação para outros meses.
  - **Decisão de ambiguidade**: como o usuário não pediu explicitamente um seletor de mês na
    UI, a tela principal permanece simples nesta versão. A funcionalidade de navegação visual
    entre meses pode ser adicionada em uma US futura, reaproveitando os parâmetros `mes`/`ano`
    que as APIs já suportam.
- Categorização de gastos (tags, categorias, orçamento por categoria).
- Notificações/alertas automáticos (e-mail, push, etc.) quando o status virar vermelho.
- Exportação de dados (CSV, PDF, etc.).
- Tornar o limiar de tolerância do status "amarelo" configurável pelo usuário (fixo nesta
  versão, ver regra de negócio 3 abaixo).

## Regras de negócio explícitas

### 1. Meta mensal

- **Mês/ano explícito**: ao definir, editar ou remover uma meta, o cliente informa
  explicitamente `mes` e `ano` na requisição. O mês/ano de referência **não** é mais derivado
  automaticamente da data do servidor — o usuário escolhe para qual mês/ano a meta se aplica
  (permitindo planejar meses futuros ou corrigir meses passados).
  - **Decisão de ambiguidade**: `mes` deve ser um número inteiro entre 1 e 12 (inclusive); fora
    desse intervalo, a requisição é rejeitada com HTTP 422. `ano` deve ser um número inteiro
    positivo; para evitar valores digitados por engano, aceita-se `ano` entre 2000 e o ano
    corrente + 5 — fora dessa faixa, HTTP 422. Essa faixa é uma escolha de produto para esta
    versão e pode ser revista.
  - Não há restrição de "passado/futuro" para meta (diferente do gasto): é legítimo definir
    meta para um mês futuro (planejamento antecipado) ou para um mês passado (correção
    retroativa de um mês em que a meta não foi cadastrada a tempo).
- O valor da meta deve ser um número positivo (**> 0**). Meta com valor zero ou negativo é
  rejeitada com erro de validação (HTTP 422).
  - **Decisão de ambiguidade**: meta = 0 poderia ser interpretada como "sem meta definida
    ainda", mas isso tornaria o cálculo de % da meta gasta indefinido (divisão por zero) e o
    schema não usa `null` para representar ausência de meta. Por isso, exige-se valor > 0 e a
    "ausência de meta" é tratada como um estado de negócio próprio (ver regra 3).
- Só existe uma meta por mês/ano, conforme a restrição `@@unique([mes, ano])` do schema.
- **Definir meta** (criar) só é permitido se ainda não existir meta para o `mes`/`ano`
  informado. Se já existir, a operação é rejeitada com HTTP 409, orientando o uso da operação
  de edição.
  - **Decisão de ambiguidade**: optou-se por separar "criar" de "editar" (em vez de um único
    upsert) para deixar explícito ao usuário quando ele está sobrescrevendo uma meta já
    definida, evitando alterações acidentais de valor.
- **Editar meta** só é permitido se já existir meta para o `mes`/`ano` informado; caso
  contrário, HTTP 404.
- **Remover meta** só é permitido se existir meta para o `mes`/`ano` informado; caso contrário,
  HTTP 404. Remover a meta não remove os gastos já registrados naquele mês.

### 2. Gastos

- O valor do gasto deve ser um número positivo (**> 0**). Gasto com valor zero ou negativo é
  rejeitado (HTTP 422).
- A data do gasto é obrigatória e deve ser uma data válida.
  - **Decisão de ambiguidade**: gastos com data futura (posterior à data atual do servidor) são
    rejeitados (HTTP 422), pois um "gasto" representa algo que já ocorreu, não um planejamento.
    Data igual à data atual do servidor é permitida.
- A descrição é opcional; quando informada, é limitada a 200 caracteres. Acima disso, a
  requisição é rejeitada (HTTP 422).
  - **Decisão de ambiguidade**: quando `descricao` é enviada explicitamente como string vazia
    (`""`), o sistema normaliza o valor para `null`, tratando-a exatamente como se o campo
    tivesse sido omitido. Do ponto de vista do usuário final, uma descrição vazia e a ausência
    de descrição são indistinguíveis na prática (a tela não exibe nenhum texto em nenhum dos
    dois casos), então preservar `""` como um valor distinto de `null` só adicionaria
    inconsistência de dados (dois estados diferentes no banco para o mesmo significado de
    negócio) sem nenhum benefício percebido pelo usuário. Essa normalização deve ocorrer na
    camada de domínio, antes da persistência.
- Um gasto pode ser criado, editado e removido individualmente, por id. Editar/remover um
  gasto inexistente retorna HTTP 404.
- **Lançamento retroativo entre meses**: um gasto pode ser registrado com data de qualquer mês
  igual ou anterior ao mês/ano corrente — inclusive meses anteriores ao corrente, não apenas
  dias anteriores dentro do mês atual. O gasto passa a contar no total e no termômetro do
  mês/ano ao qual sua `data` pertence, e não do mês/ano corrente da requisição.
  - A restrição de data futura (acima) continua valendo integralmente: só o cruzamento de
    meses **para trás** foi liberado; datas futuras seguem rejeitadas, em qualquer mês.
- O pertencimento de um gasto a um mês/ano é sempre derivado do campo `data` do gasto — o
  modelo `Gasto` não tem (nem precisa de) uma referência direta a `mes`/`ano`.
- **Consultas por mês/ano**: a listagem de gastos e a consulta de status do termômetro (regra
  3) aceitam `mes` e `ano` como parâmetros opcionais. Quando omitidos, assume-se o mês/ano
  corrente (derivado da data do servidor) como padrão, preservando o comportamento mais comum
  sem exigir que o cliente sempre informe o parâmetro. Quando informados, seguem a mesma
  validação de `mes` (1–12) e `ano` (2000 até ano corrente + 5) definida na regra de meta.
  - A listagem de um mês/ano retorna somente os gastos cuja `data` pertence a esse mês/ano —
    gastos de outros meses (inclusive o mês corrente, se a consulta for de outro mês) nunca
    aparecem misturados.

### 3. Cálculo do status do termômetro

- O status é calculado para um `mes`/`ano` de referência: o informado explicitamente na
  consulta, ou o mês/ano corrente (derivado da data do servidor) quando nenhum for informado.
- `% da meta gasta` = (soma dos valores dos gastos cuja `data` pertence ao `mes`/`ano` de
  referência ÷ valor da meta cadastrada para esse `mes`/`ano`) × 100.
- `% do mês decorrido` depende de como o `mes`/`ano` de referência se relaciona com o mês/ano
  corrente do servidor:
  - Se o `mes`/`ano` de referência é o mês/ano **corrente**: `% do mês decorrido` = (dia atual
    do mês ÷ total de dias do mês) × 100. O "dia atual" é sempre ≥ 1, então o percentual nunca
    é 0% (mínimo é `1/dias do mês`).
  - Se o `mes`/`ano` de referência é **anterior** ao mês/ano corrente (mês já encerrado):
    `% do mês decorrido` = 100%, pois o mês em questão já transcorreu por completo.
  - Se o `mes`/`ano` de referência é **posterior** ao mês/ano corrente (mês futuro, só possível
    para meta — gastos futuros são sempre rejeitados): `% do mês decorrido` = 0%, pois nenhum
    dia daquele mês ainda ocorreu.
  - **Decisão de ambiguidade**: essas duas extensões (100% para mês passado, 0% para mês
    futuro) não haviam sido especificadas; foram definidas para que a fórmula de `diferença`
    continue funcionando de forma coerente para qualquer `mes`/`ano` consultado, agora que essa
    consulta deixou de estar travada no mês corrente.
- `diferença` = `% da meta gasta` − `% do mês decorrido`.
- Status resultante:
  - **Verde**: `diferença <= 0` **e** `% da meta gasta < 100` — ritmo de gasto dentro ou
    abaixo do esperado para o momento do mês.
  - **Amarelo**: `0 < diferença <= 15` (pontos percentuais) **e** `% da meta gasta < 100` —
    ritmo de gasto levemente acima do esperado, mas a meta ainda não foi estourada.
  - **Vermelho**: `diferença > 15` **ou** `% da meta gasta >= 100` — ritmo de gasto muito
    acima do esperado, ou a meta já foi integralmente consumida/ultrapassada (esta condição
    tem prioridade sobre o cálculo de diferença).
  - **Decisão de ambiguidade**: o limiar de 15 pontos percentuais de tolerância para o status
    "amarelo" é uma escolha de produto para esta primeira versão, por não haver especificação
    prévia. Pode se tornar configurável em iteração futura (fora de escopo agora).
- **Sem meta definida**: se não existir meta cadastrada para o `mes`/`ano` de referência da
  consulta, o endpoint de status retorna um estado explícito `sem_meta` — não é um erro HTTP, é
  um estado de negócio — e nenhum percentual é calculado.
- Os percentuais retornados pela API são arredondados para 1 casa decimal.
- O status do termômetro nunca é armazenado em banco: é sempre recalculado em tempo real a
  partir dos dados atuais de meta e gastos do `mes`/`ano` de referência.

### 4. Formato de datas nas respostas da API (revisado — antes era regra de UI, agora é contrato de API)

> **Histórico de revisão**: a versão original desta regra (mantida abaixo, riscada, apenas para
> rastreabilidade) definia que a API e o banco permaneceriam sempre em ISO, e que a conversão
> para `dd/mm/aaaa` era responsabilidade exclusiva da camada de apresentação (US09). Essa
> decisão foi **revista em 2026-08-12**, motivada por uma inconsistência encontrada pelo dev ao
> implementar a US04: o campo `data` nas respostas de `POST /api/gastos` (US02) e
> `GET /api/gastos` (US04) estava sendo serializado como timestamp ISO completo
> (`"2026-08-05T00:00:00.000Z"`) em vez do `YYYY-MM-DD` puro previsto originalmente. Ao corrigir
> essa inconsistência, optou-se por ir direto ao formato brasileiro na resposta da API, em vez
> de apenas normalizar para ISO puro — eliminando de vez a necessidade de qualquer conversão de
> formato de data na camada de apresentação.
>
> ~~No contrato da API e no banco de dados, datas continuam sempre em formato ISO (`YYYY-MM-DD`
> para o campo `data` do gasto), sem nenhuma mudança em relação ao que já foi implementado na
> US02. Esta regra não altera payload de requisição/resposta, nem persistência.~~
>
> ~~Em qualquer lugar da interface (tela) que exiba uma data ao usuário — por exemplo, a lista
> de gastos na tela principal (US09) — a data deve ser formatada no padrão brasileiro
> `dd/mm/aaaa` antes de ser exibida, nunca no formato ISO cru.~~

**Regra vigente:**

- **Entrada (payload de requisição)**: qualquer campo de data enviado pelo cliente numa
  requisição (ex: o campo `data` ao criar ou editar um gasto) continua sendo aceito
  exclusivamente em formato ISO `YYYY-MM-DD`. Isso **não muda** — já está implementado e
  testado extensivamente na US02, e alterar o formato de entrada não faz parte desta revisão.
- **Saída (payload de resposta JSON)**: qualquer campo de data retornado em qualquer resposta
  HTTP de qualquer endpoint da API — hoje isso se aplica a `POST /api/gastos` (US02) e
  `GET /api/gastos` (US04), e se aplicará a `PUT /api/gastos/:id` (US06, ver `editar-gasto.md`)
  quando essa US for implementada, e a qualquer endpoint futuro que devolva uma data — deve ser
  serializado diretamente no formato brasileiro `dd/mm/aaaa` (ex: `"05/08/2026"`), **não** em
  ISO. Dia e mês devem ser preenchidos com zero à esquerda quando tiverem um único dígito (ex:
  `"01/08/2026"`, nunca `"1/8/2026"`).
- **Persistência (banco de dados)**: o formato de armazenamento interno no SQLite/Prisma é
  detalhe de implementação e não é afetado por esta regra — o banco pode continuar armazenando
  a data como quiser (ex: `DateTime` do Prisma); o que importa para o contrato de API é apenas o
  formato do campo na resposta JSON.
- **Isto é uma decisão de contrato de API, não apenas de UI**: como a API agora entrega a data
  já formatada em `dd/mm/aaaa`, a camada de apresentação (tela, US09) deixa de ter qualquer
  responsabilidade de conversão de formato — ela apenas exibe o valor de `data` exatamente como
  recebido da API.
  - **Decisão de ambiguidade**: como o `dd/mm/aaaa` não é um formato ordenável/comparável como
    string (diferente do ISO) e não há, nesta versão, nenhuma necessidade de o frontend
    reordenar ou recalcular datas a partir da resposta (a ordenação por data mais recente, por
    exemplo, já é feita pela API antes da serialização — ver US04), aceita-se essa perda de
    "ordenabilidade" do campo bruto em troca de simplificar o contrato e eliminar duplicação de
    lógica de formatação entre backend e frontend.
  - Esta regra se aplica a qualquer campo de data em qualquer resposta JSON, atual ou futura,
    de qualquer endpoint da API — não apenas ao campo `data` do gasto.

## Critérios gerais de aceite do produto

- Todas as operações de escrita (criar/editar/remover meta ou gasto) validam a entrada e
  retornam mensagens de erro claras e códigos HTTP apropriados.
- O status do termômetro é sempre consistente com os dados de meta e gastos existentes no
  momento da consulta.
- A tela principal reflete meta, total gasto, lista de gastos e termômetro visual de forma
  consistente com os dados retornados pelas APIs, inclusive nos estados de erro e "sem meta".
- Toda data retornada em campo de resposta JSON de qualquer endpoint da API é apresentada
  diretamente no formato `dd/mm/aaaa` (ver regra de negócio 4); o campo de data recebido em
  payloads de requisição continua em ISO `YYYY-MM-DD`, sem alteração.
- A tela principal exibe as datas exatamente como recebidas da API (já em `dd/mm/aaaa`), sem
  realizar nenhuma conversão de formato própria.
