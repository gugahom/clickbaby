import { diaDoInstante, diasAteDpp, diasEntre, emTrabalho, estaAberto, porPrazo, type Lead } from './leads'

/**
 * O TRABALHO DE HOJE (30/12/2026, o gestor: "parece que ele tem 150 leads para
 * trabalhar, sendo que não"). A fila mostrava TUDO o que estava vencido: todo lead
 * com dez dias sem contato entrava de uma vez. Agora o dia é a soma de três
 * grupos, e só um deles tem tamanho:
 *
 *   * URGENTES — o prazo da venda é em até 2 dias, ou já passou e a DPP vem aí;
 *   * REPESCAGEM — a DPP passou há até 10 dias (só com quem a faz);
 *   * NORMAIS — o parto é daqui a até `DIAS_DO_PARTO_PERTO` dias, em PORÇÃO: até
 *     `NORMAIS_POR_DIA` por pessoa. O que foi combinado com a família e o lead que acabou de chegar entram sempre; as vagas
 *     que sobram vão para os novos que ficaram sem atender e depois para quem está
 *     há dez dias sem contato, do parto mais próximo para o mais distante. O que não
 *     coube hoje entra amanhã.
 *
 * O PARTO DISTANTE NÃO É TRABALHO DE HOJE (30/12/2026, segunda volta do gestor:
 * "prefiro que os leads de dias muito futuros sejam só os recorrentes"). Ele só pede
 * a mensagem de dez em dez dias, e por isso vive à parte (`recorrentes`): aparece na
 * fila, marcado, mas NÃO ENTRA NO NÚMERO. A exceção é o retorno que a família
 * combinou para hoje — aí é compromisso, e conta.
 *
 * O NÚMERO SÓ DESCE. Atendido hoje, o lead sai da fila, e a vaga dele não é
 * ocupada por outro: é o que faz "atendeu 5, diminuiu 5" na tela do gestor.
 *
 * É CONTA, e não estado guardado: vale a partir dos carimbos do servidor
 * (`ultimo_contato_em`, `encerrado_em`), igual para todo mundo que olha.
 */
export type GrupoDoDia = 'urgente' | 'normal' | 'repescagem'

/** O recorte da fila de hoje: um dos três grupos, ou os recorrentes, que ficam fora da conta. */
export type FiltroDoDia = GrupoDoDia | 'recorrente'

export const NORMAIS_POR_DIA = 10

/**
 * Até quantos dias antes da DPP o lead conta como trabalho do dia. Mais longe que
 * isso, ele é RECORRENTE: só a lembrança de dez em dez dias.
 */
export const DIAS_DO_PARTO_PERTO = 30

/** De quantos em quantos dias o recorrente volta — espelho de `dias_entre_lembretes()`. */
export const DIAS_ENTRE_LEMBRETES = 10

/**
 * Na repescagem, sem retorno marcado, a família volta à fila três dias depois do
 * último contato: nos dez dias dela cabem os três retornos que a planilha previa.
 */
export const DIAS_ENTRE_CONTATOS_DA_REPESCAGEM = 3

export const GRUPOS_DO_DIA: { id: GrupoDoDia; um: string; varios: string; ajuda: string }[] = [
  { id: 'urgente', um: 'urgente', varios: 'urgentes', ajuda: 'O parto está chegando' },
  { id: 'normal', um: 'normal', varios: 'normais', ajuda: 'Parto em até 30 dias, ou retorno combinado' },
  { id: 'repescagem', um: 'repescagem', varios: 'repescagens', ajuda: 'A data provável passou' },
]

/** Em qual dos três grupos o lead cai — vale também para o que acabou de fechar ou se perder. */
export function grupoDoLead(lead: Lead, hoje: string): GrupoDoDia {
  const passou = lead.dpp !== null && lead.dpp < hoje
  if (estaAberto(lead) ? lead.fase !== 'venda' : passou) return 'repescagem'
  return lead.diasParaPrazo !== null && lead.diasParaPrazo <= 2 ? 'urgente' : 'normal'
}

/**
 * RECORRENTE: em venda, com o parto a mais de `DIAS_DO_PARTO_PERTO` dias. Sem DPP
 * também: sem data não há pressa que se possa medir (e ele já é cobrado em
 * Incompletos).
 */
export function ehRecorrente(lead: Lead): boolean {
  if (!emTrabalho(lead) || lead.fase !== 'venda') return false
  const faltam = diasAteDpp(lead)
  return faltam === null || faltam > DIAS_DO_PARTO_PERTO
}

