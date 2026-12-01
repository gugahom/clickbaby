-- =============================================================================
-- A IMPORTAÇÃO DA PLANILHA "PAINEL DE VENDAS" PARA O CRM (01/12/2026, fase A3)
-- =============================================================================
--
-- O gestor quer o CRM com os leads de verdade para "fuçar" — ver o que funciona
-- antes de a equipe largar a planilha. A preocupação do usuário, com todas as
-- letras: os leads NÃO PODEM encher a agenda de coisas que ainda não são certas,
-- nem mexer no sistema que já está rodando. As escolhas desta migration saem daí:
--
-- 1. IMPORTAR NÃO CRIA NADA FORA DO CRM. Lead não é caso: nenhum gatilho liga
--    `leads` a `casos`, à agenda, ao Quadro ou ao Google, e a importação não marca
--    retorno (o retorno é o único item de lead que aparece na Agenda do CRM).
--
-- 2. A IMPORTAÇÃO NASCE EM TESTE, e lead de importação em teste NÃO VIRA CASO:
--    `fechar_lead` o recusa (criaria o caso na agenda da equipe e o evento no
--    Google) e `marcar_lead_ganho` recusa ligá-lo a um caso. A venda dele se
--    marca sem caso. Quando o comercial passar a usar o CRM de verdade, a gestão
--    LIBERA a importação (`liberar_importacao_de_leads`) — um gesto, com evento.
--
-- 3. CADA IMPORTAÇÃO É UM LOTE (`lotes_de_leads`) e se DESFAZ: o desfazer apaga
--    os leads do lote que ninguém mexeu (sem contato, sem evento, sem caso). O
--    lead mexido fica — o que foi registrado nele é histórico, e `eventos` e
--    `contatos_do_lead` são append-only. Por isso a importação não grava evento
--    POR LEAD: grava UM evento do lote, e o desfazer, outro.
--
-- 4. NADA DE DATA INVENTADA (invariante 3.4). A planilha não diz QUANDO a venda
--    fechou nem a hora de cada contato. O lead encerrado pela planilha fica com
--    `encerrado_em` NULO — "fechou, sem data" —, para não cair como "fechado em
--    dezembro" nos números do CRM; e os contatos da planilha NÃO viram linhas de
--    `contatos_do_lead` (que são carimbadas pelo servidor na hora do gesto). O
--    que a planilha dizia de cada lead fica num retrato fiel,
--    `leads_da_planilha`, que a ficha mostra.
--
-- 5. UM TELEFONE, UM LEAD — e a importação não duplica ninguém: telefone que já
--    está no CRM (aberto ou encerrado) fica de fora, e o resumo conta quantos.
--
-- 6. QUEM IMPORTA É A GESTÃO: telas Comercial E Equipe. Vendedor não importa
--    centenas de leads de uma vez.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. O lote
-- -----------------------------------------------------------------------------

create table public.lotes_de_leads (
  id            uuid primary key default gen_random_uuid(),
  criado_por    uuid not null references public.pessoas (id) on delete restrict,
  abas          text[] not null default '{}',
  resumo        jsonb not null default '{}'::jsonb,
  liberado_em   timestamptz,
  liberado_por  uuid references public.pessoas (id) on delete restrict,
  desfeito_em   timestamptz,
  desfeito_por  uuid references public.pessoas (id) on delete restrict,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint lotes_de_leads_liberado_tem_quem check ((liberado_em is null) = (liberado_por is null)),
  constraint lotes_de_leads_desfeito_tem_quem check ((desfeito_em is null) = (desfeito_por is null))
);

comment on table public.lotes_de_leads is
  'Uma importação da planilha PAINEL DE VENDAS. Nasce EM TESTE (liberado_em nulo): os leads dela não viram caso até a gestão liberar. Desfazer apaga os leads do lote que ninguém mexeu. Escrita só pelas RPCs de importação.';

create index lotes_de_leads_criado_por_idx on public.lotes_de_leads (criado_por);
create index lotes_de_leads_liberado_por_idx on public.lotes_de_leads (liberado_por);
create index lotes_de_leads_desfeito_por_idx on public.lotes_de_leads (desfeito_por);

