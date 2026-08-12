import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de REGRESSÃO da US08 — Remover meta de um mês/ano.
// BDD fonte: docs/bdd/remover-meta-mensal.md
//
// Objetivo: revalidar, via API HTTP (Supertest), o CONTRATO DE RESPOSTA de
// DELETE /api/metas/:mes/:ano (sucesso 204 e erro 404) e a INTEGRIDADE DE
// DADOS de uma operação destrutiva — a remoção deve liberar de fato a
// restrição de unicidade (mes, ano) para uma futura recriação (não pode
// deixar um registro "fantasma" nem impedir uma nova definição de meta para
// o mesmo mês/ano), e deve refletir no termômetro mesmo quando a consulta usa
// o mês/ano corrente PADRÃO (sem informar mes/ano na query), não só quando
// informado explicitamente (já testado por
// tests/unit/remover-meta-mensal.test.ts). Esta suíte deve ser reexecutada
// sempre que:
//   - o formato do corpo de erro 404 mudar;
//   - `deleteMetaMensal` passar a fazer soft-delete em vez de remoção real;
//   - a resolução de mês/ano padrão (US03/US04) mudar.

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

describe("US08 [regressão] — contrato de resposta de DELETE /api/metas/:mes/:ano", () => {
  it("BDD: 'Remover meta existente do mês corrente com sucesso' — resposta 204 sem corpo", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server).delete("/api/metas/8/2026");

    expect(response.status).toBe(204);
    expect(response.body).toEqual({});
    expect(response.text).toBe("");
  });

  it("BDD: 'Rejeitar remoção de meta quando não existe meta cadastrada' — corpo de erro 404 tem código estável", async () => {
    const response = await request(app.server).delete("/api/metas/9/2026");

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ error: "meta_nao_encontrada" });
  });
});

describe("US08 [regressão] — integridade de dados: remoção é real (não soft-delete), liberando a unicidade (mes, ano)", () => {
  it("após remover a meta, é possível DEFINIR (POST) uma nova meta para o mesmo mês/ano, com outro valor, sem conflito 409 — prova de que a restrição @@unique([mes, ano]) foi de fato liberada", async () => {
    const original = await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const remocao = await request(app.server).delete("/api/metas/8/2026");
    expect(remocao.status).toBe(204);
    expect(await prisma.metaMensal.findUnique({ where: { id: original.id } })).toBeNull();

    const recriacao = await request(app.server)
      .post("/api/metas")
      .send({ mes: 8, ano: 2026, valor: 2200.0 });

    expect(recriacao.status).toBe(201);
    expect(recriacao.body.valor).toBe(2200.0);
    expect(recriacao.body.id).not.toBe(original.id);
    expect(await prisma.metaMensal.count()).toBe(1);
  });

  it("BDD: 'Remover a meta não apaga os gastos já registrados naquele mês' — confirmado também via GET /api/termometro com mes/ano corrente PADRÃO (sem informar na query)", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });
    await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 100.0 },
    });

    const remocao = await request(app.server).delete("/api/metas/8/2026");
    expect(remocao.status).toBe(204);

    // consulta SEM informar mes/ano: como referenceDate injetado é 12/08/2026,
    // o mês/ano corrente padrão é exatamente 8/2026 — o mesmo mês da meta
    // removida.
    const termometroPadrao = await request(app.server).get("/api/termometro");
    expect(termometroPadrao.status).toBe(200);
    expect(termometroPadrao.body.status).toBe("sem_meta");

    // o gasto continua existindo e aparece na listagem padrão (sem mes/ano)
    const listagemPadrao = await request(app.server).get("/api/gastos");
    expect(listagemPadrao.body.gastos).toHaveLength(1);
  });
});
