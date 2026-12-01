import type { MotivoPerda, OrigemLead, SituacaoLead } from '../lib/leads'

/**
 * A PLANILHA "PAINEL DE VENDAS", LIDA PELA TELA (01/12/2026, fase A3).
 *
 * O gestor baixa cada aba como CSV (Arquivo → Fazer download → .csv) e solta
 * os arquivos na página de importação. Tudo aqui é FUNÇÃO PURA: lê o texto,
 * junta as linhas por telefone e monta o que vai para `importar_leads` — e o
 * banco confere tudo de novo. Nada sai do navegador além do que a RPC recebe.
 *
 * AS REGRAS SAÍRAM DAS ABAS DE NOV/26 A MAR/27 (591 linhas com dado):
 *   * o RESULTADO e o WHATS dizem a situação: "VENDA …"/"FECHADO …" é venda,
 *     "NÃO QUIS", "JÁ NASCEU"/"PRAZO ENCERRADO" e "SEM WHATS" são perda (a
 *     decisão do gestor de 18/11), e qualquer contato registrado é "em contato";
 *   * a ORIGEM diz a maternidade ("CUPOM-GNDI") e se o lead veio do celular do
 *     vendedor ("CELL …");
 *   * o RESPONSÁVEL é o vendedor — menos o nome da REPESCAGEM, que assume o lead
 *     quando o prazo passa. Ali o lead volta para o vendedor da ORIGEM, que é como
 *     o CRM guarda (`vendedor_id` diz quem teve a venda; a repescagem é marca na
 *     pessoa). Nenhum nome de gente mora no código: quem é quem, o gestor diz na
 *     tela, e a regra da origem sai da própria planilha.
 *   * 30% dos celulares vêm sem o nono dígito, e o mesmo número aparece com e sem
 *     ele — `normalizarTelefone` é o espelho exato do `normalizar_telefone` do
 *     banco.
 */

// ---------------------------------------------------------------------------
// O CSV
// ---------------------------------------------------------------------------

/** CSV do Google Planilhas: vírgula, aspas dobradas, quebra de linha dentro de aspas. */
export function lerCsv(texto: string): string[][] {
  const linhas: string[][] = []
  let campo = ''
  let linha: string[] = []
  let aspas = false
  const t = texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!
    if (aspas) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          campo += '"'
          i++
        } else aspas = false
      } else campo += c
    } else if (c === '"') aspas = true
    else if (c === ',') {
      linha.push(campo)
      campo = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++
      linha.push(campo)
      linhas.push(linha)
      linha = []
      campo = ''
    } else campo += c
  }
  if (campo !== '' || linha.length > 0) {
    linha.push(campo)
    linhas.push(linha)
  }
  return linhas
}

/** Sem acento, sem emoji, sem pontuação, em maiúsculas: "🟣 1º RETORNO VAVÁ" → "1 RETORNO VAVA". */
export function chave(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
}

// ---------------------------------------------------------------------------
// A aba
// ---------------------------------------------------------------------------

export interface Aba {
  /** 1 a 12. */
  mes: number
  ano: number
}

const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ']
export const NOMES_DOS_MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]

/**
 * A ABA PELO NOME DO ARQUIVO que o Google gera: "PAINEL DE VENDAS - 2026_2027 -
 * JAN 27.csv" é janeiro de 2027; "… - DEZ.csv", sem o ano, é do PRIMEIRO ano do
 * nome da planilha (as abas de 2026 não têm sufixo). Sem dar para ler, nulo —
 * e a tela pede o mês.
 */
export function abaDoArquivo(nomeDoArquivo: string, anoDeHoje: number): { rotulo: string; aba: Aba | null } {
  const semExtensao = nomeDoArquivo.replace(/\.[^.]+$/, '')
  const partes = semExtensao.split(' - ')
  const rotulo = (partes[partes.length - 1] ?? semExtensao).trim()
  const anoBase = semExtensao.match(/(20\d{2})\s*[_/-]\s*20\d{2}/)?.[1]
  const m = chave(rotulo).match(/^([A-Z]{3})[A-Z]*\s*(\d{2}|\d{4})?$/)
  const indice = m ? MESES.indexOf(m[1]!) : -1
  if (!m || indice < 0) return { rotulo, aba: null }
  const sufixo = m[2]
  const ano = sufixo ? (sufixo.length === 2 ? 2000 + Number(sufixo) : Number(sufixo)) : anoBase ? Number(anoBase) : anoDeHoje
  return { rotulo, aba: { mes: indice + 1, ano } }
}

