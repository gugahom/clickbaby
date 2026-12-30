import clsx from 'clsx'
import {
  DIAS_DE_REPESCAGEM,
  diaCurto,
  diaDoInstante,
  diasEntre,
  estaAberto,
  somarDias,
  textoDoPrazo,
  type Lead,
} from '../lib/leads'

// ---------------------------------------------------------------------------
// A LINHA DO TEMPO
// ---------------------------------------------------------------------------

/**
 * ONDE ESTA FAMÍLIA ESTÁ NO TEMPO: "o lead tem um início, um meio e um fim"
 * (30/12/2026). A faixa azul é da VENDA e vai até a DPP, com o prazo (DPP − 10)
 * marcado no caminho; a rosa é da REPESCAGEM, os 10 dias seguintes; no fim dela o
 * lead sai da lista de todos. O "hoje" caminha entre elas; no lead encerrado, quem
 * fica marcado é o dia em que fechou ou se perdeu.
 *
 * O FIM ESCREVE PARA A DIREITA e o prazo para a esquerda, com a DPP embaixo: as
 * três datas distam 10 dias, e num lead cadastrado meses antes os nomes
 * centrados se atropelariam. A margem da direita é o lugar do nome do fim.
 */
export function ReguaDoPrazo({ lead, hoje }: { lead: Lead; hoje: string }) {
  if (!lead.dpp || !lead.prazoVenda) {
    return (
      <p className="text-sm text-muted-foreground">
        Sem DPP. É ela que diz até quando vai a venda, quando começa a repescagem e quando o lead sai da lista — sem
        ela, o lead não anda. Pergunte à família e complete em “Editar”.
      </p>
    )
  }

  // O lead que veio da planilha não tem dia de entrada: a data que ele tem é a
  // da importação, e marcá-la como "Entrou" diria que a família chegou hoje.
  const entrada = lead.loteId ? null : diaDoInstante(lead.criadoEm)
  const saida = somarDias(lead.dpp, DIAS_DE_REPESCAGEM)
  // Encerrado pela planilha não tem dia: a régua fica sem alfinete.
  const alfinete = estaAberto(lead)
    ? { dia: hoje, texto: 'hoje' }
    : lead.encerradoEm
      ? { dia: diaDoInstante(lead.encerradoEm), texto: lead.situacao === 'ganho' ? 'fechou' : 'perdido' }
      : null
  const agora = alfinete?.dia ?? lead.dpp
  const inicio = [entrada ?? agora, agora, somarDias(lead.prazoVenda, -10)].sort()[0] ?? agora
  const fim = [saida, agora].sort().at(-1) ?? saida
  const total = Math.max(1, diasEntre(inicio, fim))
  const pos = (dia: string) => `${(diasEntre(inicio, dia) / total) * 100}%`
  const larg = (de: string, ate: string) => `${(diasEntre(de, ate) / total) * 100}%`
  // "Entrou" divide a linha de baixo com a DPP: só cabe quando está longe dela.
  const mostrarEntrada = entrada !== null && diasEntre(entrada, lead.dpp) / total >= 0.3

  const resumo = estaAberto(lead)
    ? textoDoPrazo(lead)
    : alfinete && `${lead.situacao === 'ganho' ? 'fechou' : 'encerrou'} ${lead.encerradoNaRepescagem ? 'na repescagem' : 'na fase de venda'}`

  return (
    <div>
      <p className="mb-3 text-sm font-semibold">{resumo ? resumo[0]?.toUpperCase() + resumo.slice(1) : ''}</p>
      <div
        role="img"
        aria-label={`${entrada ? `Entrou em ${diaCurto(entrada)}, prazo` : 'Prazo'} da venda em ${diaCurto(lead.prazoVenda)}, DPP em ${diaCurto(lead.dpp)}, fim da repescagem em ${diaCurto(saida)}${alfinete ? `; ${alfinete.texto} em ${diaCurto(alfinete.dia)}` : ''}.`}
        className="relative mr-16 ml-3 h-[4.75rem]"
      >
        <div className="absolute inset-x-0 top-6 h-2 rounded-full bg-muted" />
        <div
          className="absolute top-6 h-2 rounded-l-full bg-marca/35"
          style={{ left: pos(inicio), width: larg(inicio, lead.dpp) }}
        />
        <div
          className="absolute top-6 h-2 rounded-r-full bg-acento/40"
          style={{ left: pos(lead.dpp), width: larg(lead.dpp, saida) }}
        />
        <Marco dia={lead.prazoVenda} pos={pos(lead.prazoVenda)} rotulo="Prazo" lado="esquerda" />
        <Marco dia={lead.dpp} pos={pos(lead.dpp)} rotulo="DPP" lado="centro" forte />
        <Marco dia={saida} pos={pos(saida)} rotulo="Sai" lado="direita" />
        {mostrarEntrada && <Marco dia={entrada} pos={pos(entrada)} rotulo="Entrou" lado="inicio" />}
        {/* O alfinete acima da trilha, na cor da prioridade. */}
        {alfinete && (
          <div className="absolute top-0 -translate-x-1/2" style={{ left: pos(alfinete.dia) }}>
            <span
              className={clsx(
                'block rounded-full px-1.5 text-[10px] leading-4 font-extrabold text-white',
                lead.situacao === 'ganho'
                  ? 'bg-concluido'
                  : lead.fase === 'repescagem'
                    ? 'bg-acento-forte'
                    : lead.prioridade === 'urgente'
                      ? 'bg-atrasado'
                      : 'bg-marca',
              )}
            >
              {alfinete.texto}
            </span>
            <span className="mx-auto block h-3.5 w-0.5 bg-foreground/70" />
          </div>
        )}
      </div>
      <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-marca/35" /> venda
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-acento/40" /> repescagem
        </span>
      </p>
    </div>
  )
}

const LADO = {
  esquerda: 'top-9 right-full mr-0.5',
  direita: 'top-9 left-full ml-0.5',
  centro: 'top-[3.4rem] left-1/2 -translate-x-1/2',
  inicio: 'top-[3.4rem] left-0',
}

function Marco({
  dia,
  pos,
  rotulo,
  lado,
  forte = false,
}: {
  dia: string
  pos: string
  rotulo: string
  lado: keyof typeof LADO
  forte?: boolean
}) {
  const embaixo = lado === 'centro' || lado === 'inicio'
  return (
    <div className="absolute top-0 h-0 w-0.5" style={{ left: pos }}>
      <span
        className={clsx('absolute top-5 block w-0.5', embaixo ? 'h-8' : 'h-4', forte ? 'bg-foreground' : 'bg-foreground/40')}
      />
      <span
        className={clsx(
          'absolute block text-[11px] leading-tight whitespace-nowrap',
          LADO[lado],
          forte ? 'font-bold' : 'text-muted-foreground',
        )}
      >
        {rotulo} {diaCurto(dia)}
      </span>
    </div>
  )
}
