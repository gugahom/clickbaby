import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { invalidarVendas, salvarVendaDoCaso } from '@/features/vendas/api/useVendaDoCaso'
import type { MudancaDaVenda } from '@/features/vendas/lib/vendas'
import type { TermoStatus } from '@/features/quadro/types'
import { buscarTudo } from '@/features/quadro/api/useQuadro'
import { agendarRecargaDoCaso, agendarRecargaDoQuadro } from '@/features/quadro/api/recarga'
import { ROTULO_ETAPA, type EtapaTipo } from '@/features/quadro/types'
import { diaDoNascimento, emBrasilia, hojeEmBrasilia, inicioDoDiaEmBrasilia, somarDias } from '../lib/datas'

/**
 * A LEITURA DO CALENDÁRIO (30/09/2026). Nada novo no banco: tudo o que ele
 * mostra já existe e já é legível sob a RLS de sempre — a previsão do parto, a
 * hora marcada de banho e fechamento, o prazo combinado do vídeo, do
 * Foto/Livro e do New Born, e os feriados.
 *
 * O PRAZO DO PACOTE SAIU (26/11/2026, pedido do gestor: "tem como tirar esse
 * negócio de prazo daqui, deixar realmente um espelho do Google?"). O "Vence o
 * prazo" de cada caso ainda não enviado entrava no dia como mais um item, e o
 * dia do Calendário passava a ter mais coisas que o dia da agenda do Google — a
 * equipe compara os dois para conferir. O prazo continua onde ele é régua: no
 * Quadro, no card e nos relatórios.
 *
 * SÓ O PERÍODO DA TELA (no máximo seis semanas), em três consultas paralelas.
 * Paginadas com `buscarTudo` e ordenação total mesmo sendo poucas linhas: é a
 * regra da seção 5 do CLAUDE.md, e um mês de muito parto não avisa antes de
 * passar de mil.
 *
 * CANCELADO NÃO APARECE: o calendário responde "o que vai acontecer", e um
 * contrato que caiu não vai. Rascunho pendente aparece, marcado — é parto de
 * verdade esperando alguém confirmar o pacote.
 */

/**
 * 'retorno' é o retorno combinado com um LEAD (24/11/2026, fase B3): ele não vem
 * daqui — quem o entrega é a Agenda do CRM (`extras` de `CalendarioPage`), e só
 * lá ele existe. Não tem caso: `casoId` vem vazio e o lead vai em `leadId`.
 * ('prazo' saiu em 26/11/2026, quando o calendário virou espelho do Google.)
 */
export type TipoDeItem = 'parto' | 'hora_marcada' | 'entrega_combinada' | 'retorno'

export interface ItemDoCalendario {
  chave: string
  tipo: TipoDeItem
  /** 'YYYY-MM-DD' em Brasília. */
  dia: string
  /** "14:30", ou nulo quando é o dia todo. */
  hora: string | null
  /** O que é: "Parto previsto", "Banho", "Prazo do vídeo". */
  titulo: string
  /** "MÃE · BEBÊ" */
  nome: string
  /** "HSC · BABY REELS", "com Sarah". */
  detalhe: string
  casoId: string
  /** O parto já nasceu; a etapa já foi concluída. */
  feito: boolean
  /** O horário (ou o dia, sem hora) já ficou para trás — ver `esmaecido`. */
  passou: boolean
  /** Prazo que passou sem envio. */
  vencido: boolean
  rascunho: boolean
  /**
   * A cor do evento do CASO no Google (colorId). Todo item de um caso usa a
   * cor dele — o banho da Ana é da cor do parto da Ana —, e o tipo se lê no
   * texto ("Banho", "Prazo do vídeo"), como no Google.
   */
  corDoGoogle: string | null
  /** Para os filtros. */
  maternidade: string | null
  pacote: string | null
  /** Quem está com a etapa; nulo no parto. */
  responsavel: string | null
  /** A etapa por trás do item (hora marcada, entrega combinada); nulo no parto. */
  etapaId: string | null
  /** O caso já foi entregue (encerrado). Cancelado nem aparece. */
  encerrado: boolean
  /**
   * O Google ainda não acompanhou o que foi feito aqui: o caso criado ainda
   * não virou evento ('enviando'), ou a edição ainda não chegou ao evento
   * ('atualizando'). O sync resolve em até um ciclo.
   */
  google: 'enviando' | 'atualizando' | null
  /** Só no 'retorno': o lead que abre ao tocar. */
  leadId?: string
}

