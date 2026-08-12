// US09 — Tela principal (meta, total gasto, lista de gastos e termômetro).
//
// Implementado em JS puro (ES modules), sem framework, conforme CLAUDE.md.
// Consome as APIs já existentes (US01, US02, US03, US04) sempre sem informar
// `mes`/`ano`, deixando o backend resolver o mês/ano corrente por padrão
// (cenário: "tela principal exibe por padrão os dados do mês corrente, sem
// seletor de mês").
//
// Nenhuma conversão de formato de data é feita aqui: o campo `data` de cada
// gasto já chega da API no formato brasileiro "dd/mm/aaaa" (ver
// docs/backlog/escopo-termometro-gastos.md, regra de negócio 4) e é exibido
// exatamente como recebido.

const CURRENCY_FORMATTER = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const STATUS_COLORS = {
  verde: "#2e7d32",
  amarelo: "#f9a825",
  vermelho: "#c62828",
};

/** Formata um valor numérico como moeda brasileira (R$). Função pura. */
export function formatarMoeda(valor) {
  return CURRENCY_FORMATTER.format(valor);
}

/**
 * Monta o markup SVG de um termômetro vertical, com o preenchimento
 * proporcional ao percentual da meta já gasta e na cor correspondente ao
 * status informado. Função pura (não toca o DOM), para ser testável de
 * forma isolada se necessário.
 */
export function buildTermometroSvg(status, percentualMetaGasta) {
  const cor = STATUS_COLORS[status] ?? "#9e9e9e";

  // cenário: o preenchimento visual da coluna do termômetro é limitado a
  // 0–100%, mesmo que percentualMetaGasta ultrapasse 100 (meta já estourada).
  const percentualPreenchido = Math.min(100, Math.max(0, percentualMetaGasta));

  const alturaTubo = 140;
  const alturaPreenchida = (percentualPreenchido / 100) * alturaTubo;
  const yPreenchido = 10 + (alturaTubo - alturaPreenchida);

  return `
    <svg
      viewBox="0 0 60 200"
      width="80"
      height="260"
      role="img"
      aria-label="Termômetro de gastos, status ${status}, ${percentualMetaGasta}% da meta gasta"
    >
      <rect x="20" y="10" width="20" height="${alturaTubo}" rx="10" fill="#e0e0e0" stroke="#616161" stroke-width="2" />
      <circle cx="30" cy="170" r="25" fill="#e0e0e0" stroke="#616161" stroke-width="2" />
      <rect x="20" y="${yPreenchido}" width="20" height="${alturaPreenchida}" rx="10" fill="${cor}" />
      <circle cx="30" cy="170" r="20" fill="${cor}" />
    </svg>
  `;
}

/** Constrói o texto de um item da lista de gastos. Função pura. */
export function formatarItemGasto(gasto) {
  const descricao = gasto.descricao ? ` — ${gasto.descricao}` : "";
  return `${gasto.data} · ${formatarMoeda(gasto.valor)}${descricao}`;
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(`Requisição para ${url} falhou com status ${response.status}`);
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body;
}

function renderListaGastos(elements, gastos) {
  elements.listaGastos.innerHTML = "";

  if (gastos.length === 0) {
    elements.listaGastosVazia.hidden = false;
    return;
  }

  elements.listaGastosVazia.hidden = true;
  for (const gasto of gastos) {
    const item = document.createElement("li");
    item.textContent = formatarItemGasto(gasto);
    elements.listaGastos.appendChild(item);
  }
}

function showOnly(elements, estado) {
  elements.estadoErro.hidden = estado !== "erro";
  elements.estadoSemMeta.hidden = estado !== "sem_meta";
  elements.estadoDados.hidden = estado !== "dados";
}

/**
 * Carrega os dados da tela principal (termômetro + lista de gastos) e
 * atualiza o DOM de acordo com o estado resultante: dados completos, sem
 * meta, ou erro.
 */
export async function carregarTelaPrincipal(elements) {
  let termometro;
  try {
    // cenário: a tela chama a API de termômetro sem informar mes/ano,
    // usando o padrão de mês/ano corrente definido pela própria API.
    termometro = await fetchJson("/api/termometro");
  } catch (err) {
    // cenário: a API de status do termômetro está indisponível ou retorna
    // erro — exibir mensagem amigável, sem exibir dados incompletos/incorretos.
    showOnly(elements, "erro");
    return;
  }

  if (termometro.status === "sem_meta") {
    // cenário: sem meta cadastrada para o mês/ano corrente (limite) — sem
    // termômetro colorido e sem erro, apenas o estado informativo.
    showOnly(elements, "sem_meta");
    return;
  }

  let gastosResposta;
  try {
    // cenário: a tela chama a API de gastos sem informar mes/ano, usando o
    // padrão de mês/ano corrente definido pela própria API.
    gastosResposta = await fetchJson("/api/gastos");
  } catch (err) {
    showOnly(elements, "erro");
    return;
  }

  elements.valorMeta.textContent = formatarMoeda(termometro.valorMeta);
  elements.totalGasto.textContent = formatarMoeda(termometro.totalGasto);
  elements.termometroContainer.innerHTML = buildTermometroSvg(
    termometro.status,
    termometro.percentualMetaGasta
  );
  renderListaGastos(elements, gastosResposta.gastos);

  showOnly(elements, "dados");
}

/**
 * Cadastra a meta do mês/ano corrente (derivado da data local do
 * navegador) a partir do formulário exibido no estado "sem meta", e recarrega
 * a tela em caso de sucesso.
 */
export async function cadastrarMetaMesCorrente(elements, valor) {
  const agora = new Date();
  const mes = agora.getMonth() + 1;
  const ano = agora.getFullYear();

  const response = await fetch("/api/metas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mes, ano, valor }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const mensagem = body?.message ?? "Não foi possível cadastrar a meta. Verifique o valor informado.";
    elements.mensagemErroCadastroMeta.textContent = mensagem;
    elements.mensagemErroCadastroMeta.hidden = false;
    return;
  }

  elements.mensagemErroCadastroMeta.hidden = true;
  await carregarTelaPrincipal(elements);
}

function getElements() {
  return {
    estadoErro: document.getElementById("estado-erro"),
    estadoSemMeta: document.getElementById("estado-sem-meta"),
    estadoDados: document.getElementById("estado-dados"),
    valorMeta: document.getElementById("valor-meta"),
    totalGasto: document.getElementById("total-gasto"),
    termometroContainer: document.getElementById("termometro-svg-container"),
    listaGastos: document.getElementById("lista-gastos"),
    listaGastosVazia: document.getElementById("lista-gastos-vazia"),
    formCadastrarMeta: document.getElementById("form-cadastrar-meta"),
    inputValorMeta: document.getElementById("input-valor-meta"),
    mensagemErroCadastroMeta: document.getElementById("mensagem-erro-cadastro-meta"),
  };
}

function init() {
  const elements = getElements();

  elements.formCadastrarMeta.addEventListener("submit", async (event) => {
    event.preventDefault();
    const valor = Number(elements.inputValorMeta.value);
    await cadastrarMetaMesCorrente(elements, valor);
  });

  carregarTelaPrincipal(elements);
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", init);
}
