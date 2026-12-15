import { Link } from 'react-router'
import { Botao } from '@/components/ui/Botao'
import { Dialogo } from '@/components/ui/Dialogo'
import { TextoFormatado } from '@/components/ui/TextoFormatado'
import { useAutorizacaoDaMaternidade, useCasoEditavel, useNoQuadro, type ItemDoCalendario } from '../api/useCalendario'
import { emBrasilia, rotuloDoDiaCompleto } from '../lib/datas'
import { aparencia } from '../lib/estilos'
import { useState } from 'react'
import { VendaDoCaso } from '@/features/vendas/components/VendaDoCaso'
import { DialogoLancarVenda } from '@/features/vendas/components/DialogoLancarVenda'
import { usePodeVenda } from '@/features/vendas/podeVenda'

/**
 * O DETALHE DE UM ITEM, ao tocar nele — o "Event Details" do exemplo.
 *
 * AS AÇÕES (30/09/2026, "poder editar, excluir"): no parto, EDITAR (adm) e
 * CANCELAR (atendimento ou adm); na hora marcada e na entrega combinada, MUDAR
 * O HORÁRIO. Quem pode o quê decide a página — aqui só aparece o botão que
 * veio. O prazo do pacote não tem ação: ele é conta, não combinado.
 *
 * O Google acompanha o que se faz no parto (ver `editar_caso` e a trigger
 * `marcar_caso_para_o_google`); enquanto não acompanhou, a linha de baixo diz.
 */
export interface AcoesDoDetalhe {
  onEditar?: () => void
  onCancelar?: () => void
  onMudarHorario?: () => void
}

const NO_GOOGLE = {
  enviando: 'Indo para o Google Calendar — entra em até um minuto.',
  atualizando: 'Atualizando o evento no Google Calendar — em até um minuto.',
}