export interface Feriado {
  data: string
  descricao: string
}

export interface Calendario {
  itens: ItemDoCalendario[]
  feriados: Feriado[]
}

const CHAVE = 'calendario'

const nomeDoCaso = (mae: string | null, bebe: string | null) => (bebe ? `${mae ?? '—'} · ${bebe}` : (mae ?? '—'))
const juntar = (...partes: (string | null | undefined)[]) => partes.filter(Boolean).join(' · ')

/**
 * As etapas com data que NÃO são o parto. O nascimento sai daqui porque o
 * próprio caso já é o item do parto — mostrá-lo duas vezes no mesmo horário
 * faria o dia parecer mais cheio do que é.
 */
const TITULO_DA_ENTREGA: Partial<Record<EtapaTipo, string>> = {
  edicao_video: 'Prazo do vídeo',
  album: 'Prazo do Foto/Livro',
  click_home: 'Ensaio New Born',
}

async function lerCalendario(inicio: string, fim: string): Promise<Calendario> {
  const de = inicioDoDiaEmBrasilia(inicio)
  const ate = inicioDoDiaEmBrasilia(somarDias(fim, 1))
  const agora = Date.now()

  const colunasDoCaso =
    'id, mae_nome, bebe_nome, dia, previsao_em, maternidade_sigla, pacote_nome, status_operacional, eh_rascunho, eh_terminal, nascimento_concluido_em, liberado_para_entrega_em, na_uti, cor_calendar, previsao_sem_hora'

  const [partos, etapas, feriados, naFila] = await Promise.all([
    buscarTudo((a, b) =>
      supabase
        .from('quadro_casos')
        .select(colunasDoCaso, { count: 'exact' })
        .gte('dia', inicio)
        .lte('dia', fim)
        .neq('status_operacional', 'cancelado')
        .order('dia')
        .order('id')
        .range(a, b),
    ),
    buscarTudo((a, b) =>
      supabase
        .from('caso_etapas')
        .select(
          'id, caso_id, tipo, trilha, status, previsao_em, caso:casos!caso_etapas_caso_id_fkey(mae_nome, bebe_nome, status_operacional, cor_calendar, maternidade:maternidades(sigla), pacote:pacotes(nome)), responsavel:pessoas!caso_etapas_responsavel_id_fkey(nome)',
          { count: 'exact' },
        )
        .gte('previsao_em', de)
        .lt('previsao_em', ate)
        .neq('status', 'dispensada')
        .neq('tipo', 'nascimento')
        .order('previsao_em')
        .order('id')
        .range(a, b),
    ),
    supabase.from('feriados').select('data, descricao').gte('data', inicio).lte('data', fim).order('data'),
    // O que o Google ainda não acompanhou — poucos casos, só os que alguém
    // acabou de criar ou mudar. Sem período: a marca é do caso, não do dia.
    supabase.from('casos').select('id, google_pendente, google_desatualizado').or('google_pendente.eq.true,google_desatualizado.eq.true'),
  ])
  if (feriados.error) throw new Error(feriados.error.message)
  if (naFila.error) throw new Error(naFila.error.message)
  const noGoogle = new Map(
    (naFila.data ?? []).map((c) => [c.id, c.google_pendente ? ('enviando' as const) : ('atualizando' as const)]),
  )

  const itens: ItemDoCalendario[] = []

  for (const c of partos) {
    if (!c.id || !c.dia) continue
    const quando = c.previsao_em ? emBrasilia(c.previsao_em) : null
    itens.push({
      chave: `parto:${c.id}`,
      tipo: 'parto',
      // A previsão pode cair noutro dia que o `dia` do bloco (parto previsto
      // para 00h30 de um caso aberto na véspera); vale o dia do bloco, que é
      // onde o Quadro o mostra.
      dia: c.dia,
      // Hora a definir é "dia todo" no calendário, como no Google.
      hora: quando && quando.dia === c.dia && !c.previsao_sem_hora ? quando.hora : null,
      titulo: c.eh_rascunho ? 'Parto · rascunho' : c.nascimento_concluido_em ? 'Nasceu' : 'Parto previsto',
      nome: nomeDoCaso(c.mae_nome, c.bebe_nome),
      detalhe: juntar(c.maternidade_sigla, c.pacote_nome, c.na_uti ? 'UTI' : null),
      casoId: c.id,
      feito: c.nascimento_concluido_em !== null,
      vencido: false,
      rascunho: c.eh_rascunho === true,
      corDoGoogle: c.cor_calendar,
      maternidade: c.maternidade_sigla,
      pacote: c.pacote_nome,
      responsavel: null,
      etapaId: null,
      encerrado: c.status_operacional === 'encerrado',
      google: noGoogle.get(c.id) ?? null,
      passou: false,
    })
  }

  for (const e of etapas) {
    if (!e.previsao_em || e.caso?.status_operacional === 'cancelado') continue
    const quando = emBrasilia(e.previsao_em)
    const campo = e.trilha !== 'edicao'
    itens.push({
      chave: `etapa:${e.id}`,
      tipo: campo ? 'hora_marcada' : 'entrega_combinada',
      dia: quando.dia,
      hora: quando.hora,
      titulo: TITULO_DA_ENTREGA[e.tipo] ?? (campo ? ROTULO_ETAPA[e.tipo] : `Prazo: ${ROTULO_ETAPA[e.tipo]}`),
      nome: nomeDoCaso(e.caso?.mae_nome ?? null, e.caso?.bebe_nome ?? null),
      detalhe: e.responsavel?.nome ? `com ${e.responsavel.nome}` : 'sem responsável',
      casoId: e.caso_id,
      feito: e.status === 'concluida',
      vencido: false,
      rascunho: false,
      corDoGoogle: e.caso?.cor_calendar ?? null,
      maternidade: e.caso?.maternidade?.sigla ?? null,
      pacote: e.caso?.pacote?.nome ?? null,
      responsavel: e.responsavel?.nome ?? null,
      etapaId: e.id,
      encerrado: e.caso?.status_operacional === 'encerrado',
      google: null,
      passou: false,
    })
  }

  // O QUE JÁ PASSOU, em relação a AGORA em Brasília. Calculado na leitura, que
  // se refaz a cada 2 minutos — precisão mais que suficiente para esmaecer.
  const agoraEmBrasilia = emBrasilia(new Date(agora).toISOString())
  const marcoDeAgora = `${agoraEmBrasilia.dia} ${agoraEmBrasilia.hora}`
  for (const item of itens) item.passou = `${item.dia} ${item.hora ?? '23:59'}` < marcoDeAgora

  // Dentro do dia: o que tem hora, pela hora; o dia todo por último.
  itens.sort((a, b) => (a.dia + (a.hora ?? '99')).localeCompare(b.dia + (b.hora ?? '99')))

  return { itens, feriados: feriados.data ?? [] }
}

