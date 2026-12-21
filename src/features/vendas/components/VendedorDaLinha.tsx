import { useAuth } from '@/features/auth/contexto'
import { Dropdown } from '@/components/ui/Dropdown'
import type { PessoaDoComercial } from '@/features/comercial/api/useLeads'

/**
 * "VENDIDO POR" EM CADA LINHA DE VENDA (18/12/2026, pedido do gestor: "depois de
 * lançar, que aqui aparecesse o valor do pacote e quem é o vendedor").
 *
 * Quem vê a venda lê o nome. A gestão (com `vendedores`) toca nele e troca —
 * "essa venda aqui é do Gui" —, para as vendas que entraram no nome de quem
 * digitou. A pessoa que está na linha entra na lista mesmo fora do time, para
 * o seletor mostrar o que está gravado — e quem está logado também, para uma
 * troca errada poder voltar ao próprio nome.
 */
export function VendedorDaLinha({
  vendedorId,
  nome,
  vendedores,
  ocupado = false,
  onEscolher,
}: {
  vendedorId: string
  nome: string | null
  /** Vazio = só leitura. */
  vendedores: PessoaDoComercial[]
  ocupado?: boolean
  onEscolher: (pessoaId: string) => void
}) {
  const { pessoa } = useAuth()
  const texto = nome ?? 'pessoa removida'
  if (vendedores.length === 0) {
    return <span className="block text-xs break-words text-muted-foreground">vendido por {texto}</span>
  }
  const itens = vendedores.map((p) => ({ id: p.id, rotulo: p.nome }))
  if (pessoa && !itens.some((i) => i.id === pessoa.id)) itens.push({ id: pessoa.id, rotulo: `${pessoa.nome} (eu)` })
  if (!itens.some((i) => i.id === vendedorId)) itens.push({ id: vendedorId, rotulo: texto })
  return (
    <Dropdown
      rotulo={`Quem vendeu: ${texto}. Trocar`}
      selecionado={vendedorId}
      buscavel={itens.length > 6}
      desabilitado={ocupado}
      onEscolher={(item) => onEscolher(item.id)}
      itens={itens}
      gatilho={
        <span className="inline-flex items-center gap-1 rounded-md text-xs text-muted-foreground hover:text-foreground">
          vendido por
          <span className="font-semibold text-marca underline decoration-dotted underline-offset-2">{texto}</span>
          <span aria-hidden className="text-[0.65rem]">▾</span>
        </span>
      }
    />
  )
}
