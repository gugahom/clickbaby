-- pgTAP: a importação da planilha PAINEL DE VENDAS (migration 20261201055739).
--
--   I1 — quem importa é a gestão (telas Comercial e Equipe): o vendedor e a fotógrafa não.
--   I2 — os leads entram no lote, com a situação da planilha; o encerrado pela planilha fica sem data.
--   I3 — o retrato da linha fica em leads_da_planilha, com a aba e a linha.
--   I4 — um telefone, um lead: o repetido (com e sem o 9) e o que já está no CRM ficam de fora.
--   I5 — NADA FORA DO CRM: nenhum caso, nenhuma etapa, nenhum retorno; um evento só, sem nome nem telefone.
--   I6 — linha ruim derruba a importação inteira, e a mensagem diz só a aba e a linha.
--   I7 — tudo repetido: nenhum lote fica para trás.
--   I8 — lead de importação em teste não vira caso nem se liga a um; fecha sem caso.
--   I9 — liberar tira o lote do teste.
--   I10 — desfazer apaga o que ninguém mexeu e mantém o mexido.
--   I11 — o encerrado pela planilha reabre, e encerrado de novo no CRM ganha a data.
--   I12 — o anon não alcança as RPCs; a trava interna é fechada até para authenticated.

begin;
select plan(42);

insert into auth.users (id, email, aud, role, created_at, updated_at)
values
  (gen_random_uuid(), 'gestao.im@clickbaby.test',    'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'comercial.im@clickbaby.test', 'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'foto.im@clickbaby.test',      'authenticated', 'authenticated', now(), now());

insert into public.pessoas (nome, auth_user_id, papel_sistema, ativo)
select v.nome, u.id, v.papel::public.papel_sistema, true
from (values ('Gestao IM',    'gestao.im@clickbaby.test',    'gestao'),
             ('Comercial IM', 'comercial.im@clickbaby.test', 'comercial'),
             ('Foto IM',      'foto.im@clickbaby.test',      'operador')) as v(nome, email, papel)
join auth.users u on u.email = v.email;

insert into public.maternidades (nome, sigla) values ('Maternidade IM', 'IMMAT');

create function pg_temp.pessoa(p_nome text) returns uuid language sql as $$
  select id from public.pessoas where nome = p_nome;
$$;
create function pg_temp.mat() returns uuid language sql as $$
  select id from public.maternidades where sigla = 'IMMAT';
$$;
create function pg_temp.lead(p_mae text) returns uuid language sql as $$
  select id from public.leads where mae_nome = p_mae;
$$;
grant execute on function pg_temp.pessoa(text) to authenticated, anon;
grant execute on function pg_temp.mat() to authenticated, anon;
grant execute on function pg_temp.lead(text) to authenticated, anon;

create function pg_temp.como(p_email text) returns void language plpgsql as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where email = p_email;
  execute 'set local role authenticated';
  execute format('set local request.jwt.claims = %L', json_build_object('sub', v_id, 'role', 'authenticated')::text);
end;
$$;
create function pg_temp.sair() returns void language plpgsql as $$
begin
  execute 'reset role';
  execute 'set local request.jwt.claims = ''{}''';
end;
$$;

-- Um lead que já está no CRM, encerrado: a importação não o duplica.
select pg_temp.como('comercial.im@clickbaby.test');
select public.criar_lead('Mae JA EXISTE', '41 99777-0009', '2029-03-01', null, 'cupom');
select public.marcar_lead_perdido(pg_temp.lead('Mae JA EXISTE'), 'nao_quis');
select pg_temp.sair();

