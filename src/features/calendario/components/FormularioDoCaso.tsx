import { useState, type ReactNode } from 'react'
import clsx from 'clsx'
import { CampoTexto } from '@/components/ui/CampoTexto'
import { Dialogo } from '@/components/ui/Dialogo'
import { Dropdown } from '@/components/ui/Dropdown'
import { EditorDeTexto } from '@/components/ui/EditorDeTexto'
import { pacotesDaLista, useCadastros } from '@/features/quadro/api/useCadastros'
import {
  useAutorizacaoDaMaternidade,
  useCasoEditavel,
  useCriarCaso,
  useEditarCasoDoCalendario,
  useFecharLead,
  type CasoEditavel,
} from '../api/useCalendario'
import { corDoGoogle, corDoParto } from '../lib/coresGoogle'
import { emBrasilia, rotuloDoDia } from '../lib/datas'
import { CLASSE_TERMO, EXPLICACAO_TERMO, OPCOES_TERMO, ROTULO_TERMO, termoSugerido } from '@/features/quadro/lib/termo'
import { IconeCheck } from '@/components/ui/icones'
import type { TermoStatus } from '@/features/quadro/types'
import { usePodeVenda } from '@/features/vendas/podeVenda'
import { usePrecoDoPacote, useVendaDoCaso } from '@/features/vendas/api/useVendaDoCaso'
import { useQuemVende } from '@/features/vendas/api/useQuemVende'
import { useVendedorDoFechamento } from '@/features/comercial/api/useLeads'
import { EditorDaVenda } from '@/features/vendas/components/EditorDaVenda'
import { VENDA_INTOCADA, mudancaDaVenda, tabelaAplicavel, type EstadoDaVenda } from '@/features/vendas/lib/vendas'

/**
 * O CASO PELO CALENDÁRIO — criar (30/09/2026, pedido do gestor: "criar casos
 * através do calendário (…) com o que já sabemos que é necessário para criar os
 * casos") e editar (mesmo dia, "poder editar").
 *
 * É O TÍTULO DO GOOGLE VIRADO FORMULÁRIO. A equipe escreve na agenda
 * "MÃE/BEBÊ - PACOTE - MATERNIDADE", com "+ NEW BORN" quando há New Born — e
 * cada pedaço virou um campo. A diferença é que pacote e maternidade aqui são
 * ESCOLHIDOS, não digitados (seção 6): o parser do sync precisa adivinhar
 * "BABY RELS" e, quando não consegue, o caso vira rascunho pendente. Daqui ele
 * sai sempre inteiro, com o checklist certo.
 *
 * LISTA COM BUSCA, e não pílulas (segunda volta do gestor): digitar "hs" e
 * ver HSC e HNSG é mais rápido que caçar a pílula entre dezessete — e a busca
 * só FILTRA, o valor continua escolhido de uma lista fechada. Cada opção traz
 * a bolinha da cor que ela dá no Google.
 *
 * A COR VEM SOZINHA, pela regra do cadastro (BIRTH é tomate; o resto segue a
 * maternidade), e o formulário a mostra antes de salvar, junto com o título
 * que vai aparecer no Google — quem cria vê o evento como a equipe vai vê-lo.
 *
 * EDITAR abre com o caso como ele está, e o que mudar vai para o evento do
 * Google no ciclo seguinte do sync (`editar_caso`). O New Born só se marca —
 * desfazer é na seção dele, que dispensa a etapa. ARRASTAR um item no
 * calendário abre este formulário já com o dia e a hora do lugar onde ele foi
 * solto: nada muda sem a pessoa conferir e salvar.
 *
 * EM DUAS COLUNAS, TUDO À VISTA (30/09/2026, pedido do gestor: "não gosto de
 * ele ficar extenso verticalmente e ter que ter um scroll"). À esquerda, o que
 * é o TÍTULO do evento — quem, pacote, onde, quando — e a prévia do Google; à
 * direita, o que se soma a ele — adicionais, termo e observações. No celular
 * as duas empilham, como antes.
 *
 * O TERMO DE IMAGEM JÁ NO CADASTRO (mesmo pedido): a pergunta mora também na
 * confirmação da entrega, e quem já sabe a resposta ao marcar o parto não
 * precisa esperar o fim do caso. É opcional aqui — sem resposta, a
 * confirmação continua cobrando — e o BIRTH abre em "Sem contrato", como lá.
 *
 * O VALOR VENDIDO E O LINK DO CONTRATO (14/10/2026, pedido do gestor), numa
 * faixa de largura inteira embaixo das duas colunas — e deixando claro que NÃO
 * vão para o Google: é informação interna, que a RLS esconde das fotógrafas. Ver
 * `features/vendas`.
 */
