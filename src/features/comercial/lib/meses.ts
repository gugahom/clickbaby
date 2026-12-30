import { emTrabalho, noHistorico, type Lead } from './leads'

/**
 * OS LEADS POR MÊS (16/12/2026, pedido do gestor: "viraram apenas uma lista
 * extensa"). O mês é o da DPP, como nas abas do PAINEL DE VENDAS — e não o da
 * entrada: os leads importados da planilha entraram todos no mesmo dia.
 */
export const SEM_DPP = 'sem-dpp'

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

export interface MesDeLeads {
  /** 'YYYY-MM', ou `SEM_DPP`. */
  mes: string
  leads: Lead[]
}

export function mesDoLead(lead: Pick<Lead, 'dpp'>): string {
  return lead.dpp?.slice(0, 7) ?? SEM_DPP
}

/** '2026-12' → 'Dezembro de 2026'. */
export function nomeDoMes(mes: string): string {
  if (mes === SEM_DPP) return 'Sem DPP'
  const [ano, m] = mes.split('-')
  return `${MESES[Number(m) - 1] ?? m} de ${ano}`
}

/** Agrupa sem mexer na ordem de dentro do mês. Quem não tem DPP fica no fim, nos dois sentidos. */
export function agruparPorMes(leads: Lead[], direcao: 'asc' | 'desc' = 'asc'): MesDeLeads[] {
  const grupos = new Map<string, Lead[]>()
  for (const l of leads) {
    const mes = mesDoLead(l)
    const lista = grupos.get(mes)
    if (lista) lista.push(l)
    else grupos.set(mes, [l])
  }
  return [...grupos]
    .map(([mes, lista]) => ({ mes, leads: lista }))
    .sort((a, b) => {
      if (a.mes === SEM_DPP) return 1
      if (b.mes === SEM_DPP) return -1
      return direcao === 'asc' ? a.mes.localeCompare(b.mes) : b.mes.localeCompare(a.mes)
    })
}

export interface ResumoDoMes {
  total: number
  abertos: number
  noHistorico: number
  fecharam: number
  perdidos: number
}

/** O mês inteiro, qualquer que seja a visão aberta: quantos entraram, fecharam e se perderam. */
export function resumosPorMes(leads: Lead[]): Map<string, ResumoDoMes> {
  return new Map(
    agruparPorMes(leads).map(({ mes, leads: lista }) => [
      mes,
      {
        total: lista.length,
        abertos: lista.filter((l) => emTrabalho(l)).length,
        noHistorico: lista.filter(noHistorico).length,
        fecharam: lista.filter((l) => l.situacao === 'ganho').length,
        perdidos: lista.filter((l) => l.situacao === 'perdido').length,
      },
    ]),
  )
}

/**
 * OS MESES QUE NASCEM ABERTOS: o de agora e os que têm lead urgente ou na
 * repescagem — no fim de dezembro quem vence é a DPP do começo de janeiro, e no
 * começo de janeiro a repescagem ainda é das DPPs de dezembro. Sem nenhum desses, o
 * primeiro da lista, para a tela nunca abrir toda fechada.
 */
export function mesesQueNascemAbertos(meses: MesDeLeads[], hoje: string): Set<string> {
  const abertos = meses
    .filter((m) => m.mes === hoje.slice(0, 7) || m.leads.some((l) => l.prioridade === 'urgente' || l.fase === 'repescagem'))
    .map((m) => m.mes)
  const primeiro = meses[0]
  if (abertos.length === 0 && primeiro) abertos.push(primeiro.mes)
  return new Set(abertos)
}