export function DetalheDoItem({
  item,
  acoes,
  onFechar,
  semQuadro = false,
}: {
  item: ItemDoCalendario
  acoes: AcoesDoDetalhe
  onFechar: () => void
  /** Na Agenda do CRM: quem vende não tem o Quadro, e o link levaria de volta ao CRM. */
  semQuadro?: boolean
}) {
  const a = aparencia(item)
  const podeVenda = usePodeVenda()
  const [lancandoVenda, setLancandoVenda] = useState(false)
  const noQuadro = useNoQuadro(item.casoId)
  // O nascimento previsto e as observações só existem no parto — são do caso,
  // não da etapa.
  const caso = useCasoEditavel(item.tipo === 'parto' ? item.casoId : null)
  // A autorização da maternidade (10/12/2026): o link, se o caso tem um. A RLS
  // devolve vazio para quem não pode ver, e o bloco some.
  const autorizacao = useAutorizacaoDaMaternidade(item.casoId, item.tipo === 'parto')
  // NO PARTO, OS TRÊS DE QUANDO (14/10/2026, pedido do gestor): o dia do caso é a
  // DPP, a hora é a do internamento, e o nascimento previsto vem do caso.
  // EVENTO e NEWBORN também são "parto" no calendário, e ali nada disso vale.
  const ehEvento = item.tipo === 'parto' && item.pacote === 'EVENTO'
  const ehParto = item.tipo === 'parto' && !ehEvento && item.pacote !== 'NEWBORN'
  const nascimento = caso.data?.cesareaEm ? emBrasilia(caso.data.cesareaEm) : null
  // No EVENTO o segundo horário é o TÉRMINO (22/10/2026), na mesma coluna.
  const quando: [string, string | null][] = ehParto || ehEvento
    ? [
        [ehEvento ? 'Data do evento' : 'Data provável do parto', rotuloDoDiaCompleto(item.dia)],
        [ehEvento ? 'Início' : 'Internamento previsto', item.hora || 'a definir'],
        [
          ehEvento ? 'Término' : 'Nascimento previsto',
          nascimento
            ? nascimento.dia === item.dia
              ? nascimento.hora
              : `${nascimento.hora} · ${rotuloDoDiaCompleto(nascimento.dia)}`
            : null,
        ],
      ]
    : [['Quando', `${rotuloDoDiaCompleto(item.dia)}${item.hora ? `, às ${item.hora}` : item.tipo === 'parto' ? ' · hora a definir' : ' · dia todo'}`]]
  const linhas: [string, string | null][] = [
    ...quando,
    ['Maternidade', item.maternidade],
    // O PACOTE COM O QUE FOI VENDIDO JUNTO (26/10/2026, pedido do gestor): o
    // print deste quadro vai para a família depois da reserva, e ela precisa
    // ler "BASIC REELS + NEW BORN", o mesmo que o título do Google diz.
    ['Pacote', [item.pacote, ...(caso.data?.adicionais ?? [])].filter(Boolean).join(' + ') || null],
    ['Com quem', item.responsavel],
  ]
  const temAcao = acoes.onEditar ?? acoes.onCancelar ?? acoes.onMudarHorario
  return (
    <Dialogo titulo={item.nome} rotuloConfirmar="Fechar" fecharNoCanto onConfirmar={onFechar} onCancelar={onFechar}>
      <div className="space-y-4">
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold"
          style={a.cheio ? { backgroundColor: a.hex, color: a.texto } : { boxShadow: `inset 0 0 0 1.5px ${a.hex}` }}
        >
          {!a.cheio && <span className="size-2 rounded-full" style={{ backgroundColor: a.hex }} />}
          {item.titulo}
          {item.vencido && ' · vencido'}
        </span>
        <dl className="grid grid-cols-[10.5rem_1fr] gap-x-3 gap-y-2 text-sm">
          {linhas
            .filter((l): l is [string, string] => l[1] !== null && l[1] !== '')
            .map(([rotulo, valor]) => (
              <div key={rotulo} className="contents">
                <dt className="text-muted-foreground">{rotulo}</dt>
                <dd className="font-semibold text-foreground">{valor}</dd>
              </div>
            ))}
        </dl>
        {caso.data?.observacao && (
          <div className="rounded-xl bg-muted/50 px-3 py-2.5">
            <div className="text-xs font-semibold text-muted-foreground">Observações</div>
            <TextoFormatado valor={caso.data.observacao} className="mt-1 text-sm text-foreground" />
          </div>
        )}
        {autorizacao.data && (
          <div className="rounded-xl bg-muted/50 px-3 py-2.5">
            <div className="text-xs font-semibold text-muted-foreground">Autorização maternidade</div>
            <a
              href={autorizacao.data}
              target="_blank"
              rel="noreferrer"
              className="mt-1 block truncate text-sm font-semibold text-marca underline underline-offset-2"
            >
              Abrir o documento
            </a>
          </div>
        )}
        {/* O valor vendido e o contrato (14/10/2026): só no parto, e só para
            quem pode ver — o componente some para a fotógrafa. */}
        {/* LANÇAR ALI MESMO (20/10/2026): quem tem a tela Comercial lança sem
            precisar editar o caso, que é do adm. */}
        {item.tipo === 'parto' && (
          <VendaDoCaso casoId={item.casoId} {...(podeVenda ? { aoLancar: () => setLancandoVenda(true) } : {})} />
        )}
        {lancandoVenda && (
          <DialogoLancarVenda
            casoId={item.casoId}
            nome={item.nome}
            pacoteId={caso.data?.pacoteId ?? null}
            maternidadeId={caso.data?.maternidadeId ?? null}
            onFechar={() => setLancandoVenda(false)}
          />
        )}
        {item.google && (
          <p className="flex items-center gap-2 rounded-xl bg-muted/50 px-3 py-2 text-xs text-muted-foreground" role="status">
            <span className="size-2 flex-shrink-0 animate-pulse rounded-full bg-marca" aria-hidden="true" />
            {NO_GOOGLE[item.google]}
          </p>
        )}
        {temAcao && (
          <div className="flex flex-wrap gap-2">
            {acoes.onEditar && (
              <Botao variante="contorno" onClick={acoes.onEditar}>
                Editar caso
              </Botao>
            )}
            {acoes.onMudarHorario && (
              <Botao variante="contorno" onClick={acoes.onMudarHorario}>
                Mudar horário
              </Botao>
            )}
            {acoes.onCancelar && (
              <Botao variante="fantasma" className="text-atrasado" onClick={acoes.onCancelar}>
                {item.rascunho ? 'Descartar rascunho' : 'Cancelar caso'}
              </Botao>
            )}
          </div>
        )}
        {/* Só quando o caso ESTÁ no Quadro — ver useNoQuadro. */}
        {noQuadro.data && !semQuadro && (
          <Link
            to={`/?caso=${item.casoId}`}
            className="superficie-acento flex min-h-11 w-full items-center justify-center rounded-full text-sm font-bold text-white"
          >
            Abrir o caso no Quadro
          </Link>
        )}
      </div>
    </Dialogo>
  )
}
