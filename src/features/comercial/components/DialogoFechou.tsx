import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { Dialogo } from '@/components/ui/Dialogo'
import { FecharVendaDialogo } from '@/features/calendario/components/FormularioDoCaso'
import { useCasoEditavel } from '@/features/calendario/api/useCalendario'
import { useCadastros } from '@/features/quadro/api/useCadastros'
import { invalidarVendas, salvarVendaDoCaso, usePrecoDoPacote, useVendaDoCaso } from '@/features/vendas/api/useVendaDoCaso'
import { useQuemVende } from '@/features/vendas/api/useQuemVende'
import { EditorDaVenda } from '@/features/vendas/components/EditorDaVenda'
import { VENDA_INTOCADA, mudancaDaVenda, tabelaAplicavel, type EstadoDaVenda } from '@/features/vendas/lib/vendas'
import {
  useCasosParecidos,
  useMarcarGanho,
  useMarcarGanhoSemCaso,
  useVendedorDoFechamento,
  type CasoParecido,
} from '../api/useLeads'
import { diaCurto, nomeDoLead, type Lead } from '../lib/leads'

/**
 * "FECHOU" (24/11/2026, fase B). Antes de criar o caso, a agenda: enquanto o
 * Google e o CRM convivem, a mesma família pode já estar lá — o vendedor marcou
 * antes, ou o parto virou BIRTH. Sem caso parecido, o formulário abre direto;
 * com, quem fecha escolhe LIGAR a um deles ou criar o caso novo. O sistema não
 * liga sozinho por nome parecido (seção 7 do CLAUDE.md).
 *
 * Criar é `fechar_lead`, pelo formulário do Calendário (`FecharVendaDialogo`):
 * caso, venda, contrato e lead numa transação. Ligar é `marcar_lead_ganho` —
 * e, como no fechamento, cobra a venda do pacote quando o caso ainda não a
 * tem, menos no BIRTH, que é feito antes da venda. O contrato é opcional.
 */
export function DialogoFechou({ lead, onFechar }: { lead: Lead; onFechar: () => void }) {
  // O lead da planilha com a importação em teste não chega perto da agenda: nem
  // procura caso parecido (ligar a um escreveria venda e contrato num caso de
  // verdade), nem abre o formulário que cria o caso.
  if (lead.loteEmTeste) return <DialogoFechouEmTeste lead={lead} onFechar={onFechar} />
  return <DialogoFechouComCaso lead={lead} onFechar={onFechar} />
}

/**
 * FECHOU, COM A IMPORTAÇÃO EM TESTE (01/12/2026). A preocupação do usuário era
 * exatamente esta — lead que ainda não é certo enchendo a agenda —, então o
 * gesto aqui só marca a venda no CRM. O banco garante o mesmo (`fechar_lead` e
 * `marcar_lead_ganho` com caso recusam o lead de lote em teste).
 */
function DialogoFechouEmTeste({ lead, onFechar }: { lead: Lead; onFechar: () => void }) {
  const marcar = useMarcarGanhoSemCaso()
  const [erro, setErro] = useState<string | null>(null)
  return (
    <Dialogo
      titulo="Marcar a venda"
      rotuloConfirmar={marcar.isPending ? 'Marcando…' : 'Marcar como fechado'}
      ocupado={marcar.isPending}
      erro={erro}
      onCancelar={onFechar}
      onConfirmar={() => {
        setErro(null)
        marcar.mutate(
          { leadId: lead.id },
          { onSuccess: onFechar, onError: (e) => setErro(e instanceof Error ? e.message : String(e)) },
        )
      }}
    >
      <div className="space-y-3 text-sm">
        <p>
          <span className="font-semibold">{nomeDoLead(lead)}</span> veio da planilha, e a importação ainda está{' '}
          <span className="font-semibold">em teste</span>.
        </p>
        <p className="rounded-lg bg-muted px-3 py-2 text-muted-foreground">
          Fechar aqui <span className="font-semibold text-foreground">não cria caso na agenda</span> nem mexe em
          nenhum atendimento — só marca o lead como fechado no CRM. Quando o comercial passar a usar o CRM de
          verdade, a gestão libera a importação e o Fechou volta a criar o caso.
        </p>
      </div>
    </Dialogo>
  )
}

function DialogoFechouComCaso({ lead, onFechar }: { lead: Lead; onFechar: () => void }) {
  const parecidos = useCasosParecidos(lead.id)
  const [passo, setPasso] = useState<'escolher' | 'novo' | CasoParecido>('escolher')

  const novo = (
    <FecharVendaDialogo
      lead={{
        id: lead.id,
        maeNome: lead.maeNome,
        bebeNome: lead.bebeNome,
        maternidadeId: lead.maternidadeId,
        dpp: lead.dpp,
        interesseNewBorn: lead.interesseNewBorn,
      }}
      onFechado={onFechar}
      onFechar={onFechar}
    />
  )

  if (parecidos.isPending) {
    return (
      <Dialogo titulo="Fechar a venda" rotuloConfirmar="Fechar" soFechar onConfirmar={onFechar} onCancelar={onFechar}>
        <p className="text-sm text-muted-foreground">Procurando a família na agenda…</p>
      </Dialogo>
    )
  }

  // Sem parecido — ou sem conseguir procurar —, o caminho é o caso novo: a
  // busca é ajuda, não porta.
  if (passo === 'novo' || parecidos.isError || parecidos.data.length === 0) return novo
  if (passo !== 'escolher') return <DialogoLigar lead={lead} caso={passo} onLigado={onFechar} onVoltar={() => setPasso('escolher')} />

  return (
    <Dialogo
      titulo="Esta família já está na agenda?"
      rotuloConfirmar="Não é nenhum — criar o caso"
      onConfirmar={() => setPasso('novo')}
      onCancelar={onFechar}
    >
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {parecidos.data.length === 1 ? 'Achamos um caso' : `Achamos ${parecidos.data.length} casos`} com o mesmo nome
          de mãe perto da DPP de <span className="font-semibold text-foreground">{nomeDoLead(lead)}</span>. Se for ele,
          ligue o lead ao caso em vez de criar outro.
        </p>
        <ul className="space-y-2">
          {parecidos.data.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setPasso(c)}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-border px-3 py-2 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-marca"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">
                    {c.maeNome}
                    {c.bebeNome && c.bebeNome !== 'BEBÊ' ? ` / ${c.bebeNome}` : ''}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[diaCurto(c.dia), c.pacote ?? 'sem pacote', c.maternidade].filter(Boolean).join(' · ')}
                    {c.situacao === 'encerrado' ? ' · entregue' : ''}
                  </span>
                </span>
                <span className="text-sm font-semibold text-marca">Ligar</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Dialogo>
  )
}

