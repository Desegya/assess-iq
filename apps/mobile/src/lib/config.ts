/** Set EXPO_PUBLIC_API_URL to use a local server while developing. */
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? 'https://assessiq-api-production.up.railway.app/api/v1'
export const SITE_URL = 'https://nightklass.com'
/** Must match PRIVACY_NOTICE_VERSION in the API's register-student.dto.ts. */
export const PRIVACY_NOTICE_VERSION = '2026-10-23'
