import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../src/server";
import { createPrismaClient } from "../../src/domain/prisma";

// Testes da US06 — Editar gasto.
// Fonte: docs/bdd/editar-gasto.md
// Usa o mesmo banco SQLite configurado em DATABASE_URL (.env), limpando a
// tabela Gasto antes de cada teste para garantir isolamento.
//
// Como a rota usa a data real do servidor (new Date()) para a regra de "sem
// data futura" (reaproveitada de US02), a data usada nos testes é calculada
// dinamicamente em relação a "agora" (UTC), em vez de uma data fixa.

const prisma: PrismaClient = createPrismaClient();
const app = buildServer(prisma);

function isoDateUTC(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Converte uma data ISO ("YYYY-MM-DD") para o formato brasileiro dd/mm/aaaa
// esperado no campo `data` das respostas da API (ver
// docs/backlog/escopo-termometro-gastos.md, regra de negócio 4 — revisada).
function isoParaBr(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

const now = new Date();
const todayStr = isoDateUTC(now);
const todayBr = isoParaBr(todayStr);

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

describe("US06 — Editar gasto", () => {
  it("cenário: Editar valor e descrição de um gasto existente", async () => {
    const existing = await prisma.gasto.create({
      data: { data: new Date(todayStr), valor: 50.0, descricao: "Mercado" },
    });

    const response = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: todayStr, valor: 75.0, descricao: "Mercado e farmácia" });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: existing.id,
      valor: 75.0,
      descricao: "Mercado e farmácia",
    });
    // cenário: o campo `data` na resposta está no formato brasileiro
    // dd/mm/aaaa, não em ISO.
    expect(response.body.data).toBe(todayBr);

    const updated = await prisma.gasto.findUnique({ where: { id: existing.id } });
    expect(updated?.valor).toBe(75.0);
    expect(updated?.descricao).toBe("Mercado e farmácia");
  });

  it("cenário: Editar gasto removendo a descrição, por ser um campo opcional (limite)", async () => {
    const existing = await prisma.gasto.create({
      data: { data: new Date(todayStr), valor: 50.0, descricao: "Mercado" },
    });

    const response = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: todayStr, valor: 50.0 });

    expect(response.status).toBe(200);
    expect(response.body.descricao).toBeNull();

    const updated = await prisma.gasto.findUnique({ where: { id: existing.id } });
    expect(updated?.descricao).toBeNull();
  });

  it("cenário: Rejeitar edição de gasto inexistente", async () => {
    const nonExistentId = 999999;

    const response = await request(app.server)
      .put(`/api/gastos/${nonExistentId}`)
      .send({ data: todayStr, valor: 100.0 });

    expect(response.status).toBe(404);
  });

  it("cenário: Rejeitar edição de gasto com valor negativo", async () => {
    const existing = await prisma.gasto.create({
      data: { data: new Date(todayStr), valor: 50.0, descricao: "Mercado" },
    });

    const response = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: todayStr, valor: -10.0 });

    expect(response.status).toBe(422);

    const unchanged = await prisma.gasto.findUnique({ where: { id: existing.id } });
    expect(unchanged?.valor).toBe(50.0);
  });
});
