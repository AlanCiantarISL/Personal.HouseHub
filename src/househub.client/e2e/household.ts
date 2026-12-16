import { test as base, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { randomInt } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

export { expect }

type TestHousehold = { origin: string; pin: string }

// A fresh, loopback-only ASP.NET process for each scenario. Never use a developer's
// user-secrets, launch profile, .env, local settings, camera or household database.
export const test = base.extend<{ household: TestHousehold }>({
  household: async ({ page }, use) => {
    const temp = realpathSync(tmpdir())
    const root = mkdtempSync(join(temp, 'househub-everyday-'))
    const pin = String(randomInt(100000, 1000000))
    const server = spawn('dotnet', [resolve('../HouseHub.Api/bin/Release/net10.0/HouseHub.Api.dll')], {
      cwd: root,
      windowsHide: true,
      env: {
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        HOME: root, USERPROFILE: root, TEMP: root, TMP: root,
        DOTNET_ENVIRONMENT: 'Testing',
        ASPNETCORE_ENVIRONMENT: 'Testing',
        ASPNETCORE_URLS: 'http://127.0.0.1:0',
        ASPNETCORE_WEBROOT: resolve('dist'),
        ConnectionStrings__HouseHub: 'Data Source=' + join(root, 'test.db'),
        ParentMode__Pin: pin,
        Logging__LogLevel__Default: 'Warning',
        'Logging__LogLevel__Microsoft.Hosting.Lifetime': 'Information',
      },
    })
    const exited = once(server, 'exit')
    try {
      const origin = await new Promise<string>((resolveOrigin, reject) => {
        let log = ''
        server.stdout.on('data', (data) => {
          log = (log + data.toString()).slice(-4000)
          const match = log.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/)
          if (match) resolveOrigin(match[1]!)
        })
        server.stderr.on('data', (data) => { log += data.toString() })
        server.once('error', reject)
        server.once('exit', () => reject(new Error('Fixture stopped: ' + log)))
      })
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url())
        // Unknown-item tests stub product providers instead of sending a lookup.
        return url.origin === origin && !url.pathname.startsWith('/api/inventory/barcodes/')
          ? route.continue() : route.abort()
      })
      await page.addInitScript(() => {
        if (!navigator.mediaDevices || Object.hasOwn(navigator.mediaDevices, 'getUserMedia')) return
        Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
          configurable: true, value: () => Promise.reject(new DOMException('No test camera', 'NotAllowedError')),
        })
      })
      await use({ origin, pin })
    } finally {
      if (server.exitCode === null) server.kill()
      await exited
      if (dirname(realpathSync(root)) === temp) rmSync(root, { recursive: true, maxRetries: 3 })
    }
  },
})
