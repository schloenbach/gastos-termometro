import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { createMetaMensal, type DefinirMetaRawInput } from "../domain/meta";

/**
 * Rotas HTTP relacionadas à meta mensal (US01 — definir meta). Mantém a
 * lógica de negócio em src/domain/meta.ts, apenas traduzindo o resultado do
 * domínio para respostas HTTP aqui.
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
}
