import { defineConfig } from '@playwright/test'
import base from './playwright.lessons.config'

// Deliberately outside the default *.spec.ts suite: these reproduce known defects.
export default defineConfig({ ...base, testMatch: 'billing-audit.audit.ts' })
