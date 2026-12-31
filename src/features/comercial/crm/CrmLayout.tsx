import { useCallback, useEffect, useMemo, useState } from 'react'
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router'
import clsx from 'clsx'
import { Gaveta } from '@/components/ui/Gaveta'
import { hojeNoFuso } from '@/lib/formato'
import { useAuth } from '@/features/auth/contexto'
import { useTelas } from '@/features/auth/telas'
import { useVendasParaConferir } from '../api/useConferencia'
import { doComercial, useLeads, usePessoasDoComercial, useVendedoresDasMaternidades } from '../api/useLeads'
import { DialogoContato } from '../components/DialogosDoLead'
import { DialogoLead } from '../components/DialogoLead'
import { PainelDoLead } from '../components/PainelDoLead'
import { trabalhoDoDia } from '../lib/hoje'
import { comDono, ehMeu, emTrabalho, type Lead, type ResultadoContato } from '../lib/leads'
import { BarraDoCrm } from './BarraDoCrm'
import { CabecalhoDoCrm } from './CabecalhoDoCrm'
import { CrmContexto, type ContextoDoCrm, type Escopo } from './contexto'
import { paginaDoCaminho } from './navegacao'
import { PaletaDeComandos } from './PaletaDeComandos'

/*
 * PREFERÊNCIAS DE TELA, no aparelho: a lente (Meus · Equipe) e a barra
 * recolhida. Não é dado de domínio — perder é só voltar ao padrão.
 */
const CHAVE_ESCOPO = 'clickbaby:comercial-escopo'
const CHAVE_BARRA = 'clickbaby:crm-barra-recolhida'

function ler(chave: string): string | null {
  try {
    return window.localStorage.getItem(chave)
  } catch {
    return null
  }
}

function gravar(chave: string, valor: string) {
  try {
    window.localStorage.setItem(chave, valor)
  } catch {
    // Sem armazenamento a preferência só não é lembrada.
  }
}

/**
 * O CRM DO COMERCIAL (18/11/2026, pedido do gestor: "um CRM premium"). É uma
 * página PRÓPRIA, fora da moldura do Quadro: barra lateral com as páginas do
 * CRM, cabeçalho com a busca rápida, e o conteúdo da página no meio.
 *
 * O desenho veio de olhar os CRMs de referência e ficar com o que serve a esta
 * venda — que é uma venda com prazo de NASCIMENTO e que acontece no WhatsApp:
 *  - do Pipedrive, a ideia de que todo negócio aberto tem um PRÓXIMO PASSO, e
 *    a fila ordenada por ele (o "Início" e o "sem próximo passo");
 *  - do Close, as listas que se esvaziam sozinhas conforme o trabalho anda (as
 *    visões da página de Leads);
 *  - do HubSpot e do Twenty, a ficha numa gaveta ao lado da lista;
 *  - do Attio e do Twenty, a busca rápida no Ctrl K;
 *  - do Kommo, que é o CRM de WhatsApp do Brasil, o lugar reservado para as
 *    Conversas (fase D).
 *
 * Os dados chegam UMA vez, aqui, e as páginas recortam — ver `contexto.ts`.
 */
