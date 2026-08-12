# US01 — Definir meta de gastos de um mês/ano

Como usuário do termômetro de gastos
Quero definir a meta de gastos informando explicitamente o mês e o ano a que ela se aplica
Para que eu tenha um valor de referência para acompanhar meu orçamento em qualquer mês, não só
no mês corrente

## Cenário: Definir meta de gastos válida para o mês corrente

Dado que não existe meta cadastrada para o mês 8 e ano 2026 (mês e ano correntes)
Quando eu envio uma requisição para definir a meta do mês 8 e ano 2026 com valor "2000.00"
Então o sistema cria a meta para o mês 8 e ano 2026 com valor "2000.00"
E a resposta retorna status HTTP 201 com os dados da meta criada, incluindo mês e ano

## Cenário: Definir meta para um mês anterior ao corrente (correção retroativa)

Dado que não existe meta cadastrada para o mês 6 e ano 2026 (mês anterior ao corrente)
Quando eu envio uma requisição para definir a meta do mês 6 e ano 2026 com valor "1800.00"
Então o sistema cria a meta para o mês 6 e ano 2026 com valor "1800.00"
E a resposta retorna status HTTP 201

## Cenário: Definir meta com o menor valor positivo permitido (limite)

Dado que não existe meta cadastrada para o mês 8 e ano 2026
Quando eu envio uma requisição para definir a meta do mês 8 e ano 2026 com valor "0.01"
Então o sistema cria a meta com valor "0.01"
E a resposta retorna status HTTP 201

## Cenário: Rejeitar definição de meta com valor zero ou negativo

Dado que não existe meta cadastrada para o mês 8 e ano 2026
Quando eu envio uma requisição para definir a meta do mês 8 e ano 2026 com valor "0"
Então o sistema rejeita a requisição com status HTTP 422
E nenhuma meta é criada para o mês 8 e ano 2026

## Cenário: Rejeitar definição de meta com mês fora do intervalo válido (1 a 12)

Dado que estou definindo uma meta
Quando eu envio uma requisição para definir a meta do mês 13 e ano 2026 com valor "1000.00"
Então o sistema rejeita a requisição com status HTTP 422
E nenhuma meta é criada

## Cenário: Rejeitar definição de meta quando já existe uma meta para o mesmo mês/ano

Dado que já existe uma meta cadastrada para o mês 8 e ano 2026 com valor "1500.00"
Quando eu envio uma requisição para definir uma nova meta para o mês 8 e ano 2026 com valor "2500.00"
Então o sistema rejeita a requisição com status HTTP 409
E a meta existente para o mês 8 e ano 2026 permanece com valor "1500.00"
