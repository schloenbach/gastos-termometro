import { describe, expect, it } from "vitest";
import {
  calcularPercentualMesDecorrido,
  classificarStatus,
  resolveTermometroReferencia,
} from "../../src/domain/termometro";

// Testes unitários das funções puras de cálculo/validação usadas pela US03
// (docs/bdd/visualizar-termometro.md), isolados de HTTP e de banco de dados.
// A "data de referência" (referenceDate) é injetada explicitamente em cada
// teste para reproduzir com exatidão os cenários "Dado ... hoje é ..." do BDD.

describe("resolveTermometroReferencia", () => {
  const REFERENCE_DATE = new Date("2026-08-12T00:00:00.000Z");

  it("cenário: consultar o status do termômetro sem informar mês/ano assume o mês/ano corrente", () => {
    const result = resolveTermometroReferencia({}, REFERENCE_DATE);
    expect(result).toEqual({ valid: true, mes: 8, ano: 2026 });
  });

  it("cenário: consultar o status do termômetro informando mês/ano explicitamente", () => {
    const result = resolveTermometroReferencia({ mes: 6, ano: 2026 }, REFERENCE_DATE);
    expect(result).toEqual({ valid: true, mes: 6, ano: 2026 });
  });

  it("aceita mes/ano informados como string, como chegam de uma query string HTTP", () => {
    const result = resolveTermometroReferencia({ mes: "6", ano: "2026" }, REFERENCE_DATE);
    expect(result).toEqual({ valid: true, mes: 6, ano: 2026 });
  });

  it("rejeita quando apenas mes é informado, sem ano", () => {
    const result = resolveTermometroReferencia({ mes: 6 }, REFERENCE_DATE);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors).toContainEqual(expect.objectContaining({ field: "ano" }));
    }
  });

  it("rejeita quando apenas ano é informado, sem mes", () => {
    const result = resolveTermometroReferencia({ ano: 2026 }, REFERENCE_DATE);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors).toContainEqual(expect.objectContaining({ field: "mes" }));
    }
  });

  it("rejeita mes fora do intervalo válido (1 a 12)", () => {
    const result = resolveTermometroReferencia({ mes: 13, ano: 2026 }, REFERENCE_DATE);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors).toContainEqual(expect.objectContaining({ field: "mes" }));
    }
  });

  it("aceita ano fora da antiga faixa 2000..ano corrente + 5, desde que seja um inteiro válido (decisão de produto: sem faixa numérica de ano)", () => {
    const resultPassado = resolveTermometroReferencia({ mes: 8, ano: 1999 }, REFERENCE_DATE);
    expect(resultPassado).toEqual({ valid: true, mes: 8, ano: 1999 });

    const resultFuturo = resolveTermometroReferencia({ mes: 8, ano: 3050 }, REFERENCE_DATE);
    expect(resultFuturo).toEqual({ valid: true, mes: 8, ano: 3050 });
  });

  it("rejeita ano que não é um número inteiro válido", () => {
    const result = resolveTermometroReferencia({ mes: 8, ano: "abc" }, REFERENCE_DATE);
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.errors).toContainEqual(expect.objectContaining({ field: "ano" }));
    }
  });
});

describe("calcularPercentualMesDecorrido", () => {
  it("cenário: mês/ano de referência é o mês corrente — dia 15 de um mês de 30 dias equivale a 50%", () => {
    // Setembro/2026 tem 30 dias (mês real, escolhido para reproduzir com
    // exatidão o exemplo do BDD, que descreve "30 dias" e "dia 15").
    const referenceDate = new Date("2026-09-15T00:00:00.000Z");
    const percentual = calcularPercentualMesDecorrido(9, 2026, referenceDate);
    expect(percentual).toBeCloseTo(50, 5);
  });

  it("cenário: hoje é o último dia do mês — equivale a 100% do mês decorrido, mesmo em um mês corrente", () => {
    const referenceDate = new Date("2026-08-31T00:00:00.000Z");
    const percentual = calcularPercentualMesDecorrido(8, 2026, referenceDate);
    expect(percentual).toBe(100);
  });

  it("cenário: mês/ano de referência anterior ao corrente (mês já encerrado) — sempre 100%", () => {
    const referenceDate = new Date("2026-08-12T00:00:00.000Z");
    const percentual = calcularPercentualMesDecorrido(6, 2026, referenceDate);
    expect(percentual).toBe(100);
  });

  it("mês/ano de referência posterior ao corrente (mês futuro) — sempre 0%", () => {
    const referenceDate = new Date("2026-08-12T00:00:00.000Z");
    const percentual = calcularPercentualMesDecorrido(12, 2026, referenceDate);
    expect(percentual).toBe(0);
  });
});

describe("classificarStatus", () => {
  it("cenário: status verde — diferença <= 0 e percentual da meta gasta < 100", () => {
    expect(classificarStatus(40, -10)).toBe("verde");
    expect(classificarStatus(50, 0)).toBe("verde");
  });

  it("cenário: status amarelo no limite exato de tolerância (diferença == 15)", () => {
    expect(classificarStatus(65, 15)).toBe("amarelo");
  });

  it("status amarelo dentro da faixa de tolerância (0 < diferença < 15)", () => {
    expect(classificarStatus(55, 5)).toBe("amarelo");
  });

  it("status vermelho quando a diferença excede 15 pontos percentuais", () => {
    expect(classificarStatus(70, 20)).toBe("vermelho");
  });

  it("cenário: status vermelho quando a meta já foi 100% consumida, mesmo com diferença <= 0", () => {
    expect(classificarStatus(100, 0)).toBe("vermelho");
    expect(classificarStatus(120, -5)).toBe("vermelho");
  });
});
