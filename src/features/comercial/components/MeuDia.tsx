import { Link } from 'react-router'
import clsx from 'clsx'
import { IconeCheck, IconeRepetir } from '@/components/ui/icones'
import { DIAS_DO_PARTO_PERTO, GRUPOS_DO_DIA, contar, ehRecorrente, grupoDoLead, porOrdemDoDia, porQueHoje, type GrupoDoDia, type TrabalhoDoDia } from '../lib/hoje'
import { emTrabalho, type Lead } from '../lib/leads'
import { LinhaDoLead } from './LinhaDoLead'

const COR_DO_NUMERO: Record<GrupoDoDia, string> = {
  urgente: 'text-atrasado',
  normal: 'text-marca',
  repescagem: 'text-acento-forte',
}
const COR_DA_FAMILIA: Record<GrupoDoDia, string> = {
  urgente: 'bg-atrasado',
  normal: 'bg-marca',
  repescagem: 'bg-acento',
}

/** Quantas famílias o Início já mostra prontas para atender. */
const PROXIMAS = 4

/**
 * O DIA DE QUEM VENDE (30/12/2026, o gestor: "uma forma bem visual ali para ele
 * entender o que ele tem que trabalhar hoje"). Um número só — a soma do dia — e
 * embaixo os três grupos que o formam.
 *
 * CADA QUADRADINHO É UMA FAMÍLIA. Atendida, ele vira verde com o visto: o dia se
 * esvazia na frente de quem trabalha, e não há total da carteira em lugar nenhum
 * daqui. Quem quer ver além de hoje tem a porta no pé do painel.
 */
