# Painel comercial — desenho (rascunho, revisado em 18/11/2026)

Proposta para discutir antes de implementar. Nada disto existe ainda. O que está marcado
**[a confirmar]** precisa da palavra do gestor.

---

## 1. O que é

Hoje o comercial trabalha em três planilhas e no celular da empresa. O sistema já cobre o
DEPOIS da venda (caso, valor vendido, tabela de preços, ofertas de Reels/New Born/Foto/Livro e
retorno agendado no modo comercial do relatório externo). Falta o ANTES: o **lead** — a mãe que
ainda não comprou.

A página comercial é onde o lead nasce, é trabalhado até virar venda (ou não), e de onde a venda
vira **caso** — o mesmo caso que o Quadro já opera. O **Calendário** passa a morar dentro dela
(decisão de 18/11: "ele importa apenas pra ele"). Depois entram a caixa de entrada do WhatsApp e
o robô (Z-API × oficial ainda pendente) e o "monte seu pacote" do cliente.

---

## 2. O que as planilhas dizem (conferido nos CSVs de 18/11)

### "PAINEL DE VENDAS" — os leads, uma aba por MÊS DA DPP

Medido na aba de OUTUBRO/26 (183 leads):

- **O prazo do vendedor é sempre DPP − 10 dias**: 142 de 142 linhas com prazo. A DPP é a data
  provável do parto informada pela mãe ou pelo pai — pode mudar, e o prazo anda junto.
- **Quem vende depende da origem.** Cupom da GNDI → Guizão; cupom da HSC → Rafinha; "CELL GUI"
  só fecha com o Guizão e "CELL RAFA" só com a Rafinha (parece ser o lead que o próprio vendedor
  trouxe **[a confirmar]**). Origens: cupom GNDI 136, CELL GUI 29, cupom HSC 13, CELL RAFA 5.
- **Passou o prazo sem venda, o lead vai para a REPESCAGEM da Vavá** (confirmado): 1º retorno,
  2º retorno, aguardando. Ela também fecha ("FECHADO VAVÁ").
- **Resultados do mês:** 46 vendas (Guizão 40, Rafinha 5, Vavá 1), 25 não quis, 13 já nasceu
  ("prazo encerrado" = perda, confirmado), 3 sem WhatsApp, 1 virou BIRTH, e 89 ainda em
  repescagem — **metade dos leads cai na repescagem**.
- **Conversão por origem** (só para mostrar o que o painel vai responder sozinho): cupom GNDI
  ~16%, CELL GUI ~66%.
- **NB** = interesse em New Born (confirmado). Em outubro, nenhum marcado.
- **Qualidade do dado:** 1 telefone inválido, 2 telefones repetidos, formatos misturados
  ("41 9112-2423", "41996275033") — a importação normaliza e aponta o que não deu.

### "VENDAS 2026" — o registro da venda, pelo DIA DA VENDA

Data da venda, mãe/bebê, pacote, valor, maternidade, mês da DPP, total da semana e do mês por
vendedor e por maternidade, e às vezes o **id do evento do Google** (o mesmo
`google_calendar_event_id` dos casos). Isto o sistema JÁ tem: `vendas_do_caso` + o modo
**Vendas** do relatório externo, que conta pelo dia em que a venda foi lançada.

### "PARTOS 2026" — o financeiro de cada parto, um bloco por vendedor

- **A divisão do trabalho comercial está nos títulos dos blocos:** Guizão = Brígida, HNSG,
  Unimed, Curitiba, Mackenzie, Rocio, Luiza Marillac; Rafinha = Santa Cruz; **Vavá = BIRTH,
  Reels, Foto/Livro e New Born** (a venda depois do parto). É a regra de distribuição que o
  robô vai precisar.
