import { useMemo, useRef, useState, type DragEvent } from 'react'
import clsx from 'clsx'
import { Alerta } from '@/components/ui/Alerta'
import { Botao } from '@/components/ui/Botao'
import { Dialogo } from '@/components/ui/Dialogo'
import { Dropdown } from '@/components/ui/Dropdown'
import { IconeImportar, IconeX } from '@/components/ui/icones'
import { useTelas } from '@/features/auth/telas'
import { useCadastros } from '@/features/quadro/api/useCadastros'
import {
  useDesfazerImportacao,
  useImportarLeads,
  useLiberarImportacao,
  useLotes,
  type Lote,
  type ResumoDoLote,
} from '../api/useImportacao'
import { useCrm } from '../crm/contexto'
import {
  NOMES_DOS_MESES,
  lerArquivo,
  montarImportacao,
  nomesDaPlanilha,
  papelSugerido,
  type Aba,
  type ArquivoLido,
  type Aviso,
  type PapelDoNome,
  type TipoDeAviso,
} from '../importacao/planilha'
import { ROTULO_SITUACAO, dataHoraCurta, type SituacaoLead } from '../lib/leads'

/**
 * IMPORTAR A PLANILHA "PAINEL DE VENDAS" (01/12/2026, fase A3; pedido do gestor:
 * usar as planilhas "para fuçar bastante no sistema e começar a ver os erros e
 * acertos").
 *
 * A PREOCUPAÇÃO DO USUÁRIO MANDA NO DESENHO: lead não é caso, e a importação
 * não pode encher a agenda de coisas que ainda não são certas. Então a página
 * diz em voz alta, antes do botão, o que acontece — os leads entram SÓ no CRM,
 * EM TESTE (nenhum vira caso até a gestão liberar) — e cada importação se
 * desfaz. O banco garante o mesmo (migration 20261201055739).
 *
 * TRÊS PASSOS NA MESMA PÁGINA, sem assistente de "próximo": os arquivos, quem é
 * quem na coluna Responsável, e a conferência. Tudo é lido no navegador; nada
 * vai ao banco até o "Importar".
 */

type Escolha = { arquivo: string; lido: ArquivoLido; aba: Aba | null }

const PESSOA = 'pessoa:'
const REPESCAGEM = 'repescagem'
const NINGUEM = 'ninguem'

const AVISOS: Record<TipoDeAviso, { titulo: string; ajuda: string }> = {
  fora_telefone: { titulo: 'Telefone que não dá para ler', ajuda: 'Estas linhas ficam de fora.' },
  fora_nome: { titulo: 'Linha sem nome', ajuda: 'Estas linhas ficam de fora.' },
  juntadas: {
    titulo: 'O mesmo telefone em mais de uma linha',
    ajuda: 'Viram um lead só, e fica a linha que diz mais (venda, perda, contato). As outras vão para o retrato.',
  },
  nomes_diferentes: {
    titulo: 'O mesmo telefone com nomes diferentes',
    ajuda: 'Entra um lead; os outros nomes vão para a observação dele.',
  },
  dpp_vazia: { titulo: 'Sem DPP', ajuda: 'Entram sem prazo nem prioridade.' },
  dpp_ilegivel: { titulo: 'DPP que não dá para ler', ajuda: 'Entram sem DPP.' },
  dpp_fora_da_aba: {
    titulo: 'DPP longe do mês da aba',
    ajuda: 'Entram com a data lida — confira se o dia e o mês não estão trocados.',
  },
  sigla_desconhecida: { titulo: 'Cupom de maternidade que o cadastro não tem', ajuda: 'Entram sem maternidade.' },
  vocabulario: {
    titulo: 'Whats ou Resultado que o importador não conhece',
    ajuda: 'Entram como "em contato" — confira a situação deles depois.',
  },
  sem_vendedor: {
    titulo: 'Sem vendedor',
    ajuda: 'Nem o responsável nem a origem disseram de quem era. Entram sem ninguém.',
  },
}

const ORDEM_DAS_SITUACOES: SituacaoLead[] = ['novo', 'em_contato', 'negociando', 'ganho', 'perdido']

