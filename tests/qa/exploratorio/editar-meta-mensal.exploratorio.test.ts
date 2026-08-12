import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte EXPLORATÓRIA/LIMITE da US05 — Editar meta de um mês/ano.
// BDD fonte: docs/bdd/editar-meta-mensal.md
//
// Cada teste documenta a HIPÓTESE testada e o resultado observado.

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

describe("US05 [exploratório] — editar meta para o mesmo valor que ela já tinha (no-op real?)", () => {
  // Hipótese: como updateMetaMensal sempre executa um `prisma.metaMensal.update`
  // (não há checagem de "valor igual ao atual, pular update"), editar para o
  // mesmo valor não é tecnicamente um no-op a nível de banco (a linha é
  // regravada), mas o efeito observável pela API (resposta e valor final) é
  // idêntico a antes da chamada. Resultado observado: confirmado — 200,
  // valor inalterado, sem nenhum efeito colateral perceptível.
  it("HIPÓTESE: editar a meta para o mesmo valor atual (1500.00 -> 1500.00) é aceito com 200 e não altera o valor final — resultado observado: confirmado", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server).put("/api/metas/8/2026").send({ valor: 1500.0 });

    expect(response.status).toBe(200);
    expect(response.body.valor).toBe(1500.0);

    const final = await prisma.metaMensal.findUnique({ where: { mes_ano: { mes: 8, ano: 2026 } } });
    expect(final?.valor).toBe(1500.0);
  });
});

describe("US05 [exploratório] — ausência de validação de faixa de ano, também na edição (herdada da US01)", () => {
  // Hipótese: assim como em US01 (ver docs/test-plan.md, US01, seção
  // exploratória), a edição reaproveita a mesma validateDefinirMetaInput, que
  // não valida a faixa 2000-anoAtual+5 mencionada no escopo — apenas que
  // `ano` seja inteiro. Resultado observado: editar uma meta cadastrada para
  // um `ano` absurdo (9999) é aceito normalmente. Comportamento já
  // documentado como decisão de produto válida (não é bug, não é gap novo).
  it("HIPÓTESE: editar uma meta de ano=9999 é aceito (200), pela mesma ausência de validação de faixa já documentada na US01 — resultado observado: confirmado", async () => {
    await prisma.metaMensal.create({ data: { mes: 1, ano: 9999, valor: 500.0 } });

    const response = await request(app.server).put("/api/metas/1/9999").send({ valor: 600.0 });

    expect(response.status).toBe(200);
    expect(response.body.valor).toBe(600.0);
  });
});
