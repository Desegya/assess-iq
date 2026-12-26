/** Set EXPO_PUBLIC_API_URL to use a local server while developing. */
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? 'https://assessiq-api-production.up.railway.app/api/v1'
/** From Google Cloud. Blank turns Google sign-in off. The app's build settings are in eas.json. */
export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? ''
export const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? ''
/**
 * Extras bought on the website stay out of the app until the app sells them itself, which Apple
 * requires. Turn on together with in-app purchases.
 */
export const PREMIUM_EXTRAS = false
export const SITE_URL = 'https://nightklass.com'
/** Must match PRIVACY_NOTICE_VERSION in the API's register-student.dto.ts. */
export const PRIVACY_NOTICE_VERSION = '2026-10-23'
/** The app's number in App Store Connect (App Information, "Apple ID"). Blank until it is created. */
const APP_STORE_ID = ''
/** Where to update the app, best first. */
export const STORE_LINKS = {
  android: [
    'market://details?id=com.nightklass.app',
    'https://play.google.com/store/apps/details?id=com.nightklass.app',
  ],
  ios: APP_STORE_ID ? [`https://apps.apple.com/app/id${APP_STORE_ID}`] : [],
}