export function useCalendario(inicio: string, fim: string) {
  return useQuery({
    queryKey: [CHAVE, inicio, fim],
    placeholderData: keepPreviousData,
    // O calendário não tem Realtime próprio: o que muda nele muda no Quadro,
    // que é onde as pessoas trabalham. Um minuto de validade é o suficiente
    // para quem planeja a semana.
    staleTime: 60_000,
    refetchInterval: 2 * 60_000,
    queryFn: () => lerCalendario(inicio, fim),
  })
}

/**
 * FERIADO É CADASTRO, não transição de estado: a tabela já tinha a policy
 * `feriados_escrita_adm` (20260827135656) e o GRANT dos quatro verbos. O que
 * muda com ele é o PRAZO dos pacotes em dias úteis (MASTER e MASTER + ÁLBUM),
 * que `quadro_casos` recalcula na leitura — por isso o Quadro recarrega junto.
 */
export function useMarcarFeriado() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ data, descricao }: Feriado) => {
      const { error } = await supabase.from('feriados').insert({ data, descricao: descricao.trim() })
      if (error) throw new Error(error.code === '23505' ? 'Este dia já é feriado.' : error.message)
    },
    onSuccess: () => {
      agendarRecargaDoQuadro(queryClient)
      return queryClient.invalidateQueries({ queryKey: [CHAVE] })
    },
  })
}

