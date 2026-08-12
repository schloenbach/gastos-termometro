# US02 — Registrar gasto

Como usuário do termômetro de gastos
Quero registrar um gasto com data, valor e descrição opcional — inclusive com data de um mês
anterior ao corrente (lançamento retroativo)
Para que meus gastos sejam considerados no cálculo do termômetro do mês a que a data do gasto
pertence, mesmo que eu registre com atraso

> **Nota para o dev (contrato de data — revisado)**: o campo `data` no **payload de entrada**
> desta requisição continua sendo aceito exclusivamente em formato ISO `YYYY-MM-DD` (isso não
> muda). Porém, o campo `data` na **resposta** (HTTP 201) deve ser serializado no formato
> brasileiro `dd/mm/aaaa`, e não mais em ISO — nem como `YYYY-MM-DD`, nem como timestamp ISO
> completo (`YYYY-MM-DDTHH:mm:ss.sssZ`). Ver `docs/backlog/escopo-termometro-gastos.md`, regra
> de negócio 4, para o contrato completo.

## Cenário: Registrar gasto válido com descrição

Dado que estou registrando um novo gasto
Quando eu envio um gasto com data de hoje, valor "150.50" e descrição "Supermercado"
Então o sistema cria o gasto com sucesso
E a resposta retorna status HTTP 201 com os dados do gasto criado, incluindo a descrição "Supermercado"
E o campo `data` na resposta está no formato brasileiro `dd/mm/aaaa`, não em ISO

## Cenário: Registrar gasto sem descrição, por ser um campo opcional

Dado que estou registrando um novo gasto
Quando eu envio um gasto com data de hoje e valor "50.00", sem informar descrição
Então o sistema cria o gasto com descrição nula
E a resposta retorna status HTTP 201

## Cenário: Resposta converte a data de entrada em ISO para o formato brasileiro na saída

Dado que estou registrando um novo gasto
Quando eu envio um gasto com data de entrada "2026-08-05" (formato ISO) e valor "60.00"
Então o sistema cria o gasto com sucesso
E a resposta retorna status HTTP 201 com o campo `data` igual a "05/08/2026", e não
"2026-08-05" nem "2026-08-05T00:00:00.000Z"

## Cenário: Data com dia e mês de um dígito é retornada com zero à esquerda na resposta (borda de formatação)

Dado que estou registrando um novo gasto
Quando eu envio um gasto com data de entrada "2026-01-05" (formato ISO) e valor "15.00"
Então o sistema cria o gasto com sucesso
E a resposta retorna status HTTP 201 com o campo `data` igual a "05/01/2026", com dia e mês
preenchidos com zero à esquerda quando necessário, nunca como "5/1/2026"

## Cenário: Registrar gasto com data igual à data atual do servidor (limite)

Dado que estou registrando um novo gasto
Quando eu envio um gasto com data igual à data atual do servidor e valor "10.00"
Então o sistema aceita o gasto normalmente
E a resposta retorna status HTTP 201

## Cenário: Registrar gasto retroativo com data de um mês anterior ao corrente

Dado que estou registrando um novo gasto e o mês/ano corrente é mês 8, ano 2026
Quando eu envio um gasto com data "15/06/2026" (mês anterior ao corrente) e valor "80.00"
Então o sistema aceita o gasto normalmente, sem exigir que a data pertença ao mês corrente
E a resposta retorna status HTTP 201
E esse gasto passa a contar no total e no termômetro do mês 6 e ano 2026 (mês da sua data), e
não do mês 8 e ano 2026 (mês corrente da requisição)

## Cenário: Registrar gasto com descrição enviada como string vazia

Dado que estou registrando um novo gasto
Quando eu envio um gasto com data de hoje, valor "40.00" e descrição igual a "" (string vazia)
Então o sistema cria o gasto normalizando a descrição para nula, tratando-a como se o campo
tivesse sido omitido
E a resposta retorna status HTTP 201 com o campo `descricao` igual a `null`

## Cenário: Registrar gasto com descrição no limite máximo de 200 caracteres

Dado que estou registrando um novo gasto
Quando eu envio um gasto com data de hoje, valor "30.00" e descrição com exatamente 200 caracteres
Então o sistema aceita o gasto normalmente
E a resposta retorna status HTTP 201

## Cenário: Rejeitar gasto com valor zero ou negativo

Dado que estou registrando um novo gasto
Quando eu envio um gasto com data de hoje e valor "-5.00"
Então o sistema rejeita a requisição com status HTTP 422
E nenhum gasto é criado

## Cenário: Rejeitar gasto com data futura, mesmo com o lançamento retroativo entre meses permitido

Dado que estou registrando um novo gasto
Quando eu envio um gasto com data um dia após a data atual do servidor e valor "20.00"
Então o sistema rejeita a requisição com status HTTP 422
E nenhum gasto é criado
E essa rejeição vale tanto para uma data futura dentro do mês corrente quanto para uma data
futura em um mês seguinte ao corrente

## Cenário: Rejeitar gasto com descrição acima do limite de 200 caracteres

Dado que estou registrando um novo gasto
Quando eu envio um gasto com data de hoje, valor "30.00" e descrição com 201 caracteres
Então o sistema rejeita a requisição com status HTTP 422
E nenhum gasto é criado