export interface Proposta {
  dia: string
  /** Nulo = manter a hora que o caso já tem. */
  hora: string | null
}

export function NovoCasoDialogo({
  diaInicial,
  onCriado,
  onFechar,
}: {
  diaInicial: string
  onCriado: (dia: string) => void
  onFechar: () => void
}) {
  return <FormularioDoCaso proposta={{ dia: diaInicial, hora: null }} onPronto={onCriado} onFechar={onFechar} />
}

/**
 * O LEAD QUE FECHOU (24/11/2026, fase B do CRM): o formulário abre com o que o
 * lead já sabe — mãe, bebê, maternidade, DPP, interesse em New Born — e salvar
 * cria o caso, a venda e o contrato e fecha o lead, numa transação
 * (`fechar_lead`). Aqui a linha do PACOTE é obrigatória (decisão do usuário);
 * no Calendário segue opcional. O CONTRATO é opcional nos dois desde 30/12/2026
 * (pedido do gestor): a venda fecha antes de ele existir.
 */
export interface LeadParaFechar {
  id: string
  maeNome: string
  bebeNome: string | null
  maternidadeId: string | null
  dpp: string | null
  interesseNewBorn: boolean
}

export function FecharVendaDialogo({
  lead,
  onFechado,
  onFechar,
}: {
  lead: LeadParaFechar
  onFechado: () => void
  onFechar: () => void
}) {
  return <FormularioDoCaso lead={lead} proposta={null} onPronto={onFechado} onFechar={onFechar} />
}

/** Carrega o caso como está no banco e abre o formulário nele. */
export function EditarCasoDialogo({
  casoId,
  proposta,
  onPronto,
  onFechar,
}: {
  casoId: string
  proposta: Proposta | null
  onPronto: (dia: string) => void
  onFechar: () => void
}) {
  const caso = useCasoEditavel(casoId)
  if (!caso.data) {
    return (
      <Dialogo
        titulo="Editar caso"
        rotuloConfirmar="Fechar"
        soFechar
        erro={caso.error ? caso.error.message : null}
        onConfirmar={onFechar}
        onCancelar={onFechar}
      >
        {!caso.error && <p className="text-sm text-muted-foreground">Carregando o caso…</p>}
      </Dialogo>
    )
  }
  return <FormularioDoCaso caso={caso.data} proposta={proposta} onPronto={onPronto} onFechar={onFechar} />
}

