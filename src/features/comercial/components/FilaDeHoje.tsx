import { useMemo } from 'react'
import clsx from 'clsx'
import { IconeCheck } from '@/components/ui/icones'
import { GRUPOS_DO_HOJE, grupoDoHoje, porPrazo, type GrupoDoHoje, type Lead } from '../lib/leads'
import { LinhaDoLead } from './LinhaDoLead'

/**
 * A FILA DE HOJE, em grupos (01/12/2026: saiu do Início e virou a primeira
 * visão da página de Leads — "o funcionário vai dar uma lida na tela inicial e
 * partir para os leads"). A ordem dos grupos é a de quem cobra: o retorno
 * prometido que atrasou, o de hoje, quem nunca ouviu da empresa, o lembrete de
 * 10 dias, a repescagem e quem ficou sem próximo passo.
 */
export function FilaDeHoje({
  leads,
  hoje,
  mostrarVendedor,
  leadAberto,
  onAbrir,
  onContato,
}: {
  leads: Lead[]
  hoje: string
  mostrarVendedor: boolean
  leadAberto: string | null
  onAbrir: (id: string) => void
  onContato: (lead: Lead) => void
}) {
  const fila = useMemo(() => filaDeHoje(leads, hoje), [leads, hoje])

  if (fila.size === 0) {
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

  return (
    <div className="mt-4 overflow-hidden rounded-painel border border-border bg-card shadow-cartao">
      {GRUPOS_DO_HOJE.filter((g) => fila.has(g.id)).map((g, i) => {
        const lista = fila.get(g.id) ?? []
        return (
          <section key={g.id} aria-labelledby={`grupo-${g.id}`} className={clsx(i > 0 && 'border-t border-border')}>
            <div className="flex items-baseline gap-2 bg-muted/50 px-4 py-2">
              <h3
                id={`grupo-${g.id}`}
                className={clsx(
                  'text-[13px] font-extrabold',
                  g.id === 'atrasado' && 'text-atrasado',
                  g.id === 'recorrente' && 'text-marca',
                )}
              >
                {g.titulo}
              </h3>
              <span className="text-xs font-bold text-muted-foreground tabular-nums">{lista.length}</span>
              <span className="hidden truncate text-xs text-muted-foreground sm:inline">· {g.ajuda}</span>
            </div>
            <ul className="divide-y divide-border">
              {lista.map((l) => (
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
        )
      })}
    </div>
  )
}

/** Os leads da fila, por grupo, cada grupo com o prazo mais apertado primeiro. */
function filaDeHoje(leads: Lead[], hoje: string): Map<GrupoDoHoje, Lead[]> {
  const grupos = new Map<GrupoDoHoje, Lead[]>()
  for (const l of leads) {
    const g = grupoDoHoje(l, hoje)
    if (g) grupos.set(g, [...(grupos.get(g) ?? []), l])
  }
  for (const lista of grupos.values()) lista.sort(porPrazo)
  return grupos
}
