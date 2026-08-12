import { describe, expect, it } from "vitest";
import { validateRegistrarGastoInput } from "../../src/domain/gasto";

// Testes unitários da função pura de validação usada pela US02
// (docs/bdd/registrar-gasto.md), isolados de HTTP e de banco de dados.
// A data de referência (referenceDate) é fixada em 12/08/2026 para tornar os
// testes determinísticos, alinhada aos exemplos do próprio BDD (mês/ano
// corrente = mês 8, ano 2026).

const REFERENCE_DATE = new Date("2026-08-12T00:00:00.000Z");
const DESCRICAO_200 = "a".repeat(200);
const DESCRICAO_201 = "a".repeat(201);

describe("validateRegistrarGastoInput", () => {
  it("cenário: Registrar gasto válido com descrição — entrada válida não gera erros", () => {
    const result = validateRegistrarGastoInput(
      { data: "2026-08-12", valor: 150.5, descricao: "Supermercado" },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("cenário: Registrar gasto sem descrição, por ser um campo opcional — ausência de descrição não gera erro", () => {
    const result = validateRegistrarGastoInput(
      { data: "2026-08-12", valor: 50.0 },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("cenário: Registrar gasto com data igual à data atual do servidor (limite) — não gera erro", () => {
    const result = validateRegistrarGastoInput(
      { data: "2026-08-12", valor: 10.0 },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(true);
  });

  it("cenário: Registrar gasto retroativo com data de um mês anterior ao corrente — não gera erro", () => {
    const result = validateRegistrarGastoInput(
      { data: "2026-06-15", valor: 80.0 },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(true);
  });

  it("cenário: Registrar gasto com descrição enviada como string vazia — não gera erro", () => {
    const result = validateRegistrarGastoInput(
      { data: "2026-08-12", valor: 40.0, descricao: "" },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("cenário: Registrar gasto com descrição no limite máximo de 200 caracteres — não gera erro", () => {
    const result = validateRegistrarGastoInput(
      { data: "2026-08-12", valor: 30.0, descricao: DESCRICAO_200 },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(true);
  });

  it("cenário: Rejeitar gasto com valor zero ou negativo — valor zero", () => {
    const result = validateRegistrarGastoInput(
      { data: "2026-08-12", valor: 0 },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.objectContaining({ field: "valor" }));
  });

  it("cenário: Rejeitar gasto com valor zero ou negativo — valor negativo", () => {
    const result = validateRegistrarGastoInput(
      { data: "2026-08-12", valor: -5.0 },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.objectContaining({ field: "valor" }));
  });

  it("cenário: Rejeitar gasto com data futura dentro do mês corrente", () => {
    const result = validateRegistrarGastoInput(
      { data: "2026-08-13", valor: 20.0 },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.objectContaining({ field: "data" }));
  });

  it("cenário: Rejeitar gasto com data futura em um mês seguinte ao corrente", () => {
    const result = validateRegistrarGastoInput(
      { data: "2026-09-01", valor: 20.0 },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.objectContaining({ field: "data" }));
  });

  it("cenário: Rejeitar gasto com descrição acima do limite de 200 caracteres", () => {
    const result = validateRegistrarGastoInput(
      { data: "2026-08-12", valor: 30.0, descricao: DESCRICAO_201 },
      REFERENCE_DATE
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.objectContaining({ field: "descricao" }));
  });
});
