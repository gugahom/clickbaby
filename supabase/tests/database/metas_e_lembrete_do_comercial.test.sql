-- pgTAP: o lembrete de 10 dias, as metas em R$ e o desempenho do período
-- (migration 20261201200637).
--
--   R1 — o lembrete nasce 10 dias depois do último toque; vence quando passa.
--   R2 — registrar contato empurra o lembrete; retorno marcado, repescagem e lead encerrado não têm lembrete.
--   M1 — a meta é da gestão; o vendedor não define; quem não vende não recebe meta.
--   M2 — a meta vale da segunda-feira; linha nova a cada mudança; o valor não vai para eventos.
--   D1 — o desempenho soma o vendido e os contatos por pessoa e dia; quem não tem a tela não lê.
--   X1 — o anon não alcança as RPCs, e ninguém escreve meta direto na tabela.

begin;
select plan(20);

insert into auth.users (id, email, aud, role, created_at, updated_at)
values
  (gen_random_uuid(), 'gestao.mt@clickbaby.test',    'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'comercial.mt@clickbaby.test', 'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'foto.mt@clickbaby.test',      'authenticated', 'authenticated', now(), now());

insert into public.pessoas (nome, auth_user_id, papel_sistema, ativo)
select v.nome, u.id, v.papel::public.papel_sistema, true
from (values ('Gestao MT',    'gestao.mt@clickbaby.test',    'gestao'),
             ('Comercial MT', 'comercial.mt@clickbaby.test', 'comercial'),
             ('Foto MT',      'foto.mt@clickbaby.test',      'operador')) as v(nome, email, papel)
join auth.users u on u.email = v.email;

create function pg_temp.pessoa(p_nome text) returns uuid language sql as $$
  select id from public.pessoas where nome = p_nome;
$$;
create function pg_temp.lead(p_mae text) returns uuid language sql as $$
  select id from public.leads where mae_nome = p_mae;
$$;
create function pg_temp.hoje() returns date language sql as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;
grant execute on function pg_temp.pessoa(text) to authenticated, anon;
grant execute on function pg_temp.lead(text) to authenticated, anon;
grant execute on function pg_temp.hoje() to authenticated, anon;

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

-- Os leads: DPP longe (fase de venda), um com retorno, um na repescagem, um encerrado.
select pg_temp.como('comercial.mt@clickbaby.test');
select public.criar_lead('Mae RECENTE',  '41 99888-0001', pg_temp.hoje() + 90);
select public.criar_lead('Mae ANTIGA',   '41 99888-0002', pg_temp.hoje() + 90);
select public.criar_lead('Mae RETORNO',  '41 99888-0003', pg_temp.hoje() + 90);
select public.criar_lead('Mae REPESCA',  '41 99888-0004', pg_temp.hoje() + 3);
select public.criar_lead('Mae PERDIDA',  '41 99888-0005', pg_temp.hoje() + 90);
select public.agendar_retorno_do_lead(pg_temp.lead('Mae RETORNO'), now() + interval '2 days');
select public.marcar_lead_perdido(pg_temp.lead('Mae PERDIDA'), 'nao_quis');
select pg_temp.sair();

-- A Mae ANTIGA entrou há 12 dias e ninguém falou com ela.
update public.leads set created_at = now() - interval '12 days' where id = pg_temp.lead('Mae ANTIGA');

-- R1
select is(
  (select proximo_lembrete_em from public.leads_do_comercial where id = pg_temp.lead('Mae RECENTE')),
  pg_temp.hoje() + 10,
  'R1: o lead novo é lembrado daqui a 10 dias'
);
select is(
  (select lembrete_vencido from public.leads_do_comercial where id = pg_temp.lead('Mae RECENTE')),
  false,
  'R1: e ainda não venceu'
);
select is(
  (select lembrete_vencido from public.leads_do_comercial where id = pg_temp.lead('Mae ANTIGA')),
  true,
  'R1: 12 dias sem toque — o lembrete venceu'
);

-- R2
select pg_temp.como('comercial.mt@clickbaby.test');
select public.registrar_contato_do_lead(pg_temp.lead('Mae ANTIGA'), 'whatsapp', 'sem_resposta');
select pg_temp.sair();

select ok(
  (select proximo_lembrete_em = pg_temp.hoje() + 10 and not lembrete_vencido
   from public.leads_do_comercial where id = pg_temp.lead('Mae ANTIGA')),
  'R2: o contato registrado empurra o lembrete 10 dias'
);
select is(
  (select proximo_lembrete_em from public.leads_do_comercial where id = pg_temp.lead('Mae RETORNO')),
  null,
  'R2: com retorno marcado, quem manda é o retorno'
);
select is(
  (select proximo_lembrete_em from public.leads_do_comercial where id = pg_temp.lead('Mae REPESCA')),
  null,
  'R2: na repescagem não há lembrete de venda'
);
select is(
  (select coalesce(proximo_lembrete_em::text, '-') || '/' || lembrete_vencido::text
   from public.leads_do_comercial where id = pg_temp.lead('Mae PERDIDA')),
  '-/false',
  'R2: lead encerrado não tem lembrete'
);

