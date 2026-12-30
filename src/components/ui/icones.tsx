/**
 * Ícones inline em vez de uma dependência de biblioteca (a referência da v0
 * trazia lucide-react para isto). Seção 12 do CLAUDE.md: não instalar
 * biblioteca sem justificar.
 *
 * `aria-hidden` em todos: quem dá o nome acessível é o botão que os contém.
 * Traço de 2px e viewBox de 24 em todos, para o grupo de ações da etapa ficar
 * óptico-consistente quando os cinco aparecem lado a lado.
 */

import type { ReactNode } from 'react'

interface PropsIcone {
  className?: string
}

export function Chevron({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

export function IconeLista({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
    </svg>
  )
}

export function IconeKanban({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="3" width="7" height="18" rx="1" />
      <rect x="14" y="3" width="7" height="11" rx="1" />
    </svg>
  )
}

export function IconePlay({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      {/* Preenchido, e não vazado como no lucide: em 16px o triângulo
          vazado vira três riscos e perde a leitura de "play". */}
      <polygon points="6 3 20 12 6 21 6 3" fill="currentColor" />
    </svg>
  )
}

export function IconeCheck({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  )
}

export function IconeCaneta({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  )
}

export function IconeHandoff({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Duas setas trocando de sentido: passagem entre duas pessoas, não
          "avançar". */}
      <path d="M3 8h14l-3.5-3.5" />
      <path d="M21 16H7l3.5 3.5" />
    </svg>
  )
}

export function IconePause({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
      <rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function IconeAtribuir({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M19 8v6M22 11h-6" />
    </svg>
  )
}

export function IconeRendicao({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  )
}

export function IconeNota({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  )
}

export function IconeDesfazer({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  )
}

export function IconeLupa({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  )
}

export function IconeX({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

/** Seta em círculo: trazer de volta o que já tinha saído. */
export function IconeReabrir({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </svg>
  )
}

/** Círculo com barra: "isto não vai acontecer". */
export function IconeDispensar({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="m4.9 4.9 14.2 14.2" />
    </svg>
  )
}

/** Monitor: a estação de edição. */
export function IconeMonitor({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  )
}

/** Porta com seta saindo: sair da conta. */
export function IconeSair({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  )
}

/** Três pontos: "mais ações". */
export function IconeMais({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="5" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="12" cy="19" r="1.75" />
    </svg>
  )
}

/** Cruz: "acrescentar". Só no menu que acrescenta etapa ao caso. */
export function IconeAdicionar({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  )
}

/** Olho aberto — "mostrar a senha". */
export function IconeOlho({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

/**
 * Olho riscado — "esconder a senha".
 *
 * O RISCO É UMA LINHA SÓ por cima do mesmo olho, e não um desenho diferente:
 * o par precisa se ler como o mesmo objeto em dois estados. Dois ícones sem
 * parentesco fariam a pessoa reler o botão a cada troca.
 */
export function IconeOlhoFechado({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
      <path d="m3 3 18 18" />
    </svg>
  )
}

/** Duas folhas sobrepostas: copiar o link para a área de transferência. */
export function IconeCopiar({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

/** Lixeira: apagar o link colado errado. */
export function IconeLixeira({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  )
}

/** Megafone: o AVISO da etapa — anúncio para quem vem, não alarme de tempo. */
export function IconeAviso({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="m3 11 18-5v12L3 14v-3z" />
      <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
    </svg>
  )
}

/** Calendário: o PRAZO de entrega da etapa — ver PrazoDaEtapa. */
export function IconeCalendario({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 10h18" />
    </svg>
  )
}

/**
 * Equipe: a tela de CADASTRO das pessoas, e por isso um crachá e não o par de
 * silhuetas — `IconeRendicao` já usa o par, e ali ele significa "uma pessoa
 * passa para outra". Dois desenhos iguais com dois sentidos ensinariam que o
 * ícone não quer dizer nada.
 */
export function IconeEquipe({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="10" r="2.2" />
      <path d="M5.2 16.2a3.8 3.8 0 0 1 6.6 0" />
      <path d="M15 9.5h4M15 13.5h4" />
    </svg>
  )
}

/** Despesa: a cédula do recolhimento do financeiro — ver features/despesas. */
export function IconeDespesa({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6 12h.01M18 12h.01" />
    </svg>
  )
}

/** Relatórios: as barras do que se mede — ver features/relatorios. */
export function IconeRelatorio({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 3v16a2 2 0 0 0 2 2h16" />
      <rect x="7" y="12" width="3" height="5" rx="1" />
      <rect x="12.5" y="8" width="3" height="9" rx="1" />
      <rect x="18" y="5" width="3" height="12" rx="1" />
    </svg>
  )
}

/** Sino: o notificador do cabeçalho — ver features/notificacoes. */
export function IconeSino({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    </svg>
  )
}

/** Relógio: hora marcada chegando ou estourada — ver o sino. */
export function IconeRelogio({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  )
}

/**
 * Coroa do ranking por pontos (30/09/2026). Cheia, e não em traço como o resto:
 * a cor dela é a medalha (ouro, prata, bronze), e um contorno de 2px não teria
 * área para mostrar cor nenhuma. O contorno vem de quem a usa (`stroke-*`),
 * para o ouro não sumir sobre o cartão branco.
 */
export function IconeCoroa({ className }: PropsIcone) {
  return (
    <svg viewBox="0 0 24 24" strokeWidth="1.5" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M3.5 8.5 8 12l4-6.5 4 6.5 4.5-3.5L19 18H5L3.5 8.5Z" />
      <path d="M5.5 20.5h13" fill="none" strokeLinecap="round" />
    </svg>
  )
}

/**
 * A FORMATAÇÃO DAS OBSERVAÇÕES (06/10/2026): negrito, itálico, sublinhado,
 * tachado, as duas listas e o "tirar formatação" — a barra de baixo do
 * `EditorDeTexto`, no arranjo da descrição do evento no Google.
 */
function IconeDeTraco({ className, children }: { className?: string | undefined; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export function IconeNegrito({ className }: PropsIcone) {
  return (
    <IconeDeTraco className={className}>
      <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" strokeWidth="2.5" />
    </IconeDeTraco>
  )
}

export function IconeItalico({ className }: PropsIcone) {
  return (
    <IconeDeTraco className={className}>
      <path d="M19 4h-9M14 20H5M15 4 9 20" />
    </IconeDeTraco>
  )
}

export function IconeSublinhado({ className }: PropsIcone) {
  return (
    <IconeDeTraco className={className}>
      <path d="M6 4v6a6 6 0 0 0 12 0V4M4 20h16" />
    </IconeDeTraco>
  )
}

export function IconeTachado({ className }: PropsIcone) {
  return (
    <IconeDeTraco className={className}>
      <path d="M16 6.5A4 4 0 0 0 12 4h-1a3.5 3.5 0 0 0-2.2 6.2M14 12a4 4 0 0 1-2 7.5h-.5A4 4 0 0 1 8 17.5M4 12h16" />
    </IconeDeTraco>
  )
}

export function IconeListaComMarcadores({ className }: PropsIcone) {
  return (
    <IconeDeTraco className={className}>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" strokeWidth="3" />
    </IconeDeTraco>
  )
}

export function IconeListaNumerada({ className }: PropsIcone) {
  return (
    <IconeDeTraco className={className}>
      <path d="M10 6h10M10 12h10M10 18h10" />
      <path d="M4 4.5 5.5 3.5v5M4 14.5a1.5 1.5 0 0 1 3 0c0 1-3 2-3 3.5h3" strokeWidth="1.5" />
    </IconeDeTraco>
  )
}

export function IconeTirarFormatacao({ className }: PropsIcone) {
  return (
    <IconeDeTraco className={className}>
      <path d="M4 7V4h12v3M8 20h4M11 4 8 14M15 15l5 5M20 15l-5 5" />
    </IconeDeTraco>
  )
}

/* O link de entrega do Foto/Livro (20/10/2026): dois elos de corrente. */

export function IconeLink({ className }: PropsIcone) {
  return (
    <IconeDeTraco className={className}>
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </IconeDeTraco>
  )
}

/* Os anexos dos pedidos do cliente (13/10/2026): o clipe e um ícone por
   formato — música, vídeo e o resto (PDF). A foto se mostra pela miniatura. */

export function IconeClipe({ className }: PropsIcone) {
  return (
    <IconeDeTraco className={className}>
      <path d="m21 11-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9" />
    </IconeDeTraco>
  )
}

export function IconeMusica({ className }: PropsIcone) {
  return (
    <IconeDeTraco className={className}>
      <path d="M9 18V5l11-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="17" cy="16" r="3" />
    </IconeDeTraco>
  )
}

export function IconeFilme({ className }: PropsIcone) {
  return (
    <IconeDeTraco className={className}>
      <rect x="3" y="5" width="13" height="14" rx="2" />
      <path d="m16 10 5-3v10l-5-3" />
    </IconeDeTraco>
  )
}

export function IconeDocumento({ className }: PropsIcone) {
  return (
    <IconeDeTraco className={className}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </IconeDeTraco>
  )
}

/** O funil da venda — o destino "Comercial" (18/11/2026). */
export function IconeFunil({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M3 4h18l-7 8.5V19l-4 2v-8.5L3 4Z" />
    </svg>
  )
}

/**
 * Um balão de conversa, para "Abrir no WhatsApp". Genérico de propósito: a
 * marca do WhatsApp não entra no app; quem diz o destino é o texto do botão.
 */
export function IconeConversa({ className }: PropsIcone) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z" />
    </svg>
  )
}

/*
 * OS ÍCONES DO CRM (18/11/2026). Mesmo traço de 2px e viewBox de 24 dos outros;
 * o embrulho fica numa função só para a lista não repetir o mesmo `<svg>`
 * catorze vezes.
 */
function Traco({ className, children }: { className?: string | undefined; children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

export function IconeCasa({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
    </Traco>
  )
}

export function IconeLeads({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7" />
      <path d="M18.5 14.2a6.5 6.5 0 0 1 3 5.8" />
    </Traco>
  )
}

export function IconePresente({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13" />
      <path d="M19 12v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8" />
      <path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5" />
    </Traco>
  )
}

export function IconeCifrao({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="M15 9.2c-.6-1-1.7-1.5-3-1.5-1.8 0-3 .9-3 2.2 0 3.1 6 1.6 6 4.6 0 1.3-1.3 2.3-3 2.3-1.4 0-2.6-.6-3.1-1.6" />
      <path d="M12 6v1.7M12 16.8v1.7" />
    </Traco>
  )
}

export function IconeTendencia({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <path d="m3 17 6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </Traco>
  )
}

export function IconeRaio({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
    </Traco>
  )
}

export function IconeSacola({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <path d="M6 7h12l1 13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1L6 7Z" />
      <path d="M9 7V6a3 3 0 0 1 6 0v1" />
    </Traco>
  )
}

export function IconeAjustes({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="10" cy="12" r="2" />
      <circle cx="18" cy="18" r="2" />
    </Traco>
  )
}

export function IconeMenu({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </Traco>
  )
}

/** Recolher a barra lateral: a moldura com a seta para dentro. */
export function IconeRecolher({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
      <path d="m16 10-2 2 2 2" />
    </Traco>
  )
}

/** Abrir a barra lateral: a mesma moldura, a seta para fora. */
export function IconeExpandir({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16" />
      <path d="m14 10 2 2-2 2" />
    </Traco>
  )
}

/** Coluna que se pode ordenar e ainda não está ordenada. */
export function IconeOrdenar({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <path d="m7 15 5 5 5-5" />
      <path d="m7 9 5-5 5 5" />
    </Traco>
  )
}

export function IconeSetaDireita({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </Traco>
  )
}

/** Trazer de fora: a planilha entrando na bandeja (01/12/2026, a importação do CRM). */
export function IconeImportar({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
    </Traco>
  )
}

/** O alvo — a página de Metas do CRM (01/12/2026). */
/** O que volta de tempos em tempos: o lead recorrente do CRM. */
export function IconeRepetir({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <path d="M4 11a8 8 0 0 1 14-4.5L20 8" />
      <path d="M20 3.5V8h-4.5" />
      <path d="M20 13a8 8 0 0 1-14 4.5L4 16" />
      <path d="M4 20.5V16h4.5" />
    </Traco>
  )
}

export function IconeAlvo({ className }: PropsIcone) {
  return (
    <Traco className={className}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.5" />
    </Traco>
  )
}
