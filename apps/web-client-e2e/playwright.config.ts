import { defineConfig, devices } from '@playwright/test'
import { WEB_CLIENT_URL } from './src/support/system.ts'

/**
 * The end-to-end tests: user journeys, in a browser, through every host, as `mise
 * start` runs them. They use the system that `mise start` is running, or else start
 * the AppHost themselves, and stop it once they're done.
 */
export default defineConfig({
  testDir: 'src',
  forbidOnly: process.env['CI'] === 'true',
  // Each journey goes through every host, so a slow one takes longer than a unit test.
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL: WEB_CLIENT_URL,
    // The hosts serve HTTPS with the .NET development certificate, which isn't
    // trusted on Linux, such as on CI's runners.
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // `nx e2e-test` builds the AppHost first, and so every host it runs.
    command: 'dotnet run --no-build --project ../app-host',
    // The web client waits for every host that it needs, so once it's healthy, so are
    // they. At its `http` endpoint, since the certificate may not be trusted.
    url: 'http://localhost:5200/health',
    reuseExistingServer: true,
    // Long enough for a cold start of every host on a CI runner.
    timeout: 180_000,
    // So that the AppHost stops its containers, rather than leaving them running.
    gracefulShutdown: { signal: 'SIGINT', timeout: 30_000 },
  },
})