- Por parto: valor bruto, valor do New Born, forma de pagamento (link 6x/10x, Pix, crédito,
  dinheiro, **sorteio** — o prêmio do cupom —, "free médico", "já faturado"), data e NSU do
  pagamento, Uber, taxa do banco, taxa da maternidade (Curitiba R$ 110, Graças R$ 62,70),
  alimentação, custo do álbum (R$ 427), NF (~2,67% do valor), total de débitos e **líquido**.
- Uber e alimentação o sistema já tem (`despesas`). O resto — taxas, NF, líquido — é a margem
  por venda e esbarra no "não recriar status financeiro" do CLAUDE.md: **fase F**, com OK do
  gestor e a mudança registrada no CLAUDE.md.

---

## 3. Banco

### Tabelas novas

**`leads`** — uma linha por mãe em negociação.

| Coluna | Tipo | Nota |
|---|---|---|
| `mae_nome`, `bebe_nome` | text | bebê opcional |
| `telefone` | text | normalizado `+55DDDNÚMERO`; único entre leads ABERTOS (índice parcial) — é a chave que a caixa do WhatsApp vai usar |
| `dpp` | date | editável; o prazo anda junto |
| `maternidade_id` | fk | |
| `origem` | enum `origem_lead` | cupom · trazido pelo vendedor ("CELL") · anúncio · Instagram · indicação · monte seu pacote · outro |
| `origem_detalhe` | text | ex.: "Sorteio GNDI nov/26"; depois, o id do anúncio |
| `situacao` | enum `situacao_lead` | novo · em_contato · negociando · ganho · perdido |
| `motivo_perda` | enum | não quis · já nasceu · sem WhatsApp · sem resposta · outro (+ texto) |
| `vendedor_id` | fk pessoas | quem tem a venda (o "Responsável/Venda") |
| `proximo_retorno_em` | timestamptz | data PLANEJADA (a 3.4 permite) |
| `caso_id` | fk casos | preenchido quando vira venda — inclusive "virou BIRTH" |
| `interesse_new_born` | bool | a coluna NB |
| `observacao` | text | |

**`contatos_do_lead`** — APPEND-ONLY, como `eventos`. Cada toque: quem, quando (`now()` do
servidor), canal, resultado (sem resposta · respondeu · pediu retorno · mandou proposta) e nota.
"1º retorno", "último contato", "2º retorno da Vavá" saem DAQUI, contados — nunca digitados.

**`vendedores_da_maternidade`** — cadastro: maternidade → pessoa (GNDI → Guizão, HSC → Rafinha…),
editável pela gestão. Lead novo nasce com o vendedor da maternidade; "CELL" nasce com quem
trouxe. É a mesma tabela que o robô vai ler para distribuir.

**Repescagem é marca na pessoa** (`pessoas.faz_repescagem`, como as marcas do sino do New Born),
não nome no código.

### Derivado, não guardado (view `leads_do_comercial`, `security_invoker`)

- `prazo_venda` = `dpp − 10 dias` (o 10 mora num lugar só).
- `prioridade` = normal (>10 dias) · acompanhar (6–10) · atenção (3–5) · urgente (0–2, e daí até a
  DPP) · repescagem (passou da DPP) — só em lead aberto. É a legenda da planilha virando conta.
- **`fase` = venda, repescagem ou histórico**, pela DPP (30/12/2026, ver a linha do tempo abaixo).
  **Nada é reescrito pelo relógio** (mesmo argumento do sino e da avaliação de 15 dias); o
  `vendedor_id` continua dizendo quem teve a venda, e quem trabalhou a repescagem fica nos contatos.
- `ultimo_contato_em`, `total_contatos`, `retorno_atrasado`.

### A linha do tempo do lead (30/12/2026, do gestor)

| Momento | Fase | Na lista de quem |
|---|---|---|
| do cadastro até a DPP | venda (o prazo, DPP − 10, só o torna urgente) | o vendedor do hospital |
| da DPP até 10 dias depois | repescagem | só quem faz a repescagem, e a gestão |
| depois disso | histórico | ninguém; fica na visão Histórico |

