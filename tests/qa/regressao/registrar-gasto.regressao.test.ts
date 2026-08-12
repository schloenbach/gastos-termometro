import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de REGRESSÃO da US02 — Registrar gasto.
// BDD fonte: docs/bdd/registrar-gasto.md
// Regras de negócio: docs/backlog/escopo-termometro-gastos.md, regra 2 (Gastos)
//
// Objetivo: revalidar, via API HTTP (Supertest), o CONTRATO DE RESPOSTA de
// POST /api/gastos e o CONTRATO DE ERRO de validação — não repete os asserts
// já feitos por tests/unit/registrar-gasto.test.ts (que cobre os cenários
// literais do BDD). Esta suíte deve ser reexecutada sempre que:
//   - os campos retornados pelo objeto Gasto mudarem (ex.: remover/renomear
//     `id`, `data`, `valor`, `descricao`, `createdAt`);
//   - o formato/estrutura do corpo de erro de validação (422) mudar (campos
//     `error`, `message`, `details[].field`, `details[].message`);
//   - a regra de "o gasto pertence ao mês/ano derivado da sua própria data,
//     não da data da requisição" (lançamento retroativo entre meses) mudar.
//
// Contrato de resposta é especialmente sensível porque será consumido
// futuramente pela tela principal (US09) e pela listagem de gastos (US04).

const prisma: PrismaClient = createPrismaClient();
const app = buildServer(prisma);

function isoDateUTC(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Converte uma data ISO ("YYYY-MM-DD") para o formato brasileiro dd/mm/aaaa
// esperado no campo `data` das respostas da API (ver
// docs/backlog/escopo-termometro-gastos.md, regra de negócio 4 — revisada).
function isoParaBr(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

const now = new Date();
const todayStr = isoDateUTC(now);
const todayBr = isoParaBr(todayStr);
// Dia 10 de um mês anterior ao corrente, evitando problemas de "dia inexistente".
const previousMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 10));
const previousMonthStr = isoDateUTC(previousMonthDate);
const previousMonthBr = isoParaBr(previousMonthStr);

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

describe("US02 [regressão] — contrato de resposta de POST /api/gastos", () => {
  it("BDD: 'Registrar gasto válido com descrição' — resposta 201 contém id, data, valor, descricao e createdAt com os tipos esperados", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: todayStr, valor: 150.5, descricao: "Supermercado" });

    expect(response.status).toBe(201);
    expect(response.body).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        data: expect.any(String),
        valor: 150.5,
        descricao: "Supermercado",
        createdAt: expect.any(String),
      })
    );
    // A data retornada deve estar no formato brasileiro dd/mm/aaaa, não em
    // ISO (contrato revisado — ver regra de negócio 4 do escopo).
    expect(response.body.data).toBe(todayBr);
  });

  it("BDD: 'Registrar gasto sem descrição' — resposta 201 mantém descricao explicitamente null (não omite o campo)", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: todayStr, valor: 50.0 });

    expect(response.status).toBe(201);
    expect(response.body).toHaveProperty("descricao", null);
  });

  it("corpo de erro de validação (422) mantém estrutura estável: error, message e details[] com field/message", async () => {
    const response = await request(app.server).post("/api/gastos").send({ valor: -5.0 });

    expect(response.status).toBe(422);
    expect(response.body).toEqual(
      expect.objectContaining({
        error: "validation_error",
        message: expect.any(String),
        details: expect.arrayContaining([
          expect.objectContaining({ field: expect.any(String), message: expect.any(String) }),
        ]),
      })
    );
  });
});

describe("US02 [regressão] — regra sensível: pertencimento do gasto ao mês/ano da sua própria data", () => {
  it("BDD: 'Registrar gasto retroativo com data de um mês anterior ao corrente' — a data persistida e retornada é exatamente a enviada, sem normalização para o mês/ano corrente da requisição", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: previousMonthStr, valor: 80.0 });

    expect(response.status).toBe(201);
    expect(response.body.data).toBe(previousMonthBr);
    expect(response.body.data).not.toBe(todayBr);

    // Confirma também a nível de persistência (não só o retorno HTTP), pois o
    // pertencimento a um mês/ano (regra de negócio 2) é sempre derivado do
    // campo `data` armazenado, consumido futuramente por US03/US04.
    const created = await prisma.gasto.findUnique({ where: { id: response.body.id } });
    expect(isoDateUTC(created!.data)).toBe(previousMonthStr);
  });

  it("dois gastos no mesmo mês/ano da requisição, mas com datas de meses diferentes, permanecem cada um associado ao seu próprio mês (contagem total não mistura os dois)", async () => {
    const respAtual = await request(app.server)
      .post("/api/gastos")
      .send({ data: todayStr, valor: 100.0 });
    const respRetroativo = await request(app.server)
      .post("/api/gastos")
      .send({ data: previousMonthStr, valor: 200.0 });

    expect(respAtual.status).toBe(201);
    expect(respRetroativo.status).toBe(201);
    expect(await prisma.gasto.count()).toBe(2);

    const gastoAtual = await prisma.gasto.findUnique({ where: { id: respAtual.body.id } });
    const gastoRetroativo = await prisma.gasto.findUnique({ where: { id: respRetroativo.body.id } });
    expect(isoDateUTC(gastoAtual!.data)).toBe(todayStr);
    expect(isoDateUTC(gastoRetroativo!.data)).toBe(previousMonthStr);
  });
});