export function MeuDia({
  leads,
  trabalho,
  hoje,
  nome,
  carregando,
  onAbrir,
  onContato,
}: {
  /** Os leads da pessoa. */
  leads: Lead[]
  trabalho: TrabalhoDoDia
  hoje: string
  /** Nulo quando é o próprio dia; o primeiro nome quando a gestão olha o de alguém. */
  nome: string | null
  carregando: boolean
  onAbrir: (id: string) => void
  onContato: (lead: Lead) => void
}) {
  const falta = contar(leads, trabalho.aFazer)
  const feito = contar(leads, trabalho.feitos)
  // Quem só faz a repescagem não tem o que ver em "urgentes", e quem só vende não
  // tem repescagem: entra o grupo que faz parte da carteira.
  const grupos = GRUPOS_DO_DIA.filter(
    (g) => falta[g.id] + feito[g.id] > 0 || leads.some((l) => emTrabalho(l) && !ehRecorrente(l) && grupoDoLead(l, hoje) === g.id),
  )
  const proximas = leads
    .filter((l) => trabalho.aFazer.has(l.id))
    .sort(porOrdemDoDia(trabalho.aFazer, hoje))
    .slice(0, PROXIMAS)
  // Fora do número, em uma linha só: o parto distante não é trabalho de hoje.
  const recorrentes = leads.filter((l) => trabalho.recorrentes.aFazer.has(l.id)).length
  const recorrentesFeitos = leads.filter((l) => trabalho.recorrentes.feitos.has(l.id)).length
  const acabou = !carregando && falta.total === 0 && feito.total > 0

  return (
    <section aria-labelledby="titulo-dia" className="mt-6 overflow-hidden rounded-painel border border-border bg-card shadow-cartao">
      <div className="px-5 pt-5 pb-5 md:px-7 md:pt-6">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
          <p className="text-6xl leading-none font-extrabold tracking-tighter tabular-nums md:text-7xl" aria-hidden="true">
            {carregando ? '–' : acabou ? <IconeCheck className="size-14 text-concluido-tinta" /> : falta.total}
          </p>
          <div className="min-w-0 flex-1 basis-48">
            <h2 id="titulo-dia" className="text-lg leading-snug font-extrabold tracking-tight md:text-xl">
              {carregando ? (
                'Montando o dia…'
              ) : acabou ? (
                'Trabalho de hoje feito.'
              ) : falta.total === 0 ? (
                'Nada pede contato hoje.'
              ) : (
                <>
                  <span className="sr-only">{falta.total} </span>
                  {falta.total === 1 ? 'lead' : 'leads'} para {nome ? `${nome} atender` : 'atender'} hoje
                </>
              )}
            </h2>
            {!carregando && (
              <p className="mt-0.5 text-sm text-muted-foreground">
                {feito.total === 0
                  ? 'Ninguém atendido ainda.'
                  : acabou
                    ? `${feito.total} ${feito.total === 1 ? 'família atendida' : 'famílias atendidas'}.`
                    : `${feito.total} de ${falta.total + feito.total} já ${feito.total === 1 ? 'atendido' : 'atendidos'}.`}
              </p>
            )}
          </div>
          {!nome && falta.total > 0 && (
            <Link
              to="/comercial/leads"
              className="inline-flex min-h-11 items-center rounded-full bg-marca px-6 text-sm font-bold text-white outline-none hover:brightness-110 focus-visible:ring-2 focus-visible:ring-marca/50 focus-visible:ring-offset-2"
            >
              {feito.total > 0 ? 'Continuar' : 'Começar'}
            </Link>
          )}
        </div>

        {!carregando && grupos.length > 0 && (
          <ul className={clsx('mt-6 grid gap-x-8 gap-y-6', grupos.length > 1 && 'sm:grid-cols-2', grupos.length > 2 && 'lg:grid-cols-3')}>
            {grupos.map((g) => (
              <li key={g.id}>
                <Grupo
                  grupo={g}
                  falta={falta[g.id]}
                  feito={feito[g.id]}
                  porQue={porQueHoje(leads.filter((l) => trabalho.aFazer.get(l.id) === g.id), hoje)}
                  ligado={!nome}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {!carregando && recorrentes + recorrentesFeitos > 0 && (
        <Recorrentes falta={recorrentes} feito={recorrentesFeitos} ligado={!nome} />
      )}

      {proximas.length > 0 && (
        <div className="border-t border-border">
          <h3 className="bg-muted/50 px-5 py-2 text-xs font-bold text-muted-foreground md:px-7">
            {nome ? 'Os próximos da fila' : 'Comece por aqui'}
          </h3>
          <ul className="divide-y divide-border md:px-3">
            {proximas.map((l) => (
              <LinhaDoLead
                key={l.id}
                lead={l}
                hoje={hoje}
                mostrarVendedor={false}
                onAbrir={() => onAbrir(l.id)}
                onContato={() => onContato(l)}
              />
            ))}
          </ul>
        </div>
      )}
      {!nome && (
        <p className="flex flex-wrap items-center gap-x-5 border-t border-border px-5 py-1.5 text-sm md:px-7">
          {falta.total > proximas.length && (
            <Link to="/comercial/leads" className="inline-flex min-h-11 items-center font-semibold text-marca hover:underline">
              Ver a fila de hoje inteira
            </Link>
          )}
          <Link
            // Quem só faz a repescagem não tem nada em venda para adiantar.
            to={`/comercial/leads?visao=${leads.some((l) => l.fase === 'venda') ? 'venda' : 'repescagem'}`}
            className="inline-flex min-h-11 items-center font-semibold text-muted-foreground hover:text-foreground hover:underline"
          >
            Ver além de hoje
          </Link>
        </p>
      )}
    </section>
  )
}

/**
 * OS RECORRENTES DO DIA, à parte e sem cor (30/12/2026, o gestor: "que não polua o
 * número de leads que ele tem que trabalhar").
 */
function Recorrentes({ falta, feito, ligado }: { falta: number; feito: number; ligado: boolean }) {
  const conteudo = (
    <>
      <IconeRepetir className="size-4 flex-shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block font-bold">
          {falta === 0
            ? 'Recorrentes de hoje feitos'
            : `${falta} ${falta === 1 ? 'recorrente' : 'recorrentes'} para a mensagem de 10 em 10 dias`}
          {feito > 0 && <span className="font-semibold text-concluido-tinta"> · {feito} já {feito === 1 ? 'feito' : 'feitos'}</span>}
        </span>
        <span className="block text-xs text-muted-foreground">
          Parto a mais de {DIAS_DO_PARTO_PERTO} dias. Não entram no número de cima.
        </span>
      </span>
    </>
  )
  const classe = 'flex min-h-14 items-center gap-3 border-t border-border px-5 py-2.5 text-sm md:px-7'
  if (!ligado || falta === 0) return <div className={classe}>{conteudo}</div>
  return (
    <Link
      to="/comercial/leads?grupo=recorrente"
      className={clsx(classe, 'transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-marca/40 focus-visible:ring-inset')}
    >
      {conteudo}
      <span className="flex-shrink-0 font-semibold text-marca">Ver</span>
    </Link>
  )
}

function Grupo({
  grupo,
  falta,
  feito,
  porQue,
  ligado,
}: {
  grupo: (typeof GRUPOS_DO_DIA)[number]
  falta: number
  feito: number
  /** O que forma o número: "38 sem contato registrado". */
  porQue: string
  /** Leva à fila de hoje só com este grupo — na fila de quem está logado. */
  ligado: boolean
}) {
  const conteudo = (
    <>
      <span className="flex items-baseline gap-2">
        <span className={clsx('text-3xl leading-none font-extrabold tabular-nums', falta > 0 ? COR_DO_NUMERO[grupo.id] : 'text-muted-foreground')}>
          {falta}
        </span>
        <span className="text-base font-bold group-hover:underline">{falta === 1 ? grupo.um : grupo.varios}</span>
      </span>
      <span className="mt-1 block text-xs text-muted-foreground">{grupo.ajuda}</span>
      {porQue && <span className="mt-0.5 block text-xs font-semibold">{porQue}</span>}
      {falta + feito > 0 && (
        <span aria-hidden="true" className="mt-3 flex flex-wrap gap-1">
          {Array.from({ length: feito }, (_, i) => (
            <span key={`f${i}`} className="grid size-4 place-items-center rounded-[5px] bg-concluido text-white">
              <IconeCheck className="size-3" />
            </span>
          ))}
          {Array.from({ length: falta }, (_, i) => (
            <span key={`a${i}`} className={clsx('size-4 rounded-[5px]', COR_DA_FAMILIA[grupo.id])} />
          ))}
        </span>
      )}
      {feito > 0 && <span className="sr-only">{feito} já atendidos hoje</span>}
    </>
  )
  if (!ligado || falta === 0) return <div>{conteudo}</div>
  return (
    <Link
      to={`/comercial/leads?grupo=${grupo.id}`}
      className="group -m-2 block rounded-xl p-2 transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-marca/40"
    >
      {conteudo}
    </Link>
  )
}
