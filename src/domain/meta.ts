import type { MetaMensal, PrismaClient } from "@prisma/client";

export interface ValidationError {
  field: "mes" | "ano" | "valor";
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

/**
 * Dados brutos recebidos na requisição de definição de meta, ainda não
 * validados (por isso os campos são `unknown`).
 */
export interface DefinirMetaRawInput {
  mes?: unknown;
  ano?: unknown;
  valor?: unknown;
}

export interface DefinirMetaInput {
  mes: number;
  ano: number;
  valor: number;
}

/**
 * Validação pura da entrada de "definir meta". Não acessa banco de dados nem
 * rede — só regras de formato/faixa descritas no BDD (US01).
 */
export function validateDefinirMetaInput(input: DefinirMetaRawInput): ValidationResult {
  const errors: ValidationError[] = [];
  const { mes, ano, valor } = input;

  // cenário: rejeitar definição de meta com mês fora do intervalo válido (1 a 12)
  if (typeof mes !== "number" || !Number.isInteger(mes) || mes < 1 || mes > 12) {
    errors.push({ field: "mes", message: "mes deve ser um número inteiro entre 1 e 12" });
  }

  if (typeof ano !== "number" || !Number.isInteger(ano)) {
    errors.push({ field: "ano", message: "ano deve ser um número inteiro" });
  }

  // cenário: rejeitar definição de meta com valor zero ou negativo
  if (typeof valor !== "number" || Number.isNaN(valor) || valor <= 0) {
    errors.push({ field: "valor", message: "valor deve ser um número positivo maior que zero" });
  }

  return { valid: errors.length === 0, errors };
}

export type CreateMetaMensalResult =
  | { status: "invalid"; errors: ValidationError[] }
  | { status: "conflict"; existing: MetaMensal }
  | { status: "created"; meta: MetaMensal };

/**
 * Cria (define) uma meta mensal para o mes/ano informados, seguindo as
 * regras do BDD `docs/bdd/definir-meta-mensal.md` (US01):
 * - valor deve ser > 0
 * - mes deve estar entre 1 e 12
 * - só é permitido criar se ainda não existir meta para o mes/ano informado
 */
export async function createMetaMensal(
  prisma: PrismaClient,
  input: DefinirMetaRawInput
): Promise<CreateMetaMensalResult> {
  const validation = validateDefinirMetaInput(input);
  if (!validation.valid) {
    return { status: "invalid", errors: validation.errors };
  }

  const { mes, ano, valor } = input as DefinirMetaInput;

  // cenário: rejeitar definição de meta quando já existe uma meta para o mesmo mês/ano
  const existing = await prisma.metaMensal.findUnique({
    where: { mes_ano: { mes, ano } },
  });

  if (existing) {
    return { status: "conflict", existing };
  }

  // cenários: meta válida para o mês corrente, mês anterior (retroativa) e
  // valor no limite mínimo (0.01) — todos seguem o mesmo caminho de criação.
  const meta = await prisma.metaMensal.create({
    data: { mes, ano, valor },
  });

  return { status: "created", meta };
}
