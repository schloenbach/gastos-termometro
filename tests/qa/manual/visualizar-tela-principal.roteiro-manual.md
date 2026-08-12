# Roteiro de teste manual/exploratório — US09: Visualizar tela principal

**BDD fonte**: [`docs/bdd/visualizar-tela-principal.md`](../../../docs/bdd/visualizar-tela-principal.md)
**Escopo/regras de negócio**: [`docs/backlog/escopo-termometro-gastos.md`](../../../docs/backlog/escopo-termometro-gastos.md), regra 4 (formato de datas) e critérios gerais de aceite
**Código validado**: `public/index.html`, `public/app.js`, `public/style.css`, `src/server.ts`

**Por que este roteiro é manual, e não um `.test.ts`**: esta US é uma tela HTML/CSS/JS puro,
sem framework de teste de UI (ex.: Playwright, Testing Library, jsdom+browser) configurado no
projeto. Vitest + Supertest (a stack de teste deste repositório) testam APIs HTTP, não DOM
renderizado em navegador real. Ver a seção "US09" em `docs/test-plan.md` para a justificativa
completa e a classificação de risco dessa lacuna de automação.

Cada passo abaixo é numerado e referencia, entre parênteses, o cenário do BDD que cobre — use
esses números para rastrear resultado no checklist final (seção 8).

---

## 1. Setup do ambiente

1.1. Abra um terminal na raiz do projeto e rode:
```
npm run dev
```
Aguarde a mensagem `Servidor rodando em http://localhost:3000`.

1.2. Abra o navegador em `http://localhost:3000`. Deixe o DevTools aberto (F12) durante todo o
roteiro, na aba **Console** (para verificar ausência de erros — passo 7.3) e alternando para a
aba **Network** quando indicado (Cenário 3).

1.3. **Verifique o estado inicial do banco** antes de começar, para saber se já existe meta/gasto
do mês corrente (evite confundir dados pré-existentes com os que você vai criar neste roteiro):
```
curl http://localhost:3000/api/termometro
curl http://localhost:3000/api/gastos
```
Se já existir uma meta para o mês/ano corrente e você precisar de um estado limpo para os
cenários abaixo, remova-a antes de começar (anote o valor original para recriar depois, se for
um ambiente compartilhado):
```
curl -X DELETE http://localhost:3000/api/metas/<mes>/<ano>
```
(Isso não apaga gastos já existentes — se houver gastos do mês corrente que você não criou,
prefira usar um ambiente de banco limpo/local para este roteiro, em vez de remover dados de
terceiros.)

1.4. **Dados de apoio para os cálculos deste roteiro**: os valores de meta/gasto sugeridos abaixo
partem da fórmula da regra de negócio 3 do escopo:
```
% do mês decorrido = (dia atual do mês ÷ total de dias do mês) × 100   (arredondado a 1 casa)
% da meta gasta   = (total gasto ÷ valor da meta) × 100
diferença         = % da meta gasta − % do mês decorrido
verde:    diferença <= 0  e % da meta gasta < 100
amarelo:  0 < diferença <= 15  e % da meta gasta < 100
vermelho: diferença > 15  ou  % da meta gasta >= 100
```
Antes de montar os cenários de cor, descubra o "% do mês decorrido" de hoje. A forma mais simples
e sem risco (não exige mudar o relógio do sistema) é cadastrar uma meta de valor redondo (ex.:
R$ 1000) com **zero gastos** e ler o percentual direto da resposta da API:
```
curl -X POST http://localhost:3000/api/metas -H "Content-Type: application/json" -d "{\"mes\":<mes-corrente>,\"ano\":<ano-corrente>,\"valor\":1000}"
curl http://localhost:3000/api/termometro
```
O campo `percentualMesDecorrido` da resposta é o valor de referência para os cálculos dos passos
2.1–2.3 abaixo. Exemplo real, obtido nesta validação em 12/08/2026 (dia 12 de um mês de 31 dias):
`percentualMesDecorrido = 38.7`. **Se você executar este roteiro em outro dia, refaça esta
consulta e recalcule os valores de gasto dos passos 2.1–2.3 usando o percentual real do dia.**

