import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { Chevron, IconeCheck } from '@/components/ui/icones'
import { GRUPOS_DO_DIA, porOrdemDoDia, type GrupoDoDia, type TrabalhoDoDia } from '../lib/hoje'
import type { Lead } from '../lib/leads'
import { LinhaDoLead } from './LinhaDoLead'

const COR_DO_TITULO: Record<GrupoDoDia, string> = {
  urgente: 'text-atrasado',
  normal: 'text-marca',
  repescagem: 'text-acento-forte',
}
const TITULO: Record<GrupoDoDia, string> = { urgente: 'Urgentes', normal: 'Normais', repescagem: 'Repescagem' }

/**
 * A FILA DE HOJE: os três grupos do dia, um embaixo do outro, cada um com o que
 * foi combinado em cima (30/12/2026). Já não se divide por mês nem por motivo: com
 * a porção do dia ela cabe numa lida, e o motivo está na pílula de cada lead.
 *
 * O QUE JÁ FOI ATENDIDO fica no fim, fechado: quem quer conferir o próprio dia
 * acha, e quem está trabalhando não esbarra.
 */
export function FilaDeHoje({
  leads,
  trabalho,
  grupo,
  hoje,
  mostrarVendedor,
  leadAberto,
  filtrando,
  onAbrir,
  onContato,
  onVerTodos,
}: {
  /** Os da lente e dos filtros; o corte do dia é daqui. */
  leads: Lead[]
  trabalho: TrabalhoDoDia
  grupo: GrupoDoDia | null
  hoje: string
  mostrarVendedor: boolean
  leadAberto: string | null
  filtrando: boolean
  onAbrir: (id: string) => void
  onContato: (lead: Lead) => void
  onVerTodos: () => void
}) {
  const [verFeitos, setVerFeitos] = useState(false)
  const grupos = useMemo(() => {
    const fila = leads.filter((l) => trabalho.aFazer.has(l.id)).sort(porOrdemDoDia(trabalho.aFazer, hoje))
    return GRUPOS_DO_DIA.filter((g) => grupo === null || g.id === grupo)
      .map((g) => ({ ...g, lista: fila.filter((l) => trabalho.aFazer.get(l.id) === g.id) }))
      .filter((g) => g.lista.length > 0)
  }, [leads, trabalho, grupo, hoje])
  const feitos = leads.filter((l) => {
    const g = trabalho.feitos.get(l.id)
    return g !== undefined && (grupo === null || g === grupo)
  })

  const linha = (l: Lead) => (
    <LinhaDoLead
      key={l.id}
      lead={l}
      hoje={hoje}
      mostrarVendedor={mostrarVendedor}
      selecionado={leadAberto === l.id}
      onAbrir={() => onAbrir(l.id)}
      onContato={() => onContato(l)}
    />
  )

  return (
    <div className="mt-4 space-y-3">
      {grupos.length === 0 && (
        <div className="flex flex-col items-center rounded-painel border border-dashed border-border px-6 py-14 text-center">
          <span className="grid size-11 place-items-center rounded-full bg-concluido/12 text-concluido-tinta">
            <IconeCheck className="size-5" />
          </span>
          <p className="mt-3 font-bold">
            {filtrando || grupo ? 'Nada para hoje com este filtro.' : feitos.length > 0 ? 'Trabalho de hoje feito.' : 'Nada pede contato hoje.'}
          </p>
          <button
            type="button"
            onClick={onVerTodos}
            className="mt-2 min-h-11 rounded-full px-4 text-sm font-semibold text-marca hover:bg-marca-suave"
          >
            Adiantar o trabalho dos próximos dias
          </button>
        </div>
      )}
      {grupos.map((g) => (
        <section
          key={g.id}
          aria-labelledby={`grupo-${g.id}`}
          className="overflow-hidden rounded-painel border border-border bg-card shadow-cartao"
        >
          <div className="flex items-baseline gap-2 border-b border-border bg-muted/50 px-4 py-2.5">
            <h2 id={`grupo-${g.id}`} className={clsx('text-sm font-extrabold', COR_DO_TITULO[g.id])}>
              {TITULO[g.id]}
            </h2>
            <span className="text-sm font-bold tabular-nums">{g.lista.length}</span>
            <span className="hidden truncate text-xs text-muted-foreground sm:inline">· {g.ajuda}</span>
          </div>
          <ul className="divide-y divide-border">{g.lista.map(linha)}</ul>
        </section>
      ))}
      {feitos.length > 0 && (
        <section className="overflow-hidden rounded-painel border border-concluido/35 bg-card">
          <button
            type="button"
            aria-expanded={verFeitos}
            onClick={() => setVerFeitos((v) => !v)}
            className="flex min-h-12 w-full items-center gap-2 bg-concluido/8 px-4 text-left text-sm font-bold outline-none hover:bg-concluido/12 focus-visible:ring-2 focus-visible:ring-marca/40 focus-visible:ring-inset"
          >
            <IconeCheck className="size-4 text-concluido-tinta" />
            {feitos.length === 1 ? '1 atendido hoje' : `${feitos.length} atendidos hoje`}
            <Chevron className={clsx('ml-auto size-4 text-muted-foreground transition-transform', verFeitos && 'rotate-180')} />
          </button>
          {verFeitos && <ul className="divide-y divide-border border-t border-border">{feitos.map(linha)}</ul>}
        </section>
      )}
    </div>
  )
}
