import { formatarMoeda, lerValorEmReais } from '@/lib/formato'
import type { Database } from '@/types/database'

/**
 * O VALOR DA VENDA E O CONTRATO DO CASO (14/10/2026, migration 20261014104728).
 *
 * Uma LISTA por caso (decisão do gestor): o pacote numa linha, e cada venda a
 * mais — "depois ele pode vender o Reels e ir adicionando" — na sua. Não existe
 * editar uma linha: valor errado se apaga e se lança de novo, como a despesa.
 *
 * AS DUAS CONDIÇÕES (27/10/2026, migration 20261027120001, o quadro do gestor):
 * cada linha diz "até 6x de R$ 265,00 ou R$ 1.490,00 no Pix". O `valor` é o do
 * PIX, e é ele que conta como vendido; a condição do cartão vem ao lado e é
 * opcional. O pacote vem pronto da TABELA DE PREÇOS (pacote × maternidade), e o
 * "Editar" troca os valores numa negociação.
 */
export type ItemDeVenda = Database['public']['Enums']['item_de_venda']

/** A ordem do seletor: o pacote primeiro, que é a venda de todo caso. */
export const ITENS_DE_VENDA: ItemDeVenda[] = ['pacote', 'reels', 'new_born', 'foto_livro', 'outro']

export const ROTULO_ITEM_DE_VENDA: Record<ItemDeVenda, string> = {
  pacote: 'Pacote',
  reels: 'Reels',
  new_born: 'New Born',
  foto_livro: 'Foto/Livro',
  outro: 'Outro',
}

/**
 * A FORMA EM QUE FOI PAGO (26/10/2026). Só as linhas daquele dia a têm: desde
 * 27/10 a venda guarda a CONDIÇÃO, e como o cliente pagou deixou de ser
 * perguntado. Fica para mostrar essas linhas como foram lançadas.
 */
export type FormaDePagamento = Database['public']['Enums']['forma_de_pagamento']

/** "Até 1x" a "até 12x" no seletor. O banco aceita até 24. */
export const PARCELAS = Array.from({ length: 12 }, (_, i) => i + 1)

/** A condição de uma linha da tabela de preços (`precos_dos_pacotes`). */
export interface PrecoDoPacote {
  parcelas: number
  valorParcela: number
  valorPix: number
}

export interface LinhaDeVenda {
  id: string
  item: ItemDeVenda
  descricao: string | null
  /** O do Pix, desde 27/10/2026 — o que conta como vendido. */
  valor: number
  forma: FormaDePagamento | null
  parcelas: number | null
  /** Com ele, "até `parcelas`x de tanto no cartão" (27/10/2026). */
  valorParcela: number | null
  registradoPorNome: string | null
  /** Quem VENDEU (16/12/2026): é a quem o desempenho do comercial credita. */
  vendidoPorId: string
  vendidoPorNome: string | null
  registradoEm: string
}

/** Uma linha ainda não salva: o formulário só grava no "Salvar". */
export interface LinhaNova {
  chave: string
  item: ItemDeVenda
  descricao: string
  valor: number
  /** Os dois juntos, ou nenhum: a condição do cartão é opcional. */
  parcelas: number | null
  valorParcela: number | null
}

export interface Rascunho {
  item: ItemDeVenda
  /** O valor no Pix. */
  valor: string
  descricao: string
  parcelas: number
  /** O valor de cada parcela no cartão; vazio = sem condição de cartão. */
  valorParcela: string
  /** Apertou "Editar": a tabela de preços deixa de preencher o pacote. */
  editado: boolean
}

/**
 * O QUE O FORMULÁRIO MUDOU, guardado à parte do que veio do banco — a lista do
 * banco chega depois do formulário abrir, e começar o estado a partir dela
 * correria contra a consulta.
 */
