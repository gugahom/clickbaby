import { diaDoInstante, diasEntre, emTrabalho, estaAberto, porPrazo, type Lead } from './leads'

/**
 * O TRABALHO DE HOJE (30/12/2026, o gestor: "parece que ele tem 150 leads para
 * trabalhar, sendo que não"). A fila mostrava TUDO o que estava vencido: todo lead
 * com dez dias sem contato entrava de uma vez. Agora o dia é a soma de três
 * grupos, e só um deles tem tamanho:
 *
 *   * URGENTES — o prazo da venda é em até 2 dias, ou já passou e a DPP vem aí;
 *   * REPESCAGEM — a DPP passou há até 10 dias (só com quem a faz);
 *   * NORMAIS — o resto, em PORÇÃO: até `NORMAIS_POR_DIA` por pessoa. O que foi
 *     combinado com a família e o lead que acabou de chegar entram sempre; as vagas
 *     que sobram vão para os novos que ficaram sem atender e depois para quem está
 *     há dez dias sem contato, do parto mais próximo para o mais distante. O que não
 *     coube hoje entra amanhã.
 *
 * O NÚMERO SÓ DESCE. Atendido hoje, o lead sai da fila, e a vaga dele não é
 * ocupada por outro: é o que faz "atendeu 5, diminuiu 5" na tela do gestor.
 *
 * É CONTA, e não estado guardado: vale a partir dos carimbos do servidor
 * (`ultimo_contato_em`, `encerrado_em`), igual para todo mundo que olha.
 */
export type GrupoDoDia = 'urgente' | 'normal' | 'repescagem'

export const NORMAIS_POR_DIA = 10

/**
 * Na repescagem, sem retorno marcado, a família volta à fila três dias depois do
 * último contato: nos dez dias dela cabem os três retornos que a planilha previa.
 */
export const DIAS_ENTRE_CONTATOS_DA_REPESCAGEM = 3

export const GRUPOS_DO_DIA: { id: GrupoDoDia; um: string; varios: string; ajuda: string }[] = [
  { id: 'urgente', um: 'urgente', varios: 'urgentes', ajuda: 'O parto está chegando' },
  { id: 'normal', um: 'normal', varios: 'normais', ajuda: 'Combinados, novos e quem está sem contato' },
  { id: 'repescagem', um: 'repescagem', varios: 'repescagens', ajuda: 'A data provável passou' },
]

/** Em qual dos três grupos o lead cai — vale também para o que acabou de fechar ou se perder. */
export function grupoDoLead(lead: Lead, hoje: string): GrupoDoDia {
  const passou = lead.dpp !== null && lead.dpp < hoje
  if (estaAberto(lead) ? lead.fase !== 'venda' : passou) return 'repescagem'
  return lead.diasParaPrazo !== null && lead.diasParaPrazo <= 2 ? 'urgente' : 'normal'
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

  for (const l of leads) {
    const grupo = grupoDoLead(l, hoje)
    const dono = l.donos[0]
    if (pedeContato(l, hoje)) {
      // Sem ninguém com ele, não é trabalho de ninguém: a gestão o vê em Sem vendedor.
      if (!dono) continue
      if (grupo !== 'normal') aFazer.set(l.id, grupo)
      else normais.set(dono, [...(normais.get(dono) ?? []), l])
    } else if (atendidoHoje(l, hoje)) {
      feitos.set(l.id, grupo)
      if (dono && grupo === 'normal') normaisFeitos.set(dono, (normaisFeitos.get(dono) ?? 0) + 1)
    }
  }

  for (const [dono, lista] of normais) {
    const sempre = lista.filter((l) => entraSempre(l, hoje))
    const vagas = Math.max(0, NORMAIS_POR_DIA - (normaisFeitos.get(dono) ?? 0) - sempre.length)
    const resto = lista.filter((l) => !entraSempre(l, hoje)).sort((a, b) => Number(novoDoCrm(b)) - Number(novoDoCrm(a)) || porPrazo(a, b))
    for (const l of [...sempre, ...resto.slice(0, vagas)]) aFazer.set(l.id, 'normal')
  }
  return { aFazer, feitos }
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
