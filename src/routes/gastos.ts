import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import { createGasto, type RegistrarGastoRawInput } from "../domain/gasto";
import { listarGastos, type ListarGastosRawQuery } from "../domain/gastos-lista";

/**
 * Rotas HTTP relacionadas a gastos (US02 — registrar gasto; US04 — listar
 * gastos de um mês/ano). Mantém a lógica de negócio em src/domain/gasto.ts e
 * src/domain/gastos-lista.ts, apenas traduzindo o resultado do domínio para
 * respostas HTTP aqui.
 *
 * `referenceDate` representa a data/hora atual do servidor, usada pela
 * listagem (US04) para resolver o mês/ano corrente quando não informado. É
 * uma função (não um `Date` fixo) para sempre refletir o "agora" real em
 * produção, mas pode ser injetada em testes para tornar determinísticos os
 * cálculos que dependem do dia/mês corrente — mesmo padrão de
 * src/routes/termometro.ts.
 */
export function registerGastoRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
  referenceDate: () => Date = () => new Date()
): void {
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

  app.get("/api/gastos", async (request, reply) => {
    const query = (request.query ?? {}) as ListarGastosRawQuery;

    const result = await listarGastos(prisma, query, referenceDate());

    switch (result.kind) {
      case "invalid":
        return reply.status(422).send({
          error: "validation_error",
          message: "Parâmetros inválidos para listar os gastos.",
          details: result.errors,
        });
      case "ok":
        return reply.status(200).send({
          mes: result.mes,
          ano: result.ano,
          gastos: result.gastos,
        });
    }
  });
}
