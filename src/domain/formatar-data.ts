/**
 * Formata uma data para o padrão brasileiro `dd/mm/aaaa`, usado em qualquer
 * campo de data retornado em respostas JSON da API (ver
 * docs/backlog/escopo-termometro-gastos.md, regra de negócio 4 — revisada).
 *
 * Usa os componentes UTC da data, não os componentes de fuso horário local
 * do processo Node, pois as datas de gasto são sempre interpretadas e
 * comparadas em UTC (ver src/domain/gasto.ts, parseDateOnly/startOfUtcDay) —
 * usar componentes locais poderia deslocar o dia exibido dependendo do fuso
 * horário configurado no ambiente onde o servidor roda.
 *
 * Dia e mês são preenchidos com zero à esquerda quando têm um único dígito
 * (ex: "01/08/2026", nunca "1/8/2026").
 */
export function formatarDataBr(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const year = date.getUTCFullYear();
  return `${day}/${month}/${year}`;
}
