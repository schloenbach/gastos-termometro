import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte EXPLORATÓRIA/LIMITE da US08 — Remover meta de um mês/ano.
// BDD fonte: docs/bdd/remover-meta-mensal.md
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

describe("US08 [exploratório] — remover e recriar imediatamente uma meta para o mesmo mês/ano, com novo valor", () => {
  // Hipótese: como a remoção é uma exclusão real de linha (não soft-delete —
  // ver regressão de integridade de dados), remover e imediatamente
  // redefinir (POST) uma meta para o mesmo mês/ano deve funcionar como um
  // "reset" completo do orçamento planejado daquele mês, refletindo o novo
  // valor no termômetro na consulta seguinte, sem nenhum resquício do valor
  // antigo.
  it("HIPÓTESE: remover a meta de 1500 e recriar imediatamente com 3000 faz o termômetro passar a usar 3000 como valorMeta, sem nenhum resquício de 1500 — resultado observado: confirmado", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });
    await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 300.0 },
    });

    await request(app.server).delete("/api/metas/8/2026");
    const semMetaTemp = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    expect(semMetaTemp.body.status).toBe("sem_meta");

    const recriacao = await request(app.server)
      .post("/api/metas")
      .send({ mes: 8, ano: 2026, valor: 3000.0 });
    expect(recriacao.status).toBe(201);

    const termometroFinal = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    expect(termometroFinal.body.status).not.toBe("sem_meta");
    expect(termometroFinal.body.valorMeta).toBe(3000.0);
    expect(termometroFinal.body.percentualMetaGasta).toBe(10.0);
  });
});

describe("US08 [exploratório] — remover a meta de um mês passado (encerrado) não afeta o status do mês corrente", () => {
  // Hipótese: como cada mês/ano tem sua própria linha de MetaMensal
  // (unicidade composta mes+ano), remover a meta de um mês encerrado (ex.:
  // junho/2026, quando o corrente é agosto/2026) não deve ter nenhum efeito
  // colateral sobre a meta e o termômetro do mês corrente.
  it("HIPÓTESE: remover a meta de junho/2026 mantém intacta a meta e o termômetro de agosto/2026 (mês corrente) — resultado observado: confirmado, nenhum efeito colateral", async () => {
    await prisma.metaMensal.create({ data: { mes: 6, ano: 2026, valor: 800.0 } });
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const remocao = await request(app.server).delete("/api/metas/6/2026");
    expect(remocao.status).toBe(204);

    const termometroAgosto = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    expect(termometroAgosto.body.status).not.toBe("sem_meta");
    expect(termometroAgosto.body.valorMeta).toBe(1500.0);
  });
});
