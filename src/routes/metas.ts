import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import {
  createMetaMensal,
  deleteMetaMensal,
  updateMetaMensal,
  validateMesAnoInput,
  type DefinirMetaRawInput,
  type EditarMetaRawInput,
} from "../domain/meta";

/**
 * Rotas HTTP relacionadas à meta mensal (US01 — definir meta; US05 — editar
 * meta; US08 — remover meta). Mantém a lógica de negócio em
 * src/domain/meta.ts, apenas traduzindo o resultado do domínio para respostas
 * HTTP aqui.
 */
export function registerMetaRoutes(app: FastifyInstance, prisma: PrismaClient): void {
  app.post("/api/metas", async (request, reply) => {
    const body = (request.body ?? {}) as DefinirMetaRawInput;

    const result = await createMetaMensal(prisma, body);

    switch (result.status) {
      case "invalid":
        return reply.status(422).send({
          error: "validation_error",
          message: "Dados inválidos para definir a meta.",
          details: result.errors,
        });
      case "conflict":
        return reply.status(409).send({
          error: "meta_ja_existe",
          message:
            "Já existe uma meta cadastrada para este mês/ano. Utilize a operação de edição para alterá-la.",
        });
      case "created":
        return reply.status(201).send(result.meta);
    }
  });

  // US05 — editar meta: mes/ano identificam explicitamente QUAL meta editar
  // (via path params), o corpo da requisição carrega apenas o novo `valor`.
  app.put("/api/metas/:mes/:ano", async (request, reply) => {
    const params = request.params as { mes: string; ano: string };
    const body = (request.body ?? {}) as { valor?: unknown };

    const input: EditarMetaRawInput = {
      mes: Number(params.mes),
      ano: Number(params.ano),
      valor: body.valor,
    };

    const result = await updateMetaMensal(prisma, input);

    switch (result.status) {
      case "invalid":
        return reply.status(422).send({
          error: "validation_error",
          message: "Dados inválidos para editar a meta.",
          details: result.errors,
        });
      case "not_found":
        return reply.status(404).send({
          error: "meta_nao_encontrada",
          message: "Não existe meta cadastrada para o mês/ano informado.",
        });
      case "updated":
        return reply.status(200).send(result.meta);
    }
  });

  // US08 — remover meta: mes/ano identificam explicitamente QUAL meta
  // remover (via path params), mesmo padrão de identificação usado na
  // edição (US05).
  app.delete("/api/metas/:mes/:ano", async (request, reply) => {
    const params = request.params as { mes: string; ano: string };
    const mes = Number(params.mes);
    const ano = Number(params.ano);

    // cenário (defeito corrigido): mes/ano do path malformados (ex.: "abc",
    // gerando NaN) devem ser rejeitados de forma controlada, ANTES de
    // chamar `deleteMetaMensal`, no mesmo contrato de erro (422,
    // "validation_error") já usado por PUT /api/metas/:mes/:ano (US05) para
    // path params inválidos — em vez de propagar um NaN para o Prisma e
    // gerar uma PrismaClientValidationError não tratada (HTTP 500).
    const validation = validateMesAnoInput({ mes, ano });
    if (!validation.valid) {
      return reply.status(422).send({
        error: "validation_error",
        message: "Parâmetros mes/ano inválidos para remover a meta.",
        details: validation.errors,
      });
    }

    const result = await deleteMetaMensal(prisma, mes, ano);

    switch (result.status) {
      case "not_found":
        return reply.status(404).send({
          error: "meta_nao_encontrada",
          message: "Não existe meta cadastrada para o mês/ano informado.",
        });
      case "deleted":
        return reply.status(204).send();
    }
  });
}