-- M1
select pg_temp.como('comercial.mt@clickbaby.test');
select throws_ok(
  $$ select public.definir_meta_de_venda(pg_temp.pessoa('Comercial MT'), 5000) $$,
  'A meta é definida pela gestão: precisa das telas Comercial e Equipe.',
  'M1: o vendedor não define meta'
);
select pg_temp.sair();

select pg_temp.como('gestao.mt@clickbaby.test');
select throws_ok(
  $$ select public.definir_meta_de_venda(pg_temp.pessoa('Foto MT'), 5000) $$,
  'Essa pessoa não vende: precisa estar ativa e ter a tela Comercial.',
  'M1: quem não tem a tela Comercial não recebe meta'
);
select throws_ok(
  $$ select public.definir_meta_de_venda(pg_temp.pessoa('Comercial MT'), -1) $$,
  'A meta é um valor em R$, zero ou mais.',
  'M1: meta negativa é recusada'
);
select lives_ok(
  $$ select public.definir_meta_de_venda(pg_temp.pessoa('Comercial MT'), 5000) $$,
  'M1: a gestão define a meta do vendedor'
);
select lives_ok(
  $$ select public.definir_meta_de_venda(null, 20000) $$,
  'M1: e a do time'
);
select public.definir_meta_de_venda(pg_temp.pessoa('Comercial MT'), 6000);
select pg_temp.sair();

-- M2
select is(
  (select count(*)::int from public.metas_de_venda where pessoa_id = pg_temp.pessoa('Comercial MT')),
  2,
  'M2: mudar a meta é linha nova'
);
select is(
  (select distinct extract(isodow from vale_desde)::int from public.metas_de_venda),
  1,
  'M2: a meta vale da segunda-feira'
);
select ok(
  (select bool_and(not (payload::text ~ '(5000|6000|20000)')) from public.eventos where tipo = 'meta_de_venda_definida'),
  'M2: o valor da meta não vai para eventos'
);

-- D1
insert into public.casos (mae_nome, pacote_id, maternidade_id, previsao_em)
values ('Mae CASO MT', (select id from public.pacotes where slug = 'standard'),
        (select id from public.maternidades limit 1), now() + interval '30 days');
insert into public.vendas_do_caso (caso_id, item, valor, registrado_por)
select c.id, v.item::public.item_de_venda, v.valor, pg_temp.pessoa('Comercial MT')
from public.casos c, (values ('pacote', 1490.00), ('reels', 300.00)) as v(item, valor)
where c.mae_nome = 'Mae CASO MT';

select pg_temp.como('comercial.mt@clickbaby.test');
select is(
  (select vendido::text || '/' || casos_vendidos || '/' || contatos
   from public.desempenho_do_comercial(pg_temp.hoje() - 6, pg_temp.hoje())
   where pessoa_id = pg_temp.pessoa('Comercial MT') and dia = pg_temp.hoje()),
  '1790.00/1/1',
  'D1: o dia do vendedor soma o vendido, os casos e os contatos'
);
select throws_ok(
  $$ select * from public.desempenho_do_comercial(pg_temp.hoje(), pg_temp.hoje() - 1) $$,
  'Período inválido.',
  'D1: período ao contrário é recusado'
);
select pg_temp.sair();

select pg_temp.como('foto.mt@clickbaby.test');
select throws_ok(
  $$ select * from public.desempenho_do_comercial(pg_temp.hoje() - 6, pg_temp.hoje()) $$,
  'Só quem tem a tela Comercial mexe nos leads.',
  'D1: quem não tem a tela Comercial não lê o desempenho'
);
select pg_temp.sair();

-- X1
select ok(
  not has_function_privilege('anon', 'public.definir_meta_de_venda(uuid, numeric)', 'execute')
  and not has_function_privilege('anon', 'public.desempenho_do_comercial(date, date)', 'execute'),
  'X1: o anon não alcança as RPCs'
);
select ok(
  not has_table_privilege('authenticated', 'public.metas_de_venda', 'insert')
  and not has_table_privilege('authenticated', 'public.metas_de_venda', 'update')
  and not has_table_privilege('authenticated', 'public.metas_de_venda', 'delete'),
  'X1: ninguém escreve meta direto na tabela'
);

select * from finish();
rollback;