export function useTirarFeriado() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (data: string) => {
      const { error } = await supabase.from('feriados').delete().eq('data', data)
      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      agendarRecargaDoQuadro(queryClient)
      return queryClient.invalidateQueries({ queryKey: [CHAVE] })
    },
  })
}

/**
 * CRIAR CASO PELO CALENDÁRIO (`criar_caso`, migration 20260930092734). O caso
 * nasce com as etapas do pacote e PENDENTE de ir ao Google: o sync escreve o
 * evento no ciclo seguinte (até ~25 segundos). A previsão vai com o fuso de
 * Brasília explícito — sem ele, o navegador de quem cria decidiria o horário.
 */
export interface NovoCaso {
  maeNome: string
  bebeNome: string
  pacoteId: string
  maternidadeId: string
  /**
   * 'YYYY-MM-DD' — o dia do caso, que É a DPP, a data provável do parto
   * (14/10/2026, o gestor explicando: "o dia, para nós, é a data provável do parto").
   */
  dia: string
  /**
   * 'HH:MM' do INTERNAMENTO previsto (a hora em que a equipe precisa estar lá),
   * ou vazio = hora a definir (o evento no Google é de dia inteiro).
   */
  hora: string
  /**
   * 'HH:MM' do NASCIMENTO previsto — no EVENTO, do TÉRMINO (22/10/2026); vazio = sem
   * hora. Grava em `casos.cesarea_em`,
   * a coluna que nasceu como "hora da cesárea" (30/09/2026) — é a mesma
   * pergunta, e os casos antigos já têm a hora ali. O dia é o da DPP, ou o
   * seguinte quando ela vem antes do internamento (`diaDoNascimento`).
   */
  nascimento: string
  observacao: string
  clickHome: boolean
  fotolivro: boolean
  /**
   * O TERMO DE IMAGEM, já no cadastro da agenda (30/09/2026, pedido do
   * gestor). Nulo = ninguém respondeu ainda. Vai por `registrar_termo`, a
   * mesma RPC da confirmação de entrega, DEPOIS de salvar o caso: termo e
   * cadastro são fatos independentes (a mesma razão de serem duas chamadas na
   * confirmação), e a RPC nova de caso não precisa de mais um argumento.
   */
  termo: TermoStatus | null
  /**
   * O VALOR VENDIDO E O CONTRATO (14/10/2026, pedido do gestor). Ausente para
   * quem não pode ver a venda. Grava DEPOIS do caso, como o termo.
   */
  venda?: MudancaDaVenda | undefined
  /**
   * O LINK DA AUTORIZAÇÃO DA MATERNIDADE (10/12/2026, pedido do gestor), só nas
   * maternidades com `pede_autorizacao` (a HNSG). Ausente = não mexe; nulo =
   * tira. Grava DEPOIS do caso, como o termo e o contrato. Credencial: nunca
   * para log.
   */
  autorizacao?: string | null | undefined
}

/** Grava a autorização da maternidade quando o formulário a mudou. */
async function salvarAutorizacao(casoId: string, autorizacao: string | null | undefined) {
  if (autorizacao === undefined) return
  const { error } = await supabase.rpc('definir_autorizacao_da_maternidade', {
    p_caso_id: casoId,
    p_url: autorizacao ?? '',
  })
  if (error) throw new Error(`O caso foi salvo, mas a autorização da maternidade não: ${error.message}`)
}

