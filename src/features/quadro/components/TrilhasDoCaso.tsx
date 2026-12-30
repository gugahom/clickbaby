import clsx from 'clsx'
import { useRelogioDeMinuto } from '@/lib/useRelogio'
import { iniciais } from '@/lib/iniciais'
import { IconeCheck, IconeMonitor, IconeRelogio } from '@/components/ui/icones'
import { PilulaAtribuida } from './PilulaAtribuida'
import {
  ROTULO_FAIXA,
  ROTULO_FAIXA_CURTO,
  edicoesProntas,
  etapaAtualDaFaixa,
  faixasDoCaso,
  rodadaQueFalta,
  type EdicaoPronta,
  type Faixa,
  type FaixaDeEtapas,
} from '../lib/faixas'
import {
  ROTULO_ETAPA,
  ROTULO_FASE_CAMPO_CURTO,
  rotuloDaRodada,
  type EtapaQuadro,
  type EtapaTipo,
  type StatusEtapa,
} from '../types'

interface PropsTrilhasDoCaso {
  etapas: EtapaQuadro[]
}

/**
 * Três faixas, não duas.
 *
 * A trilha no banco tem dois valores (acompanhamento e edição), e o REELS sai
 * de dentro da edição. É uma separação de TELA, e é deliberada: o gestor pediu
 * que a edição de reels aconteça na seção própria — a estação de edição é outro
 * lugar físico, com outra pessoa. Misturar reels e fotos na mesma fita
 * escondia isso.
 *
 * O que NÃO se pode perder ao separar: os reels continuam bloqueando o
 * encerramento do caso (migration 20260827181322). Se sumissem do card, quem
 * olhasse o Quadro veria tudo verde, clicaria em confirmar e levaria uma
 * recusa sem explicação na tela. Por isso a faixa REELS existe aqui —
 * mostrando estado, SEM botões. Agir é na seção.
 */
/*
 * AS TRÊS FAIXAS NA MESMA COR.
 *
 * Eram azul, rosa e âmbar, uma para cada. Parecia organizar e não organizava:
 * a cor do rÓTULO não diz nada sobre o estado das etapas ao lado dele, e as
 * três competiam com as cores que SÃO informação — o verde de concluído, o
 * azul de em andamento, o âmbar de pausado. Um rótulo âmbar acima de uma
 * pílula âmbar sugeria uma relação que não existe.
 *
 * Na mesma cor, os rótulos viram calha: leem-se como estrutura, e a cor volta
 * a ser exclusiva do estado. É o que dá a "cara mais limpa".
 */
const COR_FAIXA = 'text-acento'

/**
 * O corpo do card, dividido nas duas trilhas.
 *
 * POR QUE DUAS LINHAS E NÃO UMA
 * Antes era uma fita só: "Entrada · Nascimento · Banho · Fechamento · Vídeo".
 * Funcionava quando havia uma etapa de edição; com três, a fita passa de dez
 * itens e vira parágrafo. Pior: misturava dois lugares físicos diferentes. Uma
 * pessoa olhando a TV da sala de edição precisa achar "o que está sendo
 * editado" sem ler a linha inteira — e essa informação estava no fim de uma
 * sequência que começa na maternidade.
 *
 * A divisão não foi inventada para a tela: é a mesma trilha que decide
 * precedência no banco (coluna gerada, migration 20260827140400). Uma
 * definição, três usos.
 *
 * O NOME DE QUEM ESTÁ NA ETAPA
 * Aparece só onde há trabalho acontecendo — atribuída, em andamento ou
 * pausada. Pôr o nome em toda etapa encheria o card de texto repetido e
 * afogaria justamente o que se quer ver de longe. Concluída não mostra quem
 * fez: isso é histórico, e vive no detalhe.
 *
 * A RENDIÇÃO aparece como "Sarah › Bruna": quem está e quem assume na virada
 * de turno. É o pedido do gestor de "duas pessoas na atribuição", modelado
 * como o que ele descreveu — uma pessoa ativa e a próxima anunciada.
 */