-- As linhas, como a tela as manda.
create temp table linhas_im as
select jsonb_build_array(
  jsonb_build_object('aba', 'DEZ', 'linha', 2, 'mae_nome', 'Mae NOVA', 'telefone', '41 99777-0001',
    'dpp', '2029-12-20', 'maternidade_id', pg_temp.mat(), 'origem', 'cupom', 'origem_detalhe', 'CUPOM-IMMAT',
    'vendedor_id', pg_temp.pessoa('Comercial IM'), 'situacao', 'novo', 'interesse_new_born', false,
    'planilha', jsonb_build_object('whats', null, 'pendencia', 'ENVIAR WHATS', 'prioridade', 'NORMAL')),
  jsonb_build_object('aba', 'DEZ', 'linha', 3, 'mae_nome', 'Mae CONTATO', 'telefone', '41 9777-0002',
    'dpp', '2029-12-21', 'origem', 'vendedor', 'origem_detalhe', 'CELL X',
    'vendedor_id', pg_temp.pessoa('Comercial IM'), 'situacao', 'em_contato',
    'planilha', jsonb_build_object('whats', '1º CONTATO', 'primeiro_retorno', '12/12')),
  jsonb_build_object('aba', 'DEZ', 'linha', 4, 'mae_nome', 'Mae VENDEU', 'telefone', '41 99777-0003',
    'dpp', '2029-12-05', 'origem', 'cupom', 'situacao', 'ganho', 'vendedor_id', pg_temp.pessoa('Gestao IM'),
    'planilha', jsonb_build_object('resultado', 'VENDA X')),
  jsonb_build_object('aba', 'DEZ', 'linha', 5, 'mae_nome', 'Mae NAO QUIS', 'telefone', '41 99777-0004',
    'dpp', '2029-12-06', 'origem', 'cupom', 'situacao', 'perdido', 'motivo_perda', 'nao_quis'),
  -- a mesma Mae CONTATO, com o 9: repetida
  jsonb_build_object('aba', 'DEZ', 'linha', 6, 'mae_nome', 'Mae CONTATO DE NOVO', 'telefone', '41 99777-0002',
    'situacao', 'novo'),
  -- quem já está no CRM, escrita sem o 9
  jsonb_build_object('aba', 'DEZ', 'linha', 7, 'mae_nome', 'Mae JA EXISTE', 'telefone', '41 9777-0009',
    'situacao', 'novo')
) as linhas;
grant select on linhas_im to authenticated;

-- O que as RPCs devolvem, guardado para os testes seguintes (criadas aqui, como postgres).
create temp table resultado_im (r jsonb);
create temp table desfeito_im (r jsonb);
grant select, insert on resultado_im to authenticated;
grant select, insert on desfeito_im to authenticated;

create temp table antes_im as
select (select count(*) from public.casos) as casos,
       (select count(*) from public.caso_etapas) as etapas,
       (select count(*) from public.eventos where caso_id is not null) as eventos_de_caso;

-- I1
select pg_temp.como('foto.im@clickbaby.test');
select throws_ok(
  $$ select public.importar_leads(array['DEZ'], (select linhas from linhas_im)) $$,
  'Só quem tem a tela Comercial mexe nos leads.',
  'I1: a fotógrafa não importa'
);
select pg_temp.sair();

select pg_temp.como('comercial.im@clickbaby.test');
select throws_ok(
  $$ select public.importar_leads(array['DEZ'], (select linhas from linhas_im)) $$,
  'Importar a planilha é da gestão: precisa das telas Comercial e Equipe.',
  'I1: o vendedor não importa'
);
select pg_temp.sair();

select pg_temp.como('gestao.im@clickbaby.test');
insert into resultado_im
select public.importar_leads(array['DEZ'], (select linhas from linhas_im));
select pg_temp.sair();

select ok((select (r ->> 'lote_id') is not null from resultado_im), 'I1: a gestão importa');