/** Mexeram nele hoje: houve contato, fechou ou se perdeu. */
export function atendidoHoje(lead: Lead, hoje: string): boolean {
  return (
    (lead.ultimoContatoEm !== null && diaDoInstante(lead.ultimoContatoEm) === hoje) ||
    (!estaAberto(lead) && lead.encerradoEm !== null && diaDoInstante(lead.encerradoEm) === hoje)
  )
}

/** O retorno prometido à família é para hoje, ou ficou para trás. */
export function retornoDevido(lead: Lead, hoje: string): boolean {
  return estaAberto(lead) && lead.proximoRetornoEm !== null && diaDoInstante(lead.proximoRetornoEm) <= hoje
}

/**
 * O lead pede contato? É a pergunta de ANTES da porção do dia: quem responde
 * "sim" e não coube hoje continua respondendo amanhã.
 */
export function pedeContato(lead: Lead, hoje: string): boolean {
  if (!emTrabalho(lead)) return false
  // O combinado manda em tudo, inclusive em "já falei hoje": pode ser para mais tarde.
  if (lead.proximoRetornoEm) return retornoDevido(lead, hoje)
  if (atendidoHoje(lead, hoje)) return false
  if (lead.fase === 'repescagem') {
    return (
      lead.contatosNaRepescagem === 0 ||
      lead.ultimoContatoEm === null ||
      diasEntre(diaDoInstante(lead.ultimoContatoEm), hoje) >= DIAS_ENTRE_CONTATOS_DA_REPESCAGEM
    )
  }
  return lead.situacao === 'novo' || lead.lembreteVencido
}

/** Cadastrado no CRM e sem nenhum contato. O "novo" da planilha não: chegaram às centenas no mesmo dia. */
function novoDoCrm(lead: Lead): boolean {
  return lead.situacao === 'novo' && lead.loteId === null
}

/** Entra hoje mesmo com a porção cheia: a promessa, e o lead que chegou de ontem para hoje. */
function entraSempre(lead: Lead, hoje: string): boolean {
  return retornoDevido(lead, hoje) || (novoDoCrm(lead) && diasEntre(diaDoInstante(lead.criadoEm), hoje) <= 1)
}

export interface TrabalhoDoDia {
  /** O que falta atender hoje, com o grupo de cada um. */
  aFazer: Map<string, GrupoDoDia>
  /** O que já foi atendido hoje e não volta mais no dia. */
  feitos: Map<string, GrupoDoDia>
  /** As mensagens de dez em dez dias, FORA do número: as de hoje e as já mandadas. */
  recorrentes: { aFazer: Set<string>; feitos: Set<string> }
}

/**
 * Quantos recorrentes entram num dia. Com muitos vencidos de uma vez (a planilha
 * chegou inteira no mesmo dia), eles se espalham; e a carteira grande ganha uma
 * porção maior, senão o "de dez em dez dias" não daria a volta em dez dias.
 */
function porcaoDeRecorrentes(carteira: number): number {
  return Math.max(NORMAIS_POR_DIA, Math.ceil(carteira / DIAS_ENTRE_LEMBRETES))
}

/** Quem espera há mais tempo: o último contato ou, sem ele, a entrada do lead. */
function desdeQuando(lead: Lead): string {
  return lead.ultimoContatoEm ?? lead.criadoEm
}

function juntar<T>(mapa: Map<string, T[]>, chave: string, valor: T) {
  mapa.set(chave, [...(mapa.get(chave) ?? []), valor])
}

/**
 * O dia do time inteiro. A porção é por PESSOA — recebe sempre TODOS os leads, e
 * nunca um recorte: com um filtro no meio, a mesma pessoa veria outra fila.
 */
