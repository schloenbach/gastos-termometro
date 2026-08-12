import { describe, expect, it } from "vitest";
import { validateDefinirMetaInput } from "../../src/domain/meta";

// Testes unitários da função pura de validação usada pela US01
// (docs/bdd/definir-meta-mensal.md), isolados de HTTP e de banco de dados.

describe("validateDefinirMetaInput", () => {
  it("cenário: Definir meta de gastos válida para o mês corrente — entrada válida não gera erros", () => {
    const result = validateDefinirMetaInput({ mes: 8, ano: 2026, valor: 2000.0 });
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("cenário: Definir meta com o menor valor positivo permitido (limite) — 0.01 é válido", () => {
    const result = validateDefinirMetaInput({ mes: 8, ano: 2026, valor: 0.01 });
    expect(result.valid).toBe(true);
  });

  it("cenário: Rejeitar definição de meta com valor zero ou negativo — valor 0", () => {
    const result = validateDefinirMetaInput({ mes: 8, ano: 2026, valor: 0 });
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({ field: "valor" })
    );
  });

  it("cenário: Rejeitar definição de meta com valor zero ou negativo — valor negativo", () => {
    const result = validateDefinirMetaInput({ mes: 8, ano: 2026, valor: -100 });
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(
      expect.objectContaining({ field: "valor" })
    );
  });

  it("cenário: Rejeitar definição de meta com mês fora do intervalo válido (1 a 12) — mês 13", () => {
    const result = validateDefinirMetaInput({ mes: 13, ano: 2026, valor: 1000.0 });
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.objectContaining({ field: "mes" }));
  });

  it("cenário: Rejeitar definição de meta com mês fora do intervalo válido (1 a 12) — mês 0", () => {
    const result = validateDefinirMetaInput({ mes: 0, ano: 2026, valor: 1000.0 });
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual(expect.objectContaining({ field: "mes" }));
  });
});
