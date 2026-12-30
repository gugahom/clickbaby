-- =============================================================================
-- A FUNÇÃO "VENDEDOR" E A LINHA DO TEMPO DO LEAD (30/12/2026, pedido do gestor)
-- =============================================================================
--
-- 1. VENDEDOR é um papel, separado de COMERCIAL ("comercial abrange muita
--    coisa"). Ele tem só a parte da VENDA: o CRM (leads, funil, agenda), fechar,
--    criar e editar o caso, lançar valor e contrato. Não é adm — `eh_adm()` não
--    o inclui —, então não cancela caso nem confirma entrega, e não tem o
--    Quadro. O `comercial` continua exatamente como era.
--
-- 2. O LEAD TEM INÍCIO, MEIO E FIM, e quem manda é a DPP:
--      * VENDA       — até o dia da DPP: é do vendedor da maternidade;
--      * REPESCAGEM  — os 10 dias depois da DPP: é só de quem a faz;
--      * HISTÓRICO   — depois disso: fora da lista de todos.
--    Isto REVISA 18/11/2026 (a repescagem começava em DPP − 10) e 17/12/2026 (o
--    lead saía 15 dias depois da DPP). O "prazo da venda" (DPP − 10) fica, como
--    aviso de urgência do vendedor: vencido, o lead é urgente até a DPP.
--    Continua sendo CONTA, e não estado guardado: nenhum job move lead nenhum, e
--    corrigir a DPP o traz de volta.
--
-- 3. NA REPESCAGEM, A VENDA É DE QUEM FAZ A REPESCAGEM. Ela atende todas as
--    maternidades, e o crédito estava indo para o vendedor da maternidade ou
--    para quem digitou. Agora o banco decide (`vendedor_do_fechamento`), e a
--    gestão ganha a lista das vendas que já ficaram no nome errado.
--
-- Depende da 20261230200001 (o valor `vendedor` do enum, em transação própria).
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. O papel vendedor
-- -----------------------------------------------------------------------------

-- Espelho em `telasPadraoDoPapel` (src/features/auth/telas.ts) — muda nos dois.
create or replace function public.telas_padrao_do_papel(p_papel public.papel_sistema)
returns public.tela[]
language sql
immutable
set search_path = ''
as $$
  select case p_papel
    when 'gestao' then array['quadro', 'concluidos', 'calendario', 'equipe', 'despesas', 'relatorios', 'comercial']::public.tela[]
    when 'financeiro' then array['quadro', 'concluidos', 'calendario', 'despesas']::public.tela[]
    when 'operador' then array['quadro']::public.tela[]
    when 'comercial' then array['quadro', 'concluidos', 'calendario', 'comercial']::public.tela[]
    -- Só o CRM: a agenda mora dentro dele.
    when 'vendedor' then array['comercial']::public.tela[]
    else array['quadro', 'concluidos', 'calendario']::public.tela[]
  end
$$;

-- EDITAR O CASO passa a ser também de quem tem a tela Comercial, como criar já
-- era (24/11/2026): o vendedor marca o parto e precisa corrigir a hora dele.
-- Cancelar continua do atendimento e da gestão.
create or replace function public.editar_caso(
  p_caso_id        uuid,
  p_mae_nome       text,
  p_bebe_nome      text,
  p_pacote_id      uuid,
  p_maternidade_id uuid,
  p_previsao_em    timestamptz,
  p_click_home     boolean default false,
  p_sem_hora       boolean default false,
  p_cesarea_em     timestamptz default null,
  p_observacao     text default null,
  p_fotolivro      boolean default false,
  p_dpp            date default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid;
  v_caso      public.casos%rowtype;
  v_mae       text := upper(btrim(coalesce(p_mae_nome, '')));
  v_bebe      text := nullif(upper(btrim(coalesce(p_bebe_nome, ''))), '');
  v_click     boolean := coalesce(p_click_home, false);
  v_livro     boolean := coalesce(p_fotolivro, false);
  v_campos    text[] := '{}';
  v_sem_hora  boolean := coalesce(p_sem_hora, false);
  v_previsao  timestamptz := public.previsao_do_dia(p_previsao_em, coalesce(p_sem_hora, false));
  v_obs       text := nullif(btrim(coalesce(p_observacao, '')), '');
  v_album         public.caso_etapas%rowtype;
  v_ensaio        public.caso_etapas%rowtype;
  v_livro_no_pacote  boolean;
  v_ensaio_no_pacote boolean;
  v_livro_aberto  boolean;
  v_ensaio_aberto boolean;
begin
  select p.id into v_pessoa_id
  from public.pessoas p
  where p.auth_user_id = auth.uid() and p.ativo;

  if v_pessoa_id is null or not (public.eh_adm() or public.tem_tela('comercial')) then
    raise exception 'Só a gestão, a coordenação, o financeiro e quem tem a tela Comercial editam o caso.';
  end if;

  select * into v_caso from public.casos c where c.id = p_caso_id for update;
  if not found then
    raise exception 'Caso não encontrado.';
  end if;

  if v_caso.status_operacional = 'cancelado' then
    raise exception 'Caso cancelado não se edita.';
  end if;

  if v_mae = '' then
    raise exception 'Informe o nome da mãe.';
  end if;

  if strpos(v_mae, '/') > 0 or strpos(coalesce(v_bebe, ''), '/') > 0 then
    raise exception 'O nome não pode ter barra (/).';
  end if;

  if p_previsao_em is null then
    raise exception 'Informe o dia previsto.';
  end if;

  if length(coalesce(v_obs, '')) > 4000 then
    raise exception 'As observações passam de 4.000 caracteres.';
  end if;

  if not exists (
    select 1 from public.pacotes pc
    where pc.id = p_pacote_id and (pc.ativo or pc.id = v_caso.pacote_id)
  ) or not exists (
    select 1 from public.maternidades m
    where m.id = p_maternidade_id and (m.ativo or m.id = v_caso.maternidade_id)
  ) then
    raise exception 'Escolha um pacote e uma maternidade do cadastro.';
  end if;

  if v_bebe is null and v_caso.bebe_nome = 'BEBÊ' then
    v_bebe := v_caso.bebe_nome;
  end if;

  -- As etapas dos dois adicionais, como estão agora. Uma de cada no máximo:
  -- as duas só existem na rodada 1.
  select * into v_album from public.caso_etapas ce
   where ce.caso_id = p_caso_id and ce.tipo = 'album'
   order by ce.rodada limit 1;
  select * into v_ensaio from public.caso_etapas ce
   where ce.caso_id = p_caso_id and ce.tipo = 'click_home'
   order by ce.rodada limit 1;

  v_livro_aberto  := v_album.id is not null and v_album.status <> 'dispensada';
  v_ensaio_aberto := v_ensaio.id is not null and v_ensaio.status <> 'dispensada';

  select exists (
    select 1 from public.pacote_etapas pe
    where pe.pacote_id = p_pacote_id and pe.etapa_tipo = 'album'
  ) into v_livro_no_pacote;
  -- O pacote NEWBORN traz o ensaio: ali ele é o produto, não um adicional.
  select exists (
    select 1 from public.pacote_etapas pe
    where pe.pacote_id = p_pacote_id and pe.etapa_tipo = 'click_home'
  ) into v_ensaio_no_pacote;

  -- O QUE JÁ FOI ENTREGUE NÃO SE TIRA.
  if not v_livro and v_livro_aberto and not v_livro_no_pacote and v_album.status = 'concluida' then
    raise exception 'O Foto/Livro deste caso já foi entregue — não dá para tirá-lo.';
  end if;
  if not v_click and v_ensaio_aberto and not v_ensaio_no_pacote and v_ensaio.status = 'concluida' then
    raise exception 'O New Born deste caso já foi entregue — não dá para tirá-lo.';
  end if;

  if v_mae is distinct from v_caso.mae_nome then v_campos := array_append(v_campos, 'mae_nome'); end if;
  if v_bebe is distinct from v_caso.bebe_nome then v_campos := array_append(v_campos, 'bebe_nome'); end if;
  if p_pacote_id is distinct from v_caso.pacote_id then v_campos := array_append(v_campos, 'pacote_id'); end if;
  if p_maternidade_id is distinct from v_caso.maternidade_id then v_campos := array_append(v_campos, 'maternidade_id'); end if;
  if v_previsao is distinct from v_caso.previsao_em then v_campos := array_append(v_campos, 'previsao_em'); end if;
  if v_sem_hora is distinct from v_caso.previsao_sem_hora then v_campos := array_append(v_campos, 'previsao_sem_hora'); end if;
  if p_cesarea_em is distinct from v_caso.cesarea_em then v_campos := array_append(v_campos, 'cesarea_em'); end if;
  if v_obs is distinct from v_caso.observacao_calendar then v_campos := array_append(v_campos, 'observacao_calendar'); end if;
  if p_dpp is distinct from v_caso.dpp then v_campos := array_append(v_campos, 'dpp'); end if;

  if v_livro and not v_livro_aberto then
    v_campos := array_append(v_campos, 'fotolivro');
  elsif not v_livro and v_livro_aberto and not v_livro_no_pacote then
    v_campos := array_append(v_campos, 'fotolivro_retirado');
  end if;

  -- O New Born "está no caso" pela marca OU pela etapa aberta: a etapa também
  -- nasce da venda no modo comercial do relatório, sem passar pela marca.
  if v_click and not (v_caso.click_home and v_ensaio_aberto) then
    v_campos := array_append(v_campos, 'click_home');
  elsif not v_click and (v_caso.click_home or v_ensaio_aberto) and not v_ensaio_no_pacote then
    v_campos := array_append(v_campos, 'click_home_retirado');
  end if;

  if cardinality(v_campos) = 0 then
    return 'sem_efeito';
  end if;

  update public.casos
     set mae_nome       = v_mae,
         bebe_nome      = v_bebe,
         pacote_id      = p_pacote_id,
         maternidade_id = p_maternidade_id,
         previsao_em    = v_previsao,
         previsao_sem_hora = v_sem_hora,
         cesarea_em     = p_cesarea_em,
         observacao_calendar = v_obs,
         dpp            = p_dpp,
         -- No pacote NEWBORN a marca não se mexe: o ensaio é o pacote.
         click_home     = case when v_ensaio_no_pacote then v_caso.click_home else v_click end
   where id = p_caso_id;

  insert into public.eventos (caso_id, pessoa_id, tipo, payload, ocorrido_em)
  values (
    p_caso_id, v_pessoa_id, 'caso_editado',
    jsonb_build_object(
      'caso_id', p_caso_id,
      'origem', 'calendario',
      'campos', to_jsonb(v_campos),
      'previsao_anterior', v_caso.previsao_em,
      'previsao_nova', v_previsao,
      'sem_hora', v_sem_hora,
      'pacote_anterior', v_caso.pacote_id,
      'pacote_novo', p_pacote_id,
      'maternidade_anterior', v_caso.maternidade_id,
      'maternidade_nova', p_maternidade_id
    ),
    now()
  );

  -- O FOTO/LIVRO: entra, volta ou sai.
  if 'fotolivro' = any (v_campos) then
    if v_album.id is not null then
      perform public.reabrir_etapa(v_album.id, 'Foto/Livro vendido de novo.');
    else
      perform public.adicionar_etapa(p_caso_id, 'album');
    end if;
  elsif 'fotolivro_retirado' = any (v_campos) then
    perform public.dispensar_etapa(v_album.id, 'Desistência do Foto/Livro.');
  end if;

  -- O NEW BORN: a etapa nasce da trigger quando `click_home` liga; se ela já
  -- existia dispensada, a trigger não cria outra, e quem a traz é o reabrir.
  if 'click_home' = any (v_campos) and v_ensaio.id is not null and v_ensaio.status = 'dispensada' then
    perform public.reabrir_etapa(v_ensaio.id, 'New Born vendido de novo.');
  elsif 'click_home_retirado' = any (v_campos) and v_ensaio_aberto then
    perform public.dispensar_etapa(v_ensaio.id, 'Desistência do New Born.');
  end if;

  return 'editado';
end;
$$;

comment on function public.editar_caso(uuid, text, text, uuid, uuid, timestamptz, boolean, boolean, timestamptz, text, boolean, date) is
  'Edita um caso pelo calendário: nomes, pacote, maternidade, previsão (ou só o dia), DPP, observações, New Born e Foto/Livro. Desde 20261130120001 os dois adicionais também SAEM: desmarcar dispensa a etapa (desistência) e o New Born desliga click_home; marcar de novo reabre a etapa dispensada. Etapa já entregue recusa, e o Foto/Livro de um pacote que o traz não sai. Cancelado recusa. Grava caso_editado sem os textos; o Google acompanha pela trigger. Adm (eh_adm) ou quem tem a tela Comercial (30/12/2026).';

-- O TERMO DE IMAGEM é um campo do mesmo formulário, e o BIRTH já abre com a
-- resposta marcada: sem isto o vendedor salvaria o caso e levaria um erro.
create or replace function public.registrar_termo(
  p_caso_id uuid,
  p_termo   public.termo_status
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid;
  v_anterior  public.termo_status;
begin
  select p.id into v_pessoa_id
  from public.pessoas p
  where p.auth_user_id = auth.uid()
    and p.ativo;

  if v_pessoa_id is null then
    raise exception 'Usuário autenticado não corresponde a nenhuma pessoa ativa.';
  end if;

  if not (public.eh_atendimento() or public.eh_adm() or public.tem_tela('comercial')) then
    raise exception 'Só atendimento, adm ou quem tem a tela Comercial registram o termo de uso de imagem.';
  end if;

  if p_termo is null then
    raise exception 'Escolha uma resposta para o termo: autorizado, não autorizado, ass pendente ou sem contrato.';
  end if;

  if p_termo = 'nao_aplicavel' then
    raise exception 'O termo tem quatro respostas: autorizado, não autorizado, ass pendente ou sem contrato. Quem não tem contrato é "sem contrato".';
  end if;

  select c.termo_status into v_anterior
  from public.casos c
  where c.id = p_caso_id
  for update;

  if not found then
    raise exception 'Caso % não encontrado.', p_caso_id;
  end if;

  if v_anterior is not distinct from p_termo then
    return;  -- nada mudou, nada a registrar
  end if;

  update public.casos
     set termo_status = p_termo
   where id = p_caso_id;

  insert into public.eventos (caso_id, pessoa_id, tipo, payload, ocorrido_em)
  values (
    p_caso_id,
    v_pessoa_id,
    'termo_registrado',
    jsonb_build_object(
      'caso_id', p_caso_id,
      'termo', p_termo,
      -- O anterior fica: é o que responde "desde quando este caso é autorizado"
      -- depois de uma correção. Nulo quando ninguém tinha respondido.
      'termo_anterior', v_anterior
    ),
    now()
  );
end;
$$;

comment on function public.registrar_termo(uuid, public.termo_status) is
  'Registra o termo de uso de imagem do caso (a coluna TERMO da planilha): assinado — "Autorizado" na tela —, nao_autorizado, pendente ou sem_contrato. Atendimento, adm ou quem tem a tela Comercial (o formulário do caso o pergunta), em caso de qualquer estado: a resposta é dada ao confirmar a entrega e pode ser corrigida depois, inclusive em caso encerrado. Recusa nao_aplicavel, valor do schema inicial que a operação não usa. Valor igual ao gravado não gera evento.';


-- -----------------------------------------------------------------------------
-- 2. A linha do tempo do lead
-- -----------------------------------------------------------------------------

create function public.dias_de_repescagem()
returns integer
language sql
immutable
set search_path = ''
as $$ select 10 $$;

comment on function public.dias_de_repescagem() is
  'Quantos dias depois da DPP o lead fica na repescagem antes de ir para o histórico (pedido do gestor, 30/12/2026). Espelho em DIAS_DE_REPESCAGEM (src/features/comercial/lib/leads.ts), só para os textos.';

revoke all on function public.dias_de_repescagem() from public, anon;
grant execute on function public.dias_de_repescagem() to authenticated;

-- A FASE DE UM LEAD ABERTO, HOJE. Uma definição só: a view e as RPCs leem daqui.
--
-- O RETORNO COMBINADO segura o lead na repescagem até o dia dele, mesmo depois
-- dos 10 dias: foi a família que pediu para ligar naquela data. Passou o dia, o
-- lead vai para o histórico como os outros.
create function public.fase_de_hoje_do_lead(p_dpp date, p_proximo_retorno_em timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_dpp is null or p_dpp >= h.dia then 'venda'
    when p_dpp + public.dias_de_repescagem() >= h.dia then 'repescagem'
    when (p_proximo_retorno_em at time zone 'America/Sao_Paulo')::date >= h.dia then 'repescagem'
    else 'historico'
  end
  from (select (now() at time zone 'America/Sao_Paulo')::date as dia) h
$$;

comment on function public.fase_de_hoje_do_lead(date, timestamptz) is
  'Onde o lead ABERTO está na linha do tempo hoje: venda (até a DPP, ou sem DPP), repescagem (os dias_de_repescagem seguintes, ou até o dia do retorno combinado) ou historico. Conta, e não estado guardado.';

revoke all on function public.fase_de_hoje_do_lead(date, timestamptz) from public, anon;
grant execute on function public.fase_de_hoje_do_lead(date, timestamptz) to authenticated;

-- CREATE OR REPLACE: as colunas de antes ficam na mesma ordem e com o mesmo tipo;
-- as duas novas entram no fim.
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
    -- Só o que foi falado DEPOIS da DPP: os contatos de antes de 30/12/2026
    -- foram carimbados com a repescagem começando 10 dias antes dela, e
    -- contá-los esconderia da repescagem um lead que ela ainda não chamou.
    count(*) filter (
      where c.fase = 'repescagem'
        and (c.ocorrido_em at time zone 'America/Sao_Paulo')::date > l.dpp
    )::int                                              as contatos_na_repescagem,
    max(c.ocorrido_em)                                  as ultimo_contato_em,
    min(c.ocorrido_em)                                  as primeiro_contato_em
  from public.contatos_do_lead c
  join public.leads l on l.id = c.lead_id
  group by c.lead_id
)
select
  l.*,
  m.sigla                                         as maternidade_sigla,
  m.nome                                          as maternidade_nome,
  v.nome                                          as vendedor_nome,
  l.dpp - public.dias_de_prazo_da_venda()         as prazo_venda,
  (l.dpp - public.dias_de_prazo_da_venda()) - h.dia as dias_para_prazo,
  f.fase,
  -- A legenda da planilha vale até a DPP. O prazo vencido continua URGENTE: o
  -- lead ainda é do vendedor, e o bebê pode nascer a qualquer hora.
  case
    when f.fase is null or f.fase = 'historico' or l.dpp is null then null
    when f.fase = 'repescagem' then 'repescagem'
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
  coalesce(r.proximo <= h.dia, false)             as lembrete_vencido,
  -- Quantos dias de repescagem ainda faltam; negativo depois dela.
  (l.dpp + public.dias_de_repescagem()) - h.dia   as dias_para_sair,
  -- Encerrado depois da DPP: a venda (ou a perda) é da repescagem.
  coalesce(l.situacao in ('ganho', 'perdido')
           and (l.encerrado_em at time zone 'America/Sao_Paulo')::date > l.dpp, false)
                                                  as encerrado_na_repescagem
from public.leads l
cross join hoje h
cross join lateral (
  select case when l.situacao in ('ganho', 'perdido') then null
              else public.fase_de_hoje_do_lead(l.dpp, l.proximo_retorno_em) end as fase
) f
left join public.maternidades m on m.id = l.maternidade_id
left join public.pessoas v on v.id = l.vendedor_id
left join contatos c on c.lead_id = l.id
left join public.lotes_de_leads lo on lo.id = l.lote_id
cross join lateral (
  select case
    when f.fase is distinct from 'venda' then null
    when l.proximo_retorno_em is not null then null
    else coalesce((c.ultimo_contato_em at time zone 'America/Sao_Paulo')::date,
                  (l.created_at at time zone 'America/Sao_Paulo')::date)
         + public.dias_entre_lembretes()
  end as proximo
) r;

comment on view public.leads_do_comercial is
  'Os leads com o que se calcula: a fase da linha do tempo (venda até a DPP, repescagem nos 10 dias seguintes, historico depois — fase_de_hoje_do_lead, 30/12/2026), o prazo da venda (DPP − dias_de_prazo_da_venda) e a prioridade, contatos, retorno atrasado, lote em teste, encerrado pela planilha, lembrete recorrente (só na venda), dias para sair da repescagem e se encerrou nela. security_invoker: valem as RLS das tabelas.';


-- -----------------------------------------------------------------------------
-- 3. As RPCs que carimbam a fase leem a mesma definição
-- -----------------------------------------------------------------------------

create or replace function public.registrar_contato_do_lead(
  p_lead_id            uuid,
  p_canal              public.canal_contato_lead,
  p_resultado          public.resultado_contato_lead,
  p_nota               text default null,
  p_proximo_retorno_em timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid := public.pessoa_do_comercial();
  v_lead      public.leads%rowtype;
  v_fase      public.fase_do_lead;
  v_situacao  public.situacao_lead;
  v_id        uuid;
begin
  select * into v_lead from public.leads where id = p_lead_id for update;

  if not found then
    raise exception 'Lead não encontrado.';
  end if;

  if v_lead.situacao in ('ganho', 'perdido') then
    raise exception 'Lead encerrado — reabra antes de registrar contato.';
  end if;

  if p_canal is null or p_resultado is null then
    raise exception 'Diga o canal e o resultado do contato.';
  end if;

  -- A fase do momento, pelo relógio do servidor: o retorno da repescagem é
  -- contado por ela, e o prazo pode mudar depois se a DPP mudar.
  v_fase := case
    when public.fase_de_hoje_do_lead(v_lead.dpp, v_lead.proximo_retorno_em) = 'venda'
      then 'venda'::public.fase_do_lead
    else 'repescagem'::public.fase_do_lead
  end;

  insert into public.contatos_do_lead (lead_id, pessoa_id, canal, resultado, fase, nota)
  values (p_lead_id, v_pessoa_id, p_canal, p_resultado, v_fase, nullif(btrim(coalesce(p_nota, '')), ''))
  returning id into v_id;

  -- Novo vira em contato no primeiro toque; a proposta enviada vira negociação.
  v_situacao := case
    when p_resultado = 'mandou_proposta' then 'negociando'::public.situacao_lead
    when v_lead.situacao = 'novo' then 'em_contato'::public.situacao_lead
    else v_lead.situacao
  end;

  -- O retorno combinado foi cumprido por este contato: vale o próximo (ou nenhum).
  update public.leads
     set situacao           = v_situacao,
         proximo_retorno_em = p_proximo_retorno_em
   where id = p_lead_id;

  insert into public.eventos (lead_id, pessoa_id, tipo, payload, ocorrido_em)
  values (
    p_lead_id, v_pessoa_id, 'lead_contato',
    jsonb_build_object('contato_id', v_id, 'canal', p_canal, 'resultado', p_resultado,
                       'fase', v_fase, 'situacao_anterior', v_lead.situacao, 'situacao', v_situacao),
    now()
  );

  return v_id;
end;
$$;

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
                         when public.fase_de_hoje_do_lead(v_lead.dpp, v_lead.proximo_retorno_em) = 'venda'
                           then 'venda' else 'repescagem' end),
    now()
  );
end;
$$;


-- -----------------------------------------------------------------------------
-- 4. De quem é a venda
-- -----------------------------------------------------------------------------

-- QUEM LEVA A VENDA DE UM LEAD, se ninguém disser outra coisa:
--   * passou da DPP: de quem FAZ A REPESCAGEM — quem está fechando, se for ela;
--     com mais de uma pessoa marcada, a que falou com a família por último;
--   * antes da DPP: de quem está fechando. A gestão não vende: fechando por
--     alguém, a venda é do vendedor do lead.
-- A gestão escolhe outra pessoa na tela; esta é a resposta de partida, e a tela
-- a mostra antes de salvar.
create function public.vendedor_do_fechamento(p_lead_id uuid)
returns table (pessoa_id uuid, nome text, na_repescagem boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_quem       uuid := public.pessoa_do_comercial();
  v_lead       public.leads%rowtype;
  v_repescagem boolean;
  v_vendedor   uuid;
begin
  select * into v_lead from public.leads l where l.id = p_lead_id;
  if not found then
    raise exception 'Lead não encontrado.';
  end if;

  v_repescagem := public.fase_de_hoje_do_lead(v_lead.dpp, v_lead.proximo_retorno_em) <> 'venda';

  if v_repescagem then
    select p.id into v_vendedor
    from public.pessoas p
    where p.ativo and p.faz_repescagem and public.pode_receber_lead(p.id)
    order by (p.id = v_quem) desc,
             (select max(c.ocorrido_em) from public.contatos_do_lead c
               where c.lead_id = p_lead_id and c.pessoa_id = p.id) desc nulls last,
             p.nome, p.id
    limit 1;
  elsif public.tem_tela('equipe')
        and v_lead.vendedor_id is not null
        and public.pode_receber_lead(v_lead.vendedor_id) then
    v_vendedor := v_lead.vendedor_id;
  end if;

  return query
  select p.id, p.nome, v_repescagem
  from public.pessoas p
  where p.id = coalesce(v_vendedor, v_quem);
end;
$$;

comment on function public.vendedor_do_fechamento(uuid) is
  'A quem conta a venda de um lead se ninguém escolher: passada a DPP, a quem faz a repescagem; antes, a quem fecha — ou ao vendedor do lead, quando quem fecha é a gestão. Usada por fechar_lead e mostrada na tela antes de salvar (30/12/2026).';

revoke all on function public.vendedor_do_fechamento(uuid) from public, anon;
grant execute on function public.vendedor_do_fechamento(uuid) to authenticated;

-- O MIOLO DO LANÇAMENTO, fechado para todos: valida a linha, grava e registra o
-- evento. Quem PODE lançar, e no nome de quem, decide a porta que chama —
-- `registrar_venda_do_caso` ou `fechar_lead`. O mesmo arranjo de
-- `inserir_caso_novo`.
create function public.inserir_venda_do_caso(
  p_quem_lanca    uuid,
  p_vendedor      uuid,
  p_caso_id       uuid,
  p_item          public.item_de_venda,
  p_valor         numeric,
  p_descricao     text,
  p_forma         public.forma_de_pagamento,
  p_parcelas      integer,
  p_valor_parcela numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_descricao text := nullif(btrim(coalesce(p_descricao, '')), '');
  -- Forma sem parcelas é à vista (a linha de 26/10).
  v_parcelas  integer := case when p_forma is not null then coalesce(p_parcelas, 1) else p_parcelas end;
  v_id        uuid;
begin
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
    (p_caso_id, p_item, v_descricao, round(p_valor, 2), p_quem_lanca, p_vendedor, p_forma, v_parcelas,
     round(p_valor_parcela, 2))
  returning id into v_id;

  -- Sem valor, descrição nem condição: `eventos` é lido pela equipe inteira.
  insert into public.eventos (caso_id, pessoa_id, tipo, payload, ocorrido_em)
  values (
    p_caso_id, p_quem_lanca, 'venda_registrada',
    jsonb_build_object('venda_id', v_id, 'item', p_item)
      || case when p_vendedor <> p_quem_lanca then jsonb_build_object('vendido_por', p_vendedor) else '{}'::jsonb end,
    now()
  );

  return v_id;
end;
$$;

comment on function public.inserir_venda_do_caso(uuid, uuid, uuid, public.item_de_venda, numeric, text, public.forma_de_pagamento, integer, numeric) is
  'Interna: valida e grava uma linha de venda, com o evento. A permissão e o vendedor são de quem chama (registrar_venda_do_caso, fechar_lead).';

revoke all on function public.inserir_venda_do_caso(uuid, uuid, uuid, public.item_de_venda, numeric, text, public.forma_de_pagamento, integer, numeric) from public, anon, authenticated;

create or replace function public.registrar_venda_do_caso(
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

  return public.inserir_venda_do_caso(
    v_pessoa_id, v_vendedor, p_caso_id, p_item, p_valor, p_descricao, p_forma, p_parcelas, p_valor_parcela
  );
end;
$$;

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
  v_gestao    boolean := public.tem_tela('equipe');
  v_escolhido uuid;
  v_padrao    uuid;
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

  -- A trava do fechamento vem ANTES de criar qualquer coisa: a mensagem diz o
  -- que falta, e nada é desfeito. O contrato deixou de ser exigido em 30/12/2026.
  if p_vendas is null or jsonb_typeof(p_vendas) <> 'array'
     or not exists (select 1 from jsonb_array_elements(p_vendas) e where e ->> 'item' = 'pacote') then
    raise exception 'Lance o valor do pacote vendido para fechar.';
  end if;

  -- DE QUEM É A VENDA (30/12/2026), decidido antes de o lead mudar de estado:
  -- na repescagem, de quem a faz.
  select f.pessoa_id into v_padrao from public.vendedor_do_fechamento(p_lead_id) f;

  v_caso_id := public.inserir_caso_novo(
    v_pessoa_id, 'crm', p_mae_nome, p_bebe_nome, p_pacote_id, p_maternidade_id,
    p_previsao_em, p_click_home, p_sem_hora, p_cesarea_em, p_observacao, p_fotolivro,
    null, p_lead_id
  );

  -- As mesmas validações e os mesmos eventos do lançamento avulso
  -- (`inserir_venda_do_caso`; sem o valor e sem o link — seção 10).
  for v_linha in select * from jsonb_array_elements(p_vendas) loop
    v_escolhido := (v_linha ->> 'vendido_por')::uuid;

    if v_escolhido is not null and v_escolhido <> v_pessoa_id then
      if not v_gestao then
        raise exception 'Lançar a venda no nome de outra pessoa é da gestão (tela Equipe).';
      end if;
      if not public.pode_receber_lead(v_escolhido) then
        raise exception 'Essa pessoa não vende: precisa estar ativa e ter a tela Comercial.';
      end if;
    end if;

    perform public.inserir_venda_do_caso(
      v_pessoa_id,
      -- Só a gestão escolhe; para os outros vale a regra, sempre.
      case when v_gestao then coalesce(v_escolhido, v_padrao) else v_padrao end,
      v_caso_id,
      (v_linha ->> 'item')::public.item_de_venda,
      (v_linha ->> 'valor')::numeric,
      v_linha ->> 'descricao',
      null,
      (v_linha ->> 'parcelas')::integer,
      (v_linha ->> 'valor_parcela')::numeric
    );
  end loop;

  -- Em branco não grava nada; com link, ele é validado lá.
  perform public.definir_contrato_do_caso(v_caso_id, p_contrato);
  perform public.marcar_lead_ganho(p_lead_id, v_caso_id);

  return v_caso_id;
end;
$$;

comment on function public.fechar_lead(uuid, text, text, uuid, uuid, timestamptz, jsonb, text, boolean, timestamptz, text, boolean, boolean) is
  'Fecha a venda de um lead aberto: cria o caso (vai ao Google pelo sync), lança as linhas da venda (exige a do pacote), grava o contrato se veio (opcional desde 30/12/2026) e marca o lead como ganho, ligado ao caso — numa transação. A venda conta para quem vendedor_do_fechamento diz, a não ser que a gestão escolha outra pessoa. Recusa o lead de importação ainda em teste. Quem tem a tela Comercial.';


-- -----------------------------------------------------------------------------
-- 5. As vendas da repescagem no nome de outra pessoa — a conferência
-- -----------------------------------------------------------------------------

alter table public.vendas_do_caso
  add column vendedor_conferido_em  timestamptz,
  add column vendedor_conferido_por uuid references public.pessoas (id) on delete restrict,
  add constraint vendas_vendedor_conferido_completo
    check ((vendedor_conferido_em is null) = (vendedor_conferido_por is null));

create index vendas_do_caso_vendedor_conferido_por_idx on public.vendas_do_caso (vendedor_conferido_por);

comment on column public.vendas_do_caso.vendedor_conferido_em is
  'Quando a gestão conferiu quem vendeu, na lista das vendas da repescagem — para a linha certa não voltar a ser perguntada. Escreve-se só por conferir_vendedor_do_caso (30/12/2026).';

-- A LISTA É SUGESTÃO, E NADA MUDA SOZINHO (decisão do gestor). Entra a venda do
-- PACOTE que está no nome de quem não faz a repescagem e que tem um sinal de que
-- foi ela que vendeu:
--   * o lead ligado ao caso fechou depois da DPP;
--   * quem faz a repescagem registrou contato com a família;
--   * a planilha trazia contato da repescagem.
-- O lead é o ligado ao caso; sem ligação, o de mesmo primeiro nome da mãe, mesma
-- maternidade e DPP perto do dia do caso — e aí `ligado` diz que é um palpite. A
-- maioria dos casos de hoje foi criada à mão, sem passar pelo lead. Sem ligação,
-- a DATA da venda não conta como sinal: ela é a do lançamento, e quase todo caso
-- antigo foi lançado depois do parto.
create function public.vendas_para_conferir()
returns table (
  caso_id          uuid,
  lead_id          uuid,
  mae_nome         text,
  bebe_nome        text,
  maternidade      text,
  dpp              date,
  lancada_em       date,
  total            numeric,
  vendido_por      uuid,
  vendido_por_nome text,
  ligado           boolean,
  fechou_depois    boolean,
  falou_com_ela    boolean,
  na_planilha      boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.pessoa_do_comercial();

  if not public.tem_tela('equipe') then
    raise exception 'Conferir quem vendeu é da gestão (tela Equipe).';
  end if;

  return query
  with quem_faz as (
    select p.id from public.pessoas p where p.faz_repescagem and p.ativo
  ),
  pacotes as (
    -- Uma linha por caso: a venda do pacote mais recente ainda por conferir.
    select distinct on (v.caso_id)
           v.caso_id, v.vendido_por,
           (v.created_at at time zone 'America/Sao_Paulo')::date as dia
    from public.vendas_do_caso v
    where v.item = 'pacote'
      and v.vendedor_conferido_em is null
      and v.vendido_por not in (select q.id from quem_faz q)
    order by v.caso_id, v.created_at desc, v.id
  ),
  casos_com_nome as (
    select c.id, c.mae_nome, c.bebe_nome, c.maternidade_id,
           (c.previsao_em at time zone 'America/Sao_Paulo')::date as dia,
           split_part(translate(upper(btrim(c.mae_nome)),
                                'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC'), ' ', 1) as primeiro
    from public.casos c
    join pacotes p on p.caso_id = c.id
    where c.status_operacional <> 'cancelado'
  ),
  leads_com_nome as (
    select l.*,
           split_part(translate(upper(btrim(l.mae_nome)),
                                'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC'), ' ', 1) as primeiro,
           exists (select 1 from public.contatos_do_lead ct
                   where ct.lead_id = l.id and ct.pessoa_id in (select q.id from quem_faz q)) as falou,
           exists (select 1 from public.leads_da_planilha pl
                   where pl.lead_id = l.id
                     and (nullif(btrim(pl.linha ->> 'primeiro_retorno_repescagem'), '') is not null
                          or nullif(btrim(pl.linha ->> 'ultimo_contato_repescagem'), '') is not null)) as planilha
    from public.leads l
    where l.situacao <> 'perdido'
  ),
  candidatos as (
    select distinct on (c.id)
           c.id as caso, l.id as lead, l.dpp as dpp_do_lead,
           l.caso_id is not null as eh_ligado,
           coalesce(l.caso_id is not null
                    and (l.encerrado_em at time zone 'America/Sao_Paulo')::date > l.dpp, false) as depois,
           l.falou, l.planilha
    from casos_com_nome c
    join leads_com_nome l
      on l.caso_id = c.id
      or (l.caso_id is null
          and l.primeiro = c.primeiro
          and l.maternidade_id = c.maternidade_id
          and abs(c.dia - l.dpp) <= 30
          and not exists (select 1 from public.leads outro where outro.caso_id = c.id))
    order by c.id, (l.caso_id is not null) desc, abs(c.dia - l.dpp) nulls last, l.id
  )
  select c.id, ca.lead, c.mae_nome, c.bebe_nome, m.sigla, ca.dpp_do_lead, p.dia,
         (select sum(v.valor) from public.vendas_do_caso v
           where v.caso_id = c.id
             and (v.created_at at time zone 'America/Sao_Paulo')::date = p.dia),
         p.vendido_por, pv.nome, ca.eh_ligado, ca.depois, ca.falou, ca.planilha
  from candidatos ca
  join casos_com_nome c on c.id = ca.caso
  join pacotes p on p.caso_id = c.id
  join public.pessoas pv on pv.id = p.vendido_por
  left join public.maternidades m on m.id = c.maternidade_id
  where exists (select 1 from quem_faz)
    and (ca.depois or ca.falou or ca.planilha)
  order by p.dia desc, c.id;
end;
$$;

comment on function public.vendas_para_conferir() is
  'As vendas de pacote que parecem ser da repescagem e estão no nome de outra pessoa, com o sinal de cada uma e se o lead está ligado ao caso ou é palpite por nome, maternidade e DPP. Só leitura, só gestão (telas Comercial e Equipe). Resolve-se por conferir_vendedor_do_caso.';

revoke all on function public.vendas_para_conferir() from public, anon;
grant execute on function public.vendas_para_conferir() to authenticated;

-- A RESPOSTA DA GESTÃO: a venda é de `p_vendido_por`, ou está certa como está
-- (nulo). Vale para as linhas lançadas no mesmo dia que o pacote — o que se
-- vendeu junto. O Reels vendido semanas depois é outra venda, de outra pessoa.
create function public.conferir_vendedor_do_caso(p_caso_id uuid, p_vendido_por uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid := public.pessoa_do_comercial();
  v_dia       date;
  v_venda     uuid;
begin
  if not public.tem_tela('equipe') then
    raise exception 'Conferir quem vendeu é da gestão (tela Equipe).';
  end if;

  select (v.created_at at time zone 'America/Sao_Paulo')::date into v_dia
  from public.vendas_do_caso v
  where v.caso_id = p_caso_id and v.item = 'pacote' and v.vendedor_conferido_em is null
  order by v.created_at desc, v.id
  limit 1;

  if v_dia is null then
    raise exception 'Esta venda já foi conferida ou não existe mais.';
  end if;

  for v_venda in
    select v.id from public.vendas_do_caso v
    where v.caso_id = p_caso_id
      and (v.created_at at time zone 'America/Sao_Paulo')::date = v_dia
    order by v.id
    for update
  loop
    if p_vendido_por is not null then
      -- As mesmas checagens e o mesmo evento (de → para) da correção avulsa.
      perform public.corrigir_vendedor_da_venda(v_venda, p_vendido_por);
    end if;

    update public.vendas_do_caso
       set vendedor_conferido_em = now(), vendedor_conferido_por = v_pessoa_id
     where id = v_venda;
  end loop;
end;
$$;

comment on function public.conferir_vendedor_do_caso(uuid, uuid) is
  'A gestão responde uma linha de vendas_para_conferir: passa as vendas lançadas com o pacote para p_vendido_por (por corrigir_vendedor_da_venda), ou, com nulo, confirma quem está. Nos dois casos a venda não volta à lista (30/12/2026).';

revoke all on function public.conferir_vendedor_do_caso(uuid, uuid) from public, anon;
grant execute on function public.conferir_vendedor_do_caso(uuid, uuid) to authenticated;


-- -----------------------------------------------------------------------------
-- 6. O registro dos três vendedores (pedido do gestor)
-- -----------------------------------------------------------------------------
--
-- É um ACERTO DE CADASTRO, de uma vez só: nenhuma regra lê nome de pessoa, e daqui
-- em diante quem define vendedor é a tela Equipe. Só muda quem já está no
-- cadastro, ativo, com a tela Comercial e sem a tela Equipe, e só quando o nome
-- aponta UMA pessoa. Quem não for achado fica como está, e a gestão troca a
-- função na Equipe. Num banco vazio (o local) não faz nada.
do $$
declare
  r   record;
  v_ids uuid[];
begin
  for r in
    select * from (values
      ('Guilherme', array['guilherme', 'gui', 'guizão', 'guizao'],              false),
      ('Rafaela',   array['rafaela', 'rafinha'],                                false),
      ('Valerie',   array['valerie', 'valérie', 'vavá', 'vava'],                 true)
    ) as t(nome, chama, repescagem)
  loop
    select array_agg(p.id) into v_ids
    from public.pessoas p
    where p.ativo
      and 'comercial' = any (public.telas_efetivas(p.telas, p.papel_sistema))
      and not ('equipe' = any (public.telas_efetivas(p.telas, p.papel_sistema)))
      and (lower(split_part(btrim(p.nome), ' ', 1)) = any (r.chama)
           or exists (select 1 from unnest(p.apelidos) a where lower(btrim(a)) = any (r.chama)));

    if coalesce(cardinality(v_ids), 0) <> 1 then
      raise notice 'Vendedor %: % pessoas no cadastro — defina a função na tela Equipe.', r.nome, coalesce(cardinality(v_ids), 0);
      continue;
    end if;

    -- `telas` volta ao padrão do papel: o vendedor vê só o CRM.
    update public.pessoas set papel_sistema = 'vendedor', telas = null where id = v_ids[1];

    -- Sem ninguém marcado, a repescagem é dela.
    if r.repescagem and not exists (select 1 from public.pessoas p where p.faz_repescagem and p.ativo) then
      update public.pessoas set faz_repescagem = true where id = v_ids[1];
    end if;
  end loop;
end;
$$;
