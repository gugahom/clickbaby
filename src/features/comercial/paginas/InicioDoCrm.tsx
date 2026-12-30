import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import clsx from 'clsx'
import { Avatar } from '@/components/ui/Avatar'
import { Dropdown } from '@/components/ui/Dropdown'
import { Chevron } from '@/components/ui/icones'
import { FUSO } from '@/lib/formato'
import { useAuth } from '@/features/auth/contexto'
import { useTelas } from '@/features/auth/telas'
import {
  emReais,
  metaDaSemana,
  segundaDaSemana,
  somarDiasIso,
  useDesempenho,
  useMetas,
  type DiaDeDesempenho,
  type MetaDeVenda,
} from '../api/useDesempenho'
import { useCrm } from '../crm/contexto'
import { useVendasParaConferir } from '../api/useConferencia'
import { diaCurto, ehMeu, emTrabalho, grupoDoHoje, incompleto, noHistorico } from '../lib/leads'

/**
 * O INÍCIO DO CRM (01/12/2026, o desenho do gestor). É a tela de UMA LIDA: o
 * vendedor vê como está o dia e a semana, e parte para os Leads, onde mora a
 * fila de hoje. De cima para baixo:
 *
 *   * OS CARTÕES — Para hoje, Urgente, Atenção, Recorrentes (o lembrete de 10
 *     dias) e, para quem a vê, a Repescagem. Cada um leva à visão dele em Leads.
 *   * AS METAS em R$ — a minha da semana e a do time.
 *   * A SEMANA, dia a dia: o vendido e os contatos — o "individual de cada
 *     vendedor pra ele saber seu desempenho".
 *   * O RANKING do time, com período e métrica (a opção C combinada em 01/12).
 *
 * QUEM VENDE VÊ O SEU; A GESTÃO VÊ O GERAL e filtra por vendedor (pedido do
 * gestor). A gestão é quem tem a tela Equipe — a mesma que define as metas.
 */
const TODOS = 'todos'

