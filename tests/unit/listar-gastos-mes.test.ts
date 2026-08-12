import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../src/server";
import { createPrismaClient } from "../../src/domain/prisma";

// Testes da US04 — Listar gastos de um mês/ano.
// Fonte: docs/bdd/listar-gastos-mes.md
//
// Os gastos são inseridos diretamente via Prisma (não via POST /api/gastos)
// para poder representar livremente datas retroativas e cenários de "sem
// gastos", sem depender das regras de validação da US02 (ex: data futura).
// `buildServer` aceita uma `referenceDate` injetável (mesmo padrão usado nos
// testes da US03) para tornar determinístico o mês/ano corrente padrão.

const prisma: PrismaClient = createPrismaClient();

async function limparBanco(): Promise<void> {
  await prisma.gasto.deleteMany();
  await prisma.metaMensal.deleteMany();
}

beforeEach(async () => {
  await limparBanco();
});

afterAll(async () => {
  await limparBanco();
  await prisma.$disconnect();
});

describe("US04 — Listar gastos de um mês/ano", () => {
  describe("cenário: Listar gastos do mês corrente, consultado sem informar mês/ano (padrão)", () => {
    const referenceDate = new Date("2026-08-12T00:00:00.000Z");
    const app = buildServer(prisma, () => referenceDate);

    beforeAll(async () => {
      await app.ready();
    });
    afterAll(async () => {
      await app.close();
    });

    it("assume o mês/ano corrente como referência e retorna os 3 gastos ordenados da data mais recente para a mais antiga", async () => {
      await prisma.gasto.create({
        data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 100.0, descricao: "a" },
      });
      await prisma.gasto.create({
        data: { data: new Date("2026-08-20T00:00:00.000Z"), valor: 200.0, descricao: "b" },
      });
      await prisma.gasto.create({
        data: { data: new Date("2026-08-10T00:00:00.000Z"), valor: 50.0, descricao: "c" },
      });

      const response = await request(app.server).get("/api/gastos");

      expect(response.status).toBe(200);
      expect(response.body.mes).toBe(8);
      expect(response.body.ano).toBe(2026);
      expect(response.body.gastos).toHaveLength(3);
      expect(response.body.gastos.map((g: { descricao: string }) => g.descricao)).toEqual([
        "b",
        "c",
        "a",
      ]);
      // cenário: o campo `data` de cada gasto na resposta está no formato
      // brasileiro dd/mm/aaaa, não em ISO.
      expect(response.body.gastos.map((g: { data: string }) => g.data)).toEqual([
        "20/08/2026",
        "10/08/2026",
        "05/08/2026",
      ]);
    });
  });

  describe("cenário: Listar gastos de um mês anterior, informado explicitamente, incluindo lançamentos retroativos", () => {
    const referenceDate = new Date("2026-08-12T00:00:00.000Z");
    const app = buildServer(prisma, () => referenceDate);

    beforeAll(async () => {
      await app.ready();
    });
    afterAll(async () => {
      await app.close();
    });

    it("retorna os 2 gastos do mês 6 e ano 2026, mesmo com o mês/ano corrente sendo 8/2026", async () => {
      await prisma.gasto.create({
        data: { data: new Date("2026-06-03T00:00:00.000Z"), valor: 30.0, descricao: null },
      });
      await prisma.gasto.create({
        data: { data: new Date("2026-06-18T00:00:00.000Z"), valor: 70.0, descricao: null },
      });

      const response = await request(app.server).get("/api/gastos?mes=6&ano=2026");

      expect(response.status).toBe(200);
      expect(response.body.mes).toBe(6);
      expect(response.body.ano).toBe(2026);
      expect(response.body.gastos).toHaveLength(2);
    });
  });

  describe("cenário: Listar gastos quando não há nenhum gasto registrado no mês/ano consultado (limite)", () => {
    const referenceDate = new Date("2026-08-12T00:00:00.000Z");
    const app = buildServer(prisma, () => referenceDate);

    beforeAll(async () => {
      await app.ready();
    });
    afterAll(async () => {
      await app.close();
    });

    it("retorna uma lista vazia com status HTTP 200", async () => {
      const response = await request(app.server).get("/api/gastos?mes=8&ano=2026");

      expect(response.status).toBe(200);
      expect(response.body.gastos).toEqual([]);
    });
  });

  describe("cenário: Gastos de outros meses não aparecem misturados na listagem do mês consultado", () => {
    const referenceDate = new Date("2026-08-12T00:00:00.000Z");
    const app = buildServer(prisma, () => referenceDate);

    beforeAll(async () => {
      await app.ready();
    });
    afterAll(async () => {
      await app.close();
    });

    it("retorna apenas o gasto do mês 8/2026, sem incluir o gasto do mês 7/2026", async () => {
      await prisma.gasto.create({
        data: { data: new Date("2026-08-08T00:00:00.000Z"), valor: 40.0, descricao: "mes 8" },
      });
      await prisma.gasto.create({
        data: { data: new Date("2026-07-08T00:00:00.000Z"), valor: 90.0, descricao: "mes 7" },
      });

      const response = await request(app.server).get("/api/gastos?mes=8&ano=2026");

      expect(response.status).toBe(200);
      expect(response.body.gastos).toHaveLength(1);
      expect(response.body.gastos[0].descricao).toBe("mes 8");
    });
  });
});
