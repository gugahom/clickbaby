import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Json } from '@/types/database'
import type { LinhaParaImportar } from '../importacao/planilha'

/**
 * A IMPORTAÇÃO DA PLANILHA (01/12/2026, fase A3). Os lotes são lidos direto da
 * tabela (a RLS os abre para quem tem a tela Comercial); importar, desfazer e
 * liberar são RPCs da gestão — telas Comercial e Equipe —, e o banco confere.
 */

const CHAVE = ['comercial'] as const

export interface ResumoDoLote {
  linhas: number
  criados: number
  jaExistiam: number
  repetidos: number
  porSituacao: Record<string, number>
  removidos: number | null
  mantidos: number | null
}

export interface Lote {
  id: string
  criadoEm: string
  criadoPor: string
  abas: string[]
  resumo: ResumoDoLote
  liberadoEm: string | null
  desfeitoEm: string | null
}

function numero(v: Json | undefined): number {
  return typeof v === 'number' ? v : 0
}

function resumoDe(r: Json): ResumoDoLote {
  const o = r !== null && typeof r === 'object' && !Array.isArray(r) ? r : {}
  const por = o.por_situacao
  return {
    linhas: numero(o.linhas),
    criados: numero(o.criados),
    jaExistiam: numero(o.ja_existiam),
    repetidos: numero(o.repetidos),
    porSituacao:
      por !== null && typeof por === 'object' && !Array.isArray(por)
        ? Object.fromEntries(Object.entries(por).map(([k, v]) => [k, numero(v)]))
        : {},
    removidos: typeof o.removidos === 'number' ? o.removidos : null,
    mantidos: typeof o.mantidos === 'number' ? o.mantidos : null,
  }
}

/** As importações feitas, da mais nova para a mais antiga. São poucas — sem paginação. */
export function useLotes() {
  return useQuery({
    queryKey: [...CHAVE, 'lotes'],
    queryFn: async (): Promise<Lote[]> => {
      const { data, error } = await supabase
        .from('lotes_de_leads')
        .select('id, created_at, criado_por, abas, resumo, liberado_em, desfeito_em')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
      if (error) throw error
      return data.map((l) => ({
        id: l.id,
        criadoEm: l.created_at,
        criadoPor: l.criado_por,
        abas: l.abas,
        resumo: resumoDe(l.resumo),
        liberadoEm: l.liberado_em,
        desfeitoEm: l.desfeito_em,
      }))
    },
  })
}

function useGestoDaImportacao<T, R>(fazer: (args: T) => Promise<R>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fazer,
    onSettled: () => qc.invalidateQueries({ queryKey: CHAVE }),
  })
}

export function useImportarLeads() {
  return useGestoDaImportacao(async (a: { abas: string[]; linhas: LinhaParaImportar[] }) => {
    const { data, error } = await supabase.rpc('importar_leads', {
      p_abas: a.abas,
      // As linhas já são JSON puro (texto, número, booleano e nulo).
      p_linhas: a.linhas as unknown as Json,
    })
    if (error) throw new Error(error.message)
    return resumoDe(data)
  })
}

export function useDesfazerImportacao() {
  return useGestoDaImportacao(async (loteId: string) => {
    const { data, error } = await supabase.rpc('desfazer_importacao_de_leads', { p_lote_id: loteId })
    if (error) throw new Error(error.message)
    return resumoDe(data)
  })
}

export function useLiberarImportacao() {
  return useGestoDaImportacao(async (loteId: string) => {
    const { error } = await supabase.rpc('liberar_importacao_de_leads', { p_lote_id: loteId })
    if (error) throw new Error(error.message)
  })
}

/** O que a planilha dizia do lead — a ficha lê quando o lead veio de uma importação. */
export function useRetratoDaPlanilha(leadId: string, ativo: boolean) {
  return useQuery({
    queryKey: [...CHAVE, 'retrato', leadId],
    enabled: ativo,
    staleTime: Infinity,
    queryFn: async (): Promise<Record<string, Json> | null> => {
      const { data, error } = await supabase
        .from('leads_da_planilha')
        .select('linha')
        .eq('lead_id', leadId)
        .maybeSingle()
      if (error) throw error
      const linha = data?.linha
      return linha !== null && linha !== undefined && typeof linha === 'object' && !Array.isArray(linha)
        ? (linha as Record<string, Json>)
        : null
    },
  })
}
