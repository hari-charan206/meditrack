import { query } from '../config/db.config.js';

export async function check({ customerId, medicineIds }) {
  const { rows } = await query('SELECT sales.fn_check_interactions($1, $2::bigint[]) AS result', [
    customerId || null,
    medicineIds,
  ]);
  return rows[0].result;
}

export async function listRules({ limit = 100 }) {
  const { rows } = await query(
    `SELECT di.interaction_id, ma.name AS medicine_a, mb.name AS medicine_b, di.severity,
            di.description, di.management
       FROM sales.drug_interactions di
       JOIN inventory.medicines ma ON ma.medicine_id = di.medicine_a
       JOIN inventory.medicines mb ON mb.medicine_id = di.medicine_b
      ORDER BY di.severity DESC, ma.name
      LIMIT $1`,
    [limit],
  );
  return rows;
}

export async function createRule({ medicineA, medicineB, severity, description, management, actor }) {
  const a = Math.min(medicineA, medicineB);
  const b = Math.max(medicineA, medicineB);
  const { rows } = await query(
    `INSERT INTO sales.drug_interactions (medicine_a, medicine_b, severity, description, management)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (medicine_a, medicine_b)
     DO UPDATE SET severity = EXCLUDED.severity, description = EXCLUDED.description,
                   management = EXCLUDED.management
     RETURNING interaction_id`,
    [a, b, severity, description, management || null],
  );
  return { ...rows[0], createdBy: actor };
}

export async function substitutes(medicineId) {
  const { rows } = await query(
    `SELECT m.medicine_id, m.sku, m.name, m.strength, m.schedule,
            coalesce((SELECT sum(b.qty_on_hand) FROM inventory.batches b
                       WHERE b.medicine_id = m.medicine_id AND b.status = 'active'
                         AND b.expiry_date >= CURRENT_DATE), 0) AS available,
            coalesce((SELECT max(b.mrp) FROM inventory.batches b
                       WHERE b.medicine_id = m.medicine_id AND b.status = 'active'), 0) AS mrp
       FROM inventory.medicines m
      WHERE m.is_active
        AND m.generic_id = (SELECT generic_id FROM inventory.medicines WHERE medicine_id = $1)
        AND m.medicine_id <> $1
      ORDER BY m.name`,
    [medicineId],
  );
  return rows;
}

export async function allergies(customerId) {
  const { rows } = await query(
    `SELECT pa.allergy_id, pa.reaction, pa.severity, pa.recorded_at,
            coalesce(m.name, g.name) AS allergen
       FROM sales.patient_allergies pa
       LEFT JOIN inventory.medicines m ON m.medicine_id = pa.medicine_id
       LEFT JOIN inventory.generic_names g ON g.generic_id = pa.generic_id
      WHERE pa.customer_id = $1
      ORDER BY pa.recorded_at DESC`,
    [customerId],
  );
  return rows;
}

export async function addAllergy({ customerId, medicineId, genericId, reaction, severity, actor }) {
  if (!medicineId && !genericId) {
    throw Object.assign(new Error('Choose a medicine or a molecule'), { status: 400 });
  }
  const { rows } = await query(
    `INSERT INTO sales.patient_allergies (customer_id, medicine_id, generic_id, reaction, severity, recorded_by)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING allergy_id`,
    [customerId, medicineId || null, genericId || null, reaction, severity || 'moderate', actor],
  );
  return rows[0];
}