Um retorno marcado para hoje ou depois segura o lead na repescagem até o dia dele, e corrigir a DPP
o devolve à fase certa. **A venda segue a fase**: fechou na repescagem, conta para quem a faz,
qualquer que seja o hospital.

### Histórico

Situação, vendedor, ganho e perda vão para **`eventos`**, que ganha a coluna `lead_id` (nullable,
com índice). A policy de leitura de `eventos` passa a esconder as linhas com `lead_id` de quem
não tem a tela Comercial. O payload leva ids e motivos, nunca telefone.

### RPCs (todas `security definer`, conferem `tem_tela('comercial')`, gravam evento)

| RPC | Faz |
|---|---|
| `criar_lead(...)` | cria com o vendedor da maternidade; telefone com lead aberto devolve o existente |
| `editar_lead(...)` | só dados (nome, DPP, maternidade, origem, NB, observação) |
| `registrar_contato_do_lead(lead, canal, resultado, nota, proximo_retorno)` | o gesto do dia a dia, em um toque |
| `agendar_retorno_do_lead(lead, quando)` | |
| `passar_lead(lead, pessoa, motivo)` | troca de vendedor com registro |
| `marcar_lead_perdido(lead, motivo, texto)` / `reabrir_lead(lead, motivo)` | |
| `fechar_lead(lead, ...)` | cria o CASO (lógica de `criar_caso`, vai ao Google), lança a venda e liga `caso_id` |
| `definir_vendedor_da_maternidade(...)` | cadastro, só gestão |

### Segurança e LGPD

Telefone + DPP + maternidade de gestante é dado sensível. RLS por `tem_tela('comercial')`;
GRANT só de SELECT para `authenticated` (escrita só por RPC); entradas no
`privilegios-esperados.txt` e na sonda do anon. Telefone e nota nunca em log nem em `eventos`.

---

## 4. O CRM — `/quadro/comercial`

**A meta (18/11/2026, do gestor): um CRM PREMIUM.** Não é uma aba do Quadro: é uma página própria,
com barra, cabeçalho e busca dela. Quem tem a função Vendedor ou Comercial começa nele ao entrar, e desde
31/12/2026 tem também o Quadro e o Calendário ("Ir para o Quadro", na barra do CRM); para a gestão, um item da barra lateral, e a logo do CRM leva de volta
às outras áreas.

### As referências (pesquisadas em 18/11) e o que cada uma deu

| CRM | O que veio dele |
|---|---|
| **Pipedrive** | todo negócio aberto tem um PRÓXIMO PASSO; o funil ordenado por ele; o atrasado em vermelho |
| **Close** | "smart views": listas que se esvaziam sozinhas conforme o trabalho anda (as visões de Leads) e a caixa de "hoje" × "futuro" (o Início e a agenda) |
| **HubSpot** | a ficha como "preview" numa gaveta ao lado da tabela; as visões como abas com contagem |
| **Attio / Twenty** | a busca rápida no Ctrl K / "/"; ficha com detalhes + linha do tempo; tabela e quadro como duas formas da mesma lista |
| **Kommo** | é o CRM de WhatsApp do Brasil: o lugar reservado para as Conversas, ligadas ao lead (fase D) |

O componente de painel que o gestor mandou (um "app dashboard shell" de shadcn) é REFERÊNCIA DE
ESTRUTURA — barra recolhível que vira gaveta no celular, cabeçalho com caminho e busca, cartões de
número, tabela que ordena com filtros e paginação —, e foi feito com as peças da casa: sem shadcn,
sem lucide, sem as cores dele. Os gráficos dele ficam para a página de Desempenho (fase C).

### As páginas (`crm/navegacao.ts`, a tabela única)

- **Início** — duas caras (30/12/2026). Quem vende vê **o dia**: quantas famílias atender hoje, em
  urgentes, normais e repescagem, um quadradinho por família, e as primeiras da fila. A gestão vê **o
  dia do time**: quanto falta a cada pessoa, o que já foi atendido e como ficou. Embaixo, metas, a
  semana e o ranking.
