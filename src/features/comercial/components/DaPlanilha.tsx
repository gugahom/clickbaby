import type { Json } from '@/types/database'
import { useRetratoDaPlanilha } from '../api/useImportacao'
import { estaAberto, type Lead } from '../lib/leads'

/**
 * O QUE A PLANILHA DIZIA (01/12/2026, a importação). As colunas da linha de
 * onde o lead veio, como texto: a planilha não tem a hora de cada contato, e
 * por isso eles não viraram contatos do CRM — ficam aqui, para quem pega o lead
 * saber o que já aconteceu antes de falar com a família.
 */
const CAMPOS: { chave: string; rotulo: string }[] = [
  { chave: 'whats', rotulo: 'Whats' },
  { chave: 'primeiro_retorno', rotulo: '1º retorno' },
  { chave: 'ultimo_contato', rotulo: 'Último contato' },
  { chave: 'primeiro_retorno_repescagem', rotulo: '1º retorno da repescagem' },
  { chave: 'ultimo_contato_repescagem', rotulo: 'Último contato da repescagem' },
  { chave: 'pendencia', rotulo: 'Pendência' },
  { chave: 'resultado', rotulo: 'Resultado' },
  { chave: 'responsavel', rotulo: 'Responsável' },
  { chave: 'prioridade', rotulo: 'Prioridade' },
  { chave: 'prazo', rotulo: 'Prazo' },
  { chave: 'origem', rotulo: 'Origem' },
  { chave: 'dpp', rotulo: 'DPP' },
]

const texto = (v: Json | undefined): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v : typeof v === 'number' ? String(v) : null

export function DaPlanilha({ lead }: { lead: Lead }) {
  const retrato = useRetratoDaPlanilha(lead.id, lead.loteId !== null)
  if (lead.loteId === null) return null

  const linha = retrato.data ?? null
  const aba = texto(linha?.aba)
  const numero = texto(linha?.linha)
  const lj = linha?.linhas_juntadas
  const juntadas = Array.isArray(lj) ? lj.map((x) => texto(x)).filter((x): x is string => x !== null) : []
  const campos = CAMPOS.flatMap((c) => {
    const v = texto(linha?.[c.chave])
    return v ? [{ ...c, valor: v }] : []
  })

  return (
    <section aria-labelledby={`planilha-${lead.id}`}>
      <h3 id={`planilha-${lead.id}`} className="rotulo-sobrescrito mb-3 text-muted-foreground">
        Na planilha
      </h3>
      {lead.loteEmTeste && estaAberto(lead) && (
        <p className="mb-3 rounded-lg border border-atencao/40 bg-atencao/10 px-3 py-2 text-sm">
          <span className="font-bold text-atencao-tinta">Importação em teste.</span> Este lead não vira caso na
          agenda: o Fechou só marca a venda no CRM.
        </p>
      )}
      {retrato.isPending ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : retrato.isError ? (
        <p className="text-sm text-atrasado">Não deu para ler o que a planilha dizia.</p>
      ) : (
        <div className="rounded-lg bg-muted/60 px-3 py-2.5">
          <p className="text-xs font-semibold text-muted-foreground">
            {aba ? `Aba ${aba}` : 'Planilha'}
            {numero ? `, linha ${numero}` : ''}
            {juntadas.length > 0 && ` · juntada com ${juntadas.join(', ')}`}
          </p>
          {campos.length > 0 ? (
            <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
              {campos.map((c) => (
                <div key={c.chave} className="flex min-w-0 items-baseline justify-between gap-3">
                  <dt className="flex-shrink-0 text-muted-foreground">{c.rotulo}</dt>
                  <dd className="min-w-0 truncate text-right font-medium" title={c.valor}>
                    {c.valor}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">A linha não tinha mais nada preenchido.</p>
          )}
        </div>
      )}
    </section>
  )
}
