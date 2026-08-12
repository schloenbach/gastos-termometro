import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../src/server";
import { createPrismaClient } from "../../src/domain/prisma";

// Testes da US02 — Registrar gasto.
// Fonte: docs/bdd/registrar-gasto.md
// Usa o mesmo banco SQLite configurado em DATABASE_URL (.env), limpando a
// tabela Gasto antes de cada teste para garantir isolamento.
//
// Como a rota usa a data real do servidor (new Date()) para a regra de "sem
// data futura", as datas usadas nos testes são calculadas dinamicamente em
// relação a "agora" (UTC), em vez de datas fixas — garantindo que os testes
// sejam válidos em qualquer dia em que forem executados.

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

function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

const now = new Date();
const todayStr = isoDateUTC(now);
const tomorrowStr = isoDateUTC(addUtcDays(now, 1));
// Dia 15 de um mês anterior ao corrente, evitando problemas de "dia inexistente".
const previousMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15));
const previousMonthStr = isoDateUTC(previousMonthDate);
const currentMonth = now.getUTCMonth() + 1;
const currentYear = now.getUTCFullYear();

// Data no passado (dia 5 de dois meses atrás), usada para testar a conversão
// do formato de entrada (ISO) para o formato de saída (brasileiro).
const formattingSampleDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 5));
const formattingSampleStr = isoDateUTC(formattingSampleDate);
const formattingSampleBr = isoParaBr(formattingSampleStr);

// Dia 5 de janeiro do ano anterior: garante dia e mês de um único dígito
// (05 e 01), sempre no passado, para testar o zero à esquerda na resposta.
const singleDigitDate = new Date(Date.UTC(now.getUTCFullYear() - 1, 0, 5));
const singleDigitStr = isoDateUTC(singleDigitDate);
const singleDigitBr = isoParaBr(singleDigitStr);

const DESCRICAO_200 = "a".repeat(200);
const DESCRICAO_201 = "a".repeat(201);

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

describe("US02 — Registrar gasto", () => {
  it("cenário: Registrar gasto válido com descrição", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: todayStr, valor: 150.5, descricao: "Supermercado" });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ valor: 150.5, descricao: "Supermercado" });
    // cenário: o campo `data` na resposta está no formato brasileiro
    // dd/mm/aaaa, não em ISO.
    expect(response.body.data).toBe(isoParaBr(todayStr));

    const total = await prisma.gasto.count();
    expect(total).toBe(1);
  });

  it("cenário: Registrar gasto sem descrição, por ser um campo opcional", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: todayStr, valor: 50.0 });

    expect(response.status).toBe(201);
    expect(response.body.descricao).toBeNull();
  });

  it("cenário: Resposta converte a data de entrada em ISO para o formato brasileiro na saída", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: formattingSampleStr, valor: 60.0 });

    expect(response.status).toBe(201);
    expect(response.body.data).toBe(formattingSampleBr);
    expect(response.body.data).not.toBe(formattingSampleStr);
    expect(response.body.data).not.toBe(`${formattingSampleStr}T00:00:00.000Z`);
  });

  it("cenário: Data com dia e mês de um dígito é retornada com zero à esquerda na resposta (borda de formatação)", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: singleDigitStr, valor: 15.0 });

    expect(response.status).toBe(201);
    expect(response.body.data).toBe(singleDigitBr);
    expect(response.body.data).not.toMatch(/^\d\/\d\//);
  });

  it("cenário: Registrar gasto com data igual à data atual do servidor (limite)", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: todayStr, valor: 10.0 });

    expect(response.status).toBe(201);
  });

  it("cenário: Registrar gasto retroativo com data de um mês anterior ao corrente", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: previousMonthStr, valor: 80.0 });

    expect(response.status).toBe(201);

    const created = await prisma.gasto.findFirst({ where: { valor: 80.0 } });
    expect(created).not.toBeNull();
    // O gasto pertence ao mês/ano da sua própria data (mês anterior), não ao
    // mês/ano corrente da requisição — a data é persistida exatamente como
    // enviada, sem normalização para o mês corrente.
    const createdDate = created!.data;
    expect(isoDateUTC(createdDate)).toBe(previousMonthStr);
    expect(isoDateUTC(createdDate)).not.toBe(todayStr);
  });

  it("cenário: Registrar gasto com descrição enviada como string vazia", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: todayStr, valor: 40.0, descricao: "" });

    expect(response.status).toBe(201);
    expect(response.body.descricao).toBeNull();

    const created = await prisma.gasto.findFirst({ where: { valor: 40.0 } });
    expect(created).not.toBeNull();
    expect(created!.descricao).toBeNull();
  });

  it("cenário: Registrar gasto com descrição no limite máximo de 200 caracteres", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: todayStr, valor: 30.0, descricao: DESCRICAO_200 });

    expect(response.status).toBe(201);
    expect(response.body.descricao).toHaveLength(200);
  });

  it("cenário: Rejeitar gasto com valor zero ou negativo", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: todayStr, valor: -5.0 });

    expect(response.status).toBe(422);

    const total = await prisma.gasto.count();
    expect(total).toBe(0);
  });

  it("cenário: Rejeitar gasto com data futura, mesmo com o lançamento retroativo entre meses permitido", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: tomorrowStr, valor: 20.0 });

    expect(response.status).toBe(422);

    const total = await prisma.gasto.count();
    expect(total).toBe(0);
  });

  it("cenário: Rejeitar gasto com data futura em um mês seguinte ao corrente (cruzando meses)", async () => {
    const nextMonthDate = new Date(Date.UTC(currentYear, currentMonth, 1)); // mês seguinte, dia 1
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: isoDateUTC(nextMonthDate), valor: 20.0 });

    expect(response.status).toBe(422);

    const total = await prisma.gasto.count();
    expect(total).toBe(0);
  });

  it("cenário: Rejeitar gasto com descrição acima do limite de 200 caracteres", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: todayStr, valor: 30.0, descricao: DESCRICAO_201 });

    expect(response.status).toBe(422);

    const total = await prisma.gasto.count();
    expect(total).toBe(0);
  });
});
