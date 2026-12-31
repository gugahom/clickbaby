import { useEffect, useState } from 'react'
import { useVersaoNova } from '@/lib/versaoNova'
import { modoTvLigado } from '@/features/quadro/lib/useModoTv'
import { Botao } from './Botao'

/** Sem um toque há este tempo, a página está parada e pode se atualizar. */
const PARADA_MS = 2 * 60_000
/** "Agora não" cala o aviso por este tempo, e não para sempre. */
const ADIAR_MS = 30 * 60_000
/**
 * Uma recarga sozinha a cada dez minutos, no máximo: se o servidor ainda entregar o
 * de antes por um instante, a página não pode ficar recarregando em laço.
 */
const ENTRE_RECARGAS_MS = 10 * 60_000
const CHAVE_RECARGA = 'clickbaby:recarga-de-versao'

let ultimoToque = Date.now()

/**
 * O aviso de que o sistema mudou e esta aba ainda roda o de antes — ver
 * `lib/versaoNova.ts`. Mora na raiz, fora das rotas, para valer no Quadro, no
 * CRM, no login e em toda tela que vier.
 *
 * A PÁGINA PARADA SE ATUALIZA SOZINHA (31/12/2026). Até aqui só o modo TV fazia
 * isso; o resto dependia de alguém tocar em "Atualizar", e "Agora não" calava o
 * aviso até a aba fechar. O gestor passou um dia inteiro com a fila antiga do CRM
 * (360 leads "para hoje", quando a regra nova já dava um terço disso). Agora, dois
 * minutos sem ninguém tocar bastam — e quem volta a uma aba esquecida já a
 * encontra nova.
 *
 * QUEM ESTÁ USANDO NÃO PERDE NADA: com um diálogo aberto, um campo em foco ou algo
 * digitado, nada recarrega; aparece o aviso. O endereço guarda a página, a visão e
 * a ficha aberta, então a atualização volta ao mesmo lugar.
 */
export function AvisoDeVersaoNova() {
  const nova = useVersaoNova()
  const [adiado, setAdiado] = useState(false)

  useEffect(() => {
    const tocou = () => {
      ultimoToque = Date.now()
    }
    const gestos = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const
    gestos.forEach((g) => window.addEventListener(g, tocou, { passive: true }))
    return () => gestos.forEach((g) => window.removeEventListener(g, tocou))
  }, [])

  useEffect(() => {
    if (!nova) return
    function atualizarSeParada() {
      const parada = modoTvLigado() || document.hidden || Date.now() - ultimoToque >= PARADA_MS
      if (!parada || alguemMexendo()) return
      if (Date.now() - Number(sessionStorage.getItem(CHAVE_RECARGA) ?? 0) < ENTRE_RECARGAS_MS) return
      sessionStorage.setItem(CHAVE_RECARGA, String(Date.now()))
      location.reload()
    }
    atualizarSeParada()
    const relogio = window.setInterval(atualizarSeParada, 15_000)
    document.addEventListener('visibilitychange', atualizarSeParada)
    return () => {
      window.clearInterval(relogio)
      document.removeEventListener('visibilitychange', atualizarSeParada)
    }
  }, [nova])

  useEffect(() => {
    if (!adiado) return
    const volta = window.setTimeout(() => setAdiado(false), ADIAR_MS)
    return () => window.clearTimeout(volta)
  }, [adiado])

  if (!nova || adiado) return null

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
        <Botao variante="fantasma" onClick={() => setAdiado(true)}>
          Agora não
        </Botao>
        <Botao variante="primario" onClick={() => location.reload()}>
          Atualizar
        </Botao>
      </div>
    </div>
  )
}

/** Há trabalho que a recarga apagaria: diálogo aberto, campo em foco ou texto digitado. */
function alguemMexendo(): boolean {
  if (document.querySelector('dialog[open], [role="dialog"]')) return true
  const ativo = document.activeElement
  if (
    ativo instanceof HTMLInputElement ||
    ativo instanceof HTMLTextAreaElement ||
    (ativo instanceof HTMLElement && ativo.isContentEditable)
  ) {
    return true
  }
  return [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea')].some(
    (c) => !['checkbox', 'radio', 'hidden', 'button', 'submit'].includes(c.type) && c.value !== '',
  )
}
