import { useState, type KeyboardEvent } from 'react'
import { CampoTexto } from '@/components/ui/CampoTexto'
import { Dialogo } from '@/components/ui/Dialogo'
import { Dropdown } from '@/components/ui/Dropdown'
import { hojeNoFuso } from '@/lib/formato'
import { useCadastros } from '@/features/quadro/api/useCadastros'
import { useCrm } from '../crm/contexto'
import {
  useCriarLead,
  useEditarLead,
  usePessoasDoComercial,
  useVendedoresDasMaternidades,
  type DadosDoLead,
} from '../api/useLeads'
import {
  ROTULO_ORIGEM,
  diaCurto,
  diasEntre,
  estaAberto,
  noHistorico,
  nomeDoLead,
  somarDias,
  type Lead,
  type OrigemLead,
} from '../lib/leads'
import { leadComTelefone, normalizarTelefone } from '../lib/telefone'
import { CampoNota, Escolhas } from './Escolhas'

/**
 * NOVO LEAD E EDITAR LEAD — o mesmo formulário.
 *
 * UMA COLUNA SÓ, PARA REGISTRAR RÁPIDO (16/12/2026, pedido do gestor): o que
 * quase todo lead traz fica à vista, e o nome do bebê e a observação só abrem
 * para quem marca a caixa. Enter salva. O detalhe da origem e o interesse no
 * New Born saíram do registro e ficaram no EDITAR — sumir dali também
 * esconderia o que já está gravado.
 *
 * O VENDEDOR É O DA MATERNIDADE, sempre (o cadastro "quem atende cada
 * maternidade", em Distribuição): a tela diz para quem o lead vai e não
 * pergunta. Trocar de mão é "Passar", na ficha, que deixa registro.
 *
 * UM TELEFONE, UM LEAD (17/12/2026, pedido do gestor): telefone que já está no
 * CRM avisa na hora e TRAVA o salvar — aberto, perdido ou fechado. A única
 * saída é para o lead que FECHOU: a família pode voltar em outra gestação, e
 * esse lead não se reabre. Aí uma caixa libera o cadastro.
 *
 * "Monte seu pacote" fica fora da lista: é a origem da página pública da fase
 * G, que nenhuma pessoa digita.
 */
const ORIGENS_DIGITAVEIS: OrigemLead[] = ['cupom', 'vendedor', 'anuncio', 'instagram', 'indicacao', 'outro']

