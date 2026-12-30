import { Fragment, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import clsx from 'clsx'
import { FiltrosDeBusca } from '@/components/ui/FiltrosDeBusca'
import { Chevron, IconeConversa, IconeOrdenar } from '@/components/ui/icones'
import { iniciais } from '@/lib/iniciais'
import { CabecaDoMes, LEADS_POR_MES, MostrarOResto } from '../components/CabecaDoMes'
import { FilaDeHoje } from '../components/FilaDeHoje'
import { LinhaDoLead } from '../components/LinhaDoLead'
import { DataProvavel, PilulaLembrete, PilulaPrazo, PilulaRetorno, PilulaSituacao } from '../components/Pilulas'
import { useCrm } from '../crm/contexto'
import {
  DIAS_DE_REPESCAGEM,
  ORDEM_PRIORIDADE,
  ROTULO_ORIGEM,
  ROTULO_PRIORIDADE,
  contatoSoNaPlanilha,
  distanciaDaDpp,
  emTrabalho,
  estaAberto,
  filaSemCombinados,
  grupoDoHoje,
  haQuantoTempo,
  incompleto,
  linkDoWhatsapp,
  noHistorico,
  nomeDoLead,
  normalizarBusca,
  telefoneLegivel,
  textoDaSaida,
  type Lead,
  type OrigemLead,
} from '../lib/leads'
import { agruparPorMes, mesesQueNascemAbertos, resumosPorMes } from '../lib/meses'

/**
 * AS VISÕES são listas que se esvaziam sozinhas conforme o trabalho anda — as
 * "smart views" do Close e as abas salvas do HubSpot. Nenhuma é guardada: são
 * perguntas fixas que o comercial faz todo dia, e cada uma mostra quantos leads
 * responde.
 *
 * A LINHA DO TEMPO ESTÁ NELAS (30/12/2026): Em venda até a DPP, Repescagem nos 10
 * dias seguintes, Histórico depois. As duas últimas só aparecem para quem faz a
 * repescagem e para a gestão. INCOMPLETOS são os leads que não andam: sem DPP não
 * há prazo nem fim, sem vendedor não aparecem na lista de ninguém.
 */
type Visao =
  | 'hoje'
  | 'venda'
  | 'recorrentes'
  | 'sem_passo'
  | 'urgentes'
  | 'atencao'
  | 'repescagem'
  | 'incompletos'
  | 'historico'
  | 'fechados'
  | 'perdidos'
  | 'todos'
type Coluna = 'familia' | 'prazo' | 'proximo' | 'ultimo' | 'entrada' | 'encerrado'
type Ordem = { coluna: Coluna; direcao: 'asc' | 'desc' }

/**
 * "PARA HOJE" É A PRIMEIRA VISÃO, e a que abre (01/12/2026): a fila de hoje saiu
 * do Início e mora aqui, em grupos (`FilaDeHoje`) — o vendedor dá uma lida na
 * tela inicial e vem para os leads.
 */
const VISOES: {
  id: Visao
  rotulo: string
  filtro: (l: Lead, hoje: string) => boolean
  ordem: Ordem
  /** Só para quem vê a repescagem. */
  daRepescagem?: true
}[] = [
  {
    id: 'hoje',
    rotulo: 'Para hoje',
    filtro: (l, hoje) => grupoDoHoje(l, hoje) !== null,
    ordem: { coluna: 'prazo', direcao: 'asc' },
  },
  {
    id: 'venda',
    rotulo: 'Em venda',
    filtro: (l) => l.fase === 'venda',
    ordem: { coluna: 'prazo', direcao: 'asc' },
  },
  {
    // Quem sai primeiro da lista em cima.
    id: 'repescagem',
    rotulo: 'Repescagem',
    filtro: (l) => l.fase === 'repescagem',
    ordem: { coluna: 'prazo', direcao: 'asc' },
    daRepescagem: true,
  },
  {
    id: 'recorrentes',
    rotulo: 'Recorrentes',
    filtro: (l) => emTrabalho(l) && l.lembreteVencido,
    ordem: { coluna: 'prazo', direcao: 'asc' },
  },
  {
    id: 'sem_passo',
    rotulo: 'Sem próximo passo',
    // O lembrete de 10 dias também é próximo passo (01/12/2026).
    filtro: (l) => emTrabalho(l) && !l.proximoRetornoEm && !l.proximoLembreteEm,
    ordem: { coluna: 'prazo', direcao: 'asc' },
  },
  {
    id: 'urgentes',
    rotulo: 'Urgentes',
    filtro: (l) => l.prioridade === 'urgente',
    ordem: { coluna: 'prazo', direcao: 'asc' },
  },
  {
    id: 'atencao',
    rotulo: 'Atenção',
    filtro: (l) => l.prioridade === 'atencao',
    ordem: { coluna: 'prazo', direcao: 'asc' },
  },
  {
    id: 'incompletos',
    rotulo: 'Incompletos',
    filtro: incompleto,
    ordem: { coluna: 'entrada', direcao: 'desc' },
  },
  {
    // A repescagem acabou sem fechar: fora da lista de todos, à mão para conferir
    // e encerrar. O que saiu por último em cima.
    id: 'historico',
    rotulo: 'Histórico',
    filtro: noHistorico,
    ordem: { coluna: 'prazo', direcao: 'desc' },
    daRepescagem: true,
  },
  {
    id: 'fechados',
    rotulo: 'Fechados',
    filtro: (l) => l.situacao === 'ganho',
    ordem: { coluna: 'encerrado', direcao: 'desc' },
  },
  {
    id: 'perdidos',
    rotulo: 'Perdidos',
    filtro: (l) => l.situacao === 'perdido',
    ordem: { coluna: 'encerrado', direcao: 'desc' },
  },
  { id: 'todos', rotulo: 'Todos', filtro: () => true, ordem: { coluna: 'entrada', direcao: 'desc' } },
]

const SEM_VENDEDOR = 'sem-vendedor'
/** O título do mês atravessa a tabela inteira, com ou sem a coluna do vendedor. */
const COLUNAS = 9

/** Nulo vai sempre para o fim, nos dois sentidos — "sem retorno" não é "o mais cedo". */
function comparar(a: string | null, b: string | null, direcao: 'asc' | 'desc'): number {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return direcao === 'asc' ? a.localeCompare(b) : b.localeCompare(a)
}

function valorDaColuna(l: Lead, c: Coluna): string | null {
  switch (c) {
    case 'familia':
      return normalizarBusca(nomeDoLead(l))
    case 'prazo':
      return l.prazoVenda
    case 'proximo':
      return l.proximoRetornoEm
    case 'ultimo':
      return l.ultimoContatoEm
    case 'entrada':
      return l.criadoEm
    case 'encerrado':
      return l.encerradoEm
  }
}

/**
 * A PÁGINA DE LEADS: a planilha "PAINEL DE VENDAS" inteira, como tabela de CRM
 * — visões em cima, filtros, colunas que ordenam, e a ficha na gaveta ao lado
 * quando se toca numa linha.
 *
 * DIVIDIDA PELO MÊS DA DPP (16/12/2026), como as abas da planilha: cada mês abre
 * e fecha, e o título dele já diz o placar. A ordem das colunas vale DENTRO do
 * mês, e a paginação saiu — quem encurta a lista agora é o mês fechado.
 *
 * No celular a tabela vira a lista de cartões da
 * fila, porque oito colunas não cabem em 375px.
 */
export function LeadsDoCrm() {
  const { visiveis, veRepescagem, carregando, escopo, hoje, comercial, leadAberto, abrirLead, registrarContato } = useCrm()
  const [params, setParams] = useSearchParams()
  const daUrl = VISOES.find((v) => v.id === params.get('visao'))
  const visao = daUrl && (veRepescagem || !daUrl.daRepescagem) ? daUrl : VISOES[0]!

  const [busca, setBusca] = useState('')
  const [maternidades, setMaternidades] = useState<string[]>([])
  const [origens, setOrigens] = useState<string[]>([])
  const [prioridades, setPrioridades] = useState<string[]>([])
  const [vendedores, setVendedores] = useState<string[]>([])
  const [ordemEscolhida, setOrdemEscolhida] = useState<Ordem | null>(null)
  // O que a pessoa abriu ou fechou à mão; o resto segue a regra de nascença.
  const [mesesTrocados, setMesesTrocados] = useState<Record<string, boolean>>({})
  const [mesesInteiros, setMesesInteiros] = useState<string[]>([])

  const ordem = ordemEscolhida ?? visao.ordem
  const comVendedor = escopo === 'equipe'
  const emVenda = visiveis.filter((l) => l.fase === 'venda').length
  const naRepescagem = visiveis.filter((l) => l.fase === 'repescagem').length

  const siglas = useMemo(() => [...new Set(visiveis.map((l) => l.maternidadeSigla ?? '—'))].sort(), [visiveis])
  const opcoesDeVendedor = useMemo(
    () => [
      ...comercial.map((p) => ({ valor: p.id, rotulo: p.nome })),
      ...(visiveis.some((l) => l.donos.length === 0) ? [{ valor: SEM_VENDEDOR, rotulo: 'Sem vendedor' }] : []),
    ],
    [comercial, visiveis],
  )

  // Os filtros valem para todas as visões; a contagem de cada visão já os leva
  // em conta, para o número na aba ser o que a tabela vai mostrar.
  const filtrados = useMemo(() => {
    const termo = normalizarBusca(busca)
    const digitos = busca.replace(/\D/g, '')
    return visiveis.filter(
      (l) =>
        (termo === '' ||
          normalizarBusca(nomeDoLead(l)).includes(termo) ||
          (digitos.length >= 4 && l.telefone.includes(digitos))) &&
        (maternidades.length === 0 || maternidades.includes(l.maternidadeSigla ?? '—')) &&
        (origens.length === 0 || origens.includes(l.origem)) &&
        (prioridades.length === 0 || (l.prioridade !== null && prioridades.includes(l.prioridade))) &&
        (!comVendedor || vendedores.length === 0 || (l.donos.length === 0 ? [SEM_VENDEDOR] : l.donos).some((d) => vendedores.includes(d))),
    )
  }, [visiveis, busca, maternidades, origens, prioridades, vendedores, comVendedor])

  const linhas = useMemo(
    () =>
      filtrados
        .filter((l) => visao.filtro(l, hoje))
        .sort(
          (a, b) =>
            comparar(valorDaColuna(a, ordem.coluna), valorDaColuna(b, ordem.coluna), ordem.direcao) ||
            comparar(a.prazoVenda, b.prazoVenda, 'asc') ||
            a.id.localeCompare(b.id),
        ),
    [filtrados, visao, ordem, hoje],
  )

  // O mês mais próximo em cima; nos encerrados (e com o prazo invertido), o mais recente.
  const mesesDesc = ordem.direcao === 'desc' && (ordem.coluna === 'prazo' || ordem.coluna === 'encerrado')
  const meses = useMemo(
    () => agruparPorMes(visao.id === 'hoje' ? filaSemCombinados(linhas, hoje) : linhas, mesesDesc ? 'desc' : 'asc'),
    [linhas, visao, hoje, mesesDesc],
  )
  const resumos = useMemo(() => resumosPorMes(filtrados), [filtrados])
  const nascemAbertos = useMemo(() => mesesQueNascemAbertos(meses, hoje), [meses, hoje])
  // Quem busca ou filtra quer ver o que achou, e não meses fechados com um número.
  const procurando =
    busca.trim() !== '' || maternidades.length + origens.length + prioridades.length + vendedores.length > 0
  const mesAberto = (mes: string) => mesesTrocados[mes] ?? (procurando || nascemAbertos.has(mes))
  const alternarMes = (mes: string) => setMesesTrocados((antes) => ({ ...antes, [mes]: !mesAberto(mes) }))
  const doMes = (mes: string, leads: Lead[]) => (mesesInteiros.includes(mes) ? leads : leads.slice(0, LEADS_POR_MES))
  const mostrarInteiro = (mes: string) => setMesesInteiros((antes) => [...antes, mes])

  function trocarVisao(id: Visao) {
    setOrdemEscolhida(null)
    setMesesTrocados({})
    setMesesInteiros([])
    setParams(
      (antes) => {
        const p = new URLSearchParams(antes)
        if (id === VISOES[0]!.id) p.delete('visao')
        else p.set('visao', id)
        return p
      },
      { replace: true },
    )
  }

  function ordenarPor(coluna: Coluna) {
    setOrdemEscolhida(
      ordem.coluna === coluna
        ? { coluna, direcao: ordem.direcao === 'asc' ? 'desc' : 'asc' }
        : { coluna, direcao: coluna === 'ultimo' || coluna === 'entrada' || coluna === 'encerrado' ? 'desc' : 'asc' },
    )
  }

  // Filtro ou busca nova: o que foi aberto e fechado à mão valia para a lista de antes.
  const mudarFiltro =
    <T,>(f: (v: T) => void) =>
    (v: T) => {
      f(v)
      setMesesTrocados({})
    }

  return (
    <div className="mx-auto w-full max-w-[90rem] px-4 py-6 md:px-8 md:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight md:text-[28px]">Leads</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {escopo === 'meus' ? 'Na sua carteira: ' : 'Da equipe: '}
            {emVenda} em venda
            {naRepescagem > 0 && ` · ${naRepescagem} na repescagem`}
            {' · separados pelo mês da DPP'}
          </p>
        </div>
      </header>

      {/* As visões, como abas com contagem. Rolam de lado no celular; no computador,
          a que não couber desce para a segunda linha — escondida, ninguém a acha. */}
      <div className="-mx-4 mt-5 overflow-x-auto px-4 md:mx-0 md:px-0">
        <div role="tablist" aria-label="Visões dos leads" className="flex min-w-max border-b border-border md:min-w-0 md:flex-wrap">
          {VISOES.filter((v) => veRepescagem || !v.daRepescagem).map((v) => {
            const n = filtrados.filter((l) => v.filtro(l, hoje)).length
            const ativa = v.id === visao.id
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={ativa}
                onClick={() => trocarVisao(v.id)}
                className={clsx(
                  '-mb-px flex min-h-11 items-center gap-1.5 border-b-2 px-2.5 text-sm whitespace-nowrap transition-colors',
                  ativa
                    ? 'border-marca font-bold text-foreground'
                    : 'border-transparent font-medium text-muted-foreground hover:text-foreground',
                )}
              >
                {v.rotulo}
                <span
                  className={clsx(
                    'rounded-md px-1.5 text-[11px] font-bold tabular-nums',
                    ativa ? 'bg-marca text-white' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {n}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-4">
        <FiltrosDeBusca
          busca={busca}
          onBuscar={mudarFiltro(setBusca)}
          placeholder="Buscar por mãe, bebê ou telefone"
          rotuloDaBusca="Buscar lead"
          grupos={[
            {
              id: 'maternidade',
              titulo: 'Maternidade',
              opcoes: siglas.map((s) => ({ valor: s, rotulo: s === '—' ? 'Sem maternidade' : s })),
              marcados: maternidades,
              onMudar: mudarFiltro(setMaternidades),
            },
            {
              id: 'origem',
              titulo: 'Origem',
              opcoes: (Object.keys(ROTULO_ORIGEM) as OrigemLead[]).map((o) => ({ valor: o, rotulo: ROTULO_ORIGEM[o] })),
              marcados: origens,
              onMudar: mudarFiltro(setOrigens),
            },
            {
              id: 'prioridade',
              titulo: 'Prioridade',
              opcoes: ORDEM_PRIORIDADE.map((p) => ({ valor: p, rotulo: ROTULO_PRIORIDADE[p] })),
              marcados: prioridades,
              onMudar: mudarFiltro(setPrioridades),
            },
            ...(comVendedor && opcoesDeVendedor.length > 0
              ? [
                  {
                    id: 'vendedor',
                    titulo: 'Vendedor',
                    opcoes: opcoesDeVendedor,
                    marcados: vendedores,
                    onMudar: mudarFiltro(setVendedores),
                  },
                ]
              : []),
          ]}
        />
      </div>

      {visao.id === 'historico' && linhas.length > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          Os {DIAS_DE_REPESCAGEM} dias de repescagem acabaram sem fechar, e eles saíram da lista de todos. Se a data
          mudou, corrija a DPP na ficha e o lead volta; se já nasceu ou não fechou, marque como perdido.
        </p>
      )}
      {visao.id === 'incompletos' && linhas.length > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          Falta a DPP ou quem atende. Sem DPP o lead não tem prazo nem fim; sem ninguém com ele, não aparece na lista
          de nenhum vendedor. Abra a ficha e complete.
        </p>
      )}

      {carregando ? (
        <p className="py-16 text-center text-sm text-muted-foreground">Carregando os leads…</p>
      ) : visao.id === 'hoje' ? (
        <FilaDeHoje
          leads={filtrados}
          hoje={hoje}
          mostrarVendedor={comVendedor}
          leadAberto={leadAberto}
          resumos={resumos}
          mesAberto={mesAberto}
          onAlternarMes={alternarMes}
          onAbrir={(id) => abrirLead(id)}
          onContato={(l) => registrarContato(l)}
        />
      ) : linhas.length === 0 ? (
        <div className="mt-4 rounded-painel border border-dashed border-border px-6 py-14 text-center">
          <p className="font-bold">Nenhum lead nesta visão.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {visiveis.length === 0 ? 'A carteira está vazia — comece em “Novo lead”.' : 'Troque a visão ou limpe os filtros.'}
          </p>
        </div>
      ) : (
        <>
          {/* O CELULAR: a lista de cartões. */}
          <div className="mt-4 space-y-3 md:hidden">
            {meses.map((m) => {
              const aberto = mesAberto(m.mes)
              const mostrados = doMes(m.mes, m.leads)
              return (
                <section key={m.mes} className="overflow-hidden rounded-painel border border-border bg-card">
                  <h2>
                    <CabecaDoMes
                      mes={m.mes}
                      leads={m.leads}
                      resumo={resumos.get(m.mes)}
                      aberto={aberto}
                      onAlternar={() => alternarMes(m.mes)}
                    />
                  </h2>
                  {aberto && (
                    <ul className="divide-y divide-border border-t border-border">
                      {mostrados.map((l) => (
                        <LinhaDoLead
                          key={l.id}
                          lead={l}
                          hoje={hoje}
                          mostrarVendedor={comVendedor}
                          selecionado={leadAberto === l.id}
                          onAbrir={() => abrirLead(l.id)}
                          onContato={() => registrarContato(l)}
                        />
                      ))}
                      {mostrados.length < m.leads.length && (
                        <li>
                          <MostrarOResto
                            faltam={m.leads.length - mostrados.length}
                            onMostrar={() => mostrarInteiro(m.mes)}
                          />
                        </li>
                      )}
                    </ul>
                  )}
                </section>
              )
            })}
          </div>

          {/* O COMPUTADOR: a tabela. */}
          <div className="mt-4 hidden overflow-hidden rounded-painel border border-border bg-card shadow-cartao md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <caption className="sr-only">Leads da visão {visao.rotulo}, ordenáveis pelas colunas</caption>
                <thead>
                  <tr className="border-b border-border bg-muted/50 text-left text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                    <Cabeca coluna="familia" rotulo="Família" ordem={ordem} onOrdenar={ordenarPor} className="pl-4" />
                    <Cabeca coluna="prazo" rotulo="Data provável" ordem={ordem} onOrdenar={ordenarPor} />
                    <th scope="col" className="px-3 py-2.5 font-bold">
                      Situação
                    </th>
                    <th scope="col" className="px-3 py-2.5 font-bold">
                      Mat.
                    </th>
                    <Cabeca coluna="proximo" rotulo="Próximo passo" ordem={ordem} onOrdenar={ordenarPor} />
                    <Cabeca
                      coluna="ultimo"
                      rotulo="Último contato"
                      ordem={ordem}
                      onOrdenar={ordenarPor}
                      className="hidden lg:table-cell"
                    />
                    <th scope="col" className="hidden px-3 py-2.5 font-bold 2xl:table-cell">
                      Origem
                    </th>
                    {comVendedor && (
                      <th scope="col" className="hidden px-3 py-2.5 font-bold lg:table-cell">
                        Vendedor
                      </th>
                    )}
                    <th scope="col" className="w-24 px-3 py-2.5">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                {meses.map((m) => {
                  const aberto = mesAberto(m.mes)
                  const mostrados = doMes(m.mes, m.leads)
                  return (
                    <Fragment key={m.mes}>
                      <tbody className="border-b border-border last:border-b-0">
                        <tr>
                          <th colSpan={COLUNAS} scope="rowgroup" className="p-0">
                            <CabecaDoMes
                              mes={m.mes}
                              leads={m.leads}
                              resumo={resumos.get(m.mes)}
                              aberto={aberto}
                              onAlternar={() => alternarMes(m.mes)}
                            />
                          </th>
                        </tr>
                      </tbody>
                      {aberto && (
                        <tbody className="border-b border-border last:border-b-0">
                          {mostrados.map((l) => (
                            <LinhaDaTabela
                              key={l.id}
                              lead={l}
                              hoje={hoje}
                              comVendedor={comVendedor}
                              selecionada={leadAberto === l.id}
                              onAbrir={() => abrirLead(l.id)}
                              onContato={() => registrarContato(l)}
                            />
                          ))}
                          {mostrados.length < m.leads.length && (
                            <tr>
                              <td colSpan={COLUNAS} className="p-0">
                                <MostrarOResto
                                  faltam={m.leads.length - mostrados.length}
                                  onMostrar={() => mostrarInteiro(m.mes)}
                                />
                              </td>
                            </tr>
                          )}
                        </tbody>
                      )}
                    </Fragment>
                  )
                })}
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function Cabeca({
  coluna,
  rotulo,
  ordem,
  onOrdenar,
  className,
}: {
  coluna: Coluna
  rotulo: string
  ordem: Ordem
  onOrdenar: (c: Coluna) => void
  className?: string
}) {
  const ativa = ordem.coluna === coluna
  return (
    <th
      scope="col"
      aria-sort={ativa ? (ordem.direcao === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={clsx('px-3 py-0 font-bold', className)}
    >
      <button
        type="button"
        onClick={() => onOrdenar(coluna)}
        className={clsx(
          'inline-flex h-10 items-center gap-1 uppercase transition-colors hover:text-foreground',
          ativa && 'text-foreground',
        )}
      >
        {rotulo}
        {ativa ? (
          <Chevron className={clsx('size-3.5', ordem.direcao === 'asc' && 'rotate-180')} />
        ) : (
          <IconeOrdenar className="size-3 opacity-50" />
        )}
      </button>
    </th>
  )
}

function LinhaDaTabela({
  lead,
  hoje,
  comVendedor,
  selecionada,
  onAbrir,
  onContato,
}: {
  lead: Lead
  hoje: string
  comVendedor: boolean
  selecionada: boolean
  onAbrir: () => void
  onContato: () => void
}) {
  const aberto = estaAberto(lead)
  return (
    <tr
      onClick={onAbrir}
      className={clsx(
        'group cursor-pointer border-b border-border transition-colors last:border-b-0',
        selecionada ? 'bg-marca-suave/70' : 'hover:bg-muted/40',
      )}
    >
      <td className="max-w-0 min-w-52 py-2.5 pr-3 pl-4 md:w-[26%]">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-8 flex-shrink-0 place-items-center rounded-full bg-marca-suave text-[11px] font-extrabold text-marca"
          >
            {iniciais(lead.maeNome)}
          </span>
          <div className="min-w-0">
            {/* O nome é o BOTÃO da linha: o clique na linha inteira é atalho
                de mouse, e o teclado precisa de um alvo de verdade. */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onAbrir()
              }}
              className="block max-w-full truncate text-left font-bold outline-none hover:underline focus-visible:underline"
            >
              {nomeDoLead(lead)}
            </button>
            <p className="truncate text-xs text-muted-foreground tabular-nums">{telefoneLegivel(lead.telefone)}</p>
          </div>
        </div>
      </td>
      <td className="px-3 py-2.5 whitespace-nowrap">
        <DataProvavel lead={lead} hoje={hoje} soAData />
        {/* Até a DPP, o que corre é o prazo da venda; depois dela, há quanto tempo passou. */}
        {aberto && lead.dpp && (
          <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            {lead.dpp < hoje ? (
              [distanciaDaDpp(lead.dpp, hoje), textoDaSaida(lead)].filter(Boolean).join(' · ')
            ) : (
              <>
                prazo <PilulaPrazo lead={lead} />
              </>
            )}
          </span>
        )}
      </td>
      <td className="px-3 py-2.5">
        <PilulaSituacao lead={lead} />
      </td>
      <td className="px-3 py-2.5 font-mono text-xs font-bold text-muted-foreground">{lead.maternidadeSigla ?? '—'}</td>
      <td className="px-3 py-2.5 whitespace-nowrap">
        {!aberto || (noHistorico(lead) && !lead.proximoRetornoEm) ? (
          <span className="text-muted-foreground">—</span>
        ) : lead.proximoRetornoEm ? (
          <PilulaRetorno quando={lead.proximoRetornoEm} hoje={hoje} />
        ) : lead.proximoLembreteEm ? (
          <PilulaLembrete lead={lead} hoje={hoje} />
        ) : (
          <span className="text-xs font-semibold text-atencao-tinta">Sem próximo passo</span>
        )}
      </td>
      <td className="hidden px-3 py-2.5 whitespace-nowrap text-muted-foreground lg:table-cell">
        {lead.ultimoContatoEm
          ? haQuantoTempo(lead.ultimoContatoEm, hoje)
          : contatoSoNaPlanilha(lead)
            ? 'na planilha'
            : 'nunca'}
      </td>
      <td className="hidden px-3 py-2.5 text-muted-foreground 2xl:table-cell">{ROTULO_ORIGEM[lead.origem]}</td>
      {comVendedor && (
        <td className="hidden max-w-36 truncate px-3 py-2.5 lg:table-cell" title={lead.donoNome ?? undefined}>
          {lead.donoNome ?? <span className="text-muted-foreground">sem vendedor</span>}
        </td>
      )}
      <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
        {aberto && (
          <div className="flex items-center justify-end gap-1 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <a
              href={linkDoWhatsapp(lead.telefone)}
              target="_blank"
              rel="noreferrer"
              aria-label={`Abrir a conversa com ${lead.maeNome} no WhatsApp`}
              title="Abrir no WhatsApp"
              className="grid size-8 place-items-center rounded-full text-concluido-tinta hover:bg-concluido/10"
            >
              <IconeConversa className="size-4" />
            </a>
            <button
              type="button"
              onClick={onContato}
              className="rounded-full border border-border bg-card px-2.5 py-1 text-xs font-semibold whitespace-nowrap hover:border-marca/40 hover:bg-marca-suave hover:text-marca"
            >
              Registrar
            </button>
          </div>
        )}
      </td>
    </tr>
  )
}
