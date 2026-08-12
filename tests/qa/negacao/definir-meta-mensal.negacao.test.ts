import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de NEGAÇÃO/ERRO da US01 — Definir meta de gastos de um mês/ano.
// BDD fonte: docs/bdd/definir-meta-mensal.md
//
// O BDD só descreve dois cenários de erro explícitos (valor <= 0 e mes fora
// de 1-12). Esta suíte complementa com entradas inválidas derivadas das
// regras de negócio do escopo (docs/backlog/escopo-termometro-gastos.md,
// regra de negócio 1) e do código de validação (src/domain/meta.ts):
// campos ausentes, tipos errados, valores nulos, mes/ano fracionários e
// payload vazio. Nenhum destes casos tem cenário BDD nomeado — são deduzidos
// das regras "mes deve ser inteiro entre 1 e 12", "ano deve ser inteiro" e
// "valor deve ser number > 0".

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

async function expectRejected(payload: unknown) {
  const response = await request(app.server).post("/api/metas").send(payload as object);
  expect(response.status).toBe(422);
  expect(await prisma.metaMensal.count()).toBe(0);
  return response;
}

describe("US01 [negação] — payload vazio e campos ausentes", () => {
  it("payload vazio {} é rejeitado com 422 e reporta erro para mes, ano e valor", async () => {
    const response = await expectRejected({});
    const fields = response.body.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["mes", "ano", "valor"]));
  });

  it("mes ausente é rejeitado com 422", async () => {
    await expectRejected({ ano: 2026, valor: 100 });
  });

  it("ano ausente é rejeitado com 422", async () => {
    await expectRejected({ mes: 8, valor: 100 });
  });

  it("valor ausente é rejeitado com 422", async () => {
    await expectRejected({ mes: 8, ano: 2026 });
  });
});

describe("US01 [negação] — tipos incorretos (string em vez de number)", () => {
  it("mes como string numérica ('8') é rejeitado com 422 — validação é de tipo, não só de valor", async () => {
    await expectRejected({ mes: "8", ano: 2026, valor: 100 });
  });

  it("ano como string numérica ('2026') é rejeitado com 422", async () => {
    await expectRejected({ mes: 8, ano: "2026", valor: 100 });
  });

  it("valor como string ('100.00') é rejeitado com 422", async () => {
    await expectRejected({ mes: 8, ano: 2026, valor: "100.00" });
  });

  it("valor como boolean (true) é rejeitado com 422", async () => {
    await expectRejected({ mes: 8, ano: 2026, valor: true });
  });
});

describe("US01 [negação] — valores nulos", () => {
  it("mes null é rejeitado com 422", async () => {
    await expectRejected({ mes: null, ano: 2026, valor: 100 });
  });

  it("ano null é rejeitado com 422", async () => {
    await expectRejected({ mes: 8, ano: null, valor: 100 });
  });

  it("valor null é rejeitado com 422", async () => {
    await expectRejected({ mes: 8, ano: 2026, valor: null });
  });
});

describe("US01 [negação] — mes/ano fracionários (não inteiros)", () => {
  it("mes decimal/fracionário (8.5) é rejeitado com 422", async () => {
    await expectRejected({ mes: 8.5, ano: 2026, valor: 100 });
  });

  it("ano decimal/fracionário (2026.5) é rejeitado com 422 — mesmo sem validação de faixa, ano continua exigindo ser inteiro", async () => {
    await expectRejected({ mes: 8, ano: 2026.5, valor: 100 });
  });
});

describe("US01 [negação] — valor negativo extremo e múltiplos campos inválidos", () => {
  it("valor muito negativo (-1000000) é rejeitado com 422 e não persiste nada", async () => {
    await expectRejected({ mes: 8, ano: 2026, valor: -1000000 });
  });

  it("mes e valor simultaneamente inválidos retornam 422 reportando ambos os campos em 'details'", async () => {
    const response = await expectRejected({ mes: 13, ano: 2026, valor: -5 });
    const fields = response.body.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["mes", "valor"]));
  });
});