export function DialogoLead({
  lead,
  onFechar,
  onCriado,
}: {
  /** Presente = editar. */
  lead?: Lead
  onFechar: () => void
  onCriado?: (id: string, jaExistia: boolean) => void
}) {
  const hoje = hojeNoFuso()
  // TODOS, e não só os que a pessoa vê: o telefone pode estar com a repescagem.
  const { todosOsLeads, abrirLead } = useCrm()
  const editando = lead !== undefined
  const { data: cadastros } = useCadastros(true)
  const { data: pessoas = [] } = usePessoasDoComercial()
  const { data: vendedores = [] } = useVendedoresDasMaternidades()
  const criar = useCriarLead()
  const editar = useEditarLead()

  const [d, setD] = useState<DadosDoLead>({
    maeNome: lead?.maeNome ?? '',
    bebeNome: lead?.bebeNome ?? '',
    telefone: lead?.telefone ?? '',
    dpp: lead?.dpp ?? '',
    maternidadeId: lead?.maternidadeId ?? '',
    origem: lead?.origem ?? 'cupom',
    origemDetalhe: lead?.origemDetalhe ?? '',
    interesseNewBorn: lead?.interesseNewBorn ?? false,
    observacao: lead?.observacao ?? '',
  })
  const [comBebe, setComBebe] = useState(Boolean(lead?.bebeNome))
  const [comObservacao, setComObservacao] = useState(Boolean(lead?.observacao))
  /** O telefone para o qual a pessoa confirmou "outra gestação": mudou o número, a confirmação cai. */
  const [outraGestacao, setOutraGestacao] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const mudar = (parcial: Partial<DadosDoLead>) => setD((antes) => ({ ...antes, ...parcial }))

  const maternidades = cadastros?.maternidades ?? []
  const daMaternidade = vendedores.find((v) => v.maternidadeId === d.maternidadeId)?.pessoaId ?? null
  const quemAtende = pessoas.find((p) => p.id === daMaternidade && p.podeReceber)?.nome ?? null

  const prazo = d.dpp ? somarDias(d.dpp, -10) : null
  const diasAtePrazo = prazo ? diasEntre(hoje, prazo) : null

  const ocupado = criar.isPending || editar.isPending
  const telefone = normalizarTelefone(d.telefone)
  // Ao editar, só quando o número MUDA: senão o segundo lead de uma família que
  // voltou nunca mais se editaria.
  const repetido = lead && telefone === lead.telefone ? null : leadComTelefone(todosOsLeads, d.telefone, lead?.id)
  const liberado = repetido?.situacao === 'ganho' && outraGestacao === telefone
  const podeSalvar =
    d.maeNome.trim() !== '' && d.telefone.replace(/\D/g, '').length >= 10 && (!repetido || liberado)

  function salvar() {
    setErro(null)
    // Caixa desmarcada não grava o que ficou escrito nela.
    const dados: DadosDoLead = {
      ...d,
      bebeNome: comBebe ? d.bebeNome : '',
      observacao: comObservacao ? d.observacao : '',
    }
    if (lead) {
      editar.mutate(
        { ...dados, leadId: lead.id },
        { onSuccess: onFechar, onError: (e) => setErro(e instanceof Error ? e.message : String(e)) },
      )
      return
    }
    criar.mutate(
      { ...dados, vendedorId: '' },
      {
        onSuccess: (r) => onCriado?.(r.id, r.jaExistia),
        onError: (e) => setErro(e instanceof Error ? e.message : String(e)),
      },
    )
  }

  function enterSalva(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter' || ocupado || !podeSalvar) return
    e.preventDefault()
    salvar()
  }

  return (
    <Dialogo
      titulo={editando ? 'Editar lead' : 'Novo lead'}
      rotuloConfirmar={ocupado ? 'Salvando…' : editando ? 'Salvar' : 'Criar lead'}
      confirmarDesabilitado={!podeSalvar}
      ocupado={ocupado}
      erro={erro}
      onCancelar={onFechar}
      onConfirmar={salvar}
    >
      <div className="space-y-3.5">
        <div>
          <CampoTexto
            rotulo="Mãe"
            valor={d.maeNome}
            aoMudar={(v) => mudar({ maeNome: v })}
            onKeyDown={enterSalva}
            autoComplete="off"
          />
          <Caixa rotulo="Já tem o nome do bebê" marcada={comBebe} onMudar={setComBebe} />
          {comBebe && (
            <CampoTexto
              rotulo="Bebê"
              valor={d.bebeNome}
              aoMudar={(v) => mudar({ bebeNome: v })}
              onKeyDown={enterSalva}
              autoComplete="off"
              autoFocus={!lead?.bebeNome}
            />
          )}
        </div>
        <div>
          <CampoTexto
            rotulo="Telefone (WhatsApp, com DDD)"
            valor={d.telefone}
            aoMudar={(v) => mudar({ telefone: v })}
            onKeyDown={enterSalva}
            inputMode="tel"
            autoComplete="off"
            aria-invalid={repetido !== null && !liberado}
          />
          {repetido && (
            <LeadRepetido
              existente={repetido}
              liberado={liberado}
              onLiberar={(v) => setOutraGestacao(v ? telefone : null)}
              onVer={() => {
                onFechar()
                abrirLead(repetido.id)
              }}
            />
          )}
        </div>
        <label className="block">
          <span className="text-sm font-medium">
            DPP<span className="ml-1 text-xs text-muted-foreground">(data provável do parto)</span>
          </span>
          <input
            type="date"
            value={d.dpp}
            onChange={(e) => mudar({ dpp: e.target.value })}
            onKeyDown={enterSalva}
            className="mt-1.5 h-12 w-full rounded-md border border-border bg-background/60 px-3 text-base tabular-nums"
          />
          <span className="mt-1 block text-xs text-muted-foreground">
            {prazo
              ? `Prazo da venda: ${diaCurto(prazo)} (DPP − 10)${
                  d.dpp < hoje
                    ? ' — a DPP já passou, o lead nasce na repescagem'
                    : diasAtePrazo !== null && diasAtePrazo < 0
                      ? ' — já passou, o lead nasce urgente'
                      : ''
                }`
              : 'Sem DPP o lead não tem prazo nem prioridade.'}
          </span>
        </label>
        <div>
          <span className="text-sm font-medium">Maternidade</span>
          <div className="mt-1.5">
            <Dropdown
              rotulo="Ainda não sabe"
              itens={[
                { id: '', rotulo: 'Ainda não sabe' },
                ...maternidades.map((m) => ({ id: m.id, rotulo: `${m.sigla} — ${m.nome}` })),
              ]}
              selecionado={d.maternidadeId}
              onEscolher={(i) => mudar({ maternidadeId: i.id })}
              buscavel
              larguraCheia
              variante="campo"
            />
          </div>
          {!editando && (
            <p aria-live="polite" className="mt-1 text-xs text-muted-foreground">
              {d.maternidadeId === '' ? (
                'O lead vai para quem atende a maternidade. Sem ela, fica sem vendedor.'
              ) : quemAtende ? (
                <>
                  Vai para <strong className="font-bold text-marca">{quemAtende}</strong>, que atende esta maternidade.
                </>
              ) : (
                <span className="font-semibold text-atencao-tinta">
                  Ninguém atende esta maternidade ainda: o lead fica sem vendedor. Defina em Distribuição.
                </span>
              )}
            </p>
          )}
        </div>
        <Escolhas
          rotulo="De onde veio"
          opcoes={(lead?.origem === 'monte_seu_pacote'
            ? [...ORIGENS_DIGITAVEIS, 'monte_seu_pacote' as const]
            : ORIGENS_DIGITAVEIS
          ).map((id) => ({ id, rotulo: ROTULO_ORIGEM[id] }))}
          escolhida={d.origem}
          onEscolher={(origem) => mudar({ origem })}
        />
        {editando && (
          <CampoTexto
            rotulo="Detalhe da origem"
            opcional
            valor={d.origemDetalhe}
            aoMudar={(v) => mudar({ origemDetalhe: v })}
            onKeyDown={enterSalva}
            placeholder="CUPOM-GNDI, CELL GUI, nome de quem indicou…"
            autoComplete="off"
          />
        )}
        <div>
          {editando && (
            <Caixa
              rotulo="Tem interesse no New Born"
              marcada={d.interesseNewBorn}
              onMudar={(v) => mudar({ interesseNewBorn: v })}
            />
          )}
          <Caixa rotulo="Adicionar observação" marcada={comObservacao} onMudar={setComObservacao} />
          {comObservacao && (
            <CampoNota
              rotulo="Observação"
              opcional={false}
              valor={d.observacao}
              aoMudar={(v) => mudar({ observacao: v })}
            />
          )}
        </div>
      </div>
    </Dialogo>
  )
}

