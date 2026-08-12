export interface MesAnoValidationError {
  field: "mes" | "ano";
  message: string;
}

/**
 * Dados brutos recebidos na query string de uma consulta que aceita `mes`/`ano`
 * opcionais (termômetro — US03, listagem de gastos — US04), ainda não
 * validados (por isso os campos são `unknown`). Query params do Fastify
 * chegam tipicamente como string, mas aceitamos number também para permitir
 * chamadas diretas da camada de domínio a partir de outros pontos internos.
 */
export interface MesAnoRawQuery {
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

export type ResolveMesAnoReferenciaResult =
  | { valid: true; mes: number; ano: number }
  | { valid: false; errors: MesAnoValidationError[] };

/**
 * Resolve o mês/ano de referência de uma consulta a partir dos parâmetros
 * brutos da query string, seguindo as regras descritas em
 * `docs/backlog/escopo-termometro-gastos.md` (regra 2, "Consultas por
 * mês/ano", e regra 3):
 * - `mes` e `ano` são opcionais, mas devem ser informados juntos ou ambos
 *   omitidos (não faz sentido informar só um dos dois).
 * - Quando omitidos, assume-se o mês/ano corrente (derivado de `referenceDate`).
 * - Quando informados, `mes` deve ser um inteiro entre 1 e 12, e `ano` deve
 *   ser um número inteiro válido (não há faixa numérica mínima/máxima
 *   aplicada, por decisão de produto).
 *
 * Usada tanto pela consulta de status do termômetro (US03) quanto pela
 * listagem de gastos de um mês/ano (US04), que compartilham exatamente a
 * mesma regra de resolução de referência.
 */
export function resolveMesAnoReferencia(
  raw: MesAnoRawQuery,
  referenceDate: Date = new Date()
): ResolveMesAnoReferenciaResult {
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

  const errors: MesAnoValidationError[] = [];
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
