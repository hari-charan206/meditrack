import * as authService from '../services/auth.service.js';
import { asyncHandler } from '../middleware/error.middleware.js';
import { ok } from '../utils/response.helper.js';
import { env } from '../config/env.config.js';

const COOKIE = 'mt_refresh';

function setRefreshCookie(res, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProduction,
    path: '/api/auth',
    maxAge: env.jwt.refreshDays * 24 * 60 * 60 * 1000,
  });
}

export const login = asyncHandler(async (req, res) => {
  const result = await authService.login({
    username: req.body.username,
    password: req.body.password,
    ip: req.ip,
    userAgent: req.headers['user-agent'],
  });
  setRefreshCookie(res, result.refreshToken);
  return ok(res, { accessToken: result.accessToken, expiresIn: result.expiresIn, user: result.user });
});

export const refresh = asyncHandler(async (req, res) => {
  const result = await authService.refreshSession({
    refreshToken: req.cookies?.[COOKIE] || req.body.refreshToken,
    ip: req.ip,
    userAgent: req.headers['user-agent'],
  });
  setRefreshCookie(res, result.refreshToken);
  return ok(res, { accessToken: result.accessToken, expiresIn: result.expiresIn });
});

export const logout = asyncHandler(async (req, res) => {
  await authService.logout({
    refreshToken: req.cookies?.[COOKIE],
    userId: req.user?.userId,
  });
  res.clearCookie(COOKIE, { path: '/api/auth' });
  return ok(res, { signedOut: true });
});

export const me = asyncHandler(async (req, res) => ok(res, await authService.me(req.user.userId)));

export const changePassword = asyncHandler(async (req, res) =>
  ok(
    res,
    await authService.changePassword({
      userId: req.user.userId,
      currentPassword: req.body.currentPassword,
      newPassword: req.body.newPassword,
      requestId: req.id,
    }),
  ),
);

export const forgotPassword = asyncHandler(async (req, res) =>
  ok(res, await authService.forgotPasswordRequest({ username: req.body.username, ip: req.ip })),
);