export function TrilhasDoCaso({ etapas }: PropsTrilhasDoCaso) {
  // O relógio das pílulas em andamento. Bate de minuto em minuto — o mesmo
  // hook que faz o rótulo de SLA andar sozinho, sem um segundo temporizador.
  const agora = useRelogioDeMinuto()

  if (etapas.length === 0) return null

  const [acompanhamento, edicao, reels] = faixasDoCaso(etapas)

  /*
   * GRID no desktop, para as três faixas alinharem SOZINHAS.
   *
   * Antes a calha do rótulo era `w-[6.5rem]` — número escolhido no olho, e
   * errado: "ACOMPANHAMENTO" é mais largo que isso e transbordava, encostando
   * na primeira etapa enquanto as outras duas faixas ficavam com folga. As
   * três linhas não batiam.
   *
   * Com `grid-cols-[max-content_1fr]` a coluna mede exatamente o maior rótulo,
   * seja ele qual for. Cada Trilha vira `contents` no desktop, então os dois
   * filhos dela entram direto no grid do pai e alinham por construção — sem
   * medida mágica para alguém precisar refazer quando um rótulo mudar.
   *
   * No celular o grid não vale: ali as faixas empilham, e cada Trilha volta a
   * ser sua própria caixa.
   */
  return (
    <div className="mt-3 space-y-2.5 sm:grid sm:grid-cols-[max-content_1fr] sm:gap-x-4 sm:gap-y-2.5 sm:space-y-0">
      <Trilha {...acompanhamento} agora={agora} />
      <Trilha {...edicao} agora={agora} />
      {/* `soMarcador`: a faixa de reels informa, não convida. As duas outras
          nomeiam a etapa porque é ali que se age; aqui a ação está na seção,
          e repetir os nomes gastaria a linha sem oferecer nada. */}
      <Trilha {...reels} soMarcador agora={agora} />
    </div>
  )
}

function Trilha({
  faixa,
  etapas,
  porVir,
  soMarcador = false,
  agora,
}: FaixaDeEtapas & {
  soMarcador?: boolean
  agora: Date
}) {
  if (etapas.length === 0) return null

  const feitas = etapas.filter((e) => e.status === 'concluida').length

  const contador = (
    <span className="flex-shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
      {feitas}/{etapas.length + porVir.length}
    </span>
  )

  /*
   * EMPILHA NO CELULAR, GRID NO DESKTOP.
   *
   * Num aparelho de 375px a calha do rótulo comeria mais de um quarto da
   * largura só para dizer "ACOMPANHAMENTO", e sobraria tão pouco que quatro
   * etapas quebrariam em três linhas — o card ficaria alto e apertado ao mesmo
   * tempo. Empilhado, as etapas usam a largura inteira.
   *
   * Do `sm` para cima, `contents` dissolve esta caixa e joga os dois filhos no
   * grid do pai (ver TrilhasDoCaso), que é o que faz as três faixas alinharem.
   */
  return (
    <div className="flex flex-col gap-1 text-sm sm:contents">
      <div className="flex items-center justify-between gap-2 sm:block sm:pt-0.5">
        <span className={clsx('rotulo-sobrescrito', COR_FAIXA)}>
          {ROTULO_FAIXA[faixa]}
        </span>
        {/* No celular o contador acompanha o rótulo; no desktop vai para o fim
            da fita. Dois nós, um visível por vez — mais simples que mover o
            mesmo elemento entre dois contêineres. */}
        <span className="sm:hidden">{contador}</span>
      </div>

      {/* O ar entre as etapas caiu de 20px para 8px. Ele era generoso porque
          as etapas eram texto solto e precisavam de espaço para o olho saber
          onde uma terminava; agora cada uma tem moldura própria, e o mesmo
          espaço vira buraco no meio da fita. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {etapas.map((etapa) =>
          rodadaQueFalta(etapa, etapas) ? (
            <PilulaFalta
              key={etapa.id}
              tipo={etapa.tipo}
              rodada={etapa.rodada}
              estacao={etapa.estacao}
              comEtapa={!soMarcador}
              naFita
            />
          ) : (
            <Etapa
              key={etapa.id}
              etapa={etapa}
              soMarcador={soMarcador}
              agora={agora}
              // O sufixo de rodada só aparece quando há MAIS DE UMA rodada
              // daquela etapa no caso — existindo ou por vir. Num BASIC, que
              // nunca terá a segunda, "Fotos Ⅰ Parto" seria uma distinção sem
              // contraparte — ruído que ocupa a linha e não separa nada.
              comRodada={temOutraRodada(etapa, etapas, porVir)}
            />
          ),
        )}
        {porVir.map((r) => (
          <PilulaFalta key={`${r.tipo}-${r.rodada}`} {...r} comEtapa={!soMarcador} naFita />
        ))}

        {/* Na TV é o que responde "quanto falta aqui" sem contar item por item. */}
        <span className="ml-auto hidden sm:block">{contador}</span>
      </div>
    </div>
  )
}

