import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de NEGAÇÃO/ERRO da US08 — Remover meta de um mês/ano.
// BDD fonte: docs/bdd/remover-meta-mensal.md
//
// O BDD nomeia 1 cenário de erro literal (mês/ano sem meta cadastrada). Esta
// suíte complementa com: mes/ano no path com tipo/formato inesperado,
// idempotência do 404 na segunda tentativa de remover o mesmo mês/ano, e
// concorrência simples (editar (PUT, US05) um mês/ano que acabou de ser
// removido).
//
// DEFEITO REAL CORRIGIDO (ver docs/test-plan.md, US08, seção 1, para o
// histórico completo do defeito original): a rota DELETE
// /api/metas/:mes/:ano agora valida `mes`/`ano` do path (via
// `validateMesAnoInput`) ANTES de chamar `deleteMetaMensal`, no mesmo
// contrato de erro (422, "validation_error") já usado por
// PUT /api/metas/:mes/:ano (US05) para path params malformados. Antes da
// correção, um segmento não numérico (ex.: "abc") virava `NaN` via
// `Number(...)` e era repassado direto ao Prisma, que rejeitava com uma
// `PrismaClientValidationError` NÃO TRATADA, convertida pelo Fastify em HTTP
// 500. Os dois testes abaixo, que antes usavam `it.fails` para documentar o
// defeito sem quebrar a suíte, agora são testes normais que confirmam o
// comportamento correto (422 controlado, nunca 500).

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

describe("US08 [negação] — CORRIGIDO: mes/ano não numéricos no path retornam 422 controlado, não 500", () => {
  it("DELETE /api/metas/abc/2026 retorna 422 (validation_error), não 500 (PrismaClientValidationError)", async () => {
    const response = await request(app.server).delete("/api/metas/abc/2026");

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ error: "validation_error" });
  });

  it("DELETE /api/metas/8/abc retorna 422 (validation_error), não 500 (PrismaClientValidationError)", async () => {
    const response = await request(app.server).delete("/api/metas/8/abc");

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ error: "validation_error" });
  });
});

describe("US08 [negação] — mes fora do intervalo de negócio (1-12) agora é 422, consistente com PUT (US05)", () => {
  // Nota (atualizado após a correção do defeito): a validação usada por
  // DELETE (`validateMesAnoInput`) é a mesma validação estrutural/de faixa
  // de `mes` reaproveitada por PUT/POST (`validateDefinirMetaInput`). Antes
  // da correção, `mes=13` (inteiro válido, porém fora de 1-12) não crashava
  // e retornava 404 (a rota não validava faixa nenhuma, só repassava ao
  // Prisma). Agora, para ficar consistente com o mesmo contrato de erro já
  // usado por PUT /api/metas/:mes/:ano para esse mesmo valor, `mes=13`
  // passa a ser rejeitado com 422 antes mesmo de consultar o banco.
  it("mes=13 (inteiro válido, porém fora do intervalo de negócio 1-12) retorna 422, igual ao comportamento já existente em PUT", async () => {
    const response = await request(app.server).delete("/api/metas/13/2026");

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({ error: "validation_error" });
  });
});

describe("US08 [negação] — ano estruturalmente válido (inteiro), mesmo fora de qualquer faixa razoável, não crasha", () => {
  // `ano` não tem validação de faixa (mesma decisão de produto já registrada
  // nas US01/US03/US05) — só precisa ser um número inteiro. Um `ano`
  // estruturalmente válido, porém sem meta cadastrada, deve continuar
  // retornando 404 controlado, sem crash, contrastando com o caso de `mes`
  // ou `ano` não numéricos (NaN), que agora retornam 422 (ver suíte acima).
  it("ano=9999 (inteiro válido, fora de qualquer faixa razoável, mas NÃO NaN) não crasha: retorna 404 controlado, igual a qualquer outro mês/ano sem meta", async () => {
    const response = await request(app.server).delete("/api/metas/8/9999");

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ error: "meta_nao_encontrada" });
  });
});

describe("US08 [negação] — idempotência do 404 na segunda tentativa de remover o mesmo recurso", () => {
  it("remover a mesma meta duas vezes: primeira tentativa retorna 204, segunda tentativa (recurso já removido) retorna 404, não 204 novamente", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const primeiraRemocao = await request(app.server).delete("/api/metas/8/2026");
    const segundaRemocao = await request(app.server).delete("/api/metas/8/2026");

    expect(primeiraRemocao.status).toBe(204);
    expect(segundaRemocao.status).toBe(404);
    expect(segundaRemocao.body).toMatchObject({ error: "meta_nao_encontrada" });
  });
});

describe("US08 [negação] — concorrência simples: editar (US05) um mês/ano que acabou de ser removido", () => {
  it("BDD (US05): após remover a meta, uma tentativa de editá-la (PUT) com o mesmo mes/ano retorna 404, exatamente como se a meta nunca tivesse existido", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const remocao = await request(app.server).delete("/api/metas/8/2026");
    expect(remocao.status).toBe(204);

    const edicaoAposRemocao = await request(app.server)
      .put("/api/metas/8/2026")
      .send({ valor: 999.0 });
    expect(edicaoAposRemocao.status).toBe(404);
  });
});