> **Alternativa avançada (não recomendada como primeira opção)**: é possível também forçar um
> `percentualMesDecorrido` fixo alterando a data/hora do sistema operacional antes de iniciar o
> servidor, já que `src/server.ts` usa `new Date()` como `referenceDate`. Evite fazer isso em uma
> máquina compartilhada ou com outros processos rodando (pode afetar certificados, timestamps de
> outros arquivos, agendadores, etc.); se optar por essa via, restaure a data do sistema
> imediatamente ao final do teste.

1.5. Ao final de todo o roteiro (seção 9), limpe qualquer meta/gasto de teste que você criar.

---

## 2. Cenário 1 — Tela completa (meta, total, lista de gastos, termômetro), forçando as 3 cores

> Cobre: BDD "Exibir a tela completa quando há meta e gastos cadastrados no mês corrente" e
> "Data com dia e mês de um dígito é exibida com zero à esquerda".

Repita a sequência abaixo três vezes, uma por cor, ajustando apenas o valor total de gastos em
relação à meta (mantenha a meta em R$ 1000,00 para simplificar as contas; use os valores de
exemplo se estiver testando no mesmo dia usado nesta validação — dia 12 de agosto/31 dias,
`percentualMesDecorrido = 38.7` — ou recalcule com o percentual real do seu dia, conforme 1.4).

### 2.1. Forçar status VERDE

1. Se ainda não existir, cadastre a meta do mês corrente com `valor = 1000` (via `curl -X POST
   http://localhost:3000/api/metas ...` como no passo 1.4, ou pelo próprio formulário da tela se
   ela estiver no estado "sem meta" — ver Cenário 2).
2. Registre um gasto cujo total fique **abaixo ou igual** ao `percentualMesDecorrido` da meta
   (ex.: para 38.7%, um gasto de R$ 300,00, ou seja, 30% da meta):
   ```
   curl -X POST http://localhost:3000/api/gastos -H "Content-Type: application/json" -d "{\"data\":\"2026-08-01\",\"valor\":300,\"descricao\":\"Roteiro QA verde\"}"
   ```
   (troque `2026-08-01` pelo dia 1 do mês/ano corrente reais, no formato `YYYY-MM-DD`)
3. Recarregue `http://localhost:3000` no navegador (F5).
4. **Verifique visualmente**:
   - o valor da meta exibido é "R$ 1.000,00";
   - o total gasto exibido é "R$ 300,00";
   - a lista de gastos mostra 1 item, com a data no formato `01/08/2026` (dois dígitos em dia e
     mês, com zero à esquerda) — **confirme que não aparece nenhum sufixo de hora/timestamp**
     (ex.: nada de `T00:00:00.000Z` na tela);
   - o termômetro (SVG) aparece preenchido proporcionalmente a ~30% da coluna, na cor **verde**.
   - Inspecione o elemento `<svg>` (botão direito → Inspecionar) e confirme que o atributo
     `aria-label` contém o texto "status verde" e o percentual da meta gasta.

### 2.2. Forçar status AMARELO

1. Com a mesma meta de R$ 1000,00, registre gastos adicionais até o total ficar entre
   `percentualMesDecorrido + 0.1` e `percentualMesDecorrido + 15` pontos percentuais (ex.: para
   38.7%, um total de 45% = R$ 450,00 — adicione mais um gasto de R$ 150,00 ao já existente de
   R$ 300,00):
   ```
   curl -X POST http://localhost:3000/api/gastos -H "Content-Type: application/json" -d "{\"data\":\"2026-08-05\",\"valor\":150,\"descricao\":\"Roteiro QA amarelo\"}"
   ```
2. Recarregue a tela (F5).
3. **Verifique visualmente**:
   - total gasto agora é "R$ 450,00";
   - a lista de gastos mostra 2 itens, ordenados do mais recente para o mais antigo (o de
     05/08 aparece antes do de 01/08);
   - o termômetro aparece preenchido a ~45% da coluna, na cor **amarela**.

### 2.3. Forçar status VERMELHO (duas variações)

**Variação A — diferença alta, sem estourar a meta:**
1. Adicione mais um gasto para levar o total a um percentual bem acima do limite de tolerância
   (ex.: total de 70% = R$ 700,00 — adicione mais R$ 250,00 aos R$ 450,00 já existentes):
   ```
   curl -X POST http://localhost:3000/api/gastos -H "Content-Type: application/json" -d "{\"data\":\"2026-08-10\",\"valor\":250,\"descricao\":\"Roteiro QA vermelho\"}"
   ```
2. Recarregue a tela. **Verifique**: total "R$ 700,00", termômetro preenchido a ~70% da coluna,
   na cor **vermelha**.

