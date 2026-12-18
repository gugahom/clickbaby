import { useEffect, useState } from 'react'

/**
 * A ABA ABERTA NÃO RECEBE CÓDIGO NOVO SOZINHA (18/12/2026).
 *
 * O app é uma página só: o JavaScript chega uma vez, quando a página carrega,
 * e fica até alguém recarregar. O Publicar põe a versão nova no ar em minutos,
 * mas a aba que estava aberta continua rodando a de antes — por dias, se
 * ninguém der F5. Foi assim duas vezes:
 *   - a TV da sala, em 10/12, que não abriu o dia novo à meia-noite porque
 *     rodava a versão de antes da correção (#152 → #153);
 *   - o gestor, em 18/12, que procurou no CRM a divisão por mês, os vencidos e
 *     a DPP em destaque já publicados (#156, #158) e não os achou.
 * Nas duas o código estava certo e no ar; quem estava velha era a aba.
 *
 * COMO SE SABE QUE HÁ VERSÃO NOVA: o `index.html` publicado aponta para o
 * arquivo principal pelo nome, e o nome muda a cada build (o hash do Vite).
 * Basta buscar o `index.html` de novo e comparar com o que esta aba carregou.
 * Sem servidor novo, sem número de versão para manter: o próprio build é a
 * versão. O `index.html` é servido com `max-age=0, must-revalidate`, e o
 * `no-store` daqui garante que o navegador não responda da cópia dele.
 *
 * QUANDO SE OLHA: a cada 5 minutos e quando a aba volta a ficar visível (o
 * celular desbloqueado, a janela que volta à frente), com no máximo uma
 * consulta por minuto. É um arquivo de ~2kB.
 *
 * Só em produção: no `npm run dev` o HTML não tem o arquivo principal com
 * hash, e o Vite já recarrega sozinho.
 */
const INTERVALO_MS = 5 * 60_000
const INTERVALO_MINIMO_MS = 60_000

/** O arquivo principal que esta aba carregou, ou nulo se não deu para saber. */
function principalCarregado(): string | null {
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]')
  return script ? new URL(script.src, location.href).pathname : null
}

/** O arquivo principal que o `index.html` publicado aponta agora. */
export function principalDoHtml(html: string): string | null {
  const achado = /<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/i.exec(html)
    ?? /<script\b[^>]*\bsrc="([^"]+)"[^>]*\btype="module"/i.exec(html)
  return achado?.[1] ? new URL(achado[1], location.href).pathname : null
}

async function principalPublicado(): Promise<string | null> {
  const resposta = await fetch(import.meta.env.BASE_URL, { cache: 'no-store' })
  if (!resposta.ok) return null
  return principalDoHtml(await resposta.text())
}

/**
 * Verdadeiro quando o que está no ar é outro build. Erro de rede, sinal caído
 * ou resposta estranha contam como "nada novo": o aviso nunca nasce de uma
 * falha, só de uma comparação que deu diferente.
 */
export function useVersaoNova(): boolean {
  const [nova, setNova] = useState(false)

  useEffect(() => {
    if (!import.meta.env.PROD || nova) return
    const carregado = principalCarregado()
    if (!carregado) return

    let ultima = Date.now()
    let vivo = true

    async function olhar() {
      if (Date.now() - ultima < INTERVALO_MINIMO_MS) return
      ultima = Date.now()
      try {
        const publicado = await principalPublicado()
        if (vivo && publicado && publicado !== carregado) setNova(true)
      } catch {
        // Sem sinal: tenta de novo na próxima volta.
      }
    }

    function aoVoltar() {
      if (document.visibilityState === 'visible') void olhar()
    }

    // A primeira olhada espera o intervalo mínimo: quem acabou de abrir a
    // página já está na versão do ar.
    const relogio = window.setInterval(() => void olhar(), INTERVALO_MS)
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('focus', aoVoltar)
    return () => {
      vivo = false
      window.clearInterval(relogio)
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('focus', aoVoltar)
    }
  }, [nova])

  return nova
}
