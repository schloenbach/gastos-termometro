import type { PrismaClient } from "@prisma/client";
import {
  resolveMesAnoReferencia,
  type MesAnoRawQuery,
  type MesAnoValidationError,
  type ResolveMesAnoReferenciaResult,
} from "./mes-ano";

// A resolução de mês/ano de referência (validação de `mes`/`ano` opcionais,
// com default para o mês/ano corrente) é compartilhada com a listagem de
// gastos (US04) — ver src/domain/mes-ano.ts. Os aliases abaixo preservam a
// API pública original deste módulo (usada por src/routes/termometro.ts e
// pelos testes existentes) sem duplicar a lógica.
export type ValidationError = MesAnoValidationError;
export type TermometroRawQuery = MesAnoRawQuery;
export type ResolveTermometroReferenciaResult = ResolveMesAnoReferenciaResult;
export const resolveTermometroReferencia = resolveMesAnoReferencia;

/**
 * Calcula o percentual do mês/ano de referência já decorrido, comparando-o
 * com o mês/ano corrente (derivado de `referenceDate`), conforme a regra 3
 * do escopo:
 * - mês/ano de referência = corrente: (dia atual do mês ÷ total de dias do
 *   mês) × 100.
 * - mês/ano de referência anterior ao corrente (encerrado): 100%.
 * - mês/ano de referência posterior ao corrente (futuro): 0%.
 * Retorna o valor "cru" (sem arredondamento), para não perder precisão antes
 * do cálculo de diferença/status.
 */
export function calcularPercentualMesDecorrido(
  mes: number,
  ano: number,
  referenceDate: Date = new Date()
): number {
  const mesCorrente = referenceDate.getUTCMonth() + 1;
  const anoCorrente = referenceDate.getUTCFullYear();

  const chaveReferencia = ano * 12 + mes;
  const chaveCorrente = anoCorrente * 12 + mesCorrente;

  if (chaveReferencia === chaveCorrente) {
    const diasNoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    const diaAtual = referenceDate.getUTCDate();
    return (diaAtual / diasNoMes) * 100;
  }

  // cenário: mês/ano de referência anterior ao corrente (mês já encerrado)
  if (chaveReferencia < chaveCorrente) {
    return 100;
  }

  // mês/ano de referência posterior ao corrente (mês futuro)
  return 0;
}

export type StatusTermometro = "verde" | "amarelo" | "vermelho";

/**
 * Classifica o status do termômetro a partir do percentual da meta já gasta
 * e da diferença (percentual da meta gasta − percentual do mês decorrido),
 * conforme a regra 3 do escopo:
 * - Vermelho: diferença > 15 OU percentual da meta gasta >= 100 (prioridade
 *   sobre o cálculo de diferença).
 * - Amarelo: 0 < diferença <= 15 e percentual da meta gasta < 100.
 * - Verde: diferença <= 0 e percentual da meta gasta < 100.
 */
export function classificarStatus(
  percentualMetaGasta: number,
  diferenca: number
): StatusTermometro {
  // cenário: status vermelho quando a meta já foi 100% consumida, mesmo com
  // o ritmo aparentemente favorável (diferença <= 0)
  if (diferenca > 15 || percentualMetaGasta >= 100) {
    return "vermelho";
  }

  // cenário: status amarelo no limite exato de tolerância (diferença == 15)
  if (diferenca > 0) {
    return "amarelo";
  }

  return "verde";
}

function round1(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

export type TermometroResult =
  | { kind: "invalid"; errors: ValidationError[] }
  | { kind: "sem_meta"; mes: number; ano: number }
  | {
      kind: "ok";
      mes: number;
      ano: number;
      totalGasto: number;
      valorMeta: number;
      percentualMetaGasta: number;
      percentualMesDecorrido: number;
      diferenca: number;
      statusTermometro: StatusTermometro;
    };

/**
 * Calcula o status do termômetro de gastos para o mês/ano de referência,
 * seguindo o BDD `docs/bdd/visualizar-termometro.md` (US03):
 * - mês/ano de referência: informado na query, ou o mês/ano corrente quando
 *   omitido.
 * - se não existir meta cadastrada para o mês/ano de referência, retorna o
 *   estado `sem_meta` (não é erro).
 * - o total gasto considera apenas gastos cuja `data` pertence ao mês/ano de
 *   referência (derivado do campo `data`, não da requisição).
 * - o status nunca é armazenado: é sempre recalculado em tempo real.
 *
 * `referenceDate` representa a data/hora atual do servidor e é injetável
 * para permitir testes determinísticos.
 */
export async function getTermometro(
  prisma: PrismaClient,
  rawQuery: TermometroRawQuery,
  referenceDate: Date = new Date()
): Promise<TermometroResult> {
  const referencia = resolveTermometroReferencia(rawQuery, referenceDate);
  if (!referencia.valid) {
    return { kind: "invalid", errors: referencia.errors };
  }

  const { mes, ano } = referencia;

  // cenário: estado "sem meta" quando não há meta cadastrada para o mês/ano
  // consultado
  const meta = await prisma.metaMensal.findUnique({
    where: { mes_ano: { mes, ano } },
  });

  if (!meta) {
    return { kind: "sem_meta", mes, ano };
  }

  const inicioDoMes = new Date(Date.UTC(ano, mes - 1, 1));
  const inicioDoMesSeguinte = new Date(Date.UTC(ano, mes, 1));

  // cenário: gasto lançado retroativamente em um mês anterior conta no
  // termômetro daquele mês (pertencimento sempre derivado da `data` do
  // gasto), não do mês corrente da requisição.
  const agregado = await prisma.gasto.aggregate({
    _sum: { valor: true },
    where: { data: { gte: inicioDoMes, lt: inicioDoMesSeguinte } },
  });

  const totalGasto = agregado._sum.valor ?? 0;
  const percentualMetaGastaCru = (totalGasto / meta.valor) * 100;
  const percentualMesDecorridoCru = calcularPercentualMesDecorrido(mes, ano, referenceDate);
  const diferencaCru = percentualMetaGastaCru - percentualMesDecorridoCru;

  const statusTermometro = classificarStatus(percentualMetaGastaCru, diferencaCru);

  return {
    kind: "ok",
    mes,
    ano,
    totalGasto,
    valorMeta: meta.valor,
    percentualMetaGasta: round1(percentualMetaGastaCru),
    percentualMesDecorrido: round1(percentualMesDecorridoCru),
    diferenca: round1(diferencaCru),
    statusTermometro,
  };
}
