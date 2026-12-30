import { useState } from 'react'
import clsx from 'clsx'
import { Alerta } from '@/components/ui/Alerta'
import { useTelas } from '@/features/auth/telas'
import { emReais, metaDaSemana, segundaDaSemana, useDefinirMeta, useMetas } from '../api/useDesempenho'
import { useCrm } from '../crm/contexto'
import { diaCurto } from '../lib/leads'

/**
 * AS METAS DE VENDA (01/12/2026, pedido do gestor: "pode criar essa aba"). A
 * meta é SEMANAL e em R$, de cada vendedor e do time. Mudar vale desta
 * segunda-feira em diante — a semana que passou fica medida com a meta dela,
 * como a régua de pontos do relatório interno.
 *
 * TODO MUNDO DO COMERCIAL LÊ; SÓ A GESTÃO MUDA (telas Comercial e Equipe) — o
 * banco confere a mesma coisa em `definir_meta_de_venda`. Sem meta do time, o
 * Início usa a soma das metas de cada um.
 */
export function MetasDoCrm() {
  const telas = useTelas()
  const podeMudar = telas.has('equipe')
  const { pessoas, hoje } = useCrm()
  const metas = useMetas()
  const [erro, setErro] = useState<string | null>(null)
  const segunda = segundaDaSemana(hoje)
  const vendedores = pessoas.filter((p) => p.podeReceber)

  const soma = vendedores.reduce((s, p) => s + (metaDaSemana(metas.data ?? [], p.id, segunda) ?? 0), 0)

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 md:px-8 md:py-8">
      <header>
        <h1 className="text-2xl font-extrabold tracking-tight md:text-[28px]">Metas</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          A meta de venda da semana, em R$ — de segunda a domingo. Mudar vale desta semana (desde{' '}
          {diaCurto(segunda)}) em diante; as semanas que passaram ficam com a meta delas.
          {!podeMudar && ' Só a gestão muda as metas.'}
        </p>
      </header>

      {erro && (
        <div className="mt-4">
          <Alerta onFechar={() => setErro(null)}>{erro}</Alerta>
        </div>
      )}

      <section className="mt-6 overflow-hidden rounded-painel border border-border bg-card shadow-cartao">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-[15px] font-extrabold tracking-tight">Meta do time</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Sem ela, o Início usa a soma das metas de cada vendedor ({emReais(soma)} nesta semana).
          </p>
        </div>
        <LinhaDeMeta
          nome="Time"
          atual={metaDaSemana(metas.data ?? [], null, segunda)}
          podeMudar={podeMudar}
          onSalvar={(valor) => ({ pessoaId: null, valor })}
          onErro={setErro}
        />
      </section>

      <section className="mt-6 overflow-hidden rounded-painel border border-border bg-card shadow-cartao">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-[15px] font-extrabold tracking-tight">Meta de cada vendedor</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Só aparece quem tem a função Vendedor.</p>
        </div>
        {metas.isPending ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">Carregando…</p>
        ) : vendedores.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">Ninguém tem a tela Comercial ainda — conceda na Equipe.</p>
        ) : (
          <ul className="divide-y divide-border">
            {vendedores.map((p) => (
              <li key={p.id}>
                <LinhaDeMeta
                  nome={p.nome}
                  atual={metaDaSemana(metas.data ?? [], p.id, segunda)}
                  podeMudar={podeMudar}
                  onSalvar={(valor) => ({ pessoaId: p.id, valor })}
                  onErro={setErro}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function LinhaDeMeta({
  nome,
  atual,
  podeMudar,
  onSalvar,
  onErro,
}: {
  nome: string
  atual: number | null
  podeMudar: boolean
  onSalvar: (valor: number) => { pessoaId: string | null; valor: number }
  onErro: (e: string | null) => void
}) {
  const definir = useDefinirMeta()
  const [texto, setTexto] = useState('')
  const [salvo, setSalvo] = useState(false)
  const valor = lerReais(texto)
  const mudou = texto.trim() !== '' && valor !== null && valor !== (atual ?? 0)

  function salvar() {
    if (valor === null) return
    onErro(null)
    definir.mutate(onSalvar(valor), {
      onSuccess: () => {
        setTexto('')
        setSalvo(true)
        window.setTimeout(() => setSalvo(false), 2500)
      },
      onError: (e) => onErro(e instanceof Error ? e.message : String(e)),
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{nome}</p>
        <p className={clsx('text-xs', salvo ? 'font-semibold text-concluido-tinta' : 'text-muted-foreground')}>
          {salvo ? 'Meta salva.' : atual ? `${emReais(atual)} por semana` : 'Sem meta'}
        </p>
      </div>
      {podeMudar && (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (mudou) salvar()
          }}
        >
          <label className="flex h-11 items-center gap-1.5 rounded-xl border border-border bg-background px-3 focus-within:border-marca">
            <span className="text-sm text-muted-foreground">R$</span>
            <input
              inputMode="decimal"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={atual ? String(atual).replace('.', ',') : '0'}
              aria-label={`Meta semanal de ${nome}, em reais`}
              className="w-28 bg-transparent text-base tabular-nums outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={!mudou || definir.isPending}
            className="min-h-11 rounded-full bg-marca px-4 text-sm font-bold text-white hover:bg-marca-forte disabled:opacity-40"
          >
            {definir.isPending ? 'Salvando…' : 'Salvar'}
          </button>
        </form>
      )}
    </div>
  )
}

/** "5.000", "5000,50", "R$ 5.000" → 5000.5; nulo quando não é número. */
function lerReais(texto: string): number | null {
  const limpo = texto.replace(/[^\d,.]/g, '')
  if (!limpo) return null
  const normal = limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : limpo.replace(/\.(?=\d{3}(\D|$))/g, '')
  const n = Number(normal)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null
}
