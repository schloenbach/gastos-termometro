import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de NEGAÇÃO/ERRO da US07 — Remover gasto.
// BDD fonte: docs/bdd/remover-gasto.md
//
// O BDD nomeia 1 cenário de erro literal (gasto inexistente). Esta suíte
// complementa com: id no path com tipo/formato inesperado (string não
// numérica, decimal, negativo), e a IDEMPOTÊNCIA DO 404 NA SEGUNDA TENTATIVA
// de remover o mesmo recurso (remover duas vezes o mesmo id).

const prisma: PrismaClient = createPrismaClient();
const app = buildServer(prisma);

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

describe("US07 [negação] — id no path com tipo/formato inesperado", () => {
  it("id não numérico no path ('/api/gastos/abc') é tratado como gasto inexistente e retorna 404, não 500", async () => {
    const response = await request(app.server).delete("/api/gastos/abc");

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ error: "gasto_nao_encontrado" });
  });

  it("id decimal/fracionário no path ('/api/gastos/8.5') é tratado como gasto inexistente e retorna 404 — Number.isInteger rejeita explicitamente", async () => {
    const response = await request(app.server).delete("/api/gastos/8.5");

    expect(response.status).toBe(404);
  });

  it("id negativo no path ('/api/gastos/-1', inteiro válido mas nunca atribuído pelo autoincrement) retorna 404 de forma controlada, sem erro de banco", async () => {
    const response = await request(app.server).delete("/api/gastos/-1");

    expect(response.status).toBe(404);
  });
});

describe("US07 [negação] — idempotência do 404 na segunda tentativa de remover o mesmo recurso", () => {
  it("remover o mesmo gasto duas vezes: primeira tentativa retorna 204, segunda tentativa (recurso já removido) retorna 404, não 204 novamente nem erro 500", async () => {
    const gasto = await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 50.0 },
    });

    const primeiraRemocao = await request(app.server).delete(`/api/gastos/${gasto.id}`);
    const segundaRemocao = await request(app.server).delete(`/api/gastos/${gasto.id}`);

    expect(primeiraRemocao.status).toBe(204);
    expect(segundaRemocao.status).toBe(404);
    expect(segundaRemocao.body).toMatchObject({ error: "gasto_nao_encontrado" });
  });
});
