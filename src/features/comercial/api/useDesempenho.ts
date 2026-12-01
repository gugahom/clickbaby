import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

/**
 * METAS E DESEMPENHO DO COMERCIAL (01/12/2026, a tela inicial nova). As metas
 * são poucas linhas — lidas inteiras —, e a meta de uma semana é a última linha
 * da pessoa que vale desde a segunda-feira dela ou antes (migration
 * 20261201200637). O desempenho vem somado do banco, por pessoa e dia.
 */

const CHAVE = ['comercial'] as const

export interface MetaDeVenda {
  /** Nulo = a meta do time. */
  pessoaId: string | null
  valor: number
  valeDesde: string
  criadaEm: string
}

export function useMetas() {
  return useQuery({
    queryKey: [...CHAVE, 'metas'],
    queryFn: async (): Promise<MetaDeVenda[]> => {
      const { data, error } = await supabase
        .from('metas_de_venda')
        .select('pessoa_id, valor, vale_desde, created_at')
        .order('vale_desde', { ascending: true })
        .order('created_at', { ascending: true })
      if (error) throw error
      return data.map((m) => ({
        pessoaId: m.pessoa_id,
        valor: Number(m.valor),
        valeDesde: m.vale_desde,
        criadaEm: m.created_at,
      }))
    },
    staleTime: 60_000,
  })
}

/** A meta que vale na semana que começa em `segunda`: a última linha da pessoa até ali. Nula sem meta. */
export function metaDaSemana(metas: MetaDeVenda[], pessoaId: string | null, segunda: string): number | null {
  let valor: number | null = null
  for (const m of metas) {
    if (m.pessoaId === pessoaId && m.valeDesde <= segunda) valor = m.valor
  }
  return valor === null || valor === 0 ? null : valor
}

export interface DiaDeDesempenho {
  pessoaId: string
  dia: string
  vendido: number
  casosVendidos: number
  contatos: number
}

export function useDesempenho(inicio: string, fim: string) {
  return useQuery({
    queryKey: [...CHAVE, 'desempenho', inicio, fim],
    queryFn: async (): Promise<DiaDeDesempenho[]> => {
      const { data, error } = await supabase.rpc('desempenho_do_comercial', { p_inicio: inicio, p_fim: fim })
      if (error) throw new Error(error.message)
      return data.map((d) => ({
        pessoaId: d.pessoa_id,
        dia: d.dia,
        vendido: Number(d.vendido),
        casosVendidos: d.casos_vendidos,
        contatos: d.contatos,
      }))
    },
    refetchInterval: 60_000,
  })
}

export function useDefinirMeta() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: { pessoaId: string | null; valor: number }) => {
      const { error } = await supabase.rpc('definir_meta_de_venda', {
        p_pessoa_id: a.pessoaId as string,
        p_valor: a.valor,
      })
      if (error) throw new Error(error.message)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: [...CHAVE, 'metas'] }),
  })
}

// ---------------------------------------------------------------------------
// As semanas — de segunda a domingo, no fuso da operação
// ---------------------------------------------------------------------------

/** A segunda-feira da semana do dia ('YYYY-MM-DD'). */
export function segundaDaSemana(dia: string): string {
  const [a = 1970, m = 1, d = 1] = dia.split('-').map(Number)
  const data = new Date(Date.UTC(a, m - 1, d))
  const diaDaSemana = (data.getUTCDay() + 6) % 7 // segunda = 0
  data.setUTCDate(data.getUTCDate() - diaDaSemana)
  return data.toISOString().slice(0, 10)
}

export function somarDiasIso(dia: string, n: number): string {
  const [a = 1970, m = 1, d = 1] = dia.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10)
}

const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
export const emReais = (v: number) => reais.format(v)