- **Leads** — a planilha como tabela, com as **abas dos meses** no alto (30/12/2026): "Para hoje", um
  mês de DPP por aba, "Sem DPP" e "Todos os meses". Dentro do mês, o placar e as visões (Em venda,
  Urgentes, Atenção, Recorrentes, Repescagem, Sem vendedor, Incompletos, Fechados, Perdidos, Histórico, Todos os
  leads — Repescagem e Histórico só para quem faz a repescagem e a gestão), busca e filtros
  (maternidade, origem, prioridade, vendedor), colunas que ordenam. No celular vira lista de cartões.
- **Funil** — colunas por situação (Novos, Em contato, Negociando, e Fechou/Perdido do mês),
  ordenadas pelo próximo passo. Arrastar (só no mouse) abre o MESMO gesto da ficha: registrar
  contato (já com "mandou proposta" em Negociando), fechou, perdido.
- **Distribuição** — quem atende cada maternidade e quem faz a repescagem. Todo mundo lê; só a tela
  Equipe muda.
- **Conferir vendas** — as vendas que parecem da repescagem e estão no nome de outra pessoa; a gestão
  passa para quem vendeu ou confirma.
- **Em breve**, cada uma dizendo o que vai ser e a fase: Conversas (D), Agenda (B), Pós-venda (B),
  Vendas (F), Desempenho (C), Automações (E), Monte seu pacote (G). Agenda e Pós-venda levam ao lugar
  onde esse trabalho mora hoje (o Calendário e o modo comercial do relatório externo).

### O que vale em todas

- **A ficha do lead** abre numa gaveta à direita (`?lead=` no endereço) e não bloqueia a lista:
  tocar em outro lead troca a ficha. No alto, a contagem do prazo no lugar do retrato, WhatsApp e
  Registrar contato à vista, o resto em "Mais". No corpo: próximo passo, régua do prazo, detalhes,
  atividade.
- **A lente Meus · Equipe** no cabeçalho vale para Leads, Funil e Agenda; o Início tem o filtro dele.
- **A busca rápida** (Ctrl K, ⌘ K, "/") acha a família pelo nome ou pelo telefone, leva a qualquer
  página e cria lead.
- **A cor é da casa:** a barra no índigo da marca, o rosa marcando a página aberta, siglas de
  maternidade em mono (a regra do sistema), e a contagem do prazo com a legenda da planilha.

## 5. Fases

| Fase | Entrega | Depende de |
|---|---|---|
| **A** | leads + contatos + prioridade/repescagem + vendedor por maternidade + Hoje + Todos + ficha + wa.me + importação | seção 6 |
| **B** | Funil + fechar venda → caso + Calendário e Pós-venda trazidos para dentro | A |
| **C** | números do comercial (conversão por origem, vendedor, repescagem) | A rodando um mês |
| **D** | caixa de entrada do WhatsApp, com o canal trocável | decisão Z-API × oficial |
| **E** | robô de IA no 1º atendimento + distribuição (lê `vendedores_da_maternidade`) | D |
| **F** | financeiro das vendas ("Partos 2026": taxas, NF, líquido) | OK do gestor + CLAUDE.md |
| **G** | **"Monte seu pacote"** — ver abaixo | A; tabela de preços completa |

### G — "Monte seu pacote" (pedido do gestor, 18/11)

O cliente monta o próprio pacote "como num totem do McDonald's": escolhe a maternidade, o pacote
e os adicionais (Reels, New Born, Foto/Livro), vê o preço (a `precos_dos_pacotes` que já existe)
e envia. Do outro lado nasce um **lead** já com o pacote escolhido, na fila do vendedor daquela
maternidade (e, mais à frente, o robô manda o link).

