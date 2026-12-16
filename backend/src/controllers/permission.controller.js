import * as permissionService from '../services/permission.service.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok } from '../utils/response.helper.js';
import { requireReauth } from '../utils/reauth.js';

export const catalogue = asyncHandler(async (req, res) => ok(res, await permissionService.permissionCatalogue()));

export const effective = asyncHandler(async (req, res) =>
  ok(res, await permissionService.effectivePermissions(req.params.userId)),
);

export const overrides = asyncHandler(async (req, res) =>
  ok(res, await permissionService.overrideList(req.params.userId)),
);

export const grant = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  const result = await permissionService.grant({
    context: req.context,
    targetUserId: req.params.userId,
    resource: req.body.resource,
    action: req.body.action,
    effect: req.body.effect || 'grant',
    reason: req.body.reason,
    endsAt: req.body.ends_at || null,
    reauth: true,
  });
  return ok(res, result);
});

export const revoke = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  const result = await permissionService.revoke({
    context: req.context,
    targetUserId: req.params.userId,
    permissionId: req.body.permission_id || null,
    overrideId: req.body.override_id || null,
    reason: req.body.reason,
    reauth: true,
  });
  return ok(res, result);
});

export const revokeAll = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  const result = await permissionService.revokeAll({
    context: req.context,
    targetUserId: req.params.userId,
    reason: req.body.reason,
    reauth: true,
  });
  return ok(res, result);
});

export const setLimit = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  const result = await permissionService.setLimit({
    userId: req.params.userId,
    limitKey: req.body.limit_key,
    maxValue: Number(req.body.max_value),
    mode: req.body.mode || 'block',
    actor: req.user.userId,
  });
  return ok(res, result);
});

export const setFieldVisibility = asyncHandler(async (req, res) => {
  await requireReauth(req.user.userId, req.body.adminPassword);
  const result = await permissionService.setFieldVisibility({
    roleId: req.body.role_id ? Number(req.body.role_id) : null,
    userId: req.body.user_id || null,
    fieldKey: req.body.field_key,
    mode: req.body.mode,
    actor: req.user.userId,
  });
  return ok(res, result);
});
