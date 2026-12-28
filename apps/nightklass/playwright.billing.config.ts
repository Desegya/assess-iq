import { defineConfig } from '@playwright/test'
import base from './playwright.lessons.config'

export default defineConfig({ ...base, testMatch: ['billing.spec.ts', 'refer.spec.ts', 'emails.spec.ts'] })
