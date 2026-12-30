import { useState } from 'react'
import clsx from 'clsx'
import { Alerta } from '@/components/ui/Alerta'
import { IconeCheck } from '@/components/ui/icones'
import { formatarMoeda } from '@/lib/formato'
import { useTelas } from '@/features/auth/telas'
import { useConferirVenda, useVendasParaConferir, type VendaParaConferir } from '../api/useConferencia'
import { useCrm } from '../crm/contexto'
import { diaCurto } from '../lib/leads'

/**
 * CONFERIR QUEM VENDEU (30/12/2026, o gestor: "as vendas dela estão sendo
 * registradas para o Guilherme (…) quando é repescagem, tem que ser da
 * Valerie"). As vendas que parecem da repescagem e estão no nome de outra
 * pessoa, com o motivo de cada uma estar aqui.
 *
 * NADA MUDA SOZINHO (decisão do gestor): é uma a uma, com dois botões — passar
 * para quem faz a repescagem, ou "está certo". Os dois tiram a linha da lista, e
 * a troca recalcula o ranking e a meta da semana em que a venda foi lançada.
 */
export function ConferirVendas() {
  const gestao = useTelas().has('equipe')
  const { pessoas } = useCrm()
  const vendas = useVendasParaConferir(gestao)
  const conferir = useConferirVenda()
  const [erro, setErro] = useState<string | null>(null)
  const repescagem = pessoas.filter((p) => p.fazRepescagem && p.podeReceber)

  function responder(casoId: string, pessoaId: string | null) {
    setErro(null)
    conferir.mutate({ casoId, pessoaId }, { onError: (e) => setErro(e instanceof Error ? e.message : String(e)) })
  }

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 md:px-8 md:py-8">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight md:text-[28px]">Conferir vendas</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Vendas que parecem ser da repescagem e estão no nome de outra pessoa. Passe para quem vendeu, ou confirme que
          está certo — as próximas já entram no nome de quem faz a repescagem.
        </p>
      </header>

      {erro && (
        <div className="mt-4">
          <Alerta onFechar={() => setErro(null)}>{erro}</Alerta>
        </div>
      )}

      {!gestao ? (
        <Vazio titulo="Só a gestão confere as vendas." />
      ) : vendas.isPending ? (
        <p className="py-16 text-center text-sm text-muted-foreground">Procurando…</p>
      ) : vendas.isError ? (
        <div className="mt-4">
          <Alerta>Não foi possível carregar as vendas: {vendas.error.message}</Alerta>
        </div>
      ) : repescagem.length === 0 ? (
        <Vazio
          titulo="Ninguém está marcado para a repescagem."
          texto="Marque quem a faz em Ajustes → Distribuição, e as vendas aparecem aqui."
        />
      ) : vendas.data.length === 0 ? (
        <Vazio titulo="Nada para conferir." texto="Toda venda da repescagem está no nome de quem a faz." />
      ) : (
        <ul className="mt-6 divide-y divide-border overflow-hidden rounded-painel border border-border bg-card shadow-cartao">
          {vendas.data.map((v) => (
            <li key={v.casoId} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
              <div className="min-w-0 flex-1 basis-72">
                <p className="font-bold break-words">
                  {v.maeNome}
                  {v.bebeNome && v.bebeNome !== 'BEBÊ' ? ` / ${v.bebeNome}` : ''}
                </p>
                <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">
                  {[
                    v.maternidade,
                    v.dpp && `DPP ${diaCurto(v.dpp)}`,
                    `venda de ${diaCurto(v.lancadaEm)}`,
                    formatarMoeda(v.total),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <p className="mt-1.5 text-sm">
                  Vendido por <span className="font-semibold">{v.vendidoPorNome}</span> — {motivo(v)}.
                </p>
                {!v.ligado && (
                  <p className="mt-1 text-xs font-semibold text-atencao-tinta">
                    O lead foi achado pelo nome, pela maternidade e pela DPP. Confira se é a mesma família.
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {repescagem.map((p) => (
                  <Resposta key={p.id} cheio ocupado={conferir.isPending} onClick={() => responder(v.casoId, p.id)}>
                    Passar para {p.nome.split(/\s+/)[0]}
                  </Resposta>
                ))}
                <Resposta ocupado={conferir.isPending} onClick={() => responder(v.casoId, null)}>
                  Está certo
                </Resposta>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Por que a venda está na lista, em palavras. */
function motivo(v: VendaParaConferir): string {
  const sinais = [
    v.fechouDepoisDaDpp && 'fechou depois da DPP',
    v.repescagemFalou && 'a repescagem falou com a família',
    v.naPlanilha && 'a planilha tinha contato da repescagem',
  ].filter(Boolean)
  return sinais.join(', e ')
}

function Resposta({
  cheio = false,
  ocupado,
  onClick,
  children,
}: {
  cheio?: boolean
  ocupado: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      disabled={ocupado}
      onClick={onClick}
      className={clsx(
        'min-h-11 rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-60 md:min-h-10',
        cheio
          ? 'bg-acento-forte text-white hover:opacity-90'
          : 'border border-border bg-card hover:border-marca/40 hover:bg-marca-suave hover:text-marca',
      )}
    >
      {children}
    </button>
  )
}

function Vazio({ titulo, texto }: { titulo: string; texto?: string }) {
  return (
    <div className="mt-6 flex flex-col items-center rounded-painel border border-dashed border-border px-6 py-14 text-center">
      <span className="grid size-11 place-items-center rounded-full bg-concluido/12 text-concluido-tinta">
        <IconeCheck className="size-5" />
      </span>
      <p className="mt-3 font-bold">{titulo}</p>
      {texto && <p className="mt-1 text-sm text-muted-foreground">{texto}</p>}
    </div>
  )
}