function DialogoLigar({
  lead,
  caso,
  onLigado,
  onVoltar,
}: {
  lead: Lead
  caso: CasoParecido
  onLigado: () => void
  onVoltar: () => void
}) {
  const queryClient = useQueryClient()
  const ligar = useMarcarGanho()
  const editavel = useCasoEditavel(caso.id)
  const cadastros = useCadastros(true)
  const atual = useVendaDoCaso(caso.id, true)
  const { creditaveis } = useQuemVende()
  // Na repescagem a venda é de quem a faz. Ligar lança a venda pela porta avulsa,
  // que só a gestão usa no nome de outra pessoa: para os outros é de quem fecha.
  const dono = useVendedorDoFechamento(lead.id)
  const padrao = dono.data && creditaveis.has(dono.data.id) ? dono.data : null
  const preco = usePrecoDoPacote(editavel.data?.pacoteId ?? null, editavel.data?.maternidadeId ?? null, true)
  const [estado, setEstado] = useState<EstadoDaVenda>(VENDA_INTOCADA)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const slug = cadastros.data?.pacotes.find((p) => p.id === editavel.data?.pacoteId)?.slug ?? ''
  // O BIRTH é feito sem contrato, para tentar a venda depois: ligar a ele não
  // cobra nada (é o "virou BIRTH" da planilha).
  const ehBirth = slug.startsWith('birth')
  const tabela = atual.data ? tabelaAplicavel(preco.preco, atual.data.linhas, estado) : null
  const venda = mudancaDaVenda(estado, atual.data?.contrato ?? null, {
    tabela,
    entraSozinho: true,
    linhas: atual.data?.linhas ?? [],
    creditaveis,
    padrao: padrao?.id ?? null,
  })
  const m = venda.mudanca
  const temPacote =
    (atual.data?.linhas.some((l) => l.item === 'pacote' && !(m?.removidas ?? []).includes(l.id)) ?? false) ||
    (m?.novas.some((n) => n.item === 'pacote') ?? false)
  const carregando = atual.isPending || editavel.isPending || cadastros.isPending || dono.isPending
  const falta = [
    venda.falta,
    !ehBirth && !temPacote && 'o valor do pacote na venda',
  ].filter(Boolean) as string[]
  const mudouVenda =
    m !== null &&
    (m.novas.length > 0 || m.removidas.length > 0 || (m.corrigidas ?? []).length > 0 || m.contrato !== undefined)

  async function confirmar() {
    if (m === null) return
    setErro(null)
    setSalvando(true)
    try {
      // Primeiro a venda (se mudou), depois o lead: se a ligação falhar, a venda
      // já está no caso e tentar de novo não a lança em dobro.
      if (mudouVenda) await salvarVendaDoCaso(caso.id, m, 'so_venda')
      await ligar.mutateAsync({ leadId: lead.id, casoId: caso.id })
      onLigado()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não deu para ligar o lead ao caso.')
    } finally {
      void invalidarVendas(queryClient)
      setSalvando(false)
    }
  }

  return (
    <Dialogo
      titulo="Ligar ao caso da agenda"
      rotuloConfirmar={salvando ? 'Ligando…' : 'Fechar com este caso'}
      confirmarDesabilitado={carregando || falta.length > 0}
      ocupado={salvando}
      erro={erro}
      largo
      onConfirmar={() => void confirmar()}
      onCancelar={onVoltar}
    >
      <div className="space-y-3">
        <div className="rounded-xl bg-muted/50 px-3 py-2.5 text-sm">
          <p className="font-semibold">
            {caso.maeNome}
            {caso.bebeNome && caso.bebeNome !== 'BEBÊ' ? ` / ${caso.bebeNome}` : ''}
          </p>
          <p className="text-xs text-muted-foreground">
            {[diaCurto(caso.dia), caso.pacote ?? 'sem pacote', caso.maternidade].filter(Boolean).join(' · ')}
          </p>
        </div>
        <p className="text-sm text-muted-foreground">
          O lead de <span className="font-semibold text-foreground">{nomeDoLead(lead)}</span> fecha ligado a este caso.
          {ehBirth
            ? ' Como é um BIRTH, a venda e o contrato podem ficar para depois.'
            : ' A venda do pacote precisa estar no caso; o contrato pode ficar para depois.'}
        </p>
        <EditorDaVenda
          inicial={atual.data}
          carregando={atual.isPending}
          estado={estado}
          onMudar={setEstado}
          tabela={tabela}
          entraSozinho
          padrao={padrao}
        />
        {falta.length > 0 && !carregando && (
          <p className={clsx('text-sm font-semibold', venda.falta ? 'text-atrasado' : 'text-muted-foreground')}>
            Falta {falta.join(', ')}.
          </p>
        )}
      </div>
    </Dialogo>
  )
}