export function CrmLayout() {
  const hoje = hojeNoFuso()
  const { pessoa } = useAuth()
  const [params, setParams] = useSearchParams()
  const navegar = useNavigate()
  const { pathname } = useLocation()
  const { data: doBanco, isPending, isError, error } = useLeads()
  const { data: pessoas = [], isPending: carregandoPessoas } = usePessoasDoComercial()
  const { data: vendedoresDasMaternidades = [] } = useVendedoresDasMaternidades()

  const [escopoEscolhido, setEscopoEscolhido] = useState<Escopo | null>(() => {
    const v = ler(CHAVE_ESCOPO)
    return v === 'meus' || v === 'equipe' ? v : null
  })
  const [recolhida, setRecolhida] = useState(() => ler(CHAVE_BARRA) === '1')
  const [espiando, setEspiando] = useState(false)
  const [menuAberto, setMenuAberto] = useState(false)
  const [paleta, setPaleta] = useState(false)
  const [novo, setNovo] = useState(false)
  const [contato, setContato] = useState<{ id: string; resultado?: ResultadoContato } | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  // COM QUEM CADA LEAD ESTÁ. A marca da repescagem vem da lista de pessoas, e não
  // da sessão: a gestão marca alguém e a fila muda sem ninguém recarregar.
  const podeConferir = useTelas().has('equipe')
  const gestao = podeConferir || pessoa?.papelSistema === 'gestao'
  const quemFaz = useMemo(() => pessoas.filter((p) => p.fazRepescagem && p.podeReceber), [pessoas])
  const quemVende = useMemo(() => new Set(pessoas.filter((p) => p.podeReceber).map((p) => p.id)), [pessoas])
  const todosOsLeads = useMemo(() => comDono(doBanco ?? [], quemFaz, quemVende), [doBanco, quemFaz, quemVende])

  // PASSOU DA DPP, SOME DA LISTA DO VENDEDOR (30/12/2026, pedido do gestor): a
  // repescagem e o histórico só aparecem para quem a faz — e para a gestão. Corte
  // de TELA: a RLS continua por tela, e o telefone repetido ainda precisa achar o
  // lead que está com outra pessoa.
  const veRepescagem = gestao || quemFaz.length === 0 || quemFaz.some((p) => p.id === pessoa?.id)
  const leads = useMemo(
    () => (veRepescagem ? todosOsLeads : todosOsLeads.filter((l) => l.fase !== 'repescagem' && l.fase !== 'historico')),
    [todosOsLeads, veRepescagem],
  )
  // O DIA sai de TODOS os leads, e não da lente: a porção é por pessoa, e o gestor
  // tem de ver a mesma fila que o vendedor vê.
  const trabalho = useMemo(() => trabalhoDoDia(todosOsLeads, hoje), [todosOsLeads, hoje])
  const meu = useCallback((l: Lead) => (pessoa ? ehMeu(l, pessoa.id) : false), [pessoa])

  // Sem escolha guardada: quem vende abre nos "Meus"; a gestão, na Equipe — é o
  // que os cartões do Início dela contam, e a lista tem que dar o mesmo número.
  const temCarteira = leads.some((l) => emTrabalho(l) && meu(l))
  // QUEM NÃO VENDE NÃO TEM "MEUS" (31/12/2026): sem carteira a lente só esvazia a
  // página, meses inclusive. Bastava ter tocado nela um dia para a gestão abrir os
  // Leads sem nenhuma aba de mês, porque a escolha fica guardada no aparelho.
  const vende = pessoas.some((p) => p.id === pessoa?.id && p.podeReceber)
  const escopo: Escopo = !vende ? 'equipe' : (escopoEscolhido ?? (temCarteira && !gestao ? 'meus' : 'equipe'))
  const visiveis = useMemo(() => (escopo === 'meus' ? leads.filter(meu) : leads), [escopo, leads, meu])

  const leadAberto = params.get('lead')
  const lead = todosOsLeads.find((l) => l.id === leadAberto) ?? null

  const abrirLead = useCallback(
    (id: string, frase?: string) => {
      setAviso(frase ?? null)
      setParams((antes) => {
        const p = new URLSearchParams(antes)
        p.set('lead', id)
        return p
      })
    },
    [setParams],
  )

  const fecharLead = useCallback(() => {
    setAviso(null)
    setParams((antes) => {
      const p = new URLSearchParams(antes)
      p.delete('lead')
      return p
    })
  }, [setParams])

  // A BUSCA RÁPIDA abre com Ctrl K / ⌘ K de qualquer lugar, e com "/" quando
  // ninguém está digitando — o mesmo par do Twenty e do GitHub.
  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return
      const alvo = e.target as HTMLElement | null
      const digitando = alvo?.closest('input, textarea, [contenteditable=true]')
      if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) {
        e.preventDefault()
        setPaleta(true)
      } else if (e.key === '/' && !digitando && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        setPaleta(true)
      }
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [])

  const { data: paraConferir } = useVendasParaConferir(podeConferir)
  const contagens = useMemo(
    () => ({
      // A fila de hoje mora na página de Leads desde 01/12/2026: o número ao
      // lado dela é o do que pede gesto hoje.
      leads: visiveis.filter((l) => trabalho.aFazer.has(l.id)).length,
      conferir: paraConferir?.length ?? 0,
    }),
    [visiveis, trabalho, paraConferir],
  )

  const pagina = paginaDoCaminho(pathname)
  // A lente Meus · Equipe é das listas. O Início tem o filtro de vendedor dele, e
  // as páginas de Ajustes não são de carteira.
  const mostrarEscopo = Boolean(vende && pagina && !pagina.emBreve && !['', 'configuracoes', 'importar', 'metas', 'conferir'].includes(pagina.id))

  const ctx: ContextoDoCrm = {
    leads,
    todosOsLeads,
    veRepescagem,
    gestao,
    trabalho,
    visiveis,
    // Sem as pessoas não se sabe quem faz a repescagem: mostrar antes piscaria a
    // lista de um vendedor com leads que não são dele.
    carregando: isPending || carregandoPessoas,
    erro: isError ? (error instanceof Error ? error.message : String(error)) : null,
    escopo,
    hoje,
    pessoas,
    comercial: doComercial(pessoas, vendedoresDasMaternidades),
    leadAberto,
    abrirLead,
    registrarContato: (l, resultado) => setContato({ id: l.id, ...(resultado ? { resultado } : {}) }),
    novoLead: () => setNovo(true),
  }

  const leadDoContato = contato ? todosOsLeads.find((l) => l.id === contato.id) : undefined

  return (
    <CrmContexto.Provider value={ctx}>
      <div className="flex h-full bg-background text-foreground">
        {/* RECOLHIDA, ELA ABRE POR CIMA no ponteiro ou no foco (01/12/2026, pedido do
            gestor: "como no quadro"): a largura reservada continua a estreita, e quem
            cresce é a barra, sobre o conteúdo — empurrar recalcularia a página a cada
            passagem do mouse. O botão do rodapé continua FIXANDO a barra aberta. */}
        <aside
          aria-label="CRM"
          onPointerEnter={(e) => {
            if (recolhida && e.pointerType === 'mouse') setEspiando(true)
          }}
          onPointerLeave={() => setEspiando(false)}
          onFocus={() => {
            if (recolhida) setEspiando(true)
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEspiando(false)
          }}
          className={clsx(
            'relative z-40 hidden flex-shrink-0 transition-[width] duration-[260ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none md:block',
            recolhida ? 'w-[4.25rem]' : 'w-[17rem]',
          )}
        >
          <div
            className={clsx(
              'superficie-barra absolute inset-y-0 left-0 transition-[width] duration-[260ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
              recolhida && !espiando ? 'w-[4.25rem]' : 'w-[17rem]',
              recolhida && espiando && 'shadow-cartao-alto',
            )}
          >
          <BarraDoCrm
            modo="trilho"
            recolhida={recolhida && !espiando}
            fixa={!recolhida}
            contagens={contagens}
            onAlternar={() => {
              setRecolhida((r) => {
                gravar(CHAVE_BARRA, r ? '0' : '1')
                return !r
              })
            }}
            onFechar={() => undefined}
          />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <CabecalhoDoCrm
            titulo={pagina?.rotulo ?? 'Comercial'}
            escopo={escopo}
            mostrarEscopo={mostrarEscopo}
            onEscopo={(e) => {
              setEscopoEscolhido(e)
              gravar(CHAVE_ESCOPO, e)
            }}
            onMenu={() => setMenuAberto(true)}
            onBuscar={() => setPaleta(true)}
            onNovoLead={() => setNovo(true)}
          />
          {/* `relative`: os absolutos de dentro se medem por aqui, e não pela
              janela — a mesma lição do `main` do AppShell (29/09/2026). */}
          <main className="relative min-h-0 flex-1 overflow-y-auto">
            <Outlet />
          </main>
        </div>
      </div>

      {menuAberto && (
        <Gaveta rotulo="Menu do CRM" className="superficie-barra" onFechar={() => setMenuAberto(false)}>
          <BarraDoCrm
            modo="gaveta"
            recolhida={false}
            contagens={contagens}
            onAlternar={() => undefined}
            onFechar={() => setMenuAberto(false)}
          />
        </Gaveta>
      )}

      {paleta && (
        <PaletaDeComandos
          leads={leads}
          onFechar={() => setPaleta(false)}
          onAbrirLead={(id) => abrirLead(id)}
          onNovoLead={() => setNovo(true)}
          onNavegar={(para) => void navegar(para)}
        />
      )}

      {lead && (
        <PainelDoLead
          lead={lead}
          aviso={aviso}
          onFechar={fecharLead}
          onRegistrarContato={() => setContato({ id: lead.id })}
        />
      )}

      {contato && leadDoContato && (
        <DialogoContato
          lead={leadDoContato}
          resultadoInicial={contato.resultado}
          onFechar={() => setContato(null)}
        />
      )}

      {novo && (
        <DialogoLead
          onFechar={() => setNovo(false)}
          onCriado={(id, jaExistia) => {
            setNovo(false)
            abrirLead(
              id,
              jaExistia ? 'Lead já cadastrado: este telefone já tinha um lead aberto. Esta é a ficha dele, e nenhum lead novo foi criado.' : undefined,
            )
          }}
        />
      )}
    </CrmContexto.Provider>
  )
}
