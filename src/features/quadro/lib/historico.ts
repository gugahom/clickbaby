import { rotuloDoTipoDeLink } from './rotulos-de-link'
import {
  ROTULO_ETAPA,
  ROTULO_FASE_ALBUM,
  ROTULO_FASE_CAMPO,
  ROTULO_FASE_CLICK_HOME,
  ROTULO_FASE_VIDEO,
  type EtapaTipo,
  type FaseAlbum,
  type FaseCampo,
  type FaseClickHome,
  type FaseVideoMaster,
  type TermoStatus,
} from '../types'
import { ROTULO_TERMO } from './termo'
import { formatarData, formatarMoeda } from '@/lib/formato'
import { ROTULO_ITEM_DE_VENDA, type ItemDeVenda } from '@/features/vendas/lib/vendas'

export interface EventoHistorico {
  id: string
  tipo: string
  payload: Record<string, unknown> | null
  ocorrido_em: string
  pessoa: { nome: string } | null
}

/** Como a linha do histórico se apresenta: peso visual por importância do fato. */
export type TomEvento = 'marco' | 'normal' | 'alerta' | 'sistema'

export interface LinhaHistorico {
  id: string
  quando: string
  /** "Concluiu Nascimento", "Passou Banho para Ana" */
  acao: string
  /** Quem fez. Null nos eventos sem ator humano (trigger, sync). */
  quem: string | null
  tom: TomEvento
  detalhe?: string
}

function etapaDoPayload(payload: Record<string, unknown> | null): string | null {
  const tipo = payload?.['tipo']
  if (typeof tipo !== 'string') return null
  return ROTULO_ETAPA[tipo as EtapaTipo] ?? tipo
}

function texto(payload: Record<string, unknown> | null, chave: string): string | null {
  const valor = payload?.[chave]
  return typeof valor === 'string' && valor.trim() !== '' ? valor : null
}

/**
 * Traduz um evento do log em uma linha de histórico.
 *
 * O log é escrito para auditoria: tipo em snake_case, payload com uuid. Isso
 * não é linguagem de tela. Aqui vira frase — e a frase começa pelo VERBO, do
 * jeito que se conta o que aconteceu ("Concluiu Nascimento"), não pelo nome do
 * evento ("etapa_concluida").
 *
 * Tipo desconhecido não some nem quebra: vira o próprio nome com os underscores
 * trocados. Um evento novo no backend aparece no histórico no mesmo dia, feio
 * mas presente, em vez de sumir sem ninguém notar.
 */
