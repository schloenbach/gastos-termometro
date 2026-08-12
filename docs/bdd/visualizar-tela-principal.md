# US09 — Visualizar tela principal (meta, total gasto, lista de gastos e termômetro)

Como usuário do termômetro de gastos
Quero ver em uma única tela minha meta, meu total gasto, a lista de gastos e um termômetro
visual colorido
Para que eu tenha uma visão completa e imediata da minha situação financeira do mês

> **Nota para o dev (contrato de data — revisado)**: a API de listagem de gastos
> (`GET /api/gastos`, US04) já retorna o campo `data` de cada gasto **formatado no padrão
> brasileiro `dd/mm/aaaa`** (ex: `"05/08/2026"`). A tela principal **não realiza nenhuma
> conversão de formato de data** — ela apenas exibe o valor de `data` exatamente como recebido
> na resposta da API. Não implementar nenhuma lógica de parsing/formatação de data no
> frontend para esta US. Ver `docs/backlog/escopo-termometro-gastos.md`, regra de negócio 4.

## Cenário: Exibir a tela completa quando há meta e gastos cadastrados no mês corrente

Dado que existe uma meta cadastrada para o mês corrente e existem gastos registrados no mês corrente, um deles com data "05/08/2026" (formato brasileiro já retornado pela API)
E o status do termômetro calculado é "verde"
Quando eu acesso a tela principal do aplicativo
Então a tela exibe o valor da meta do mês corrente
E a tela exibe o total gasto no mês corrente
E a tela exibe a lista de gastos do mês corrente, com a data de cada gasto exibida exatamente como recebida da API, já no padrão brasileiro "dd/mm/aaaa" (ex: o gasto com data "05/08/2026" é exibido como "05/08/2026", sem nenhuma conversão feita pela tela)
E a tela exibe o termômetro visual (SVG) na cor correspondente ao status "verde"

## Cenário: Exibir estado de "sem meta" quando não há meta cadastrada (limite)

Dado que não existe meta cadastrada para o mês e ano correntes
Quando eu acesso a tela principal do aplicativo
Então a tela exibe uma chamada para ação convidando o usuário a cadastrar uma meta
E a tela não exibe o termômetro colorido, por não haver status calculável
E a tela não exibe erro, apenas o estado informativo de ausência de meta

## Cenário: Exibir mensagem de erro amigável quando a consulta ao termômetro falha

Dado que a API de status do termômetro está indisponível ou retorna erro
Quando eu acesso a tela principal do aplicativo
Então a tela exibe uma mensagem de erro amigável informando que não foi possível carregar o status
E a tela não exibe dados de meta, total gasto ou termômetro incompletos ou incorretos

## Cenário: Data com dia e mês de um dígito é exibida com zero à esquerda, exatamente como a API entrega (borda de formatação)

Dado que existe um gasto registrado no mês corrente com data "01/08/2026" (formato brasileiro, com zero à esquerda, já retornado pela API)
Quando eu acesso a tela principal do aplicativo
Então a tela exibe a data desse gasto exatamente como "01/08/2026", sem nenhuma manipulação de zero à esquerda ou de formato feita pela própria tela
E a formatação de zero à esquerda em dia e mês é de responsabilidade da API (US02/US04), não da tela

## Cenário: Tela principal exibe por padrão os dados do mês corrente, sem seletor de mês

Dado que existem meta e gastos cadastrados tanto para o mês corrente quanto para um mês anterior
Quando eu acesso a tela principal do aplicativo, sem informar nenhum mês/ano
Então a tela chama as APIs de meta, gastos e termômetro sem informar `mes`/`ano`, usando o
padrão de mês/ano corrente definido por essas APIs
E a tela exibe meta, total gasto, lista de gastos e termômetro referentes apenas ao mês corrente
E a tela não oferece controles de navegação para visualizar outros meses nesta versão