**Variação B — meta estourada (100% ou mais), mesmo que o ritmo do mês pareça favorável:**
1. Adicione gastos suficientes para o total atingir ou superar R$ 1000,00 (ex.: mais um gasto de
   R$ 300,00, totalizando R$ 1000,00 = 100% da meta):
   ```
   curl -X POST http://localhost:3000/api/gastos -H "Content-Type: application/json" -d "{\"data\":\"2026-08-11\",\"valor\":300,\"descricao\":\"Roteiro QA vermelho 100%\"}"
   ```
2. Recarregue a tela. **Verifique**: total "R$ 1.000,00", termômetro **totalmente preenchido**
   (100% da coluna, não mais que isso mesmo que a meta seja superada — confirme visualmente que a
   coluna não "vaza" para fora do desenho do termômetro), na cor **vermelha**. Se quiser confirmar
   também o caso de meta *ultrapassada* (não só igual a 100%), adicione mais um gasto pequeno
   (ex.: R$ 50,00) e recarregue — o preenchimento visual deve continuar em 100% (não 105%), mas o
   `aria-label` do SVG (inspecionar elemento) deve mostrar o percentual real acima de 100.

---

## 3. Cenário 2 — Estado "sem meta"

> Cobre: BDD "Exibir estado de 'sem meta' quando não há meta cadastrada (limite)".

3.1. Remova a meta do mês corrente (a que foi usada no Cenário 1):
```
curl -X DELETE http://localhost:3000/api/metas/<mes-corrente>/<ano-corrente>
```

3.2. Recarregue a tela (F5). **Verifique**:
   - aparece a chamada para ação ("Você ainda não cadastrou uma meta de gastos para este mês...")
     com o formulário de cadastro de meta;
   - **não** aparece o termômetro SVG em nenhum lugar da tela;
   - **não** aparece nenhuma mensagem de erro (a seção de erro deve estar oculta) — é um estado
     informativo, não uma falha.

3.3. **Teste o formulário de cadastro de meta com valor válido**:
   1. Digite `500` no campo "Valor da meta (R$)" e clique em "Cadastrar meta".
   2. **Verifique**: a tela recarrega os dados automaticamente (sem F5 manual) e passa a exibir o
      estado de dados completos, com meta "R$ 500,00", total gasto "R$ 0,00" e o termômetro
      visível (cor esperada: verde, já que 0% da meta gasta é sempre `<= percentualMesDecorrido`).