/** "Lead já cadastrado": de quem é o telefone, em que pé está, e a porta para a ficha. */
function LeadRepetido({
  existente,
  liberado,
  onLiberar,
  onVer,
}: {
  existente: Lead
  liberado: boolean
  onLiberar: (liberado: boolean) => void
  onVer: () => void
}) {
  const fechou = existente.situacao === 'ganho'
  return (
    <div role="alert" className="mt-2 rounded-lg border border-atencao/40 bg-atencao/10 px-3 py-2.5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="font-bold text-atencao-tinta">Lead já cadastrado</p>
          <p className="break-words">
            <strong className="font-semibold">{nomeDoLead(existente)}</strong>
            {existente.donoNome ? ` · com ${existente.donoNome}` : ' · sem vendedor'}
          </p>
        </div>
        <button
          type="button"
          onClick={onVer}
          className="min-h-11 rounded-full border border-atencao/50 bg-card px-3.5 text-sm font-semibold hover:bg-atencao/10"
        >
          Ver a ficha
        </button>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {estaAberto(existente)
          ? noHistorico(existente)
            ? 'A repescagem deste lead já terminou. Se a conversa voltou, corrija a DPP ou marque um retorno.'
            : 'Este telefone já tem um lead em andamento. Continue por ele.'
          : fechou
            ? 'Esta família já fechou com a gente.'
            : 'Este lead foi dado como perdido. Se a conversa voltou, reabra pela ficha.'}
      </p>
      {fechou && <Caixa rotulo="É outra gestação, cadastrar mesmo assim" marcada={liberado} onMudar={onLiberar} />}
    </div>
  )
}

/** Uma caixa de marcar sem moldura: abre um campo, e não compete com eles. */
function Caixa({
  rotulo,
  marcada,
  onMudar,
}: {
  rotulo: string
  marcada: boolean
  onMudar: (marcada: boolean) => void
}) {
  return (
    <label className="flex min-h-11 w-fit cursor-pointer items-center gap-2.5 pr-3">
      <input
        type="checkbox"
        checked={marcada}
        onChange={(e) => onMudar(e.target.checked)}
        className="size-5 flex-shrink-0 accent-marca"
      />
      <span className="text-sm font-medium">{rotulo}</span>
    </label>
  )
}