// ---------------------------------------------------------------------------
// As colunas
// ---------------------------------------------------------------------------

export interface LinhaDaPlanilha {
  /** O nome do arquivo de onde veio, para os avisos. */
  arquivo: string
  rotuloDaAba: string
  /** A linha no arquivo, como o Google mostra (a 1 é o cabeçalho). */
  numero: number
  nome: string
  telefone: string
  dpp: string
  origem: string
  whats: string
  primeiroRetorno: string
  ultimoContato: string
  prazo: string
  prioridade: string
  responsavel: string
  primeiroRetornoRepescagem: string
  ultimoContatoRepescagem: string
  pendencia: string
  resultado: string
  nb: boolean
}

type Coluna = Exclude<keyof LinhaDaPlanilha, 'arquivo' | 'rotuloDaAba' | 'numero' | 'nb'> | 'nb'

/**
 * AS COLUNAS PELO TÍTULO, não pela posição: a aba de JAN 27 tem oito colunas a
 * mais no fim, e uma aba futura pode trocar a ordem. "1º RETORNO" e "Último
 * contato" aparecem DUAS vezes — a primeira é a do vendedor, a segunda a da
 * repescagem.
 */
function mapaDeColunas(cabecalho: string[]): Partial<Record<Coluna, number>> {
  const mapa: Partial<Record<Coluna, number>> = {}
  cabecalho.forEach((titulo, i) => {
    const k = chave(titulo)
    if (!k) return
    const marcar = (col: Coluna) => {
      if (mapa[col] === undefined) mapa[col] = i
    }
    if (k.startsWith('NOME')) marcar('nome')
    else if (k.startsWith('TELEFONE') || k.startsWith('CELULAR')) marcar('telefone')
    else if (k === 'DPP' || k.startsWith('DPP ')) marcar('dpp')
    else if (k.startsWith('ORIGEM')) marcar('origem')
    else if (k === 'WHATS' || k === 'WHATSAPP') marcar('whats')
    else if (k.startsWith('1 RETORNO')) {
      if (mapa.primeiroRetorno === undefined) mapa.primeiroRetorno = i
      else marcar('primeiroRetornoRepescagem')
    } else if (k.startsWith('ULTIMO')) {
      if (mapa.ultimoContato === undefined) mapa.ultimoContato = i
      else marcar('ultimoContatoRepescagem')
    } else if (k.startsWith('PRAZO')) marcar('prazo')
    else if (k.includes('PRIORIDADE')) marcar('prioridade')
    else if (k.startsWith('RESPONSAVEL')) marcar('responsavel')
    else if (k.startsWith('PENDENCIA')) marcar('pendencia')
    else if (k.startsWith('RESULTADO')) marcar('resultado')
    else if (k === 'NB' || k.includes('NEW BORN')) marcar('nb')
  })
  return mapa
}

export interface ArquivoLido {
  arquivo: string
  rotuloDaAba: string
  /** A aba como o nome do arquivo diz; nulo quando não deu para ler. */
  abaSugerida: Aba | null
  linhas: LinhaDaPlanilha[]
  /** Linhas sem nome nem telefone — a planilha tem centenas, com o NB desmarcado. */
  vazias: number
  /** Preenchido quando o arquivo não é a planilha esperada. */
  erro: string | null
}