3.4. **Teste o formulário de cadastro de meta com valor inválido (zero)** — repita a remoção da
meta do passo 3.1 primeiro, para voltar ao estado "sem meta":
   1. No campo "Valor da meta (R$)", tente digitar `0` e clique em "Cadastrar meta".
   2. **Resultado esperado (validação nativa do navegador)**: como o campo tem os atributos
      `min="0.01"` e `required`, o navegador deve **bloquear o envio do formulário antes de
      qualquer chamada à API**, exibindo seu próprio balão de validação nativo (ex.: "O valor deve
      ser maior ou igual a 0.01"). Confirme que isso acontece e que nenhuma requisição aparece na
      aba Network do DevTools para esse clique.
   3. Para testar de fato o comportamento da **aplicação** (não do navegador) diante de um valor
      inválido — ou seja, exercitar o `catch`/mensagem de erro em `cadastrarMetaMesCorrente` — é
      necessário contornar a validação nativa do HTML, já que ela impede a chamada de chegar ao
      `fetch`. Faça isso pelo DevTools:
      - Inspecione o elemento `<input id="input-valor-meta">` (aba Elements/Inspecionar).
      - Remova manualmente o atributo `min="0.01"` (clique direito no atributo → Delete, ou edite
        o HTML diretamente no painel).
      - Digite `0` no campo e clique em "Cadastrar meta" novamente.
   4. **Verifique**: agora a chamada à API é feita (visível na aba Network, `POST /api/metas`,
      retornando HTTP 422) e a tela exibe uma mensagem de erro abaixo do formulário. **Observação
      registrada no test-plan**: a mensagem exibida hoje é o texto genérico do corpo de erro da
      API (`"Dados inválidos para definir a meta."`), não o detalhe específico do campo (`"valor
      deve ser um número positivo maior que zero"`, que existe em `details[0].message` mas não é
      usado pela tela) — confirme apenas que **alguma** mensagem de erro aparece e nenhum dado
      incorreto é exibido, sem exigir o texto exato.
   5. Repita o mesmo teste com um valor negativo (ex.: `-5`, também exige remover o atributo `min`
      ou digitar o sinal antes mesmo do bloqueio nativo, dependendo do navegador) e confirme o
      mesmo comportamento de erro.
   6. Ao final, recarregue a página (F5) para restaurar o HTML original (a remoção do atributo
      `min` feita via DevTools não é persistida, então um F5 já resolve).

---

## 4. Cenário 3 — Mensagem de erro amigável quando a API falha

> Cobre: BDD "Exibir mensagem de erro amigável quando a consulta ao termômetro falha".

Este cenário simula a API fora do ar **sem** derrubar o servidor Fastify por completo (derrubar o
servidor também impediria o carregamento do próprio HTML/JS estático, o que não corresponde ao
comportamento descrito no BDD — a tela em si deve carregar e mostrar uma mensagem amigável).

4.1. Garanta que existe uma meta cadastrada para o mês corrente (para não cair no estado
"sem_meta" antes de a chamada falhar — recrie rapidamente se necessário, ver Cenário 2).

4.2. Recarregue a tela normalmente uma vez, para confirmar que ela carrega os dados com sucesso
(estado de dados completos visível).

4.3. Abra a aba **Network** do DevTools. Recarregue a página com o Network aberto e localize a
requisição `GET /api/termometro` na lista.

4.4. Clique com o botão direito sobre essa requisição → **Block request URL** (Chrome/Edge) — ou
o equivalente no seu navegador (ex.: no Firefox, use o painel de bloqueio de requisições de
rede ou a extensão de DevTools correspondente).

4.5. Recarregue a página novamente (F5), com o bloqueio ativo.

4.6. **Verifique**:
   - a tela exibe a mensagem de erro amigável ("Não foi possível carregar o status do
     termômetro. Tente novamente mais tarde.");
   - **não** aparecem o valor da meta, o total gasto, a lista de gastos nem o termômetro (nenhum
     dado parcial ou incorreto na tela — confirme que as outras seções permanecem ocultas via
     Inspecionar elemento, se necessário);
   - não há nenhuma outra mensagem de erro "crua" do navegador (ex.: uma exceção JS não tratada
     estampada na tela) — apenas a mensagem amigável definida em `public/index.html`.

4.7. Remova o bloqueio da URL (botão direito na aba Network → Remove blocking, ou no painel de
"Blocked requests" do DevTools) e recarregue a página para confirmar que ela volta ao normal.

4.8. **Repita os passos 4.3–4.7 bloqueando `GET /api/gastos` em vez de `/api/termometro`** (com o
termômetro respondendo normalmente). **Verifique** o mesmo resultado: tela de erro amigável, sem
dados parciais — confirmando que uma falha em *qualquer* uma das duas chamadas leva ao mesmo
estado de erro, e não a uma tela "pela metade" (ex.: termômetro visível mas lista de gastos
ausente sem explicação).

---

## 5. Verificação adicional — mês corrente por padrão, sem seletor de mês

> Cobre: BDD "Tela principal exibe por padrão os dados do mês corrente, sem seletor de mês".

5.1. Com a tela no estado de dados completos (Cenário 1), abra a aba **Network** do DevTools e
recarregue a página.

5.2. Localize as requisições `GET /api/termometro` e `GET /api/gastos` na lista e confirme, na
sub-aba "Headers" ou "Payload" de cada uma, que a **query string está vazia** (nenhum parâmetro
`mes`/`ano` é enviado pela tela).

5.3. Inspecione visualmente a tela e confirme que **não existe nenhum controle de UI** (dropdown,
setas de "mês anterior/próximo", campo de data, etc.) para navegar a outros meses.

---

## 6. Verificações de acessibilidade e qualidade básica

6.1. **Responsividade simples**: com a tela no estado de dados completos, redimensione a janela
do navegador (ou use o modo de emulação de dispositivo do DevTools, Ctrl+Shift+M) para uma largura
estreita (ex.: 360px, simulando um celular). **Verifique**: nenhum elemento fica cortado ou exige
rolagem horizontal; o formulário/resumo se reorganiza (quebra de linha) em vez de vazar da tela.

6.2. **Atributos de acessibilidade do SVG**: com o termômetro visível, inspecione o elemento
`<svg>` (botão direito → Inspecionar). **Verifique**: o elemento tem `role="img"` e um atributo
`aria-label` não vazio, descrevendo o status e o percentual da meta gasta (ex.: "Termômetro de
gastos, status verde, 30% da meta gasta").

6.3. **Ausência de erros no console**: durante toda a execução dos Cenários 1, 2 e 5 (fluxo
normal, sem simular falha de API), mantenha a aba **Console** do DevTools visível. **Verifique**:
nenhum erro (texto em vermelho) é logado durante o carregamento normal da tela, o cadastro de
meta ou a navegação entre os estados. (No Cenário 3/4, é esperado e aceitável que o `console`
registre o erro de rede bloqueado pelo próprio DevTools — isso não conta como falha deste
critério, pois é o próprio mecanismo de teste, não um erro real de aplicação.)

---

## 7. Limpeza final (obrigatória)

7.1. Remova qualquer meta e gasto de teste criados durante a execução deste roteiro:
```
curl -X DELETE http://localhost:3000/api/gastos/<id>      (repita para cada gasto criado)
curl -X DELETE http://localhost:3000/api/metas/<mes>/<ano>
```

7.2. Confirme que o ambiente voltou ao estado observado no passo 1.3:
```
curl http://localhost:3000/api/termometro
curl http://localhost:3000/api/gastos
```

7.3. Encerre o servidor (`Ctrl+C` no terminal onde `npm run dev` está rodando).

---

## 8. Checklist final de execução

Preencha esta tabela ao executar o roteiro (marque OK ou Falhou, com uma nota curta em caso de
falha ou observação relevante).

| # | Item verificado | Cenário BDD | OK / Falhou | Observação |
|---|---|---|---|---|
| 1 | Ambiente preparado (`npm run dev`, tela carrega em `localhost:3000`) | Setup | | |
| 2 | `percentualMesDecorrido` do dia obtido e usado para calcular os valores de gasto | Setup | | |
| 3 | Meta exibida corretamente (valor formatado em R$) | Tela completa | | |
| 4 | Total gasto exibido corretamente (valor formatado em R$) | Tela completa | | |
| 5 | Lista de gastos exibida, com datas em `dd/mm/aaaa`, sem timestamp/hora | Tela completa / borda zero à esquerda | | |
| 6 | Ordenação da lista por data mais recente primeiro | Tela completa | | |
| 7 | Termômetro SVG na cor **verde** quando esperado | Tela completa (cor) | | |
| 8 | Termômetro SVG na cor **amarela** quando esperado | Tela completa (cor) | | |
| 9 | Termômetro SVG na cor **vermelha** quando esperado (diferença alta) | Tela completa (cor) | | |
| 10 | Termômetro SVG na cor **vermelha** e preenchimento limitado a 100% quando meta é atingida/ultrapassada | Tela completa (cor) | | |
| 11 | Estado "sem meta": CTA/formulário visível, sem termômetro, sem erro | Sem meta | | |
| 12 | Cadastro de meta com valor válido pelo formulário funciona e recarrega a tela | Sem meta (formulário) | | |
| 13 | Cadastro de meta com valor `0`/negativo é bloqueado pela validação nativa do navegador | Sem meta (formulário, negação) | | |
| 14 | Cadastro de meta com valor `0`/negativo, após contornar a validação nativa, exibe mensagem de erro da aplicação | Sem meta (formulário, negação) | | |
| 15 | Falha em `GET /api/termometro`: mensagem de erro amigável, sem dados parciais | Erro de API | | |
| 16 | Falha em `GET /api/gastos`: mensagem de erro amigável, sem dados parciais | Erro de API | | |
| 17 | Requisições sem `mes`/`ano` na query string (padrão mês corrente) | Mês corrente por padrão | | |
| 18 | Nenhum controle de navegação entre meses presente na UI | Mês corrente por padrão | | |
| 19 | Tela responsiva em largura estreita (~360px), sem elementos cortados | Acessibilidade/qualidade | | |
| 20 | SVG do termômetro com `role="img"` e `aria-label` descritivo | Acessibilidade/qualidade | | |
| 21 | Nenhum erro no console durante o fluxo normal (Cenários 1, 2 e 5) | Acessibilidade/qualidade | | |
| 22 | Limpeza final realizada (dados de teste removidos, servidor encerrado) | Limpeza | | |

**Executado por**: ______________________ **Data**: ______________ **Ambiente**: ______________
