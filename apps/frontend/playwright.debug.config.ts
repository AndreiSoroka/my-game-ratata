import { defineConfig, devices } from '@playwright/test'

const host = process.env.RATATA_DEBUG_TEST_HOST ?? '127.0.0.1'

export default defineConfig({
    testDir: './e2e',
    testMatch: '**/debug-world*.spec.ts',
    timeout: 120_000,
    workers: 1,
    outputDir: 'test-results/debug-world',
    use: {
        ...devices['Desktop Chrome'],
        baseURL: `http://${host}:4173`,
        headless: true,
    },
    webServer: {
        command: 'bun run --cwd ../.. debug:start',
        url: 'http://127.0.0.1:4173',
        reuseExistingServer: false,
    },
})