export function lerArquivo(arquivo: string, texto: string, anoDeHoje: number): ArquivoLido {
  const { rotulo, aba } = abaDoArquivo(arquivo, anoDeHoje)
  const tabela = lerCsv(texto)
  const cabecalho = tabela[0] ?? []
  const col = mapaDeColunas(cabecalho)
  if (col.nome === undefined || col.telefone === undefined) {
    return {
      arquivo,
      rotuloDaAba: rotulo,
      abaSugerida: aba,
      linhas: [],
      vazias: 0,
      erro: 'Não parece uma aba do PAINEL DE VENDAS: falta a coluna Nome ou a Telefone na primeira linha.',
    }
  }
  const celula = (l: string[], c: Coluna) => {
    const i = col[c]
    return i === undefined ? '' : (l[i] ?? '').replace(/\s+/g, ' ').trim()
  }
  const linhas: LinhaDaPlanilha[] = []
  let vazias = 0
  tabela.slice(1).forEach((l, i) => {
    const nome = celula(l, 'nome')
    const telefone = celula(l, 'telefone')
    if (!nome && !telefone) {
      vazias++
      return
    }
    linhas.push({
      arquivo,
      rotuloDaAba: rotulo,
      numero: i + 2,
      nome,
      telefone,
      dpp: celula(l, 'dpp'),
      origem: celula(l, 'origem'),
      whats: celula(l, 'whats'),
      primeiroRetorno: celula(l, 'primeiroRetorno'),
      ultimoContato: celula(l, 'ultimoContato'),
      prazo: celula(l, 'prazo'),
      prioridade: celula(l, 'prioridade'),
      responsavel: celula(l, 'responsavel'),
      primeiroRetornoRepescagem: celula(l, 'primeiroRetornoRepescagem'),
      ultimoContatoRepescagem: celula(l, 'ultimoContatoRepescagem'),
      pendencia: celula(l, 'pendencia'),
      resultado: celula(l, 'resultado'),
      nb: chave(celula(l, 'nb')) === 'TRUE' || chave(celula(l, 'nb')) === 'VERDADEIRO',
    })
  })
  return { arquivo, rotuloDaAba: rotulo, abaSugerida: aba, linhas, vazias, erro: null }
}

// ---------------------------------------------------------------------------
// Telefone e DPP
// ---------------------------------------------------------------------------

/** O espelho EXATO de `normalizar_telefone` (migration 20261201055733). */
export function normalizarTelefone(texto: string): string | null {
  let d = texto.replace(/\D/g, '')
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2)
  if (d.length !== 10 && d.length !== 11) return null
  const terceiro = d[2] ?? ''
  if (d.length === 10 && terceiro >= '6' && terceiro <= '9') d = `${d.slice(0, 2)}9${d.slice(2)}`
  return `+55${d}`
}

function diaValido(ano: number, mes: number, dia: number): boolean {
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  return d.getUTCFullYear() === ano && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia
}

const iso = (ano: number, mes: number, dia: number) =>
  `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`

export type ProblemaDaDpp = 'vazia' | 'ilegivel' | 'fora_da_aba'

/**
 * "01/12" vira um dia com o ano da ABA — o mais perto do mês dela, porque a
 * aba de JAN 27 também tem DPP de fevereiro. Uma DPP a mais de um mês da aba
 * entra, com aviso: quase sempre é dia e mês trocados.
 */
export function dppDaLinha(texto: string, aba: Aba): { dia: string | null; problema: ProblemaDaDpp | null } {
  if (!texto.trim()) return { dia: null, problema: 'vazia' }
  const m = texto.trim().match(/^(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2}|\d{4}))?$/)
  if (!m) return { dia: null, problema: 'ilegivel' }
  const dia = Number(m[1])
  const mes = Number(m[2])
  if (mes < 1 || mes > 12) return { dia: null, problema: 'ilegivel' }
  if (m[3]) {
    const ano = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
    if (!diaValido(ano, mes, dia)) return { dia: null, problema: 'ilegivel' }
    const distancia = Math.abs((ano - aba.ano) * 12 + (mes - aba.mes))
    return { dia: iso(ano, mes, dia), problema: distancia > 1 ? 'fora_da_aba' : null }
  }
  const candidatos = [aba.ano - 1, aba.ano, aba.ano + 1]
    .map((ano) => ({ ano, distancia: Math.abs((ano - aba.ano) * 12 + (mes - aba.mes)) }))
    .sort((a, b) => a.distancia - b.distancia)
  const melhor = candidatos[0]!
  if (!diaValido(melhor.ano, mes, dia)) return { dia: null, problema: 'ilegivel' }
  return { dia: iso(melhor.ano, mes, dia), problema: melhor.distancia > 1 ? 'fora_da_aba' : null }
}

