# US03 — Visualizar status do termômetro de um mês/ano

Como usuário do termômetro de gastos
Quero visualizar o status do termômetro (verde, amarelo, vermelho ou sem meta) de um mês e ano
informados, com padrão para o mês corrente quando não informo nada
Para que eu saiba se meu ritmo de gastos está dentro do esperado para o momento daquele mês,
inclusive de meses passados em que lancei gastos retroativamente

Fórmulas de referência (ver detalhes em `docs/backlog/escopo-termometro-gastos.md`, regra 3):
- `% da meta gasta` = (total gasto no mês/ano de referência ÷ valor da meta do mês/ano de
  referência) × 100
- `% do mês decorrido`:
  - mês/ano de referência = mês/ano corrente → (dia atual do mês ÷ total de dias do mês) × 100
  - mês/ano de referência anterior ao corrente (já encerrado) → 100%
  - mês/ano de referência posterior ao corrente (futuro) → 0%
- `diferença` = `% da meta gasta` − `% do mês decorrido`
- Verde: `diferença <= 0` e `% da meta gasta < 100`
- Amarelo: `0 < diferença <= 15` e `% da meta gasta < 100`
- Vermelho: `diferença > 15` ou `% da meta gasta >= 100`

## Cenário: Status verde do mês corrente, consultado sem informar mês/ano (padrão)

Dado que, para fins deste cenário, o mês/ano corrente do sistema é mês 9 (setembro) e ano 2026,
  mês que tem 30 dias no calendário
E a meta do mês 9 e ano 2026 (mês e ano correntes) é "1000.00"
E hoje é o dia 15 desse mês (50% do mês decorrido, pois dia 15 de 30 dias)
E o total gasto no mês corrente é "400.00" (40% da meta)
Quando eu consulto o status do termômetro sem informar mês/ano
Então o sistema assume o mês 9 e ano 2026 como referência e retorna status "verde"
E a resposta contém "% da meta gasta" igual a "40.0"
E a resposta contém "% do mês decorrido" igual a "50.0"

## Cenário: Status amarelo no limite exato de tolerância (borda), informando mês/ano explicitamente

Dado que, para fins deste cenário, o mês/ano corrente do sistema é mês 9 (setembro) e ano 2026,
  mês que tem 30 dias no calendário
E a meta do mês 9 e ano 2026 é "1000.00"
E hoje é o dia 15 desse mês (50% do mês decorrido, pois dia 15 de 30 dias)
E o total gasto no mês 9 e ano 2026 é "650.00" (65% da meta, diferença de exatamente 15 pontos percentuais)
Quando eu consulto o status do termômetro informando mês 9 e ano 2026
Então o sistema retorna status "amarelo"

## Cenário: Status vermelho quando a meta já foi 100% consumida, mesmo com o ritmo aparentemente favorável

Dado que a meta do mês 8 e ano 2026 é "1000.00"
E hoje é o último dia do mês 8 de 2026 (100% do mês decorrido)
E o total gasto no mês 8 e ano 2026 é "1000.00" (100% da meta, diferença igual a 0)
Quando eu consulto o status do termômetro do mês 8 e ano 2026
Então o sistema retorna status "vermelho"
E a resposta contém "% da meta gasta" igual a "100.0"

## Cenário: Gasto lançado retroativamente em um mês anterior conta no termômetro daquele mês, não do mês corrente

Dado que o mês/ano corrente é mês 8, ano 2026
E existe meta cadastrada para o mês 6 e ano 2026 (mês anterior ao corrente) com valor "500.00"
E não há nenhum gasto registrado no mês 6 e ano 2026
Quando eu registro um gasto retroativo com data "20/06/2026" e valor "300.00"
E em seguida consulto o status do termômetro informando mês 6 e ano 2026
Então o sistema retorna "% da meta gasta" igual a "60.0" para o mês 6 e ano 2026
E o "% do mês decorrido" do mês 6 e ano 2026 é "100.0", por ser um mês já encerrado
E esse gasto não é considerado na consulta do termômetro do mês 8 e ano 2026 (mês corrente)

## Cenário: Estado "sem meta" quando não há meta cadastrada para o mês/ano consultado

Dado que não existe meta cadastrada para o mês 8 e ano 2026
E existem gastos registrados com data no mês 8 e ano 2026
Quando eu consulto o status do termômetro do mês 8 e ano 2026
Então o sistema retorna o estado "sem_meta"
E a resposta não contém cálculo de percentuais
E a resposta não é tratada como erro HTTP (status HTTP 200)

## Changelog

- **2026-08-12**: corrigida inconsistência factual identificada pelo dev durante a
  implementação da US03. Os cenários "Status verde do mês corrente, consultado sem informar
  mês/ano (padrão)" e "Status amarelo no limite exato de tolerância (borda)..." citavam "o mês
  8 (agosto)... tem 30 dias", o que está incorreto: agosto tem 31 dias no calendário real. A
  regra de negócio (escopo, regra 3) exige que `% do mês decorrido` use sempre o total real de
  dias do mês de referência, então o dado de exemplo não podia contradizer o calendário. Os
  dois cenários foram ajustados para usar mês 9 (setembro/2026), que de fato tem 30 dias,
  mantendo os mesmos percentuais e valores já descritos (dia 15 de 30 dias = 50% do mês
  decorrido; demais números do cenário inalterados). A regra de negócio e a lógica de cálculo
  **não** foram alteradas — apenas o dado de exemplo ilustrativo usado no texto do BDD.
