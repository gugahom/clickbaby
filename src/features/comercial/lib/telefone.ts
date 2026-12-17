import { estaAberto, type Lead } from './leads'

/** O espelho EXATO de `normalizar_telefone` (migration 20261201055733). */
export function normalizarTelefone(texto: string): string | null {
  let d = texto.replace(/\D/g, '')
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2)
  if (d.length !== 10 && d.length !== 11) return null
  const terceiro = d[2] ?? ''
  if (d.length === 10 && terceiro >= '6' && terceiro <= '9') d = `${d.slice(0, 2)}9${d.slice(2)}`
  return `+55${d}`
}

/**
 * O LEAD QUE JÁ TEM ESTE TELEFONE (17/12/2026, pedido do gestor: "se for o mesmo
 * telefone, já avisar: lead já cadastrado"). Compara na forma do banco, então
 * "(41) 9876-5432" acha "41 99876-5432". Havendo mais de um, vale o aberto e,
 * entre os encerrados, o mais novo.
 *
 * O banco só impede dois leads ABERTOS com o mesmo telefone; achar também o
 * perdido e o que já fechou é desta tela.
 */
export function leadComTelefone(leads: Lead[], telefone: string, foraId?: string): Lead | null {
  const chave = normalizarTelefone(telefone)
  if (!chave) return null
  const iguais = leads.filter((l) => l.telefone === chave && l.id !== foraId)
  return (
    iguais.find(estaAberto) ??
    iguais.reduce<Lead | null>((novo, l) => (novo === null || l.criadoEm > novo.criadoEm ? l : novo), null)
  )
}