function FormularioDoCaso({
  caso,
  lead,
  proposta,
  onPronto,
  onFechar,
}: {
  caso?: CasoEditavel
  lead?: LeadParaFechar
  proposta: Proposta | null
  onPronto: (dia: string) => void
  onFechar: () => void
}) {
  const cadastros = useCadastros(true)
  const criar = useCriarCaso()
  const editar = useEditarCasoDoCalendario()
  const fechar = useFecharLead()
  const antes = caso?.previsaoEm ? emBrasilia(caso.previsaoEm) : null
  const [maeNome, setMaeNome] = useState(caso?.maeNome ?? lead?.maeNome.toUpperCase() ?? '')
  // "BEBÊ" é o que o sync grava quando o título não tem nome (o título precisa
  // da barra): no formulário, é o campo vazio.
  const [bebeNome, setBebeNome] = useState(
    caso?.bebeNome && caso.bebeNome !== 'BEBÊ' ? caso.bebeNome : (lead?.bebeNome?.toUpperCase() ?? ''),
  )
  const [pacoteId, setPacoteId] = useState(caso?.pacoteId ?? '')
  const [maternidadeId, setMaternidadeId] = useState(caso?.maternidadeId ?? lead?.maternidadeId ?? '')
  const [dia, setDia] = useState(proposta?.dia ?? antes?.dia ?? lead?.dpp ?? '')
  // Hora a definir abre com o campo vazio — a meia-noite guardada não é hora.
  const [hora, setHora] = useState(proposta?.hora ?? (caso?.semHora ? '' : (antes?.hora ?? '')))
  // OS TRÊS DE QUANDO (14/10/2026, o gestor: "a data provável do parto, o
  // horário de chegada e o horário previsto de nascimento"): o DIA é a DPP, a
  // HORA é a do internamento, e o NASCIMENTO previsto mora em `cesarea_em`.
  const [nascimento, setNascimento] = useState(caso?.cesareaEm ? emBrasilia(caso.cesareaEm).hora : '')
  const [observacao, setObservacao] = useState(caso?.observacao ?? '')
  const [clickHome, setClickHome] = useState(caso?.clickHome ?? lead?.interesseNewBorn ?? false)
  const [fotolivro, setFotolivro] = useState(caso?.temFotolivro ?? false)
  // O termo ESCOLHIDO; enquanto ninguém tocou, vale o do caso ou a sugestão do
  // pacote (BIRTH = sem contrato), que acompanha a troca de pacote.
  const [termoEscolhido, setTermoEscolhido] = useState<TermoStatus | null | undefined>(undefined)
  const [erro, setErro] = useState<string | null>(null)
  const ocupado = criar.isPending || editar.isPending || fechar.isPending
  const podeVenda = usePodeVenda()
  const { creditaveis } = useQuemVende()
  // DE QUEM É A VENDA, fechando um lead (30/12/2026): na repescagem, de quem a faz.
  const donoDaVenda = useVendedorDoFechamento(lead?.id ?? null)
  const vendaAtual = useVendaDoCaso(caso?.id ?? null, podeVenda)
  const [estadoDaVenda, setEstadoDaVenda] = useState<EstadoDaVenda>(VENDA_INTOCADA)
  // O PREÇO DA TABELA (27/10/2026), pelo pacote e pela maternidade escolhidos.
  // No caso NOVO, salvar é lançar: o pacote da tabela entra sem o "+". No
  // "Editar caso", quem só foi trocar a hora não lança venda sem querer.
  const preco = usePrecoDoPacote(pacoteId || null, maternidadeId || null, podeVenda)
  const vendaCarregada = caso === undefined || vendaAtual.data !== undefined
  const tabelaDaVenda = vendaCarregada
    ? tabelaAplicavel(preco.preco, vendaAtual.data?.linhas ?? [], estadoDaVenda)
    : null
  const venda = podeVenda
    ? mudancaDaVenda(estadoDaVenda, vendaAtual.data?.contrato ?? null, {
        tabela: tabelaDaVenda,
        entraSozinho: caso === undefined,
        linhas: vendaAtual.data?.linhas ?? [],
        creditaveis,
        padrao: donoDaVenda.data?.id ?? null,
      })
    : null

  const pacote = cadastros.data?.pacotes.find((p) => p.id === pacoteId)
  // O MASTER + ÁLBUM já traz o Foto/Livro: a caixa aparece marcada e presa.
  const livroNoPacote = pacote ? /ALBUM/.test(pacote.nome.normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase()) : false
  const termo =
    termoEscolhido !== undefined ? termoEscolhido : (caso?.termo ?? termoSugerido(pacote?.slug ?? null))
  const maternidade = cadastros.data?.maternidades.find((m) => m.id === maternidadeId)
  // A AUTORIZAÇÃO DA MATERNIDADE (10/12/2026, pedido do gestor): o campo só
  // aparece na maternidade que a pede (a marca do cadastro, hoje a HNSG).
  // Enquanto ninguém digitou, vale o link que o caso já tem.
  const pedeAutorizacao = maternidade?.pede_autorizacao === true
  const autorizacaoAtual = useAutorizacaoDaMaternidade(caso?.id ?? null, caso !== undefined)
  const [autorizacaoDigitada, setAutorizacao] = useState<string | undefined>(undefined)
  const autorizacao = (autorizacaoDigitada ?? autorizacaoAtual.data ?? '').trim()
  const autorizacaoInvalida = pedeAutorizacao && autorizacao !== '' && !/^https?:\/\/\S+$/i.test(autorizacao)
  // EVENTO e NEWBORN (30/09/2026) não são parto: o evento guarda "EVENTO" como
  // mãe e o NOME do evento no lugar do bebê, e nenhum dos dois leva adicional.
  const ehEvento = pacote?.nome === 'EVENTO'
  const ehNewborn = pacote?.nome === 'NEWBORN'
  const ehParto = !ehEvento && !ehNewborn
  // O SEGUNDO HORÁRIO (22/10/2026, pedido do gestor): no parto é o nascimento
  // previsto; no EVENTO, o término ("o evento tem hora para começar e às vezes
  // tem hora para fechar"). Os dois moram em `cesarea_em` — ver useCalendario.
  const temSegundoHorario = ehParto || ehEvento
  const nascimentoNoDiaSeguinte = nascimento !== '' && hora !== '' && nascimento < hora
  const maeEfetiva = ehEvento ? 'EVENTO' : maeNome
  const temBarra = maeEfetiva.includes('/') || bebeNome.includes('/')
  const falta = [
    !ehEvento && maeNome.trim() === '' && 'o nome da mãe',
    ehEvento && bebeNome.trim() === '' && 'o nome do evento',
    !pacote && 'o pacote',
    !maternidade && 'a maternidade',
    dia === '' && 'o dia',
    autorizacaoInvalida && 'um link válido na autorização da maternidade (começando com https://)',
    venda?.falta,
    // No FECHAMENTO a venda do pacote é obrigatória (o banco também recusa).
    lead && venda?.mudanca && !venda.mudanca.novas.some((n) => n.item === 'pacote') && 'o valor do pacote na venda',
  ].filter(Boolean) as string[]
  const trocouPacote = caso?.pacoteId != null && pacoteId !== caso.pacoteId
  const horaAntes = caso?.semHora ? '' : (antes?.hora ?? '')
  const mudouQuando = antes !== null && (dia !== antes.dia || hora !== horaAntes)

  // O mesmo formato que o sync escreve no Google (evento-do-caso.ts) — aqui só
  // para MOSTRAR; quem escreve de verdade é o sync.
  const sigla = maternidade?.sigla ?? 'MATERNIDADE'
  const bebeTitulo = bebeNome.trim().toUpperCase() || 'BEBÊ'
  const titulo = ehEvento
    ? `EVENTO/${bebeNome.trim().toUpperCase() || 'NOME DO EVENTO'} - ${sigla}`
    : ehNewborn
      ? `NEWBORN/${maeNome.trim().toUpperCase() || 'MÃE'}/${bebeTitulo} - ${sigla}`
      : `${maeNome.trim().toUpperCase() || 'MÃE'}/${bebeTitulo} - ${pacote?.nome ?? 'PACOTE'}${
          clickHome ? ' + NEW BORN' : ''
        } - ${sigla}`
  const cor = corDoGoogle(pacote?.cor_calendar ?? maternidade?.cor_calendar)

  function salvar() {
    if (falta.length > 0 || temBarra) return
    setErro(null)
    const dados = {
      maeNome: maeEfetiva,
      bebeNome,
      pacoteId,
      maternidadeId,
      dia,
      hora,
      nascimento: temSegundoHorario ? nascimento : '',
      observacao,
      // DESMARCAR TIRA (30/11/2026): no "Editar caso" o que vai ao banco é o
      // estado da caixa, e falso dispensa o adicional. Por isso o EVENTO e o
      // NEWBORN, que não mostram as caixas, mandam o que o caso já tinha — e o
      // Foto/Livro do pacote vai marcado, porque é assim que ele aparece.
      clickHome: ehParto ? clickHome : (caso?.clickHome ?? false),
      fotolivro: ehParto ? fotolivro || livroNoPacote : (caso?.temFotolivro ?? false),
      termo,
      venda: venda?.mudanca ?? undefined,
      // Só vai quando alguém mexeu no campo, e só na maternidade que o mostra.
      autorizacao: pedeAutorizacao && autorizacaoDigitada !== undefined ? autorizacao || null : undefined,
    }
    const feito = caso
      ? editar.mutateAsync({ ...dados, casoId: caso.id, termoAntes: caso.termo })
      : lead && venda?.mudanca
        ? fechar.mutateAsync({ ...dados, leadId: lead.id, venda: venda.mudanca })
        : criar.mutateAsync(dados)
    feito
      .then(() => onPronto(dia))
      .catch((e: unknown) =>
        setErro(e instanceof Error ? e.message : caso ? 'Não deu para salvar o caso.' : 'Não deu para criar o caso.'),
      )
  }

  const rotuloConfirmar = caso
    ? editar.isPending
      ? 'Salvando…'
      : 'Salvar'
    : lead
      ? fechar.isPending
        ? 'Fechando…'
        : 'Fechar e criar o caso'
      : criar.isPending
        ? 'Criando…'
        : 'Criar caso'
  const quandoChega = !caso
    ? ' · entra na agenda em até um minuto.'
    : caso.noGoogle
      ? ' · a agenda acompanha em até um minuto.'
      : ' · este caso não tem evento no Google, então a mudança fica só aqui.'

  return (
    <Dialogo
      titulo={caso ? 'Editar caso' : lead ? 'Fechar a venda' : 'Novo caso'}
      rotuloConfirmar={rotuloConfirmar}
      confirmarDesabilitado={falta.length > 0 || temBarra || cadastros.isPending}
      ocupado={ocupado}
      erro={erro}
      largo
      onConfirmar={salvar}
      onCancelar={onFechar}
    >
      <div className="grid gap-x-6 gap-y-4 md:grid-cols-[minmax(0,8fr)_minmax(0,6fr)]">
        {/* O TÍTULO DO EVENTO: quem, pacote, onde, quando — e como fica no Google. */}
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {!ehEvento && <CampoTexto rotulo="Mãe" valor={maeNome} aoMudar={setMaeNome} autoFocus={!caso && !lead} />}
            {ehEvento ? (
              <CampoTexto rotulo="Nome do evento" valor={bebeNome} aoMudar={setBebeNome} ajuda="Ex.: MKT, 60 ANOS, ENFERMAGEM." />
            ) : (
              <CampoTexto rotulo="Bebê" valor={bebeNome} aoMudar={setBebeNome} opcional ajuda="Sem nome ainda? Deixe vazio." />
            )}
          </div>
          {temBarra && <p className="text-sm font-semibold text-atrasado">O nome não pode ter barra (/): ela separa mãe e bebê na agenda.</p>}

          <div className="grid gap-3 sm:grid-cols-2">
            <Escolha
              rotulo="Pacote"
              valor={pacoteId}
              aoMudar={setPacoteId}
              carregando={cadastros.isPending}
              buscarPor="Buscar pacote"
              opcoes={pacotesDaLista(cadastros.data?.pacotes ?? [], caso?.pacoteId).map((p) => ({
                valor: p.id,
                rotulo: p.nome,
                cor: p.cor_calendar,
              }))}
            />
            <Escolha
              rotulo="Maternidade"
              valor={maternidadeId}
              aoMudar={setMaternidadeId}
              carregando={cadastros.isPending}
              buscarPor="Buscar maternidade"
              opcoes={(cadastros.data?.maternidades ?? []).map((m) => ({
                valor: m.id,
                rotulo: `${m.sigla} — ${m.nome}`,
                cor: m.cor_calendar,
              }))}
            />
          </div>
          {pedeAutorizacao && (
            <CampoTexto
              rotulo="Autorização maternidade"
              type="url"
              valor={autorizacaoDigitada ?? autorizacaoAtual.data ?? ''}
              aoMudar={setAutorizacao}
              opcional
              ajuda={
                autorizacaoInvalida
                  ? 'O link precisa começar com https:// e não ter espaço.'
                  : caso !== undefined && autorizacaoAtual.isPending
                    ? 'Carregando o link do caso…'
                    : `Link do documento de autorização da ${maternidade?.sigla ?? 'maternidade'}.`
              }
            />
          )}
          {trocouPacote && (
            <p className="rounded-xl bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              Trocar o pacote acrescenta as etapas que faltam no caso. As que ele já tem ficam — se alguma não vai
              acontecer, dispense no Quadro.
            </p>
          )}

          {/* A fileira se mede pela COLUNA, não pela janela (`@container`): com
              espaço, os três lado a lado; apertada, a DPP ganha a linha inteira e
              os dois horários dividem a de baixo — senão o rótulo da DPP quebra e
              a data sai cortada no campo. */}
          <div className="@container">
            <div
              className={clsx(
                'grid items-start gap-3',
                temSegundoHorario
                  ? 'grid-cols-2 @lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]'
                  : 'grid-cols-2',
              )}
            >
              <div className={temSegundoHorario ? 'col-span-2 @lg:col-span-1' : undefined}>
                <CampoTexto
                  rotulo={ehParto ? 'Data provável do parto' : ehEvento ? 'Data do evento' : 'Dia'}
                  type="date"
                  valor={dia}
                  aoMudar={setDia}
                  {...(dia ? { ajuda: rotuloDoDia(dia) } : {})}
                />
              </div>
              {/* Rótulos CURTOS: com "previsto" e "(opcional)" eles quebravam em duas
                  linhas e desalinhavam os três campos. O "previsto" mora na ajuda. */}
              <CampoTexto
                rotulo={ehParto ? 'Internamento' : ehEvento ? 'Início' : 'Hora prevista'}
                type="time"
                valor={hora}
                aoMudar={setHora}
                ajuda={
                  temSegundoHorario
                    ? hora === ''
                      ? 'Previsto · a definir'
                      : 'Previsto · hora do evento'
                    : hora === ''
                      ? 'A definir: dia inteiro.'
                      : 'Apague para deixar a definir.'
                }
              />
              {temSegundoHorario && (
                <CampoTexto
                  rotulo={ehEvento ? 'Término' : 'Nascimento'}
                  type="time"
                  valor={nascimento}
                  aoMudar={setNascimento}
                  ajuda={
                    nascimentoNoDiaSeguinte
                      ? 'Previsto · no dia seguinte'
                      : ehEvento
                        ? 'Opcional · fim no Google'
                        : 'Previsto'
                  }
                />
              )}
            </div>
          </div>
          {mudouQuando && antes && (
            <p className="text-xs font-semibold text-foreground">
              Antes: {rotuloDoDia(antes.dia)}, {horaAntes ? `às ${horaAntes}` : 'hora a definir'}.
            </p>
          )}

          <div className="rounded-xl bg-muted/50 px-3 py-2.5 text-sm">
            <div className="text-xs font-semibold text-muted-foreground">
              {caso ? 'O evento no Google Calendar vai ficar assim:' : 'Vai aparecer no Google Calendar assim:'}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span
                className="size-3 flex-shrink-0 rounded-full border border-border"
                style={{ backgroundColor: corDoParto(pacote?.cor_calendar ?? maternidade?.cor_calendar).hex }}
                aria-hidden="true"
              />
              <span className="min-w-0 truncate font-semibold text-foreground">{titulo}</span>
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {cor ? `Cor ${cor.nome}` : 'Cor padrão da agenda'}
              {pacote?.cor_calendar ? ' (regra do pacote)' : maternidade?.cor_calendar ? ' (regra da maternidade)' : ''}
              {quandoChega}
            </div>
          </div>
        </div>

        {/* O QUE SE SOMA AO CASO: adicionais, termo, observações. */}
        <div className="space-y-3">
          {!ehEvento && !ehNewborn && (
            <div className="grid gap-2 sm:grid-cols-2">
              {/* OS DOIS SAEM TAMBÉM (30/11/2026, pedido do gestor: "a gente fazer
                  também os downgrades do pacote, quando tem uma desistência"). Até
                  aqui a caixa ficava presa depois de marcada; desmarcar agora
                  dispensa a etapa ao salvar, e a linha de ajuda diz isso antes. */}
              <Marcador
                rotulo="New Born"
                marcado={clickHome}
                travado={false}
                aoMudar={setClickHome}
                aviso={caso?.clickHome === true && !clickHome}
                ajuda={
                  caso?.clickHome === true
                    ? clickHome
                      ? 'No caso — desmarque se a família desistiu.'
                      : 'Ao salvar, o New Born sai do caso.'
                    : 'Click Home vendido junto'
                }
              />
              <Marcador
                rotulo="Foto/Livro"
                marcado={fotolivro || livroNoPacote}
                travado={livroNoPacote}
                aoMudar={setFotolivro}
                aviso={caso?.temFotolivro === true && !fotolivro && !livroNoPacote}
                ajuda={
                  livroNoPacote
                    ? 'Já vem no pacote — para tirar, troque o pacote.'
                    : caso?.temFotolivro === true
                      ? fotolivro
                        ? 'No caso — desmarque se a família desistiu.'
                        : 'Ao salvar, o Foto/Livro sai do caso.'
                      : 'Fotolivro vendido junto'
                }
              />
            </div>
          )}

          <fieldset>
            <legend className="text-sm font-medium">
              Termo de imagem <span className="font-normal text-muted-foreground">(opcional)</span>
            </legend>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {OPCOES_TERMO.map((t) => {
                const ativo = termo === t
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={ativo}
                    // Tocar no marcado desmarca: "ninguém perguntou ainda" é
                    // uma resposta válida no cadastro.
                    onClick={() => setTermoEscolhido(ativo ? null : t)}
                    // O desenho do seletor da confirmação de entrega (`SeletorDeTermo`),
                    // com um ✓ na escolhida: "Sem contrato" é neutro, e sem o ✓
                    // marcado e desmarcado quase não se distinguiam.
                    className={clsx(
                      'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border px-3 text-sm font-bold transition-colors',
                      ativo
                        ? clsx('border-transparent', CLASSE_TERMO[t])
                        : 'border-border text-muted-foreground hover:bg-muted',
                    )}
                  >
                    {ativo && <IconeCheck className="size-4 flex-shrink-0" />}
                    {ROTULO_TERMO[t]}
                  </button>
                )
              })}
            </div>
            <span className="mt-1 block text-xs text-muted-foreground">
              {termo === null
                ? 'Sem resposta, a confirmação da entrega continua perguntando.'
                : `${EXPLICACAO_TERMO[termo]}${caso?.termo && termo !== caso.termo ? ` Antes: ${ROTULO_TERMO[caso.termo]}.` : ''}`}
            </span>
          </fieldset>

          {/* <div> e não <label>: um rótulo sem `for` aciona o primeiro
              controle de dentro, e aqui ele seria o botão de negrito. */}
          <div>
            <span className="text-sm font-medium">
              Observações <span className="font-normal text-muted-foreground">(opcional)</span>
            </span>
            <EditorDeTexto
              valor={observacao}
              onMudar={setObservacao}
              rotulo="Observações"
              linhas={ehEvento || ehNewborn ? 6 : 4}
            />
            <span className="mt-1 block text-xs text-muted-foreground">
              {!caso || caso.criadoPeloSistema
                ? 'Vai na descrição do evento no Google, com a formatação.'
                : 'Fica no sistema. A descrição do evento no Google é da equipe e não muda.'}
            </span>
          </div>
        </div>

        {/* A VENDA EM LARGURA INTEIRA, numa fileira: dentro de uma das colunas
            ela empurrava o formulário para a rolagem que o gestor pediu para
            não ter. */}
        {podeVenda && (
          <div className="md:col-span-2">
            <EditorDaVenda
              inicial={vendaAtual.data}
              carregando={caso !== undefined && vendaAtual.isPending}
              estado={estadoDaVenda}
              onMudar={setEstadoDaVenda}
              tabela={tabelaDaVenda}
              entraSozinho={caso === undefined}
              padrao={donoDaVenda.data ?? null}
            />
          </div>
        )}

        {falta.length > 0 && !temBarra && (
          <p className="text-xs text-muted-foreground md:col-span-2">Falta {falta.join(', ')}.</p>
        )}
      </div>
    </Dialogo>
  )
}