// ---------------------------------------------------------------------------
// Situação e origem — o vocabulário da planilha
// ---------------------------------------------------------------------------

export interface SituacaoDaLinha {
  situacao: SituacaoLead
  motivo: MotivoPerda | null
  /** O Whats ou o Resultado tinham um valor que esta tabela não conhece. */
  desconhecido: string | null
}

const WHATS_CONHECIDOS = ['', '1 CONTATO', 'NAO RESPONDE', 'NAO QUIS', 'JA NASCEU', 'SEM WHATS']
const RESULTADOS_CONHECIDOS = ['', 'NAO QUIS', 'PRAZO ENCERRADO', 'SEM WHATS']

export function situacaoDaLinha(l: LinhaDaPlanilha): SituacaoDaLinha {
  const w = chave(l.whats)
  const r = chave(l.resultado)
  const p = chave(l.pendencia)
  const desconhecido =
    !WHATS_CONHECIDOS.includes(w) && !w.startsWith('FECHADO')
      ? l.whats
      : !RESULTADOS_CONHECIDOS.includes(r) && !r.startsWith('VENDA')
        ? l.resultado
        : null

  if (r.startsWith('VENDA') || w.startsWith('FECHADO')) return { situacao: 'ganho', motivo: null, desconhecido }
  if (r === 'NAO QUIS' || w === 'NAO QUIS' || p === 'NAO QUIS') return { situacao: 'perdido', motivo: 'nao_quis', desconhecido }
  if (r === 'PRAZO ENCERRADO' || w === 'JA NASCEU' || p === 'PRAZO ENCERRADO')
    return { situacao: 'perdido', motivo: 'ja_nasceu', desconhecido }
  if (r === 'SEM WHATS' || w === 'SEM WHATS' || p === 'SEM WHATS')
    return { situacao: 'perdido', motivo: 'sem_whatsapp', desconhecido }
  const houveContato =
    w !== '' ||
    l.primeiroRetorno !== '' ||
    l.ultimoContato !== '' ||
    l.primeiroRetornoRepescagem !== '' ||
    l.ultimoContatoRepescagem !== ''
  return { situacao: houveContato ? 'em_contato' : 'novo', motivo: null, desconhecido }
}

export interface MaternidadeDaImportacao {
  id: string
  sigla: string
}

export interface OrigemDaLinha {
  origem: OrigemLead
  detalhe: string | null
  maternidadeId: string | null
  /** "CUPOM-XYZ" com uma sigla que o cadastro não tem. */
  siglaDesconhecida: string | null
}

/** "CUPOM-GNDI" é cupom da GNDI; "CELL GUI" é o lead que o vendedor trouxe. */
export function origemDaLinha(l: LinhaDaPlanilha, maternidades: MaternidadeDaImportacao[]): OrigemDaLinha {
  const k = chave(l.origem)
  const detalhe = l.origem || null
  if (k.startsWith('CUPOM')) {
    const sigla = k.replace(/^CUPOM\s*/, '')
    const m = sigla ? maternidades.find((x) => chave(x.sigla) === sigla) : undefined
    return { origem: 'cupom', detalhe, maternidadeId: m?.id ?? null, siglaDesconhecida: sigla && !m ? sigla : null }
  }
  if (k.startsWith('CELL') || k.startsWith('CEL ')) return { origem: 'vendedor', detalhe, maternidadeId: null, siglaDesconhecida: null }
  if (k.includes('INSTAGRAM')) return { origem: 'instagram', detalhe, maternidadeId: null, siglaDesconhecida: null }
  if (k.includes('INDICA')) return { origem: 'indicacao', detalhe, maternidadeId: null, siglaDesconhecida: null }
  if (k.includes('ANUNCIO')) return { origem: 'anuncio', detalhe, maternidadeId: null, siglaDesconhecida: null }
  return { origem: 'outro', detalhe, maternidadeId: null, siglaDesconhecida: null }
}

