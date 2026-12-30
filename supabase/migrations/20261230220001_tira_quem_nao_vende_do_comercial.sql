-- =============================================================================
-- QUEM NÃO É DO COMERCIAL SAI DELE (30/12/2026, pedido da gestão)
-- =============================================================================
--
-- Três pessoas trocaram de função na Equipe, mas a troca não limpava o que ficou
-- guardado no nome delas: a maternidade que atendiam, a marca da repescagem e a
-- tela Comercial concedida à parte. Enquanto isso existe, o banco ainda as aceita
-- como vendedoras (`pode_receber_lead`) e elas ainda abrem o CRM.
--
-- SÓ DADO, nenhum schema: mexe apenas em quem o nome aponta para UMA pessoa, que
-- não tem a função Vendedor nem a tela Equipe. Quem não for achado fica como está,
-- e a gestão desfaz qualquer uma das três coisas pela tela (Equipe e Distribuição).
--
-- NADA DO QUE JÁ ACONTECEU MUDA: contatos, vendas e leads encerrados continuam com
-- quem os fez. Os leads ABERTOS no nome delas também ficam como estão — a tela já
-- os mostra em "Sem vendedor", para a gestão dizer quem assume.
-- =============================================================================

do $$
declare
  r      record;
  m      record;
  v_ids  uuid[];
  v_id   uuid;
begin
  for r in
    select * from (values
      ('Amanda',  array['amanda']),
      ('Sofia',   array['sofia', 'sophia']),
      ('Giovana', array['giovana', 'giovanna', 'geovana', 'geovanna'])
    ) as t(nome, chama)
  loop
    select array_agg(p.id) into v_ids
    from public.pessoas p
    where p.papel_sistema <> 'vendedor'
      and not ('equipe' = any (public.telas_efetivas(p.telas, p.papel_sistema)))
      and (lower(split_part(btrim(p.nome), ' ', 1)) = any (r.chama)
           or exists (select 1 from unnest(p.apelidos) a where lower(btrim(a)) = any (r.chama)));

    if coalesce(cardinality(v_ids), 0) <> 1 then
      raise notice '%: % pessoas no cadastro — acerte pela tela Equipe.', r.nome, coalesce(cardinality(v_ids), 0);
      continue;
    end if;
    v_id := v_ids[1];

    -- A maternidade fica sem ninguém, para a gestão escolher na Distribuição.
    for m in
      delete from public.vendedores_da_maternidade where pessoa_id = v_id returning maternidade_id
    loop
      insert into public.eventos (tipo, payload, ocorrido_em)
      values (
        'vendedor_da_maternidade_definido',
        jsonb_build_object('maternidade_id', m.maternidade_id, 'antes', v_id, 'depois', null),
        now()
      );
    end loop;

    update public.pessoas set faz_repescagem = false where id = v_id and faz_repescagem;

    -- As outras telas ficam. A mudança entra em `eventos` pelo trigger de sempre.
    update public.pessoas p
    set telas = array_remove(public.telas_efetivas(p.telas, p.papel_sistema), 'comercial'::public.tela)
    where p.id = v_id
      and 'comercial' = any (public.telas_efetivas(p.telas, p.papel_sistema));
  end loop;
end;
$$;
