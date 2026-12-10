-- pgTAP: o link da autorização da maternidade (migration 20261210142857).
--
--   A1 — a HNSG pede autorização; as outras não.
--   A2 — o atendimento grava, troca e tira; o link não vai para eventos.
--   A3 — a fotógrafa não escreve nem lê; link sem http é recusado.
--   A4 — ninguém escreve direto na tabela; o anon não alcança a RPC.

begin;
select plan(12);

insert into auth.users (id, email, aud, role, created_at, updated_at)
values
  (gen_random_uuid(), 'atend.aut@clickbaby.test', 'authenticated', 'authenticated', now(), now()),
  (gen_random_uuid(), 'foto.aut@clickbaby.test',  'authenticated', 'authenticated', now(), now());

insert into public.pessoas (nome, auth_user_id, papel_sistema, ativo)
select v.nome, u.id, v.papel::public.papel_sistema, true
from (values ('Atend AUT', 'atend.aut@clickbaby.test', 'atendimento'),
             ('Foto AUT',  'foto.aut@clickbaby.test',  'operador')) as v(nome, email, papel)
join auth.users u on u.email = v.email;

insert into public.casos (mae_nome, pacote_id, maternidade_id, previsao_em)
values ('Mae AUT', (select id from public.pacotes where slug = 'standard'),
        (select id from public.maternidades where sigla = 'HNSG'), now() + interval '30 days');

create function pg_temp.caso() returns uuid language sql as $$
  select id from public.casos where mae_nome = 'Mae AUT';
$$;
grant execute on function pg_temp.caso() to authenticated, anon;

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

-- A1
select is(
  (select array_agg(sigla order by sigla) from public.maternidades where pede_autorizacao),
  array['HNSG']::text[],
  'A1: só a HNSG pede a autorização da maternidade'
);

-- A2
select pg_temp.como('atend.aut@clickbaby.test');
select lives_ok(
  $$ select public.definir_autorizacao_da_maternidade(pg_temp.caso(), '  https://exemplo.test/autorizacao-1  ') $$,
  'A2: o atendimento informa a autorização'
);
select is(
  (select url from public.autorizacoes_da_maternidade where caso_id = pg_temp.caso()),
  'https://exemplo.test/autorizacao-1',
  'A2: o link é gravado sem os espaços das pontas'
);
select public.definir_autorizacao_da_maternidade(pg_temp.caso(), 'https://exemplo.test/autorizacao-2');
select public.definir_autorizacao_da_maternidade(pg_temp.caso(), 'https://exemplo.test/autorizacao-2');
select is(
  (select url from public.autorizacoes_da_maternidade where caso_id = pg_temp.caso()),
  'https://exemplo.test/autorizacao-2',
  'A2: trocar o link troca'
);
select throws_ok(
  $$ select public.definir_autorizacao_da_maternidade(pg_temp.caso(), 'exemplo.test/sem-protocolo') $$,
  'O link da autorização precisa começar com http:// ou https:// e não ter espaço.',
  'A3: link sem http é recusado'
);
select pg_temp.sair();

select is(
  (select count(*)::int from public.eventos where caso_id = pg_temp.caso() and tipo = 'autorizacao_maternidade_definida'),
  2,
  'A2: um evento por mudança — repetir o mesmo link não grava'
);
select ok(
  (select bool_and(payload::text !~ 'exemplo\.test') from public.eventos where caso_id = pg_temp.caso()),
  'A2: o link não vai para eventos'
);

select pg_temp.como('atend.aut@clickbaby.test');
select public.definir_autorizacao_da_maternidade(pg_temp.caso(), '   ');
select pg_temp.sair();
select is(
  (select count(*)::int from public.autorizacoes_da_maternidade where caso_id = pg_temp.caso()),
  0,
  'A2: em branco tira a autorização'
);

-- A3
select pg_temp.como('atend.aut@clickbaby.test');
select public.definir_autorizacao_da_maternidade(pg_temp.caso(), 'https://exemplo.test/autorizacao-3');
select pg_temp.sair();

select pg_temp.como('foto.aut@clickbaby.test');
select throws_ok(
  $$ select public.definir_autorizacao_da_maternidade(pg_temp.caso(), 'https://exemplo.test/outra') $$,
  'Quem informa a autorização da maternidade é o atendimento, a gestão ou quem tem a tela Comercial.',
  'A3: a fotógrafa não informa a autorização'
);
select is(
  (select count(*)::int from public.autorizacoes_da_maternidade),
  0,
  'A3: e não lê o link'
);
select pg_temp.sair();

-- A4
select ok(
  not has_table_privilege('authenticated', 'public.autorizacoes_da_maternidade', 'insert')
  and not has_table_privilege('authenticated', 'public.autorizacoes_da_maternidade', 'update')
  and not has_table_privilege('authenticated', 'public.autorizacoes_da_maternidade', 'delete'),
  'A4: ninguém escreve direto na tabela'
);
select ok(
  not has_function_privilege('anon', 'public.definir_autorizacao_da_maternidade(uuid, text)', 'execute'),
  'A4: o anon não alcança a RPC'
);

select * from finish();
rollback;
