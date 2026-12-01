-- =============================================================================
-- A NOVA TELA INICIAL DO CRM: LEMBRETE DE 10 DIAS, METAS E A SEMANA (01/12/2026)
-- =============================================================================
--
-- Pedido do gestor, com o desenho da tela: cartões "Para hoje", "Urgente",
-- "Atenção" e "Recorrentes"; "Minha meta (semanal)" e "Meta do time" em R$; a
-- semana de cada vendedor; e um ranking do time. Três coisas pedem banco:
--
-- 1. O LEMBRETE RECORRENTE. "A cada 10 dias esse lead precisa ser lembrado para
--    o vendedor" — um lead de DPP daqui a 100 dias recebe um chamado a cada 10
--    dias até fechar. É DERIVADO, como o prazo e a prioridade: nenhum job, nenhuma
--    tabela de lembretes. O próximo lembrete é o último toque (o último contato
--    registrado, ou a entrada do lead) mais `dias_entre_lembretes()`; registrar
--    contato o empurra 10 dias. Vale só na fase de VENDA e só sem retorno marcado:
--    o retorno combinado com a família é o próximo passo e manda mais que o
--    lembrete; passado o prazo (DPP − 10), quem chama é a repescagem.
--
-- 2. AS METAS EM R$ (`metas_de_venda`). Uma meta semanal por vendedor, e a do
--    time (`pessoa_id` nulo). LINHA NOVA, NUNCA UPDATE, como a régua de pontos:
--    a meta vale da segunda-feira em que foi definida em diante, e a semana que
--    passou continua medida com a meta dela. Quem define é a gestão (telas
--    Comercial e Equipe). O VALOR NÃO VAI PARA `eventos`, como o da venda.
--
-- 3. O DESEMPENHO DO PERÍODO (`desempenho_do_comercial`): por pessoa e por dia,
--    o vendido em R$ (as linhas de `vendas_do_caso` lançadas no dia — a venda
--    conta para QUEM A LANÇOU, que no CRM é quem apertou "Fechou"), quantos casos
--    tiveram venda e quantos contatos com leads foram registrados. Toda soma de
--    mais de um caso é do banco (seção 5 do CLAUDE.md).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. O lembrete
-- -----------------------------------------------------------------------------

create function public.dias_entre_lembretes()
returns integer
language sql
immutable
set search_path = ''
as $$ select 10 $$;

comment on function public.dias_entre_lembretes() is
  'De quantos em quantos dias o lead aberto, na fase de venda e sem retorno marcado, é lembrado ao vendedor (pedido do gestor, 01/12/2026). Muda aqui e em nenhum outro lugar.';

revoke all on function public.dias_entre_lembretes() from public, anon;
grant execute on function public.dias_entre_lembretes() to authenticated;

-- CREATE OR REPLACE: as colunas de antes ficam iguais e na mesma ordem; as duas
-- novas entram no fim.
create or replace view public.leads_do_comercial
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
  (l.situacao in ('ganho', 'perdido') and l.encerrado_em is null) as encerrado_na_planilha,
  r.proximo                                       as proximo_lembrete_em,
  coalesce(r.proximo <= h.dia, false)             as lembrete_vencido
from public.leads l
cross join hoje h
left join public.maternidades m on m.id = l.maternidade_id
left join public.pessoas v on v.id = l.vendedor_id
left join contatos c on c.lead_id = l.id
left join public.lotes_de_leads lo on lo.id = l.lote_id
cross join lateral (
  select case
    when l.situacao in ('ganho', 'perdido') then null
    when l.proximo_retorno_em is not null then null
    when l.dpp is not null and (l.dpp - public.dias_de_prazo_da_venda()) < h.dia then null
    else coalesce((c.ultimo_contato_em at time zone 'America/Sao_Paulo')::date,
                  (l.created_at at time zone 'America/Sao_Paulo')::date)
         + public.dias_entre_lembretes()
  end as proximo
) r;

