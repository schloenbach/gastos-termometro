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

/**
 * Dados brutos recebidos na requisição de edição de meta, ainda não
 * validados. `mes`/`ano` aqui identificam explicitamente QUAL meta editar
 * (obrigatórios), diferente dos filtros opcionais de US03/US04.
 */
export interface EditarMetaRawInput {
  mes?: unknown;
  ano?: unknown;
  valor?: unknown;
}

export type UpdateMetaMensalResult =
  | { status: "invalid"; errors: ValidationError[] }
  | { status: "not_found" }
  | { status: "updated"; meta: MetaMensal };

/**
 * Edita (atualiza) o valor de uma meta mensal já cadastrada para o mes/ano
 * informados, seguindo as regras do BDD `docs/bdd/editar-meta-mensal.md`
 * (US05):
 * - valor deve ser > 0 (mesma validação usada na criação — US01)
 * - só é permitido editar se já existir meta para o mes/ano informado; caso
 *   contrário, a operação é rejeitada (not_found) e nenhuma meta é criada
 * - não há restrição de "passado/futuro": editar meta de mês anterior ao
 *   corrente (retroativo) é permitido normalmente
 */
export async function updateMetaMensal(
  prisma: PrismaClient,
  input: EditarMetaRawInput
): Promise<UpdateMetaMensalResult> {
  const validation = validateDefinirMetaInput(input);
  if (!validation.valid) {
    return { status: "invalid", errors: validation.errors };
  }

  const { mes, ano, valor } = input as DefinirMetaInput;

  // cenário: rejeitar edição de meta quando não existe meta cadastrada para
  // o mês/ano informado
  const existing = await prisma.metaMensal.findUnique({
    where: { mes_ano: { mes, ano } },
  });

  if (!existing) {
    return { status: "not_found" };
  }

  // cenários: editar meta do mês corrente com valor válido, editar meta de
  // mês anterior (retroativo) e editar para o menor valor positivo permitido
  // (0.01) — todos seguem o mesmo caminho de atualização.
  const meta = await prisma.metaMensal.update({
    where: { mes_ano: { mes, ano } },
    data: { valor },
  });

  return { status: "updated", meta };
}
