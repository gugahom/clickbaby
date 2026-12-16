-- =============================================================================
-- A VENDA LANÇADA PARA OUTRA PESSOA (16/12/2026, pedido do gestor)
-- =============================================================================
--
-- O gestor está criando vários casos à mão para usar o sistema, e toda venda
-- que ele lança fica no nome DELE: `desempenho_do_comercial` dava o crédito a
-- `vendas_do_caso.registrado_por`, quem digitou. O ranking, a semana e a meta
-- do CRM mediam quem digita, não quem vende.
--
-- DUAS PESSOAS, DUAS COLUNAS, como na despesa (`pessoa_id` × `registrado_por`):
--   * `registrado_por` continua sendo quem DIGITOU — fato, carimbado pela RPC;
--   * `vendido_por` é quem VENDEU, e é a ele que as métricas creditam.
-- Elas só discordam quando a gestão lança por alguém. As linhas que já existiam
-- nascem com `vendido_por = registrado_por`, que é o que valia até aqui; para
-- corrigir uma venda antiga, apaga-se e lança-se de novo com o vendedor certo
-- (não existe editar, a regra de sempre).
--
-- QUEM LANÇA POR OUTRA PESSOA é a gestão — quem tem a tela Equipe, a mesma que
-- define as metas e vê o Início geral do CRM. E só para quem VENDE: pessoa
-- ativa com a tela Comercial (`pode_receber_lead`), a mesma lista do ranking.
-- Sem `p_vendido_por`, a venda é de quem lança, como sempre.
--
-- O id do vendedor vai para `eventos` (só ids — o valor continua fora).
-- =============================================================================

alter table public.vendas_do_caso
  add column vendido_por uuid references public.pessoas (id) on delete restrict;

update public.vendas_do_caso set vendido_por = registrado_por where vendido_por is null;

alter table public.vendas_do_caso alter column vendido_por set not null;

-- Sem vendedor dito, é quem digitou: um default não pode ler outra coluna, e a
-- linha inserida por fora da RPC (testes, scripts) não pode quebrar por isso.
create function public.vendido_por_padrao()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.vendido_por := coalesce(new.vendido_por, new.registrado_por);
  return new;
end;
$$;

revoke all on function public.vendido_por_padrao() from public, anon, authenticated;

create trigger vendido_por_padrao
  before insert on public.vendas_do_caso
  for each row execute function public.vendido_por_padrao();

create index vendas_do_caso_vendido_por_idx on public.vendas_do_caso (vendido_por);

comment on column public.vendas_do_caso.vendido_por is
  'Quem VENDEU — a quem o desempenho do comercial credita. Igual a registrado_por, a não ser quando a gestão lança por outra pessoa (16/12/2026).';
comment on column public.vendas_do_caso.registrado_por is
  'Quem DIGITOU a linha. O crédito da venda é de vendido_por.';


-- -----------------------------------------------------------------------------
-- 1. registrar_venda_do_caso ganha p_vendido_por (assinatura nova: DROP + CREATE)
-- -----------------------------------------------------------------------------

drop function public.registrar_venda_do_caso(uuid, public.item_de_venda, numeric, text, public.forma_de_pagamento, integer, numeric);

