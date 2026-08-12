import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../src/server";
import { createPrismaClient } from "../../src/domain/prisma";

// Testes da US08 — Remover meta de um mês/ano.
// Fonte: docs/bdd/remover-meta-mensal.md
// Usa o mesmo banco SQLite configurado em DATABASE_URL (.env), limpando as
// tabelas MetaMensal e Gasto antes de cada teste para garantir isolamento.
//
// O BDD descreve o cenário de caminho feliz com "mês 8 e ano 2026 (mês e ano
// correntes)". Para tornar o teste determinístico, a rota de termômetro (que
// depende do "agora" do servidor) recebe uma `referenceDate` fixa em
// 12/08/2026, coerente com o mês/ano corrente citado no BDD — mesmo padrão
// usado em tests/unit/visualizar-termometro.test.ts.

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

describe("US08 — Remover meta de um mês/ano", () => {
  it("cenário: Remover meta existente do mês corrente com sucesso", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server).delete("/api/metas/8/2026");

    expect(response.status).toBe(204);
    expect(response.body).toEqual({});

    const removed = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 8, ano: 2026 } },
    });
    expect(removed).toBeNull();

    // cenário: uma nova consulta ao status do termômetro do mês 8 e ano 2026
    // retorna o estado "sem_meta".
    const termometro = await request(app.server).get("/api/termometro?mes=8&ano=2026");
    expect(termometro.status).toBe(200);
    expect(termometro.body.status).toBe("sem_meta");
  });

  it("cenário: Remover meta de um mês anterior ao corrente", async () => {
    await prisma.metaMensal.create({ data: { mes: 6, ano: 2026, valor: 1200.0 } });

    const response = await request(app.server).delete("/api/metas/6/2026");

    expect(response.status).toBe(204);

    const removed = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 6, ano: 2026 } },
    });
    expect(removed).toBeNull();
  });

  it("cenário: Remover a meta não apaga os gastos já registrados naquele mês (limite)", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });
    const gasto1 = await prisma.gasto.create({
      data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 100.0, descricao: "Gasto 1" },
    });
    const gasto2 = await prisma.gasto.create({
      data: { data: new Date("2026-08-10T00:00:00.000Z"), valor: 200.0, descricao: "Gasto 2" },
    });

    const response = await request(app.server).delete("/api/metas/8/2026");

    expect(response.status).toBe(204);

    const removedMeta = await prisma.metaMensal.findUnique({
      where: { mes_ano: { mes: 8, ano: 2026 } },
    });
    expect(removedMeta).toBeNull();

    // cenário: os 2 gastos do mês 8 e ano 2026 permanecem cadastrados.
    const gastosRestantes = await prisma.gasto.findMany();
    expect(gastosRestantes).toHaveLength(2);

    // cenário: a listagem de gastos do mês 8 e ano 2026 continua retornando
    // os mesmos 2 gastos.
    const listagem = await request(app.server).get("/api/gastos?mes=8&ano=2026");
    expect(listagem.status).toBe(200);
    expect(listagem.body.gastos).toHaveLength(2);
    const idsListados = listagem.body.gastos.map((gasto: { id: number }) => gasto.id).sort();
    expect(idsListados).toEqual([gasto1.id, gasto2.id].sort());
  });

  it("cenário: Rejeitar remoção de meta quando não existe meta cadastrada para o mês/ano informado", async () => {
    const response = await request(app.server).delete("/api/metas/9/2026");

    expect(response.status).toBe(404);

    const totalMetas = await prisma.metaMensal.count();
    expect(totalMetas).toBe(0);
  });
});
