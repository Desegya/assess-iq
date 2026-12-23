import { defineConfig } from '@playwright/test'
import base from './playwright.lessons.config'
const server = [base.webServer].flat()[0]!
export default defineConfig({
  ...base,
  testMatch: 'social.spec.ts',
  webServer: {
    ...server,
    env: {
      ...server.env,
      NEXT_PUBLIC_GOOGLE_CLIENT_ID: 'web.google.test',
      NEXT_PUBLIC_APPLE_CLIENT_ID: 'com.nightklass.app.web',
    },
  },
})
