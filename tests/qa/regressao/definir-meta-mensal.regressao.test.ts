import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de REGRESSÃO da US01 — Definir meta de gastos de um mês/ano.
// BDD fonte: docs/bdd/definir-meta-mensal.md
//
// Objetivo: revalidar, via API HTTP (Supertest) e não só nos testes unitários
// do dev (tests/unit/definir-meta-mensal.test.ts), o contrato de resposta da
// API e as regras de negócio "sensíveis" da US01 — em especial a unicidade
// composta (mes, ano). Esta suíte deve ser reexecutada sempre que:
//   - a regra de unicidade @@unique([mes, ano]) do schema Prisma mudar;
//   - o contrato de resposta de POST /api/metas mudar (campos retornados);
//   - o comportamento de conflito (409) ou de sucesso (201) for alterado.
//
// Não duplica integralmente tests/unit/definir-meta-mensal.test.ts: foca em
// aspectos de contrato de API e de unicidade composta ainda não cobertos lá.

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

describe("US01 [regressão] — contrato de resposta da API", () => {
  it("BDD: 'Definir meta de gastos válida para o mês corrente' — resposta 201 contém id, mes, ano, valor e createdAt", async () => {
    const response = await request(app.server)
      .post("/api/metas")
      .send({ mes: 8, ano: 2026, valor: 2000.0 });

    expect(response.status).toBe(201);
    expect(response.body).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        mes: 8,
        ano: 2026,
        valor: 2000.0,
        createdAt: expect.any(String),
      })
    );
  });

  it("BDD: 'Rejeitar definição de meta quando já existe uma meta para o mesmo mês/ano' — corpo de erro tem código estável e a meta existente não é alterada", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server)
      .post("/api/metas")
      .send({ mes: 8, ano: 2026, valor: 2500.0 });

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ error: "meta_ja_existe" });

    const existing = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 8, ano: 2026 } },
    });
    expect(existing?.valor).toBe(1500.0);

    const total = await prisma.metaMensal.count();
    expect(total).toBe(1);
  });
});

describe("US01 [regressão] — regra sensível: unicidade composta (mes, ano)", () => {
  it("mesmo mês (8) em anos diferentes (2025 e 2026) não gera conflito — ambos são criados", async () => {
    const respAno2025 = await request(app.server)
      .post("/api/metas")
      .send({ mes: 8, ano: 2025, valor: 1000 });
    const respAno2026 = await request(app.server)
      .post("/api/metas")
      .send({ mes: 8, ano: 2026, valor: 2000 });

    expect(respAno2025.status).toBe(201);
    expect(respAno2026.status).toBe(201);
    expect(await prisma.metaMensal.count()).toBe(2);
  });

  it("mesmo ano (2026) em meses diferentes (6 e 8) não gera conflito — ambos são criados", async () => {
    const respMes6 = await request(app.server)
      .post("/api/metas")
      .send({ mes: 6, ano: 2026, valor: 1000 });
    const respMes8 = await request(app.server)
      .post("/api/metas")
      .send({ mes: 8, ano: 2026, valor: 2000 });

    expect(respMes6.status).toBe(201);
    expect(respMes8.status).toBe(201);
    expect(await prisma.metaMensal.count()).toBe(2);
  });
});
