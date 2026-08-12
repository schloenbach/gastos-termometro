import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte EXPLORATÓRIA/LIMITE da US06 — Editar gasto.
// BDD fonte: docs/bdd/editar-gasto.md
//
// Cada teste documenta a HIPÓTESE testada e o resultado observado.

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

describe("US06 [exploratório] — editar um gasto trocando a data para outro mês (pertencimento sempre derivado da data)", () => {
  // Hipótese: como o pertencimento de um gasto a um mês/ano é sempre
  // derivado do campo `data` (regra de negócio 2, herdada da US02), editar a
  // `data` de um gasto para um mês diferente deve fazer com que ele "migre"
  // de mês — passa a aparecer na listagem/termômetro do mês novo e deixa de
  // aparecer no mês antigo, sem nenhuma ação extra (não existe coluna
  // separada de mes/ano no modelo Gasto que precisaria ser sincronizada).
  it("HIPÓTESE: editar um gasto de agosto/2026 para junho/2026 remove-o da listagem/termômetro de agosto e o inclui em junho — resultado observado: confirmado nos dois lados", async () => {
    const existing = await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 50.0 },
    });

    const edicao = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: "2026-06-05", valor: 50.0 });
    expect(edicao.status).toBe(200);
    expect(edicao.body.data).toBe("05/06/2026");

    const listagemAgosto = await request(app.server).get("/api/gastos?mes=8&ano=2026");
    const listagemJunho = await request(app.server).get("/api/gastos?mes=6&ano=2026");

    expect(listagemAgosto.body.gastos).toHaveLength(0);
    expect(listagemJunho.body.gastos).toHaveLength(1);
    expect(listagemJunho.body.gastos[0].id).toBe(existing.id);
  });

  it("HIPÓTESE: a mesma migração de mês também é refletida em GET /api/termometro (o total do mês antigo cai, o do novo mês sobe) — resultado observado: confirmado, sem necessidade de recalcular nada manualmente", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1000.0 } });
    await prisma.metaMensal.create({ data: { mes: 6, ano: 2026, valor: 1000.0 } });
    const existing = await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 200.0 },
    });

    const antesAgosto = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    const antesJunho = await request(app.server).get("/api/termometro?mes=6&ano=2026");
    expect(antesAgosto.body.totalGasto).toBe(200.0);
    expect(antesJunho.body.totalGasto).toBe(0);

    await request(app.server).put(`/api/gastos/${existing.id}`).send({ data: "2026-06-05", valor: 200.0 });

    const depoisAgosto = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    const depoisJunho = await request(app.server).get("/api/termometro?mes=6&ano=2026");
    expect(depoisAgosto.body.totalGasto).toBe(0);
    expect(depoisJunho.body.totalGasto).toBe(200.0);
  });
});

describe("US06 [exploratório] — descricao: '' (string vazia) vs. descricao omitida, também na edição", () => {
  // Hipótese: a mesma normalização de US02 (regra de negócio 2, "Decisão de
  // ambiguidade") deve valer para edição, já que updateGasto reaproveita a
  // mesma função normalizeDescricao. Resultado observado: confirmado — ambos
  // os casos resultam em descricao: null.
  it("HIPÓTESE: editar um gasto enviando descricao: '' produz o mesmo resultado (null) que omitir o campo — resultado observado: confirmado", async () => {
    const existing = await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 50.0, descricao: "Mercado" },
    });
    const outro = await prisma.gasto.create({
      data: { data: new Date("2026-08-06T00:00:00.000Z"), valor: 60.0, descricao: "Farmácia" },
    });

    const comStringVazia = await request(app.server)
      .put(`/api/gastos/${existing.id}`)
      .send({ data: "2026-08-05", valor: 50.0, descricao: "" });
    const semDescricao = await request(app.server)
      .put(`/api/gastos/${outro.id}`)
      .send({ data: "2026-08-06", valor: 60.0 });

    expect(comStringVazia.body.descricao).toBeNull();
    expect(semDescricao.body.descricao).toBeNull();
  });
});
