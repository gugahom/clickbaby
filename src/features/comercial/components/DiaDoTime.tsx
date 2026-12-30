import { useMemo, useState } from 'react'
import clsx from 'clsx'
import { Avatar } from '@/components/ui/Avatar'
import { Chevron, IconeCheck } from '@/components/ui/icones'
import { useContatosDoDia, type ContatoDoDia, type PessoaDoComercial } from '../api/useLeads'
import { DIAS_DO_PARTO_PERTO, contar, porExtenso, porOrdemDoDia, porQueHoje, type Contagem, type TrabalhoDoDia } from '../lib/hoje'
import { ROTULO_RESULTADO, dataHoraCurta, ehMeu, estaAberto, nomeDoLead, porPrazo, type Lead } from '../lib/leads'
import { DataProvavel, PilulaProximoPasso, PilulaSituacao } from './Pilulas'

interface DiaDaPessoa {
  id: string
  nome: string
  aFazer: Lead[]
  feitos: Lead[]
  /** As mensagens de dez em dez dias que faltam: fora do número. */
  recorrentes: Lead[]
  falta: Contagem
  /** O último contato que ela registrou hoje. */
  ultimo: ContatoDoDia | undefined
}

/**
 * O DIA DO TIME (30/12/2026, pedido do gestor: "quantos leads cada vendedor tem
 * para trabalhar no dia, e ver isso sendo diminuído à medida que forem sendo
 * trabalhados"). Uma linha por pessoa: quanto falta, quanto já andou e quando foi
 * o último contato. É a MESMA conta que a pessoa vê no Início dela.
 *
 * Tocar abre o que ela atendeu — com o que aconteceu e o próximo passo de cada
 * família — e o que ainda falta. A lista relê sozinha a cada minuto.
 *
 * CADA LEAD ESTÁ EM UMA LINHA SÓ, e o número grande é a soma delas: atendido, ele
 * conta para o vendedor que registrou o contato — ou para quem está com o lead,
 * quando quem registrou não é vendedor, e a linha diz quem foi.
 */
