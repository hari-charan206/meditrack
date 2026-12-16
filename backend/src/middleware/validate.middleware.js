import { fail } from '../utils/response.helper.js';

/**
 * Small, dependency-free validator. Rules are declarative:
 *   validate({ body: { username: 'string:3:40', role_id: 'int', active: 'bool' } })
 * It returns every problem at once instead of the first, which makes forms
 * usable.
 */
const CHECKS = {
  string: (value, min = 1, max = 255) =>
    typeof value === 'string' && value.trim().length >= Number(min) && value.length <= Number(max),
  int: (value, min = -Infinity, max = Infinity) =>
    Number.isInteger(Number(value)) && Number(value) >= Number(min) && Number(value) <= Number(max),
  number: (value, min = -Infinity, max = Infinity) =>
    Number.isFinite(Number(value)) && Number(value) >= Number(min) && Number(value) <= Number(max),
  bool: (value) => typeof value === 'boolean' || value === 'true' || value === 'false',
  date: (value) => !Number.isNaN(Date.parse(value)),
  email: (value) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(value)),
  array: (value) => Array.isArray(value),
  json: (value) => value !== null && typeof value === 'object',
  uuid: (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value)),
};

export function validate(rules) {
  return (req, res, next) => {
    const errors = [];

    for (const [source, fields] of Object.entries(rules)) {
      const data = req[source] || {};
      for (const [field, rule] of Object.entries(fields)) {
        const value = data[field];
        const [type, ...rawArgs] = String(rule).split(':');
        // A trailing ':required' is a flag, not a check argument.
        const required = rawArgs[rawArgs.length - 1] === 'required';
        const args = required ? rawArgs.slice(0, -1) : rawArgs;
        const check = CHECKS[type];
        if (!check) {
          errors.push(`${field}: unknown rule ${type}`);
          continue;
        }
        const optional = value === undefined || value === null || value === '';
        if (optional && !required) continue;
        if (!check(value, ...args)) errors.push(`${field} is invalid (${rule})`);
      }
    }

    if (errors.length > 0) return fail(res, 400, 'Validation failed', errors);
    return next();
  };
}

export function requireFields(source, fields) {
  return (req, res, next) => {
    const missing = fields.filter((field) => {
      const value = req[source]?.[field];
      return value === undefined || value === null || value === '';
    });
    if (missing.length > 0) return fail(res, 400, 'Missing required fields', missing);
    return next();
  };
}
