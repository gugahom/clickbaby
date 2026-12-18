import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BotaoCopiar } from '@/components/ui/BotaoCopiar'
import { Botao } from '@/components/ui/Botao'
import { usePodeVenda } from '../podeVenda'
import { formatarMoeda } from '@/lib/formato'
import { corrigirVendedorDaVenda, invalidarVendas, useVendaDoCaso } from '../api/useVendaDoCaso'
import { useQuemVende } from '../api/useQuemVende'
import { VendedorDaLinha } from './VendedorDaLinha'
import { alternativaNoCartao, rotuloDaLinha, sufixoDoValor } from '../lib/vendas'

/**
 * O VALOR VENDIDO E O CONTRATO, PARA LER (14/10/2026, pedido do gestor: "quando
 * o administrativo clica para confirmar a entrega, ele já teria aqui o valor
 * para realizar a cobrança" — e o contrato "para ele consultar").
 *
 * Aparece no detalhe do parto no Calendário e na confirmação da entrega. Para
 * quem não pode ver (a fotógrafa), NÃO APARECE: a RLS já devolveria vazio, e um
 * bloco "nada lançado" mentiria para ela sobre o caso.
 */
export function VendaDoCaso({
  casoId,
  ondeLancar,
  aoLancar,
}: {
  casoId: string
  ondeLancar?: string
  /** Abre o lançamento ali mesmo (DialogoLancarVenda) — o botão só aparece com ele. */
  aoLancar?: () => void
}) {
  const pode = usePodeVenda()
  const { data, error, isPending } = useVendaDoCaso(casoId, pode)
  const queryClient = useQueryClient()
  const { gestao, vendedores } = useQuemVende()
  const [trocando, setTrocando] = useState<string | null>(null)
  const [erroDaTroca, setErroDaTroca] = useState<string | null>(null)
  if (!pode) return null

  // A gestão corrige QUEM VENDEU direto aqui (18/12/2026): um toque, com evento
  // no histórico — sem abrir o formulário para mudar um nome.
  function trocarVendedor(vendaId: string, pessoaId: string) {
    setErroDaTroca(null)
    setTrocando(vendaId)
    corrigirVendedorDaVenda(vendaId, pessoaId)
      .catch((e: unknown) => setErroDaTroca(e instanceof Error ? e.message : 'Não deu para trocar quem vendeu.'))
      .finally(() => {
        setTrocando(null)
        void invalidarVendas(queryClient)
      })
  }

  return (
    <section className="rounded-md border border-border px-3 py-2.5" aria-label="Venda do caso">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">
          Venda <span className="font-normal text-muted-foreground">· interno</span>
        </span>
        {data && data.linhas.length > 0 && (
          <span className="text-sm font-extrabold tabular-nums">{formatarMoeda(data.total)}</span>
        )}
      </div>

      {isPending && <p className="mt-1 text-xs text-muted-foreground">Carregando…</p>}
      {error && <p className="mt-1 text-xs font-semibold text-atrasado">Não deu para carregar a venda: {error.message}</p>}

      {data && (
        <>
          {data.linhas.length > 0 ? (
            <ul className="mt-1.5 space-y-0.5 text-sm">
              {data.linhas.map((l) => (
                // AS DUAS CONDIÇÕES, como o vendedor passa ao cliente (27/10/2026):
                // "R$ 1.490,00 no Pix", e embaixo "ou até 6x de R$ 265,00 no cartão".
                <li key={l.id} className="flex justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-muted-foreground">{rotuloDaLinha(l)}</span>
                    <VendedorDaLinha
                      vendedorId={l.vendidoPorId}
                      nome={l.vendidoPorNome}
                      vendedores={gestao ? vendedores : []}
                      ocupado={trocando === l.id}
                      onEscolher={(id) => trocarVendedor(l.id, id)}
                    />
                  </span>
                  <span className="flex-shrink-0 text-right tabular-nums">
                    <span className="font-semibold text-foreground">{formatarMoeda(l.valor)}</span>
                    {sufixoDoValor(l) && <span className="ml-1 text-xs text-muted-foreground">{sufixoDoValor(l)}</span>}
                    {alternativaNoCartao(l) && (
                      <span className="block text-xs text-muted-foreground">{alternativaNoCartao(l)}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">
              Nenhum valor lançado{ondeLancar ? ` — ${ondeLancar}` : ''}.
            </p>
          )}

          {erroDaTroca && <p className="mt-1 text-xs font-semibold text-atrasado">{erroDaTroca}</p>}

          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2 text-sm">
            {data.contrato ? (
              <>
                <a
                  href={data.contrato}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-marca hover:underline"
                >
                  Abrir o contrato ↗
                </a>
                <BotaoCopiar texto={data.contrato} />
              </>
            ) : (
              <span className="text-xs text-muted-foreground">Sem link do contrato.</span>
            )}
            {aoLancar && (
              <Botao variante="contorno" className="ml-auto" onClick={aoLancar}>
                Lançar venda
              </Botao>
            )}
          </div>
        </>
      )}
    </section>
  )
}
