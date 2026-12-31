import { Navigate, useLocation } from 'react-router'
import { useAuth } from '@/features/auth/contexto'
import { useTelas } from '@/features/auth/telas'
import { QuadroPage } from '@/features/quadro/QuadroPage'
import { comecaNoComercial } from '../layout/destinos'

/**
 * A PÁGINA INICIAL. Para quase todo mundo é o Quadro; quem vende começa no
 * Comercial (18/11/2026) — mas só ao ENTRAR no sistema (31/12/2026): abrir o
 * endereço ou fazer login. Quem toca em "Quadro" quer o Quadro.
 *
 * COMO SE SABE QUE É A ENTRADA: a primeira tela de uma aba tem a chave `default`
 * no React Router, e o login manda `entrada`. O F5 fica de fora pelo tipo da carga,
 * e não só pela chave: `/quadro` redireciona para `/quadro/` no Cloudflare, e o
 * redirecionamento apaga a chave que o navegador guardava. Link de um caso
 * (`?caso=`) nunca desvia.
 */
function abriuAgora(): boolean {
  const carga = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  return carga?.type !== 'reload'
}

export function Inicio() {
  const { pessoa } = useAuth()
  const telas = useTelas()
  const { key, state, search } = useLocation()
  const entrando = (key === 'default' && abriuAgora()) || (state as { entrada?: boolean } | null)?.entrada === true
  if (entrando && search === '' && comecaNoComercial(telas, pessoa?.papelSistema)) {
    return <Navigate to="/comercial" replace />
  }
  return <QuadroPage />
}
