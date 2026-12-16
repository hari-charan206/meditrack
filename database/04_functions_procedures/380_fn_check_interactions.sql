-- 380_fn_check_interactions.sql
-- Patient-safety check for a bill or prescription:
--   * medicine pairs that interact
--   * molecule-level pairs (catches two brands of the same interaction)
--   * recorded patient allergies, matched by molecule as well as brand
--   * condition advice for the medicines involved (advisory, not enforced)
-- Only 'contraindicated' interactions or a recorded major allergy block the sale.

\set ON_ERROR_STOP on

CREATE OR REPLACE FUNCTION sales.fn_check_interactions(
    p_customer_id  bigint,
    p_medicine_ids bigint[]
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_warnings      jsonb := '[]'::jsonb;
    v_allergy       jsonb := '[]'::jsonb;
    v_reference     jsonb := '[]'::jsonb;
    v_blocked       boolean := false;
    v_reason        text := NULL;
    v_has_allergy   boolean := false;
BEGIN
    IF p_medicine_ids IS NULL OR array_length(p_medicine_ids, 1) IS NULL THEN
        RETURN jsonb_build_object('blocked', false, 'warnings', '[]'::jsonb, 'reference', '[]'::jsonb);
    END IF;

    -- 1. Brand-level pairs.
    WITH pairs AS (
        SELECT di.severity, di.description, di.management,
               ma.name AS name_a, mb.name AS name_b
        FROM sales.drug_interactions di
        JOIN inventory.medicines ma ON ma.medicine_id = di.medicine_a
        JOIN inventory.medicines mb ON mb.medicine_id = di.medicine_b
        WHERE di.medicine_a = ANY (p_medicine_ids)
          AND di.medicine_b = ANY (p_medicine_ids)
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object(
               'type', 'interaction', 'severity', severity,
               'message', format('%s + %s: %s', name_a, name_b, description),
               'management', management)), '[]'::jsonb),
           coalesce(bool_or(severity = 'contraindicated'), false),
           max(description) FILTER (WHERE severity = 'contraindicated')
    INTO v_warnings, v_blocked, v_reason
    FROM pairs;

    -- 2. Molecule-level pairs.
    WITH g AS (
        SELECT DISTINCT m.generic_id
        FROM inventory.medicines m
        WHERE m.medicine_id = ANY (p_medicine_ids) AND m.generic_id IS NOT NULL
    ),
    gpairs AS (
        SELECT gi.severity, gi.description, ga.name AS name_a, gb.name AS name_b
        FROM sales.generic_interactions gi
        JOIN inventory.generic_names ga ON ga.generic_id = gi.generic_a
        JOIN inventory.generic_names gb ON gb.generic_id = gi.generic_b
        WHERE gi.generic_a IN (SELECT generic_id FROM g)
          AND gi.generic_b IN (SELECT generic_id FROM g)
    )
    SELECT v_warnings || coalesce(jsonb_agg(jsonb_build_object(
               'type', 'generic_interaction', 'severity', severity,
               'message', format('%s + %s: %s', name_a, name_b, description))), '[]'::jsonb),
           coalesce(bool_or(severity = 'contraindicated'), false)
    INTO v_warnings, v_blocked
    FROM gpairs;

    -- 3. Patient allergies.
    IF p_customer_id IS NOT NULL THEN
        WITH allergies AS (
            SELECT pa.severity, pa.reaction,
                   coalesce(m.name, gn.name) AS item_name
            FROM sales.patient_allergies pa
            LEFT JOIN inventory.medicines m ON m.medicine_id = pa.medicine_id
            LEFT JOIN inventory.generic_names gn ON gn.generic_id = pa.generic_id
            WHERE pa.customer_id = p_customer_id
              AND (
                    pa.medicine_id = ANY (p_medicine_ids)
                 OR pa.generic_id IN (
                        SELECT m2.generic_id FROM inventory.medicines m2
                        WHERE m2.medicine_id = ANY (p_medicine_ids))
              )
        )
        SELECT coalesce(jsonb_agg(jsonb_build_object(
                   'type', 'allergy', 'severity', severity,
                   'message', format('Allergy to %s: %s', item_name, reaction))), '[]'::jsonb),
               coalesce(bool_or(severity IN ('major', 'contraindicated')), false)
        INTO v_allergy, v_has_allergy
        FROM allergies;

        v_warnings := v_warnings || v_allergy;

        IF v_has_allergy THEN
            v_blocked := true;
            v_reason := coalesce(v_reason, 'The patient has a recorded allergy to a medicine on this bill');
        END IF;
    END IF;

    -- 4. Condition advice (shown to the pharmacist, never auto-blocking, because
    --    the system does not hold a structured patient condition record).
    SELECT coalesce(jsonb_agg(jsonb_build_object(
               'type', 'contraindication', 'severity', c.severity,
               'message', format('%s: %s', m.name, c.description))), '[]'::jsonb)
    INTO v_reference
    FROM sales.contraindications c
    JOIN inventory.medicines m ON m.medicine_id = c.medicine_id
    WHERE c.medicine_id = ANY (p_medicine_ids);

    RETURN jsonb_build_object(
        'blocked', v_blocked,
        'blocked_reason', v_reason,
        'warnings', v_warnings,
        'reference', v_reference
    );
END $$;
