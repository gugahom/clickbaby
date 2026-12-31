import { createContext, useContext } from 'react'
import type { PessoaDoComercial } from '../api/useLeads'
import type { TrabalhoDoDia } from '../lib/hoje'
import type { Lead, ResultadoContato } from '../lib/leads'

/**
 * O QUE TODA PÁGINA DO CRM ENXERGA. Os leads chegam UMA vez, no layout, e
 * cada página recorta o que precisa: a fila do Início, a tabela de Leads e o
 * Funil leem a mesma lista, então não discordam entre si.
 *
 * Os GESTOS também moram aqui: abrir a ficha e registrar contato são os mesmos
 * em qualquer página, e o diálogo é um só, no layout.
 */
export type Escopo = 'meus' | 'equipe'

export interface ContextoDoCrm {
  /**
   * Os leads que a pessoa TRABALHA: quem não faz a repescagem nem é da gestão não
   * vê o que passou da DPP (30/12/2026).
   */
  leads: Lead[]
  /** Todos, sem esse corte — só para saber que um telefone já está cadastrado. */
  todosOsLeads: Lead[]
  /** Vê a repescagem e o histórico: quem a faz, ou a gestão. */
  veRepescagem: boolean
  /**
   * Acompanha o time: vê os números da carteira inteira e o dia de cada vendedor. É a
   * função Gestão ou a tela Equipe. MUDAR meta, distribuição e vendas continua
   * pedindo a tela Equipe, que é o que o banco confere.
   */
  gestao: boolean
  /** O que falta atender hoje e o que já foi atendido, do time inteiro (30/12/2026). */
  trabalho: TrabalhoDoDia
  /** Os da lente escolhida — "Meus" ou "Equipe". */
  visiveis: Lead[]
  carregando: boolean
  erro: string | null
  escopo: Escopo
  hoje: string
  pessoas: PessoaDoComercial[]
  /** Só quem é do comercial — os nomes dos filtros (ver `doComercial`). */
  comercial: PessoaDoComercial[]
  /** O lead com a ficha aberta, para a linha dele aparecer marcada. */
  leadAberto: string | null
  abrirLead: (id: string, aviso?: string) => void
  registrarContato: (lead: Lead, resultado?: ResultadoContato) => void
  novoLead: () => void
}

export const CrmContexto = createContext<ContextoDoCrm | null>(null)

export function useCrm(): ContextoDoCrm {
  const ctx = useContext(CrmContexto)
  if (!ctx) throw new Error('useCrm fora do CrmLayout')
  return ctx
}
