import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";
import { validateRegistrarGastoInput } from "../../../src/domain/gasto";

// Suíte EXPLORATÓRIA/LIMITE da US02 — Registrar gasto.
// BDD fonte: docs/bdd/registrar-gasto.md
//
// Cada teste documenta a HIPÓTESE testada e o resultado observado, indo além
// dos exemplos literais do BDD para explorar os limites exatos das regras de
// negócio descritas em docs/backlog/escopo-termometro-gastos.md (regra 2).

const prisma: PrismaClient = createPrismaClient();
const app = buildServer(prisma);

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

describe("US02 [exploratório] — fronteira de 'data futura' e uso de UTC no cálculo do dia atual", () => {
  // A implementação (src/domain/gasto.ts, startOfUtcDay) trunca a data de
  // referência para meia-noite UTC antes de comparar com a data do gasto —
  // ou seja, a hora exata em que a requisição chega (23h59 UTC vs. 00h01
  // UTC do mesmo dia) não deveria mudar o resultado, pois só o "dia UTC" é
  // considerado, nunca a hora. Hipótese: um `referenceDate` de
  // "2026-08-12T23:59:59.999Z" (fim do dia) trata "2026-08-12" como hoje
  // (aceito) e "2026-08-13" como amanhã (rejeitado) — igual a um
  // `referenceDate` de "2026-08-12T00:00:00.001Z" (início do dia). Isso
  // confirma que o sistema não depende de fuso horário do cliente: só
  // importa o dia calendário em UTC do servidor no momento da validação.
  it("HIPÓTESE: hora exata dentro do mesmo dia UTC (23:59:59 vs 00:00:01) não muda o resultado da regra de 'sem data futura' — resultado observado: comportamento idêntico em ambos os horários", () => {
    const refFimDoDia = new Date("2026-08-12T23:59:59.999Z");
    const refInicioDoDia = new Date("2026-08-12T00:00:00.001Z");

    const hojeComRefFim = validateRegistrarGastoInput({ data: "2026-08-12", valor: 10 }, refFimDoDia);
    const hojeComRefInicio = validateRegistrarGastoInput(
      { data: "2026-08-12", valor: 10 },
      refInicioDoDia
    );
    const amanhaComRefFim = validateRegistrarGastoInput({ data: "2026-08-13", valor: 10 }, refFimDoDia);
    const amanhaComRefInicio = validateRegistrarGastoInput(
      { data: "2026-08-13", valor: 10 },
      refInicioDoDia
    );

    expect(hojeComRefFim.valid).toBe(true);
    expect(hojeComRefInicio.valid).toBe(true);
    expect(amanhaComRefFim.valid).toBe(false);
    expect(amanhaComRefInicio.valid).toBe(false);
  });

  it("HIPÓTESE: o último instante do dia anterior em UTC (23:59:59.999Z de ontem) ainda é tratado como 'ontem', então uma data de hoje continua sendo futura para essa referência — resultado observado: rejeitado (comportamento correto de fronteira)", () => {
    // referenceDate é literalmente 1ms antes da meia-noite UTC de hoje —
    // ou seja, para o servidor, "agora" ainda é o dia 11, então o dia 12
    // (amanhã, do ponto de vista dessa referência) deve ser rejeitado.
    const umMsAntesDeHoje = new Date("2026-08-11T23:59:59.999Z");
    const result = validateRegistrarGastoInput({ data: "2026-08-12", valor: 10 }, umMsAntesDeHoje);
    expect(result.valid).toBe(false);
  });
});

describe("US02 [exploratório] — precisão numérica do valor do gasto", () => {
  // O BDD usa exemplos com 2 casas decimais (padrão de moeda: "150.50").
  // Hipótese: como `valor` é um Float (Prisma) sem arredondamento explícito
  // no domínio, valores com muito mais casas decimais do que o usual para
  // R$ são aceitos e persistidos sem truncamento, dentro da precisão de
  // ponto flutuante do JavaScript/SQLite.
  it("HIPÓTESE: valor com 15 casas decimais (1.123456789123456) é aceito e devolvido sem arredondamento — resultado observado: aceito (201), valor preservado com a mesma precisão", async () => {
    const response = await request(app.server)
      .post("/api/gastos")
      .send({ data: "2026-08-12", valor: 1.123456789123456 });

    expect(response.status).toBe(201);
    expect(response.body.valor).toBe(1.123456789123456);
  });
});

describe("US02 [exploratório] — descrição com 0 caracteres vs. descrição omitida", () => {
  // GAP RESOLVIDO (ver docs/test-plan.md, US02, seção "Divergências/gap" e
  // docs/backlog/escopo-termometro-gastos.md, regra de negócio 2, "Decisão
  // de ambiguidade" sobre normalização de descrição vazia): o PM formalizou
  // que uma descrição enviada explicitamente como "" deve ser tratada
  // exatamente como se o campo tivesse sido omitido, sendo normalizada para
  // `null` na camada de domínio antes da persistência (ver
  // docs/bdd/registrar-gasto.md, cenário "Registrar gasto com descrição
  // enviada como string vazia"). Este teste, que antes documentava o gap
  // (comportamentos distintos entre "" e omitido), foi atualizado para
  // confirmar a regra agora definida: ambos os casos resultam em
  // `descricao: null`.
  it("descricao: '' (string vazia) é normalizada para null, tornando-se indistinguível de omitir o campo — resultado observado: confirmado, ambos persistem/retornam null", async () => {
    const comStringVazia = await request(app.server)
      .post("/api/gastos")
      .send({ data: "2026-08-12", valor: 10, descricao: "" });
    const semDescricao = await request(app.server)
      .post("/api/gastos")
      .send({ data: "2026-08-12", valor: 10 });

    expect(comStringVazia.status).toBe(201);
    expect(semDescricao.status).toBe(201);
    expect(comStringVazia.body.descricao).toBeNull();
    expect(semDescricao.body.descricao).toBeNull();
  });
});
