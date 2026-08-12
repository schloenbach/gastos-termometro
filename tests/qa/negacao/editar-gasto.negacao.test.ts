import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de NEGAÇÃO/ERRO da US06 — Editar gasto.
// BDD fonte: docs/bdd/editar-gasto.md
//
// O BDD nomeia 2 cenários de erro literais (gasto inexistente; valor
// negativo). Esta suíte complementa com: campos obrigatórios ausentes no
// REPLACE completo (data e valor são obrigatórios em TODA edição — decisão de
// produto já confirmada, não um PATCH parcial), tipos incorretos, id no path
// com tipo/formato inesperado, e concorrência simples (editar duas vezes o
// mesmo gasto, e editar um gasto que acabou de ser removido por outra
// operação, US07).

const prisma: PrismaClient = createPrismaClient();
const referenceDate = new Date("2026-08-12T00:00:00.000Z");
const app = buildServer(prisma, () => referenceDate);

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

async function criarGastoBase() {
  return prisma.gasto.create({
    data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 50.0, descricao: "Mercado" },
  });
}

describe("US06 [negação] — REPLACE completo: data e valor são obrigatórios em toda edição (decisão de produto, não é PATCH parcial)", () => {
  it("editar enviando somente 'valor' (sem 'data') é rejeitado com 422, campo data — mesmo o gasto já tendo uma data válida cadastrada", async () => {
    const existing = await criarGastoBase();

    const response = await request(app.server).put(`/api/gastos/${existing.id}`).send({ valor: 75.0 });

    expect(response.status).toBe(422);
    expect(response.body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "data" })])
    );
    const unchanged = await prisma.gasto.findUnique({ where: { id: existing.id } });
    expect(unchanged?.valor).toBe(50.0);
  });

  it("editar enviando somente 'data' (sem 'valor') é rejeitado com 422, campo valor", async () => {
    const existing = await criarGastoBase();

    const response = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: "2026-08-06" });

    expect(response.status).toBe(422);
    expect(response.body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "valor" })])
    );
  });

  it("payload vazio {} é rejeitado com 422, reportando erro para data e valor", async () => {
    const existing = await criarGastoBase();

    const response = await request(app.server).put(`/api/gastos/${existing.id}`).send({});

    expect(response.status).toBe(422);
    const fields = response.body.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["data", "valor"]));
  });
});

describe("US06 [negação] — tipos incorretos e data futura (reaproveita validateRegistrarGastoInput, já testado exaustivamente na US02)", () => {
  it("valor como string ('75.00') é rejeitado com 422", async () => {
    const existing = await criarGastoBase();

    const response = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: "2026-08-05", valor: "75.00" });

    expect(response.status).toBe(422);
  });

  it("data futura em relação ao referenceDate injetado é rejeitada com 422, mesmo em edição", async () => {
    const existing = await criarGastoBase();

    const response = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: "2026-08-13", valor: 75.0 });

    expect(response.status).toBe(422);
    const unchanged = await prisma.gasto.findUnique({ where: { id: existing.id } });
    expect(unchanged?.data.toISOString()).toBe("2026-08-05T00:00:00.000Z");
  });
});

describe("US06 [negação] — id no path com tipo/formato inesperado", () => {
  it("id não numérico no path ('/api/gastos/abc') é tratado como gasto inexistente e retorna 404, não 422 nem 500", async () => {
    const response = await request(app.server)
      .put("/api/gastos/abc")
      .send({ data: "2026-08-05", valor: 75.0 });

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ error: "gasto_nao_encontrado" });
  });

  it("id decimal/fracionário no path ('/api/gastos/8.5') é tratado como gasto inexistente e retorna 404 — Number.isInteger rejeita explicitamente", async () => {
    const response = await request(app.server)
      .put("/api/gastos/8.5")
      .send({ data: "2026-08-05", valor: 75.0 });

    expect(response.status).toBe(404);
  });
});

describe("US06 [negação] — concorrência simples: editar um gasto que acabou de ser removido (US07)", () => {
  it("BDD (US07): após remover o gasto, uma tentativa de editá-lo com o mesmo id retorna 404, exatamente como se o gasto nunca tivesse existido", async () => {
    const existing = await criarGastoBase();

    const remocao = await request(app.server).delete(`/api/gastos/${existing.id}`);
    expect(remocao.status).toBe(204);

    const edicaoAposRemocao = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: "2026-08-05", valor: 999.0 });
    expect(edicaoAposRemocao.status).toBe(404);

    expect(await prisma.gasto.count()).toBe(0);
  });

  it("editar o mesmo gasto duas vezes em sequência aplica sempre a última alteração enviada, sem erro na segunda edição", async () => {
    const existing = await criarGastoBase();

    const primeira = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: "2026-08-05", valor: 75.0 });
    const segunda = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: "2026-08-05", valor: 90.0 });

    expect(primeira.status).toBe(200);
    expect(segunda.status).toBe(200);

    const final = await prisma.gasto.findUnique({ where: { id: existing.id } });
    expect(final?.valor).toBe(90.0);
  });
});
