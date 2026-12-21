import { useMemo } from 'react'
import { useTelas } from '@/features/auth/telas'
import {
  doComercial,
  usePessoasDoComercial,
  useVendedoresDasMaternidades,
  type PessoaDoComercial,
} from '@/features/comercial/api/useLeads'

/**
 * QUEM A GESTÃO PODE ESCOLHER COMO VENDEDOR (18/12/2026, pedido do gestor:
 * "aqui era o lugar ideal pra eu ter a opção dos 3 vendedores que nós temos").
 *
 * É o TIME COMERCIAL dos filtros do CRM (`doComercial`) — e não toda pessoa com
 * a tela Comercial, que inclui a gestão inteira e enchia a lista de nomes que
 * não vendem. Sem ninguém assim (o time ainda não foi montado na
 * Distribuição), volta para quem pode receber, para a escolha não sumir.
 *
 * Só a gestão (tela Equipe) escolhe; para os outros a lista vem vazia. O banco
 * confere as duas coisas (`registrar_venda_do_caso`, `corrigir_vendedor_da_venda`).
 */
export function useQuemVende(): {
  gestao: boolean
  vendedores: PessoaDoComercial[]
  /** Os ids que o banco aceita como vendedor — mais largo que a lista: a gestão conta. */
  creditaveis: ReadonlySet<string>
} {
  const gestao = useTelas().has('equipe')
  const { data: pessoas = [] } = usePessoasDoComercial()
  const { data: daMaternidade = [] } = useVendedoresDasMaternidades()
  const vendedores = useMemo(() => {
    if (!gestao) return []
    const time = doComercial(pessoas, daMaternidade)
    return time.length > 0 ? time : pessoas.filter((p) => p.podeReceber)
  }, [gestao, pessoas, daMaternidade])
  const creditaveis = useMemo(
    () => new Set(gestao ? pessoas.filter((p) => p.podeReceber).map((p) => p.id) : []),
    [gestao, pessoas],
  )
  return { gestao, vendedores, creditaveis }
}
