import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: {
    alias: {
      '@': resolve(rootDir, 'src'),
    },
  },
  test: {
    environment: 'node',
    env: { LEARNING_HARNESS_VERSION: '1' },
    include: [
      'test/*.test.ts',
      'test/types/*.test.ts',
      'test/storage/*.test.ts',
      'test/ai/**/*.test.ts',
      'test/db/env.test.ts',
      'test/db/glb-fixture.test.ts',
      'test/db/glb-read.test.ts',
      'test/api/env.test.ts',
      'test/api/json-budget.test.ts',
      'test/api/router.test.ts',
      'test/api/rate-limit-key.test.ts',
      'test/api/sketchfab.test.ts',
      'test/api/supabase-google.test.ts',
      'test/api/supabase-auth.test.ts',
      'test/api/learning-telemetry.test.ts',
      'test/api/learning-activity.test.ts',
      'test/api/lesson-mentor.test.ts',
      'test/api/object-storage.test.ts',
      'test/jobs/job-tracking.test.ts',
      'test/jobs/processor-structure.test.ts',
      'test/jobs/enricher.test.ts',
      'test/jobs/chain-mint-receipt.test.ts',
      'test/jobs/learning-sources.test.ts',
      'test/jobs/lesson-composition.test.ts',
      'test/jobs/conversation.test.ts',
      'test/jobs/learning.test.ts',
      'test/jobs/chain-license.test.ts',
      'test/jobs/webhook.test.ts',
      'test/jobs/learning-images.test.ts',
      'test/jobs/learning-network.test.ts',
      'test/jobs/visual-director.test.ts',
      'test/jobs/dom-matrix.test.ts',
      'test/jobs/lesson-section-count.test.ts',
    ],
  },
});