/**
 * A ETAPA COMO PÍLULA.
 *
 * Era um ponto colorido seguido de texto solto. Numa fita de quatro etapas o
 * olho tinha que decidir, sem ajuda nenhuma, onde uma acabava e a outra
 * começava — e o nome de quem estava nela, pendurado ao lado, entrava na mesma
 * corrente de palavras. A pílula resolve isso por construção: uma forma, um
 * assunto.
 *
 * PINTADA QUANDO HÁ ALGUÉM NELA. Pendente é contorno neutro; concluída,
 * em andamento e pausada ganham fundo, borda e texto na cor do estado. A
 * diferença entre "isto ainda não aconteceu" e "isto está acontecendo" passa a
 * ser de MATERIAL, não de tom de cinza — legível na TV da sala de edição, que
 * é a distância que manda aqui.
 *
 * O NOME VEM DENTRO, num chip próprio. Fora, ele era mais uma palavra na fita;
 * dentro, ele pertence visivelmente àquela etapa e a nenhuma outra.
 *
 * O RELÓGIO CORRENDO é a aposta desta versão. Uma etapa em andamento mostra há
 * quanto tempo está aberta, ali na pílula. A empresa inteira quer evidência
 * objetiva de tempo de edição (seção 9 do CLAUDE.md) — e até agora esse número
 * só existia depois, num relatório. Ver o cronômetro correr enquanto o trabalho
 * acontece é a diferença entre medir e acompanhar. É também o único movimento
 * da fita, e ele só existe onde há trabalho em curso.
 */
function Etapa({
  etapa,
  comRodada,
  soMarcador,
  agora,
}: {
  etapa: EtapaQuadro
  comRodada: boolean
  soMarcador: boolean
  agora: Date
}) {
  const bloco = comRodada || soMarcador ? rotuloDaRodada(etapa.tipo, etapa.rodada) : null
  const decorrido = tempoDecorrido(etapa, agora)

  return (
    <span
      className={clsx(
        'inline-flex max-w-full items-center gap-1.5 rounded-full border py-1 pr-2 pl-2.5 text-sm',
        CLASSE_PILULA[etapa.status],
      )}
    >
      <Marcador status={etapa.status} />

      <span className="truncate font-medium">
        {soMarcador ? (
          bloco
        ) : (
          <>
            {ROTULO_ETAPA[etapa.tipo]}
            {bloco && <span className="ml-1.5 font-normal opacity-70">{bloco}</span>}
          </>
        )}
      </span>

      {/* A FASE DO TRABALHO DE CAMPO (28/09/2026), logo depois do nome: juntos
          eles formam a frase que o gestor quer ler de longe — "Nascimento ·
          Cuidados". Herda a cor da pílula (`bg-current/12`) em vez de ter a
          sua: a cor ali já é do status, e uma segunda competiria com ela. */}
      {etapa.faseCampo && (
        <span className="truncate rounded-full bg-current/12 px-1.5 py-px text-xs font-semibold">
          {ROTULO_FASE_CAMPO_CURTO[etapa.faseCampo]}
        </span>
      )}

      <PcDaEtapa etapa={etapa} />

      <ResponsavelDaEtapa etapa={etapa} larguraMaxima="max-w-[8rem]" />

      {decorrido && (
        <span className="rounded-full bg-current/12 px-1.5 py-px text-xs font-semibold tabular-nums">
          {decorrido}
        </span>
      )}
    </span>
  )
}

