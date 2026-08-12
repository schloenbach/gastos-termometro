import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de NEGAÇÃO/ERRO da US03 — Visualizar status do termômetro de um mês/ano.
// BDD fonte: docs/bdd/visualizar-termometro.md
//
// O BDD não nomeia nenhum cenário de erro literal para esta US (o único
// "cenário de risco" descrito é o estado de negócio "sem_meta", que NÃO é um
// erro HTTP). Os testes do dev (tests/unit/termometro-calculo.test.ts e
// tests/unit/visualizar-termometro.test.ts) já cobrem: mes/ano informados
// como string numérica, mes/ano informado sem o outro, mes fora de 1-12 e ano
// não-inteiro ("abc"). Esta suíte complementa com entradas inválidas
// derivadas das regras de validação em src/domain/termometro.ts
// (`resolveTermometroReferencia`) não exercitadas literalmente pelo dev.
//
// IMPORTANTE (decisão de produto já validada, não é bug — ver
// docs/backlog/escopo-termometro-gastos.md e instrução explícita do time):
// a validação de faixa numérica de `ano` (ex.: 2000 a ano atual + 5) foi
// deliberadamente REMOVIDA. Qualquer `ano` inteiro é aceito, incluindo
// valores negativos ou absurdamente grandes. Somente a ESTRUTURA de `ano`
// (deve ser um número inteiro) é validada. Os testes abaixo que envolvem
// `ano` fora de qualquer faixa razoável documentam esse comportamento como
// aceito (200), não como defeito.

const prisma: PrismaClient = createPrismaClient();
const REFERENCE_DATE = new Date("2026-08-12T00:00:00.000Z");
const app = buildServer(prisma, () => REFERENCE_DATE);

beforeAll(async () => {
  await app.ready();
});

beforeEach(async () => {
  await prisma.gasto.deleteMany();
  await prisma.metaMensal.deleteMany();
});

afterAll(async () => {
  await prisma.gasto.deleteMany();
  await prisma.metaMensal.deleteMany();
  await prisma.$disconnect();
  await app.close();
});

describe("US03 [negação] — mes/ano com formato estruturalmente inválido", () => {
  it("mes como string não numérica ('abc') com ano válido é rejeitado com 422, campo 'mes'", async () => {
    const response = await request(app.server).get("/api/termometro?mes=abc&ano=2026");
    expect(response.status).toBe(422);
    expect(response.body.details).toContainEqual(expect.objectContaining({ field: "mes" }));
  });

  it("ano como string não numérica ('xyz') com mes válido é rejeitado com 422, campo 'ano'", async () => {
    const response = await request(app.server).get("/api/termometro?mes=8&ano=xyz");
    expect(response.status).toBe(422);
    expect(response.body.details).toContainEqual(expect.objectContaining({ field: "ano" }));
  });

  it("mes decimal/fracionário ('8.5') é rejeitado com 422, campo 'mes' — a validação exige inteiro, não apenas número", async () => {
    const response = await request(app.server).get("/api/termometro?mes=8.5&ano=2026");
    expect(response.status).toBe(422);
    expect(response.body.details).toContainEqual(expect.objectContaining({ field: "mes" }));
  });

  it("ano decimal/fracionário ('2026.5') é rejeitado com 422, campo 'ano' — falha estrutural (não é inteiro), independente de faixa", async () => {
    const response = await request(app.server).get("/api/termometro?mes=8&ano=2026.5");
    expect(response.status).toBe(422);
    expect(response.body.details).toContainEqual(expect.objectContaining({ field: "ano" }));
  });
});

describe("US03 [negação] — mes/ano informados isoladamente (nível API, complementando o teste unitário do dev)", () => {
  it("ano informado sem mes é rejeitado com 422, campo 'mes' (via query string HTTP real)", async () => {
    const response = await request(app.server).get("/api/termometro?ano=2026");
    expect(response.status).toBe(422);
    expect(response.body.details).toContainEqual(expect.objectContaining({ field: "mes" }));
  });
});

describe("US03 [negação] — mes fora do intervalo válido (1 a 12), incluindo a borda inferior", () => {
  it("mes = 0 (abaixo do mínimo válido) é rejeitado com 422, campo 'mes' — complementa o teste do dev, que só cobre a borda superior (13)", async () => {
    const response = await request(app.server).get("/api/termometro?mes=0&ano=2026");
    expect(response.status).toBe(422);
    expect(response.body.details).toContainEqual(expect.objectContaining({ field: "mes" }));
  });

  it("mes negativo (-1) é rejeitado com 422, campo 'mes'", async () => {
    const response = await request(app.server).get("/api/termometro?mes=-1&ano=2026");
    expect(response.status).toBe(422);
    expect(response.body.details).toContainEqual(expect.objectContaining({ field: "mes" }));
  });

  it("mes absurdamente fora de qualquer faixa (999999999) é rejeitado com 422, campo 'mes'", async () => {
    const response = await request(app.server).get("/api/termometro?mes=999999999&ano=2026");
    expect(response.status).toBe(422);
    expect(response.body.details).toContainEqual(expect.objectContaining({ field: "mes" }));
  });
});

describe("US03 [negação] — ano negativo/absurdo: comportamento documentado por decisão de produto (NÃO é bug)", () => {
  it("ano negativo (-2026) com mes válido NÃO é rejeitado (200) — decisão de produto: validação de faixa de ano foi deliberadamente removida", async () => {
    const response = await request(app.server).get("/api/termometro?mes=5&ano=-2026");
    expect(response.status).toBe(200);
    // sem meta cadastrada para esse ano/mes, o estado de negócio esperado é sem_meta
    expect(response.body.status).toBe("sem_meta");
  });

  it("ano absurdamente grande (99999999999) com mes válido NÃO é rejeitado (200) — mesma decisão de produto", async () => {
    const response = await request(app.server).get("/api/termometro?mes=5&ano=99999999999");
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("sem_meta");
  });
});
