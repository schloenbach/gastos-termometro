import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../src/server";
import { createPrismaClient } from "../../src/domain/prisma";

// Testes da US05 — Editar meta de um mês/ano.
// Fonte: docs/bdd/editar-meta-mensal.md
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

describe("US05 — Editar meta de um mês/ano", () => {
  it("cenário: Editar meta existente do mês corrente com novo valor válido", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server)
      .put("/api/metas/8/2026")
      .send({ valor: 1800.0 });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ mes: 8, ano: 2026, valor: 1800.0 });

    const updated = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 8, ano: 2026 } },
    });
    expect(updated?.valor).toBe(1800.0);
  });

  it("cenário: Editar meta de um mês anterior ao corrente", async () => {
    await prisma.metaMensal.create({ data: { mes: 6, ano: 2026, valor: 1200.0 } });

    const response = await request(app.server)
      .put("/api/metas/6/2026")
      .send({ valor: 1000.0 });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ mes: 6, ano: 2026, valor: 1000.0 });

    const updated = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 6, ano: 2026 } },
    });
    expect(updated?.valor).toBe(1000.0);
  });

  it("cenário: Editar meta para o menor valor positivo permitido (limite)", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server)
      .put("/api/metas/8/2026")
      .send({ valor: 0.01 });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ mes: 8, ano: 2026, valor: 0.01 });

    const updated = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 8, ano: 2026 } },
    });
    expect(updated?.valor).toBe(0.01);
  });

  it("cenário: Rejeitar edição de meta com valor zero ou negativo", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server)
      .put("/api/metas/8/2026")
      .send({ valor: -100.0 });

    expect(response.status).toBe(422);

    const unchanged = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 8, ano: 2026 } },
    });
    expect(unchanged?.valor).toBe(1500.0);
  });

  it("cenário: Rejeitar edição de meta quando não existe meta cadastrada para o mês/ano informado", async () => {
    const response = await request(app.server)
      .put("/api/metas/9/2026")
      .send({ valor: 1000.0 });

    expect(response.status).toBe(404);

    const created = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 9, ano: 2026 } },
    });
    expect(created).toBeNull();

    const totalMetas = await prisma.metaMensal.count();
    expect(totalMetas).toBe(0);
  });
});
