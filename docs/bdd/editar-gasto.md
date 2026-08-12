# US06 — Editar gasto

Como usuário do termômetro de gastos
Quero editar um gasto já registrado
Para que eu possa corrigir erros de valor, data ou descrição

> **Nota para o dev (contrato de data — ainda não implementada, não esquecer)**: assim como em
> `POST /api/gastos` (US02) e `GET /api/gastos` (US04), o campo `data` no **payload de entrada**
> desta edição continua sendo aceito em formato ISO `YYYY-MM-DD`. Já o campo `data` na
> **resposta** (HTTP 200) desta edição deve seguir o mesmo contrato revisado: ser serializado no
> formato brasileiro `dd/mm/aaaa` (ex: `"05/08/2026"`), nunca em ISO. Ver
> `docs/backlog/escopo-termometro-gastos.md`, regra de negócio 4, para o contrato completo.

## Cenário: Editar valor e descrição de um gasto existente

Dado que existe um gasto registrado no mês corrente com valor "50.00" e descrição "Mercado"
Quando eu envio uma requisição para editar esse gasto com valor "75.00" e descrição "Mercado e farmácia"
Então o sistema atualiza o gasto com os novos valores
E a resposta retorna status HTTP 200 com os dados atualizados
E o campo `data` na resposta está no formato brasileiro `dd/mm/aaaa`, não em ISO

## Cenário: Editar gasto removendo a descrição, por ser um campo opcional (limite)

Dado que existe um gasto registrado no mês corrente com descrição "Mercado"
Quando eu envio uma requisição para editar esse gasto sem informar descrição
Então o sistema atualiza o gasto com descrição nula
E a resposta retorna status HTTP 200

## Cenário: Rejeitar edição de gasto inexistente

Dado que não existe gasto registrado com o id informado
Quando eu envio uma requisição para editar um gasto com esse id
Então o sistema rejeita a requisição com status HTTP 404

## Cenário: Rejeitar edição de gasto com valor negativo

Dado que existe um gasto registrado no mês corrente com valor "50.00"
Quando eu envio uma requisição para editar esse gasto com valor "-10.00"
Então o sistema rejeita a requisição com status HTTP 422
E o gasto permanece com valor "50.00"