-- I2
select is((select (r ->> 'criados')::int from resultado_im), 4, 'I2: quatro leads novos');
select is(
  (select count(*)::int from public.leads where lote_id = (select (r ->> 'lote_id')::uuid from resultado_im)),
  4,
  'I2: os quatro no lote'
);
select is(
  (select r -> 'por_situacao' from resultado_im),
  '{"novo": 1, "em_contato": 1, "ganho": 1, "perdido": 1}'::jsonb,
  'I2: a contagem por situação'
);
select ok(
  (select situacao = 'ganho' and encerrado_em is null and caso_id is null
   from public.leads where id = pg_temp.lead('Mae VENDEU')),
  'I2: a venda da planilha entra fechada, sem caso e sem data'
);
select ok(
  (select situacao = 'perdido' and motivo_perda = 'nao_quis' and encerrado_em is null
   from public.leads where id = pg_temp.lead('Mae NAO QUIS')),
  'I2: a perda da planilha entra com o motivo'
);
select ok(
  (select telefone = '+5541997770002' and situacao = 'em_contato'
   from public.leads where id = pg_temp.lead('Mae CONTATO')),
  'I2: o telefone sem o 9 entra com o nono dígito'
);
select ok(
  (select criado_por = pg_temp.pessoa('Gestao IM') from public.leads where id = pg_temp.lead('Mae NOVA')),
  'I2: quem importou é quem criou'
);

-- I3
select is(
  (select (linha ->> 'aba') || '/' || (linha ->> 'linha') || '/' || (linha ->> 'whats')
   from public.leads_da_planilha where lead_id = pg_temp.lead('Mae CONTATO')),
  'DEZ/3/1º CONTATO',
  'I3: o retrato guarda a aba, a linha e o que a planilha dizia'
);
select is(
  (select count(*)::int from public.leads_da_planilha
   where lote_id = (select (r ->> 'lote_id')::uuid from resultado_im)),
  4,
  'I3: um retrato por lead'
);

-- I4
select is((select (r ->> 'repetidos')::int from resultado_im), 1, 'I4: o telefone repetido na planilha fica de fora');
select is((select (r ->> 'ja_existiam')::int from resultado_im), 1, 'I4: o telefone que já está no CRM fica de fora');
select is(
  (select count(*)::int from public.leads where telefone = '+5541997770009'),
  1,
  'I4: e não foi duplicado'
);
select is(pg_temp.lead('Mae CONTATO DE NOVO'), null, 'I4: a linha repetida não virou lead');

-- I5
select ok(
  (select (select count(*) from public.casos) = casos
          and (select count(*) from public.caso_etapas) = etapas
          and (select count(*) from public.eventos where caso_id is not null) = eventos_de_caso
   from antes_im),
  'I5: nenhum caso, nenhuma etapa, nenhum evento de caso'
);
select is(
  (select count(*)::int from public.leads
   where lote_id = (select (r ->> 'lote_id')::uuid from resultado_im) and proximo_retorno_em is not null),
  0,
  'I5: nenhum retorno marcado — nada aparece na Agenda'
);
select is(
  (select count(*)::int from public.eventos
   where tipo = 'leads_importados' and payload ->> 'lote_id' = (select r ->> 'lote_id' from resultado_im)
     and lead_id is null and caso_id is null),
  1,
  'I5: um evento do lote'
);
select ok(
  (select not (payload::text ~ '(Mae|99777|9777)') from public.eventos
   where tipo = 'leads_importados' and payload ->> 'lote_id' = (select r ->> 'lote_id' from resultado_im)),
  'I5: o evento não leva nome nem telefone'
);
select is(
  (select count(*)::int from public.eventos e join public.leads l on l.id = e.lead_id
   where l.lote_id = (select (r ->> 'lote_id')::uuid from resultado_im)),
  0,
  'I5: nenhum evento por lead — é o que deixa desfazer'
);

