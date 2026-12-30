import { Fragment, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import clsx from 'clsx'
import { FiltrosDeBusca } from '@/components/ui/FiltrosDeBusca'
import { Chevron, IconeConversa, IconeOrdenar } from '@/components/ui/icones'
import { iniciais } from '@/lib/iniciais'
import { useTelas } from '@/features/auth/telas'
import { AbasDeMes, PlacarDoMes } from '../components/AbasDeMes'
import { FilaDeHoje } from '../components/FilaDeHoje'
import { LinhaDoLead } from '../components/LinhaDoLead'
import { DataProvavel, MarcaRecorrente, PilulaPrazo, PilulaProximoPasso, PilulaSituacao } from '../components/Pilulas'
import { useCrm } from '../crm/contexto'
import { GRUPOS_DO_DIA, contar, ehRecorrente, type FiltroDoDia } from '../lib/hoje'
import {
  DIAS_DE_REPESCAGEM,
  ORDEM_PRIORIDADE,
  ROTULO_ORIGEM,
  ROTULO_PRIORIDADE,
  contatoSoNaPlanilha,
  distanciaDaDpp,
  emTrabalho,
  estaAberto,
  haQuantoTempo,
  incompleto,
  linkDoWhatsapp,
  noHistorico,
  nomeDoLead,
  normalizarBusca,
  semVendedor,
  telefoneLegivel,
  textoDaSaida,
  type Lead,
  type OrigemLead,
} from '../lib/leads'
import { agruparPorMes, mesDoLead, nomeDoMes, resumosPorMes } from '../lib/meses'

/**
 * AS VISÕES são listas que se esvaziam sozinhas conforme o trabalho anda — as
 * "smart views" do Close e as abas salvas do HubSpot. Nenhuma é guardada: são
 * perguntas fixas que o comercial faz todo dia.
 *
 * A LINHA DO TEMPO ESTÁ NELAS (30/12/2026): Em venda até a DPP, Repescagem nos 10
 * dias seguintes, Histórico depois. As duas últimas só aparecem para quem faz a
 * repescagem e para a gestão. INCOMPLETOS são os leads que não andam: sem DPP não
 * há prazo nem fim. SEM VENDEDOR, não aparecem na lista de ninguém.
 *
 * "Para hoje" deixou de ser uma visão e virou a primeira ABA, ao lado dos meses.
 */
type Visao =
  | 'venda'
  | 'recorrentes'
  | 'urgentes'
  | 'atencao'
  | 'repescagem'
  | 'incompletos'
  | 'sem_vendedor'
  | 'historico'
  | 'fechados'
  | 'perdidos'
  | 'todos'
type Coluna = 'familia' | 'prazo' | 'proximo' | 'ultimo' | 'entrada' | 'encerrado'
type Ordem = { coluna: Coluna; direcao: 'asc' | 'desc' }

const VISOES: {
  id: Visao
  rotulo: string
  filtro: (l: Lead) => boolean
  ordem: Ordem
  /** Só para quem vê a repescagem. */
  daRepescagem?: true
}[] = [
  {
    id: 'venda',
    rotulo: 'Em venda',
    filtro: (l) => l.fase === 'venda',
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
    id: 'recorrentes',
    rotulo: 'Recorrentes',
    // O parto distante, que só pede a mensagem de dez em dez dias — com ou sem a de hoje.
    filtro: ehRecorrente,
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
    id: 'sem_vendedor',
    rotulo: 'Sem vendedor',
    filtro: semVendedor,
    ordem: { coluna: 'prazo', direcao: 'asc' },
  },
  {
    id: 'incompletos',
    rotulo: 'Incompletos',
    filtro: incompleto,
    ordem: { coluna: 'entrada', direcao: 'desc' },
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
  {
    // A repescagem acabou sem fechar: fora da lista de todos, à mão para conferir
    // e encerrar. O que saiu por último em cima.
    id: 'historico',
    rotulo: 'Histórico',
    filtro: noHistorico,
    ordem: { coluna: 'prazo', direcao: 'desc' },
    daRepescagem: true,
  },
  { id: 'todos', rotulo: 'Todos os leads', filtro: () => true, ordem: { coluna: 'entrada', direcao: 'desc' } },
]

const SEM_VENDEDOR = 'sem-vendedor'
/** O nome do mês atravessa a tabela inteira, com ou sem a coluna do vendedor. */
const COLUNAS = 9
const POR_VEZ = 50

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
 * A PÁGINA DE LEADS, organizada como a planilha "PAINEL DE VENDAS" (30/12/2026,
 * pedido do gestor): em cima, as ABAS — "Para hoje", que é a fila do dia, e um mês
 * de DPP por aba —; dentro de um mês, o placar dele, as visões e a tabela, com
 * colunas que ordenam e a ficha na gaveta ao lado.
 *
 * O endereço diz tudo: `?visao=` e `?mes=`. Sem visão, é a fila de hoje.
 *
 * OS NÚMEROS DAS VISÕES SÃO DA GESTÃO: para quem vende, "143 em venda" ao lado da
 * fila só assusta — o número que importa é o de hoje.
 *
 * No celular a tabela vira a lista de cartões da fila, porque oito colunas não
 * cabem em 375px.
 */
export function LeadsDoCrm() {
  const { visiveis, trabalho, veRepescagem, carregando, escopo, hoje, comercial, leadAberto, abrirLead, registrarContato } =
    useCrm()
  const comNumeros = useTelas().has('equipe')
  const [params, setParams] = useSearchParams()
  const daUrl = VISOES.find((v) => v.id === params.get('visao'))
  // Nula = a fila de hoje.
  const visao = daUrl && (veRepescagem || !daUrl.daRepescagem) ? daUrl : null
  const mes = visao ? params.get('mes') : null
  const doEndereco = params.get('grupo')
  const grupo: FiltroDoDia | null = visao
    ? null
    : doEndereco === 'recorrente'
      ? 'recorrente'
      : (GRUPOS_DO_DIA.find((g) => g.id === doEndereco)?.id ?? null)

  const [busca, setBusca] = useState('')
  const [maternidades, setMaternidades] = useState<string[]>([])
  const [origens, setOrigens] = useState<string[]>([])
  const [prioridades, setPrioridades] = useState<string[]>([])
  const [vendedores, setVendedores] = useState<string[]>([])
  const [ordemEscolhida, setOrdemEscolhida] = useState<Ordem | null>(null)
  const [quantos, setQuantos] = useState(POR_VEZ)
  const topo = useRef<HTMLDivElement>(null)

  // Num mês escolhido, "Todos" é a aba da planilha: pela data provável.
  const ordemDaVisao: Ordem =
    visao && !(visao.id === 'todos' && mes) ? visao.ordem : { coluna: 'prazo', direcao: 'asc' }
  const ordem = ordemEscolhida ?? ordemDaVisao
  const comVendedor = escopo === 'equipe'

  const siglas = useMemo(() => [...new Set(visiveis.map((l) => l.maternidadeSigla ?? '—'))].sort(), [visiveis])
  const opcoesDeVendedor = useMemo(
    () => [
      ...comercial.map((p) => ({ valor: p.id, rotulo: p.nome })),
      ...(visiveis.some((l) => estaAberto(l) && l.donos.length === 0) ? [{ valor: SEM_VENDEDOR, rotulo: 'Sem vendedor' }] : []),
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
        (!comVendedor || vendedores.length === 0 || (l.donos.length === 0 && estaAberto(l) ? [SEM_VENDEDOR] : l.donos).some((d) => vendedores.includes(d))),
    )
  }, [visiveis, busca, maternidades, origens, prioridades, vendedores, comVendedor])
  const filtrando =
    busca.trim() !== '' || maternidades.length + origens.length + prioridades.length + vendedores.length > 0

  // AS ABAS saem da carteira inteira, e não do que está filtrado: uma aba que some
  // enquanto se busca tiraria o chão de quem está trocando de mês.
  const meses = useMemo(() => {
    const m = agruparPorMes(visiveis).map((g) => g.mes)
    if (mes && !m.includes(mes)) m.push(mes)
    return m
  }, [visiveis, mes])
  const contagemPorMes = useMemo(() => {
    const daLista = visao ? filtrados.filter(visao.filtro) : filtrados.filter(emTrabalho)
    return new Map(agruparPorMes(daLista).map((g) => [g.mes, g.leads.length]))
  }, [filtrados, visao])
  const resumos = useMemo(() => resumosPorMes(filtrados), [filtrados])

  const doMes = useMemo(() => (mes ? filtrados.filter((l) => mesDoLead(l) === mes) : filtrados), [filtrados, mes])
  const linhas = useMemo(
    () =>
      visao === null
        ? []
        : doMes
            .filter(visao.filtro)
            .sort(
              (a, b) =>
                comparar(valorDaColuna(a, ordem.coluna), valorDaColuna(b, ordem.coluna), ordem.direcao) ||
                comparar(a.prazoVenda, b.prazoVenda, 'asc') ||
                a.id.localeCompare(b.id),
            ),
    [doMes, visao, ordem],
  )
  const mostradas = linhas.slice(0, quantos)
  // Com todos os meses juntos e em ordem de data, o nome do mês marca onde cada um começa.
  const comNomeDoMes = mes === null && ordem.coluna === 'prazo'

  function irPara(destino: { visao: Visao | null; mes?: string | null; grupo?: FiltroDoDia | null }) {
    setOrdemEscolhida(null)
    setQuantos(POR_VEZ)
    setParams(
      (antes) => {
        const p = new URLSearchParams(antes)
        for (const [chave, valor] of Object.entries({ visao: destino.visao, mes: destino.mes, grupo: destino.grupo })) {
          if (valor) p.set(chave, valor)
          else p.delete(chave)
        }
        return p
      },
      { replace: true },
    )
    // Com a lista rolada, a lista nova começa do começo — e com as abas ainda à vista.
    const pagina = topo.current?.closest('main')
    if (topo.current && pagina && topo.current.getBoundingClientRect().top < pagina.getBoundingClientRect().top) {
      topo.current.scrollIntoView()
    }
  }

  /** Trocar de mês mantém a visão; vindo da fila de hoje, abre o que ainda se vende nele. */
  function escolherMes(m: string | null) {
    const haEmVenda = visiveis.some((l) => l.fase === 'venda' && (m === null || mesDoLead(l) === m))
    irPara({ visao: visao?.id ?? (haEmVenda ? 'venda' : 'todos'), mes: m })
  }

  function ordenarPor(coluna: Coluna) {
    setOrdemEscolhida(
      ordem.coluna === coluna
        ? { coluna, direcao: ordem.direcao === 'asc' ? 'desc' : 'asc' }
        : { coluna, direcao: coluna === 'ultimo' || coluna === 'entrada' || coluna === 'encerrado' ? 'desc' : 'asc' },
    )
  }

  const mudarFiltro =
    <T,>(f: (v: T) => void) =>
    (v: T) => {
      f(v)
      setQuantos(POR_VEZ)
    }

  const paraHoje = contar(filtrados, trabalho.aFazer)
  const recorrentes = filtrados.filter((l) => trabalho.recorrentes.aFazer.has(l.id)).length

  return (
    <div className="mx-auto w-full max-w-[90rem] px-4 py-6 md:px-8 md:py-8">
      <h1 className="text-2xl font-extrabold tracking-tight md:text-[28px]">Leads</h1>

      <div ref={topo} />
      <AbasDeMes
        meses={meses}
        mes={mes}
        mesDeAgora={hoje.slice(0, 7)}
        naFilaDeHoje={visao === null}
        paraHoje={paraHoje.total}
        contagem={comNumeros ? contagemPorMes : null}
        onHoje={() => irPara({ visao: null })}
        onMes={escolherMes}
      />

      {mes && <PlacarDoMes mes={mes} resumo={resumos.get(mes)} />}

      {/* O recorte dentro da aba: os três grupos do dia, ou as visões do mês. */}
      <div className="-mx-4 mt-3 overflow-x-auto px-4 md:mx-0 md:px-0">
        <div role="group" aria-label={visao ? 'Visões dos leads' : 'Grupos de hoje'} className="flex min-w-max gap-1.5 md:min-w-0 md:flex-wrap">
          {visao === null
            ? [
                <Pastilha key="tudo" ativa={grupo === null} onClick={() => irPara({ visao: null })}>
                  Tudo de hoje
                </Pastilha>,
                ...GRUPOS_DO_DIA.filter((g) => paraHoje[g.id] > 0 || grupo === g.id).map((g) => (
                  <Pastilha
                    key={g.id}
                    ativa={grupo === g.id}
                    numero={paraHoje[g.id]}
                    onClick={() => irPara({ visao: null, grupo: g.id })}
                  >
                    {g.varios[0]?.toUpperCase() + g.varios.slice(1)}
                  </Pastilha>
                )),
                ...(recorrentes > 0 || grupo === 'recorrente'
                  ? [
                      <Pastilha
                        key="recorrente"
                        ativa={grupo === 'recorrente'}
                        numero={recorrentes}
                        onClick={() => irPara({ visao: null, grupo: 'recorrente' })}
                      >
                        Recorrentes
                      </Pastilha>,
                    ]
                  : []),
              ]
            : VISOES.filter((v) => veRepescagem || !v.daRepescagem)
                .map((v) => ({ ...v, n: doMes.filter(v.filtro).length }))
                // Visão vazia só ocupa lugar: ficam as que têm lead, a aberta e a primeira.
                .filter((v) => v.n > 0 || v.id === visao.id || v.id === 'venda')
                .map((v) => (
                  <Pastilha
                    key={v.id}
                    ativa={v.id === visao.id}
                    numero={comNumeros ? v.n : 0}
                    onClick={() => irPara({ visao: v.id, mes })}
                  >
                    {v.rotulo}
                  </Pastilha>
                ))}
        </div>
      </div>

      <div className="mt-3">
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

      {visao?.id === 'historico' && linhas.length > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          Os {DIAS_DE_REPESCAGEM} dias de repescagem acabaram sem fechar, e eles saíram da lista de todos. Se a data
          mudou, corrija a DPP na ficha e o lead volta; se já nasceu ou não fechou, marque como perdido.
        </p>
      )}
      {visao?.id === 'incompletos' && linhas.length > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          Falta a DPP, ou ela está a mais de dez meses — quase sempre erro de digitação. Sem ela o lead não entra
          direito na fila. Abra a ficha e complete.
        </p>
      )}
      {visao?.id === 'sem_vendedor' && linhas.length > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          Estes leads não estão com ninguém que tenha a função Vendedor, e por isso não entram na fila de hoje. Abra a
          ficha e use Mais, Passar para outra pessoa.
        </p>
      )}

      {carregando ? (
        <p className="py-16 text-center text-sm text-muted-foreground">Carregando os leads…</p>
      ) : visao === null ? (
        <FilaDeHoje
          leads={filtrados}
          trabalho={trabalho}
          grupo={grupo}
          hoje={hoje}
          mostrarVendedor={comVendedor}
          leadAberto={leadAberto}
          filtrando={filtrando}
          onAbrir={(id) => abrirLead(id)}
          onContato={(l) => registrarContato(l)}
          onVerTodos={() => irPara({ visao: !veRepescagem || visiveis.some((l) => l.fase === 'venda') ? 'venda' : 'repescagem' })}
        />
      ) : linhas.length === 0 ? (
        <div className="mt-4 rounded-painel border border-dashed border-border px-6 py-14 text-center">
          <p className="font-bold">
            Nenhum lead em “{visao.rotulo}”{mes ? ` em ${nomeDoMes(mes).toLowerCase()}` : ''}.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {visiveis.length === 0 ? 'A carteira está vazia — comece em “Novo lead”.' : 'Troque a visão, o mês ou limpe os filtros.'}
          </p>
        </div>
      ) : (
        <>
          {/* O CELULAR: a lista de cartões. */}
          <ul className="mt-4 divide-y divide-border overflow-hidden rounded-painel border border-border bg-card md:hidden">
            {mostradas.map((l, i) => (
              <Fragment key={l.id}>
                {comNomeDoMes && mesNovo(mostradas, i) && (
                  <li className="bg-marca-suave/60 px-4 py-2 text-sm font-extrabold">{nomeDoMes(mesDoLead(l))}</li>
                )}
                <LinhaDoLead
                  lead={l}
                  hoje={hoje}
                  mostrarVendedor={comVendedor}
                  selecionado={leadAberto === l.id}
                  onAbrir={() => abrirLead(l.id)}
                  onContato={() => registrarContato(l)}
                />
              </Fragment>
            ))}
          </ul>

          {/* O COMPUTADOR: a tabela. */}
          <div className="mt-4 hidden overflow-hidden rounded-painel border border-border bg-card shadow-cartao md:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <caption className="sr-only">
                  Leads da visão {visao.rotulo}
                  {mes ? `, ${nomeDoMes(mes)}` : ''}, ordenáveis pelas colunas
                </caption>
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
                <tbody>
                  {mostradas.map((l, i) => (
                    <Fragment key={l.id}>
                      {comNomeDoMes && mesNovo(mostradas, i) && (
                        <tr className="border-b border-border">
                          <th colSpan={COLUNAS} scope="rowgroup" className="bg-marca-suave/60 px-4 py-2 text-left text-sm font-extrabold">
                            {nomeDoMes(mesDoLead(l))}
                          </th>
                        </tr>
                      )}
                      <LinhaDaTabela
                        lead={l}
                        hoje={hoje}
                        comVendedor={comVendedor}
                        selecionada={leadAberto === l.id}
                        onAbrir={() => abrirLead(l.id)}
                        onContato={() => registrarContato(l)}
                      />
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {mostradas.length < linhas.length && (
            <button
              type="button"
              onClick={() => setQuantos((n) => n + POR_VEZ)}
              className="mt-3 min-h-11 w-full rounded-painel border border-border bg-card px-4 text-sm font-semibold text-marca hover:bg-marca-suave/50"
            >
              Mostrar mais {Math.min(POR_VEZ, linhas.length - mostradas.length)}
            </button>
          )}
        </>
      )}
    </div>
  )
}

function mesNovo(leads: Lead[], i: number): boolean {
  const [antes, este] = [leads[i - 1], leads[i]]
  return este !== undefined && (antes === undefined || mesDoLead(antes) !== mesDoLead(este))
}

function Pastilha({
  ativa,
  numero = 0,
  onClick,
  children,
}: {
  ativa: boolean
  numero?: number
  onClick: () => void
  children: string
}) {
  return (
    <button
      type="button"
      aria-pressed={ativa}
      onClick={onClick}
      className={clsx(
        'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-marca/40 md:min-h-9',
        ativa
          ? 'border-marca bg-marca-suave font-bold text-marca'
          : 'border-border bg-card font-medium text-muted-foreground hover:text-foreground',
      )}
    >
      {children}
      {numero > 0 && <span className="text-xs font-bold tabular-nums opacity-80">{numero}</span>}
    </button>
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
            {noHistorico(lead) ? (
              'fora da lista'
            ) : lead.dpp < hoje ? (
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
        ) : (
          <span className="inline-flex flex-col items-start gap-1">
            <PilulaProximoPasso lead={lead} hoje={hoje} />
            <MarcaRecorrente lead={lead} curta />
          </span>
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
          {lead.donoNome ?? <span className="text-muted-foreground">{aberto ? 'sem vendedor' : '—'}</span>}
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