/**
 * O PC DA EDIÇÃO NA FITA DO CARD (26/11/2026, pedido do gestor: "pegar esse
 * ícone que está nas fases e trazer para a tela, para olhar na televisão e já
 * ver em qual computador foram importadas as fotos"). Com o volume de edição,
 * o mesmo parto chegava a ser importado duas vezes no mesmo PC, porque o PC só
 * aparecia dentro do card aberto e nas seções.
 *
 * SÓ LEITURA, e no mesmo desenho do `CampoEstacao` (monitor + "pc-1"): quem
 * anota continua anotando na linha da etapa, e a fita só mostra. Herda a cor
 * da pílula (`bg-current/12`), como a fase do campo — a cor ali é do status.
 */
function PcDaEtapa({ etapa }: { etapa: Pick<EtapaQuadro, 'estacao'> }) {
  if (!etapa.estacao) return null
  return (
    <span
      className="inline-flex flex-shrink-0 items-center gap-1 rounded-full bg-current/12 px-1.5 py-px text-xs font-semibold"
      title={`No ${etapa.estacao}`}
    >
      <IconeMonitor className="size-3.5" />
      <span className="font-mono">{etapa.estacao}</span>
    </span>
  )
}

/** Há outro bloco da mesma etapa neste caso, existindo ou por vir? */
function temOutraRodada(
  etapa: EtapaQuadro,
  etapas: EtapaQuadro[],
  porVir: FaixaDeEtapas['porVir'],
): boolean {
  return (
    etapas.some((o) => o.tipo === etapa.tipo && o.rodada !== etapa.rodada) ||
    porVir.some((r) => r.tipo === etapa.tipo)
  )
}

/**
 * FALTA EDITAR O B+F — a pílula amarela (30/12/2026, pedido do gestor: "cria um
 * iconezinho do lado, amarelinho, pra gente ver que tá pendente a edição de
 * banho e fechamento").
 *
 * AMARELO SÓLIDO, com relógio: a pausada é âmbar CLARO e diz "Pausado", e as
 * duas ficam lado a lado na TV. A etapa pode nem existir ainda no banco — ver
 * `rodadasPorVir`.
 */
function PilulaFalta({
  tipo,
  rodada,
  estacao = null,
  comEtapa,
  naFita = false,
}: {
  tipo: EtapaTipo
  rodada: number
  /** O PC pode vir antes do play: quem importa já anota onde importou. */
  estacao?: string | null
  /** Na fita completa diz "Foto B+F"; no resumo, ao lado da feita, só "B+F". */
  comEtapa: boolean
  /** A fita completa tem pílulas mais altas que o resumo da TV. */
  naFita?: boolean
}) {
  const bloco = rotuloDaRodada(tipo, rodada)
  return (
    <span
      className={clsx(
        'inline-flex max-w-full items-center gap-1 rounded-full border border-falta-tinta/25 bg-falta px-2 text-sm font-bold text-falta-tinta',
        naFita ? 'py-1' : 'py-0.5',
      )}
      title={`Falta editar: ${ROTULO_ETAPA[tipo]} · ${rodada === 2 ? 'banho e fechamento' : bloco}`}
    >
      <IconeRelogio className="size-3.5 flex-shrink-0" />
      <span className="sr-only">Falta </span>
      <span className="truncate">{comEtapa ? `${ROTULO_ETAPA[tipo]} ${bloco}` : bloco}</span>
      <PcDaEtapa etapa={{ estacao }} />
    </span>
  )
}

