import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte EXPLORATÓRIA/LIMITE da US03 — Visualizar status do termômetro de um
// mês/ano.
// BDD fonte: docs/bdd/visualizar-termometro.md
// Regras de negócio: docs/backlog/escopo-termometro-gastos.md, regra 3
//
// Cada teste documenta a HIPÓTESE testada e o resultado observado, indo além
// dos exemplos literais do BDD para explorar combinações de valores da
// fórmula do termômetro (o núcleo de valor do produto) e comportamentos de
// borda da query string não cobertos pelo dev.

const prisma: PrismaClient = createPrismaClient();

beforeEach(async () => {
  await prisma.gasto.deleteMany();
  await prisma.metaMensal.deleteMany();
});

afterAll(async () => {
  await prisma.gasto.deleteMany();
  await prisma.metaMensal.deleteMany();
  await prisma.$disconnect();
});

describe("US03 [exploratório] — status vermelho por meta 100% consumida, via o caminho de 'mês passado encerrado' (não o de 'último dia do mês corrente')", () => {
  // O teste do dev para este cenário do BDD (docs/bdd/visualizar-termometro.md,
  // "Status vermelho quando a meta já foi 100% consumida") usa uma
  // referenceDate igual ao ÚLTIMO DIA do próprio mês de referência (31/08),
  // ou seja, exercita o branch `chaveReferencia === chaveCorrente` de
  // calcularPercentualMesDecorrido (mês corrente, dia = total de dias).
  // HIPÓTESE: o mesmo resultado de negócio (100% do mês decorrido, diferença
  // = 0, status vermelho por causa da condição "percentualMetaGasta >= 100")
  // também deve valer quando o percentual de 100% do mês decorrido vem do
  // OUTRO branch da fórmula — um mês/ano de referência ANTERIOR ao corrente
  // (mês já encerrado), que é um caminho de código matematicamente distinto
  // (`chaveReferencia < chaveCorrente`) para chegar ao mesmo "100% decorrido".
  // Isso também evidencia, por análise da fórmula, que `diferença <= 0` só
  // pode coexistir com `percentualMetaGasta >= 100` no ponto exato em que
  // `percentualMetaGasta === percentualMesDecorrido === 100` (já que o
  // percentual do mês decorrido nunca ultrapassa 100) — não há como esse
  // caso ocorrer com "ritmo aparentemente favorável" (diferença bem
  // negativa) e meta estourada ao mesmo tempo.
  const app = buildServer(prisma, () => new Date("2026-08-12T00:00:00.000Z")); // mês corrente = 8/2026

  beforeAll(async () => {
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it("resultado observado: mês 6/2026 (anterior ao corrente 8/2026), com gasto = meta exatamente, também retorna vermelho com diferença 0.0", async () => {
    await prisma.metaMensal.create({ data: { mes: 6, ano: 2026, valor: 500.0 } });
    await prisma.gasto.create({
      data: { data: new Date("2026-06-15T00:00:00.000Z"), valor: 500.0, descricao: null },
    });

    const response = await request(app.server).get("/api/termometro?mes=6&ano=2026");

    expect(response.status).toBe(200);
    expect(response.body.percentualMetaGasta).toBe(100.0);
    expect(response.body.percentualMesDecorrido).toBe(100.0);
    expect(response.body.diferenca).toBe(0.0);
    expect(response.body.status).toBe("vermelho");
  });
});

describe("US03 [exploratório] — arredondamento de percentual com dízima periódica (1/3)", () => {
  // HIPÓTESE: gasto = 100 sobre meta = 300 produz uma razão de 33.333...%
  // (dízima periódica em ponto flutuante). A regra de negócio (escopo,
  // regra 3) exige arredondamento para 1 casa decimal; espera-se
  // `percentualMetaGasta === 33.3`, sem vazamento de erro de ponto
  // flutuante (ex.: 33.300000000000004) no valor retornado pela API.
  const app = buildServer(prisma, () => new Date("2026-08-12T00:00:00.000Z"));

  beforeAll(async () => {
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it("resultado observado: percentualMetaGasta é exatamente 33.3, sem resíduo de ponto flutuante", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 300.0 } });
    await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 100.0, descricao: null },
    });

    const response = await request(app.server).get("/api/termometro?mes=8&ano=2026");

    expect(response.status).toBe(200);
    expect(response.body.percentualMetaGasta).toBe(33.3);
  });
});

describe("US03 [exploratório] — múltiplos gastos no mesmo mês compõem o total usado no cálculo", () => {
  // HIPÓTESE: o total gasto considerado pelo termômetro (escopo, regra 3:
  // "soma dos valores dos gastos cuja data pertence ao mês/ano de
  // referência") deve somar TODOS os gastos daquele mês, não apenas o mais
  // recente nem um único registro — os testes do dev sempre usam um único
  // gasto por cenário, então este comportamento de agregação não está
  // coberto literalmente por eles.
  const app = buildServer(prisma, () => new Date("2026-08-12T00:00:00.000Z"));

  beforeAll(async () => {
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it("resultado observado: 3 gastos (100.00 + 200.00 + 50.50) somam totalGasto = 350.5 e percentualMetaGasta = 35.1, sobre meta de 1000", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1000.0 } });
    await prisma.gasto.createMany({
      data: [
        { data: new Date("2026-08-01T00:00:00.000Z"), valor: 100.0, descricao: "a" },
        { data: new Date("2026-08-10T00:00:00.000Z"), valor: 200.0, descricao: "b" },
        { data: new Date("2026-08-20T00:00:00.000Z"), valor: 50.5, descricao: "c" },
      ],
    });

    const response = await request(app.server).get("/api/termometro?mes=8&ano=2026");

    expect(response.status).toBe(200);
    expect(response.body.totalGasto).toBe(350.5);
    expect(response.body.percentualMetaGasta).toBe(35.1);
  });
});

describe("US03 [exploratório] — mes e ano enviados como string vazia explícita ('') na query", () => {
  // HIPÓTESE: `resolveTermometroReferencia` considera um parâmetro "não
  // informado" quando ele é `undefined`, `null` OU uma string vazia (`""`)
  // — não apenas ausente da query string. Logo, uma requisição HTTP real com
  // `?mes=&ano=` (parâmetros presentes na URL, mas com valor vazio — algo
  // que pode acontecer com um formulário HTML mal preenchido) deveria ser
  // tratada como "nenhum informado" e cair no padrão de mês/ano corrente,
  // em vez de ser rejeitada como "faltando" ou como "inválido".
  const referenceDate = new Date("2026-08-12T00:00:00.000Z");
  const app = buildServer(prisma, () => referenceDate);

  beforeAll(async () => {
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it("resultado observado: '?mes=&ano=' é tratado como omitido e assume o mês/ano corrente (8/2026), não é rejeitado com 422", async () => {
    const response = await request(app.server).get("/api/termometro?mes=&ano=");

    expect(response.status).toBe(200);
    expect(response.body.mes).toBe(8);
    expect(response.body.ano).toBe(2026);
  });
});
