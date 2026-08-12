import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import {
  createMetaMensal,
  updateMetaMensal,
  type DefinirMetaRawInput,
  type EditarMetaRawInput,
} from "../domain/meta";

/**
 * Rotas HTTP relacionadas à meta mensal (US01 — definir meta; US05 — editar
 * meta). Mantém a lógica de negócio em src/domain/meta.ts, apenas traduzindo
 * o resultado do domínio para respostas HTTP aqui.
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
}