-- I6
select pg_temp.como('gestao.im@clickbaby.test');
select throws_ok(
  $$ select public.importar_leads(array['JAN'], jsonb_build_array(
       jsonb_build_object('aba', 'JAN', 'linha', 8, 'mae_nome', 'Mae BOA', 'telefone', '41 99777-0011'),
       jsonb_build_object('aba', 'JAN', 'linha', 9, 'mae_nome', 'Mae RUIM', 'telefone', '123'))) $$,
  'Aba JAN, linha 9: o telefone não dá para ler (precisa de DDD e número).',
  'I6: telefone ilegível derruba a importação e a mensagem diz só a aba e a linha'
);
select throws_ok(
  $$ select public.importar_leads(array['JAN'], jsonb_build_array(
       jsonb_build_object('aba', 'JAN', 'linha', 10, 'mae_nome', 'Mae PERDIDA', 'telefone', '41 99777-0012',
                          'situacao', 'perdido'))) $$,
  'Aba JAN, linha 10: lead perdido precisa do motivo.',
  'I6: perdido sem motivo é recusado'
);
select throws_ok(
  $$ select public.importar_leads(array['JAN'], jsonb_build_array(
       jsonb_build_object('aba', 'JAN', 'linha', 11, 'mae_nome', 'Mae FOTO', 'telefone', '41 99777-0013',
                          'vendedor_id', pg_temp.pessoa('Foto IM')))) $$,
  'Aba JAN, linha 11: essa pessoa não pode receber lead — precisa estar ativa e ter a tela Comercial.',
  'I6: vendedor sem a tela Comercial é recusado'
);
select pg_temp.sair();

select is(pg_temp.lead('Mae BOA'), null, 'I6: a linha boa da importação que falhou também não entrou');

-- I7
select pg_temp.como('gestao.im@clickbaby.test');
select throws_ok(
  $$ select public.importar_leads(array['DEZ'], (select linhas from linhas_im)) $$,
  'Nenhum lead novo: todos os telefones desta planilha já estão no CRM.',
  'I7: importar de novo a mesma planilha não cria nada'
);
select pg_temp.sair();

select is(
  (select count(*)::int from public.lotes_de_leads where criado_por = pg_temp.pessoa('Gestao IM')),
  1,
  'I7: nenhum lote vazio fica para trás'
);

-- I8
select is(
  (select lote_em_teste::text || '/' || encerrado_na_planilha::text
   from public.leads_do_comercial where id = pg_temp.lead('Mae VENDEU')),
  'true/true',
  'I8: a view diz que o lote está em teste e que o lead foi encerrado pela planilha'
);

insert into public.casos (mae_nome, pacote_id, maternidade_id, previsao_em)
values ('Mae CASO IM', (select id from public.pacotes where slug = 'standard'), pg_temp.mat(), now() + interval '20 days');

select pg_temp.como('comercial.im@clickbaby.test');
select throws_ok(
  $$ select public.fechar_lead(pg_temp.lead('Mae NOVA'), 'Mae NOVA', null,
       (select id from public.pacotes where slug = 'standard'), pg_temp.mat(), now() + interval '20 days',
       jsonb_build_array(jsonb_build_object('item', 'pacote', 'valor', 1000)), 'https://contrato.example/x') $$,
  'Este lead veio da planilha e a importação ainda está em teste: fechar não cria caso. Marque a venda sem caso, ou libere a importação quando o comercial passar a usar o CRM.',
  'I8: lead em teste não cria caso'
);
select throws_ok(
  $$ select public.marcar_lead_ganho(pg_temp.lead('Mae NOVA'), (select id from public.casos where mae_nome = 'Mae CASO IM')) $$,
  'Este lead veio da planilha e a importação ainda está em teste: ele fecha sem caso. Libere a importação para ligar leads a casos da agenda.',
  'I8: lead em teste não se liga a um caso'
);
select lives_ok(
  $$ select public.marcar_lead_ganho(pg_temp.lead('Mae NOVA')) $$,
  'I8: lead em teste fecha sem caso'
);
select pg_temp.sair();

select ok(
  (select situacao = 'ganho' and caso_id is null and encerrado_em is not null
   from public.leads where id = pg_temp.lead('Mae NOVA')),
  'I8: fechado no CRM, ele ganha a data do servidor'
);
select is(
  (select count(*)::int from public.casos where mae_nome = 'Mae NOVA'),
  0,
  'I8: e nenhum caso nasceu'
);