/** O que já foi editado, no resumo da TV, com o PC — ver `edicoesProntas`. */
function PilulaPronta({ pronta, faixa }: { pronta: EdicaoPronta; faixa: Faixa }) {
  const bloco = pronta.rodada === null ? null : rotuloDaRodada(pronta.tipo, pronta.rodada)
  return (
    <span
      className={clsx(
        'inline-flex min-w-0 items-center gap-1 rounded-full border px-2 py-0.5 text-sm font-semibold',
        CLASSE_PILULA.concluida,
      )}
    >
      <IconeCheck className="size-3.5 flex-shrink-0" />
      <span className="sr-only">Já editado: </span>
      <span className="truncate">
        {faixa === 'reels' ? (
          (bloco ?? 'feito')
        ) : (
          <>
            {ROTULO_ETAPA[pronta.tipo]}
            {bloco && <span className="ml-1 font-normal">{bloco}</span>}
          </>
        )}
      </span>
      {pronta.estacoes.map((estacao) => (
        <PcDaEtapa key={estacao} etapa={{ estacao }} />
      ))}
    </span>
  )
}

/**
 * Só EM ANDAMENTO mostra o relógio.
 *
 * Pausada não: ali o tempo parou por decisão de alguém, e um número congelado
 * na tela lê como cronômetro quebrado. Concluída também não — o tempo dela é
 * histórico, e vive no detalhe do caso.
 *
 * Desconta a pausa acumulada, pela mesma razão que o tempo de ciclo desconta:
 * o intervalo em que ninguém trabalhou não é tempo de trabalho.
 *
 * COM FASE DECLARADA, O RELÓGIO É DA FASE (28/09/2026, decisão do gestor). O
 * número colado em "Nascimento" era a soma de admissão, parto e cuidados, e
 * lido de longe virava um parto de quatro horas — foi essa leitura que ele
 * pediu para consertar. O total da etapa não se perde: continua no detalhe do
 * caso e em `eventos`, que é de onde os relatórios tiram a conta.
 */
function tempoDecorrido(etapa: EtapaQuadro, agora: Date): string | null {
  if (etapa.status !== 'em_andamento') return null

  const desde = etapa.faseCampoEm ?? etapa.iniciadoEm
  if (!desde) return null

  const ms = agora.getTime() - new Date(desde).getTime()
  const minutos = Math.floor(ms / 60_000)
  if (minutos < 1) return 'agora'
  if (minutos < 60) return `${minutos}min`

  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  return resto === 0 ? `${horas}h` : `${horas}h${String(resto).padStart(2, '0')}`
}

/**
 * A cor da pílula É o estado. Uma tabela, não condições espalhadas.
 *
 * `bg-current/…` nos chips internos depende de `text-…` estar aqui: é o que
 * faz o chip do nome acompanhar a cor da pílula sem repetir a tabela.
 */
const CLASSE_PILULA: Record<StatusEtapa, string> = {
  concluida: 'border-concluido/25 bg-concluido/10 text-concluido-tinta',
  em_andamento: 'border-andamento/30 bg-andamento/12 font-semibold text-andamento-tinta',
  pausada: 'border-atencao/30 bg-atencao/12 text-atencao-tinta',
  atribuida: 'border-border bg-card text-foreground',
  // Dispensada é a única cinza COM traço: ela não vai acontecer, e o risco diz
  // isso sem precisar de legenda.
  dispensada: 'border-border bg-muted/60 text-muted-foreground line-through',
  pendente: 'border-border bg-transparent text-muted-foreground',
  // As duas fases do vídeo do MASTER. Aparecem AQUI de verdade — a fita do
  // card mostra todas as etapas do caso, e o vídeo é uma delas mesmo com o
  // fluxo dele morando na seção. Sem estas linhas o vídeo em alteração
  // pareceria pendente na fita, escondendo trabalho em curso.
  em_alteracao: 'border-atencao/30 bg-atencao/15 font-semibold text-atencao-tinta',
  pronto_para_entrega: 'border-pronto-borda bg-pronto-fundo font-semibold text-pronto',
}