create trigger lotes_de_leads_set_updated_at
  before update on public.lotes_de_leads
  for each row execute function public.set_updated_at();

alter table public.lotes_de_leads enable row level security;

create policy lotes_de_leads_select_comercial
  on public.lotes_de_leads
  for select
  to authenticated
  using ((select public.tem_tela('comercial')));

grant select on public.lotes_de_leads to authenticated;


-- -----------------------------------------------------------------------------
-- 2. O lead sabe de que lote veio
-- -----------------------------------------------------------------------------

alter table public.leads
  add column lote_id uuid references public.lotes_de_leads (id) on delete restrict;

comment on column public.leads.lote_id is
  'A importação da planilha de que este lead veio; nulo no lead criado no CRM.';

create index leads_lote_id_idx on public.leads (lote_id);

-- O lead encerrado PELA PLANILHA não tem data de encerramento: a planilha não
-- diz quando fechou, e inventar uma (o dia da importação) poria todas as vendas
-- antigas no "fechados no mês". Só o lead importado pode estar encerrado sem
-- data; reaberto e encerrado de novo no CRM, ele ganha a data do servidor.
alter table public.leads drop constraint leads_encerrado_tem_carimbo;
alter table public.leads add constraint leads_encerrado_tem_carimbo check (
  case
    when situacao in ('ganho', 'perdido') then encerrado_em is not null or lote_id is not null
    else encerrado_em is null
  end
);


-- -----------------------------------------------------------------------------
-- 3. O retrato da linha da planilha
-- -----------------------------------------------------------------------------