export interface EstadoDaVenda {
  /** Nulo = ninguém mexeu: vale o que está no banco. */
  contrato: string | null
  removidas: string[]
  novas: LinhaNova[]
  rascunho: Rascunho
  /**
   * Quem vendeu as linhas NOVAS (16/12/2026): nulo = ninguém escolheu, e vale
   * quem vendeu o resto do caso, ou quem está lançando (`vendedorDasNovas`). Só
   * a gestão escolhe outra pessoa — o gestor que cria casos à mão não pode
   * ficar com as vendas do time no nome dele.
   */
  vendidoPor: string | null
  /**
   * QUEM VENDEU AS LINHAS QUE JÁ ESTÃO NO BANCO, corrigido (18/12/2026, pedido
   * do gestor: "essa venda aqui é do Gui"): id da venda → pessoa. Só a gestão
   * mexe, e vale no Salvar, como o resto do formulário.
   */
  vendedores: Record<string, string>
}

export const RASCUNHO_VAZIO: Rascunho = {
  item: 'pacote',
  valor: '',
  descricao: '',
  parcelas: 6,
  valorParcela: '',
  editado: false,
}

export const VENDA_INTOCADA: EstadoDaVenda = {
  contrato: null,
  removidas: [],
  novas: [],
  rascunho: RASCUNHO_VAZIO,
  vendidoPor: null,
  vendedores: {},
}

export interface MudancaDaVenda {
  /** Ausente = o contrato não mudou; vazio = tirar. */
  contrato?: string
  /** Ausente = as linhas novas são de quem lança. */
  vendidoPor?: string
  /** O vendedor corrigido das linhas que já existiam (18/12/2026). */
  corrigidas?: { vendaId: string; pessoaId: string }[]
  removidas: string[]
  novas: { item: ItemDeVenda; valor: number; descricao: string | null; parcelas: number | null; valorParcela: number | null }[]
}

type LinhaComVendedor = { id: string; vendidoPorId: string }

/** Quem vendeu as linhas do banco COMO VÃO FICAR ao salvar, sem repetir. */
function vendedoresDoCaso(estado: EstadoDaVenda, linhas: LinhaComVendedor[]): string[] {
  return [
    ...new Set(
      linhas.filter((l) => !estado.removidas.includes(l.id)).map((l) => estado.vendedores[l.id] ?? l.vendidoPorId),
    ),
  ]
}

/**
 * De quem são as linhas novas, ou nulo = de quem lança. A venda a mais num caso
 * que o Gui vendeu é do Gui, a não ser que a gestão diga outra coisa: o campo
 * mostra um nome só, e creditar outra pessoa seria mentir na tela.
 * `creditaveis` são as pessoas que o banco aceita — vazio para quem não é da
 * gestão, que só lança no próprio nome.
 *
 * `padrao` é de quem a venda é pela regra do lead (`vendedor_do_fechamento`,
 * 30/12/2026): fechando um lead na repescagem, de quem a faz. Só a escolha da
 * gestão ganha dela.
 */
export function vendedorDasNovas(
  estado: EstadoDaVenda,
  linhas: LinhaComVendedor[],
  creditaveis: ReadonlySet<string>,
  padrao: string | null = null,
): string | null {
  if (estado.vendidoPor !== null) return estado.vendidoPor
  if (padrao !== null && creditaveis.has(padrao)) return padrao
  const [unico, ...outros] = vendedoresDoCaso(estado, linhas)
  return unico !== undefined && outros.length === 0 && creditaveis.has(unico) ? unico : null
}

/** O que o campo "Vendido por" mostra: a pessoa, ou nulo com mais de um vendedor. */
export function vendedorDaVenda(
  estado: EstadoDaVenda,
  linhas: LinhaComVendedor[],
  novasSaoDe: string | null,
): string | null {
  const todos = new Set(vendedoresDoCaso(estado, linhas))
  if (novasSaoDe !== null && (todos.size === 0 || estado.novas.length > 0)) todos.add(novasSaoDe)
  const [unico, ...outros] = todos
  return unico !== undefined && outros.length === 0 ? unico : null
}

/**
 * O CAMPO "VENDIDO POR" VALE PARA A VENDA INTEIRA (21/12/2026, o gestor: "vai
 * passar essa venda para o Guilherme, e conclui, não salva"). Ele só valia para
 * as linhas novas: num caso já lançado, trocar ali e salvar não gravava nada, e
 * o formulário fechava como se tivesse gravado.
 */
