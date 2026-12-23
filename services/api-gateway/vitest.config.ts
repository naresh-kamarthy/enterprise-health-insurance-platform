import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // server.ts is the process entrypoint and src/test holds test helpers.
      exclude: ['src/server.ts', 'src/test/**'],
    },
  },
})