export function DiaDoTime({
  leads,
  trabalho,
  pessoas,
  comercial,
  hoje,
  carregando,
  onAbrir,
}: {
  leads: Lead[]
  trabalho: TrabalhoDoDia
  pessoas: PessoaDoComercial[]
  comercial: PessoaDoComercial[]
  hoje: string
  carregando: boolean
  onAbrir: (id: string) => void
}) {
  const { data: contatos } = useContatosDoDia(hoje, true)
  const [aberta, setAberta] = useState<string | null>(null)

  const linhas = useMemo(() => {
    const doDia = contatos ?? []
    const doTime = new Set(comercial.map((c) => c.id))
    // Do mais recente para trás: o primeiro contato de cada lead é o que vale.
    const quemFalou = new Map<string, string>()
    for (const c of doDia) if (!quemFalou.has(c.leadId)) quemFalou.set(c.leadId, c.pessoaId)
    const creditado = (l: Lead) => {
      const quem = quemFalou.get(l.id)
      return quem && doTime.has(quem) ? quem : l.donos[0]
    }
    return pessoas
      .map((p): DiaDaPessoa => {
        const meus = leads.filter((l) => ehMeu(l, p.id))
        const dela = doDia.filter((c) => c.pessoaId === p.id)
        const aFazer = meus.filter((l) => trabalho.aFazer.has(l.id)).sort(porOrdemDoDia(trabalho.aFazer, hoje))
        return {
          id: p.id,
          nome: p.nome,
          aFazer,
          // Atendido é atendido: o recorrente que recebeu a mensagem também conta aqui.
          feitos: leads.filter(
            (l) => (trabalho.feitos.has(l.id) || trabalho.recorrentes.feitos.has(l.id)) && creditado(l) === p.id,
          ),
          recorrentes: meus.filter((l) => trabalho.recorrentes.aFazer.has(l.id)).sort(porPrazo),
          falta: contar(aFazer, trabalho.aFazer),
          ultimo: dela[0],
        }
      })
      .filter((d) => doTime.has(d.id) || d.aFazer.length > 0)
  }, [pessoas, comercial, leads, trabalho, contatos, hoje])

  // O número grande sai das LINHAS, e não da lista de leads: nada entra na soma sem
  // aparecer no nome de alguém.
  const falta = contar([...new Set(linhas.flatMap((d) => d.aFazer))], trabalho.aFazer)
  const feitos = linhas.reduce((n, d) => n + d.feitos.length, 0)

  return (
    <section aria-labelledby="titulo-time" className="mt-6 overflow-hidden rounded-painel border border-border bg-card shadow-cartao">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-5 md:px-7">
        <p aria-hidden="true" className="text-5xl leading-none font-extrabold tracking-tighter tabular-nums md:text-6xl">
          {carregando ? '–' : falta.total}
        </p>
        <div className="min-w-0 flex-1 basis-56">
          <h2 id="titulo-time" className="text-lg leading-snug font-extrabold tracking-tight md:text-xl">
            <span className="sr-only">{falta.total} </span>
            {falta.total === 1 ? 'lead' : 'leads'} para o time atender hoje
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {[porExtenso(falta), feitos > 0 ? `${feitos} já ${feitos === 1 ? 'atendido' : 'atendidos'}` : 'ninguém atendido ainda']
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>

      {!carregando && linhas.length === 0 && (
        <p className="border-t border-border px-5 py-6 text-sm text-muted-foreground md:px-7">
          Ninguém tem a função Vendedor ainda. Dê a função em Equipe, e a maternidade de cada um em Distribuição.
        </p>
      )}
      {!carregando && linhas.length > 0 && (
        <ul className="divide-y divide-border border-t border-border">
          {linhas.map((d) => {
            const total = d.aFazer.length + d.feitos.length
            const estaAberta = aberta === d.id
            return (
              <li key={d.id}>
                <button
                  type="button"
                  aria-expanded={estaAberta}
                  onClick={() => setAberta(estaAberta ? null : d.id)}
                  className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-2 px-5 py-3.5 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-marca/40 focus-visible:ring-inset md:grid-cols-[auto_minmax(0,15rem)_minmax(0,1fr)_auto_auto] md:px-7"
                >
                  <Avatar nome={d.nome} fotoUrl={null} tom="claro" />
                  <span className="min-w-0">
                    <span className="block truncate font-bold">{d.nome}</span>
                    <span className="block text-xs text-muted-foreground">
                      {d.ultimo ? `último contato às ${hora(d.ultimo.ocorridoEm)}` : 'nenhum contato hoje'}
                    </span>
                  </span>
                  <span className="order-last col-span-4 min-w-0 md:order-none md:col-span-1">
                    <span className="flex justify-between gap-3 text-xs">
                      <span className="truncate text-muted-foreground">{[
                          porExtenso(d.falta) || (total > 0 ? 'dia feito' : 'nada para hoje'),
                          d.recorrentes.length > 0 &&
                            `fora da conta, ${d.recorrentes.length} ${d.recorrentes.length === 1 ? 'recorrente' : 'recorrentes'}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}</span>
                      <span className="flex-shrink-0 font-semibold text-concluido-tinta tabular-nums">
                        {d.feitos.length} {d.feitos.length === 1 ? 'atendido' : 'atendidos'}
                      </span>
                    </span>
                    <span
                      role="img"
                      aria-label={`${d.feitos.length} de ${total} atendidos`}
                      className="mt-1.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted"
                    >
                      <Trecho n={d.feitos.length} total={total} cor="bg-concluido" />
                      <Trecho n={d.falta.urgente} total={total} cor="bg-atrasado" />
                      <Trecho n={d.falta.normal} total={total} cor="bg-marca" />
                      <Trecho n={d.falta.repescagem} total={total} cor="bg-acento" />
                    </span>
                  </span>
                  <span className="w-14 text-right">
                    <span className="block text-2xl leading-none font-extrabold tabular-nums">
                      {d.aFazer.length === 0 && d.feitos.length > 0 ? (
                        <IconeCheck className="ml-auto size-6 text-concluido-tinta" />
                      ) : (
                        d.aFazer.length
                      )}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-muted-foreground">{d.aFazer.length === 1 ? 'falta' : 'faltam'}</span>
                  </span>
                  <Chevron className={clsx('size-4 text-muted-foreground transition-transform', estaAberta && 'rotate-180')} />
                </button>
                {estaAberta && (
                  <Detalhe dia={d} contatos={contatos ?? []} pessoas={pessoas} hoje={hoje} onAbrir={onAbrir} />
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border px-5 py-2.5 text-xs text-muted-foreground md:px-7">
        <Legenda cor="bg-concluido">atendidos</Legenda>
        <Legenda cor="bg-atrasado">urgentes</Legenda>
        <Legenda cor="bg-marca">normais</Legenda>
        <Legenda cor="bg-acento">repescagem</Legenda>
        <span className="sm:ml-auto">Atualiza sozinho a cada minuto.</span>
      </p>
    </section>
  )
}

function Trecho({ n, total, cor }: { n: number; total: number; cor: string }) {
  if (n === 0) return null
  return <span className={clsx('h-full', cor)} style={{ width: `${(n / total) * 100}%` }} />
}

function Legenda({ cor, children }: { cor: string; children: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className={clsx('size-2.5 rounded-[3px]', cor)} /> {children}
    </span>
  )
}

function Detalhe({
  dia,
  contatos,
  pessoas,
  hoje,
  onAbrir,
}: {
  dia: DiaDaPessoa
  contatos: ContatoDoDia[]
  pessoas: PessoaDoComercial[]
  hoje: string
  onAbrir: (id: string) => void
}) {
  // Os contatos vêm do mais recente para trás: o primeiro de cada lead é o que vale.
  const ultimoDoLead = (id: string) => contatos.find((c) => c.leadId === id)
  const quando = (l: Lead) => ultimoDoLead(l.id)?.ocorridoEm ?? l.encerradoEm ?? ''
  const feitos = [...dia.feitos].sort((a, b) => quando(b).localeCompare(quando(a)))

  return (
    <div className="grid gap-x-8 gap-y-5 border-t border-border bg-muted/40 px-5 py-4 md:px-7 lg:grid-cols-2">
      <Lista titulo={`Atendidos hoje (${feitos.length})`} vazio="Nenhum lead atendido hoje.">
        {feitos.map((l) => {
          const c = ultimoDoLead(l.id)
          const outra = c && c.pessoaId !== dia.id ? pessoas.find((p) => p.id === c.pessoaId)?.nome : null
          return (
            <Item key={l.id} lead={l} hoje={hoje} onAbrir={onAbrir}>
              {[
                quando(l) && hora(quando(l)),
                c ? ROTULO_RESULTADO[c.resultado].toLowerCase() : l.situacao === 'ganho' ? 'venda fechada' : 'marcado como perdido',
                outra && `por ${outra}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Item>
          )
        })}
      </Lista>
      <Lista titulo={`Ainda faltam (${dia.aFazer.length})`} nota={porQueHoje(dia.aFazer, hoje)} vazio="Nada mais para hoje.">
        {dia.aFazer.map((l) => (
          <Item key={l.id} lead={l} hoje={hoje} onAbrir={onAbrir} />
        ))}
      </Lista>
      {dia.recorrentes.length > 0 && (
        <Lista
          titulo={`Recorrentes, fora da conta (${dia.recorrentes.length})`}
          nota={`Parto a mais de ${DIAS_DO_PARTO_PERTO} dias: só a mensagem de 10 em 10 dias.`}
          vazio=""
        >
          {dia.recorrentes.map((l) => (
            <Item key={l.id} lead={l} hoje={hoje} onAbrir={onAbrir} />
          ))}
        </Lista>
      )}
    </div>
  )
}

function Lista({ titulo, nota, vazio, children }: { titulo: string; nota?: string; vazio: string; children: React.ReactNode[] }) {
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-bold">{titulo}</h3>
      {nota && <p className="text-xs text-muted-foreground">{nota}</p>}
      {children.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{vazio}</p>
      ) : (
        <ul className="mt-2 max-h-96 divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card">{children}</ul>
      )}
    </div>
  )
}

function Item({
  lead,
  hoje,
  onAbrir,
  children,
}: {
  lead: Lead
  hoje: string
  onAbrir: (id: string) => void
  /** O que aconteceu hoje; sem isso, só o lead. */
  children?: string
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onAbrir(lead.id)}
        className="flex min-h-12 w-full flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-left text-sm outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-marca/40 focus-visible:ring-inset"
      >
        <span className="min-w-0 flex-1 basis-40">
          <span className="block truncate font-semibold">{nomeDoLead(lead)}</span>
          {children && <span className="block truncate text-xs text-muted-foreground">{children}</span>}
        </span>
        <DataProvavel lead={lead} hoje={hoje} soAData />
        {children && <PilulaSituacao lead={lead} />}
        {estaAberto(lead) && <PilulaProximoPasso lead={lead} hoje={hoje} />}
      </button>
    </li>
  )
}

function hora(iso: string): string {
  return dataHoraCurta(iso).split(' ')[1] ?? ''
}
