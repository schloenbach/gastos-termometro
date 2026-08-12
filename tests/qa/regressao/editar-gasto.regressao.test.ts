import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de REGRESSÃO da US06 — Editar gasto.
// BDD fonte: docs/bdd/editar-gasto.md
// Regras de negócio: docs/backlog/escopo-termometro-gastos.md, regra 2 (Gastos) e
// regra 4 (formato de data nas respostas)
//
// Objetivo: revalidar, via API HTTP (Supertest), o CONTRATO DE RESPOSTA de
// PUT /api/gastos/:id (sucesso e erro) e a INTEGRAÇÃO PONTA A PONTA com a
// listagem (US04) e o termômetro (US03) — editar um gasto deve refletir
// imediatamente no total e no status recalculado, sem deixar dados
// "fantasmas" da versão anterior do gasto. Não repete os asserts já feitos
// por tests/unit/editar-gasto.test.ts (que cobre os 4 cenários literais do
// BDD).
//
// Esta suíte deve ser reexecutada sempre que:
//   - os campos retornados pelo objeto Gasto mudarem;
//   - o formato do corpo de erro (404/422) mudar;
//   - a semântica de "REPLACE completo" (data e valor obrigatórios em toda
//     edição, só descricao é opcional) mudar para um PATCH parcial;
//   - a listagem (US04) ou o termômetro (US03) deixarem de refletir em tempo
//     real o estado atual do gasto após a edição.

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

describe("US06 [regressão] — contrato de resposta de PUT /api/gastos/:id", () => {
  it("BDD: 'Editar valor e descrição de um gasto existente' — resposta 200 contém id, data (dd/mm/aaaa), valor, descricao e createdAt", async () => {
    const existing = await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 50.0, descricao: "Mercado" },
    });

    const response = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: "2026-08-05", valor: 75.0, descricao: "Mercado e farmácia" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual(
      expect.objectContaining({
        id: existing.id,
        data: "05/08/2026",
        valor: 75.0,
        descricao: "Mercado e farmácia",
        createdAt: expect.any(String),
      })
    );
  });

  it("BDD: 'Rejeitar edição de gasto inexistente' — corpo de erro 404 tem código estável", async () => {
    const response = await request(app.server)
      .put("/api/gastos/999999")
      .send({ data: "2026-08-05", valor: 10.0 });

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ error: "gasto_nao_encontrado" });
  });

  it("corpo de erro de validação (422) mantém estrutura estável: error, message e details[] com field/message", async () => {
    const existing = await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 50.0 },
    });

    const response = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: "2026-08-05", valor: -10.0 });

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

describe("US06 [regressão] — integração ponta a ponta: editar gasto reflete na listagem (US04) e no termômetro (US03)", () => {
  it("editar o valor de um gasto de 100 para 400 atualiza imediatamente o total retornado por GET /api/gastos e o totalGasto/percentualMetaGasta de GET /api/termometro, sem duplicar nem deixar registro fantasma", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1000.0 } });
    const existing = await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 100.0 },
    });

    const edicao = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: "2026-08-05", valor: 400.0 });
    expect(edicao.status).toBe(200);

    const listagem = await request(app.server).get("/api/gastos?mes=8&ano=2026");
    expect(listagem.body.gastos).toHaveLength(1);
    expect(listagem.body.gastos[0].valor).toBe(400.0);

    const termometro = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    expect(termometro.body.totalGasto).toBe(400.0);
    expect(termometro.body.percentualMetaGasta).toBe(40.0);

    // nenhum registro fantasma: continua existindo exatamente 1 gasto no banco
    expect(await prisma.gasto.count()).toBe(1);
  });
});
