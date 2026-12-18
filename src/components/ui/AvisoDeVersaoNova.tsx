import { useEffect, useState } from 'react'
import { useVersaoNova } from '@/lib/versaoNova'
import { modoTvLigado } from '@/features/quadro/lib/useModoTv'
import { Botao } from './Botao'

/**
 * O aviso de que o sistema mudou e esta aba ainda roda o de antes — ver
 * `lib/versaoNova.ts`. Mora na raiz, fora das rotas, para valer no Quadro, no
 * CRM, no login e em toda tela que vier.
 *
 * NÃO RECARREGA SOZINHO quem está usando: a pessoa pode estar no meio de um
 * formulário, e perder o que digitou é pior que ficar uns minutos na versão
 * velha. A exceção é o MODO TV, que existe para a TV da sala que ninguém toca
 * — ali um botão "Atualizar" esperaria para sempre. Mesmo no modo TV, com um
 * diálogo aberto ou um campo em foco (o gestor usa o modo TV na própria mesa),
 * o aviso aparece em vez de recarregar.
 */
export function AvisoDeVersaoNova() {
  const nova = useVersaoNova()
  const [dispensado, setDispensado] = useState(false)

  useEffect(() => {
    if (nova && modoTvLigado() && !alguemMexendo()) location.reload()
  }, [nova])

  if (!nova || dispensado) return null

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-3 z-[60] mx-auto flex max-w-md flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-card p-3 pl-4 text-foreground shadow-lg sm:bottom-5"
    >
      <p className="min-w-48 flex-1 text-sm">
        <span className="font-semibold">Saiu uma versão nova do sistema.</span>{' '}
        <span className="text-muted-foreground">Atualize para ver o que mudou.</span>
      </p>
      <div className="ml-auto flex gap-2">
        <Botao variante="fantasma" onClick={() => setDispensado(true)}>
          Agora não
        </Botao>
        <Botao variante="primario" onClick={() => location.reload()}>
          Atualizar
        </Botao>
      </div>
    </div>
  )
}

function alguemMexendo(): boolean {
  if (document.querySelector('[role="dialog"]')) return true
  const ativo = document.activeElement
  return (
    ativo instanceof HTMLInputElement ||
    ativo instanceof HTMLTextAreaElement ||
    (ativo instanceof HTMLElement && ativo.isContentEditable)
  )
}