export function InicioDoCrm() {
  const { pessoa } = useAuth()
  const telas = useTelas()
  const gestao = telas.has('equipe')
  const { leads, veRepescagem, pessoas, comercial, hoje, carregando, erro } = useCrm()
  const metas = useMetas()
  const paraConferir = useVendasParaConferir(gestao).data?.length ?? 0

  const [escolhido, setEscolhido] = useState<string>(TODOS)
  const alvo = gestao ? escolhido : (pessoa?.id ?? TODOS)

  const vendedores = useMemo(() => pessoas.filter((p) => p.podeReceber), [pessoas])
  // O filtro traz só o comercial (16/12/2026) — e quem foi escolhido pelo ranking,
  // para o botão não dizer "Todos" com a tela numa pessoa só.
  const noFiltro = vendedores.filter((p) => p.id === escolhido || comercial.some((c) => c.id === p.id))

  // A carteira de quem está em foco — a mesma regra do "Meus" das listas.
  const carteira = useMemo(() => (alvo === TODOS ? leads : leads.filter((l) => ehMeu(l, alvo))), [leads, alvo])

  const abertos = carteira.filter(emTrabalho)
  const naRepescagem = abertos.filter((l) => l.fase === 'repescagem').length
  const paraHoje = abertos.filter((l) => grupoDoHoje(l, hoje) !== null).length
  const urgentes = abertos.filter((l) => l.prioridade === 'urgente').length
  const atencao = abertos.filter((l) => l.prioridade === 'atencao').length
  const recorrentes = abertos.filter((l) => l.lembreteVencido).length

  const segunda = segundaDaSemana(hoje)
  const semana = useDesempenho(segunda, somarDiasIso(segunda, 6))

  const primeiroNome = pessoa?.nome.split(/\s+/)[0] ?? ''
  const nomeDe = (id: string) => pessoas.find((p) => p.id === id)?.nome ?? 'Alguém'

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground first-letter:uppercase">{diaPorExtenso()}</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight md:text-[28px]">
            {saudacao()}, {primeiroNome}.
          </h1>
        </div>
        {gestao && (
          <Dropdown
            rotulo="Todos os vendedores"
            prefixo="Vendedor"
            variante="pilula"
            alinhamento="direita"
            buscavel
            itens={[{ id: TODOS, rotulo: 'Todos os vendedores' }, ...noFiltro.map((p) => ({ id: p.id, rotulo: p.nome }))]}
            selecionado={escolhido}
            onEscolher={(i) => setEscolhido(i.id)}
          />
        )}
      </header>

      {erro && (
        <p role="alert" className="mt-4 rounded-lg border border-atrasado/40 bg-atrasado/10 px-3 py-2 text-sm">
          Não foi possível carregar os leads: {erro}
        </p>
      )}

      {/* ------------------------------------------------ os cartões: quatro, e a
          repescagem para quem a vê */}
      <div className={clsx('mt-6 grid grid-cols-2 gap-3', veRepescagem ? 'sm:grid-cols-3 lg:grid-cols-5' : 'lg:grid-cols-4')}>
        <Cartao
          para="/comercial/leads"
          rotulo="Para hoje"
          valor={paraHoje}
          nota="pedem contato hoje"
          tom="neutro"
          carregando={carregando}
        />
        <Cartao
          para="/comercial/leads?visao=urgentes"
          rotulo="Urgente"
          valor={urgentes}
          nota="prazo em 2 dias, ou vencido"
          tom="urgente"
          carregando={carregando}
        />
        <Cartao
          para="/comercial/leads?visao=atencao"
          rotulo="Atenção"
          valor={atencao}
          nota="prazo em 3 a 5 dias"
          tom="atencao"
          carregando={carregando}
        />
        <Cartao
          para="/comercial/leads?visao=recorrentes"
          rotulo="Recorrentes"
          valor={recorrentes}
          nota="10 dias sem contato"
          tom="recorrente"
          carregando={carregando}
        />
        {veRepescagem && (
          <Cartao
            para="/comercial/leads?visao=repescagem"
            rotulo="Repescagem"
            valor={naRepescagem}
            nota="a DPP passou"
            tom="repescagem"
            carregando={carregando}
          />
        )}
      </div>

      {!carregando && (
        <Pendencias
          itens={[
            {
              para: '/comercial/conferir',
              n: paraConferir,
              um: 'venda para conferir quem vendeu',
              varios: 'vendas para conferir quem vendeu',
            },
            {
              para: '/comercial/leads?visao=incompletos',
              n: carteira.filter(incompleto).length,
              um: 'lead sem DPP ou sem vendedor',
              varios: 'leads sem DPP ou sem vendedor',
            },
            {
              para: '/comercial/leads?visao=historico',
              n: carteira.filter(noHistorico).length,
              um: 'lead no histórico',
              varios: 'leads no histórico',
            },
          ]}
        />
      )}

      {/* ------------------------------------------------ as metas */}
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {alvo === TODOS ? (
          <MetasDosVendedores
            dias={semana.data ?? []}
            vendedores={vendedores.map((p) => ({ id: p.id, nome: p.nome }))}
            metas={metas.data ?? []}
            segunda={segunda}
            carregando={semana.isPending || metas.isPending}
          />
        ) : (
          <CartaoDeMeta
            titulo={alvo === pessoa?.id ? 'Minha meta (semanal)' : `Meta de ${nomeDe(alvo).split(/\s+/)[0]} (semanal)`}
            vendido={somar(semana.data ?? [], (d) => d.pessoaId === alvo, 'vendido')}
            meta={metaDaSemana(metas.data ?? [], alvo, segunda)}
            carregando={semana.isPending || metas.isPending}
            semMeta={gestao ? 'Sem meta — defina em Ajustes → Metas.' : 'A gestão ainda não definiu a sua meta.'}
          />
        )}
        <CartaoDeMeta
          titulo="Meta do time"
          vendido={somar(semana.data ?? [], () => true, 'vendido')}
          meta={metaDoTime(metas.data ?? [], vendedores.map((p) => p.id), segunda)}
          carregando={semana.isPending || metas.isPending}
          semMeta={gestao ? 'Sem meta do time — defina em Ajustes → Metas.' : 'A gestão ainda não definiu a meta do time.'}
        />
      </div>

      {/* ------------------------------------------------ a semana e o ranking */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <MinhaSemana alvo={alvo} hoje={hoje} titulo={alvo === TODOS ? 'A semana do time' : alvo === pessoa?.id ? 'Minha semana' : `A semana de ${nomeDe(alvo).split(/\s+/)[0]}`} />
        <Ranking
          hoje={hoje}
          vendedores={vendedores.map((p) => ({ id: p.id, nome: p.nome }))}
          eu={pessoa?.id ?? null}
          onEscolher={gestao ? (id) => setEscolhido(id) : undefined}
        />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Os cartões
// ---------------------------------------------------------------------------

type Tom = 'neutro' | 'urgente' | 'atencao' | 'recorrente' | 'repescagem'

const COR_DO_TOM: Record<Tom, string> = {
  neutro: 'border-border bg-card',
  urgente: 'border-atrasado/40 bg-atrasado/8',
  atencao: 'border-atencao/45 bg-atencao/10',
  recorrente: 'border-marca/35 bg-marca-suave',
  repescagem: 'border-acento/40 bg-acento-suave',
}
const NUMERO_DO_TOM: Record<Tom, string> = {
  neutro: 'text-foreground',
  urgente: 'text-atrasado',
  atencao: 'text-atencao-tinta',
  recorrente: 'text-marca',
  repescagem: 'text-acento-forte',
}

/**
 * O QUE FICA À TOA (30/12/2026, o gestor: "tem muitos leads que ficam meio à
 * toa ali"): o que nenhuma fila do dia mostra porque não anda. Só aparece quando
 * existe, e cada um leva à lista dele.
 */
function Pendencias({ itens }: { itens: { para: string; n: number; um: string; varios: string }[] }) {
  const comAlgo = itens.filter((i) => i.n > 0)
  if (comAlgo.length === 0) return null
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {comAlgo.map((i) => (
        <li key={i.para}>
          <Link
            to={i.para}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-sm text-muted-foreground outline-none hover:border-marca/40 hover:text-foreground focus-visible:ring-2 focus-visible:ring-marca/40"
          >
            <strong className="font-extrabold text-foreground tabular-nums">{i.n}</strong> {i.n === 1 ? i.um : i.varios}
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Cartao({
  para,
  rotulo,
  valor,
  nota,
  tom,
  carregando,
}: {
  para: string
  rotulo: string
  valor: number
  nota: string
  tom: Tom
  carregando: boolean
}) {
  return (
    <Link
      to={para}
      className={clsx(
        'group rounded-painel border px-4 py-3.5 shadow-cartao transition-colors outline-none hover:brightness-[0.98] focus-visible:ring-2 focus-visible:ring-marca/40',
        COR_DO_TOM[tom],
      )}
    >
      <span className="flex items-center justify-between text-[13px] font-bold">
        {rotulo}
        <span className="text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true">
          →
        </span>
      </span>
      <span className={clsx('mt-1 block text-3xl font-extrabold tabular-nums', valor > 0 ? NUMERO_DO_TOM[tom] : 'text-muted-foreground')}>
        {carregando ? '–' : valor}
      </span>
      <span className="block text-xs text-muted-foreground">{nota}</span>
    </Link>
  )
}

function CartaoDeMeta({
  titulo,
  vendido,
  meta,
  carregando,
  semMeta,
}: {
  titulo: string
  vendido: number
  meta: number | null
  carregando: boolean
  semMeta: string
}) {
  const pct = meta ? Math.min(100, Math.round((vendido / meta) * 100)) : null
  const bateu = meta !== null && vendido >= meta
  return (
    <section className="rounded-painel border border-concluido/35 bg-concluido/8 px-5 py-4 shadow-cartao">
      <h2 className="text-[13px] font-bold">{titulo}</h2>
      {carregando ? (
        <p className="mt-2 text-sm text-muted-foreground">Carregando…</p>
      ) : (
        <>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-2xl font-extrabold tabular-nums">{emReais(vendido)}</span>
            {meta !== null && <span className="text-sm text-muted-foreground">de {emReais(meta)}</span>}
          </p>
          {meta !== null ? (
            <>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct ?? 0}
                aria-label={`${titulo}: ${pct}% da meta`}
                className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-concluido/15"
              >
                <div className="h-full rounded-full bg-concluido" style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {bateu ? 'Meta da semana batida.' : `Faltam ${emReais(meta - vendido)} · ${pct}% da meta`}
              </p>
            </>
          ) : (
            <p className="mt-1.5 text-xs text-muted-foreground">{semMeta}</p>
          )}
        </>
      )}
    </section>
  )
}

/** Na visão geral da gestão, o lugar do "Minha meta": quem já bateu a sua. */
function MetasDosVendedores({
  dias,
  vendedores,
  metas,
  segunda,
  carregando,
}: {
  dias: DiaDeDesempenho[]
  vendedores: { id: string; nome: string }[]
  metas: MetaDeVenda[]
  segunda: string
  carregando: boolean
}) {
  const comMeta = vendedores
    .map((v) => {
      const meta = metaDaSemana(metas, v.id, segunda)
      const vendido = somar(dias, (d) => d.pessoaId === v.id, 'vendido')
      return { ...v, meta, vendido }
    })
    .filter((v) => v.meta !== null)
  const bateram = comMeta.filter((v) => v.meta !== null && v.vendido >= v.meta).length

  return (
    <section className="rounded-painel border border-concluido/35 bg-concluido/8 px-5 py-4 shadow-cartao">
      <h2 className="text-[13px] font-bold">Metas dos vendedores (semanal)</h2>
      {carregando ? (
        <p className="mt-2 text-sm text-muted-foreground">Carregando…</p>
      ) : comMeta.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Ninguém tem meta ainda — defina em Ajustes → Metas.</p>
      ) : (
        <>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">
            {bateram} <span className="text-sm font-semibold text-muted-foreground">de {comMeta.length} bateram a meta</span>
          </p>
          <ul className="mt-2 space-y-1.5">
            {comMeta.map((v) => {
              const pct = v.meta ? Math.min(100, Math.round((v.vendido / v.meta) * 100)) : 0
              return (
                <li key={v.id} className="grid grid-cols-[6.5rem_minmax(0,1fr)_2.75rem] items-center gap-2 text-xs">
                  <span className="truncate font-semibold">{v.nome.split(/\s+/)[0]}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-concluido/15">
                    <span className="block h-full rounded-full bg-concluido" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="text-right tabular-nums text-muted-foreground">{pct}%</span>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}

// ---------------------------------------------------------------------------
// A semana
// ---------------------------------------------------------------------------

const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']

function MinhaSemana({ alvo, hoje, titulo }: { alvo: string; hoje: string; titulo: string }) {
  const [semanasAtras, setSemanasAtras] = useState(0)
  const segunda = somarDiasIso(segundaDaSemana(hoje), -7 * semanasAtras)
  const domingo = somarDiasIso(segunda, 6)
  const desempenho = useDesempenho(segunda, domingo)
  const doAlvo = (desempenho.data ?? []).filter((d) => alvo === TODOS || d.pessoaId === alvo)

  const porDia = DIAS.map((rotulo, i) => {
    const dia = somarDiasIso(segunda, i)
    const doDia = doAlvo.filter((d) => d.dia === dia)
    return {
      rotulo,
      dia,
      vendido: doDia.reduce((s, d) => s + d.vendido, 0),
      contatos: doDia.reduce((s, d) => s + d.contatos, 0),
      futuro: dia > hoje,
    }
  })
  const maior = Math.max(1, ...porDia.map((d) => d.vendido))
  const total = porDia.reduce((s, d) => s + d.vendido, 0)
  const contatos = porDia.reduce((s, d) => s + d.contatos, 0)

  return (
    <section aria-labelledby="titulo-semana" className="rounded-painel border border-border bg-card p-5 shadow-cartao">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 id="titulo-semana" className="text-base font-extrabold tracking-tight">
            {titulo}
          </h2>
          <p className="text-xs text-muted-foreground">
            {semanasAtras === 0 ? 'Esta semana' : semanasAtras === 1 ? 'Semana passada' : `Há ${semanasAtras} semanas`} ·{' '}
            {diaCurto(segunda)} a {diaCurto(domingo)}
          </p>
        </div>
        <div className="flex gap-1">
          <BotaoDeSemana rotulo="Semana anterior" onClick={() => setSemanasAtras((n) => n + 1)}>
            <Chevron className="size-4 rotate-90" />
          </BotaoDeSemana>
          <BotaoDeSemana
            rotulo="Semana seguinte"
            desabilitado={semanasAtras === 0}
            onClick={() => setSemanasAtras((n) => Math.max(0, n - 1))}
          >
            <Chevron className="size-4 -rotate-90" />
          </BotaoDeSemana>
        </div>
      </div>

      <ul className="mt-4 space-y-1.5">
        {porDia.map((d) => (
          <li
            key={d.dia}
            className={clsx(
              'grid grid-cols-[3rem_minmax(0,1fr)_5.5rem_4.5rem] items-center gap-2 rounded-lg px-2 py-1.5 text-sm',
              d.dia === hoje && 'bg-marca-suave',
              d.futuro && 'opacity-50',
            )}
          >
            <span className={clsx('font-bold', d.dia === hoje && 'text-marca')}>{d.rotulo}</span>
            <span className="h-2.5 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-concluido" style={{ width: `${(d.vendido / maior) * 100}%` }} />
            </span>
            <span className="text-right font-semibold tabular-nums">{d.vendido > 0 ? emReais(d.vendido) : '—'}</span>
            <span className="text-right text-xs text-muted-foreground tabular-nums">
              {d.contatos} {d.contatos === 1 ? 'contato' : 'contatos'}
            </span>
          </li>
        ))}
      </ul>

      <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-border pt-3 text-center">
        <Total rotulo="Vendido" valor={desempenho.isPending ? '–' : emReais(total)} />
        <Total rotulo="Contatos" valor={desempenho.isPending ? '–' : String(contatos)} />
      </dl>
    </section>
  )
}

function Total({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold text-muted-foreground">{rotulo}</dt>
      <dd className="text-base font-extrabold tabular-nums">{valor}</dd>
    </div>
  )
}

function BotaoDeSemana({
  rotulo,
  desabilitado = false,
  onClick,
  children,
}: {
  rotulo: string
  desabilitado?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      title={rotulo}
      disabled={desabilitado}
      onClick={onClick}
      className="grid size-11 place-items-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40 md:size-9"
    >
      {children}
    </button>
  )
}

// ---------------------------------------------------------------------------
// O ranking
// ---------------------------------------------------------------------------

type Periodo = 'semana' | 'semana_passada' | 'mes' | 'mes_passado'
type Metrica = 'vendido' | 'contatos'

const PERIODOS: { id: Periodo; rotulo: string }[] = [
  { id: 'semana', rotulo: 'Esta semana' },
  { id: 'semana_passada', rotulo: 'Semana passada' },
  { id: 'mes', rotulo: 'Este mês' },
  { id: 'mes_passado', rotulo: 'Mês passado' },
]

function intervalo(p: Periodo, hoje: string): [string, string] {
  const segunda = segundaDaSemana(hoje)
  const primeiro = `${hoje.slice(0, 7)}-01`
  switch (p) {
    case 'semana':
      return [segunda, somarDiasIso(segunda, 6)]
    case 'semana_passada':
      return [somarDiasIso(segunda, -7), somarDiasIso(segunda, -1)]
    case 'mes': {
      const [a = 1970, m = 1] = hoje.split('-').map(Number)
      return [primeiro, new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)]
    }
    case 'mes_passado': {
      const [a = 1970, m = 1] = hoje.split('-').map(Number)
      return [new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 10), somarDiasIso(primeiro, -1)]
    }
  }
}

/**
 * O RANKING DO TIME (a opção C de 01/12/2026, com filtros): quem mais vendeu,
 * ou quem mais falou com famílias, no período. A barra é contra o primeiro —
 * "quanto falta para alcançar", como o pódio do relatório interno. Na gestão,
 * tocar numa pessoa põe a tela inteira nela.
 */
function Ranking({
  hoje,
  vendedores,
  eu,
  onEscolher,
}: {
  hoje: string
  vendedores: { id: string; nome: string }[]
  eu: string | null
  onEscolher: ((id: string) => void) | undefined
}) {
  const [periodo, setPeriodo] = useState<Periodo>('semana')
  const [metrica, setMetrica] = useState<Metrica>('vendido')
  const [inicio, fim] = intervalo(periodo, hoje)
  const desempenho = useDesempenho(inicio, fim)

  const linhas = useMemo(() => {
    const valores = new Map<string, number>()
    for (const v of vendedores) valores.set(v.id, 0)
    for (const d of desempenho.data ?? []) {
      if (!valores.has(d.pessoaId)) continue
      valores.set(d.pessoaId, (valores.get(d.pessoaId) ?? 0) + (metrica === 'vendido' ? d.vendido : d.contatos))
    }
    return vendedores
      .map((v) => ({ ...v, valor: valores.get(v.id) ?? 0 }))
      .sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome))
  }, [vendedores, desempenho.data, metrica])
  const lider = Math.max(1, linhas[0]?.valor ?? 0)
  const formatar = (v: number) => (metrica === 'vendido' ? emReais(v) : `${v} ${v === 1 ? 'contato' : 'contatos'}`)

  return (
    <section aria-labelledby="titulo-ranking" className="rounded-painel border border-border bg-card p-5 shadow-cartao">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="titulo-ranking" className="text-base font-extrabold tracking-tight">
          Ranking do time
        </h2>
        <div className="flex flex-wrap gap-2">
          <Dropdown
            rotulo="Esta semana"
            variante="pilula"
            alinhamento="direita"
            itens={PERIODOS}
            selecionado={periodo}
            onEscolher={(i) => setPeriodo(i.id as Periodo)}
          />
          <Dropdown
            rotulo="Vendido"
            variante="pilula"
            alinhamento="direita"
            itens={[
              { id: 'vendido', rotulo: 'Vendido (R$)' },
              { id: 'contatos', rotulo: 'Contatos' },
            ]}
            selecionado={metrica}
            onEscolher={(i) => setMetrica(i.id as Metrica)}
          />
        </div>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {diaCurto(inicio)} a {diaCurto(fim)}
      </p>

      {desempenho.isPending ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
      ) : desempenho.isError ? (
        <p className="mt-4 text-sm text-atrasado">Não deu para carregar o ranking.</p>
      ) : linhas.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Ninguém tem a tela Comercial ainda.</p>
      ) : (
        <ol className="mt-3 space-y-1">
          {linhas.map((l, i) => {
            const conteudo = (
              <>
                <span
                  className={clsx(
                    'w-6 text-center text-sm font-extrabold tabular-nums',
                    l.valor > 0 && i === 0 ? 'text-ouro-traco' : 'text-muted-foreground',
                  )}
                >
                  {l.valor > 0 ? i + 1 : '–'}
                </span>
                <Avatar nome={l.nome} fotoUrl={null} tom="claro" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold">
                      {l.nome}
                      {l.id === eu && <span className="ml-1.5 text-xs font-medium text-muted-foreground">você</span>}
                    </span>
                    <span className="flex-shrink-0 text-sm font-bold tabular-nums">{formatar(l.valor)}</span>
                  </span>
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
                    <span
                      className={clsx('block h-full rounded-full', i === 0 ? 'bg-marca' : 'bg-marca/45')}
                      style={{ width: `${(l.valor / lider) * 100}%` }}
                    />
                  </span>
                </span>
              </>
            )
            return (
              <li key={l.id}>
                {onEscolher ? (
                  <button
                    type="button"
                    onClick={() => onEscolher(l.id)}
                    title={`Ver o Início de ${l.nome}`}
                    className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted"
                  >
                    {conteudo}
                  </button>
                ) : (
                  <div
                    className={clsx(
                      'flex min-h-11 items-center gap-3 rounded-lg px-2 py-1.5',
                      l.id === eu && 'bg-marca-suave',
                    )}
                  >
                    {conteudo}
                  </div>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

// ---------------------------------------------------------------------------

function somar(dias: DiaDeDesempenho[], filtro: (d: DiaDeDesempenho) => boolean, campo: 'vendido' | 'contatos') {
  return dias.filter(filtro).reduce((s, d) => s + d[campo], 0)
}

/** A meta do time: a definida para o time; sem ela, a soma das metas de cada um. */
function metaDoTime(metas: MetaDeVenda[], ids: string[], segunda: string): number | null {
  const doTime = metaDaSemana(metas, null, segunda)
  if (doTime !== null) return doTime
  const soma = ids.reduce((s, id) => s + (metaDaSemana(metas, id, segunda) ?? 0), 0)
  return soma > 0 ? soma : null
}

function saudacao(): string {
  const hora = Number(
    new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', hour12: false }).format(new Date()),
  )
  if (hora < 5) return 'Boa noite'
  if (hora < 12) return 'Bom dia'
  if (hora < 18) return 'Boa tarde'
  return 'Boa noite'
}

function diaPorExtenso(): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, weekday: 'long', day: 'numeric', month: 'long' }).format(
    new Date(),
  )
}