create function public.registrar_venda_do_caso(
  p_caso_id       uuid,
  p_item          public.item_de_venda,
  p_valor         numeric,
  p_descricao     text default null,
  p_forma         public.forma_de_pagamento default null,
  p_parcelas      integer default null,
  p_valor_parcela numeric default null,
  p_vendido_por   uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid;
  v_vendedor  uuid;
  v_descricao text := nullif(btrim(coalesce(p_descricao, '')), '');
  -- Forma sem parcelas é à vista (a linha de 26/10).
  v_parcelas  integer := case when p_forma is not null then coalesce(p_parcelas, 1) else p_parcelas end;
  v_id        uuid;
begin
  select p.id into v_pessoa_id
  from public.pessoas p
  where p.auth_user_id = auth.uid()
    and p.ativo;

  if v_pessoa_id is null then
    raise exception 'Usuário autenticado não corresponde a nenhuma pessoa ativa.';
  end if;

  if not (public.eh_atendimento() or public.eh_adm() or public.tem_tela('comercial')) then
    raise exception 'Quem lança o valor da venda é o atendimento, a gestão ou quem tem a tela Comercial.';
  end if;

  v_vendedor := coalesce(p_vendido_por, v_pessoa_id);

  if v_vendedor <> v_pessoa_id then
    if not public.tem_tela('equipe') then
      raise exception 'Lançar a venda no nome de outra pessoa é da gestão (tela Equipe).';
    end if;
    if not public.pode_receber_lead(v_vendedor) then
      raise exception 'Essa pessoa não vende: precisa estar ativa e ter a tela Comercial.';
    end if;
  end if;

  if not exists (select 1 from public.casos c where c.id = p_caso_id) then
    raise exception 'caso % não encontrado.', p_caso_id;
  end if;

  if p_valor is null or round(p_valor, 2) <= 0 then
    raise exception 'O valor da venda precisa ser maior que zero.';
  end if;

  if p_item = 'outro' and v_descricao is null then
    raise exception 'Diga o que foi vendido em "outro".';
  end if;

  if p_forma is not null and p_valor_parcela is not null then
    raise exception 'A venda leva a condição do cartão OU a forma em que foi paga, não as duas.';
  end if;

  if p_valor_parcela is not null and round(p_valor_parcela, 2) <= 0 then
    raise exception 'O valor da parcela precisa ser maior que zero.';
  end if;

  if p_valor_parcela is not null and p_parcelas is null then
    raise exception 'Diga em até quantas vezes vale o valor da parcela.';
  end if;

  if p_forma is null and p_valor_parcela is null and p_parcelas is not null then
    raise exception 'Diga o valor de cada parcela.';
  end if;

  if v_parcelas is not null and v_parcelas not between 1 and 24 then
    raise exception 'As parcelas vão de 1 (à vista) a 24.';
  end if;

  insert into public.vendas_do_caso
    (caso_id, item, descricao, valor, registrado_por, vendido_por, forma_pagamento, parcelas, valor_parcela)
  values
    (p_caso_id, p_item, v_descricao, round(p_valor, 2), v_pessoa_id, v_vendedor, p_forma, v_parcelas,
     round(p_valor_parcela, 2))
  returning id into v_id;

  -- Sem valor, descrição nem condição: `eventos` é lido pela equipe inteira.
  insert into public.eventos (caso_id, pessoa_id, tipo, payload, ocorrido_em)
  values (
    p_caso_id, v_pessoa_id, 'venda_registrada',
    jsonb_build_object('venda_id', v_id, 'item', p_item)
      || case when v_vendedor <> v_pessoa_id then jsonb_build_object('vendido_por', v_vendedor) else '{}'::jsonb end,
    now()
  );

  return v_id;
end;
$$;

comment on function public.registrar_venda_do_caso(uuid, public.item_de_venda, numeric, text, public.forma_de_pagamento, integer, numeric, uuid) is
  'Lança uma linha de venda no caso: o valor no Pix e até quantas vezes de quanto no cartão. Atendimento, adm ou quem tem a tela Comercial. Com p_vendido_por, a gestão (tela Equipe) lança no nome de quem vendeu (16/12/2026).';

revoke all on function public.registrar_venda_do_caso(uuid, public.item_de_venda, numeric, text, public.forma_de_pagamento, integer, numeric, uuid) from public;
revoke all on function public.registrar_venda_do_caso(uuid, public.item_de_venda, numeric, text, public.forma_de_pagamento, integer, numeric, uuid) from anon;
grant execute on function public.registrar_venda_do_caso(uuid, public.item_de_venda, numeric, text, public.forma_de_pagamento, integer, numeric, uuid) to authenticated;


-- -----------------------------------------------------------------------------
-- 2. fechar_lead passa o vendedor de cada linha (a assinatura não muda: ele vem
--    dentro do jsonb de p_vendas, como "vendido_por")
-- -----------------------------------------------------------------------------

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

  -- Pelas RPCs de sempre: as mesmas validações de valor, parcelas, vendedor e
  -- link, e os mesmos eventos (sem o valor e sem o link — seção 10).
  for v_linha in select * from jsonb_array_elements(p_vendas) loop
    perform public.registrar_venda_do_caso(
      v_caso_id,
      (v_linha ->> 'item')::public.item_de_venda,
      (v_linha ->> 'valor')::numeric,
      v_linha ->> 'descricao',
      null,
      (v_linha ->> 'parcelas')::integer,
      (v_linha ->> 'valor_parcela')::numeric,
      (v_linha ->> 'vendido_por')::uuid
    );
  end loop;

  perform public.definir_contrato_do_caso(v_caso_id, p_contrato);
  perform public.marcar_lead_ganho(p_lead_id, v_caso_id);

  return v_caso_id;
end;
$$;


-- -----------------------------------------------------------------------------
-- 3. O desempenho credita quem VENDEU
-- -----------------------------------------------------------------------------

create or replace function public.desempenho_do_comercial(p_inicio date, p_fim date)
returns table (pessoa_id uuid, dia date, vendido numeric, casos_vendidos integer, contatos integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.pessoa_do_comercial();

  if p_inicio is null or p_fim is null or p_fim < p_inicio then
    raise exception 'Período inválido.';
  end if;

  if p_fim - p_inicio > 400 then
    raise exception 'Período longo demais: até 400 dias.';
  end if;

  return query
  with vendas as (
    select vc.vendido_por as pessoa_id,
           (vc.created_at at time zone 'America/Sao_Paulo')::date as dia,
           sum(vc.valor) as vendido,
           count(distinct vc.caso_id)::int as casos
    from public.vendas_do_caso vc
    where (vc.created_at at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
    group by 1, 2
  ),
  toques as (
    select c.pessoa_id,
           (c.ocorrido_em at time zone 'America/Sao_Paulo')::date as dia,
           count(*)::int as contatos
    from public.contatos_do_lead c
    where (c.ocorrido_em at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
    group by 1, 2
  )
  select coalesce(v.pessoa_id, t.pessoa_id),
         coalesce(v.dia, t.dia),
         coalesce(v.vendido, 0)::numeric,
         coalesce(v.casos, 0),
         coalesce(t.contatos, 0)
  from vendas v
  full join toques t on t.pessoa_id = v.pessoa_id and t.dia = v.dia
  order by 2, 1;
end;
$$;

comment on function public.desempenho_do_comercial(date, date) is
  'Por pessoa e por dia do período: o vendido em R$ (linhas de venda lançadas no dia, crédito de quem VENDEU — vendido_por, desde 16/12/2026), quantos casos tiveram venda e quantos contatos com leads foram registrados. Quem tem a tela Comercial (que já lê o valor da venda).';
