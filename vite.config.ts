import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import manifest from './package.json' with { type: 'json' }

const { version } = manifest

const buildId = process.env.DEPLOY_ID || process.env.COMMIT_REF || version

export default defineConfig({
  define: { __SEVASETU_BUILD_ID__: JSON.stringify(buildId) },
  plugins: [
    react(),
    {
      name: 'sevasetu-release-info',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ version, buildId }),
        })
      },
    },
  ],
})
