import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de REGRESSÃO da US03 — Visualizar status do termômetro de um mês/ano.
// BDD fonte: docs/bdd/visualizar-termometro.md
// Regras de negócio: docs/backlog/escopo-termometro-gastos.md, regra 3 (Cálculo
// do status do termômetro)
//
// Objetivo: revalidar, via API HTTP (Supertest), o CONTRATO DE RESPOSTA de
// GET /api/termometro nos seus três formatos possíveis — sucesso com meta,
// estado "sem_meta" e erro de validação (422) — sem repetir os asserts de
// valor/fórmula já feitos por tests/unit/visualizar-termometro.test.ts e
// tests/unit/termometro-calculo.test.ts (que cobrem os cenários literais do
// BDD). Esta suíte deve ser reexecutada sempre que:
//   - os campos retornados no formato de sucesso mudarem (ex.: remover/renomear
//     `status`, `percentualMetaGasta`, `percentualMesDecorrido`, `diferenca`,
//     `totalGasto`, `valorMeta`);
//   - o formato do estado `sem_meta` mudar (ex.: passar a incluir percentuais,
//     ou deixar de retornar HTTP 200);
//   - o formato/estrutura do corpo de erro de validação (422) mudar (campos
//     `error`, `message`, `details[].field`, `details[].message`);
//   - a US09 (tela principal) ou qualquer outro consumidor futuro depende
//     desses três contratos permanecerem estáveis.

const prisma: PrismaClient = createPrismaClient();
const REFERENCE_DATE = new Date("2026-09-15T00:00:00.000Z"); // setembro/2026 tem 30 dias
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

describe("US03 [regressão] — contrato de resposta de GET /api/termometro (formato de sucesso, com meta)", () => {
  it("BDD: 'Status verde do mês corrente' — resposta 200 contém todos os campos esperados com os tipos corretos", async () => {
    await prisma.metaMensal.create({ data: { mes: 9, ano: 2026, valor: 1000.0 } });
    await prisma.gasto.create({
      data: { data: new Date("2026-09-05T00:00:00.000Z"), valor: 400.0, descricao: null },
    });

    const response = await request(app.server).get("/api/termometro?mes=9&ano=2026");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      mes: 9,
      ano: 2026,
      status: expect.stringMatching(/^(verde|amarelo|vermelho)$/),
      percentualMetaGasta: expect.any(Number),
      percentualMesDecorrido: expect.any(Number),
      diferenca: expect.any(Number),
      totalGasto: expect.any(Number),
      valorMeta: expect.any(Number),
    });
  });
});

describe('US03 [regressão] — contrato de resposta de GET /api/termometro (estado "sem_meta")', () => {
  it("BDD: 'Estado sem meta quando não há meta cadastrada' — resposta 200 contém apenas mes/ano/status, sem nenhum campo de percentual ou valor monetário", async () => {
    await prisma.gasto.create({
      data: { data: new Date("2026-09-05T00:00:00.000Z"), valor: 100.0, descricao: null },
    });

    const response = await request(app.server).get("/api/termometro?mes=9&ano=2026");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ mes: 9, ano: 2026, status: "sem_meta" });
    // reforço explícito: nenhum campo de cálculo deve "vazar" no estado sem_meta
    expect(response.body).not.toHaveProperty("percentualMetaGasta");
    expect(response.body).not.toHaveProperty("percentualMesDecorrido");
    expect(response.body).not.toHaveProperty("diferenca");
    expect(response.body).not.toHaveProperty("totalGasto");
    expect(response.body).not.toHaveProperty("valorMeta");
  });
});

describe("US03 [regressão] — contrato de erro de validação (422)", () => {
  it("corpo de erro mantém estrutura estável: error, message e details[] com field/message, quando mes é informado sem ano", async () => {
    const response = await request(app.server).get("/api/termometro?mes=9");

    expect(response.status).toBe(422);
    expect(response.body).toEqual(
      expect.objectContaining({
        error: "validation_error",
        message: expect.any(String),
        details: expect.arrayContaining([
          expect.objectContaining({ field: expect.any(String), message: expect.any(String) }),
        ]),
      })
    );
  });

  it("corpo de erro reporta o campo 'mes' quando mes está fora do intervalo válido (1 a 12)", async () => {
    const response = await request(app.server).get("/api/termometro?mes=13&ano=2026");

    expect(response.status).toBe(422);
    expect(response.body.details).toContainEqual(
      expect.objectContaining({ field: "mes" })
    );
  });
});

describe("US03 [regressão] — regra sensível: percentuais sempre arredondados para 1 casa decimal", () => {
  it("percentualMetaGasta, percentualMesDecorrido e diferenca são todos números com no máximo 1 casa decimal", async () => {
    await prisma.metaMensal.create({ data: { mes: 9, ano: 2026, valor: 300.0 } });
    await prisma.gasto.create({
      data: { data: new Date("2026-09-05T00:00:00.000Z"), valor: 100.0, descricao: null },
    });

    const response = await request(app.server).get("/api/termometro?mes=9&ano=2026");

    expect(response.status).toBe(200);
    for (const campo of ["percentualMetaGasta", "percentualMesDecorrido", "diferenca"] as const) {
      const valor = response.body[campo];
      const casasDecimais = (String(valor).split(".")[1] ?? "").length;
      expect(casasDecimais).toBeLessThanOrEqual(1);
    }
  });
});
