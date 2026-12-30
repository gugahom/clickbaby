-- =============================================================================
-- FECHAR O LEAD SEM O CONTRATO (30/12/2026, pedido do gestor)
--
-- "Quando eu vou fazer o cadastro por aqui, eu sou obrigado a preencher. Eu
-- precisava que esse campo ficasse desbloqueado, igual é lá no calendário."
--
-- A 20261124150001 exigia o link do contrato para fechar a venda de um lead. Na
-- prática a venda fecha antes de o contrato existir, e a trava segurava o caso
-- fora da agenda. Agora ele é opcional, como no Calendário: entra depois pelo
-- "Editar caso" ou pelo "Lançar venda". A linha do PACOTE continua obrigatória.
--
-- Só muda o corpo de `fechar_lead` (a versão da 20261216000319 sem a trava): a
-- assinatura e os privilégios são os mesmos.
-- =============================================================================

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

  -- A trava do fechamento vem ANTES de criar qualquer coisa: a mensagem diz o
  -- que falta, e nada é desfeito. O contrato deixou de ser exigido em 30/12/2026.
  if p_vendas is null or jsonb_typeof(p_vendas) <> 'array'
     or not exists (select 1 from jsonb_array_elements(p_vendas) e where e ->> 'item' = 'pacote') then
    raise exception 'Lance o valor do pacote vendido para fechar.';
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

  -- Em branco não grava nada; com link, ele é validado lá.
  perform public.definir_contrato_do_caso(v_caso_id, p_contrato);
  perform public.marcar_lead_ganho(p_lead_id, v_caso_id);

  return v_caso_id;
end;
$$;

comment on function public.fechar_lead(uuid, text, text, uuid, uuid, timestamptz, jsonb, text, boolean, timestamptz, text, boolean, boolean) is
  'Fecha a venda de um lead aberto: cria o caso (vai ao Google pelo sync), lança as linhas da venda (exige a do pacote), grava o contrato se veio (opcional desde 30/12/2026) e marca o lead como ganho, ligado ao caso — numa transação. Recusa o lead de importação ainda em teste. Quem tem a tela Comercial.';
