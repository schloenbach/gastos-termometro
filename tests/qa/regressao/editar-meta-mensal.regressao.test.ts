import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de REGRESSÃO da US05 — Editar meta de um mês/ano.
// BDD fonte: docs/bdd/editar-meta-mensal.md
// Regras de negócio: docs/backlog/escopo-termometro-gastos.md, regra 1 (Meta mensal)
//
// Objetivo: revalidar, via API HTTP (Supertest), o CONTRATO DE RESPOSTA de
// PUT /api/metas/:mes/:ano (sucesso e erro) e a INTEGRAÇÃO PONTA A PONTA com
// o termômetro (US03) — editar o valor da meta deve refletir imediatamente no
// próximo cálculo do status, já que o termômetro nunca armazena valores
// derivados. Não repete os asserts já feitos por
// tests/unit/editar-meta-mensal.test.ts (que cobre os 5 cenários literais do
// BDD). Esta suíte deve ser reexecutada sempre que:
//   - os campos retornados pelo objeto MetaMensal mudarem;
//   - o formato do corpo de erro (404/422) mudar;
//   - a fórmula do termômetro (US03) deixar de recalcular em tempo real a
//     partir do valor de meta vigente.

const prisma: PrismaClient = createPrismaClient();
const referenceDate = new Date("2026-08-12T00:00:00.000Z");
const app = buildServer(prisma, () => referenceDate);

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

describe("US05 [regressão] — contrato de resposta de PUT /api/metas/:mes/:ano", () => {
  it("BDD: 'Editar meta existente do mês corrente com novo valor válido' — resposta 200 contém id, mes, ano, valor e createdAt", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server).put("/api/metas/8/2026").send({ valor: 1800.0 });

    expect(response.status).toBe(200);
    expect(response.body).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        mes: 8,
        ano: 2026,
        valor: 1800.0,
        createdAt: expect.any(String),
      })
    );
  });

  it("BDD: 'Rejeitar edição de meta quando não existe meta cadastrada' — corpo de erro 404 tem código estável", async () => {
    const response = await request(app.server).put("/api/metas/9/2026").send({ valor: 1000.0 });

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ error: "meta_nao_encontrada" });
  });

  it("corpo de erro de validação (422) mantém estrutura estável: error, message e details[] com field/message", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server).put("/api/metas/8/2026").send({ valor: -100.0 });

    expect(response.status).toBe(422);
    expect(response.body).toEqual(
      expect.objectContaining({
        error: "validation_error",
        message: expect.any(String),
        details: expect.arrayContaining([
          expect.objectContaining({ field: "valor", message: expect.any(String) }),
        ]),
      })
    );
  });
});

describe("US05 [regressão] — integração ponta a ponta: editar meta reflete imediatamente no termômetro (US03)", () => {
  it("editar o valor da meta de 1500 para 3000 muda o percentualMetaGasta e o valorMeta retornados por GET /api/termometro, sem nenhuma ação adicional", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });
    await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 300.0 },
    });

    const antes = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    expect(antes.body.valorMeta).toBe(1500.0);
    expect(antes.body.percentualMetaGasta).toBe(20.0);

    const edicao = await request(app.server).put("/api/metas/8/2026").send({ valor: 3000.0 });
    expect(edicao.status).toBe(200);

    const depois = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    expect(depois.status).toBe(200);
    expect(depois.body.valorMeta).toBe(3000.0);
    expect(depois.body.percentualMetaGasta).toBe(10.0);
  });
});
