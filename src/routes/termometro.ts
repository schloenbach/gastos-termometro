import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { getTermometro, type TermometroRawQuery } from "../domain/termometro";

/**
 * Rotas HTTP relacionadas ao termômetro de gastos (US03 — visualizar status
 * do termômetro de um mês/ano). Mantém a lógica de negócio em
 * src/domain/termometro.ts, apenas traduzindo o resultado do domínio para
 * respostas HTTP aqui.
 *
 * `referenceDate` representa a data/hora atual do servidor e é injetável
 * (função em vez de valor fixo, para refletir sempre o "agora" real em
 * produção) para permitir testes determinísticos de dia/mês.
 */
export function registerTermometroRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
  referenceDate: () => Date = () => new Date()
): void {
  app.get("/api/termometro", async (request, reply) => {
    const query = (request.query ?? {}) as TermometroRawQuery;

    const result = await getTermometro(prisma, query, referenceDate());

    switch (result.kind) {
      case "invalid":
        return reply.status(422).send({
          error: "validation_error",
          message: "Parâmetros inválidos para consultar o termômetro.",
          details: result.errors,
        });
      case "sem_meta":
        return reply.status(200).send({
          mes: result.mes,
          ano: result.ano,
          status: "sem_meta",
        });
      case "ok":
        return reply.status(200).send({
          mes: result.mes,
          ano: result.ano,
          status: result.statusTermometro,
          percentualMetaGasta: result.percentualMetaGasta,
          percentualMesDecorrido: result.percentualMesDecorrido,
          diferenca: result.diferenca,
          totalGasto: result.totalGasto,
          valorMeta: result.valorMeta,
        });
    }
  });
}