/** Uma caixa de marcar do tamanho de um alvo de dedo, com uma linha de ajuda. */
function Marcador({
  rotulo,
  marcado,
  travado,
  aoMudar,
  ajuda,
  aviso = false,
}: {
  rotulo: string
  marcado: boolean
  travado: boolean
  aoMudar: (v: boolean) => void
  ajuda: string
  /** Desmarcado num caso que o tinha: ao salvar, o adicional sai. */
  aviso?: boolean
}) {
  return (
    <label
      className={clsx(
        'flex min-h-11 items-center gap-3 rounded-xl border px-3 py-1.5',
        travado ? 'cursor-default' : 'cursor-pointer',
        aviso ? 'border-atencao/60 bg-atencao/10' : 'border-border',
      )}
    >
      <input
        type="checkbox"
        checked={marcado}
        disabled={travado}
        onChange={(e) => aoMudar(e.target.checked)}
        className="size-5 flex-shrink-0 accent-marca"
      />
      <span className="min-w-0 text-sm leading-tight">
        <span className="block font-semibold text-foreground">{rotulo}</span>
        <span className={clsx('block text-xs', aviso ? 'font-semibold text-atencao-tinta' : 'text-muted-foreground')}>
          {ajuda}
        </span>
      </span>
    </label>
  )
}