// ---------------------------------------------------------------------------
// Quem é quem
// ---------------------------------------------------------------------------

export interface NomeDaPlanilha {
  /** A chave do nome ("GUIZAO"), que liga a escolha às linhas. */
  chave: string
  /** Como a planilha escreve. */
  texto: string
  linhas: number
  /** Das linhas dele, quantas estão em REPESCAGEM na prioridade. */
  naRepescagem: number
}

export type PapelDoNome = { tipo: 'pessoa'; pessoaId: string } | { tipo: 'repescagem' } | { tipo: 'ninguem' }

/** Os nomes da coluna Responsável, do mais frequente ao menos. */
export function nomesDaPlanilha(linhas: LinhaDaPlanilha[]): NomeDaPlanilha[] {
  const mapa = new Map<string, NomeDaPlanilha>()
  for (const l of linhas) {
    const k = chave(l.responsavel)
    if (!k) continue
    const atual = mapa.get(k) ?? { chave: k, texto: l.responsavel, linhas: 0, naRepescagem: 0 }
    atual.linhas++
    if (chave(l.prioridade).includes('REPESCAGEM')) atual.naRepescagem++
    mapa.set(k, atual)
  }
  return [...mapa.values()].sort((a, b) => b.linhas - a.linhas)
}

/**
 * O PAPEL QUE A TELA SUGERE: o nome que aparece quase só em linhas da
 * repescagem É a repescagem; o resto é vendedor, e a pessoa se escolhe — a
 * menos que o nome seja exatamente o primeiro nome de alguém do comercial.
 */
export function papelSugerido(nome: NomeDaPlanilha, pessoas: { id: string; nome: string }[]): PapelDoNome | null {
  if (nome.linhas > 0 && nome.naRepescagem / nome.linhas >= 0.8) return { tipo: 'repescagem' }
  const igual = pessoas.filter((p) => chave(p.nome).split(' ')[0] === nome.chave)
  return igual.length === 1 ? { tipo: 'pessoa', pessoaId: igual[0]!.id } : null
}

// ---------------------------------------------------------------------------
// A importação montada
// ---------------------------------------------------------------------------

/** O que vai para `importar_leads`, uma linha por telefone. */
export interface LinhaParaImportar {
  aba: string
  linha: number
  mae_nome: string
  bebe_nome: string | null
  telefone: string
  dpp: string | null
  maternidade_id: string | null
  origem: OrigemLead
  origem_detalhe: string | null
  vendedor_id: string | null
  situacao: SituacaoLead
  motivo_perda: MotivoPerda | null
  interesse_new_born: boolean
  observacao: string | null
  planilha: Record<string, unknown>
}

export type TipoDeAviso =
  | 'fora_telefone'
  | 'fora_nome'
  | 'juntadas'
  | 'nomes_diferentes'
  | 'dpp_vazia'
  | 'dpp_ilegivel'
  | 'dpp_fora_da_aba'
  | 'sigla_desconhecida'
  | 'vocabulario'
  | 'sem_vendedor'

export interface Aviso {
  tipo: TipoDeAviso
  /** "DEZ, linha 37". */
  onde: string
  /** O nome da linha, para o gestor achar na planilha — fica só na tela. */
  nome: string
  detalhe?: string
}

export interface Importacao {
  linhas: LinhaParaImportar[]
  avisos: Aviso[]
  /** Linhas com dado em todos os arquivos. */
  lidas: number
  porSituacao: Record<SituacaoLead, number>
  /** Quantos leads cada pessoa recebe (id → n), e quantos ficam sem ninguém. */
  porVendedor: Map<string | null, number>
  /** Vendedor pela origem: "CUPOM-GNDI" → pessoa — o que a repescagem usa. */
  vendedorPelaOrigem: Map<string, string>
}

const PESO: Record<SituacaoLead, number> = { ganho: 4, perdido: 3, negociando: 2, em_contato: 2, novo: 1 }

