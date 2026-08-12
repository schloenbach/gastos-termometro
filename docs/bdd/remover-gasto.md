# US07 — Remover gasto

Como usuário do termômetro de gastos
Quero remover um gasto registrado incorretamente
Para que meu total gasto e o termômetro reflitam a realidade

## Cenário: Remover gasto existente com sucesso

Dado que existem 2 gastos registrados no mês corrente
Quando eu envio uma requisição para remover um desses gastos
Então o sistema remove o gasto informado
E a resposta retorna status HTTP 204
E o total gasto do mês corrente passa a considerar apenas o gasto remanescente

## Cenário: Remover o único gasto cadastrado no mês corrente (limite)

Dado que existe apenas 1 gasto registrado no mês corrente
Quando eu envio uma requisição para remover esse gasto
Então o sistema remove o gasto
E a resposta retorna status HTTP 204
E o total gasto do mês corrente passa a ser "0.00"

## Cenário: Rejeitar remoção de gasto inexistente

Dado que não existe gasto registrado com o id informado
Quando eu envio uma requisição para remover um gasto com esse id
Então o sistema rejeita a requisição com status HTTP 404
E nenhum gasto existente é alterado