export function trabalhoDoDia(leads: Lead[], hoje: string): TrabalhoDoDia {
  const aFazer = new Map<string, GrupoDoDia>()
  const feitos = new Map<string, GrupoDoDia>()
  const normais = new Map<string, Lead[]>()
  const normaisFeitos = new Map<string, number>()
  const recorrentes = { aFazer: new Set<string>(), feitos: new Set<string>() }
  const distantes = new Map<string, Lead[]>()
  const carteira = new Map<string, number>()
  const distantesFeitos = new Map<string, number>()
  const somar = (mapa: Map<string, number>, dono: string | undefined) => {
    if (dono) mapa.set(dono, (mapa.get(dono) ?? 0) + 1)
  }

  for (const l of leads) {
    const grupo = grupoDoLead(l, hoje)
    const dono = l.donos[0]
    const distante = ehRecorrente(l)
    if (distante) somar(carteira, dono)
    if (distante && !retornoDevido(l, hoje)) {
      if (pedeContato(l, hoje)) {
        if (dono) juntar(distantes, dono, l)
      } else if (atendidoHoje(l, hoje)) {
        recorrentes.feitos.add(l.id)
        somar(distantesFeitos, dono)
      }
    } else if (pedeContato(l, hoje)) {
      // Sem ninguém com ele, não é trabalho de ninguém: a gestão o vê em Sem vendedor.
      if (!dono) continue
      if (grupo !== 'normal') aFazer.set(l.id, grupo)
      else juntar(normais, dono, l)
    } else if (atendidoHoje(l, hoje)) {
      feitos.set(l.id, grupo)
      if (grupo === 'normal') somar(normaisFeitos, dono)
    }
  }

  for (const [dono, lista] of normais) {
    const sempre = lista.filter((l) => entraSempre(l, hoje))
    const vagas = Math.max(0, NORMAIS_POR_DIA - (normaisFeitos.get(dono) ?? 0) - sempre.length)
    const resto = lista.filter((l) => !entraSempre(l, hoje)).sort((a, b) => Number(novoDoCrm(b)) - Number(novoDoCrm(a)) || porPrazo(a, b))
    for (const l of [...sempre, ...resto.slice(0, vagas)]) aFazer.set(l.id, 'normal')
  }
  // O que acabou de chegar vem antes: a primeira mensagem é a que abre a conversa.
  for (const [dono, lista] of distantes) {
    const vagas = Math.max(0, porcaoDeRecorrentes(carteira.get(dono) ?? 0) - (distantesFeitos.get(dono) ?? 0))
    const fila = [...lista].sort(
      (a, b) =>
        Number(novoDoCrm(b)) - Number(novoDoCrm(a)) || desdeQuando(a).localeCompare(desdeQuando(b)) || porPrazo(a, b),
    )
    for (const l of fila.slice(0, vagas)) recorrentes.aFazer.add(l.id)
  }
  return { aFazer, feitos, recorrentes }
}

export interface Contagem {
  total: number
  urgente: number
  normal: number
  repescagem: number
}

export function contar(leads: Lead[], grupos: Map<string, GrupoDoDia>): Contagem {
  const c: Contagem = { total: 0, urgente: 0, normal: 0, repescagem: 0 }
  for (const l of leads) {
    const g = grupos.get(l.id)
    if (!g) continue
    c.total++
    c[g]++
  }
  return c
}

/** "3 urgentes, 10 normais e 1 repescagem" — só o que existe. */
export function porExtenso(c: Contagem): string {
  const partes = GRUPOS_DO_DIA.filter((g) => c[g.id] > 0).map((g) => `${c[g.id]} ${c[g.id] === 1 ? g.um : g.varios}`)
  const ultima = partes.pop()
  return partes.length > 0 ? `${partes.join(', ')} e ${ultima}` : (ultima ?? '')
}

/**
 * DE ONDE VEM O NÚMERO (30/12/2026, o gestor: "tem que aparecer uma quantidade
 * real, e não um valor aleatório"): por que cada lead está na fila de hoje, contado.
 * "38 urgentes" sozinho parece exagero; "38 sem contato registrado" diz o que há
 * para fazer — e se o contato já houve, o que falta é registrá-lo.
 */
export function porQueHoje(leads: Lead[], hoje: string): string {
  let combinados = 0
  let semContato = 0
  let deNovo = 0
  for (const l of leads) {
    if (retornoDevido(l, hoje)) combinados++
    else if (l.fase === 'venda' ? l.totalContatos === 0 : l.contatosNaRepescagem === 0) semContato++
    else deNovo++
  }
  return [
    combinados > 0 && `${combinados} com retorno combinado`,
    semContato > 0 && `${semContato} sem contato registrado`,
    deNovo > 0 && `${deNovo} para chamar de novo`,
  ]
    .filter(Boolean)
    .join(' · ')
}

const ORDEM_DO_GRUPO: Record<GrupoDoDia, number> = { urgente: 0, normal: 1, repescagem: 2 }

/** A ordem da fila: o grupo, dentro dele o que foi combinado, e o parto mais próximo. */
export function porOrdemDoDia(grupos: Map<string, GrupoDoDia>, hoje: string) {
  return (a: Lead, b: Lead): number =>
    ORDEM_DO_GRUPO[grupos.get(a.id) ?? 'normal'] - ORDEM_DO_GRUPO[grupos.get(b.id) ?? 'normal'] ||
    Number(retornoDevido(b, hoje)) - Number(retornoDevido(a, hoje)) ||
    porPrazo(a, b) ||
    a.id.localeCompare(b.id)
}
