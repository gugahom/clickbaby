import clsx from 'clsx'
import { IconeCalendario, IconeRepetir } from '@/components/ui/icones'
import {
  DESCRICAO_PRIORIDADE,
  ROTULO_PRIORIDADE,
  ROTULO_SITUACAO,
  dataHoraCurta,
  diasAteDpp,
  diaCurto,
  diaDoInstante,
  diasEntre,
  distanciaDaDpp,
  textoDaSaida,
  textoDoLembrete,
  type Lead,
  type Prioridade,
} from '../lib/leads'
import { DIAS_DO_PARTO_PERTO, DIAS_ENTRE_CONTATOS_DA_REPESCAGEM, DIAS_ENTRE_LEMBRETES, ehRecorrente } from '../lib/hoje'

/**
 * A COR DE CADA PRIORIDADE é a legenda da planilha do comercial, traduzida
 * para os tons da casa. Só o URGENTE é sólido — é o "precisa de alguém agora"
 * do sistema inteiro (a pílula da atribuída, o aviso do card); o resto é
 * tingido. A repescagem leva o rosa da marca: não é mais urgente que o
 * urgente, é OUTRA conversa, com outra pessoa.
 */
const COR_PRIORIDADE: Record<Prioridade, string> = {
  urgente: 'bg-atrasado text-white',
  atencao: 'bg-atencao/15 text-atencao-tinta ring-1 ring-atencao/40',
  acompanhar: 'bg-andamento/12 text-andamento-tinta ring-1 ring-andamento/30',
  normal: 'bg-muted text-foreground ring-1 ring-border',
  repescagem: 'bg-acento-suave text-acento-forte ring-1 ring-acento/40',
}

/**
 * A DATA PROVÁVEL DO PARTO, ao lado do nome (17/12/2026, pedido do gestor: "é a
 * nossa referência maior, tem que ter um destaque grande"). Sólida na cor da
 * marca enquanto o parto vem pela frente; passada a data, muda de cor e diz há
 * quantos dias — é quando a pergunta vira "já nasceu?".
 */
export function DataProvavel({
  lead,
  hoje,
  grande = false,
  soAData = false,
}: {
  lead: Pick<Lead, 'dpp'>
  hoje: string
  grande?: boolean
  /** Onde a largura é curta, e a distância vai escrita ao lado ou só no título. */
  soAData?: boolean
}) {
  const tamanho = grande ? 'px-3 py-1 text-[15px]' : 'px-2 py-0.5 text-[13px]'
  if (!lead.dpp) {
    return (
      <span
        className={clsx(
          'inline-flex flex-shrink-0 items-center rounded-lg border border-dashed border-border font-bold whitespace-nowrap text-muted-foreground',
          tamanho,
        )}
      >
        Sem DPP
      </span>
    )
  }
  const faltam = diasEntre(hoje, lead.dpp)
  const distancia = distanciaDaDpp(lead.dpp, hoje)
  // Passado o mês, a data basta: "há 200 dias" não ajuda ninguém.
  const mostrarDistancia = !soAData && faltam >= -30 && (grande || faltam <= 0)
  return (
    <span
      title={`Data provável do parto: ${diaCurto(lead.dpp)}/${lead.dpp.slice(0, 4)} — ${distancia}`}
      className={clsx(
        'inline-flex flex-shrink-0 items-baseline gap-1.5 rounded-lg font-extrabold whitespace-nowrap tabular-nums',
        tamanho,
        faltam < 0 ? 'bg-acento-suave text-acento-forte ring-1 ring-acento/40' : 'bg-marca text-white',
      )}
    >
      <span className="text-[0.8em] font-bold opacity-85">DPP</span>
      {diaCurto(lead.dpp)}
      {mostrarDistancia && <span className="text-[0.8em] font-bold opacity-85">{distancia}</span>}
    </span>
  )
}

/**
 * O PRÓXIMO PASSO DO LEAD, um só, na ordem em que manda: o combinado com a
 * família, o primeiro contato, a mensagem de dez em dez dias — e, na repescagem,
 * a próxima chamada.
 */