-- I10 — desfazer (antes de liberar: o lote em teste é o que se desfaz)
select pg_temp.como('comercial.im@clickbaby.test');
select throws_ok(
  $$ select public.desfazer_importacao_de_leads((select (r ->> 'lote_id')::uuid from resultado_im)) $$,
  'Desfazer a importação é da gestão: precisa das telas Comercial e Equipe.',
  'I10: o vendedor não desfaz'
);
select public.registrar_contato_do_lead(pg_temp.lead('Mae CONTATO'), 'whatsapp', 'respondeu');
select pg_temp.sair();

select pg_temp.como('gestao.im@clickbaby.test');
insert into desfeito_im
select public.desfazer_importacao_de_leads((select (r ->> 'lote_id')::uuid from resultado_im));
select throws_ok(
  $$ select public.desfazer_importacao_de_leads((select (r ->> 'lote_id')::uuid from resultado_im)) $$,
  'Esta importação já foi desfeita.',
  'I10: desfazer duas vezes é recusado'
);
select pg_temp.sair();

select is(
  (select r from desfeito_im),
  '{"removidos": 2, "mantidos": 2}'::jsonb,
  'I10: saem os dois que ninguém mexeu; ficam o que recebeu contato e o que fechou no CRM'
);
select ok(
  pg_temp.lead('Mae VENDEU') is null and pg_temp.lead('Mae NAO QUIS') is null
  and pg_temp.lead('Mae CONTATO') is not null and pg_temp.lead('Mae NOVA') is not null,
  'I10: os leads certos saíram'
);
select is(
  (select count(*)::int from public.leads_da_planilha
   where lote_id = (select (r ->> 'lote_id')::uuid from resultado_im)),
  2,
  'I10: o retrato sai junto com o lead'
);

-- I9 — liberar
select pg_temp.como('gestao.im@clickbaby.test');
select public.liberar_importacao_de_leads((select (r ->> 'lote_id')::uuid from resultado_im));
select pg_temp.sair();

select is(
  (select lote_em_teste from public.leads_do_comercial where id = pg_temp.lead('Mae CONTATO')),
  false,
  'I9: liberado, o lote sai do teste'
);
select pg_temp.como('comercial.im@clickbaby.test');
select lives_ok(
  $$ select public.marcar_lead_ganho(pg_temp.lead('Mae CONTATO'), (select id from public.casos where mae_nome = 'Mae CASO IM')) $$,
  'I9: e o lead se liga a um caso da agenda'
);
select pg_temp.sair();

-- I11 — o encerrado pela planilha reabre e fecha de novo com data
select pg_temp.como('gestao.im@clickbaby.test');
select public.importar_leads(array['FEV'], jsonb_build_array(
  jsonb_build_object('aba', 'FEV', 'linha', 2, 'mae_nome', 'Mae VOLTOU', 'telefone', '41 99777-0021',
                     'situacao', 'perdido', 'motivo_perda', 'ja_nasceu')));
select pg_temp.sair();

select pg_temp.como('comercial.im@clickbaby.test');
select public.reabrir_lead(pg_temp.lead('Mae VOLTOU'), 'A família voltou a chamar');
select public.marcar_lead_perdido(pg_temp.lead('Mae VOLTOU'), 'nao_quis');
select pg_temp.sair();

select ok(
  (select situacao = 'perdido' and motivo_perda = 'nao_quis' and encerrado_em is not null
   from public.leads where id = pg_temp.lead('Mae VOLTOU')),
  'I11: reaberto e perdido de novo no CRM, o lead ganha a data'
);

-- I12
select ok(
  not has_function_privilege('anon', 'public.importar_leads(text[], jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.desfazer_importacao_de_leads(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.liberar_importacao_de_leads(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.lead_em_teste(uuid)', 'execute'),
  'I12: o anon não importa, não desfaz, não libera; a trava interna é fechada'
);

select * from finish();
rollback;