/**
 * "Sarah", "Sarah › Bruna", ou nada.
 *
 * Só primeiro nome: na TV, "Sarah Fernandes de Oliveira" empurra a etapa
 * seguinte para fora da linha e o que se ganha é sobrenome que ninguém usa
 * para falar de alguém no corredor.
 *
 * Aparece só onde há trabalho acontecendo — atribuída, em andamento ou
 * pausada. Concluída não mostra quem fez: isso é histórico, e vive no detalhe.
 */
function ResponsavelDaEtapa({
  etapa,
  larguraMaxima,
}: {
  etapa: EtapaQuadro
  /** Teto do nome, em classe do Tailwind: a fita completa e o resumo compacto têm espaços diferentes. */
  larguraMaxima: string
}) {
  /*
   * PAUSADO ganha a palavra, não o nome (06/09/2026, pedido do gestor).
   *
   * Numa pílula âmbar, o nome respondia "de quem é" quando a pergunta que a
   * cor levanta é "o que houve". Quem varre o Quadro de longe precisa achar o
   * trabalho parado; o nome está a um toque de distância, na linha da etapa
   * dentro do card, e a seção REELS já chamava esse estado assim — agora as
   * duas telas dizem a mesma palavra para o mesmo estado.
   */
  if (etapa.status === 'pausada') {
    return (
      <span className={clsx('truncate rounded-full bg-current/12 px-1.5 py-px text-xs font-semibold', larguraMaxima)}>
        Pausado
      </span>
    )
  }

  const trabalhando = etapa.status === 'atribuida' || etapa.status === 'em_andamento'
  if (!trabalhando || !etapa.responsavelNome) return null

  const proximo = etapa.proximoResponsavelNome ? primeiroNome(etapa.proximoResponsavelNome) : null

  /*
   * ATRIBUÍDA É VERMELHA E PULSA (15/09/2026, segundo pedido do gestor no dia).
   * É o trabalho que tem dona e ainda não começou — e a dona precisa achar o
   * próprio nome de longe. O porquê do vermelho está em PilulaAtribuida.
   */
  if (etapa.status === 'atribuida') {
    return (
      <PilulaAtribuida
        nome={etapa.responsavelNome}
        exibido={primeiroNome(etapa.responsavelNome)}
        proximo={proximo}
        larguraMaxima={larguraMaxima}
      />
    )
  }

  /*
   * O RESPONSÁVEL EM DESTAQUE (15/09/2026, pedido do gestor) — EM ANDAMENTO.
   *
   * Até aqui o nome era um chip no MESMO tom da pílula (`bg-current/12`): num
   * card branco, "Jana" sumia ao lado de "Entrada", e a pergunta que o gestor
   * faz ao olhar o Quadro — de quem é isto agora — não se respondia de longe.
   *
   * O que entrou (proposta escolhida, com um pouco mais de peso):
   *   - INICIAIS NUM CÍRCULO SÓLIDO AZUL. É o elemento de maior contraste da
   *     linha e se reconhece antes de se ler. A letra usa a cor do CARD, não
   *     branco fixo: no tema escuro o azul do andamento é claro, e branco sobre
   *     ele não se lê. O anel da cor do card descola o círculo da pílula.
   *   - O NOME EM NEGRITO EXTRA, na cor principal do texto, e não no tom da
   *     pílula — é aí que está o ganho de contraste de verdade.
   *   - Na rendição, o próximo vem discreto depois do "›": quem trabalha agora é
   *     quem precisa ser achado; quem assume depois é informação secundária.
   *
   * A atribuída tinha o mesmo desenho na cor da marca até o gestor pedir mais
   * destaque para ela — ver o bloco acima.
   *
   * Só primeiro nome: na TV, "Sarah Fernandes de Oliveira" empurra a etapa
   * seguinte para fora da linha. As iniciais saem do nome COMPLETO, então duas
   * "Ana" diferentes continuam distinguíveis pelo círculo.
   */
  return (
    <span className="inline-flex min-w-0 items-center gap-1" title={etapa.responsavelNome}>
      <span
        aria-hidden="true"
        className="inline-flex size-5 flex-shrink-0 items-center justify-center rounded-full bg-andamento text-[10px] leading-none font-bold tracking-wide text-card ring-2 ring-card"
      >
        {iniciais(etapa.responsavelNome)}
      </span>
      <span className={clsx('truncate text-[13px] font-extrabold text-foreground', larguraMaxima)}>
        {primeiroNome(etapa.responsavelNome)}
        {proximo && <span className="font-semibold text-muted-foreground"> › {proximo}</span>}
      </span>
    </span>
  )
}

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome
}