Anotações para quando chegar a vez:
- É a **primeira porta pública** do sistema: hoje o `anon` não tem nada. Ela entra por uma Edge
  Function própria (a regra da seção 4 do CLAUDE.md: confere o pedido ANTES de usar a chave, e
  GRANT do tamanho exato), com anti-robô (o Turnstile da Cloudflare cabe, o site já está lá),
  limite por telefone e caixa de consentimento LGPD.
- Lugar natural: a raiz `clickbaby.com.br/`, que está livre para a landing.
- Preço público é decisão comercial: a tabela hoje só é lida por quem vê a venda.

---

## 6. Respostas do gestor (18/11) e o que ainda falta

Respondido:
- **Vendedor por maternidade**: a lista do "Partos 2026" vale para os leads, e **Fátima, Graças e
  Materdei ficam com o Guizão**. Na prática: tudo com o Guizão, menos a Santa Cruz (Rafinha). A
  tela já tem o cadastro ("Quem atende o quê", só para quem tem a tela Equipe) — falta preencher.
- **Repescagem**: só a Vavá, a partir da DPP e por 10 dias (revisto em 30/12/2026; era do prazo).
- **"Sem WhatsApp"** é perda (como "já nasceu").
- **Importação**: os meses passados entram como HISTÓRICO, para o painel de números já nascer com
  comparação; os meses com DPP pela frente entram como leads vivos.
- **Calendário**: fica nos dois lugares (barra lateral e aba do Comercial), **mas criar caso
  passa a ser só do comercial** — isso muda `criar_caso` (hoje é `eh_adm()`) e o "+ Novo caso" do
  Calendário; entra na fase B, junto com "fechar venda → caso".

Falta:
1. **"CELL GUI / CELL RAFA"** — o usuário vai perguntar ao gestor. Enquanto isso, a origem
   `vendedor` ("Celular do vendedor" na tela) cobre os dois, com o detalhe no texto da origem.

---

## 7. O que já está feito

- **A1 — banco** (migration `20261118150001`): tabelas, view, RPCs, eventos com `lead_id`, 29
  testes pgTAP. Branch `feat/comercial-leads-banco`.
- **A2 — o CRM** (`src/features/comercial`, branch `feat/comercial-tela`): ver a seção 4. A
  primeira versão (uma página com abas, dentro do Quadro) foi recusada pelo gestor no mesmo dia
  ("ficou tudo muito amontoado"; "é uma NOVA PÁGINA"; "um CRM premium") e virou o CRM.
- **A3 — importação** (01/12/2026; banco na migration `20261201055739`, tela em
  `paginas/ImportarDoCrm.tsx` e `importacao/planilha.ts`): a gestão solta as abas em CSV na página
  "Importar planilha" do CRM, diz quem é quem na coluna Responsável e confere antes de importar. A
  preocupação do usuário mandou no desenho — **lead não é caso, e a importação não pode encher a
  agenda**: os leads entram SÓ no CRM, num lote **EM TESTE** (o Fechou só marca a venda, sem caso,
  até a gestão liberar), e o lote se **desfaz** (saem os leads que ninguém mexeu). A venda e a perda
  da planilha entram encerradas **sem data**; os contatos da planilha ficam no retrato da linha
  ("Na planilha", na ficha), e não viram contatos do CRM — a planilha não tem a hora de cada um. Um
  telefone, um lead: as 591 linhas de NOV/26 a MAR/27 viraram 556 leads (33 telefones repetidos,
  6 com nomes diferentes). O script local que este plano previa virou a tela: assim quem importa é
  a gestão, com a conta dela, e nada passa por `service_role`. Os CSVs continuam fora do repositório.
- **A função Vendedor e a linha do tempo do lead** (30/12/2026; migrations `20261230200001` e
  `20261230200002`): o papel, as fases pela DPP, a venda da repescagem para quem a faz e a conferência
  das vendas antigas.