/**
 * O link da autorização da maternidade de um caso, ou nulo. A RLS só devolve
 * para atendimento, adm e as telas Comercial e Calendário — quem abre o
 * formulário do caso.
 */
export function useAutorizacaoDaMaternidade(casoId: string | null, habilitado = true) {
  return useQuery({
    queryKey: [CHAVE, 'autorizacao', casoId],
    enabled: habilitado && casoId !== null,
    staleTime: 0,
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase
        .from('autorizacoes_da_maternidade')
        .select('url')
        .eq('caso_id', casoId ?? '')
        .maybeSingle()
      if (error) throw new Error(error.message)
      return data?.url ?? null
    },
  })
}

/** Registra o termo quando ele mudou. Só atendimento e adm — como quem cria. */
async function registrarTermoSeMudou(casoId: string, termo: TermoStatus | null, antes: TermoStatus | null) {
  if (termo === null || termo === antes) return
  const { error } = await supabase.rpc('registrar_termo', { p_caso_id: casoId, p_termo: termo })
  if (error) throw new Error(`O caso foi salvo, mas o termo não: ${error.message}`)
}

/** A previsão que vai para o banco: com hora, o instante; sem, o dia. */
const previsao = (dia: string, hora: string) => `${dia}T${hora || '00:00'}:00-03:00`

/** Nascimento previsto, observações e Foto/Livro — os campos de 30/09/2026. */
// Vazio vai OMITIDO: o padrão da RPC é nulo, e nulo é o que limpa o campo na
// edição (o parâmetro não aceita `null` explícito nos tipos gerados). `p_dpp`
// (14/10/2026) não vai mais: a DPP é o próprio dia do caso.
const camposNovos = (n: NovoCaso) => ({
  ...(n.nascimento
    ? { p_cesarea_em: `${diaDoNascimento(n.dia, n.hora, n.nascimento)}T${n.nascimento}:00-03:00` }
    : {}),
  ...(n.observacao.trim() ? { p_observacao: n.observacao.trim() } : {}),
  p_fotolivro: n.fotolivro,
})

export function useCriarCaso() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (n: NovoCaso): Promise<string> => {
      const { data, error } = await supabase.rpc('criar_caso', {
        p_mae_nome: n.maeNome,
        p_bebe_nome: n.bebeNome,
        p_pacote_id: n.pacoteId,
        p_maternidade_id: n.maternidadeId,
        p_previsao_em: previsao(n.dia, n.hora),
        p_click_home: n.clickHome,
        p_sem_hora: n.hora === '',
        ...camposNovos(n),
      })
      if (error) throw new Error(error.message)
      await registrarTermoSeMudou(data, n.termo, null)
      await salvarAutorizacao(data, n.autorizacao)
      if (n.venda) await salvarVendaDoCaso(data, n.venda)
      return data
    },
    onSettled: () => {
      void invalidarVendas(queryClient)
      agendarRecargaDoQuadro(queryClient)
      return queryClient.invalidateQueries({ queryKey: [CHAVE] })
    },
  })
}

/**
 * FECHAR O LEAD CRIA O CASO (24/11/2026, fase B do CRM, `fechar_lead`). O MESMO
 * caso de `useCriarCaso`, montado do mesmo jeito (`previsao`, `camposNovos`), mas
 * numa transação só com a venda, o contrato e o lead — por isso a venda vai
 * DENTRO da chamada, e não depois como no Calendário. A linha do pacote é
 * obrigatória: o banco recusa sem ela. O contrato é opcional desde 30/12/2026.
 * Só o termo vem depois, como em toda criação de caso.
 */
export interface FechamentoDoLead extends Omit<NovoCaso, 'venda'> {
  leadId: string
  venda: MudancaDaVenda
}

