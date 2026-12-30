import type { Database } from '@/types/database'
import { FUSO } from '@/lib/formato'

/**
 * OS LEADS DO COMERCIAL — o que a tela calcula em cima da view
 * `leads_do_comercial` (18/11/2026, fase A; o desenho está em
 * docs/painel-comercial.md).
 *
 * O PRAZO, A PRIORIDADE E A FASE VÊM PRONTOS DO BANCO (prazo = DPP − 10, a
 * legenda da planilha). Aqui mora só o que é da TELA: os rótulos, a fila do
 * "Hoje" e o link do WhatsApp.
 */

type Enums = Database['public']['Enums']
export type OrigemLead = Enums['origem_lead']
export type SituacaoLead = Enums['situacao_lead']
export type MotivoPerda = Enums['motivo_perda_lead']
export type CanalContato = Enums['canal_contato_lead']
export type ResultadoContato = Enums['resultado_contato_lead']

export type Prioridade = 'normal' | 'acompanhar' | 'atencao' | 'urgente' | 'repescagem'
/**
 * A LINHA DO TEMPO DO LEAD (30/12/2026, o gestor: "ele tem um início, um meio e um
 * fim"). VENDA até o dia da DPP, com o vendedor da maternidade; REPESCAGEM nos 10
 * dias seguintes, só com quem a faz; HISTÓRICO depois, fora da lista de todos.
 * Quem calcula é o banco (`fase_de_hoje_do_lead`): corrigir a DPP o traz de volta.
 */
export type FaseDoLead = 'venda' | 'repescagem' | 'historico'

export interface Lead {
  id: string
  maeNome: string
  bebeNome: string | null
  telefone: string
  dpp: string | null
  maternidadeId: string | null
  maternidadeSigla: string | null
  maternidadeNome: string | null
  origem: OrigemLead
  origemDetalhe: string | null
  situacao: SituacaoLead
  motivoPerda: MotivoPerda | null
  motivoPerdaTexto: string | null
  vendedorId: string | null
  vendedorNome: string | null
  proximoRetornoEm: string | null
  casoId: string | null
  interesseNewBorn: boolean
  observacao: string | null
  encerradoEm: string | null
  criadoEm: string
  prazoVenda: string | null
  diasParaPrazo: number | null
  /** Nula no lead encerrado. */
  fase: FaseDoLead | null
  prioridade: Prioridade | null
  totalContatos: number
  contatosNaRepescagem: number
  ultimoContatoEm: string | null
  primeiroContatoEm: string | null
  /** A importação da planilha de que o lead veio (01/12/2026); nulo no lead criado no CRM. */
  loteId: string | null
  /** O lote ainda está em teste: o lead não vira caso nem se liga a um. */
  loteEmTeste: boolean
  /** Encerrado pela planilha — fechou ou perdeu, sem data (a planilha não diz quando). */
  encerradoNaPlanilha: boolean
  /**
   * O LEMBRETE RECORRENTE (01/12/2026, pedido do gestor): o último toque mais 10
   * dias, só na fase de venda e sem retorno marcado — calculado na view. Nulo
   * quando não se aplica.
   */
  proximoLembreteEm: string | null
  lembreteVencido: boolean
  /** Quantos dias de repescagem ainda faltam; negativo depois dela. */
  diasParaSair: number | null
  /** Fechou ou se perdeu depois da DPP: é da repescagem, e não do vendedor. */
  encerradoNaRepescagem: boolean
  /**
   * COM QUEM O LEAD ESTÁ, que não é sempre o `vendedorId`: passada a DPP, é quem
   * faz a repescagem (`comDono`). Vazio = com ninguém.
   */
  donos: string[]
  donoNome: string | null
  /** Quem está com ele é a repescagem, e não o vendedor (`comDono`). */
  comRepescagem: boolean
}

export const ROTULO_ORIGEM: Record<OrigemLead, string> = {
  cupom: 'Cupom',
  vendedor: 'Celular do vendedor',
  anuncio: 'Anúncio',
  instagram: 'Instagram',
  indicacao: 'Indicação',
  monte_seu_pacote: 'Monte seu pacote',
  outro: 'Outro',
}

