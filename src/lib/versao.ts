declare const __FEITO_EM__: string

/**
 * A VERSÃO DESTA ABA, em palavras: "31/12, 09:21" (31/12/2026). É a hora em que o
 * build foi feito, gravada pelo Vite. Existe para a pergunta "está atualizado?" ter
 * resposta num print, sem ninguém comparar tela com tela.
 */
export const VERSAO = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
}).format(new Date(__FEITO_EM__))
