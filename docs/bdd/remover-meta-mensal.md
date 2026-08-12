# US08 — Remover meta de um mês/ano

Como usuário do termômetro de gastos
Quero remover a meta definida para um mês e ano que eu informar explicitamente
Para que eu possa redefinir o orçamento do zero, para qualquer mês, quando necessário

## Cenário: Remover meta existente do mês corrente com sucesso

Dado que existe uma meta cadastrada para o mês 8 e ano 2026 (mês e ano correntes) com valor "1500.00"
Quando eu envio uma requisição para remover a meta do mês 8 e ano 2026
Então o sistema remove a meta
E a resposta retorna status HTTP 204
E uma nova consulta ao status do termômetro do mês 8 e ano 2026 retorna o estado "sem_meta"

## Cenário: Remover meta de um mês anterior ao corrente

Dado que existe uma meta cadastrada para o mês 6 e ano 2026 (mês anterior ao corrente)
Quando eu envio uma requisição para remover a meta do mês 6 e ano 2026
Então o sistema remove a meta do mês 6 e ano 2026
E a resposta retorna status HTTP 204

## Cenário: Remover a meta não apaga os gastos já registrados naquele mês (limite)

Dado que existe uma meta cadastrada para o mês 8 e ano 2026 e existem 2 gastos com data no mês 8 e ano 2026
Quando eu envio uma requisição para remover a meta do mês 8 e ano 2026
Então o sistema remove apenas a meta
E os 2 gastos do mês 8 e ano 2026 permanecem cadastrados
E a listagem de gastos do mês 8 e ano 2026 continua retornando os mesmos 2 gastos

## Cenário: Rejeitar remoção de meta quando não existe meta cadastrada para o mês/ano informado

Dado que não existe meta cadastrada para o mês 9 e ano 2026
Quando eu envio uma requisição para remover a meta do mês 9 e ano 2026
Então o sistema rejeita a requisição com status HTTP 404
