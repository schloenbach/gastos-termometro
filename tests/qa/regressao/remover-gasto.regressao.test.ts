import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de REGRESSÃO da US07 — Remover gasto.
// BDD fonte: docs/bdd/remover-gasto.md
//
// Objetivo: revalidar, via API HTTP (Supertest), o CONTRATO DE RESPOSTA de
// DELETE /api/gastos/:id (sucesso 204 e erro 404) e a INTEGRIDADE DE DADOS de
// uma operação destrutiva — a remoção deve ser real e permanente (o registro
// não pode "voltar" nem deixar rastro em nenhuma consulta), e deve refletir
// imediatamente no total agregado usado pelo termômetro (US03), não só na
// listagem (US04, já testada por tests/unit/remover-gasto.test.ts). Esta
// suíte deve ser reexecutada sempre que:
//   - o formato do corpo de erro 404 mudar;
//   - `deleteGasto` passar a fazer soft-delete em vez de remoção real;
//   - a agregação do termômetro deixar de excluir registros removidos.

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

describe("US07 [regressão] — contrato de resposta de DELETE /api/gastos/:id", () => {
  it("BDD: 'Remover gasto existente com sucesso' — resposta 204 sem corpo", async () => {
    const gasto = await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 50.0 },
    });

    const response = await request(app.server).delete(`/api/gastos/${gasto.id}`);

    expect(response.status).toBe(204);
    expect(response.body).toEqual({});
    expect(response.text).toBe("");
  });

  it("BDD: 'Rejeitar remoção de gasto inexistente' — corpo de erro 404 tem código estável", async () => {
    const response = await request(app.server).delete("/api/gastos/999999");

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ error: "gasto_nao_encontrado" });
  });
});

describe("US07 [regressão] — integridade de dados: remoção é real e permanente, sem registro fantasma", () => {
  it("após remover, o gasto não existe mais em nenhuma consulta (Prisma direto, listagem US04 e agregação do termômetro US03)", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1000.0 } });
    const gasto = await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 250.0 },
    });

    const remocao = await request(app.server).delete(`/api/gastos/${gasto.id}`);
    expect(remocao.status).toBe(204);

    // não existe mais a nível de persistência
    expect(await prisma.gasto.findUnique({ where: { id: gasto.id } })).toBeNull();
    expect(await prisma.gasto.count()).toBe(0);

    // não aparece mais na listagem (US04)
    const listagem = await request(app.server).get("/api/gastos?mes=8&ano=2026");
    expect(listagem.body.gastos).toEqual([]);

    // não é mais contabilizado no termômetro (US03) — reflexo imediato
    const termometro = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    expect(termometro.body.totalGasto).toBe(0);
    expect(termometro.body.percentualMetaGasta).toBe(0);
  });

  it("remover um gasto entre dois outros não afeta os remanescentes (nenhum id trocado, nenhum valor alterado)", async () => {
    const g1 = await prisma.gasto.create({
      data: { data: new Date("2026-08-01T00:00:00.000Z"), valor: 10.0 },
    });
    const g2 = await prisma.gasto.create({
      data: { data: new Date("2026-08-02T00:00:00.000Z"), valor: 20.0 },
    });
    const g3 = await prisma.gasto.create({
      data: { data: new Date("2026-08-03T00:00:00.000Z"), valor: 30.0 },
    });

    const response = await request(app.server).delete(`/api/gastos/${g2.id}`);
    expect(response.status).toBe(204);

    const restantes = await prisma.gasto.findMany({ orderBy: { id: "asc" } });
    expect(restantes.map((g) => g.id)).toEqual([g1.id, g3.id]);
    expect(restantes.map((g) => g.valor)).toEqual([10.0, 30.0]);
  });
});