- **O trabalho de hoje em porção, os dois Inícios e as abas de mês** (30/12/2026, sem migration): os
  normais têm teto de 10 por pessoa por dia, e o número só desce (`lib/hoje.ts`). As listas só trazem
  quem tem a função Vendedor, e o lead no nome de outra pessoa vai para "Sem vendedor" (o detalhe está no
  CLAUDE.md, seção 13).

---

## 8. A fase B — o plano (24/11/2026)

Decidido com o usuário nesse dia, em cima do que o gestor já tinha dito em 18/11:

- **"Fechou" abre o formulário do caso JÁ PREENCHIDO** com o lead (mãe, bebê, maternidade, DPP,
  New Born) — o mesmo formulário do Calendário, com a tabela de preços. Salvar cria o caso, lança
  a venda, grava o contrato e fecha o lead numa transação só (`fechar_lead`). O evento vai sozinho
  para o Google pelo sync, como todo caso criado no sistema.
- **O valor do pacote é OBRIGATÓRIO no fechamento.** A trava é do banco. Pelo Calendário segue
  opcional. O link do contrato também era, e deixou de ser em 30/12/2026 (pedido do gestor): entra
  depois, pelo "Editar caso" ou pelo "Lançar venda".
- **Criar caso é da tela Comercial** (vendedores e gestão); coordenação e financeiro deixam de
  criar. Editar passou a ser também da tela Comercial em 30/12/2026; cancelar continua do ADM.
- **Caso que já existe não se duplica:** antes de criar, o fechamento mostra os casos parecidos
  (mesmo primeiro nome da mãe, até 60 dias da DPP) e oferece LIGAR a um deles. Ligar a um caso
  sem valor o pede ali mesmo — menos no BIRTH, que é feito antes da venda.

### As entregas, em ordem

| | Entrega | Onde |
|---|---|---|
| **B1** ✅ | banco: `fechar_lead`, `casos_parecidos_do_lead`, `criar_caso` da tela Comercial, o "+ Novo caso" do Calendário seguindo a regra | PR para a main (`feat/comercial-fechar-lead-banco`) |
| **B2** ✅ | tela: "Fechou" na ficha e no Funil abrindo o formulário preenchido; os casos parecidos com "ligar a este"; o lead ganho mostra o caso dele (abrir no Calendário/Quadro) | `feat/comercial-tela` → homologação |
| **B3** ✅ | **Agenda** dentro do CRM (`/comercial/agenda`): o Calendário com os mesmos componentes, mais os RETORNOS dos leads como um tipo de item | `feat/comercial-tela` |
| **B4** | **Pós-venda** dentro do CRM (`/comercial/pos-venda`): o modo comercial do relatório externo (ofertas de Birth, Reels, New Born e Foto/Livro, e o retorno agendado) | `feat/comercial-tela` |
| **A3** ✅ | importação das planilhas: um lote em teste, que se desfaz; a venda e a perda da planilha encerradas sem data | página "Importar planilha" do CRM (gestão) |

### Para levar ao gestor antes de ligar o B na operação

1. **Quem escreve o parto na agenda depois do B?** Fechado no CRM, o evento vai sozinho. Se a
   equipe continuar escrevendo o mesmo parto à mão no Google, o sync cria um SEGUNDO caso. A
   regra precisa ser: venda fechada no CRM não se escreve na agenda.
2. **Pós-venda tem dono?** As ofertas (Birth, Reels, New Born, Foto/Livro) não têm vendedor. A
   planilha "Partos 2026" diz que é a Vavá; a lente "Meus" do Pós-venda pode ser "quem faz
   repescagem", ou todo mundo vê tudo.
3. **"CELL GUI / CELL RAFA"** — ainda aberto.

## Parto distante é recorrente (30/12/2026)

O lead em venda com o parto a mais de 30 dias (`DIAS_DO_PARTO_PERTO`) não entra no número de hoje: vive na
seção **Recorrentes** da fila, com a marca "Recorrente: 10 em 10 dias". O retorno combinado com a família é a
exceção, e conta. A regra está em `src/features/comercial/lib/hoje.ts`.
