import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@prisma/client";
import {
  createGasto,
  deleteGasto,
  updateGasto,
  type EditarGastoRawInput,
  type RegistrarGastoRawInput,
} from "../domain/gasto";
import { listarGastos, type ListarGastosRawQuery } from "../domain/gastos-lista";

/**
 * Rotas HTTP relacionadas a gastos (US02 — registrar gasto; US04 — listar
 * gastos de um mês/ano; US06 — editar gasto; US07 — remover gasto). Mantém a
 * lógica de negócio em
 * src/domain/gasto.ts e src/domain/gastos-lista.ts, apenas traduzindo o
 * resultado do domínio para respostas HTTP aqui.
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

  // US06 — editar gasto: o id identifica explicitamente QUAL gasto editar
  // (via path param), análogo ao mes/ano na edição de meta (US05). O corpo
  // da requisição reaproveita o mesmo formato de "registrar gasto" (US02).
  app.put("/api/gastos/:id", async (request, reply) => {
    const params = request.params as { id: string };
    const id = Number(params.id);
    const body = (request.body ?? {}) as EditarGastoRawInput;

    if (!Number.isInteger(id)) {
      // id fora do formato esperado (inteiro) — tratado como gasto
      // inexistente, mesmo comportamento de um id numérico não encontrado.
      return reply.status(404).send({
        error: "gasto_nao_encontrado",
        message: "Não existe gasto registrado com o id informado.",
      });
    }

    const result = await updateGasto(prisma, id, body, referenceDate());

    switch (result.status) {
      case "invalid":
        return reply.status(422).send({
          error: "validation_error",
          message: "Dados inválidos para editar o gasto.",
          details: result.errors,
        });
      case "not_found":
        return reply.status(404).send({
          error: "gasto_nao_encontrado",
          message: "Não existe gasto registrado com o id informado.",
        });
      case "updated":
        return reply.status(200).send(result.gasto);
    }
  });

  // US07 — remover gasto: o id identifica explicitamente qual gasto remover
  // (via path param), mesmo padrão de identificação usado na edição (US06).
  app.delete("/api/gastos/:id", async (request, reply) => {
    const params = request.params as { id: string };
    const id = Number(params.id);

    if (!Number.isInteger(id)) {
      // id fora do formato esperado (inteiro) — tratado como gasto
      // inexistente, mesmo comportamento de um id numérico não encontrado.
      return reply.status(404).send({
        error: "gasto_nao_encontrado",
        message: "Não existe gasto registrado com o id informado.",
      });
    }

    const result = await deleteGasto(prisma, id);

    switch (result.status) {
      case "not_found":
        return reply.status(404).send({
          error: "gasto_nao_encontrado",
          message: "Não existe gasto registrado com o id informado.",
        });
      case "deleted":
        return reply.status(204).send();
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
