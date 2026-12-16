import { useMemo } from 'react'
import clsx from 'clsx'
import { IconeCheck } from '@/components/ui/icones'
import { GRUPOS_DO_HOJE, ehCombinado, grupoDoHoje, filaSemCombinados, porPrazo, type Lead } from '../lib/leads'
import { agruparPorMes, type ResumoDoMes } from '../lib/meses'
import { CabecaDoMes } from './CabecaDoMes'
import { LinhaDoLead } from './LinhaDoLead'

/**
 * A FILA DE HOJE (01/12/2026: saiu do Início e virou a primeira visão da página
 * de Leads — "o funcionário vai dar uma lida na tela inicial e partir para os
 * leads").
 *
 * O COMBINADO VEM PRIMEIRO, de qualquer mês: o retorno prometido que atrasou e o
 * de hoje têm data, e escondê-los dentro de um mês fechado seria perder a
 * promessa. O RESTO — novos, recorrentes, repescagem e sem próximo passo — é a
 * parte comprida da lista, e desde 16/12/2026 se divide pelo mês da DPP.
 */
export function FilaDeHoje({
  leads,
  hoje,
  mostrarVendedor,
  leadAberto,
  resumos,
  mesAberto,
  onAlternarMes,
  onAbrir,
  onContato,
}: {
  leads: Lead[]
  hoje: string
  mostrarVendedor: boolean
  leadAberto: string | null
  resumos: Map<string, ResumoDoMes>
  mesAberto: (mes: string) => boolean
  onAlternarMes: (mes: string) => void
  onAbrir: (id: string) => void
  onContato: (lead: Lead) => void
}) {
  const { combinados, meses } = useMemo(() => {
    const ordenados = [...leads].sort(porPrazo)
    return {
      combinados: ordenados.filter((l) => ehCombinado(l, hoje)),
      meses: agruparPorMes(filaSemCombinados(ordenados, hoje)),
    }
  }, [leads, hoje])

  if (combinados.length === 0 && meses.length === 0) {
    return (
      <div className="mt-4 flex flex-col items-center rounded-painel border border-dashed border-border px-6 py-14 text-center">
        <span className="grid size-11 place-items-center rounded-full bg-concluido/12 text-concluido-tinta">
          <IconeCheck className="size-5" />
        </span>
        <p className="mt-3 font-bold">Nada pede contato agora.</p>
        <p className="mt-1 text-sm text-muted-foreground">Todo lead aberto tem retorno ou lembrete marcado para depois.</p>
      </div>
    )
  }

  const grupos = (lista: Lead[], prefixo: string) => (
    <Grupos
      leads={lista}
      prefixo={prefixo}
      hoje={hoje}
      mostrarVendedor={mostrarVendedor}
      leadAberto={leadAberto}
      onAbrir={onAbrir}
      onContato={onContato}
    />
  )

  return (
    <div className="mt-4 space-y-3">
      {combinados.length > 0 && (
        <div className="overflow-hidden rounded-painel border border-border bg-card shadow-cartao">
          {grupos(combinados, 'combinados')}
        </div>
      )}
      {meses.map((m) => {
        const aberto = mesAberto(m.mes)
        return (
          <section
            key={m.mes}
            className="overflow-hidden rounded-painel border border-border bg-card shadow-cartao"
          >
            <h2>
              <CabecaDoMes
                mes={m.mes}
                leads={m.leads}
                resumo={resumos.get(m.mes)}
                aberto={aberto}
                onAlternar={() => onAlternarMes(m.mes)}
              />
            </h2>
            {aberto && <div className="border-t border-border">{grupos(m.leads, m.mes)}</div>}
          </section>
        )
      })}
    </div>
  )
}

function Grupos({
  leads,
  prefixo,
  hoje,
  mostrarVendedor,
  leadAberto,
  onAbrir,
  onContato,
}: {
  leads: Lead[]
  /** Separa os ids: o mesmo grupo aparece em mais de um mês. */
  prefixo: string
  hoje: string
  mostrarVendedor: boolean
  leadAberto: string | null
  onAbrir: (id: string) => void
  onContato: (lead: Lead) => void
}) {
  const presentes = GRUPOS_DO_HOJE.map((g) => ({
    ...g,
    lista: leads.filter((l) => grupoDoHoje(l, hoje) === g.id),
  })).filter((g) => g.lista.length > 0)

  return presentes.map((g, i) => (
    <section key={g.id} aria-labelledby={`grupo-${prefixo}-${g.id}`} className={clsx(i > 0 && 'border-t border-border')}>
      <div className="flex items-baseline gap-2 bg-muted/50 px-4 py-2">
        <h3
          id={`grupo-${prefixo}-${g.id}`}
          className={clsx(
            'text-[13px] font-extrabold',
            g.id === 'atrasado' && 'text-atrasado',
            g.id === 'recorrente' && 'text-marca',
          )}
        >
          {g.titulo}
        </h3>
        <span className="text-xs font-bold text-muted-foreground tabular-nums">{g.lista.length}</span>
        <span className="hidden truncate text-xs text-muted-foreground sm:inline">· {g.ajuda}</span>
      </div>
      <ul className="divide-y divide-border">
        {g.lista.map((l) => (
          <LinhaDoLead
            key={l.id}
            lead={l}
            hoje={hoje}
            mostrarVendedor={mostrarVendedor}
            selecionado={leadAberto === l.id}
            onAbrir={() => onAbrir(l.id)}
            onContato={() => onContato(l)}
          />
        ))}
      </ul>
    </section>
  ))
}
