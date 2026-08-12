import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../src/server";
import { createPrismaClient } from "../../src/domain/prisma";

// Testes da US03 — Visualizar status do termômetro de um mês/ano.
// Fonte: docs/bdd/visualizar-termometro.md
//
// O BDD descreve cenários com um "hoje" específico para cada caso (ex: "hoje
// é o dia 15", "hoje é o último dia do mês"). Para tornar os testes
// determinísticos independentemente da data real de execução, `buildServer`
// aceita uma `referenceDate` injetável (função) que representa o "agora" do
// servidor apenas para a rota de termômetro — ver src/server.ts.
//
// Nota de adaptação: o BDD descreve o "mês 8" com "30 dias" no cenário de
// status verde/amarelo, mas agosto tem 31 dias no calendário real. Como a
// regra de negócio exige o uso do total real de dias do mês (ver
// docs/backlog/escopo-termometro-gastos.md, regra 3), esses dois cenários
// foram reproduzidos em setembro/2026 (mês real de 30 dias) para preservar
// exatamente os percentuais descritos no BDD (dia 15 de 30 = 50%), sem
// alterar a lógica de negócio.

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

describe("US03 — Visualizar status do termômetro de um mês/ano", () => {
  describe("cenário: Status verde do mês corrente, consultado sem informar mês/ano (padrão)", () => {
    // "hoje" = 15/09/2026 (setembro tem 30 dias) => mês/ano corrente = 9/2026
    const referenceDate = new Date("2026-09-15T00:00:00.000Z");
    const app = buildServer(prisma, () => referenceDate);

    beforeAll(async () => {
      await app.ready();
    });
    afterAll(async () => {
      await app.close();
    });

    it("retorna status verde assumindo o mês/ano corrente como referência", async () => {
      await prisma.metaMensal.create({ data: { mes: 9, ano: 2026, valor: 1000.0 } });
      await prisma.gasto.create({
        data: { data: new Date("2026-09-05T00:00:00.000Z"), valor: 400.0, descricao: null },
      });

      const response = await request(app.server).get("/api/termometro");

      expect(response.status).toBe(200);
      expect(response.body.mes).toBe(9);
      expect(response.body.ano).toBe(2026);
      expect(response.body.status).toBe("verde");
      expect(response.body.percentualMetaGasta).toBe(40.0);
      expect(response.body.percentualMesDecorrido).toBe(50.0);
    });
  });

  describe("cenário: Status amarelo no limite exato de tolerância (borda), informando mês/ano explicitamente", () => {
    const referenceDate = new Date("2026-09-15T00:00:00.000Z");
    const app = buildServer(prisma, () => referenceDate);

    beforeAll(async () => {
      await app.ready();
    });
    afterAll(async () => {
      await app.close();
    });

    it("retorna status amarelo quando a diferença é exatamente 15 pontos percentuais", async () => {
      await prisma.metaMensal.create({ data: { mes: 9, ano: 2026, valor: 1000.0 } });
      await prisma.gasto.create({
        data: { data: new Date("2026-09-05T00:00:00.000Z"), valor: 650.0, descricao: null },
      });

      const response = await request(app.server).get("/api/termometro?mes=9&ano=2026");

      expect(response.status).toBe(200);
      expect(response.body.status).toBe("amarelo");
      expect(response.body.percentualMetaGasta).toBe(65.0);
      expect(response.body.percentualMesDecorrido).toBe(50.0);
    });
  });

  describe("cenário: Status vermelho quando a meta já foi 100% consumida, mesmo com o ritmo aparentemente favorável", () => {
    // "hoje" = último dia do mês 8/2026 (31/08/2026) => 100% do mês decorrido
    const referenceDate = new Date("2026-08-31T00:00:00.000Z");
    const app = buildServer(prisma, () => referenceDate);

    beforeAll(async () => {
      await app.ready();
    });
    afterAll(async () => {
      await app.close();
    });

    it("retorna status vermelho e percentual da meta gasta igual a 100.0", async () => {
      await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1000.0 } });
      await prisma.gasto.create({
        data: { data: new Date("2026-08-10T00:00:00.000Z"), valor: 1000.0, descricao: null },
      });

      const response = await request(app.server).get("/api/termometro?mes=8&ano=2026");

      expect(response.status).toBe(200);
      expect(response.body.status).toBe("vermelho");
      expect(response.body.percentualMetaGasta).toBe(100.0);
    });
  });

  describe('cenário: Gasto lançado retroativamente em um mês anterior conta no termômetro daquele mês, não do mês corrente', () => {
    // mês/ano corrente = 8/2026, alinhado à data real do servidor usada pela
    // rota de gastos (registrar gasto usa sempre a data real, não a
    // referenceDate injetada aqui, por isso a data retroativa (20/06/2026)
    // precisa continuar sendo passada em relação a "hoje" real).
    const referenceDate = new Date("2026-08-12T00:00:00.000Z");
    const app = buildServer(prisma, () => referenceDate);

    beforeAll(async () => {
      await app.ready();
    });
    afterAll(async () => {
      await app.close();
    });

    it("gasto retroativo aparece no termômetro do mês 6/2026 e não no mês corrente 8/2026", async () => {
      await prisma.metaMensal.create({ data: { mes: 6, ano: 2026, valor: 500.0 } });
      await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1000.0 } });

      const postResponse = await request(app.server)
        .post("/api/gastos")
        .send({ data: "2026-06-20", valor: 300.0 });
      expect(postResponse.status).toBe(201);

      const termometroMesAnterior = await request(app.server).get(
        "/api/termometro?mes=6&ano=2026"
      );
      expect(termometroMesAnterior.status).toBe(200);
      expect(termometroMesAnterior.body.percentualMetaGasta).toBe(60.0);
      expect(termometroMesAnterior.body.percentualMesDecorrido).toBe(100.0);

      const termometroMesCorrente = await request(app.server).get(
        "/api/termometro?mes=8&ano=2026"
      );
      expect(termometroMesCorrente.status).toBe(200);
      expect(termometroMesCorrente.body.totalGasto).toBe(0);
      expect(termometroMesCorrente.body.percentualMetaGasta).toBe(0);
    });
  });

  describe('cenário: Estado "sem meta" quando não há meta cadastrada para o mês/ano consultado', () => {
    const referenceDate = new Date("2026-08-12T00:00:00.000Z");
    const app = buildServer(prisma, () => referenceDate);

    beforeAll(async () => {
      await app.ready();
    });
    afterAll(async () => {
      await app.close();
    });

    it("retorna estado sem_meta com HTTP 200 e sem cálculo de percentuais", async () => {
      await prisma.gasto.create({
        data: { data: new Date("2026-08-05T00:00:00.000Z"), valor: 100.0, descricao: null },
      });

      const response = await request(app.server).get("/api/termometro?mes=8&ano=2026");

      expect(response.status).toBe(200);
      expect(response.body.status).toBe("sem_meta");
      expect(response.body.percentualMetaGasta).toBeUndefined();
      expect(response.body.percentualMesDecorrido).toBeUndefined();
    });
  });

  describe("validação de parâmetros mes/ano da consulta", () => {
    const referenceDate = new Date("2026-08-12T00:00:00.000Z");
    const app = buildServer(prisma, () => referenceDate);

    beforeAll(async () => {
      await app.ready();
    });
    afterAll(async () => {
      await app.close();
    });

    it("rejeita quando apenas um dos parâmetros (mes) é informado, sem ano", async () => {
      const response = await request(app.server).get("/api/termometro?mes=8");
      expect(response.status).toBe(422);
    });

    it("rejeita quando mes está fora do intervalo válido (1 a 12)", async () => {
      const response = await request(app.server).get("/api/termometro?mes=13&ano=2026");
      expect(response.status).toBe(422);
    });
  });
});