/**
 * MONTA A IMPORTAÇÃO. Cada linha vira situação, origem, DPP e vendedor; depois
 * as linhas se JUNTAM por telefone — a mesma família entra duas vezes quando
 * chega pelo cupom e pelo celular do vendedor. Fica a linha que diz mais (venda,
 * perda, contato, nada — nessa ordem); as outras vão para o retrato, e o nome
 * diferente vai para a observação, para não se perder.
 */
export function montarImportacao(
  arquivos: { lido: ArquivoLido; aba: Aba }[],
  papeis: Map<string, PapelDoNome>,
  maternidades: MaternidadeDaImportacao[],
): Importacao {
  const avisos: Aviso[] = []
  const onde = (l: LinhaDaPlanilha) => `${l.rotuloDaAba}, linha ${l.numero}`

  interface Montada {
    l: LinhaDaPlanilha
    telefone: string
    situacao: SituacaoDaLinha
    origem: OrigemDaLinha
    dpp: string | null
    ordem: number
  }

  // 1. Cada linha, sozinha.
  const montadas: Montada[] = []
  let ordem = 0
  let lidas = 0
  for (const { lido, aba } of arquivos) {
    for (const l of lido.linhas) {
      lidas++
      ordem++
      const telefone = normalizarTelefone(l.telefone)
      if (!l.nome) {
        avisos.push({ tipo: 'fora_nome', onde: onde(l), nome: '(sem nome)' })
        continue
      }
      if (!telefone) {
        avisos.push({ tipo: 'fora_telefone', onde: onde(l), nome: l.nome, detalhe: l.telefone })
        continue
      }
      const situacao = situacaoDaLinha(l)
      const origem = origemDaLinha(l, maternidades)
      const dpp = dppDaLinha(l.dpp, aba)
      if (dpp.problema === 'vazia') avisos.push({ tipo: 'dpp_vazia', onde: onde(l), nome: l.nome })
      if (dpp.problema === 'ilegivel') avisos.push({ tipo: 'dpp_ilegivel', onde: onde(l), nome: l.nome, detalhe: l.dpp })
      if (dpp.problema === 'fora_da_aba')
        avisos.push({ tipo: 'dpp_fora_da_aba', onde: onde(l), nome: l.nome, detalhe: l.dpp })
      if (origem.siglaDesconhecida)
        avisos.push({ tipo: 'sigla_desconhecida', onde: onde(l), nome: l.nome, detalhe: l.origem })
      if (situacao.desconhecido)
        avisos.push({ tipo: 'vocabulario', onde: onde(l), nome: l.nome, detalhe: situacao.desconhecido })
      montadas.push({ l, telefone, situacao, origem, dpp: dpp.dia, ordem })
    }
  }

  // 2. O vendedor pela origem, tirado da própria planilha: o mais frequente
  //    entre as linhas cujo responsável é uma pessoa escolhida.
  const contagem = new Map<string, Map<string, number>>()
  for (const m of montadas) {
    const papel = papeis.get(chave(m.l.responsavel))
    if (papel?.tipo !== 'pessoa') continue
    const k = chave(m.l.origem)
    const porPessoa = contagem.get(k) ?? new Map<string, number>()
    porPessoa.set(papel.pessoaId, (porPessoa.get(papel.pessoaId) ?? 0) + 1)
    contagem.set(k, porPessoa)
  }
  const vendedorPelaOrigem = new Map<string, string>()
  for (const [k, porPessoa] of contagem) {
    const [melhor] = [...porPessoa.entries()].sort((a, b) => b[1] - a[1])
    if (melhor) vendedorPelaOrigem.set(k, melhor[0])
  }
  const vendedorDe = (l: LinhaDaPlanilha): string | null => {
    const papel = papeis.get(chave(l.responsavel))
    if (papel?.tipo === 'pessoa') return papel.pessoaId
    if (papel?.tipo === 'ninguem') return null
    // Repescagem, ou responsável em branco: o vendedor da origem.
    return vendedorPelaOrigem.get(chave(l.origem)) ?? null
  }

  // 3. Junta por telefone.
  const grupos = new Map<string, Montada[]>()
  for (const m of montadas) {
    const g = grupos.get(m.telefone) ?? []
    g.push(m)
    grupos.set(m.telefone, g)
  }

  const linhas: LinhaParaImportar[] = []
  const porSituacao: Record<SituacaoLead, number> = { novo: 0, em_contato: 0, negociando: 0, ganho: 0, perdido: 0 }
  const porVendedor = new Map<string | null, number>()

  for (const grupo of grupos.values()) {
    const vencedora = [...grupo].sort(
      (a, b) => PESO[b.situacao.situacao] - PESO[a.situacao.situacao] || a.ordem - b.ordem,
    )[0]!
    const outras = grupo.filter((m) => m !== vencedora)
    const l = vencedora.l
    const [mae = '', ...resto] = l.nome.split('/').map((s) => s.trim())
    const bebe = resto.filter(Boolean).join(' / ')
    const primeiro = (nome: string) => chave(nome).split(' ')[0] ?? ''
    const outrosNomes = outras.filter((m) => primeiro(m.l.nome) !== primeiro(l.nome))

    if (outras.length > 0)
      avisos.push({
        tipo: 'juntadas',
        onde: [vencedora, ...outras].map((m) => onde(m.l)).join(' + '),
        nome: l.nome,
      })
    if (outrosNomes.length > 0)
      avisos.push({
        tipo: 'nomes_diferentes',
        onde: onde(l),
        nome: l.nome,
        detalhe: outrosNomes.map((m) => m.l.nome).join(', '),
      })

    // Sem vendedor por escolha ("ninguém") não é aviso, nem o nome que ainda não
    // foi escolhido (a tela não deixa importar assim); o resto é: nem o
    // responsável nem a origem disseram de quem era.
    const vendedor = vendedorDe(l)
    const papelDoResponsavel = papeis.get(chave(l.responsavel))
    const naoEscolhido = l.responsavel !== '' && papelDoResponsavel === undefined
    if (vendedor === null && !naoEscolhido && papelDoResponsavel?.tipo !== 'ninguem')
      avisos.push({ tipo: 'sem_vendedor', onde: onde(l), nome: l.nome, detalhe: l.origem || '(sem origem)' })

    const planilha: Record<string, unknown> = {}
    const guardar = (k: string, v: string) => {
      if (v) planilha[k] = v
    }
    guardar('origem', l.origem)
    guardar('dpp', l.dpp)
    guardar('whats', l.whats)
    guardar('primeiro_retorno', l.primeiroRetorno)
    guardar('ultimo_contato', l.ultimoContato)
    guardar('prazo', l.prazo)
    guardar('prioridade', l.prioridade)
    guardar('responsavel', l.responsavel)
    guardar('primeiro_retorno_repescagem', l.primeiroRetornoRepescagem)
    guardar('ultimo_contato_repescagem', l.ultimoContatoRepescagem)
    guardar('pendencia', l.pendencia)
    guardar('resultado', l.resultado)
    if (outras.length > 0) planilha.linhas_juntadas = outras.map((m) => onde(m.l))

    const observacao =
      outrosNomes.length > 0
        ? `Na planilha, este telefone também aparece como: ${outrosNomes
            .map((m) => `${m.l.nome} (${onde(m.l)})`)
            .join('; ')}.`
        : null

    linhas.push({
      aba: l.rotuloDaAba,
      linha: l.numero,
      mae_nome: mae || l.nome,
      bebe_nome: bebe || null,
      telefone: vencedora.telefone,
      dpp: vencedora.dpp,
      maternidade_id: vencedora.origem.maternidadeId,
      origem: vencedora.origem.origem,
      origem_detalhe: vencedora.origem.detalhe,
      vendedor_id: vendedor,
      situacao: vencedora.situacao.situacao,
      motivo_perda: vencedora.situacao.motivo,
      interesse_new_born: grupo.some((m) => m.l.nb),
      observacao,
      planilha,
    })
    porSituacao[vencedora.situacao.situacao]++
    porVendedor.set(vendedor, (porVendedor.get(vendedor) ?? 0) + 1)
  }

  return { linhas, avisos, lidas, porSituacao, porVendedor, vendedorPelaOrigem }
}