comment on view public.leads_do_comercial is
  'Os leads com o que se calcula: prazo (DPP − dias_de_prazo_da_venda), prioridade da legenda da planilha, fase (venda ou repescagem), contatos, retorno atrasado, lote em teste, encerrado pela planilha e — desde 01/12/2026 — o lembrete recorrente (último toque + dias_entre_lembretes, só na fase de venda e sem retorno marcado). security_invoker: valem as RLS das tabelas.';

grant select on public.leads_do_comercial to authenticated;


-- -----------------------------------------------------------------------------
-- 2. As metas
-- -----------------------------------------------------------------------------

create table public.metas_de_venda (
  id           uuid primary key default gen_random_uuid(),
  pessoa_id    uuid references public.pessoas (id) on delete restrict,
  valor        numeric(12, 2) not null check (valor >= 0),
  vale_desde   date not null check (extract(isodow from vale_desde) = 1),
  definido_por uuid not null references public.pessoas (id) on delete restrict,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

comment on table public.metas_de_venda is
  'A meta semanal de venda em R$: de um vendedor, ou do time (pessoa_id nulo). Linha nova, nunca UPDATE: vale da segunda-feira (vale_desde) em diante, até a próxima linha da mesma pessoa. Valor 0 é "sem meta". Escrita só por definir_meta_de_venda.';

create index metas_de_venda_pessoa_id_idx on public.metas_de_venda (pessoa_id, vale_desde);
create index metas_de_venda_definido_por_idx on public.metas_de_venda (definido_por);

create trigger metas_de_venda_set_updated_at
  before update on public.metas_de_venda
  for each row execute function public.set_updated_at();

alter table public.metas_de_venda enable row level security;

create policy metas_de_venda_select_comercial
  on public.metas_de_venda
  for select
  to authenticated
  using ((select public.tem_tela('comercial')));

grant select on public.metas_de_venda to authenticated;

create function public.definir_meta_de_venda(p_pessoa_id uuid, p_valor numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid := public.pessoa_do_comercial();
  v_semana    date := date_trunc('week', now() at time zone 'America/Sao_Paulo')::date;
begin
  if not public.tem_tela('equipe') then
    raise exception 'A meta é definida pela gestão: precisa das telas Comercial e Equipe.';
  end if;

  if p_valor is null or p_valor < 0 then
    raise exception 'A meta é um valor em R$, zero ou mais.';
  end if;

  if p_pessoa_id is not null and not public.pode_receber_lead(p_pessoa_id) then
    raise exception 'Essa pessoa não vende: precisa estar ativa e ter a tela Comercial.';
  end if;

  insert into public.metas_de_venda (pessoa_id, valor, vale_desde, definido_por)
  values (p_pessoa_id, round(p_valor, 2), v_semana, v_pessoa_id);

  -- O evento diz de quem é a meta e desde quando — o valor fica fora, como o da venda.
  insert into public.eventos (pessoa_id, tipo, payload, ocorrido_em)
  values (v_pessoa_id, 'meta_de_venda_definida',
          jsonb_build_object('de', p_pessoa_id, 'do_time', p_pessoa_id is null, 'vale_desde', v_semana), now());
end;
$$;

comment on function public.definir_meta_de_venda(uuid, numeric) is
  'Define a meta semanal em R$ de um vendedor (ou do time, com pessoa nula), valendo desta segunda-feira em diante. Linha nova a cada mudança. Gestão: telas Comercial e Equipe.';

revoke all on function public.definir_meta_de_venda(uuid, numeric) from public, anon;
grant execute on function public.definir_meta_de_venda(uuid, numeric) to authenticated;


-- -----------------------------------------------------------------------------
-- 3. O desempenho do período
-- -----------------------------------------------------------------------------

create function public.desempenho_do_comercial(p_inicio date, p_fim date)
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
    select vc.registrado_por as pessoa_id,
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
  'Por pessoa e por dia do período: o vendido em R$ (linhas de venda lançadas no dia, crédito de quem lançou), quantos casos tiveram venda e quantos contatos com leads foram registrados. Quem tem a tela Comercial (que já lê o valor da venda).';

revoke all on function public.desempenho_do_comercial(date, date) from public, anon;
grant execute on function public.desempenho_do_comercial(date, date) to authenticated;
