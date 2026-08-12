import type { Gasto, PrismaClient } from "@prisma/client";
import { formatarDataBr } from "./formatar-data";

export interface ValidationError {
  field: "data" | "valor" | "descricao";
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
}

/**
 * Dados brutos recebidos na requisição de registro de gasto, ainda não
 * validados (por isso os campos são `unknown`).
 *
 * Formato esperado para `data`: string ISO 8601 somente-data ("YYYY-MM-DD").
 * O BDD (docs/bdd/registrar-gasto.md) não especifica o formato de wire da
 * data, então adotamos ISO 8601 por ser o padrão para APIs JSON — decisão
 * técnica, não uma regra de negócio.
 */
export interface RegistrarGastoRawInput {
  data?: unknown;
  valor?: unknown;
  descricao?: unknown;
}

export interface RegistrarGastoInput {
  data: Date;
  valor: number;
  descricao: string | null;
}

const DESCRICAO_MAX_LENGTH = 200;

/**
 * Converte uma string de data no formato "YYYY-MM-DD" em um Date à meia-noite
 * UTC. Retorna null se o formato ou o valor forem inválidos (ex: 2026-02-30).
 */
function parseDateOnly(value: unknown): Date | null {
  if (typeof value !== "string") {
    return null;
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }

  const [, yearStr, monthStr, dayStr] = match;
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

/**
 * Retorna a data atual do servidor truncada para meia-noite UTC, usada como
 * referência para a regra de "sem data futura".
 */
function startOfUtcDay(referenceDate: Date): Date {
  return new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate()
    )
  );
}

/**
 * Normaliza a descrição recebida na requisição: uma string vazia ("") é
 * tratada exatamente como se o campo tivesse sido omitido, sendo convertida
 * para `null`.
 * cenário: registrar gasto com descrição enviada como string vazia
 */
function normalizeDescricao(descricao: unknown): unknown {
  return descricao === "" ? null : descricao;
}

/**
 * Validação pura da entrada de "registrar gasto". Não acessa banco de dados
 * nem rede — só regras de formato/faixa descritas no BDD (US02).
 *
 * `referenceDate` representa a data atual do servidor e é injetável para
 * permitir testes determinísticos da regra de "sem data futura".
 */
export function validateRegistrarGastoInput(
  input: RegistrarGastoRawInput,
  referenceDate: Date = new Date()
): ValidationResult {
  const errors: ValidationError[] = [];
  const { valor, data } = input;
  // cenário: registrar gasto com descrição enviada como string vazia
  // normalizada para null antes de validar o limite de 200 caracteres
  const descricao = normalizeDescricao(input.descricao);

  // cenário: rejeitar gasto com valor zero ou negativo
  // (Number.isFinite já cobre NaN, Infinity e -Infinity — nenhum desses é um
  // valor monetário válido, mesmo satisfazendo `typeof valor === "number"`)
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor <= 0) {
    errors.push({
      field: "valor",
      message: "valor deve ser um número positivo maior que zero",
    });
  }

  const parsedData = parseDateOnly(data);
  if (!parsedData) {
    errors.push({
      field: "data",
      message: "data é obrigatória e deve ser uma data válida no formato YYYY-MM-DD",
    });
  } else if (parsedData.getTime() > startOfUtcDay(referenceDate).getTime()) {
    // cenário: rejeitar gasto com data futura, mesmo cruzando meses
    errors.push({
      field: "data",
      message: "data não pode ser uma data futura",
    });
  }
  // cenários: data igual a hoje (limite) e data retroativa de mês anterior
  // seguem ambos sem erro, pois só a comparação acima (data > hoje) rejeita.

  // cenário: rejeitar gasto com descrição acima do limite de 200 caracteres
  if (descricao !== undefined && descricao !== null) {
    if (typeof descricao !== "string" || descricao.length > DESCRICAO_MAX_LENGTH) {
      errors.push({
        field: "descricao",
        message: `descricao deve ter no máximo ${DESCRICAO_MAX_LENGTH} caracteres`,
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Formato do gasto devolvido nas respostas HTTP: idêntico ao registro do
 * banco, exceto pelo campo `data`, que é serializado no formato brasileiro
 * `dd/mm/aaaa` em vez de ISO (ver docs/backlog/escopo-termometro-gastos.md,
 * regra de negócio 4 — revisada; e docs/bdd/registrar-gasto.md).
 */
export type GastoResponse = Omit<Gasto, "data"> & { data: string };

export type CreateGastoResult =
  | { status: "invalid"; errors: ValidationError[] }
  | { status: "created"; gasto: GastoResponse };

/**
 * Registra um gasto, seguindo as regras do BDD
 * `docs/bdd/registrar-gasto.md` (US02):
 * - valor deve ser > 0
 * - data é obrigatória e não pode ser futura (igual a hoje é permitida)
 * - descricao é opcional, limitada a 200 caracteres; quando enviada como
 *   string vazia ("") é normalizada para null, como se tivesse sido omitida
 * - o mês/ano a que o gasto pertence é sempre derivado da sua data, sem
 *   validação própria de mês/ano corrente (lançamento retroativo é aceito)
 */
export async function createGasto(
  prisma: PrismaClient,
  input: RegistrarGastoRawInput,
  referenceDate: Date = new Date()
): Promise<CreateGastoResult> {
  const validation = validateRegistrarGastoInput(input, referenceDate);
  if (!validation.valid) {
    return { status: "invalid", errors: validation.errors };
  }

  const data = parseDateOnly(input.data) as Date;
  const valor = input.valor as number;
  // cenário: registrar gasto com descrição enviada como string vazia
  const normalizedDescricao = normalizeDescricao(input.descricao);
  const descricao =
    normalizedDescricao === undefined || normalizedDescricao === null
      ? null
      : (normalizedDescricao as string);

  const gasto = await prisma.gasto.create({
    data: { data, valor, descricao },
  });

  // cenário: a resposta converte a data de entrada (ISO) para o formato
  // brasileiro dd/mm/aaaa na saída — a persistência acima já ocorreu com a
  // data ISO original, sem nenhuma alteração; só a resposta é formatada.
  return { status: "created", gasto: { ...gasto, data: formatarDataBr(gasto.data) } };
}