export function useFecharLead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (n: FechamentoDoLead): Promise<string> => {
      const { data, error } = await supabase.rpc('fechar_lead', {
        p_lead_id: n.leadId,
        p_mae_nome: n.maeNome,
        p_bebe_nome: n.bebeNome,
        p_pacote_id: n.pacoteId,
        p_maternidade_id: n.maternidadeId,
        p_previsao_em: previsao(n.dia, n.hora),
        p_vendas: n.venda.novas.map((v) => ({
          item: v.item,
          valor: v.valor,
          descricao: v.descricao,
          // A condição do cartão: as duas juntas, ou nenhuma.
          parcelas: v.valorParcela !== null ? v.parcelas : null,
          valor_parcela: v.valorParcela,
          // Quem vendeu: a gestão pode fechar no nome do vendedor (16/12/2026).
          vendido_por: n.venda.vendidoPor ?? null,
        })),
        p_contrato: n.venda.contrato ?? '',
        p_click_home: n.clickHome,
        p_sem_hora: n.hora === '',
        ...camposNovos(n),
      })
      if (error) throw new Error(error.message)
      await registrarTermoSeMudou(data, n.termo, null)
      // O fechamento da HNSG também pede a autorização: o caso nasce aqui.
      await salvarAutorizacao(data, n.autorizacao)
      return data
    },
    onSettled: () => {
      void invalidarVendas(queryClient)
      void queryClient.invalidateQueries({ queryKey: ['comercial'] })
      agendarRecargaDoQuadro(queryClient)
      return queryClient.invalidateQueries({ queryKey: [CHAVE] })
    },
  })
}

/**
 * O CASO COMO ELE ESTÁ NO BANCO, para o formulário de edição — o item do
 * calendário só traz o que a tela mostra (a sigla, o nome do pacote), e editar
 * precisa dos ids e da previsão exata.
 */
export interface CasoEditavel {
  id: string
  maeNome: string
  bebeNome: string | null
  pacoteId: string | null
  maternidadeId: string | null
  previsaoEm: string | null
  semHora: boolean
  /** O nascimento previsto (a coluna `cesarea_em`). */
  cesareaEm: string | null
  observacao: string | null
  /**
   * O New Born está no caso: pela marca (o "+ NEW BORN" do título) ou pela etapa
   * aberta, que também nasce da venda no modo comercial do relatório.
   */
  clickHome: boolean
  /** O caso tem o Foto/Livro (do pacote ou vendido à parte), sem contar o dispensado. */
  temFotolivro: boolean
  /**
   * O que foi vendido junto com o pacote e ainda vale (26/10/2026): New Born e
   * Foto/Livro com a etapa não dispensada. O detalhe do parto os mostra ao lado
   * do pacote, porque a equipe manda aquele quadro num print para a família.
   */
  adicionais: string[]
  /** Criado pelo calendário do sistema: a descrição do evento no Google é nossa. */
  criadoPeloSistema: boolean
  /** Já tem evento no Google (a mudança vai para lá). */
  noGoogle: boolean
  termo: TermoStatus | null
}

/**
 * New Born e Foto/Livro — o título do Google só leva o New Born.
 * Etapa dispensada não conta ("este caso não tem Click Home"), e o Foto/Livro
 * que já é do pacote (MASTER + ÁLBUM) não se repete ao lado dele.
 */
function adicionaisDoCaso(etapas: { tipo: string; status: string }[], pacote: string | null): string[] {
  const vale = (tipo: string) => etapas.some((e) => e.tipo === tipo && e.status !== 'dispensada')
  return [
    vale('click_home') && 'NEW BORN',
    vale('album') && !/ÁLBUM|ALBUM/i.test(pacote ?? '') && 'FOTO/LIVRO',
  ].filter((a): a is string => typeof a === 'string')
}