export function trocarVendedorDaVenda(
  estado: EstadoDaVenda,
  linhas: LinhaComVendedor[],
  pessoaId: string,
): EstadoDaVenda {
  const vendedores: Record<string, string> = {}
  for (const l of linhas) {
    if (!estado.removidas.includes(l.id) && l.vendidoPorId !== pessoaId) vendedores[l.id] = pessoaId
  }
  return { ...estado, vendedores, vendidoPor: pessoaId }
}

/** O link tem cara de link? Espelho da checagem de `definir_contrato_do_caso`. */
export function linkValido(url: string): boolean {
  return /^https?:\/\/\S+$/i.test(url.trim())
}

/** 1490 -> "1.490,00": o número no formato que o campo de valor lê de volta. */
function emCampo(valor: number): string {
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/**
 * A TABELA SÓ VALE PARA O PRIMEIRO PACOTE: com uma linha de pacote já lançada
 * (no banco ou nesta tela), preencher outra igual seria convidar a venda em
 * dobro. Nula também quando o pacote não tem preço naquela maternidade.
 */
export function tabelaAplicavel(
  tabela: PrecoDoPacote | null,
  linhasDoBanco: { id: string; item: ItemDeVenda }[],
  estado: EstadoDaVenda,
): PrecoDoPacote | null {
  if (!tabela) return null
  const jaTemPacote =
    linhasDoBanco.some((l) => l.item === 'pacote' && !estado.removidas.includes(l.id)) ||
    estado.novas.some((l) => l.item === 'pacote')
  return jaTemPacote ? null : tabela
}

/** O pacote ainda segue a tabela: ninguém apertou "Editar". */
export function rascunhoDaTabela(r: Rascunho, tabela: PrecoDoPacote | null): tabela is PrecoDoPacote {
  return r.item === 'pacote' && tabela !== null && !r.editado
}

/** O rascunho como ele vale: com o pacote preenchido pela tabela, quando é o caso. */
export function rascunhoEfetivo(r: Rascunho, tabela: PrecoDoPacote | null): Rascunho {
  if (!rascunhoDaTabela(r, tabela)) return r
  return { ...r, valor: emCampo(tabela.valorPix), parcelas: tabela.parcelas, valorParcela: emCampo(tabela.valorParcela) }
}

/** "Editar": os valores da tabela viram o ponto de partida da negociação. */
export function editarRascunho(r: Rascunho, tabela: PrecoDoPacote | null): Rascunho {
  return { ...rascunhoEfetivo(r, tabela), editado: true }
}

/** O que falta para o rascunho virar linha, ou nulo se está pronto. */
export function problemaDoRascunho(r: Rascunho): string | null {
  if (lerValorEmReais(r.valor) === null) return 'o valor no Pix (maior que zero, como 1.490,00)'
  if (r.valorParcela.trim() !== '' && lerValorEmReais(r.valorParcela) === null) {
    return 'o valor da parcela (maior que zero, como 265,00)'
  }
  if (r.item === 'outro' && r.descricao.trim() === '') return 'o que foi vendido em "Outro"'
  return null
}

export function linhaDoRascunho(r: Rascunho): LinhaNova {
  const valorParcela = lerValorEmReais(r.valorParcela)
  return {
    chave: `${Date.now()}-${Math.random()}`,
    item: r.item,
    descricao: r.item === 'outro' ? r.descricao.trim() : '',
    valor: lerValorEmReais(r.valor) as number,
    parcelas: valorParcela === null ? null : r.parcelas,
    valorParcela,
  }
}

/** O rascunho limpo depois de uma linha entrar: o pacote já foi, sugere o Reels. */
export function proximoRascunho(r: Rascunho): Rascunho {
  return { ...RASCUNHO_VAZIO, item: r.item === 'pacote' ? 'reels' : r.item, parcelas: r.parcelas }
}

/**
 * A mudança a gravar, ou o motivo de não dar para salvar. O RASCUNHO ENTRA
 * SOZINHO quando está completo: quem digitou o valor e apertou "Salvar" sem
 * apertar "Adicionar" não pode perder a venda em silêncio. Rascunho pela
 * metade segura o Salvar, pelo mesmo motivo.
 *
 * O PACOTE QUE VEIO DA TABELA, sem ninguém digitar nada, só entra sozinho onde
 * salvar É lançar a venda (`entraSozinho`): o caso novo e o "Lançar venda". No
 * "Editar caso" de quem só foi trocar a hora, ele não pode virar venda sem um
 * gesto — a tela pede o "+".
 */
export function mudancaDaVenda(
  estado: EstadoDaVenda,
  contratoAtual: string | null,
  {
    tabela = null,
    entraSozinho = false,
    linhas,
    creditaveis,
    padrao = null,
  }: {
    tabela?: PrecoDoPacote | null
    entraSozinho?: boolean
    /** As linhas do banco e quem pode receber a venda (`vendedorDasNovas`). */
    linhas: LinhaComVendedor[]
    creditaveis: ReadonlySet<string>
    /** De quem é a venda pela regra do lead, quando há um. */
    padrao?: string | null
  },
): { mudanca: MudancaDaVenda; falta: null } | { mudanca: null; falta: string } {
  const bruto = estado.rascunho
  const r = rascunhoEfetivo(bruto, tabela)
  const digitado = bruto.valor.trim() !== '' || bruto.descricao.trim() !== '' || bruto.valorParcela.trim() !== ''
  const rascunhoEntra = digitado || (rascunhoDaTabela(bruto, tabela) && entraSozinho)
  const problema = rascunhoEntra ? problemaDoRascunho(r) : null
  if (problema) return { mudanca: null, falta: `na venda, ${problema}` }

  const contrato = estado.contrato === null ? null : estado.contrato.trim()
  if (contrato && !linkValido(contrato)) {
    return { mudanca: null, falta: 'o link do contrato completo (começando com https://)' }
  }

  const novas = [...estado.novas, ...(rascunhoEntra ? [linhaDoRascunho(r)] : [])]
  // A linha que vai sair não precisa de vendedor novo.
  const corrigidas = Object.entries(estado.vendedores)
    .filter(([vendaId]) => !estado.removidas.includes(vendaId))
    .map(([vendaId, pessoaId]) => ({ vendaId, pessoaId }))
  const vendidoPor = vendedorDasNovas(estado, linhas, creditaveis, padrao)
  return {
    falta: null,
    mudanca: {
      ...(contrato !== null && contrato !== (contratoAtual ?? '') ? { contrato } : {}),
      ...(vendidoPor ? { vendidoPor } : {}),
      ...(corrigidas.length > 0 ? { corrigidas } : {}),
      removidas: estado.removidas,
      novas: novas.map((n) => ({
        item: n.item,
        valor: n.valor,
        descricao: n.descricao || null,
        parcelas: n.parcelas,
        valorParcela: n.valorParcela,
      })),
    },
  }
}

export function rotuloDaLinha(l: { item: ItemDeVenda; descricao: string | null }): string {
  return l.item === 'outro' && l.descricao ? l.descricao : ROTULO_ITEM_DE_VENDA[l.item]
}

type Condicao = Pick<LinhaDeVenda, 'forma' | 'parcelas' | 'valorParcela'>

/** O que vem depois do valor: "no Pix", ou como a linha de 26/10 foi paga. */
export function sufixoDoValor(l: Condicao): string | null {
  if (l.valorParcela !== null || l.forma === 'pix') {
    return l.forma === 'pix' && (l.parcelas ?? 1) > 1 ? `no Pix em ${l.parcelas}x` : 'no Pix'
  }
  if (l.forma === 'cartao') return `no cartão em ${l.parcelas ?? 1}x`
  return null
}

/** "ou até 6x de R$ 265,00 no cartão" — nulo quando a linha não tem a condição. */
export function alternativaNoCartao(l: Condicao): string | null {
  if (l.valorParcela === null) return null
  return `ou até ${l.parcelas ?? 1}x de ${formatarMoeda(l.valorParcela)} no cartão`
}
