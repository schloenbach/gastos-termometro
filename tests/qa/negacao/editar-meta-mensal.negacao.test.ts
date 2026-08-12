import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { PrismaClient } from "@prisma/client";
import { buildServer } from "../../../src/server";
import { createPrismaClient } from "../../../src/domain/prisma";

// Suíte de NEGAÇÃO/ERRO da US05 — Editar meta de um mês/ano.
// BDD fonte: docs/bdd/editar-meta-mensal.md
//
// O BDD só nomeia 2 cenários de erro (valor <= 0; mês/ano sem meta
// cadastrada). Esta suíte complementa com: payload malformado no corpo,
// mes/ano inválidos no path (parâmetros de rota, não no body — diferente da
// criação, US01), tentativa de editar duas vezes o mesmo recurso após ele ter
// sido removido por outra operação (concorrência simples com US08).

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

describe("US05 [negação] — payload de body malformado", () => {
  it("valor ausente no corpo é rejeitado com 422", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server).put("/api/metas/8/2026").send({});

    expect(response.status).toBe(422);
    const unchanged = await prisma.metaMensal.findUnique({ where: { mes_ano: { mes: 8, ano: 2026 } } });
    expect(unchanged?.valor).toBe(1500.0);
  });

  it("valor como string ('1800.00') é rejeitado com 422 — validação exige number, não string numérica", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server).put("/api/metas/8/2026").send({ valor: "1800.00" });

    expect(response.status).toBe(422);
  });

  it("valor null é rejeitado com 422", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server).put("/api/metas/8/2026").send({ valor: null });

    expect(response.status).toBe(422);
  });

  it("valor zero é rejeitado com 422 (mesma regra 'valor > 0' da criação, US01)", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const response = await request(app.server).put("/api/metas/8/2026").send({ valor: 0 });

    expect(response.status).toBe(422);
  });
});

describe("US05 [negação] — mes/ano inválidos no path param (identificam qual meta editar)", () => {
  it("mes não numérico no path ('/api/metas/abc/2026') é rejeitado com 422, campo mes — comportamento observado: cai na mesma validação estrutural da criação (validateDefinirMetaInput), não em 404", async () => {
    const response = await request(app.server).put("/api/metas/abc/2026").send({ valor: 1000 });

    expect(response.status).toBe(422);
    expect(response.body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "mes" })])
    );
  });

  it("mes fora do intervalo 1-12 no path ('/api/metas/13/2026') é rejeitado com 422, mesmo se uma meta mes=13 pudesse existir em tese (não existe, pela regra de negócio 1)", async () => {
    const response = await request(app.server).put("/api/metas/13/2026").send({ valor: 1000 });

    expect(response.status).toBe(422);
  });

  it("ano fracionário no path ('/api/metas/8/2026.5') é rejeitado com 422, campo ano", async () => {
    const response = await request(app.server).put("/api/metas/8/2026.5").send({ valor: 1000 });

    expect(response.status).toBe(422);
    expect(response.body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "ano" })])
    );
  });
});

describe("US05 [negação] — concorrência simples: editar uma meta que acabou de ser removida (US08)", () => {
  it("BDD (US08): após remover a meta do mês/ano, uma tentativa de editar esse mesmo mês/ano retorna 404, exatamente como se a meta nunca tivesse existido", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const remocao = await request(app.server).delete("/api/metas/8/2026");
    expect(remocao.status).toBe(204);

    const edicaoAposRemocao = await request(app.server)
      .put("/api/metas/8/2026")
      .send({ valor: 999.0 });
    expect(edicaoAposRemocao.status).toBe(404);

    const total = await prisma.metaMensal.count();
    expect(total).toBe(0);
  });

  it("editar a mesma meta duas vezes em sequência é idempotente no sentido de sempre aplicar o último valor enviado — sem erro na segunda edição", async () => {
    await prisma.metaMensal.create({ data: { mes: 8, ano: 2026, valor: 1500.0 } });

    const primeiraEdicao = await request(app.server).put("/api/metas/8/2026").send({ valor: 1800.0 });
    const segundaEdicao = await request(app.server).put("/api/metas/8/2026").send({ valor: 2000.0 });

    expect(primeiraEdicao.status).toBe(200);
    expect(segundaEdicao.status).toBe(200);

    const final = await prisma.metaMensal.findUnique({ where: { mes_ano: { mes: 8, ano: 2026 } } });
    expect(final?.valor).toBe(2000.0);
  });
});
