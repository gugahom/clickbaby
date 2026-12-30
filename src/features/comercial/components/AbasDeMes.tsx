import { useEffect, useRef, type ReactNode } from 'react'
import clsx from 'clsx'
import { nomeCurtoDoMes, nomeDoMes, type ResumoDoMes } from '../lib/meses'

const TODOS = 'todos'

/**
 * AS ABAS DOS MESES (30/12/2026, pedido do gestor: "como era lá no Excel"). Os
 * meses eram seções que abriam e fechavam no meio da lista, e só se chegava ao
 * mês seguinte rolando o de cima inteiro. Agora são as abas da planilha, no alto e
 * PRESAS à tela: um toque troca de mês de qualquer ponto da lista.
 *
 * "PARA HOJE" É A PRIMEIRA ABA, separada dos meses: é a fila do dia, que não tem mês.
 */
export function AbasDeMes({
  meses,
  mes,
  mesDeAgora,
  naFilaDeHoje,
  paraHoje,
  contagem,
  onHoje,
  onMes,
}: {
  meses: string[]
  /** Nulo = todos os meses. */
  mes: string | null
  mesDeAgora: string
  naFilaDeHoje: boolean
  paraHoje: number
  /** Quantos leads cada mês tem na lista de agora; nula para quem não vê os números. */
  contagem: Map<string, number> | null
  onHoje: () => void
  onMes: (mes: string | null) => void
}) {
  const trilho = useRef<HTMLDivElement>(null)

  // Os meses que passaram vêm antes, como na planilha: no celular a fileira abre
  // já no mês escolhido — ou no de agora —, e não em outubro.
  const alvo = mes ?? (naFilaDeHoje ? mesDeAgora : TODOS)
  useEffect(() => {
    const el = trilho.current
    if (!el) return
    const aba = el.querySelector<HTMLElement>(`[data-mes="${alvo}"]`)
    el.scrollLeft = aba ? Math.max(0, aba.offsetLeft - 48) : 0
  }, [alvo])

  return (
    <div className="sticky top-0 z-20 -mx-4 mt-5 flex items-end gap-1 border-b-2 border-marca bg-background px-4 pt-2 md:-mx-8 md:px-8">
      <Aba ativa={naFilaDeHoje} numero={paraHoje} onClick={onHoje}>
        Para hoje
      </Aba>
      <span aria-hidden="true" className="mx-1 mb-2.5 h-5 w-px flex-shrink-0 bg-border" />
      <div
        ref={trilho}
        role="group"
        aria-label="Meses da data provável do parto"
        className="relative flex min-w-0 flex-1 items-end gap-1 overflow-x-auto [scrollbar-width:none]"
      >
        {meses.map((m) => (
          <Aba
            key={m}
            mes={m}
            ativa={!naFilaDeHoje && mes === m}
            numero={contagem?.get(m) ?? 0}
            passou={m < mesDeAgora}
            titulo={nomeDoMes(m)}
            onClick={() => onMes(m)}
          >
            {nomeCurtoDoMes(m, mesDeAgora)}
          </Aba>
        ))}
        <Aba mes={TODOS} ativa={!naFilaDeHoje && mes === null} onClick={() => onMes(null)}>
          Todos os meses
        </Aba>
      </div>
    </div>
  )
}

function Aba({
  ativa,
  numero = 0,
  passou = false,
  titulo,
  mes,
  onClick,
  children,
}: {
  ativa: boolean
  numero?: number
  /** Mês que já terminou: mais apagado, para o olho cair nos que ainda se trabalham. */
  passou?: boolean
  titulo?: string
  mes?: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={ativa}
      title={titulo}
      data-mes={mes}
      onClick={onClick}
      className={clsx(
        'flex min-h-11 flex-shrink-0 items-center gap-1.5 rounded-t-lg border border-b-0 px-3 text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-marca/50 focus-visible:ring-inset',
        ativa
          ? 'border-marca bg-marca font-bold text-white'
          : clsx(
              'border-border bg-card font-semibold hover:bg-marca-suave hover:text-marca',
              passou ? 'text-muted-foreground' : 'text-foreground',
            ),
      )}
    >
      {children}
      {numero > 0 && (
        <span
          className={clsx(
            'rounded-md px-1.5 text-[11px] font-bold tabular-nums',
            ativa ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground',
          )}
        >
          {numero}
        </span>
      )}
    </button>
  )
}

/** O placar que a planilha trazia no fim de cada aba — aqui, logo embaixo dela. */
export function PlacarDoMes({ mes, resumo }: { mes: string; resumo: ResumoDoMes | undefined }) {
  if (!resumo) return null
  const conversao = resumo.total > 0 ? Math.round((resumo.fecharam / resumo.total) * 100) : 0
  const partes: { n: number; texto: string; cor?: string }[] = [
    { n: resumo.abertos, texto: resumo.abertos === 1 ? 'aberto' : 'abertos' },
    {
      n: resumo.fecharam,
      texto: `${resumo.fecharam === 1 ? 'fechou' : 'fecharam'}${resumo.fecharam > 0 ? ` (${conversao}%)` : ''}`,
      cor: 'text-concluido-tinta',
    },
    { n: resumo.perdidos, texto: resumo.perdidos === 1 ? 'perdido' : 'perdidos' },
    ...(resumo.noHistorico > 0 ? [{ n: resumo.noHistorico, texto: 'no histórico' }] : []),
  ]
  return (
    <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
      <strong className="text-base font-extrabold tracking-tight">{nomeDoMes(mes)}</strong>
      {partes.map((p) => (
        <span key={p.texto} className="text-muted-foreground">
          <strong className={clsx('font-extrabold tabular-nums', p.cor ?? 'text-foreground')}>{p.n}</strong> {p.texto}
        </span>
      ))}
    </p>
  )
}