/**
 * Uma lista fechada com busca (o `Dropdown` da casa, `buscavel`). A bolinha de
 * cada opção é a cor que ela dá no Google; sem regra, só o contorno — a cor
 * padrão da agenda.
 */
function Escolha({
  rotulo,
  valor,
  aoMudar,
  opcoes,
  carregando,
  buscarPor,
}: {
  rotulo: string
  valor: string
  aoMudar: (v: string) => void
  opcoes: { valor: string; rotulo: string; cor: string | null }[]
  carregando: boolean
  buscarPor: string
}) {
  const bolinha = (cor: string | null): ReactNode => (
    <span
      className="block size-3 rounded-full border border-border"
      style={{ backgroundColor: cor ? corDoParto(cor).hex : 'transparent' }}
      aria-hidden="true"
    />
  )
  return (
    // <div> e não <label>, como no editor de cadastro: um label envolvendo o
    // botão do gatilho abriria a lista ao tocar no rótulo.
    <div>
      <span className="text-sm font-medium">{rotulo}</span>
      <div className="mt-1.5">
        <Dropdown
          buscavel
          larguraCheia
          placeholderBusca={buscarPor}
          rotulo={carregando ? 'Carregando…' : `Escolha ${rotulo.toLowerCase() === 'pacote' ? 'o pacote' : 'a maternidade'}`}
          desabilitado={carregando}
          selecionado={valor || undefined}
          onEscolher={(item) => aoMudar(item.id)}
          itens={opcoes.map((o) => ({ id: o.valor, rotulo: o.rotulo, icone: bolinha(o.cor) }))}
        />
      </div>
    </div>
  )
}
