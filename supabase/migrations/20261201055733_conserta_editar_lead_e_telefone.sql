-- =============================================================================
-- DOIS CONSERTOS DO CRM (01/12/2026)
-- =============================================================================
--
-- 1. "EDITAR OS DADOS" DO LEAD QUEBRAVA SEMPRE QUE ALGUM CAMPO MUDAVA.
--    `editar_lead` monta a lista dos campos mudados para o evento com
--    `v_campos := v_campos || 'mae_nome'`. Com um literal sem tipo do lado
--    direito, o Postgres escolhe o operador `text[] || text[]` e tenta ler
--    'mae_nome' como ARRAY: "malformed array literal". Só passava a edição
--    em que nada mudava, porque aí a lista nem era montada. Era o erro "de
--    banco" no botão Editar do CRM. Nenhum teste cobria `editar_lead` —
--    `editar_lead.test.sql` nasce junto.
--    A correção é `array_append`, que não tem a ambiguidade. A busca pelo mesmo
--    padrão em todas as funções do banco só achou esta.
--
-- 2. O TELEFONE SEM O NONO DÍGITO VIRAVA OUTRO LEAD.
--    A planilha PAINEL DE VENDAS escreve 30% dos celulares no formato antigo,
--    sem o 9 ("41 9719-5953"); o mesmo número com o 9 ("41 99719-5953") virava
--    uma chave diferente, e a regra "um telefone, um lead aberto" não pegava o
--    repetido. Celular brasileiro tem nove dígitos desde 2016: número de oito
--    dígitos que começa com 6, 7, 8 ou 9 é celular no formato antigo e ganha o
--    9 na frente. Fixo (começa com 2 a 5) continua com oito.
--    Os leads que já existem são acertados aqui — um a um, e o que bateria com
--    OUTRO lead aberto fica como está (o índice de telefone único recusaria), com
--    aviso no log da migration (sem o número). Não grava evento: é o formato da
--    chave, não um gesto de ninguém.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. O telefone, com o nono dígito
-- -----------------------------------------------------------------------------

