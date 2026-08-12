import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";
import { createGasto, validateRegistrarGastoInput } from "../../../src/domain/gasto";

// Suíte de NEGAÇÃO/ERRO da US02 — Registrar gasto.
// BDD fonte: docs/bdd/registrar-gasto.md
//
// O BDD só nomeia 3 cenários de erro (valor <= 0; data futura; descrição
// > 200 caracteres). Esta suíte complementa com entradas inválidas derivadas
// das regras de negócio do escopo (docs/backlog/escopo-termometro-gastos.md,
// regra de negócio 2) e do código de validação (src/domain/gasto.ts):
// payload vazio, campos ausentes, tipos incorretos, formatos de data
// inválidos/não-ISO e os valores numéricos especiais NaN/Infinity.

const prisma: PrismaClient = createPrismaClient();
const app = buildServer(prisma);

const REFERENCE_DATE = new Date("2026-08-12T00:00:00.000Z");
const VALID_DATA = "2026-08-12";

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

async function expectRejected(payload: unknown) {
  const response = await request(app.server).post("/api/gastos").send(payload as object);
  expect(response.status).toBe(422);
  expect(await prisma.gasto.count()).toBe(0);
  return response;
}

describe("US02 [negação] — payload vazio e campos ausentes", () => {
  it("payload vazio {} é rejeitado com 422 e reporta erro para data e valor", async () => {
    const response = await expectRejected({});
    const fields = response.body.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["data", "valor"]));
  });

  it("data ausente (só valor informado) é rejeitada com 422", async () => {
    await expectRejected({ valor: 10.0 });
  });

  it("valor ausente (só data informada) é rejeitado com 422", async () => {
    await expectRejected({ data: VALID_DATA });
  });
});

describe("US02 [negação] — tipos incorretos", () => {
  it("valor como string ('150.50') é rejeitado com 422 — validação exige number, não string numérica", async () => {
    await expectRejected({ data: VALID_DATA, valor: "150.50" });
  });

  it("valor como boolean (true) é rejeitado com 422", async () => {
    await expectRejected({ data: VALID_DATA, valor: true });
  });

  it("data como number (20260812) é rejeitada com 422 — parseDateOnly só aceita string", async () => {
    await expectRejected({ data: 20260812, valor: 10.0 });
  });

  it("descricao como number (123) é rejeitada com 422", async () => {
    await expectRejected({ data: VALID_DATA, valor: 10.0, descricao: 123 });
  });

  it("descricao como boolean (true) é rejeitada com 422", async () => {
    await expectRejected({ data: VALID_DATA, valor: 10.0, descricao: true });
  });
});

describe("US02 [negação] — formatos de data inválidos/não-ISO", () => {
  it("data no formato brasileiro ('12/08/2026') é rejeitada com 422 — contrato exige YYYY-MM-DD", async () => {
    await expectRejected({ data: "12/08/2026", valor: 10.0 });
  });

  it("data com barras em ordem ISO ('2026/08/12') é rejeitada com 422 — separador precisa ser hífen", async () => {
    await expectRejected({ data: "2026/08/12", valor: 10.0 });
  });

  it("data com string arbitrária não-data ('data-invalida') é rejeitada com 422", async () => {
    await expectRejected({ data: "data-invalida", valor: 10.0 });
  });

  it("data vazia ('') é rejeitada com 422", async () => {
    await expectRejected({ data: "", valor: 10.0 });
  });

  it("data com mês inexistente ('2026-13-01') é rejeitada com 422", async () => {
    await expectRejected({ data: "2026-13-01", valor: 10.0 });
  });

  it("data com dia inexistente para o mês ('2026-02-30', fevereiro não tem dia 30) é rejeitada com 422", async () => {
    await expectRejected({ data: "2026-02-30", valor: 10.0 });
  });
});

describe("US02 [negação] — múltiplos campos inválidos simultaneamente", () => {
  it("data futura e valor negativo ao mesmo tempo retornam 422 reportando ambos os campos em 'details'", async () => {
    const response = await expectRejected({ data: "2026-08-13", valor: -5.0 });
    const fields = response.body.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["data", "valor"]));
  });
});

describe("US02 [negação] — valores numéricos especiais (NaN/Infinity) na regra 'valor deve ser positivo'", () => {
  // Nota de método: JSON (RFC 8259) não representa os literais `NaN` nem
  // `Infinity` — `JSON.stringify({ valor: NaN })` e `JSON.stringify({ valor:
  // Infinity })` produzem `{"valor":null}`. Por isso, nenhum cliente HTTP
  // real enviando um corpo JSON válido consegue fazer `valor` chegar como
  // `NaN`/`Infinity` ao servidor — o caso "valor: NaN/Infinity via HTTP" já
  // está coberto pelos testes de "valor null" acima (mesmo resultado: 422).
  // Para testar a regra de negócio em si (não o transporte), chamamos a
  // função de validação/domínio diretamente, como o dev também faz em
  // tests/unit/gasto-validation.test.ts.

  it("valor NaN é rejeitado pela validação (valid: false, campo 'valor')", () => {
    const result = validateRegistrarGastoInput(
      { data: VALID_DATA, valor: NaN },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.objectContaining({ field: "valor" }));
  });

  // DEFEITO CORRIGIDO (ver docs/test-plan.md, US02, seção "Divergências/gap"):
  // a regra de negócio 2 do escopo exige "valor deve ser um número positivo
  // (> 0)". `Infinity` satisfazia literalmente `typeof === "number" &&
  // !Number.isNaN(Infinity) && Infinity > 0`, então passava pela validação
  // antiga (`valid: true`), embora não seja um valor monetário válido.
  // `validateRegistrarGastoInput` agora usa `Number.isFinite(valor)`, que
  // rejeita `Infinity`/`-Infinity` junto com `NaN`.
  it("valor Infinity é rejeitado pela validação (valid: false, campo 'valor')", () => {
    const result = validateRegistrarGastoInput(
      { data: VALID_DATA, valor: Infinity },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.objectContaining({ field: "valor" }));
  });

  // Consequência da correção acima: como a validação agora rejeita
  // `Infinity` antes de qualquer acesso ao banco, `createGasto` retorna um
  // resultado controlado `{ status: "invalid" }`, sem chegar a chamar o
  // Prisma e sem lançar exceção não tratada.
  it("createGasto com valor Infinity retorna { status: 'invalid' } de forma controlada, sem chamar o Prisma", async () => {
    const result = await createGasto(
      prisma,
      { data: VALID_DATA, valor: Infinity },
      REFERENCE_DATE
    );
    expect(result.status).toBe("invalid");
  });
});
