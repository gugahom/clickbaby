import { useQuery, type QueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { LinhaDeVenda, MudancaDaVenda, PrecoDoPacote } from '../lib/vendas'

const CHAVE = 'venda-do-caso'

export interface VendaDoCaso {
  linhas: LinhaDeVenda[]
  total: number
  /** O link do contrato, ou nulo. Credencial de acesso: nunca para log. */
  contrato: string | null
}

/**
 * O VALOR VENDIDO E O CONTRATO DE UM CASO. A RLS só devolve linhas para
 * atendimento e adm — para a fotógrafa a consulta volta VAZIA, e por isso quem
 * mostra confere o papel antes, em vez de pintar "nada lançado" para quem não
 * pode ver. A soma é do cliente porque a lista inteira de UM caso está na tela
 * (a mesma regra do total de despesas do card).
 */
export function useVendaDoCaso(casoId: string | null, habilitado = true) {
  return useQuery({
    queryKey: [CHAVE, casoId],
    enabled: habilitado && casoId !== null,
    staleTime: 0,
    queryFn: async (): Promise<VendaDoCaso> => {
      const [vendas, contrato] = await Promise.all([
        supabase
          .from('vendas_do_caso')
          .select(
            'id, item, descricao, valor, forma_pagamento, parcelas, valor_parcela, created_at, vendido_por, registrado:pessoas!vendas_do_caso_registrado_por_fkey(nome), vendido:pessoas!vendas_do_caso_vendido_por_fkey(nome)',
          )
          .eq('caso_id', casoId ?? '')
          .order('created_at', { ascending: true })
          .order('id', { ascending: true }),
        supabase.from('contratos_dos_casos').select('url').eq('caso_id', casoId ?? '').maybeSingle(),
      ])
      if (vendas.error) throw new Error(vendas.error.message)
      if (contrato.error) throw new Error(contrato.error.message)
      const linhas = vendas.data.map((v) => ({
        id: v.id,
        item: v.item,
        descricao: v.descricao,
        valor: Number(v.valor),
        forma: v.forma_pagamento,
        parcelas: v.parcelas,
        valorParcela: v.valor_parcela === null ? null : Number(v.valor_parcela),
        registradoPorNome: v.registrado?.nome ?? null,
        vendidoPorId: v.vendido_por,
        vendidoPorNome: v.vendido?.nome ?? null,
        registradoEm: v.created_at,
      }))
      return {
        linhas,
        // Em centavos para a soma não acumular erro de ponto flutuante.
        total: linhas.reduce((t, l) => t + Math.round(l.valor * 100), 0) / 100,
        contrato: contrato.data?.url ?? null,
      }
    },
  })
}

/**
 * Grava o que o formulário do Calendário mudou: o contrato, as linhas apagadas
 * e as novas, nessa ordem. São chamadas separadas, como o termo — o caso já
 * está salvo quando isto roda, e o erro diz que foi a venda que não entrou.
 */
export async function salvarVendaDoCaso(
  casoId: string,
  mudanca: MudancaDaVenda,
  /** 'so_venda': lançada sozinha (DialogoLancarVenda), sem caso salvo antes. */
  contexto: 'com_caso' | 'so_venda' = 'com_caso',
): Promise<void> {
  const falhou = (e: { message: string }) =>
    new Error(contexto === 'com_caso' ? `O caso foi salvo, mas a venda não: ${e.message}` : e.message)

  if (mudanca.contrato !== undefined) {
    const { error } = await supabase.rpc('definir_contrato_do_caso', { p_caso_id: casoId, p_url: mudanca.contrato })
    if (error) throw falhou(error)
  }
  for (const id of mudanca.removidas) {
    const { error } = await supabase.rpc('remover_venda_do_caso', { p_venda_id: id })
    if (error) throw falhou(error)
  }
  for (const c of mudanca.corrigidas ?? []) {
    try {
      await corrigirVendedorDaVenda(c.vendaId, c.pessoaId)
    } catch (e) {
      throw falhou(e instanceof Error ? e : { message: 'Não deu para corrigir quem vendeu.' })
    }
  }
  for (const n of mudanca.novas) {
    const { error } = await supabase.rpc('registrar_venda_do_caso', {
      p_caso_id: casoId,
      p_item: n.item,
      p_valor: n.valor,
      ...(n.descricao ? { p_descricao: n.descricao } : {}),
      // A condição do cartão (27/10/2026): as duas juntas, ou nenhuma.
      ...(n.valorParcela !== null && n.parcelas !== null
        ? { p_parcelas: n.parcelas, p_valor_parcela: n.valorParcela }
        : {}),
      // A gestão lançando no nome de quem vendeu (16/12/2026).
      ...(mudanca.vendidoPor ? { p_vendido_por: mudanca.vendidoPor } : {}),
    })
    if (error) throw falhou(error)
  }
}

/**
 * Troca quem VENDEU uma linha que já está no banco (18/12/2026). Só a gestão; o
 * valor e o item não mudam — esses se corrigem apagando e lançando de novo.
 */
export async function corrigirVendedorDaVenda(vendaId: string, pessoaId: string): Promise<void> {
  const { error } = await supabase.rpc('corrigir_vendedor_da_venda', { p_venda_id: vendaId, p_vendido_por: pessoaId })
  if (error) throw new Error(error.message)
}

/** A venda do caso, e o que SOMA vendas: o ranking e a meta do CRM, e o relatório externo. */
export function invalidarVendas(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: [CHAVE] }),
    queryClient.invalidateQueries({ queryKey: ['comercial', 'desempenho'] }),
    queryClient.invalidateQueries({ queryKey: ['operacao'] }),
  ])
}

/**
 * A TABELA DE PREÇOS (27/10/2026, migration 20261027120001): pacote ×
 * maternidade. São poucas dezenas de linhas e mudam em escala de meses, então
 * vem inteira e com cache longo; quem não vê a venda nem pede (a RLS também
 * devolveria vazio).
 */
export function usePrecoDoPacote(pacoteId: string | null, maternidadeId: string | null, habilitado: boolean) {
  const tabela = useQuery({
    queryKey: ['precos-dos-pacotes'],
    enabled: habilitado,
    staleTime: 30 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('precos_dos_pacotes')
        .select('pacote_id, maternidade_id, parcelas, valor_parcela, valor_pix')
      if (error) throw new Error(error.message)
      return data
    },
  })
  const linha = tabela.data?.find((l) => l.pacote_id === pacoteId && l.maternidade_id === maternidadeId)
  const preco: PrecoDoPacote | null = linha
    ? { parcelas: linha.parcelas, valorParcela: Number(linha.valor_parcela), valorPix: Number(linha.valor_pix) }
    : null
  return { preco, carregando: habilitado && tabela.isPending }
}
