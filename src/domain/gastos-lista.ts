import type { PrismaClient } from "@prisma/client";
import {
  resolveMesAnoReferencia,
  type MesAnoRawQuery,
  type MesAnoValidationError,
} from "./mes-ano";
import { formatarDataBr } from "./formatar-data";
import type { GastoResponse } from "./gasto";

export type ListarGastosRawQuery = MesAnoRawQuery;

export type ListarGastosResult =
  | { kind: "invalid"; errors: MesAnoValidationError[] }
  | { kind: "ok"; mes: number; ano: number; gastos: GastoResponse[] };

/**
 * Lista os gastos de um mês/ano de referência, seguindo o BDD
 * `docs/bdd/listar-gastos-mes.md` (US04):
 * - mês/ano de referência: informado na query, ou o mês/ano corrente quando
 *   omitido (mesma resolução usada pelo termômetro, US03 — ver
 *   src/domain/mes-ano.ts).
 * - retorna apenas os gastos cuja `data` pertence ao mês/ano de referência
 *   (pertencimento sempre derivado do campo `data`, não de uma coluna
 *   própria), inclusive gastos lançados retroativamente.
 * - os gastos são ordenados da data mais recente para a mais antiga.
 * - se não houver gastos no mês/ano, retorna lista vazia (não é erro).
 *
 * `referenceDate` representa a data/hora atual do servidor e é injetável
 * para permitir testes determinísticos.
 */
export async function listarGastos(
  prisma: PrismaClient,
  rawQuery: ListarGastosRawQuery,
  referenceDate: Date = new Date()
): Promise<ListarGastosResult> {
  const referencia = resolveMesAnoReferencia(rawQuery, referenceDate);
  if (!referencia.valid) {
    return { kind: "invalid", errors: referencia.errors };
  }

  const { mes, ano } = referencia;

  const inicioDoMes = new Date(Date.UTC(ano, mes - 1, 1));
  const inicioDoMesSeguinte = new Date(Date.UTC(ano, mes, 1));

  // cenário: gastos de outros meses (inclusive lançamentos retroativos de
  // meses anteriores) não aparecem misturados na listagem do mês consultado.
  // cenário: nenhum gasto no mês/ano consultado retorna lista vazia.
  const gastos = await prisma.gasto.findMany({
    where: { data: { gte: inicioDoMes, lt: inicioDoMesSeguinte } },
    // cenário: gastos ordenados da data mais recente para a mais antiga.
    // A ordenação usa a data real (coluna do banco), antes de qualquer
    // formatação para a resposta — o campo `dd/mm/aaaa` não é ordenável como
    // string, mas isso não importa pois a ordenação já ocorreu aqui.
    orderBy: { data: "desc" },
  });

  // cenário: o campo `data` de cada gasto na resposta está no formato
  // brasileiro dd/mm/aaaa, não em ISO (ver docs/bdd/listar-gastos-mes.md).
  const gastosFormatados: GastoResponse[] = gastos.map((gasto) => ({
    ...gasto,
    data: formatarDataBr(gasto.data),
  }));

  return { kind: "ok", mes, ano, gastos: gastosFormatados };
}
