import { BotaoCopiar } from '@/components/ui/BotaoCopiar'
import { IconeAdicionar } from '@/components/ui/icones'
import { cartaoDeContato, nomeDoContato, type Lead } from '../lib/leads'

/**
 * SALVAR O CONTATO NA CONTA DO GOOGLE (15/12/2026, pedido do gestor).
 *
 * O número salvo no celular é a marca de "já está no funil" — ver
 * `nomeDoContato`. Este botão baixa o cartão de contato (.vcf) com o nome no
 * padrão da equipe e o telefone: no celular ele abre o "salvar contato" (no
 * Android, escolha a conta do Google); no computador, o arquivo baixado se
 * importa em contacts.google.com. O "copiar" ao lado é para quem prefere
 * digitar o contato à mão no próprio celular.
 *
 * Não é a API de contatos do Google: ela pediria login do Google de cada
 * vendedor e permissão para mexer na agenda. O cartão resolve sem isso.
 */
export function ContatoNoGoogle({ lead }: { lead: Lead }) {
  const nome = nomeDoContato(lead)

  function baixar() {
    const blob = new Blob([cartaoDeContato(lead)], { type: 'text/vcard;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${nome.replace(/[^\p{L}\p{N} ]/gu, '').trim() || 'contato'}.vcf`
    document.body.appendChild(a)
    a.click()
    a.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border/60 pb-2 sm:col-span-2">
      <div className="min-w-0">
        <p className="text-muted-foreground">Contato no celular</p>
        <p className="flex items-center gap-0.5 font-medium">
          <span className="truncate">{nome}</span>
          <BotaoCopiar texto={nome} />
        </p>
        {!lead.dpp && <p className="text-xs text-muted-foreground">Sem DPP: o nome sai sem a data.</p>}
      </div>
      <button
        type="button"
        onClick={baixar}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-marca"
        title="Baixa o cartão de contato. No celular, abre o salvar contato: escolha a conta do Google."
      >
        <IconeAdicionar className="size-4" />
        Salvar no Google
      </button>
    </div>
  )
}