/**
 * O ponto dentro da pílula.
 *
 * Passou a herdar a cor por `currentColor`, em vez de ter a própria tabela: a
 * pílula já carrega o estado na cor do texto, e duas tabelas para a mesma
 * informação divergem na primeira vez que alguém mexer numa só.
 *
 * O que ele ainda faz sozinho é a FORMA: cheio quando há algo acontecendo,
 * vazado quando não. Numa TV a quatro metros o disco cheio contra o vazado se
 * distingue quando a cor já não se distingue.
 */
function Marcador({ status }: { status: StatusEtapa }) {
  const comum = 'size-2 flex-shrink-0 rounded-full'

  if (status === 'em_andamento') {
    // O único anel pulsando da tela é o trabalho em curso — e é o que o olho
    // tem que achar primeiro ao entrar na sala.
    return (
      <span
        className={clsx(comum, 'bg-current ring-2 ring-current/25 motion-safe:animate-pulse')}
        aria-hidden="true"
      />
    )
  }

  if (status === 'pendente') {
    return <span className={clsx(comum, 'border-2 border-current opacity-40')} aria-hidden="true" />
  }

  return <span className={clsx(comum, 'bg-current')} aria-hidden="true" />
}

/**
 * O CARTÃO COMPACTO — uma linha por faixa, só o estado atual.
 *
 * Existe para o modo TV e para nada mais. O cartão inteiro mede 266px, dos
 * quais 148px são a fita das três faixas com todas as etapas; num dia de treze
 * casos isso dá quase três telas de rolagem numa tela que está pendurada na
 * parede e que ninguém vai rolar. O pedido do gestor foi literal: "o principal
 * é ter todos os cards à vista".
 *
 * O QUE SE PERDE, E POR QUE PODE SE PERDER. A fita completa mostra as sete ou
 * oito etapas do caso; aqui aparece UMA por faixa. De longe, ler oito pílulas
 * por cartão não acontece de qualquer forma — o olho procura "o que está
 * rolando agora", e é exatamente essa a única etapa que sobra. O resto não
 * sumiu: abrir o cartão devolve a fita inteira e o detalhe.
 *
 * O CONTADOR FICA. Ele é o que diz que existe mais coisa além da etapa
 * mostrada — sem ele, uma faixa com "Nascimento" pareceria ter uma etapa só, e
 * o resumo mentiria por omissão.
 *
 * E O QUE JÁ FOI EDITADO TAMBÉM (30/12/2026, pedido do gestor). A regra de UMA
 * etapa por faixa escondia a edição pronta: com o parto feito e o B+F por fazer,
 * a TV dizia "Foto" pendente, e o mesmo parto foi importado e editado duas
 * vezes. Em edição e reels, o pronto aparece em verde com o PC, e o que falta em
 * amarelo ao lado. Faixa sem nada pronto continua com uma pílula só.
 *
 * O NOME DE QUEM ESTÁ NELA FICA. Numa sala com a TV ligada, "quem está nisso"
 * é metade da pergunta; o relógio correndo, não — ele exige leitura de
 * precisão que essa distância não permite, e vive no cartão aberto.
 */
export function ResumoDasTrilhas({ etapas }: PropsTrilhasDoCaso) {
  if (etapas.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {faixasDoCaso(etapas).map((f) =>
        f.etapas.length === 0 ? null : <ResumoDaFaixa key={f.faixa} {...f} />,
      )}
    </div>
  )
}

