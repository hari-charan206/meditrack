-- 450_fn_invoice_number.sql
-- Gap-free invoice numbers per branch and Indian fiscal year (April to March).
--
-- Blueprint fix: a SEQUENCE cannot produce gap-free numbers. Sequences are
-- non-transactional: nextval() is not rolled back, so every failed bill leaves a
-- hole. The counter row below is locked FOR UPDATE inside the sale transaction,
-- so numbers are handed out in commit order and a rollback returns the number.
--
-- examples:  INV/MTR-01/2026/000001

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION sales.fn_fiscal_year(p_date date DEFAULT CURRENT_DATE)
RETURNS integer
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE WHEN extract(month FROM p_date) >= 4
                THEN extract(year FROM p_date)::integer
                ELSE extract(year FROM p_date)::integer - 1
           END;
$$;

CREATE OR REPLACE FUNCTION sales.fn_invoice_number(
    p_branch_id bigint,
    p_date      date DEFAULT CURRENT_DATE
) RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
    v_fy     integer := sales.fn_fiscal_year(p_date);
    v_seq    integer;
    v_code   text;
    v_number text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM inventory.branches b WHERE b.branch_id = p_branch_id) THEN
        RAISE EXCEPTION 'Unknown branch %', p_branch_id USING ERRCODE = '23503';
    END IF;

    -- Row lock serialises concurrent billing; the upsert creates the counter on
    -- the first bill of a fiscal year.
    INSERT INTO sales.invoice_counters AS c (branch_id, fiscal_year, last_no)
    VALUES (p_branch_id, v_fy, 1)
    ON CONFLICT (branch_id, fiscal_year)
    DO UPDATE SET last_no = c.last_no + 1
    RETURNING c.last_no INTO v_seq;

    SELECT b.code INTO v_code FROM inventory.branches b WHERE b.branch_id = p_branch_id;

    v_number := format('INV/%s/%s/%s', v_code, v_fy, lpad(v_seq::text, 6, '0'));

    -- Global uniqueness guard, because a partitioned table cannot carry a plain
    -- UNIQUE(invoice_no) across partitions.
    INSERT INTO sales.invoice_registry (invoice_no, branch_id, fiscal_year, seq_no)
    VALUES (v_number, p_branch_id, v_fy, v_seq);

    RETURN v_number;
END $$;

COMMENT ON FUNCTION sales.fn_invoice_number(bigint, date) IS
    'Gap-free invoice number from a locked counter row; rolls back with the sale.';
