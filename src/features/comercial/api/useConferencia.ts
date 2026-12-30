import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { invalidarVendas } from '@/features/vendas/api/useVendaDoCaso'

/**
 * AS VENDAS DA REPESCAGEM NO NOME DE OUTRA PESSOA (30/12/2026, o gestor: "a
 * Valerie não está contabilizando algumas vendas dela"). Quem faz a repescagem
 * vende para todas as maternidades, e até aqui a venda ficava com o vendedor da
 * maternidade ou com quem digitou. O banco sugere quais são; quem decide é a
 * gestão, uma a uma.
 */
export interface VendaParaConferir {
  casoId: string
  maeNome: string
  bebeNome: string | null
  maternidade: string | null
  dpp: string | null
  /** O dia em que a venda foi LANÇADA, que é o que o ranking conta. */
  lancadaEm: string
  total: number
  vendidoPorNome: string
  /** O lead está ligado ao caso; falso = foi achado por nome, maternidade e DPP. */
  ligado: boolean
  fechouDepoisDaDpp: boolean
  repescagemFalou: boolean
  naPlanilha: boolean
}

const CHAVE = ['comercial', 'conferir'] as const

export function useVendasParaConferir(habilitado: boolean) {
  return useQuery({
    queryKey: CHAVE,
    enabled: habilitado,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<VendaParaConferir[]> => {
      const { data, error } = await supabase.rpc('vendas_para_conferir')
      if (error) throw new Error(error.message)
      return data.map((v) => ({
        casoId: v.caso_id,
        maeNome: v.mae_nome,
        bebeNome: v.bebe_nome,
        maternidade: v.maternidade,
        dpp: v.dpp,
        lancadaEm: v.lancada_em,
        total: Number(v.total),
        vendidoPorNome: v.vendido_por_nome,
        ligado: v.ligado,
        fechouDepoisDaDpp: v.fechou_depois,
        repescagemFalou: v.falou_com_ela,
        naPlanilha: v.na_planilha,
      }))
    },
  })
}

/** Passa a venda para alguém, ou — com `pessoaId` nulo — confirma quem está. */
export function useConferirVenda() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (a: { casoId: string; pessoaId: string | null }) => {
      const { error } = await supabase.rpc('conferir_vendedor_do_caso', {
        p_caso_id: a.casoId,
        ...(a.pessoaId ? { p_vendido_por: a.pessoaId } : {}),
      })
      if (error) throw new Error(error.message)
    },
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: CHAVE }), invalidarVendas(queryClient)]),
  })
}