export function descreverEvento(evento: EventoHistorico): LinhaHistorico {
  const etapa = etapaDoPayload(evento.payload)
  const quem = evento.pessoa?.nome ?? null

  const base = {
    id: evento.id,
    quando: evento.ocorrido_em,
    quem,
  }

  switch (evento.tipo) {
    case 'caso_criado_via_sync':
      return { ...base, acao: 'Caso criado pela agenda', tom: 'sistema' }
    case 'caso_atualizado_via_sync':
      return { ...base, acao: 'Caso atualizado pela agenda', tom: 'sistema' }
    case 'caso_cancelado_via_sync':
      return { ...base, acao: 'Cancelado pela agenda (card cinza)', tom: 'alerta' }
    case 'etapas_geradas':
      return { ...base, acao: 'Etapas geradas pelo pacote', tom: 'sistema' }

    case 'etapas_do_pacote_trocado': {
      // O pacote mudou e o checklist acompanhou. O NÚMERO importa aqui: é o que
      // explica por que apareceram cartões de trabalho que ninguém pediu.
      const quantas = Number(
        (evento.payload as Record<string, unknown> | null)?.['quantidade'] ?? 0,
      )
      return {
        ...base,
        acao: 'Pacote trocado — o checklist ganhou etapas',
        tom: 'sistema',
        ...(quantas > 0
          ? { detalhe: quantas === 1 ? '1 etapa nova' : quantas + ' etapas novas' }
          : {}),
      }
    }

    case 'etapa_iniciada':
      return { ...base, acao: `Iniciou ${etapa ?? 'a etapa'}`, tom: 'normal' }
    case 'etapa_pausada':
      return { ...base, acao: `Pausou ${etapa ?? 'a etapa'}`, tom: 'normal' }
    case 'etapa_retomada':
      return { ...base, acao: `Retomou ${etapa ?? 'a etapa'}`, tom: 'normal' }
    case 'etapa_concluida':
      return { ...base, acao: `Concluiu ${etapa ?? 'a etapa'}`, tom: 'marco' }

    case 'etapa_transferida': {
      const motivo = texto(evento.payload, 'motivo')
      return {
        ...base,
        acao: 'Passou a etapa para outra pessoa',
        tom: 'normal',
        ...(motivo ? { detalhe: motivo } : {}),
      }
    }

    case 'reels_adicionado':
      return { ...base, acao: 'Acrescentou a etapa de vídeo', tom: 'normal' }

    case 'caso_movido_para_uti':
      return { ...base, acao: 'Moveu para a UTI', tom: 'alerta', detalhe: 'O prazo de entrega parou de correr.' }
    case 'caso_retornou_da_uti': {
      const duracao = texto(evento.payload, 'duracao_uti')
      return {
        ...base,
        acao: 'Trouxe de volta da UTI',
        tom: 'normal',
        ...(duracao ? { detalhe: `Ficou ${duracao} na UTI.` } : {}),
      }
    }

    case 'entregavel_registrado': {
      const tipoLink = texto(evento.payload, 'tipo')
      return {
        ...base,
        acao: 'Registrou um link de entrega',
        tom: 'normal',
        ...(tipoLink ? { detalhe: rotuloDoTipoDeLink(tipoLink) } : {}),
      }
    }
    case 'entregavel_removido': {
      const motivo = texto(evento.payload, 'motivo')
      const tipoLink = texto(evento.payload, 'tipo')
      return {
        ...base,
        acao: 'Apagou um link de entrega',
        tom: 'alerta',
        ...(motivo
          ? { detalhe: `${tipoLink ? `${rotuloDoTipoDeLink(tipoLink)} · ` : ''}${motivo}` }
          : tipoLink
            ? { detalhe: rotuloDoTipoDeLink(tipoLink) }
            : {}),
      }
    }

    case 'caso_devolvido_ao_quadro': {
      const motivo = texto(evento.payload, 'motivo')
      return {
        ...base,
        acao: 'Devolveu o caso ao Quadro',
        tom: 'alerta',
        ...(motivo ? { detalhe: motivo } : {}),
      }
    }

    case 'caso_liberado_para_entrega':
      return {
        ...base,
        acao: 'Enviou o caso para Entregáveis',
        tom: 'marco',
      }

    case 'entrega_confirmada':
      return { ...base, acao: 'Confirmou a entrega e encerrou o caso', tom: 'marco' }

    case 'caso_cancelado': {
      const motivo = texto(evento.payload, 'motivo')
      return {
        ...base,
        acao: 'Cancelou o caso',
        tom: 'alerta',
        ...(motivo ? { detalhe: motivo } : {}),
      }
    }

    // O FOTO/LIVRO (21/09/2026). A ficha da seção mostra este histórico em
    // destaque, e "fase do album movida" cru ali seria o evento mais comum da
    // tela falando a língua do banco.
    case 'fase_do_album_movida': {
      const para = texto(evento.payload, 'para')
      const rotulo = para && para in ROTULO_FASE_ALBUM ? ROTULO_FASE_ALBUM[para as FaseAlbum] : null
      return {
        ...base,
        acao: rotulo ? `Moveu o Foto/Livro para “${rotulo}”` : 'Moveu o Foto/Livro',
        tom: para === 'entregue' ? 'marco' : 'normal',
      }
    }

    // O VÍDEO DO MASTER (21/09/2026), pela mesma razão do fotolivro: a ficha da
    // seção mostra este histórico, e o vídeo é o que mais se move nela.
    case 'video_master_movido': {
      const para = texto(evento.payload, 'para')
      const rotulo =
        para && para in ROTULO_FASE_VIDEO ? ROTULO_FASE_VIDEO[para as FaseVideoMaster] : null
      return {
        ...base,
        acao: rotulo ? `Moveu o vídeo para “${rotulo}”` : 'Moveu o vídeo',
        tom: para === 'concluida' ? 'marco' : 'normal',
      }
    }

    case 'video_enviado_para_entrega':
      return {
        ...base,
        acao:
          evento.payload?.['nos_links_do_caso'] === true
            ? 'Finalizou a edição do vídeo nos links do caso e mandou para Entregáveis'
            : 'Finalizou a edição do vídeo e mandou para Entregáveis',
        tom: 'marco',
      }

    case 'video_entregue':
      return { ...base, acao: 'Confirmou a entrega do vídeo', tom: 'marco' }

    // O caminho antigo (16/09 a 21/09/2026), que concluía o vídeo na hora.
    case 'video_master_finalizado':
      return { ...base, acao: 'Finalizou o vídeo', tom: 'marco' }

    case 'fotolivro_para_aprovacao':
      return { ...base, acao: 'Mandou o Foto/Livro para aprovação, com capa e link', tom: 'marco' }

    // O termo de uso de imagem (22/09/2026). O rótulo do valor vem de
    // ROTULO_TERMO, e não de uma segunda tabela de nomes aqui.
    case 'termo_registrado': {
      const termo = texto(evento.payload, 'termo')
      return {
        ...base,
        acao: termo
          ? `Registrou o termo de imagem: ${ROTULO_TERMO[termo as TermoStatus] ?? termo}`
          : 'Registrou o termo de imagem',
        tom: 'sistema',
      }
    }

    // A avaliação da família (28/09/2026): o caso sai de "Avaliação interna".
    case 'avaliacao_registrada':
      return { ...base, acao: 'Registrou a avaliação da família', tom: 'marco' }

    // A fase do trabalho de campo (28/09/2026). Tom normal: declarar que se
    // está a caminho ou no CCO é o trabalho andando, não um marco do caso — o
    // marco continua sendo a etapa concluir.
    case 'fase_de_campo_registrada': {
      const fase = texto(evento.payload, 'fase')
      const rotulo =
        fase && fase in ROTULO_FASE_CAMPO ? ROTULO_FASE_CAMPO[fase as FaseCampo] : null
      return {
        ...base,
        acao: rotulo ? `Marcou a fase: ${rotulo}` : 'Marcou a fase do trabalho',
        tom: 'normal',
      }
    }

    // O ensaio Click Home (22/09/2026).
    case 'click_home_do_contrato':
      return { ...base, acao: 'Contrato inclui o ensaio New Born', tom: 'sistema' }

    case 'fase_do_click_home_movida': {
      const para = texto(evento.payload, 'para')
      const rotulo =
        para && para in ROTULO_FASE_CLICK_HOME
          ? ROTULO_FASE_CLICK_HOME[para as FaseClickHome]
          : null
      return {
        ...base,
        acao: rotulo ? `Moveu o New Born para “${rotulo}”` : 'Moveu o New Born',
        tom: para === 'finalizado' ? 'marco' : 'normal',
      }
    }

    // O pagamento do New Born (13/10/2026).
    case 'pagamento_do_click_home_registrado': {
      const para = texto(evento.payload, 'para')
      return {
        ...base,
        acao:
          para === 'pago'
            ? 'Marcou o New Born como pago'
            : para === 'a_cobrar'
              ? 'Marcou o New Born como a cobrar'
              : 'Tirou a informação de pagamento do New Born',
        tom: 'normal',
      }
    }

    // O valor vendido e o contrato (14/10/2026). O histórico é lido pela
    // equipe inteira, e por isso o evento não traz valor nem link — a frase
    // diz QUE houve a venda, e o quanto fica onde só atendimento e adm leem.
    case 'venda_registrada':
    case 'venda_removida': {
      const item = texto(evento.payload, 'item')
      const rotulo = item && item in ROTULO_ITEM_DE_VENDA ? ROTULO_ITEM_DE_VENDA[item as ItemDeVenda] : null
      return {
        ...base,
        acao: `${evento.tipo === 'venda_registrada' ? 'Lançou o valor da venda' : 'Apagou o valor da venda'}${rotulo ? ` · ${rotulo}` : ''}`,
        tom: 'sistema',
      }
    }
    // Quem vendeu, corrigido pela gestão (18/12/2026). Os ids ficam no payload;
    // a frase não diz nomes nem valor.
    case 'venda_vendedor_corrigido': {
      const item = texto(evento.payload, 'item')
      const rotulo = item && item in ROTULO_ITEM_DE_VENDA ? ROTULO_ITEM_DE_VENDA[item as ItemDeVenda] : null
      return { ...base, acao: `Corrigiu quem vendeu${rotulo ? ` · ${rotulo}` : ''}`, tom: 'sistema' }
    }
    case 'contrato_definido':
      return {
        ...base,
        acao: evento.payload?.['trocou'] === true ? 'Trocou o link do contrato' : 'Informou o link do contrato',
        tom: 'sistema',
      }
    case 'contrato_removido':
      return { ...base, acao: 'Tirou o link do contrato', tom: 'sistema' }

    // Os anexos dos pedidos do cliente (13/10/2026).
    case 'anexo_adicionado':
    case 'anexo_removido': {
      const nome = texto(evento.payload, 'nome')
      return {
        ...base,
        acao: `${evento.tipo === 'anexo_adicionado' ? 'Anexou' : 'Apagou o anexo'} ${nome ? `“${nome}”` : 'um arquivo'} nos pedidos${etapa ? ` · ${etapa}` : ''}`,
        tom: 'normal',
      }
    }

    case 'click_home_para_escolha':
      return { ...base, acao: 'Mandou a galeria do New Born para escolha', tom: 'marco' }

    case 'caso_voltou_para_a_agenda': {
      const nova = texto(evento.payload, 'previsao_nova')
      const quando = nova ? formatarData(nova) : null
      return { ...base, acao: quando ? `Voltou o caso para a agenda · ${quando}` : 'Voltou o caso para a agenda', tom: 'marco' }
    }

    case 'click_home_enviado_a_familia':
      return { ...base, acao: 'Enviou a galeria do New Born à família', tom: 'marco' }

    case 'click_home_entregue':
      return { ...base, acao: 'Finalizou o New Born', tom: 'marco' }

    case 'fotolivro_enviado_ao_cliente':
      return { ...base, acao: 'Enviou a prova do Foto/Livro ao cliente', tom: 'marco' }

    // O ressarcimento da despesa (05/10/2026), marcado pelo financeiro.
    case 'despesa_ressarcida':
    case 'ressarcimento_desfeito': {
      const valor = evento.payload?.['valor']
      return {
        ...base,
        acao: evento.tipo === 'despesa_ressarcida' ? 'Marcou uma despesa como ressarcida' : 'Desfez o ressarcimento de uma despesa',
        tom: 'normal',
        ...(typeof valor === 'number' ? { detalhe: formatarMoeda(valor) } : {}),
      }
    }

    default:
      // Evento novo no backend: aparece feio, mas aparece.
      return { ...base, acao: evento.tipo.replace(/_/g, ' '), tom: 'sistema' }
  }
}