create or replace function public.normalizar_telefone(p_telefone text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_digitos text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
begin
  -- Com o 55 do país na frente, tira o 55 e segue como número nacional.
  if left(v_digitos, 2) = '55' and length(v_digitos) in (12, 13) then
    v_digitos := substr(v_digitos, 3);
  end if;

  if length(v_digitos) not in (10, 11) then
    return null;
  end if;

  -- DDD + oito dígitos começando com 6–9: celular sem o nono dígito.
  if length(v_digitos) = 10 and substr(v_digitos, 3, 1) between '6' and '9' then
    v_digitos := left(v_digitos, 2) || '9' || substr(v_digitos, 3);
  end if;

  return '+55' || v_digitos;
end;
$$;

comment on function public.normalizar_telefone(text) is
  'Telefone brasileiro em qualquer formato → +55DDDNÚMERO; celular escrito sem o nono dígito ganha o 9 (01/12/2026). NULO quando não dá para ler.';

-- CREATE OR REPLACE mantém os privilégios; repetidos por clareza.
revoke all on function public.normalizar_telefone(text) from public, anon;
grant execute on function public.normalizar_telefone(text) to authenticated;

-- Os leads que já existem, na chave nova.
do $$
declare
  v_lead      record;
  v_novo      text;
  v_acertados int := 0;
  v_mantidos  int := 0;
begin
  for v_lead in
    select l.id, l.telefone, l.situacao
    from public.leads l
    where public.normalizar_telefone(l.telefone) is distinct from l.telefone
    order by l.created_at, l.id
  loop
    v_novo := public.normalizar_telefone(v_lead.telefone);

    if v_novo is null then
      v_mantidos := v_mantidos + 1;
      continue;
    end if;

    -- Dois leads ABERTOS com a mesma chave o índice único recusa: o aberto que
    -- bateria com outro aberto fica como está.
    if v_lead.situacao not in ('ganho', 'perdido') and exists (
      select 1 from public.leads o
      where o.telefone = v_novo and o.id <> v_lead.id
        and o.situacao not in ('ganho', 'perdido')
    ) then
      v_mantidos := v_mantidos + 1;
      continue;
    end if;

    update public.leads set telefone = v_novo where id = v_lead.id;
    v_acertados := v_acertados + 1;
  end loop;

  raise notice 'Telefones dos leads: % acertados para o formato com o nono dígito, % mantidos.', v_acertados, v_mantidos;
end;
$$;


-- -----------------------------------------------------------------------------
-- 2. editar_lead, com array_append
-- -----------------------------------------------------------------------------

create or replace function public.editar_lead(
  p_lead_id            uuid,
  p_mae_nome           text,
  p_telefone           text,
  p_dpp                date,
  p_maternidade_id     uuid,
  p_origem             public.origem_lead,
  p_bebe_nome          text default null,
  p_origem_detalhe     text default null,
  p_interesse_new_born boolean default false,
  p_observacao         text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoa_id uuid := public.pessoa_do_comercial();
  v_telefone  text := public.normalizar_telefone(p_telefone);
  v_antes     public.leads%rowtype;
  v_campos    text[] := '{}';
begin
  select * into v_antes from public.leads where id = p_lead_id for update;

  if not found then
    raise exception 'Lead não encontrado.';
  end if;

  if nullif(btrim(coalesce(p_mae_nome, '')), '') is null then
    raise exception 'O nome da mãe é obrigatório.';
  end if;

  if v_telefone is null then
    raise exception 'Telefone inválido: use DDD e número.';
  end if;

  if v_telefone <> v_antes.telefone
     and v_antes.situacao not in ('ganho', 'perdido')
     and exists (
       select 1 from public.leads l
       where l.telefone = v_telefone and l.id <> p_lead_id
         and l.situacao not in ('ganho', 'perdido')
     ) then
    raise exception 'Já existe um lead aberto com esse telefone.';
  end if;

  -- O evento diz QUE campos mudaram, nunca os valores (telefone e nome ficam
  -- fora de `eventos`). array_append, e não `||`: com o literal sem tipo, o
  -- `||` lia o nome do campo como array e a edição inteira falhava.
  if btrim(p_mae_nome) is distinct from v_antes.mae_nome then
    v_campos := array_append(v_campos, 'mae_nome');
  end if;
  if nullif(btrim(coalesce(p_bebe_nome, '')), '') is distinct from v_antes.bebe_nome then
    v_campos := array_append(v_campos, 'bebe_nome');
  end if;
  if v_telefone is distinct from v_antes.telefone then
    v_campos := array_append(v_campos, 'telefone');
  end if;
  if p_dpp is distinct from v_antes.dpp then
    v_campos := array_append(v_campos, 'dpp');
  end if;
  if p_maternidade_id is distinct from v_antes.maternidade_id then
    v_campos := array_append(v_campos, 'maternidade');
  end if;
  if coalesce(p_origem, v_antes.origem) is distinct from v_antes.origem then
    v_campos := array_append(v_campos, 'origem');
  end if;
  if nullif(btrim(coalesce(p_origem_detalhe, '')), '') is distinct from v_antes.origem_detalhe then
    v_campos := array_append(v_campos, 'origem_detalhe');
  end if;
  if coalesce(p_interesse_new_born, false) is distinct from v_antes.interesse_new_born then
    v_campos := array_append(v_campos, 'interesse_new_born');
  end if;
  if nullif(btrim(coalesce(p_observacao, '')), '') is distinct from v_antes.observacao then
    v_campos := array_append(v_campos, 'observacao');
  end if;

  if cardinality(v_campos) = 0 then
    return;
  end if;

  update public.leads
     set mae_nome           = btrim(p_mae_nome),
         bebe_nome          = nullif(btrim(coalesce(p_bebe_nome, '')), ''),
         telefone           = v_telefone,
         dpp                = p_dpp,
         maternidade_id     = p_maternidade_id,
         origem             = coalesce(p_origem, v_antes.origem),
         origem_detalhe     = nullif(btrim(coalesce(p_origem_detalhe, '')), ''),
         interesse_new_born = coalesce(p_interesse_new_born, false),
         observacao         = nullif(btrim(coalesce(p_observacao, '')), '')
   where id = p_lead_id;

  insert into public.eventos (lead_id, pessoa_id, tipo, payload, ocorrido_em)
  values (p_lead_id, v_pessoa_id, 'lead_editado', jsonb_build_object('campos', to_jsonb(v_campos)), now());
end;
$$;

comment on function public.editar_lead(uuid, text, text, date, uuid, public.origem_lead, text, text, boolean, text) is
  'Muda os dados do lead (nome, telefone, DPP, maternidade, origem, New Born, observação). Situação e vendedor têm RPC própria. O evento diz só QUE campos mudaram.';

revoke all on function public.editar_lead(uuid, text, text, date, uuid, public.origem_lead, text, text, boolean, text) from public, anon;
grant execute on function public.editar_lead(uuid, text, text, date, uuid, public.origem_lead, text, text, boolean, text) to authenticated;
