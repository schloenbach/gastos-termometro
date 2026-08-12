import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte EXPLORATÓRIA/LIMITE da US01 — Definir meta de gastos de um mês/ano.
// BDD fonte: docs/bdd/definir-meta-mensal.md
//
// Cada teste documenta a HIPÓTESE testada e o resultado observado, indo além
// dos exemplos literais do BDD para explorar os limites exatos das regras de
// negócio descritas em docs/backlog/escopo-termometro-gastos.md (regra 1).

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

describe("US01 [exploratório/limite] — bordas exatas do intervalo válido de mes", () => {
  // O BDD só cobre os valores INVÁLIDOS nas bordas (mes=0 e mes=13). Os
  // valores VÁLIDOS exatamente nas bordas (mes=1 e mes=12) não têm cenário
  // BDD nomeado. Hipótese: por a regra ser "mes inteiro entre 1 e 12
  // inclusive", ambos os extremos devem ser aceitos.
  it("HIPÓTESE: mes=1 (limite inferior válido, janeiro) é aceito — resultado observado: aceito (201)", async () => {
    const response = await request(app.server)
      .post("/api/metas")
      .send({ mes: 1, ano: 2026, valor: 100 });
    expect(response.status).toBe(201);
  });

  it("HIPÓTESE: mes=12 (limite superior válido, dezembro) é aceito — resultado observado: aceito (201)", async () => {
    const response = await request(app.server)
      .post("/api/metas")
      .send({ mes: 12, ano: 2026, valor: 100 });
    expect(response.status).toBe(201);
  });
});

describe("US01 [exploratório] — piso real do valor da meta", () => {
  // O cenário BDD "menor valor positivo permitido (limite)" usa 0.01 como
  // EXEMPLO, mas a regra de negócio documentada é apenas "valor > 0" (regra
  // 1 do escopo), sem menção a 0.01 como piso mínimo. Hipótese: valores
  // ainda menores que 0.01 (ex.: 0.001) também devem ser aceitos, pois a
  // implementação (src/domain/meta.ts) só verifica `valor <= 0`, não um piso
  // fixo de centavo.
  it("HIPÓTESE: valor 0.001 (menor que o exemplo 0.01 do BDD) é aceito — resultado observado: aceito (201), confirmando que a regra é 'valor > 0' e não 'valor >= 0.01'", async () => {
    const response = await request(app.server)
      .post("/api/metas")
      .send({ mes: 8, ano: 2026, valor: 0.001 });
    expect(response.status).toBe(201);
    expect(response.body.valor).toBe(0.001);
  });
});

describe("US01 [exploratório] — ausência deliberada de validação de faixa de 'ano'", () => {
  // Decisão de escopo já registrada e confirmada: o dev não implementou a
  // validação de faixa de `ano` (2000 a ano atual + 5) mencionada no
  // documento de escopo, pois o BDD da US01 não tem cenário para isso. Este
  // teste NÃO reporta bug/gap — apenas documenta e trava (como rede de
  // segurança de regressão) o comportamento atual: qualquer ano inteiro,
  // mesmo fora de uma faixa "razoável", é aceito hoje.
  it("HIPÓTESE: ano fora de qualquer faixa razoável (ano=1 e ano=9999) é aceito hoje, pois não há validação de faixa implementada — resultado observado: aceito (201) em ambos os casos", async () => {
    const respAnoBaixo = await request(app.server)
      .post("/api/metas")
      .send({ mes: 5, ano: 1, valor: 100 });
    const respAnoAlto = await request(app.server)
      .post("/api/metas")
      .send({ mes: 6, ano: 9999, valor: 100 });

    expect(respAnoBaixo.status).toBe(201);
    expect(respAnoAlto.status).toBe(201);
  });
});
