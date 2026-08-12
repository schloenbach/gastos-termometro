import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../src/server";
import { createPrismaClient } from "../../src/domain/prisma";

// Testes da US07 — Remover gasto.
// Fonte: docs/bdd/remover-gasto.md
// Usa o mesmo banco SQLite configurado em DATABASE_URL (.env), limpando a
// tabela Gasto antes de cada teste para garantir isolamento.
//
// Como a rota usa a data real do servidor (new Date()) apenas indiretamente
// (via listagem/termômetro, reaproveitados aqui só para validar a
// consequência da remoção), a data usada nos testes é calculada
// dinamicamente em relação a "agora" (UTC), em vez de uma data fixa.

const prisma: PrismaClient = createPrismaClient();
const app = buildServer(prisma);

function isoDateUTC(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const now = new Date();
const todayStr = isoDateUTC(now);

beforeAll(async () => {
  await app.ready();
});

beforeEach(async () => {
  await prisma.gasto.deleteMany();
});

afterAll(async () => {
  await prisma.gasto.deleteMany();
  await prisma.$disconnect();
  await app.close();
});

describe("US07 — Remover gasto", () => {
  it("cenário: Remover gasto existente com sucesso", async () => {
    const gastoRemovido = await prisma.gasto.create({
      data: { data: new Date(todayStr), valor: 50.0, descricao: "Mercado" },
    });
    const gastoRemanescente = await prisma.gasto.create({
      data: { data: new Date(todayStr), valor: 30.0, descricao: "Farmácia" },
    });

    const response = await request(app.server).delete(`/api/gastos/${gastoRemovido.id}`);

    expect(response.status).toBe(204);
    expect(response.body).toEqual({});

    const removed = await prisma.gasto.findUnique({ where: { id: gastoRemovido.id } });
    expect(removed).toBeNull();

    // cenário: o total gasto do mês corrente passa a considerar apenas o
    // gasto remanescente.
    const listagem = await request(app.server).get("/api/gastos");
    expect(listagem.status).toBe(200);
    expect(listagem.body.gastos).toHaveLength(1);
    expect(listagem.body.gastos[0].id).toBe(gastoRemanescente.id);

    const totalRemanescente = listagem.body.gastos.reduce(
      (soma: number, gasto: { valor: number }) => soma + gasto.valor,
      0
    );
    expect(totalRemanescente).toBe(30.0);
  });

  it("cenário: Remover o único gasto cadastrado no mês corrente (limite)", async () => {
    const unicoGasto = await prisma.gasto.create({
      data: { data: new Date(todayStr), valor: 42.0, descricao: "Único gasto do mês" },
    });

    const response = await request(app.server).delete(`/api/gastos/${unicoGasto.id}`);

    expect(response.status).toBe(204);

    const removed = await prisma.gasto.findUnique({ where: { id: unicoGasto.id } });
    expect(removed).toBeNull();

    // cenário: o total gasto do mês corrente passa a ser "0.00".
    const listagem = await request(app.server).get("/api/gastos");
    expect(listagem.status).toBe(200);
    expect(listagem.body.gastos).toHaveLength(0);

    const totalRemanescente = listagem.body.gastos.reduce(
      (soma: number, gasto: { valor: number }) => soma + gasto.valor,
      0
    );
    expect(totalRemanescente).toBe(0);
  });

  it("cenário: Rejeitar remoção de gasto inexistente", async () => {
    const gastoExistente = await prisma.gasto.create({
      data: { data: new Date(todayStr), valor: 20.0, descricao: "Gasto existente" },
    });
    const nonExistentId = 999999;

    const response = await request(app.server).delete(`/api/gastos/${nonExistentId}`);

    expect(response.status).toBe(404);

    // cenário: nenhum gasto existente é alterado.
    const unchanged = await prisma.gasto.findUnique({ where: { id: gastoExistente.id } });
    expect(unchanged).not.toBeNull();
    expect(unchanged?.valor).toBe(20.0);

    const total = await prisma.gasto.count();
    expect(total).toBe(1);
  });
});