export function PilulaProximoPasso({ lead, hoje }: { lead: Lead; hoje: string }) {
  if (lead.proximoRetornoEm) return <PilulaRetorno quando={lead.proximoRetornoEm} hoje={hoje} />
  if (lead.fase === 'historico') return null
  if (lead.situacao === 'novo') return <Gesto cheio>Primeiro contato</Gesto>
  if (lead.fase === 'repescagem') {
    const faltam =
      lead.contatosNaRepescagem > 0 && lead.ultimoContatoEm
        ? DIAS_ENTRE_CONTATOS_DA_REPESCAGEM - diasEntre(diaDoInstante(lead.ultimoContatoEm), hoje)
        : 0
    if (faltam <= 0) return <Gesto cheio>Chamar</Gesto>
    return <Gesto>{faltam === 1 ? 'Chamar amanhã' : `Chamar em ${faltam} dias`}</Gesto>
  }
  // Lembrete para depois da DPP não é passo de ninguém: até lá o lead terá ido
  // para a repescagem.
  if (!lead.lembreteVencido && lead.dpp && lead.proximoLembreteEm && lead.proximoLembreteEm.slice(0, 10) > lead.dpp) return null
  return <PilulaLembrete lead={lead} hoje={hoje} />
}

function Gesto({ cheio = false, children }: { cheio?: boolean; children: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap',
        cheio ? 'bg-marca text-white' : 'bg-marca-suave text-marca',
      )}
    >
      {children}
    </span>
  )
}

/**
 * A CONTAGEM DO PRAZO, o número que o vendedor procura primeiro: quantos dias
 * faltam para a DPP − 10. É a assinatura da tela — a planilha pintava a
 * linha inteira pela prioridade; aqui a cor fica num quadrado só, com o
 * número dentro, e o resto da linha fica legível.
 *
 * NA REPESCAGEM O NÚMERO É OUTRO (30/12/2026): quantos dias ela ainda tem com
 * esta família. O prazo da venda já é passado, e o que corre é a saída da lista.
 */
export function ContagemDoPrazo({ lead, className }: { lead: Lead; className?: string }) {
  const d = lead.diasParaPrazo
  const encerrado = lead.situacao === 'ganho' || lead.situacao === 'perdido'

  if (lead.fase === 'historico') {
    return (
      <div
        className={clsx(
          'flex size-13 flex-shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-border text-[10px] leading-tight font-bold text-muted-foreground',
          className,
        )}
        title="A repescagem terminou sem fechar: fora da lista de todos"
      >
        <span>fora da</span>
        <span>lista</span>
      </div>
    )
  }

  if (lead.fase === 'repescagem' && lead.diasParaSair !== null) {
    const s = lead.diasParaSair
    return (
      <div
        className={clsx(
          'flex size-13 flex-shrink-0 flex-col items-center justify-center rounded-xl tabular-nums',
          COR_PRIORIDADE.repescagem,
          className,
        )}
        title={`Repescagem: ${textoDaSaida(lead)}`}
      >
        <span className="text-xl leading-none font-extrabold tracking-tight">{s < 0 ? '+' : s}</span>
        <span className="mt-0.5 text-[10px] leading-none font-bold">
          {s < 0 ? 'retorno' : s === 0 ? 'último' : s === 1 ? 'dia' : 'dias'}
        </span>
      </div>
    )
  }

  if (d === null || lead.prioridade === null) {
    return (
      <div
        className={clsx(
          'flex size-13 flex-shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-border text-muted-foreground',
          className,
        )}
        title={encerrado ? ROTULO_SITUACAO[lead.situacao] : 'Sem DPP — o prazo da venda sai dela'}
      >
        <span className="text-[11px] leading-tight font-bold">{encerrado ? ROTULO_SITUACAO[lead.situacao] : 'sem'}</span>
        {!encerrado && <span className="text-[11px] leading-tight font-bold">DPP</span>}
      </div>
    )
  }

  // PRAZO VENCIDO: o quadrado passa a contar para a DPP (30/12/2026). Um número que
  // cresce para trás diz só que está atrasado; este diz quanto tempo ainda há.
  const paraDpp = d < 0 ? (diasAteDpp(lead) ?? 0) : null
  const numero = paraDpp ?? d
  const legenda = paraDpp !== null ? 'p/ DPP' : d === 0 ? 'hoje' : numero === 1 ? 'dia' : 'dias'

  return (
    <div
      className={clsx(
        'flex size-13 flex-shrink-0 flex-col items-center justify-center rounded-xl tabular-nums',
        COR_PRIORIDADE[lead.prioridade],
        className,
      )}
      title={`${ROTULO_PRIORIDADE[lead.prioridade]} — ${DESCRICAO_PRIORIDADE[lead.prioridade]}`}
    >
      <span className="text-xl leading-none font-extrabold tracking-tight">{numero}</span>
      <span className="mt-0.5 text-[10px] leading-none font-bold">{legenda}</span>
    </div>
  )
}

