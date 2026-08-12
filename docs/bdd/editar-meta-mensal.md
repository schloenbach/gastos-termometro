# US05 — Editar meta de um mês/ano

Como usuário do termômetro de gastos
Quero editar o valor da meta de um mês e ano que eu informar explicitamente
Para que eu possa corrigir ou ajustar o orçamento planejado de qualquer mês, não só do mês
corrente

## Cenário: Editar meta existente do mês corrente com novo valor válido

Dado que existe uma meta cadastrada para o mês 8 e ano 2026 (mês e ano correntes) com valor "1500.00"
Quando eu envio uma requisição para editar a meta do mês 8 e ano 2026 com valor "1800.00"
Então o sistema atualiza a meta do mês 8 e ano 2026 para "1800.00"
E a resposta retorna status HTTP 200 com os dados atualizados

## Cenário: Editar meta de um mês anterior ao corrente

Dado que existe uma meta cadastrada para o mês 6 e ano 2026 (mês anterior ao corrente) com valor "1200.00"
Quando eu envio uma requisição para editar a meta do mês 6 e ano 2026 com valor "1000.00"
Então o sistema atualiza a meta do mês 6 e ano 2026 para "1000.00"
E a resposta retorna status HTTP 200

## Cenário: Editar meta para o menor valor positivo permitido (limite)

Dado que existe uma meta cadastrada para o mês 8 e ano 2026 com valor "1500.00"
Quando eu envio uma requisição para editar a meta do mês 8 e ano 2026 com valor "0.01"
Então o sistema atualiza a meta do mês 8 e ano 2026 para "0.01"
E a resposta retorna status HTTP 200

## Cenário: Rejeitar edição de meta com valor zero ou negativo

Dado que existe uma meta cadastrada para o mês 8 e ano 2026 com valor "1500.00"
Quando eu envio uma requisição para editar a meta do mês 8 e ano 2026 com valor "-100.00"
Então o sistema rejeita a requisição com status HTTP 422
E a meta do mês 8 e ano 2026 permanece com valor "1500.00"

## Cenário: Rejeitar edição de meta quando não existe meta cadastrada para o mês/ano informado

Dado que não existe meta cadastrada para o mês 9 e ano 2026
Quando eu envio uma requisição para editar a meta do mês 9 e ano 2026 com valor "1000.00"
Então o sistema rejeita a requisição com status HTTP 404
E nenhuma meta é criada