create table public.leads_da_planilha (
  lead_id    uuid primary key references public.leads (id) on delete cascade,
  lote_id    uuid not null references public.lotes_de_leads (id) on delete restrict,
  linha      jsonb not null default '{}'::jsonb check (jsonb_typeof(linha) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.leads_da_planilha is
  'O que a planilha dizia de cada lead importado (aba, Whats, 1º retorno, último contato, retornos da repescagem, pendência, prioridade, responsável, resultado), como texto — a ficha mostra. Não são contatos: a planilha não tem a hora de cada um, e contato é carimbado pelo servidor.';

create index leads_da_planilha_lote_id_idx on public.leads_da_planilha (lote_id);

create trigger leads_da_planilha_set_updated_at
  before update on public.leads_da_planilha
  for each row execute function public.set_updated_at();

alter table public.leads_da_planilha enable row level security;

create policy leads_da_planilha_select_comercial
  on public.leads_da_planilha
  for select
  to authenticated
  using ((select public.tem_tela('comercial')));

grant select on public.leads_da_planilha to authenticated;


-- -----------------------------------------------------------------------------
-- 4. A view ganha o lote
-- -----------------------------------------------------------------------------
-- DROP + CREATE: `l.*` foi expandido quando a view nasceu, e a coluna nova de
-- `leads` só entra recriando. Nada no banco depende da view.

drop view public.leads_do_comercial;

create view public.leads_do_comercial
with (security_invoker = true)
as
with hoje as (
  select (now() at time zone 'America/Sao_Paulo')::date as dia
),
contatos as (
  select
    c.lead_id,
    count(*)::int                                       as total_contatos,
    count(*) filter (where c.fase = 'repescagem')::int  as contatos_na_repescagem,
    max(c.ocorrido_em)                                  as ultimo_contato_em,
    min(c.ocorrido_em)                                  as primeiro_contato_em
  from public.contatos_do_lead c
  group by c.lead_id
)
select
  l.*,
  m.sigla                                         as maternidade_sigla,
  m.nome                                          as maternidade_nome,
  v.nome                                          as vendedor_nome,
  l.dpp - public.dias_de_prazo_da_venda()         as prazo_venda,
  (l.dpp - public.dias_de_prazo_da_venda()) - h.dia as dias_para_prazo,
  case
    when l.situacao in ('ganho', 'perdido') then null
    when l.dpp is not null and (l.dpp - public.dias_de_prazo_da_venda()) < h.dia then 'repescagem'
    else 'venda'
  end                                             as fase,
  case
    when l.situacao in ('ganho', 'perdido') or l.dpp is null then null
    when (l.dpp - public.dias_de_prazo_da_venda()) - h.dia < 0  then 'repescagem'
    when (l.dpp - public.dias_de_prazo_da_venda()) - h.dia <= 2 then 'urgente'
    when (l.dpp - public.dias_de_prazo_da_venda()) - h.dia <= 5 then 'atencao'
    when (l.dpp - public.dias_de_prazo_da_venda()) - h.dia <= 10 then 'acompanhar'
    else 'normal'
  end                                             as prioridade,
  coalesce(c.total_contatos, 0)                   as total_contatos,
  coalesce(c.contatos_na_repescagem, 0)           as contatos_na_repescagem,
  c.ultimo_contato_em,
  c.primeiro_contato_em,
  (l.situacao not in ('ganho', 'perdido') and l.proximo_retorno_em is not null
   and l.proximo_retorno_em < now())              as retorno_atrasado,
  (lo.id is not null and lo.liberado_em is null)  as lote_em_teste,
  (l.situacao in ('ganho', 'perdido') and l.encerrado_em is null) as encerrado_na_planilha
from public.leads l
cross join hoje h
left join public.maternidades m on m.id = l.maternidade_id
left join public.pessoas v on v.id = l.vendedor_id
left join contatos c on c.lead_id = l.id
left join public.lotes_de_leads lo on lo.id = l.lote_id;

comment on view public.leads_do_comercial is
  'Os leads com o que se calcula: prazo (DPP − dias_de_prazo_da_venda), prioridade da legenda da planilha (normal >10 dias, acompanhar 6–10, atenção 3–5, urgente 0–2, repescagem passou do prazo), fase (venda ou repescagem), contatos, retorno atrasado, e — desde 01/12/2026 — se o lead veio de uma importação ainda em teste e se foi encerrado pela planilha (sem data). security_invoker: valem as RLS das tabelas.';

grant select on public.leads_do_comercial to authenticated;


-- -----------------------------------------------------------------------------
-- 5. Importar
-- -----------------------------------------------------------------------------
-- A TELA LÊ A PLANILHA e manda as linhas prontas, já juntadas por telefone; o
-- banco confere tudo de novo e decide o que entra. Cada linha:
--   { aba, linha, mae_nome, bebe_nome, telefone, dpp ('AAAA-MM-DD' ou nulo),
--     maternidade_id, origem, origem_detalhe, vendedor_id, situacao,
--     motivo_perda, motivo_perda_texto, interesse_new_born, observacao,
--     planilha: {…o retrato…} }
-- AS MENSAGENS DE ERRO DIZEM SÓ A ABA E A LINHA, nunca o nome nem o telefone:
-- erro de banco vai para o log do Supabase (seção 10 do CLAUDE.md).

create function public.importar_leads(p_abas text[], p_linhas jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id    uuid := public.pessoa_do_comercial();
  v_lote_id      uuid;
  v_linha        jsonb;
  v_onde         text;
  v_telefone     text;
  v_dpp          date;
  v_origem       public.origem_lead;
  v_situacao     public.situacao_lead;
  v_motivo       public.motivo_perda_lead;
  v_texto        text;
  v_vendedor     uuid;
  v_maternidade  uuid;
  v_new_born     boolean;
  v_lead_id      uuid;
  v_vistos       text[] := '{}';
  v_criados      int := 0;
  v_ja_existiam  int := 0;
  v_repetidos    int := 0;
  v_por_situacao jsonb := '{}'::jsonb;
  v_resumo       jsonb;
begin
  if not public.tem_tela('equipe') then
    raise exception 'Importar a planilha é da gestão: precisa das telas Comercial e Equipe.';
  end if;

  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'Nenhuma linha para importar.';
  end if;

  if jsonb_array_length(p_linhas) > 3000 then
    raise exception 'São % linhas — importe no máximo 3000 de uma vez.', jsonb_array_length(p_linhas);
  end if;

  insert into public.lotes_de_leads (criado_por, abas)
  values (v_pessoa_id, coalesce(p_abas, '{}'))
  returning id into v_lote_id;

  for v_linha in select * from jsonb_array_elements(p_linhas) loop
    v_onde := format('Aba %s, linha %s',
                     coalesce(nullif(btrim(v_linha ->> 'aba'), ''), '?'),
                     coalesce(v_linha ->> 'linha', '?'));

    if jsonb_typeof(v_linha) <> 'object' then
      raise exception '%: a linha não veio no formato esperado.', v_onde;
    end if;

    begin
      v_dpp         := nullif(btrim(coalesce(v_linha ->> 'dpp', '')), '')::date;
      v_origem      := coalesce(nullif(btrim(coalesce(v_linha ->> 'origem', '')), ''), 'outro')::public.origem_lead;
      v_situacao    := coalesce(nullif(btrim(coalesce(v_linha ->> 'situacao', '')), ''), 'novo')::public.situacao_lead;
      v_motivo      := nullif(btrim(coalesce(v_linha ->> 'motivo_perda', '')), '')::public.motivo_perda_lead;
      v_vendedor    := nullif(btrim(coalesce(v_linha ->> 'vendedor_id', '')), '')::uuid;
      v_maternidade := nullif(btrim(coalesce(v_linha ->> 'maternidade_id', '')), '')::uuid;
      v_new_born    := coalesce(nullif(btrim(coalesce(v_linha ->> 'interesse_new_born', '')), '')::boolean, false);
    exception when others then
      raise exception '%: um campo veio num formato que o banco não lê (%).', v_onde, sqlerrm;
    end;

    v_texto := nullif(btrim(coalesce(v_linha ->> 'motivo_perda_texto', '')), '');

    if nullif(btrim(coalesce(v_linha ->> 'mae_nome', '')), '') is null then
      raise exception '%: falta o nome da mãe.', v_onde;
    end if;

    v_telefone := public.normalizar_telefone(v_linha ->> 'telefone');
    if v_telefone is null then
      raise exception '%: o telefone não dá para ler (precisa de DDD e número).', v_onde;
    end if;

    if v_situacao = 'perdido' and v_motivo is null then
      raise exception '%: lead perdido precisa do motivo.', v_onde;
    end if;
    if v_situacao <> 'perdido' then
      v_motivo := null;
      v_texto  := null;
    end if;
    if v_motivo = 'outro' and v_texto is null then
      raise exception '%: o motivo "outro" precisa do texto.', v_onde;
    end if;

    if v_vendedor is not null and not public.pode_receber_lead(v_vendedor) then
      raise exception '%: essa pessoa não pode receber lead — precisa estar ativa e ter a tela Comercial.', v_onde;
    end if;

    if v_maternidade is not null and not exists (select 1 from public.maternidades m where m.id = v_maternidade) then
      raise exception '%: maternidade não encontrada.', v_onde;
    end if;

    if v_linha ? 'planilha' and jsonb_typeof(v_linha -> 'planilha') not in ('object', 'null') then
      raise exception '%: o retrato da planilha não veio no formato esperado.', v_onde;
    end if;

    -- Um telefone, um lead: o repetido nesta importação e o que já está no CRM
    -- (aberto ou encerrado) ficam de fora.
    if v_telefone = any (v_vistos) then
      v_repetidos := v_repetidos + 1;
      continue;
    end if;
    v_vistos := array_append(v_vistos, v_telefone);

    if exists (select 1 from public.leads l where l.telefone = v_telefone) then
      v_ja_existiam := v_ja_existiam + 1;
      continue;
    end if;

    insert into public.leads (
      mae_nome, bebe_nome, telefone, dpp, maternidade_id, origem, origem_detalhe,
      situacao, motivo_perda, motivo_perda_texto, vendedor_id, interesse_new_born,
      observacao, criado_por, lote_id
    )
    values (
      btrim(v_linha ->> 'mae_nome'),
      nullif(btrim(coalesce(v_linha ->> 'bebe_nome', '')), ''),
      v_telefone,
      v_dpp,
      v_maternidade,
      v_origem,
      nullif(btrim(coalesce(v_linha ->> 'origem_detalhe', '')), ''),
      v_situacao,
      v_motivo,
      v_texto,
      v_vendedor,
      v_new_born,
      nullif(btrim(coalesce(v_linha ->> 'observacao', '')), ''),
      v_pessoa_id,
      v_lote_id
    )
    returning id into v_lead_id;

    insert into public.leads_da_planilha (lead_id, lote_id, linha)
    values (
      v_lead_id,
      v_lote_id,
      coalesce(nullif(v_linha -> 'planilha', 'null'::jsonb), '{}'::jsonb)
        || jsonb_build_object('aba', v_linha -> 'aba', 'linha', v_linha -> 'linha')
    );

    v_criados := v_criados + 1;
    v_por_situacao := jsonb_set(
      v_por_situacao, array[v_situacao::text],
      to_jsonb(coalesce((v_por_situacao ->> v_situacao::text)::int, 0) + 1)
    );
  end loop;

  if v_criados = 0 then
    raise exception 'Nenhum lead novo: todos os telefones desta planilha já estão no CRM.';
  end if;

  v_resumo := jsonb_build_object(
    'linhas', jsonb_array_length(p_linhas),
    'criados', v_criados,
    'ja_existiam', v_ja_existiam,
    'repetidos', v_repetidos,
    'por_situacao', v_por_situacao
  );

  update public.lotes_de_leads set resumo = v_resumo where id = v_lote_id;

  -- UM evento do lote, com contagens — nenhum nome, nenhum telefone.
  insert into public.eventos (pessoa_id, tipo, payload, ocorrido_em)
  values (v_pessoa_id, 'leads_importados', v_resumo || jsonb_build_object('lote_id', v_lote_id, 'abas', to_jsonb(coalesce(p_abas, '{}'))), now());

  return v_resumo || jsonb_build_object('lote_id', v_lote_id);
end;
$$;

comment on function public.importar_leads(text[], jsonb) is
  'Importa as linhas da planilha PAINEL DE VENDAS como leads de um lote novo, EM TESTE. Um telefone, um lead: o repetido e o que já está no CRM ficam de fora. Nada fora do CRM é criado. Gestão: telas Comercial e Equipe.';

revoke all on function public.importar_leads(text[], jsonb) from public, anon;
grant execute on function public.importar_leads(text[], jsonb) to authenticated;


-- -----------------------------------------------------------------------------
-- 6. Desfazer e liberar
-- -----------------------------------------------------------------------------

create function public.desfazer_importacao_de_leads(p_lote_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid := public.pessoa_do_comercial();
  v_lote      public.lotes_de_leads%rowtype;
  v_removidos int;
  v_mantidos  int;
begin
  if not public.tem_tela('equipe') then
    raise exception 'Desfazer a importação é da gestão: precisa das telas Comercial e Equipe.';
  end if;

  select * into v_lote from public.lotes_de_leads where id = p_lote_id for update;

  if not found then
    raise exception 'Importação não encontrada.';
  end if;

  if v_lote.desfeito_em is not null then
    raise exception 'Esta importação já foi desfeita.';
  end if;

  -- Só sai o lead que ninguém mexeu: com contato, evento ou caso, ele é
  -- histórico (e as FKs de eventos e contatos recusariam a remoção mesmo).
  with apagados as (
    delete from public.leads l
    where l.lote_id = p_lote_id
      and l.caso_id is null
      and not exists (select 1 from public.eventos e where e.lead_id = l.id)
      and not exists (select 1 from public.contatos_do_lead c where c.lead_id = l.id)
    returning 1
  )
  select count(*)::int into v_removidos from apagados;

  select count(*)::int into v_mantidos from public.leads l where l.lote_id = p_lote_id;

  update public.lotes_de_leads
     set desfeito_em  = now(),
         desfeito_por = v_pessoa_id,
         resumo       = resumo || jsonb_build_object('removidos', v_removidos, 'mantidos', v_mantidos)
   where id = p_lote_id;

  insert into public.eventos (pessoa_id, tipo, payload, ocorrido_em)
  values (v_pessoa_id, 'importacao_de_leads_desfeita',
          jsonb_build_object('lote_id', p_lote_id, 'removidos', v_removidos, 'mantidos', v_mantidos), now());

  return jsonb_build_object('removidos', v_removidos, 'mantidos', v_mantidos);
end;
$$;

comment on function public.desfazer_importacao_de_leads(uuid) is
  'Apaga os leads do lote que ninguém mexeu (sem contato, sem evento, sem caso) e marca o lote como desfeito. O lead mexido fica. Gestão: telas Comercial e Equipe.';

revoke all on function public.desfazer_importacao_de_leads(uuid) from public, anon;
grant execute on function public.desfazer_importacao_de_leads(uuid) to authenticated;

create function public.liberar_importacao_de_leads(p_lote_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid := public.pessoa_do_comercial();
  v_lote      public.lotes_de_leads%rowtype;
begin
  if not public.tem_tela('equipe') then
    raise exception 'Liberar a importação é da gestão: precisa das telas Comercial e Equipe.';
  end if;

  select * into v_lote from public.lotes_de_leads where id = p_lote_id for update;

  if not found then
    raise exception 'Importação não encontrada.';
  end if;

  if v_lote.liberado_em is not null then
    return;
  end if;

  update public.lotes_de_leads
     set liberado_em = now(), liberado_por = v_pessoa_id
   where id = p_lote_id;

  insert into public.eventos (pessoa_id, tipo, payload, ocorrido_em)
  values (v_pessoa_id, 'importacao_de_leads_liberada', jsonb_build_object('lote_id', p_lote_id), now());
end;
$$;

comment on function public.liberar_importacao_de_leads(uuid) is
  'Tira o lote do teste: os leads dele passam a poder virar caso (fechar_lead) e se ligar a caso da agenda. Sem volta por aqui. Gestão: telas Comercial e Equipe.';

revoke all on function public.liberar_importacao_de_leads(uuid) from public, anon;
grant execute on function public.liberar_importacao_de_leads(uuid) to authenticated;


-- -----------------------------------------------------------------------------
-- 7. A trava: lead de importação em teste não vira caso
-- -----------------------------------------------------------------------------

create function public.lead_em_teste(p_lead_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.leads l
    join public.lotes_de_leads lo on lo.id = l.lote_id
    where l.id = p_lead_id
      and lo.liberado_em is null
  );
$$;

comment on function public.lead_em_teste(uuid) is
  'O lead veio de uma importação ainda em teste — e por isso não cria caso nem se liga a um. Interna das RPCs do comercial.';

revoke all on function public.lead_em_teste(uuid) from public, anon, authenticated;

create or replace function public.fechar_lead(
  p_lead_id        uuid,
  p_mae_nome       text,
  p_bebe_nome      text,
  p_pacote_id      uuid,
  p_maternidade_id uuid,
  p_previsao_em    timestamptz,
  p_vendas         jsonb,
  p_contrato       text,
  p_sem_hora       boolean default false,
  p_cesarea_em     timestamptz default null,
  p_observacao     text default null,
  p_click_home     boolean default false,
  p_fotolivro      boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid := public.pessoa_do_comercial();
  v_lead      public.leads%rowtype;
  v_caso_id   uuid;
  v_linha     jsonb;
begin
  select * into v_lead from public.leads where id = p_lead_id for update;

  if not found then
    raise exception 'Lead não encontrado.';
  end if;

  if v_lead.situacao in ('ganho', 'perdido') then
    raise exception 'Este lead já está encerrado.';
  end if;

  -- A trava da importação (01/12/2026): o lead que veio da planilha, com a
  -- importação ainda em teste, não cria caso na agenda da equipe.
  if public.lead_em_teste(p_lead_id) then
    raise exception 'Este lead veio da planilha e a importação ainda está em teste: fechar não cria caso. Marque a venda sem caso, ou libere a importação quando o comercial passar a usar o CRM.';
  end if;

  -- As duas travas do fechamento vêm ANTES de criar qualquer coisa: a mensagem
  -- diz o que falta, e nada é desfeito.
  if p_vendas is null or jsonb_typeof(p_vendas) <> 'array'
     or not exists (select 1 from jsonb_array_elements(p_vendas) e where e ->> 'item' = 'pacote') then
    raise exception 'Lance o valor do pacote vendido para fechar.';
  end if;

  if nullif(btrim(coalesce(p_contrato, '')), '') is null then
    raise exception 'Informe o link do contrato para fechar.';
  end if;

  v_caso_id := public.inserir_caso_novo(
    v_pessoa_id, 'crm', p_mae_nome, p_bebe_nome, p_pacote_id, p_maternidade_id,
    p_previsao_em, p_click_home, p_sem_hora, p_cesarea_em, p_observacao, p_fotolivro,
    null, p_lead_id
  );

  -- Pelas RPCs de sempre: as mesmas validações de valor, parcelas e link, e os
  -- mesmos eventos (sem o valor e sem o link — seção 10).
  for v_linha in select * from jsonb_array_elements(p_vendas) loop
    perform public.registrar_venda_do_caso(
      v_caso_id,
      (v_linha ->> 'item')::public.item_de_venda,
      (v_linha ->> 'valor')::numeric,
      v_linha ->> 'descricao',
      null,
      (v_linha ->> 'parcelas')::integer,
      (v_linha ->> 'valor_parcela')::numeric
    );
  end loop;

  perform public.definir_contrato_do_caso(v_caso_id, p_contrato);
  perform public.marcar_lead_ganho(p_lead_id, v_caso_id);

  return v_caso_id;
end;
$$;

comment on function public.fechar_lead(uuid, text, text, uuid, uuid, timestamptz, jsonb, text, boolean, timestamptz, text, boolean, boolean) is
  'Fecha a venda de um lead aberto: cria o caso (vai ao Google pelo sync), lança as linhas da venda (exige a do pacote), grava o contrato (obrigatório) e marca o lead como ganho, ligado ao caso — numa transação. Recusa o lead de importação ainda em teste. Quem tem a tela Comercial.';

revoke all on function public.fechar_lead(uuid, text, text, uuid, uuid, timestamptz, jsonb, text, boolean, timestamptz, text, boolean, boolean) from public, anon;
grant execute on function public.fechar_lead(uuid, text, text, uuid, uuid, timestamptz, jsonb, text, boolean, timestamptz, text, boolean, boolean) to authenticated;

create or replace function public.marcar_lead_ganho(p_lead_id uuid, p_caso_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid := public.pessoa_do_comercial();
  v_lead      public.leads%rowtype;
begin
  select * into v_lead from public.leads where id = p_lead_id for update;

  if not found then
    raise exception 'Lead não encontrado.';
  end if;

  if v_lead.situacao in ('ganho', 'perdido') then
    raise exception 'Este lead já está encerrado.';
  end if;

  if p_caso_id is not null and not exists (select 1 from public.casos c where c.id = p_caso_id) then
    raise exception 'Caso não encontrado.';
  end if;

  -- A trava da importação (01/12/2026): o lead da planilha em teste fecha SEM
  -- caso — ligado a um, ele entraria no histórico de um atendimento de verdade.
  if p_caso_id is not null and public.lead_em_teste(p_lead_id) then
    raise exception 'Este lead veio da planilha e a importação ainda está em teste: ele fecha sem caso. Libere a importação para ligar leads a casos da agenda.';
  end if;

  update public.leads
     set situacao           = 'ganho',
         caso_id            = p_caso_id,
         proximo_retorno_em = null,
         encerrado_em       = now()
   where id = p_lead_id;

  -- Quem fechou e quem tinha o lead: o relatório de conversão por vendedor lê
  -- daqui (a repescagem fecha venda também).
  insert into public.eventos (lead_id, caso_id, pessoa_id, tipo, payload, ocorrido_em)
  values (
    p_lead_id, p_caso_id, v_pessoa_id, 'lead_ganho',
    jsonb_build_object('vendedor_id', v_lead.vendedor_id, 'situacao_anterior', v_lead.situacao,
                       'fase', case
                         when v_lead.dpp is not null
                              and v_lead.dpp - public.dias_de_prazo_da_venda() < (now() at time zone 'America/Sao_Paulo')::date
                           then 'repescagem' else 'venda' end),
    now()
  );
end;
$$;

comment on function public.marcar_lead_ganho(uuid, uuid) is
  'Encerra o lead como venda, ligado (ou não) a um caso que já está na agenda. O lead de importação ainda em teste fecha só sem caso. Caso novo é fechar_lead.';

revoke all on function public.marcar_lead_ganho(uuid, uuid) from public, anon;
grant execute on function public.marcar_lead_ganho(uuid, uuid) to authenticated;
