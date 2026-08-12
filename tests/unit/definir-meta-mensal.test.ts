import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../src/server";
import { createPrismaClient } from "../../src/domain/prisma";

// Testes da US01 — Definir meta de gastos de um mês/ano.
// Fonte: docs/bdd/definir-meta-mensal.md
// Usa o mesmo banco SQLite configurado em DATABASE_URL (.env), limpando a
// tabela MetaMensal antes de cada teste para garantir isolamento.

const prisma: PrismaClient = createPrismaClient();
const app = buildServer(prisma);

beforeAll(async () => {
  await app.ready();
});

beforeEach(async () => {
  await prisma.metaMensal.deleteMany();
});

afterAll(async () => {
  await prisma.metaMensal.deleteMany();
  await prisma.$disconnect();
  await app.close();
});

describe("US01 — Definir meta de gastos de um mês/ano", () => {
  it("cenário: Definir meta de gastos válida para o mês corrente", async () => {
    const response = await request(app.server)
      .post("/api/metas")
      .send({ mes: 8, ano: 2026, valor: 2000.0 });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ mes: 8, ano: 2026, valor: 2000.0 });

    const created = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 8, ano: 2026 } },
    });
    expect(created).not.toBeNull();
    expect(created?.valor).toBe(2000.0);
  });

  it("cenário: Definir meta para um mês anterior ao corrente (correção retroativa)", async () => {
    const response = await request(app.server)
      .post("/api/metas")
      .send({ mes: 6, ano: 2026, valor: 1800.0 });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ mes: 6, ano: 2026, valor: 1800.0 });

    const created = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 6, ano: 2026 } },
    });
    expect(created).not.toBeNull();
    expect(created?.valor).toBe(1800.0);
  });

  it("cenário: Definir meta com o menor valor positivo permitido (limite)", async () => {
    const response = await request(app.server)
      .post("/api/metas")
      .send({ mes: 8, ano: 2026, valor: 0.01 });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ mes: 8, ano: 2026, valor: 0.01 });
  });

  it("cenário: Rejeitar definição de meta com valor zero ou negativo", async () => {
    const response = await request(app.server)
      .post("/api/metas")
      .send({ mes: 8, ano: 2026, valor: 0 });

    expect(response.status).toBe(422);

    const created = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 8, ano: 2026 } },
    });
    expect(created).toBeNull();
  });

  it("cenário: Rejeitar definição de meta com mês fora do intervalo válido (1 a 12)", async () => {
    const response = await request(app.server)
      .post("/api/metas")
      .send({ mes: 13, ano: 2026, valor: 1000.0 });

    expect(response.status).toBe(422);

    const totalMetas = await prisma.metaMensal.count();
    expect(totalMetas).toBe(0);
  });

  it("cenário: Rejeitar definição de meta quando já existe uma meta para o mesmo mês/ano", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server)
      .post("/api/metas")
      .send({ mes: 8, ano: 2026, valor: 2500.0 });

    expect(response.status).toBe(409);

    const existing = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 8, ano: 2026 } },
    });
    expect(existing?.valor).toBe(1500.0);
  });
});
