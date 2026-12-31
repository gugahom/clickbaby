-- =============================================================================
-- O VENDEDOR PODE TUDO O QUE O COMERCIAL PODE (31/12/2026, pedido da gestão)
-- =============================================================================
--
-- Em 30/12/2026 (20261230200002) a função Vendedor nasceu SÓ com a parte da
-- venda: a tela Comercial e mais nada, fora de `eh_adm()`. Na prática, trocar
-- alguém para Vendedor tirava dela o Quadro, os Concluídos e o Calendário. O
-- pedido, com as palavras da gestão: "eu preciso que o vendedor seja
-- praticamente um clone do comercial" — a função existe para dizer QUEM VENDE
-- (as listas do CRM, as metas, o ranking), e não para tirar acesso.
--
-- Duas funções, e só elas: as telas de fábrica ficam iguais às do comercial, e
-- `eh_adm()` passa a incluir o vendedor — cancelar caso, confirmar entrega e
-- editar cadastro, como o comercial sempre pôde.
--
-- Quem tem as telas escolhidas à mão pela gestão fica como está.
-- =============================================================================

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
    when 'vendedor' then array['quadro', 'concluidos', 'calendario', 'comercial']::public.tela[]
    else array['quadro', 'concluidos', 'calendario']::public.tela[]
  end
$$;

-- Espelho em `PAPEIS_ADM` (src/features/quadro/lib/acoes.ts) — muda nos dois.
create or replace function public.eh_adm()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.pessoas p
    where p.auth_user_id = auth.uid()
      and p.ativo
      and p.papel_sistema in ('comercial', 'vendedor', 'coordenacao', 'financeiro', 'gestao')
  );
$$;