export function ImportarDoCrm() {
  const telas = useTelas()
  const podeImportar = telas.has('comercial') && telas.has('equipe')
  const { leads, pessoas, hoje } = useCrm()
  const { data: cadastros } = useCadastros(true)
  const lotes = useLotes()
  const importar = useImportarLeads()

  const anoDeHoje = Number(hoje.slice(0, 4))
  const [escolhas, setEscolhas] = useState<Escolha[]>([])
  const [papeis, setPapeis] = useState<Map<string, PapelDoNome>>(new Map())
  const [arrastando, setArrastando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [resultado, setResultado] = useState<ResumoDoLote | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const entrada = useRef<HTMLInputElement>(null)

  const quemRecebe = useMemo(() => pessoas.filter((p) => p.podeReceber), [pessoas])
  const nomeDe = (id: string | null) => (id ? (pessoas.find((p) => p.id === id)?.nome ?? 'alguém') : 'sem vendedor')
  const maternidades = useMemo(
    () => (cadastros?.maternidades ?? []).map((m) => ({ id: m.id, sigla: m.sigla })),
    [cadastros],
  )

  const lidas = useMemo(() => escolhas.filter((e) => e.lido.erro === null), [escolhas])
  const nomes = useMemo(() => nomesDaPlanilha(lidas.flatMap((e) => e.lido.linhas)), [lidas])
  // O papel de cada nome: o escolhido, ou o sugerido (a repescagem pela
  // prioridade; a pessoa só quando o nome é exatamente o primeiro nome de alguém).
  const papeisEfetivos = useMemo(() => {
    const m = new Map(papeis)
    for (const n of nomes) {
      if (m.has(n.chave)) continue
      const sugerido = papelSugerido(n, quemRecebe)
      if (sugerido) m.set(n.chave, sugerido)
    }
    return m
  }, [papeis, nomes, quemRecebe])
  const faltaAba = lidas.some((e) => e.aba === null)
  const faltaNome = nomes.some((n) => !papeisEfetivos.has(n.chave))

  const importacao = useMemo(() => {
    if (lidas.length === 0 || faltaAba) return null
    return montarImportacao(
      lidas.flatMap((e) => (e.aba ? [{ lido: e.lido, aba: e.aba }] : [])),
      papeisEfetivos,
      maternidades,
    )
  }, [lidas, faltaAba, papeisEfetivos, maternidades])

  // O telefone que já está no CRM fica de fora no banco; aqui só para contar antes.
  const noCrm = useMemo(() => new Set(leads.map((l) => l.telefone)), [leads])
  const jaNoCrm = importacao ? importacao.linhas.filter((l) => noCrm.has(l.telefone)).length : 0
  const novos = importacao ? importacao.linhas.length - jaNoCrm : 0

  async function adicionar(arquivos: FileList | File[]) {
    setErro(null)
    setResultado(null)
    const novas: Escolha[] = []
    for (const f of Array.from(arquivos)) {
      if (!/\.csv$/i.test(f.name)) {
        novas.push({
          arquivo: f.name,
          lido: { arquivo: f.name, rotuloDaAba: f.name, abaSugerida: null, linhas: [], vazias: 0, erro: 'Não é um arquivo .csv.' },
          aba: null,
        })
        continue
      }
      const lido = lerArquivo(f.name, await f.text(), anoDeHoje)
      novas.push({ arquivo: f.name, lido, aba: lido.abaSugerida })
    }
    setEscolhas((antes) =>
      [...antes.filter((a) => !novas.some((n) => n.arquivo === a.arquivo)), ...novas].sort(
        (a, b) => ordemDaAba(a) - ordemDaAba(b),
      ),
    )
  }

  function aoSoltar(e: DragEvent) {
    e.preventDefault()
    setArrastando(false)
    if (e.dataTransfer.files.length > 0) void adicionar(e.dataTransfer.files)
  }

  function confirmarImportacao() {
    if (!importacao) return
    setErro(null)
    importar.mutate(
      { abas: lidas.map((e) => e.lido.rotuloDaAba), linhas: importacao.linhas },
      {
        onSuccess: (r) => {
          setResultado(r)
          setEscolhas([])
          setConfirmando(false)
        },
        onError: (e) => {
          setErro(e instanceof Error ? e.message : String(e))
          setConfirmando(false)
        },
      },
    )
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-8 md:py-8">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight md:text-[28px]">Importar planilha</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Traga as abas do PAINEL DE VENDAS para o CRM. Os leads entram{' '}
          <span className="font-semibold text-foreground">só aqui, em teste</span>: nenhum vira caso nem aparece na
          agenda ou no Quadro, e o Fechou só marca a venda. Cada importação se desfaz.
        </p>
      </header>

      {!podeImportar && (
        <p className="mt-6 rounded-painel border border-border bg-card px-5 py-4 text-sm text-muted-foreground shadow-cartao">
          A importação é da gestão: precisa das telas Comercial e Equipe. As importações feitas estão logo abaixo.
        </p>
      )}

      {erro && (
        <div className="mt-4">
          <Alerta onFechar={() => setErro(null)}>{erro}</Alerta>
        </div>
      )}

      {resultado && <ResultadoDaImportacao resumo={resultado} onFechar={() => setResultado(null)} />}

      {podeImportar && (
        <>
          {/* ------------------------------------------------ 1. os arquivos */}
          <section
            aria-labelledby="passo-arquivos"
            className="mt-6 rounded-painel border border-border bg-card p-5 shadow-cartao"
          >
            <h2 id="passo-arquivos" className="text-[15px] font-extrabold tracking-tight">
              1. As abas
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              No Google Planilhas, em cada aba: Arquivo → Fazer download → Valores separados por vírgula (.csv).
            </p>

            <div
              onDragOver={(e) => {
                e.preventDefault()
                setArrastando(true)
              }}
              onDragLeave={() => setArrastando(false)}
              onDrop={aoSoltar}
              className={clsx(
                'mt-4 flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors',
                arrastando ? 'border-marca bg-marca-suave' : 'border-border',
              )}
            >
              <IconeImportar className="size-7 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Solte os arquivos .csv aqui, ou</p>
              <Botao variante="contorno" onClick={() => entrada.current?.click()}>
                Escolher arquivos
              </Botao>
              <input
                ref={entrada}
                type="file"
                accept=".csv,text/csv"
                multiple
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  if (e.target.files) void adicionar(e.target.files)
                  e.target.value = ''
                }}
              />
            </div>

            {escolhas.length > 0 && (
              <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
                {escolhas.map((e) => (
                  <li key={e.arquivo} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold" title={e.arquivo}>
                        {e.lido.rotuloDaAba}
                      </p>
                      <p className={clsx('text-xs', e.lido.erro ? 'text-atrasado' : 'text-muted-foreground')}>
                        {e.lido.erro ?? `${e.lido.linhas.length} linhas com dado · ${e.lido.vazias} vazias`}
                      </p>
                    </div>
                    {!e.lido.erro && (
                      <SeletorDaAba
                        aba={e.aba}
                        anoDeHoje={anoDeHoje}
                        onMudar={(aba) =>
                          setEscolhas((antes) => antes.map((x) => (x.arquivo === e.arquivo ? { ...x, aba } : x)))
                        }
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => setEscolhas((antes) => antes.filter((x) => x.arquivo !== e.arquivo))}
                      aria-label={`Tirar ${e.lido.rotuloDaAba}`}
                      className="grid size-11 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground md:size-9"
                    >
                      <IconeX className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* ------------------------------------------------ 2. quem é quem */}
          {nomes.length > 0 && (
            <section
              aria-labelledby="passo-nomes"
              className="mt-6 rounded-painel border border-border bg-card p-5 shadow-cartao"
            >
              <h2 id="passo-nomes" className="text-[15px] font-extrabold tracking-tight">
                2. Quem é quem
              </h2>
              <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">
                Os nomes da coluna Responsável. O lead fica com o vendedor dele; na REPESCAGEM ele volta para o
                vendedor da origem (o cupom da maternidade, o celular de quem trouxe) — é assim que o CRM guarda, e
                quem faz a repescagem se marca em Distribuição. Na lista, só quem tem a tela Comercial.
              </p>
              <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
                {nomes.map((n) => {
                  const papel = papeisEfetivos.get(n.chave)
                  const valor =
                    papel?.tipo === 'pessoa' ? `${PESSOA}${papel.pessoaId}` : papel?.tipo === 'repescagem' ? REPESCAGEM : papel ? NINGUEM : undefined
                  return (
                    <li key={n.chave} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold">{n.texto}</p>
                        <p className="text-xs text-muted-foreground">
                          {n.linhas} linhas{n.naRepescagem > 0 ? ` · ${n.naRepescagem} na repescagem` : ''}
                        </p>
                      </div>
                      <div className="w-full sm:w-72">
                        <Dropdown
                          rotulo="Escolher"
                          itens={[
                            ...quemRecebe.map((p) => ({ id: `${PESSOA}${p.id}`, rotulo: p.nome })),
                            { id: REPESCAGEM, rotulo: 'É a repescagem — fica com o vendedor da origem' },
                            { id: NINGUEM, rotulo: 'Ninguém — entra sem vendedor' },
                          ]}
                          selecionado={valor}
                          onEscolher={(i) =>
                            setPapeis((antes) => {
                              const p = new Map(antes)
                              p.set(
                                n.chave,
                                i.id === REPESCAGEM
                                  ? { tipo: 'repescagem' }
                                  : i.id === NINGUEM
                                    ? { tipo: 'ninguem' }
                                    : { tipo: 'pessoa', pessoaId: i.id.slice(PESSOA.length) },
                              )
                              return p
                            })
                          }
                          buscavel
                          larguraCheia
                          alinhamento="direita"
                          variante="campo"
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
              {importacao && importacao.vendedorPelaOrigem.size > 0 && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Pela origem:{' '}
                  {[...importacao.vendedorPelaOrigem]
                    .map(([origem, pessoa]) => `${origem || '(sem origem)'} → ${nomeDe(pessoa)}`)
                    .join(' · ')}
                </p>
              )}
              {quemRecebe.length === 0 && (
                <p className="mt-3 text-sm text-atencao-tinta">
                  Ninguém tem a tela Comercial ainda — conceda na Equipe para poder escolher os vendedores.
                </p>
              )}
            </section>
          )}

          {/* ------------------------------------------------ 3. conferir */}
          {importacao && (
            <section
              aria-labelledby="passo-conferir"
              className="mt-6 rounded-painel border border-border bg-card p-5 shadow-cartao"
            >
              <h2 id="passo-conferir" className="text-[15px] font-extrabold tracking-tight">
                3. Conferir
              </h2>

              <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                <Numero rotulo="Linhas lidas" valor={importacao.lidas} />
                <Numero rotulo="Leads (um por telefone)" valor={importacao.linhas.length} />
                <Numero rotulo="Já estão no CRM" valor={jaNoCrm} nota="ficam de fora" />
                <Numero rotulo="Entram agora" valor={novos} destaque />
              </dl>

              <div className="mt-5 grid gap-5 md:grid-cols-2">
                <div>
                  <h3 className="rotulo-sobrescrito mb-2 text-muted-foreground">Por situação</h3>
                  <ul className="space-y-1 text-sm">
                    {ORDEM_DAS_SITUACOES.filter((s) => importacao.porSituacao[s] > 0).map((s) => (
                      <li key={s} className="flex justify-between gap-3">
                        <span>{ROTULO_SITUACAO[s]}</span>
                        <span className="font-semibold tabular-nums">{importacao.porSituacao[s]}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-muted-foreground">
                    A venda e a perda da planilha entram encerradas, sem data — a planilha não diz quando foi, e elas
                    não contam como "fechados no mês".
                  </p>
                </div>
                <div>
                  <h3 className="rotulo-sobrescrito mb-2 text-muted-foreground">Por vendedor</h3>
                  {faltaNome ? (
                    <p className="text-sm text-muted-foreground">Escolha quem é cada nome para ver a divisão.</p>
                  ) : (
                  <ul className="space-y-1 text-sm">
                    {[...importacao.porVendedor]
                      .sort((a, b) => b[1] - a[1])
                      .map(([id, n]) => (
                        <li key={id ?? 'ninguem'} className="flex justify-between gap-3">
                          <span className={clsx(!id && 'text-muted-foreground')}>{nomeDe(id)}</span>
                          <span className="font-semibold tabular-nums">{n}</span>
                        </li>
                      ))}
                  </ul>
                  )}
                </div>
              </div>

              <Avisos avisos={importacao.avisos} />

              <div className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
                {(faltaNome || novos === 0) && (
                  <p className="mr-auto text-sm text-muted-foreground">
                    {faltaNome
                      ? 'Escolha quem é cada nome da coluna Responsável.'
                      : 'Todos os telefones destas abas já estão no CRM.'}
                  </p>
                )}
                <Botao
                  variante="primario"
                  disabled={faltaNome || novos === 0 || importar.isPending}
                  onClick={() => setConfirmando(true)}
                >
                  Importar {novos} {novos === 1 ? 'lead' : 'leads'}
                </Botao>
              </div>
            </section>
          )}

          {lidas.length > 0 && faltaAba && (
            <p className="mt-4 text-sm text-atencao-tinta">Diga o mês de cada aba para conferir a importação.</p>
          )}
        </>
      )}

      {/* A chave renova a lista quando nasce um lote: a frase do último gesto não fica sobrando. */}
      <Lotes
        key={lotes.data?.length ?? 0}
        lotes={lotes.data ?? []}
        carregando={lotes.isPending}
        podeMexer={podeImportar}
      />

      {confirmando && importacao && (
        <Dialogo
          titulo={`Importar ${novos} ${novos === 1 ? 'lead' : 'leads'}?`}
          rotuloConfirmar={importar.isPending ? 'Importando…' : 'Importar'}
          ocupado={importar.isPending}
          onCancelar={() => setConfirmando(false)}
          onConfirmar={confirmarImportacao}
        >
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            <li>
              Entram <span className="font-semibold">só no CRM</span>: nenhum caso é criado, e nada aparece na agenda,
              no Quadro ou no Google.
            </li>
            <li>
              A importação fica <span className="font-semibold">em teste</span>: o Fechou desses leads só marca a
              venda, sem criar caso, até a gestão liberar.
            </li>
            <li>Dá para desfazer: saem todos os leads que ninguém mexeu.</li>
          </ul>
        </Dialogo>
      )}
    </div>
  )
}

function ordemDaAba(e: Escolha): number {
  return e.aba ? e.aba.ano * 12 + e.aba.mes : Number.MAX_SAFE_INTEGER
}

function SeletorDaAba({ aba, anoDeHoje, onMudar }: { aba: Aba | null; anoDeHoje: number; onMudar: (a: Aba) => void }) {
  const anos = [anoDeHoje - 1, anoDeHoje, anoDeHoje + 1, anoDeHoje + 2]
  return (
    <div className="flex items-center gap-2">
      <div className="w-36">
        <Dropdown
          rotulo="Mês"
          itens={NOMES_DOS_MESES.map((m, i) => ({ id: String(i + 1), rotulo: m }))}
          selecionado={aba ? String(aba.mes) : undefined}
          onEscolher={(i) => onMudar({ mes: Number(i.id), ano: aba?.ano ?? anoDeHoje })}
          larguraCheia
          variante="campo"
        />
      </div>
      <div className="w-28">
        <Dropdown
          rotulo="Ano"
          itens={anos.map((a) => ({ id: String(a), rotulo: String(a) }))}
          selecionado={aba ? String(aba.ano) : undefined}
          onEscolher={(i) => onMudar({ mes: aba?.mes ?? 1, ano: Number(i.id) })}
          larguraCheia
          alinhamento="direita"
          variante="campo"
        />
      </div>
    </div>
  )
}

function Numero({ rotulo, valor, nota, destaque = false }: { rotulo: string; valor: number; nota?: string; destaque?: boolean }) {
  return (
    <div className={clsx('rounded-xl border px-3 py-2.5', destaque ? 'border-marca/40 bg-marca-suave' : 'border-border')}>
      <dt className="text-xs font-semibold text-muted-foreground">{rotulo}</dt>
      <dd className={clsx('mt-0.5 text-2xl font-extrabold tabular-nums', destaque && 'text-marca')}>{valor}</dd>
      {nota && <dd className="text-xs text-muted-foreground">{nota}</dd>}
    </div>
  )
}

/** Os avisos, agrupados por tipo — cada grupo abre a lista de onde está na planilha. */
function Avisos({ avisos }: { avisos: Aviso[] }) {
  const grupos = new Map<TipoDeAviso, Aviso[]>()
  for (const a of avisos) grupos.set(a.tipo, [...(grupos.get(a.tipo) ?? []), a])
  if (grupos.size === 0) {
    return <p className="mt-5 text-sm text-muted-foreground">Nenhum aviso: a planilha está limpa.</p>
  }
  return (
    <div className="mt-5">
      <h3 className="rotulo-sobrescrito mb-2 text-muted-foreground">Para conferir</h3>
      <ul className="space-y-2">
        {[...grupos].map(([tipo, lista]) => (
          <li key={tipo}>
            <details className="group rounded-xl border border-border">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-3 py-2">
                <span className="grid min-w-7 place-items-center rounded-md bg-muted px-1.5 text-xs font-bold tabular-nums">
                  {lista.length}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{AVISOS[tipo].titulo}</span>
                  <span className="block text-xs text-muted-foreground">{AVISOS[tipo].ajuda}</span>
                </span>
                <span className="text-xs text-muted-foreground group-open:hidden">ver</span>
              </summary>
              <ul className="max-h-60 divide-y divide-border overflow-y-auto border-t border-border text-sm">
                {lista.map((a, i) => (
                  <li key={`${a.onde}-${i}`} className="flex flex-wrap gap-x-3 px-3 py-1.5">
                    <span className="font-mono text-xs text-muted-foreground">{a.onde}</span>
                    <span className="font-medium">{a.nome}</span>
                    {a.detalhe && <span className="text-muted-foreground">{a.detalhe}</span>}
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ResultadoDaImportacao({ resumo, onFechar }: { resumo: ResumoDoLote; onFechar: () => void }) {
  return (
    <div
      role="status"
      className="mt-6 flex items-start gap-3 rounded-painel border border-concluido/40 bg-concluido/10 px-5 py-4"
    >
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-bold">
          {resumo.criados} {resumo.criados === 1 ? 'lead importado' : 'leads importados'}, em teste.
        </p>
        <p className="mt-0.5 text-muted-foreground">
          {[
            resumo.jaExistiam > 0 &&
              `${resumo.jaExistiam} já ${resumo.jaExistiam === 1 ? 'estava' : 'estavam'} no CRM e ${
                resumo.jaExistiam === 1 ? 'ficou' : 'ficaram'
              } de fora`,
            resumo.repetidos > 0 && `${resumo.repetidos} ${resumo.repetidos === 1 ? 'repetido' : 'repetidos'}`,
          ]
            .filter(Boolean)
            .join(' · ') || 'Nenhum ficou de fora.'}
        </p>
      </div>
      <button
        type="button"
        onClick={onFechar}
        aria-label="Fechar"
        className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
      >
        <IconeX className="size-4" />
      </button>
    </div>
  )
}

/** As importações feitas: em teste, liberadas ou desfeitas — e os gestos de cada uma. */
function Lotes({ lotes, carregando, podeMexer }: { lotes: Lote[]; carregando: boolean; podeMexer: boolean }) {
  const { leads, pessoas } = useCrm()
  const desfazer = useDesfazerImportacao()
  const liberar = useLiberarImportacao()
  const [gesto, setGesto] = useState<{ tipo: 'desfazer' | 'liberar'; lote: Lote } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [feito, setFeito] = useState<string | null>(null)

  const noLote = (id: string) => leads.filter((l) => l.loteId === id)
  const ocupado = desfazer.isPending || liberar.isPending

  function confirmar() {
    if (!gesto) return
    setErro(null)
    if (gesto.tipo === 'desfazer') {
      desfazer.mutate(gesto.lote.id, {
        onSuccess: (r) => {
          const saiu = r.removidos ?? 0
          const ficou = r.mantidos ?? 0
          setFeito(
            `Importação desfeita: ${saiu === 1 ? 'saiu 1 lead' : `saíram ${saiu} leads`}${
              ficou === 0
                ? ''
                : ficou === 1
                  ? ', e ficou 1 que já tinha sido mexido no CRM'
                  : `, e ficaram ${ficou} que já tinham sido mexidos no CRM`
            }.`,
          )
          setGesto(null)
        },
        onError: (e) => setErro(e instanceof Error ? e.message : String(e)),
      })
    } else {
      liberar.mutate(gesto.lote.id, {
        onSuccess: () => {
          setFeito('Importação liberada: os leads dela já podem virar caso pelo Fechou.')
          setGesto(null)
        },
        onError: (e) => setErro(e instanceof Error ? e.message : String(e)),
      })
    }
  }

  return (
    <section aria-labelledby="titulo-lotes" className="mt-8">
      <h2 id="titulo-lotes" className="text-[15px] font-extrabold tracking-tight">
        Importações feitas
      </h2>
      {feito && (
        <p role="status" className="mt-3 rounded-lg bg-concluido/10 px-3 py-2 text-sm font-semibold">
          {feito}
        </p>
      )}
      {carregando ? (
        <p className="mt-3 text-sm text-muted-foreground">Carregando…</p>
      ) : lotes.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Nenhuma ainda.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-painel border border-border bg-card shadow-cartao">
          {lotes.map((lote) => {
            const leadsDoLote = noLote(lote.id)
            const estado = lote.desfeitoEm ? 'desfeita' : lote.liberadoEm ? 'liberada' : 'em teste'
            return (
              <li key={lote.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                    {lote.abas.join(', ') || 'Planilha'}
                    <span
                      className={clsx(
                        'rounded-full px-2 py-0.5 text-[11px] font-bold',
                        estado === 'em teste' && 'bg-atencao/15 text-atencao-tinta',
                        estado === 'liberada' && 'bg-concluido/12 text-concluido-tinta',
                        estado === 'desfeita' && 'bg-muted text-muted-foreground',
                      )}
                    >
                      {estado}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {dataHoraCurta(lote.criadoEm)} · {pessoas.find((p) => p.id === lote.criadoPor)?.nome ?? 'gestão'} ·{' '}
                    {lote.resumo.criados} importados
                    {lote.desfeitoEm
                      ? ` · ${lote.resumo.removidos ?? 0} ${lote.resumo.removidos === 1 ? 'saiu' : 'saíram'}, ${
                          lote.resumo.mantidos ?? 0
                        } ${lote.resumo.mantidos === 1 ? 'ficou' : 'ficaram'}`
                      : ` · ${leadsDoLote.length} no CRM`}
                  </p>
                  {!lote.desfeitoEm && <ResumoDasSituacoes porSituacao={lote.resumo.porSituacao} />}
                </div>
                {podeMexer && !lote.desfeitoEm && (
                  <div className="flex flex-wrap gap-2">
                    {!lote.liberadoEm && (
                      <Botao variante="contorno" disabled={ocupado} onClick={() => setGesto({ tipo: 'liberar', lote })}>
                        Liberar
                      </Botao>
                    )}
                    <Botao variante="contorno" disabled={ocupado} onClick={() => setGesto({ tipo: 'desfazer', lote })}>
                      Desfazer
                    </Botao>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {gesto && (
        <Dialogo
          titulo={gesto.tipo === 'desfazer' ? 'Desfazer a importação?' : 'Liberar a importação?'}
          rotuloConfirmar={
            ocupado ? 'Um momento…' : gesto.tipo === 'desfazer' ? 'Desfazer a importação' : 'Liberar'
          }
          confirmarDestrutivo
          ocupado={ocupado}
          erro={erro}
          onCancelar={() => {
            setGesto(null)
            setErro(null)
          }}
          onConfirmar={confirmar}
        >
          {gesto.tipo === 'desfazer' ? (
            <div className="space-y-2 text-sm">
              <p>
                Saem do CRM os leads desta importação que <span className="font-semibold">ninguém mexeu</span>.
              </p>
              <p className="text-muted-foreground">
                O lead que recebeu contato, mudou de situação, de vendedor ou de dados fica — o que foi registrado
                nele é histórico e não se apaga.
              </p>
            </div>
          ) : (
            <div className="space-y-2 text-sm">
              <p>
                Os leads desta importação passam a poder <span className="font-semibold">virar caso</span>: o Fechou
                volta a criar o caso na agenda da equipe e o evento no Google.
              </p>
              <p className="text-muted-foreground">
                Faça isso quando o comercial passar a usar o CRM de verdade. Não tem volta por aqui.
              </p>
            </div>
          )}
        </Dialogo>
      )}
    </section>
  )
}

function ResumoDasSituacoes({ porSituacao }: { porSituacao: Record<string, number> }) {
  const partes = ORDEM_DAS_SITUACOES.filter((s) => (porSituacao[s] ?? 0) > 0).map(
    (s) => `${porSituacao[s]} ${ROTULO_SITUACAO[s].toLowerCase()}`,
  )
  if (partes.length === 0) return null
  return <p className="text-xs text-muted-foreground">{partes.join(' · ')}</p>
}
