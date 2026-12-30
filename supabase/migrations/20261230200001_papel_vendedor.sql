-- =============================================================================
-- O PAPEL VENDEDOR (30/12/2026, pedido do gestor) — só o valor do enum
-- =============================================================================
--
-- Sozinho numa migration porque o Postgres não deixa USAR um valor de enum na
-- mesma transação que o cria. O que ele pode fazer, e por quê, está na
-- 20261230200002.
-- =============================================================================

alter type public.papel_sistema add value if not exists 'vendedor' after 'comercial';
