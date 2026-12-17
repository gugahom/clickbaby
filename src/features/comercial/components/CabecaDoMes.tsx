import clsx from 'clsx'
import { Chevron } from '@/components/ui/icones'
import type { Lead } from '../lib/leads'
import { nomeDoMes, type ResumoDoMes } from '../lib/meses'

/** Quantos leads de um mês aparecem de cara; o resto abre num toque. */
export const LEADS_POR_MES = 50

/**
 * O TÍTULO DE UM MÊS, que abre e fecha. Fechado, ele responde sozinho como o
 * mês está: quantos leads há nesta visão, quantos são urgentes e, à direita, o
 * mês inteiro — abertos, fechados (com a conversão) e perdidos, que é o placar
 * que a planilha trazia no fim de cada aba.
 */
export function CabecaDoMes({
  mes,
  leads,
  resumo,
  aberto,
  onAlternar,
}: {
  mes: string
  /** Os leads do mês que estão NESTA visão. */
  leads: Lead[]
  resumo: ResumoDoMes | undefined
  aberto: boolean
  onAlternar: () => void
}) {
  const urgentes = leads.filter((l) => l.prioridade === 'urgente').length
  const conversao = resumo && resumo.total > 0 ? Math.round((resumo.fecharam / resumo.total) * 100) : 0

  return (
    <button
      type="button"
      aria-expanded={aberto}
      onClick={onAlternar}
      className="flex min-h-12 w-full flex-wrap items-center gap-x-2.5 gap-y-0.5 bg-marca-suave/60 px-4 py-2 text-left transition-colors outline-none hover:bg-marca-suave focus-visible:ring-2 focus-visible:ring-marca/40 focus-visible:ring-inset"
    >
      <Chevron className={clsx('size-4 flex-shrink-0 text-marca transition-transform', !aberto && '-rotate-90')} />
      <span className="text-[15px] font-extrabold tracking-tight text-foreground">{nomeDoMes(mes)}</span>
      <span className="rounded-md bg-marca px-1.5 text-[11px] font-bold text-white tabular-nums">{leads.length}</span>
      {urgentes > 0 && (
        <span className="rounded-full bg-atrasado/12 px-2 py-0.5 text-[11px] font-bold text-atrasado tabular-nums">
          {urgentes} {urgentes === 1 ? 'urgente' : 'urgentes'}
        </span>
      )}
      {resumo && (
        <span className="basis-full pl-6.5 text-xs font-normal text-muted-foreground tabular-nums sm:ml-auto sm:basis-auto sm:pl-0">
          {[
            `${resumo.total} no mês`,
            `${resumo.abertos} ${resumo.abertos === 1 ? 'aberto' : 'abertos'}`,
            ...(resumo.vencidos > 0 ? [`${resumo.vencidos} ${resumo.vencidos === 1 ? 'vencido' : 'vencidos'}`] : []),
            `${resumo.fecharam} ${resumo.fecharam === 1 ? 'fechou' : 'fecharam'}${resumo.fecharam > 0 ? ` (${conversao}%)` : ''}`,
            `${resumo.perdidos} ${resumo.perdidos === 1 ? 'perdido' : 'perdidos'}`,
          ].join(' · ')}
        </span>
      )}
    </button>
  )
}

export function MostrarOResto({ faltam, onMostrar }: { faltam: number; onMostrar: () => void }) {
  return (
    <button
      type="button"
      onClick={onMostrar}
      className="min-h-11 w-full px-4 text-center text-sm font-semibold text-marca hover:bg-marca-suave/50"
    >
      Mostrar mais {faltam} deste mês
    </button>
  )
}
