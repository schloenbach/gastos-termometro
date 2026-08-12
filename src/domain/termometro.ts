import type { PrismaClient } from "@prisma/client";

export interface ValidationError {
  field: "mes" | "ano";
  message: string;
}

/**
 * Dados brutos recebidos na query string da consulta de termômetro, ainda
 * não validados (por isso os campos são `unknown`). Query params do Fastify
 * chegam tipicamente como string, mas aceitamos number também para permitir
 * chamadas diretas da camada de domínio a partir de outros pontos internos.
 */
export interface TermometroRawQuery {
  mes?: unknown;
  ano?: unknown;
}

/**
 * Converte um valor bruto (string ou number) em um inteiro, ou retorna null
 * se o valor não representar um inteiro válido.
 */
function toInteger(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isInteger(value) ? value : null;
  }
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    return Number.parseInt(value.trim(), 10);
  }
  return null;
}

export type ResolveTermometroReferenciaResult =
  | { valid: true; mes: number; ano: number }
  | { valid: false; errors: ValidationError[] };

/**
 * Resolve o mês/ano de referência da consulta a partir dos parâmetros brutos
 * da query string, seguindo as regras descritas em
 * `docs/backlog/escopo-termometro-gastos.md` (regra 2, "Consultas por
 * mês/ano", e regra 3):
 * - `mes` e `ano` são opcionais, mas devem ser informados juntos ou ambos
 *   omitidos (não faz sentido informar só um dos dois).
 * - Quando omitidos, assume-se o mês/ano corrente (derivado de `referenceDate`).
 * - Quando informados, `mes` deve ser um inteiro entre 1 e 12, e `ano` deve
 *   ser um número inteiro válido.
 */
export function resolveTermometroReferencia(
  raw: TermometroRawQuery,
  referenceDate: Date = new Date()
): ResolveTermometroReferenciaResult {
  const mesProvided = raw.mes !== undefined && raw.mes !== null && raw.mes !== "";
  const anoProvided = raw.ano !== undefined && raw.ano !== null && raw.ano !== "";

  // cenário (regra de validação, ver escopo regra 2/3): mes e ano devem ser
  // informados em conjunto ou ambos omitidos, nunca só um dos dois.
  if (mesProvided !== anoProvided) {
    return {
      valid: false,
      errors: [
        {
          field: mesProvided ? "ano" : "mes",
          message: "mes e ano devem ser informados juntos ou ambos omitidos",
        },
      ],
    };
  }

  if (!mesProvided && !anoProvided) {
    // cenário: consultar sem informar mês/ano assume o mês/ano corrente
    // como referência.
    return {
      valid: true,
      mes: referenceDate.getUTCMonth() + 1,
      ano: referenceDate.getUTCFullYear(),
    };
  }

  const errors: ValidationError[] = [];
  const mes = toInteger(raw.mes);
  const ano = toInteger(raw.ano);

  if (mes === null || mes < 1 || mes > 12) {
    errors.push({ field: "mes", message: "mes deve ser um número inteiro entre 1 e 12" });
  }

  if (ano === null) {
    errors.push({
      field: "ano",
      message: "ano deve ser um número inteiro",
    });
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, mes: mes as number, ano: ano as number };
}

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