export function PilulaPrioridade({ prioridade }: { prioridade: Prioridade }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap',
        COR_PRIORIDADE[prioridade],
      )}
      title={DESCRICAO_PRIORIDADE[prioridade]}
    >
      {ROTULO_PRIORIDADE[prioridade]}
    </span>
  )
}

/**
 * O RETORNO COMBINADO. Vermelho quando passou do dia, âmbar no dia, neutro
 * depois — a mesma régua do retorno do relatório externo.
 */
export function PilulaRetorno({ quando, hoje }: { quando: string; hoje: string }) {
  const dia = diaDoInstante(quando)
  const atrasado = dia < hoje
  const ehHoje = dia === hoje
  const hora = dataHoraCurta(quando).split(' ')[1] ?? ''

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap tabular-nums',
        atrasado
          ? 'bg-atrasado text-white'
          : ehHoje
            ? 'bg-atencao/15 text-atencao-tinta ring-1 ring-atencao/40'
            : 'bg-muted text-foreground ring-1 ring-border',
      )}
      title={atrasado ? 'Retorno atrasado' : ehHoje ? 'Retorno para hoje' : 'Retorno agendado'}
    >
      <IconeCalendario className="size-3.5" />
      {ehHoje ? `Hoje ${hora}` : dataHoraCurta(quando).replace(',', '')}
    </span>
  )
}

export function PilulaSituacao({ lead }: { lead: Lead }) {
  const cor =
    lead.situacao === 'ganho'
      ? 'bg-concluido text-white'
      : lead.situacao === 'perdido'
        ? 'bg-muted text-muted-foreground ring-1 ring-border'
        : lead.situacao === 'negociando'
          ? 'bg-marca-suave text-marca'
          : 'bg-muted text-foreground'
  return (
    <span className={clsx('inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap', cor)}>
      {ROTULO_SITUACAO[lead.situacao]}
    </span>
  )
}

/**
 * A CONTAGEM EM PÍLULA, para a tabela e o Funil, onde o quadrado da
 * `ContagemDoPrazo` não cabe: "4 dias", "hoje", "vencido". Mesma cor,
 * mesma régua.
 */
export function PilulaPrazo({ lead }: { lead: Lead }) {
  const d = lead.diasParaPrazo
  if (d === null || lead.prioridade === null) {
    return <span className="text-xs text-muted-foreground">{lead.dpp ? '—' : 'sem DPP'}</span>
  }
  const texto = d === 0 ? 'hoje' : d > 0 ? `${d} ${d === 1 ? 'dia' : 'dias'}` : 'vencido'
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap tabular-nums',
        COR_PRIORIDADE[lead.prioridade],
      )}
      title={`${ROTULO_PRIORIDADE[lead.prioridade]} — ${DESCRICAO_PRIORIDADE[lead.prioridade]}`}
    >
      {texto}
    </span>
  )
}

/**
 * A MARCA DO RECORRENTE (30/12/2026, pedido do gestor: "uma marcação para ele saber
 * que esse lead é um recorrente de 10 em 10 dias"). Só no parto distante; de contorno,
 * porque é o contrário de um chamado: diz que este não tem pressa.
 */
export function MarcaRecorrente({ lead, curta = false }: { lead: Lead; curta?: boolean }) {
  if (!ehRecorrente(lead)) return null
  return (
    <span
      title={`Parto a mais de ${DIAS_DO_PARTO_PERTO} dias: basta uma mensagem a cada ${DIAS_ENTRE_LEMBRETES} dias. Não entra no número de leads para hoje.`}
      className="inline-flex flex-shrink-0 items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap text-muted-foreground"
    >
      <IconeRepetir className="size-3" />
      {!curta && 'Recorrente: '}
      {DIAS_ENTRE_LEMBRETES} em {DIAS_ENTRE_LEMBRETES} dias
    </span>
  )
}

/**
 * O LEMBRETE DE 10 DIAS (01/12/2026, o "recorrentes" do gestor): quando não há
 * retorno marcado, é ele o próximo passo do lead. Vencido, fica sólido na cor da
 * marca — pede a mensagem hoje; antes disso, tingido, só informa o dia.
 */
export function PilulaLembrete({ lead, hoje }: { lead: Lead; hoje: string }) {
  const texto = textoDoLembrete(lead, hoje)
  if (!texto) return null
  return (
    <span
      title="A cada 10 dias sem contato, o lead volta à fila para uma mensagem."
      className={clsx(
        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold whitespace-nowrap',
        lead.lembreteVencido ? 'bg-marca text-white' : 'bg-marca-suave text-marca',
      )}
    >
      {texto[0]?.toUpperCase()}
      {texto.slice(1)}
    </span>
  )
}
