import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte EXPLORATÓRIA/LIMITE da US07 — Remover gasto.
// BDD fonte: docs/bdd/remover-gasto.md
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
  await prisma.metaMensal.deleteMany();
});

afterAll(async () => {
  await prisma.gasto.deleteMany();
  await prisma.metaMensal.deleteMany();
  await prisma.$disconnect();
  await app.close();
});

describe("US07 [exploratório] — remover todos os gastos de um mês, um por um, até o termômetro mostrar 0% corretamente", () => {
  // O BDD já cobre "remover o único gasto cadastrado" (limite, resultando em
  // total 0.00), mas via a listagem (US04). Hipótese: o mesmo efeito deve
  // valer para o termômetro (US03), incluindo o STATUS resultante — com
  // percentualMetaGasta = 0 e uma meta > 0, a diferença fica <= 0, então o
  // status esperado é "verde" (nunca "sem_meta", já que a meta continua
  // cadastrada; só os gastos são removidos).
  it("HIPÓTESE: remover os 2 gastos de um mês, um por vez, faz o termômetro convergir para percentualMetaGasta=0 e status='verde' — resultado observado: confirmado após cada remoção", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });
    const g1 = await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 100.0 },
    });
    const g2 = await prisma.gasto.create({
      data: { data: new Date("2026-08-10T00:00:00.000Z"), valor: 200.0 },
    });

    const termometroInicial = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    expect(termometroInicial.body.totalGasto).toBe(300.0);

    await request(app.server).delete(`/api/gastos/${g1.id}`);
    const termometroIntermediario = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    expect(termometroIntermediario.body.totalGasto).toBe(200.0);

    await request(app.server).delete(`/api/gastos/${g2.id}`);
    const termometroFinal = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    expect(termometroFinal.body.totalGasto).toBe(0);
    expect(termometroFinal.body.percentualMetaGasta).toBe(0);
    expect(termometroFinal.body.status).toBe("verde");

    // a listagem também converge para vazia
    const listagemFinal = await request(app.server).get("/api/gastos?mes=8&ano=2026");
    expect(listagemFinal.body.gastos).toEqual([]);
  });
});