export const ROTULO_SITUACAO: Record<SituacaoLead, string> = {
  novo: 'Novo',
  em_contato: 'Em contato',
  negociando: 'Negociando',
  ganho: 'Fechou',
  perdido: 'Perdido',
}

export const ROTULO_MOTIVO_PERDA: Record<MotivoPerda, string> = {
  nao_quis: 'Não quis',
  ja_nasceu: 'Já nasceu',
  sem_whatsapp: 'Sem WhatsApp',
  sem_resposta: 'Nunca respondeu',
  outro: 'Outro',
}

export const ROTULO_CANAL: Record<CanalContato, string> = {
  whatsapp: 'WhatsApp',
  ligacao: 'Ligação',
  presencial: 'Presencial',
  outro: 'Outro',
}

export const ROTULO_RESULTADO: Record<ResultadoContato, string> = {
  sem_resposta: 'Sem resposta',
  respondeu: 'Respondeu',
  pediu_retorno: 'Pediu retorno',
  mandou_proposta: 'Mandou proposta',
  outro: 'Outro',
}

/** A legenda da planilha do comercial, com a contagem de dias até o prazo. */
export const ROTULO_PRIORIDADE: Record<Prioridade, string> = {
  normal: 'Normal',
  acompanhar: 'Acompanhar',
  atencao: 'Atenção',
  urgente: 'Urgente',
  repescagem: 'Repescagem',
}

export const DESCRICAO_PRIORIDADE: Record<Prioridade, string> = {
  normal: 'Mais de 10 dias até o prazo',
  acompanhar: '6 a 10 dias até o prazo',
  atencao: '3 a 5 dias até o prazo',
  urgente: 'Até 2 dias para o prazo, ou o prazo já passou',
  repescagem: 'A DPP passou sem fechar',
}

/** A ordem da legenda: do mais apertado ao mais folgado. */
export const ORDEM_PRIORIDADE: Prioridade[] = ['urgente', 'atencao', 'acompanhar', 'normal', 'repescagem']

export function estaAberto(lead: Lead): boolean {
  return lead.situacao !== 'ganho' && lead.situacao !== 'perdido'
}

/**
 * O CONTATO FOI NA PLANILHA (01/12/2026): o lead veio da importação já tocado,
 * e nenhum contato foi registrado no CRM. A contagem diz zero porque a planilha
 * não tem a hora de cada contato — e contato é carimbado pelo servidor —, mas
 * "nenhum contato" seria mentira: a família já ouviu da empresa.
 */
export function contatoSoNaPlanilha(lead: Lead): boolean {
  return lead.totalContatos === 0 && lead.loteId !== null && lead.situacao !== 'novo'
}

// ---------------------------------------------------------------------------
// Datas — sempre no fuso da operação, nunca no do aparelho.
// ---------------------------------------------------------------------------

const DIA_EM_MS = 86_400_000

/** O dia ('YYYY-MM-DD') de um instante, em Brasília. */
export function diaDoInstante(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(new Date(iso))
}

function emMs(dia: string): number {
  const [a, m, d] = dia.split('-').map(Number)
  return Date.UTC(a ?? 1970, (m ?? 1) - 1, d ?? 1)
}

export function somarDias(dia: string, dias: number): string {
  return new Date(emMs(dia) + dias * DIA_EM_MS).toISOString().slice(0, 10)
}

export function diasEntre(de: string, ate: string): number {
  return Math.round((emMs(ate) - emMs(de)) / DIA_EM_MS)
}

/**
 * O retorno se agenda por DIA, às 9h de Brasília. Brasília não tem horário de
 * verão desde 2019 — o mesmo -03:00 fixo do Calendário (`lib/datas.ts`).
 */
export function retornoNoDia(dia: string, hora = '09:00'): string {
  return `${dia}T${hora}:00-03:00`
}

const dataCurtaFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit' })
const dataHoraFmt = new Intl.DateTimeFormat('pt-BR', {
  timeZone: FUSO,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

/** '27/08' de um 'YYYY-MM-DD'. */
export function diaCurto(dia: string): string {
  const [, m, d] = dia.split('-')
  return `${d}/${m}`
}

export function dataHoraCurta(iso: string): string {
  return dataHoraFmt.format(new Date(iso))
}

export function dataCurtaDoInstante(iso: string): string {
  return dataCurtaFmt.format(new Date(iso))
}

/** "hoje", "ontem", "há 3 dias" — a distância de um contato. */
export function haQuantoTempo(iso: string, hoje: string): string {
  const dias = diasEntre(diaDoInstante(iso), hoje)
  if (dias <= 0) return 'hoje'
  if (dias === 1) return 'ontem'
  return `há ${dias} dias`
}

/** "em 10 dias", "hoje", "há 5 dias" — a distância da data provável do parto. */
export function distanciaDaDpp(dpp: string, hoje: string): string {
  const d = diasEntre(hoje, dpp)
  if (d === 0) return 'hoje'
  if (d === 1) return 'amanhã'
  if (d > 1) return `em ${d} dias`
  return d === -1 ? 'ontem' : `há ${-d} dias`
}

/**
 * O que corre para este lead, em palavras: na venda, o prazo ("prazo em 4 dias",
 * "prazo passou há 2 dias"); na repescagem, quanto falta para ele sair da lista.
 */
export function textoDoPrazo(lead: Lead): string | null {
  if (lead.fase === 'repescagem') {
    const saida = textoDaSaida(lead)
    return saida ? `na repescagem, ${saida}` : 'na repescagem'
  }
  if (lead.fase === 'historico') return 'fora da lista'
  if (lead.diasParaPrazo === null) return null
  const d = lead.diasParaPrazo
  if (d === 0) return 'prazo hoje'
  if (d === 1) return 'prazo amanhã'
  if (d > 1) return `prazo em ${d} dias`
  if (d === -1) return 'prazo passou ontem'
  return `prazo passou há ${-d} dias`
}

// ---------------------------------------------------------------------------
// O FIM DA LINHA DO TEMPO
// ---------------------------------------------------------------------------

/**
 * Quantos dias depois da DPP o lead fica na repescagem — espelho de
 * `dias_de_repescagem()`, aqui só para os TEXTOS: a conta é do banco. Eram 15
 * dias (17/12/2026), e o gestor fechou em 10 (30/12/2026).
 */
export const DIAS_DE_REPESCAGEM = 10

/**
 * SAIU DA LISTA DE TODOS: a repescagem acabou sem fechar. Nada encerra o lead
 * sozinho — ele só espera em Leads → Histórico, à mão de quem faz a repescagem
 * e da gestão.
 */
export function noHistorico(lead: Lead): boolean {
  return lead.fase === 'historico'
}

/** Quanto falta para o lead sair da repescagem — e, com ela, da lista. */
export function textoDaSaida(lead: Lead): string | null {
  if (lead.fase !== 'repescagem' || lead.diasParaSair === null) return null
  // Passou dos 10 dias e continua: foi a família que pediu para ligar depois.
  if (lead.diasParaSair < 0) return 'até o retorno'
  if (lead.diasParaSair === 0) return 'último dia'
  return lead.diasParaSair === 1 ? 'mais 1 dia' : `mais ${lead.diasParaSair} dias`
}

/** Aberto e ainda sendo trabalhado — o que entra nas listas do dia a dia. */
export function emTrabalho(lead: Lead): boolean {
  return estaAberto(lead) && !noHistorico(lead)
}

/**
 * O LEAD QUE NÃO ANDA (30/12/2026, o gestor: "tem muitos leads que ficam meio à
 * toa"). Sem DPP ele não tem prazo, nem repescagem, nem fim; sem ninguém com
 * ele, não aparece na lista de vendedor nenhum. Os dois se resolvem completando
 * a ficha.
 */
export function incompleto(lead: Lead): boolean {
  return emTrabalho(lead) && (lead.dpp === null || lead.donos.length === 0)
}

// ---------------------------------------------------------------------------
// A FILA DO "HOJE"
// ---------------------------------------------------------------------------

/**
 * TODO LEAD ABERTO TEM UM PRÓXIMO PASSO, e o "Hoje" é a lista dos que pedem
 * um gesto agora. Um retorno agendado para depois tira o lead da fila até o
 * dia dele — é isso que deixa a lista curta o bastante para ser trabalhada.
 *
 * A ordem dos grupos é a de quem cobra: primeiro o que foi PROMETIDO e
 * atrasou, depois o que foi prometido para hoje, depois quem nunca ouviu da
 * empresa, a repescagem, e por último quem ficou sem próximo passo — o lead
 * que alguém tocou e largou, que é o que a planilha deixava sumir.
 */
export type GrupoDoHoje = 'atrasado' | 'hoje' | 'novo' | 'recorrente' | 'repescagem' | 'sem_passo'

export const GRUPOS_DO_HOJE: { id: GrupoDoHoje; titulo: string; ajuda: string }[] = [
  { id: 'atrasado', titulo: 'Retorno atrasado', ajuda: 'O retorno combinado já passou.' },
  { id: 'hoje', titulo: 'Retorno para hoje', ajuda: 'Combinado para hoje.' },
  { id: 'novo', titulo: 'Novos', ajuda: 'Ainda ninguém falou com a família.' },
  { id: 'recorrente', titulo: 'Recorrentes', ajuda: 'Dez dias sem contato — mande uma mensagem para a família.' },
  { id: 'repescagem', titulo: 'Repescagem', ajuda: 'A DPP passou e a repescagem ainda não chamou.' },
  { id: 'sem_passo', titulo: 'Sem próximo passo', ajuda: 'Já houve contato, mas nenhum retorno está marcado.' },
]

export function grupoDoHoje(lead: Lead, hoje: string): GrupoDoHoje | null {
  if (!emTrabalho(lead)) return null
  if (lead.proximoRetornoEm) {
    const dia = diaDoInstante(lead.proximoRetornoEm)
    if (dia < hoje) return 'atrasado'
    if (dia === hoje) return 'hoje'
    return null
  }
  if (lead.fase === 'repescagem' && lead.contatosNaRepescagem === 0) return 'repescagem'
  // "Novo" é a SITUAÇÃO, e não a contagem de contatos (01/12/2026): o lead que
  // veio da planilha já em contato não tem contato registrado AQUI — a planilha
  // não diz quando foi —, e chamá-lo de novo mandaria falar de novo com quem já
  // ouviu da empresa. No lead criado no CRM as duas coisas coincidem.
  if (lead.situacao === 'novo') return 'novo'
  // O LEMBRETE DE 10 DIAS é o próximo passo de quem já ouviu da empresa e não
  // tem retorno marcado (01/12/2026): vencido, o lead volta à fila; ainda não,
  // ele sai dela até o dia do lembrete — a fila fica com o que pede gesto HOJE.
  if (lead.lembreteVencido) return 'recorrente'
  if (lead.proximoLembreteEm) return null
  return 'sem_passo'
}

/** Tem retorno prometido para hoje ou antes: vem no alto da fila, de qualquer mês. */
export function ehCombinado(lead: Lead, hoje: string): boolean {
  const g = grupoDoHoje(lead, hoje)
  return g === 'atrasado' || g === 'hoje'
}

/** O resto da fila — a parte que se divide pelo mês da DPP (16/12/2026). */
export function filaSemCombinados(leads: Lead[], hoje: string): Lead[] {
  return leads.filter((l) => grupoDoHoje(l, hoje) !== null && !ehCombinado(l, hoje))
}

/** "lembrete hoje", "lembrete em 4 dias", "lembrete venceu há 2 dias". */
export function textoDoLembrete(lead: Pick<Lead, 'proximoLembreteEm'>, hoje: string): string | null {
  if (!lead.proximoLembreteEm) return null
  const d = diasEntre(hoje, lead.proximoLembreteEm)
  if (d === 0) return 'lembrete hoje'
  if (d === 1) return 'lembrete amanhã'
  if (d > 1) return `lembrete em ${d} dias`
  if (d === -1) return 'lembrete venceu ontem'
  return `lembrete venceu há ${-d} dias`
}

/** Dentro de um grupo, o prazo mais apertado primeiro; sem DPP, no fim. */
export function porPrazo(a: Lead, b: Lead): number {
  if (a.prazoVenda === b.prazoVenda) return a.criadoEm.localeCompare(b.criadoEm)
  if (a.prazoVenda === null) return 1
  if (b.prazoVenda === null) return -1
  return a.prazoVenda.localeCompare(b.prazoVenda)
}

/**
 * COM QUEM CADA LEAD ESTÁ (30/12/2026). Até a DPP, com o vendedor dele; passada a
 * DPP — e nos que fecharam ou se perderam depois dela —, com quem faz a
 * repescagem, que atende todas as maternidades. Enquanto ninguém estiver marcado
 * para a repescagem, continua com o vendedor: nenhum lead fica órfão.
 */
export function comDono(leads: Lead[], quemFazRepescagem: { id: string; nome: string }[]): Lead[] {
  if (quemFazRepescagem.length === 0) return leads
  const donos = quemFazRepescagem.map((p) => p.id)
  const donoNome = quemFazRepescagem.map((p) => p.nome).join(' e ')
  return leads.map((l) =>
    l.fase === 'repescagem' || l.fase === 'historico' || l.encerradoNaRepescagem ? { ...l, donos, donoNome, comRepescagem: true } : l,
  )
}

/** "MEUS" é a fila de quem vende. */
export function ehMeu(lead: Lead, pessoaId: string): boolean {
  return lead.donos.includes(pessoaId)
}

// ---------------------------------------------------------------------------
// O WhatsApp
// ---------------------------------------------------------------------------

/**
 * O LINK `wa.me` abre a conversa no WhatsApp de quem clica — no computador, o
 * WhatsApp Web ou o app. Nada sai do sistema: é só um link para o número que
 * já está na tela. O telefone vem normalizado do banco ('+5541…').
 */
export function linkDoWhatsapp(telefone: string): string {
  return `https://wa.me/${telefone.replace(/\D/g, '')}`
}

/** '+5541998765432' → '(41) 99876-5432'. */
export function telefoneLegivel(telefone: string): string {
  const d = telefone.replace(/\D/g, '').replace(/^55/, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return telefone
}

/** "Ana / Theo" — a mãe, e o bebê quando tem nome. */
export function nomeDoLead(lead: Pick<Lead, 'maeNome' | 'bebeNome'>): string {
  return lead.bebeNome ? `${lead.maeNome} / ${lead.bebeNome}` : lead.maeNome
}

/** Sem acento e sem caixa — a mesma busca do Calendário e das Despesas. */
export function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * O NOME DO CONTATO NO CELULAR (15/12/2026, pedido do gestor). Sem robô no
 * WhatsApp, a regra do comercial é: número SALVO no celular é cliente que já
 * está no funil; número sem nome ainda precisa entrar. E o nome salvo já leva a
 * DPP — "ERIKA DPP 03/03" —, para quem abre a conversa saber de quando é o parto.
 */
export function nomeDoContato(lead: Pick<Lead, 'maeNome' | 'dpp'>): string {
  const nome = lead.maeNome.trim().toUpperCase()
  return lead.dpp ? `${nome} DPP ${diaCurto(lead.dpp)}` : nome
}

/** Escapa o texto de um campo de vCard 3.0 (barra, vírgula, ponto e vírgula, quebra). */
function escaparVcard(texto: string): string {
  return texto.replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\r?\n/g, '\\n')
}

/**
 * O CARTÃO DE CONTATO (.vcf) do lead: só o nome do contato e o telefone. É o
 * formato que o celular abre como "salvar contato" — no Android, escolhendo a
 * conta do Google, que é onde a equipe guarda os números. Nada além disso vai
 * no cartão: ele sai do sistema e fica na agenda do aparelho.
 */
export function cartaoDeContato(lead: Pick<Lead, 'maeNome' | 'dpp' | 'telefone'>): string {
  const nome = escaparVcard(nomeDoContato(lead))
  const telefone = `+${lead.telefone.replace(/\D/g, '')}`
  return ['BEGIN:VCARD', 'VERSION:3.0', `N:;${nome};;;`, `FN:${nome}`, `TEL;TYPE=CELL:${telefone}`, 'END:VCARD', ''].join('\r\n')
}
