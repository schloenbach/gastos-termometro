import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { createGasto, type RegistrarGastoRawInput } from "../domain/gasto";

/**
 * Rotas HTTP relacionadas a gastos (US02 — registrar gasto). Mantém a
 * lógica de negócio em src/domain/gasto.ts, apenas traduzindo o resultado do
 * domínio para respostas HTTP aqui.
 */
export function registerGastoRoutes(app: FastifyInstance, prisma: PrismaClient): void {
  app.post("/api/gastos", async (request, reply) => {
    const body = (request.body ?? {}) as RegistrarGastoRawInput;

    const result = await createGasto(prisma, body);

    switch (result.status) {
      case "invalid":
        return reply.status(422).send({
          error: "validation_error",
          message: "Dados inválidos para registrar o gasto.",
          details: result.errors,
        });
      case "created":
        return reply.status(201).send(result.gasto);
    }
  });
}
