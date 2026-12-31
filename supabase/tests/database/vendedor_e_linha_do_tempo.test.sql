-- pgTAP: o papel vendedor, a linha do tempo do lead, o crédito da repescagem e a
-- conferência das vendas (migrations 20261230200001 e 20261230200002).
--
--   P1 — o vendedor tem as telas e o poder do comercial (20261231120001), e não os da gestão.
--   P2 — ele cria, edita e cancela o caso e responde o termo.
--   T1 — a fase muda NA DPP: até o dia dela é venda; os 10 dias seguintes, repescagem; depois, histórico.
--   T2 — o prazo vencido antes da DPP é urgente, e continua do vendedor.
--   T3 — o retorno combinado segura o lead até o dia dele.
--   C1 — na repescagem a venda é de quem a faz, feche quem fechar.
--   C2 — a gestão escolhe outra pessoa; sem escolher, antes da DPP, é do vendedor do lead.
--   C3 — antes da DPP, o vendedor que fecha leva a venda.
--   K1 — a lista de conferência traz a venda no nome errado, e só para a gestão.
--   K2 — responder passa a venda, tira da lista, e confirmar como está também tira.
--   X1 — o anon não alcança nada, e o miolo do lançamento é fechado até para authenticated.

begin;
select plan(36);

insert into auth.users (id, email, aud, role, created_at, updated_at)
values
  (gen_random_uuid(), 'gestao.vt@clickbaby.test',  'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'hospital.vt@clickbaby.test', 'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'outro.vt@clickbaby.test',   'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'repesca.vt@clickbaby.test', 'authenticated', 'authenticated', now(), now());

-- Quem faz a repescagem é uma só pessoa, a deste teste.
update public.pessoas set faz_repescagem = false where faz_repescagem;

insert into public.pessoas (nome, auth_user_id, papel_sistema, ativo, faz_repescagem)
select v.nome, u.id, v.papel::public.papel_sistema, true, v.repescagem
from (values ('Gestao VT',   'gestao.vt@clickbaby.test',   'gestao',   false),
             ('Hospital VT', 'hospital.vt@clickbaby.test', 'vendedor', false),
             ('Outro VT',    'outro.vt@clickbaby.test',    'vendedor', false),
             ('Repesca VT',  'repesca.vt@clickbaby.test',  'vendedor', true)) as v(nome, email, papel, repescagem)
join auth.users u on u.email = v.email;

insert into public.maternidades (nome, sigla) values ('Maternidade VT', 'VTMAT');
insert into public.vendedores_da_maternidade (maternidade_id, pessoa_id, definido_por)
select m.id, p.id, p.id from public.maternidades m, public.pessoas p where m.sigla = 'VTMAT' and p.nome = 'Hospital VT';

create function pg_temp.pessoa(p_nome text) returns uuid language sql as $$
  select id from public.pessoas where nome = p_nome;
$$;
create function pg_temp.mat() returns uuid language sql as $$ select id from public.maternidades where sigla = 'VTMAT'; $$;
create function pg_temp.pacote() returns uuid language sql as $$ select id from public.pacotes where slug = 'standard'; $$;
create function pg_temp.hoje() returns date language sql as $$ select (now() at time zone 'America/Sao_Paulo')::date; $$;
create function pg_temp.lead(p_mae text) returns uuid language sql as $$ select id from public.leads where mae_nome = p_mae; $$;
create function pg_temp.caso(p_mae text) returns uuid language sql as $$ select id from public.casos where mae_nome = p_mae; $$;
create function pg_temp.fase(p_mae text) returns text language sql as $$
  select coalesce(fase, '-') || '/' || coalesce(prioridade, '-') from public.leads_do_comercial where mae_nome = p_mae;
$$;
create function pg_temp.vendedor_de(p_mae text) returns text language sql as $$
  select p.nome from public.vendas_do_caso v join public.casos c on c.id = v.caso_id
  join public.pessoas p on p.id = v.vendido_por where c.mae_nome = p_mae and v.item = 'pacote';
$$;
-- Fecha o lead com a venda do pacote; com vendedor, a escolha vai na linha.
create function pg_temp.fechar(p_mae text, p_vendedor uuid default null) returns uuid language sql as $$
  select public.fechar_lead(pg_temp.lead(p_mae), p_mae, null, pg_temp.pacote(), pg_temp.mat(), now() + interval '3 days',
    jsonb_build_array(jsonb_build_object('item', 'pacote', 'valor', 1490, 'vendido_por', p_vendedor)), '');
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

create function pg_temp.como(p_nome text) returns void language plpgsql as $$
declare v_id uuid;
begin
  select auth_user_id into v_id from public.pessoas where nome = p_nome;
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

-- P1
select is(
  public.telas_padrao_do_papel('vendedor'),
  public.telas_padrao_do_papel('comercial'),
  'P1: o vendedor tem as mesmas telas do comercial'
);
select is(
  public.telas_padrao_do_papel('comercial'),
  array['quadro', 'concluidos', 'calendario', 'comercial']::public.tela[],
  'P1: o comercial continua como era'
);
select pg_temp.como('Hospital VT');
select ok(public.eh_adm() and not public.eh_atendimento(), 'P1: o vendedor é adm, como o comercial');
select ok(not public.tem_tela('equipe') and not public.tem_tela('relatorios'), 'P1: e não ganha as telas da gestão');

-- P2
select lives_ok(
  $$ select public.criar_caso('Mae CASO VT', null, pg_temp.pacote(), pg_temp.mat(), now() + interval '20 days') $$,
  'P2: o vendedor cria o caso'
);
select is(
  public.editar_caso(pg_temp.caso('MAE CASO VT'), 'Mae CASO VT', 'Bebe', pg_temp.pacote(), pg_temp.mat(), now() + interval '21 days'),
  'editado',
  'P2: e edita'
);
select lives_ok(
  $$ select public.registrar_termo(pg_temp.caso('MAE CASO VT'), 'sem_contrato') $$,
  'P2: e responde o termo, que é um campo do mesmo formulário'
);
select lives_ok(
  $$ select public.cancelar_caso(pg_temp.caso('MAE CASO VT'), 'desistiu') $$,
  'P2: e cancela, como o comercial'
);

-- T1 e T2 — os leads em cada ponto da linha do tempo
select public.criar_lead('Mae LONGE',   '41 97000-0001', pg_temp.hoje() + 30, pg_temp.mat());
select public.criar_lead('Mae PRAZO',   '41 97000-0002', pg_temp.hoje() + 5,  pg_temp.mat());
select public.criar_lead('Mae DIA',     '41 97000-0003', pg_temp.hoje(),      pg_temp.mat());
select public.criar_lead('Mae PASSOU',  '41 97000-0004', pg_temp.hoje() - 1,  pg_temp.mat());
select public.criar_lead('Mae DEZ',     '41 97000-0005', pg_temp.hoje() - 10, pg_temp.mat());
select public.criar_lead('Mae ONZE',    '41 97000-0006', pg_temp.hoje() - 11, pg_temp.mat());
select public.criar_lead('Mae PEDIU',   '41 97000-0007', pg_temp.hoje() - 11, pg_temp.mat());
select public.criar_lead('Mae SEM DPP', '41 97000-0008', null,                pg_temp.mat());
select public.criar_lead('Mae GESTAO',  '41 97000-0009', pg_temp.hoje() - 3,  pg_temp.mat());
select public.criar_lead('Mae ESCOLHA', '41 97000-0010', pg_temp.hoje() - 3,  pg_temp.mat());
select public.criar_lead('Mae DO GUI',  '41 97000-0011', pg_temp.hoje() + 30, pg_temp.mat());
select public.agendar_retorno_do_lead(pg_temp.lead('Mae PEDIU'), now() + interval '2 days');

select is(pg_temp.fase('Mae LONGE'),   'venda/normal',          'T1: longe da DPP, é venda');
select is(pg_temp.fase('Mae DIA'),     'venda/urgente',         'T1: no dia da DPP ainda é do vendedor');
select is(pg_temp.fase('Mae PASSOU'),  'repescagem/repescagem', 'T1: no dia seguinte, é da repescagem');
select is(pg_temp.fase('Mae DEZ'),     'repescagem/repescagem', 'T1: no décimo dia, ainda');
select is(pg_temp.fase('Mae ONZE'),    'historico/-',           'T1: no décimo primeiro, sai da lista de todos');
select is(pg_temp.fase('Mae SEM DPP'), 'venda/-',               'T1: sem DPP não anda');
select is(pg_temp.fase('Mae PRAZO'),   'venda/urgente',         'T2: prazo vencido antes da DPP é urgente, e é venda');
select is(pg_temp.fase('Mae PEDIU'),   'repescagem/repescagem', 'T3: o retorno combinado segura o lead');
select is(
  (select dias_para_sair from public.leads_do_comercial where mae_nome = 'Mae PASSOU'), 9,
  'T1: e a repescagem sabe quantos dias faltam'
);

-- C1 — quem fecha não faz a repescagem
select is(
  (select nome from public.vendedor_do_fechamento(pg_temp.lead('Mae PASSOU'))), 'Repesca VT',
  'C1: a tela mostra antes: a venda é da repescagem'
);
select pg_temp.fechar('Mae PASSOU');
select pg_temp.sair();
select is(pg_temp.vendedor_de('MAE PASSOU'), 'Repesca VT', 'C1: o vendedor do hospital fechou, e a venda é de quem faz a repescagem');
select ok(
  (select encerrado_na_repescagem from public.leads_do_comercial where mae_nome = 'Mae PASSOU'),
  'C1: e o lead diz que fechou na repescagem'
);

-- C2 — a gestão
select pg_temp.como('Gestao VT');
select pg_temp.fechar('Mae GESTAO');
select pg_temp.fechar('Mae ESCOLHA', pg_temp.pessoa('Outro VT'));
select pg_temp.fechar('Mae DO GUI');
select pg_temp.sair();
select is(pg_temp.vendedor_de('MAE GESTAO'),  'Repesca VT',  'C2: a gestão fechando na repescagem não leva a venda');
select is(pg_temp.vendedor_de('MAE ESCOLHA'), 'Outro VT',    'C2: a escolha da gestão vale');
select is(pg_temp.vendedor_de('MAE DO GUI'),  'Hospital VT', 'C2: antes da DPP, sem escolha, é do vendedor do lead');

-- C3
select pg_temp.como('Outro VT');
select pg_temp.fechar('Mae LONGE');
select pg_temp.sair();
select is(pg_temp.vendedor_de('MAE LONGE'), 'Outro VT', 'C3: antes da DPP, quem fecha leva');

-- K1 — a venda lançada à mão num caso sem lead ligado, com a repescagem tendo falado
-- com a família; e a mesma coisa sem sinal nenhum.
insert into public.casos (mae_nome, pacote_id, maternidade_id, previsao_em)
values ('PALPITE VT', pg_temp.pacote(), pg_temp.mat(), now() - interval '2 days'),
       ('QUIETA VT',  pg_temp.pacote(), pg_temp.mat(), now() - interval '2 days');
insert into public.leads (mae_nome, telefone, dpp, maternidade_id, origem, vendedor_id, criado_por)
values ('Palpite da Silva', '+5541970000021', pg_temp.hoje() - 2, pg_temp.mat(), 'cupom', pg_temp.pessoa('Hospital VT'), pg_temp.pessoa('Gestao VT')),
       ('Quieta da Silva',  '+5541970000022', pg_temp.hoje() - 2, pg_temp.mat(), 'cupom', pg_temp.pessoa('Hospital VT'), pg_temp.pessoa('Gestao VT'));

select pg_temp.como('Repesca VT');
select public.registrar_contato_do_lead(pg_temp.lead('Palpite da Silva'), 'whatsapp', 'respondeu');
select throws_ok(
  $$ select * from public.vendas_para_conferir() $$,
  'Conferir quem vendeu é da gestão (tela Equipe).',
  'K1: a lista é só da gestão'
);
select throws_ok(
  $$ select public.conferir_vendedor_do_caso(pg_temp.caso('PALPITE VT')) $$,
  'Conferir quem vendeu é da gestão (tela Equipe).',
  'K1: e responder também'
);
select pg_temp.sair();

select pg_temp.como('Gestao VT');
select public.registrar_venda_do_caso(pg_temp.caso('PALPITE VT'), 'pacote', 1000, null, null, null, null, pg_temp.pessoa('Hospital VT'));
select public.registrar_venda_do_caso(pg_temp.caso('QUIETA VT'),  'pacote', 1000, null, null, null, null, pg_temp.pessoa('Hospital VT'));
select results_eq(
  $$ select mae_nome, vendido_por_nome, ligado, falou_com_ela from public.vendas_para_conferir()
      where maternidade = 'VTMAT' order by mae_nome $$,
  $$ values ('MAE ESCOLHA'::text, 'Outro VT'::text, true, false), ('PALPITE VT', 'Hospital VT', false, true) $$,
  'K1: entra o lead ligado que fechou depois da DPP e o palpite com contato da repescagem; a sem sinal, não'
);

-- K2
select lives_ok(
  $$ select public.conferir_vendedor_do_caso(pg_temp.caso('PALPITE VT'), pg_temp.pessoa('Repesca VT')) $$,
  'K2: passar a venda para quem faz a repescagem'
);
select lives_ok(
  $$ select public.conferir_vendedor_do_caso(pg_temp.caso('MAE ESCOLHA')) $$,
  'K2: confirmar como está'
);
select is(
  (select count(*)::int from public.vendas_para_conferir() where maternidade = 'VTMAT'), 0,
  'K2: respondidas, as duas saem da lista'
);
select throws_ok(
  $$ select public.conferir_vendedor_do_caso(pg_temp.caso('PALPITE VT')) $$,
  'Esta venda já foi conferida ou não existe mais.',
  'K2: e não se responde duas vezes'
);
select pg_temp.sair();
select is(pg_temp.vendedor_de('PALPITE VT'),  'Repesca VT', 'K2: a venda mudou de nome');
select is(pg_temp.vendedor_de('MAE ESCOLHA'), 'Outro VT',   'K2: a confirmada ficou');
select is(
  (select count(*)::int from public.eventos e join public.casos c on c.id = e.caso_id
    where c.mae_nome = 'PALPITE VT' and e.tipo = 'venda_vendedor_corrigido'), 1,
  'K2: com o de antes e o de depois no histórico'
);

-- X1
select ok(
  not has_function_privilege('authenticated', 'public.inserir_venda_do_caso(uuid, uuid, uuid, public.item_de_venda, numeric, text, public.forma_de_pagamento, integer, numeric)', 'execute'),
  'X1: o miolo do lançamento é fechado para authenticated'
);
select ok(
  not has_function_privilege('anon', 'public.vendas_para_conferir()', 'execute')
  and not has_function_privilege('anon', 'public.conferir_vendedor_do_caso(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.vendedor_do_fechamento(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.fase_de_hoje_do_lead(date, timestamptz)', 'execute'),
  'X1: o anon não alcança as novas'
);

select * from finish();
rollback;