export function useCasoEditavel(casoId: string | null) {
  return useQuery({
    queryKey: [CHAVE, 'caso', casoId],
    enabled: casoId !== null,
    staleTime: 0,
    queryFn: async (): Promise<CasoEditavel> => {
      const { data, error } = await supabase
        .from('casos')
        .select(
          'id, mae_nome, bebe_nome, pacote_id, maternidade_id, previsao_em, previsao_sem_hora, cesarea_em, observacao_calendar, criado_por, click_home, google_calendar_event_id, google_pendente, termo_status, etapas:caso_etapas!caso_etapas_caso_id_fkey(tipo, status), pacote:pacotes(nome)',
        )
        .eq('id', casoId ?? '')
        .single()
      if (error) throw new Error(error.message)
      return {
        id: data.id,
        maeNome: data.mae_nome,
        bebeNome: data.bebe_nome,
        pacoteId: data.pacote_id,
        maternidadeId: data.maternidade_id,
        previsaoEm: data.previsao_em,
        semHora: data.previsao_sem_hora,
        cesareaEm: data.cesarea_em,
        observacao: data.observacao_calendar,
        clickHome: data.click_home || data.etapas.some((e) => e.tipo === 'click_home' && e.status !== 'dispensada'),
        temFotolivro: data.etapas.some((e) => e.tipo === 'album' && e.status !== 'dispensada'),
        adicionais: adicionaisDoCaso(data.etapas, data.pacote?.nome ?? null),
        criadoPeloSistema: data.criado_por !== null,
        noGoogle: data.google_calendar_event_id !== null || data.google_pendente,
        termo: data.termo_status,
      }
    },
  })
}

/**
 * EDITAR PELO CALENDÁRIO (`editar_caso`, migration 20260930164416). O caso
 * muda na hora; o evento do Google acompanha no ciclo seguinte do sync — e até
 * lá o sync não relê aquele evento, para o título velho não voltar por cima.
 */
export function useEditarCasoDoCalendario() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (e: NovoCaso & { casoId: string; termoAntes: TermoStatus | null }): Promise<void> => {
      const { error } = await supabase.rpc('editar_caso', {
        p_caso_id: e.casoId,
        p_mae_nome: e.maeNome,
        p_bebe_nome: e.bebeNome,
        p_pacote_id: e.pacoteId,
        p_maternidade_id: e.maternidadeId,
        p_previsao_em: previsao(e.dia, e.hora),
        p_click_home: e.clickHome,
        p_sem_hora: e.hora === '',
        ...camposNovos(e),
      })
      if (error) throw new Error(error.message)
      await registrarTermoSeMudou(e.casoId, e.termo, e.termoAntes)
      await salvarAutorizacao(e.casoId, e.autorizacao)
      if (e.venda) await salvarVendaDoCaso(e.casoId, e.venda)
    },
    onSettled: (_r, _e, { casoId }) => {
      void invalidarVendas(queryClient)
      agendarRecargaDoCaso(queryClient, casoId)
      return queryClient.invalidateQueries({ queryKey: [CHAVE] })
    },
  })
}

/** O calendário relê junto com o Quadro depois de uma ação feita por ele. */
export function useRecarregarCalendario() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: [CHAVE] })
}

/**
 * O CASO APARECE NO QUADRO? (30/09/2026, pedido do gestor: "o abrir caso no
 * Quadro não existe para todos os casos"). O Quadro mostra até AMANHÃ, e do
 * passado só os dias que ainda têm caso aberto (`arquivado`). Um parto de
 * dezembro, ou um caso entregue há um mês, não tem para onde o botão levar.
 */
export function useNoQuadro(casoId: string) {
  return useQuery({
    queryKey: [CHAVE, 'no-quadro', casoId],
    // Sem validade: é uma consulta de uma linha, feita ao abrir o detalhe, e
    // o dia do caso pode ter mudado pelo sync desde a última vez.
    staleTime: 0,
    queryFn: async (): Promise<boolean> => {
      const { data, error } = await supabase.from('quadro_casos').select('dia, arquivado').eq('id', casoId).maybeSingle()
      if (error) throw new Error(error.message)
      if (!data || data.arquivado) return false
      return data.dia === null || data.dia <= somarDias(hojeEmBrasilia(), 1)
    },
  })
}