function ResumoDaFaixa({ faixa, etapas, porVir }: FaixaDeEtapas) {
  const faltam = etapas.filter((e) => rodadaQueFalta(e, etapas))
  // A que falta já tem a pílula amarela; aqui fica a atual que não é ela.
  const atual = etapaAtualDaFaixa(etapas.filter((e) => !faltam.includes(e)))
  const acabou = !atual && faltam.length === 0 && porVir.length === 0
  const prontas = acabou ? [] : edicoesProntas({ faixa, etapas, porVir })
  const blocoDaAtual =
    atual && temOutraRodada(atual, etapas, porVir) ? rotuloDaRodada(atual.tipo, atual.rodada) : null
  // Com "Foto Parto" em verde ao lado, repetir "Foto" só gastaria a linha.
  const soOBloco = blocoDaAtual !== null && prontas.some((p) => p.tipo === atual?.tipo)
  const feitas = etapas.filter((e) => e.status === 'concluida').length

  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
      {/* O rótulo da faixa é calha, não dado: diz ONDE o estado ao lado
          acontece, e some do olho assim que a pessoa aprende a ordem — que é
          sempre a mesma.

          MESMO CORPO do rótulo da fita completa (11px), e não menor. A altura
          do cartão compacto vem de mostrar MENOS coisa, não de mostrar a
          mesma coisa em corpo menor: esta tela é lida a metros de distância, e
          encolher tipografia aqui desfaria justamente o motivo de o modo TV
          existir. */}
      <span className={clsx('rotulo-sobrescrito', COR_FAIXA)}>
        {ROTULO_FAIXA_CURTO[faixa]}
      </span>

      {prontas.map((pronta) => (
        <PilulaPronta
          key={`${pronta.tipo}-${pronta.rodada ?? 'tudo'}`}
          pronta={pronta}
          faixa={faixa}
        />
      ))}

      {atual && (
        <span
          className={clsx(
            'inline-flex min-w-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-sm',
            CLASSE_PILULA[atual.status],
          )}
        >
          <Marcador status={atual.status} />
          <span className="truncate font-semibold">
            {faixa === 'reels' ? (
              rotuloDaRodada(atual.tipo, atual.rodada)
            ) : soOBloco ? (
              blocoDaAtual
            ) : (
              <>
                {ROTULO_ETAPA[atual.tipo]}
                {blocoDaAtual && <span className="ml-1 font-normal">{blocoDaAtual}</span>}
              </>
            )}
          </span>
          {/* A FASE TAMBÉM NO MODO TV (28/09/2026). Aqui ela é o ponto: o
              pedido nasceu de a gestão olhar a tela da sala e não saber em que
              pé o trabalho estava. O resumo compacto mostra a etapa ATUAL de
              cada faixa, e é justamente dela que a pergunta é feita. */}
          {atual.faseCampo && (
            <span className="truncate rounded-full bg-current/12 px-1.5 py-px text-xs font-semibold">
              {ROTULO_FASE_CAMPO_CURTO[atual.faseCampo]}
            </span>
          )}
          <PcDaEtapa etapa={atual} />
          <ResponsavelDaEtapa etapa={atual} larguraMaxima="max-w-[7rem]" />
        </span>
      )}

      {faltam.map((e) => (
        <PilulaFalta
          key={e.id}
          tipo={e.tipo}
          rodada={e.rodada}
          estacao={e.estacao}
          comEtapa={false}
        />
      ))}
      {porVir.map((r) => (
        <PilulaFalta key={`${r.tipo}-${r.rodada}`} {...r} comEtapa={false} />
      ))}

      {acabou && (
        // Faixa inteira resolvida. Não é uma etapa, é a ausência delas — por
        // isso texto e não pílula de etapa: a forma diferente evita que
        // alguém procure no card uma etapa chamada "tudo feito".
        <span className="inline-flex items-center gap-1.5 rounded-full border border-concluido/25 bg-concluido/10 px-2 py-0.5 text-sm font-semibold text-concluido-tinta">
          <Marcador status="concluida" />
          feito
        </span>
      )}

      <span className="flex-shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
        {feitas}/{etapas.length + porVir.length}
      </span>
    </span>
  )
}
