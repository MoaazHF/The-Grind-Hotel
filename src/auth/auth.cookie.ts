import { CookieOptions } from 'express';

export const AUTH_COOKIE = 'token';
export const SESSION_SECONDS = 24 * 60 * 60;

export const authCookieOptions = (): CookieOptions => ({
  httpOnly: true, // JavaScript on the page cannot read it
  sameSite: 'lax', // other sites cannot send it with a POST
  secure: process.env.NODE_ENV === 'production',
  path: '/',
});

export const readAuthCookie = (header?: string): string | undefined =>
  header?.match(new RegExp(`(?:^|;\\s*)${AUTH_COOKIE}=([^;]+)`))?.[1];
