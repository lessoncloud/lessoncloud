import { createJobLogger } from './lib/logger';
import { NonRetriableError } from 'inngest';
import type { TextAiConfig } from '@/lib/ai/text';
import { dispatchHarnessOutbox } from '@/lib/db';
import { z } from 'zod/v3';
import {
  createInngestWorkerProducer,
  createLearningRunFunction,
  learningInngest,
  toInngestFailure,
} from './learning/durable';
import { createAssetStoreProcessor } from './processors/asset-store';
import { createAiEnrichmentProcessor } from './processors/ai-enrichment';
import { createNotifyProcessor, type NotifyJobData } from './processors/notify';
import { createChainLicenseProcessor } from './processors/chain-license';
import { createJobContext, type JobExecution, type JobPayload } from './lib/job-tracking';

const queuedEventSchema = z.object({
  jobId: z.string().uuid(),
  tenantId: z.string().uuid(),
  maxAttempts: z.number().int().positive().optional(),
  payload: z.record(z.unknown()),
});

export function createPlatformInngestFunctions(options: {
  readonly textAi: TextAiConfig;
  readonly stagingDir: string;
}) {
  const logger = createJobLogger({ level: process.env.LOG_LEVEL ?? 'info' });
  const assetStore = createAssetStoreProcessor({ logger });
  const aiEnrichment = createAiEnrichmentProcessor({
    textAi: options.textAi,
    logger,
    apiKey: process.env.ANTHROPIC_API_KEY,
    model: process.env.ANTHROPIC_MODEL ?? 'claude-sonnet-4-5-20250929',
    timeoutMs: Number.parseInt(process.env.ANTHROPIC_TIMEOUT_MS ?? '30000', 10),
  });
  const notify = createNotifyProcessor({ logger });
  const inngestProducer = createInngestWorkerProducer();

  const assetStoreFn = learningInngest.createFunction(
    {
      id: 'asset-store-job',
      triggers: [{ event: 'void/asset-store.requested' }],
      retries: 2,
      concurrency: [{ limit: 4 }],
    },
    async ({ event, attempt }) => {
      const data = queuedEventSchema.parse(event.data);
      try {
        return await assetStore({
          id: data.jobId,
          data: { ...data.payload, tenantId: data.tenantId } as JobPayload,
          opts: { attempts: data.maxAttempts ?? 3 },
          attemptsMade: attempt,
        } as JobExecution<JobPayload>);
      } catch (error) {
        throw toInngestFailure(error);
      }
    },
  );

  const aiEnrichmentFn = learningInngest.createFunction(
    {
      id: 'ai-enrichment-job',
      triggers: [{ event: 'void/ai-enrichment.requested' }],
      retries: 1,
      concurrency: [{ limit: 2 }],
    },
    async ({ event, attempt }) => {
      const data = queuedEventSchema.parse(event.data);
      try {
        return await aiEnrichment({
          id: data.jobId,
          data: { ...data.payload, tenantId: data.tenantId } as JobPayload,
          opts: { attempts: data.maxAttempts ?? 2 },
          attemptsMade: attempt,
        } as JobExecution<JobPayload>);
      } catch (error) {
        throw toInngestFailure(error);
      }
    },
  );

  const notifyFn = learningInngest.createFunction(
    {
      id: 'notify-job',
      triggers: [{ event: 'void/notify.requested' }],
      retries: 1,
      concurrency: [{ limit: 4 }],
    },
    async ({ event, attempt }) => {
      const data = queuedEventSchema.parse(event.data);
      try {
        return await notify({
          id: data.jobId,
          data: { ...data.payload, tenantId: data.tenantId } as unknown as NotifyJobData,
          opts: { attempts: data.maxAttempts ?? 2 },
          attemptsMade: attempt,
        } as JobExecution<NotifyJobData>);
      } catch (error) {
        throw toInngestFailure(error);
      }
    },
  );

  const chainLicenseFn = learningInngest.createFunction(
    {
      id: 'chain-license-job',
      triggers: [{ event: 'void/chain-license.requested' }],
      retries: 4,
      concurrency: [{ limit: 2 }],
    },
    async ({ event, attempt }) => {
      const data = queuedEventSchema.parse(event.data);
      const configuredRpcUrl = process.env.CHAIN_RPC_URL?.trim();
      const chainRpcUrl = configuredRpcUrl || 'http://localhost:8545';
      const chainId = configuredRpcUrl ? Number(process.env.CHAIN_ID || 43113) : 31337;
      const chainEnabled = Boolean(
        configuredRpcUrl &&
          [31337, 43113].includes(chainId) &&
          process.env.CONTRACT_ADDRESS?.trim() &&
          process.env.PLATFORM_SIGNER_SEED?.trim(),
      );
      if (!chainEnabled) {
        const message =
          'On-chain publishing is not configured (CHAIN_RPC_URL, CONTRACT_ADDRESS, PLATFORM_SIGNER_SEED).';
        const ctx = createJobContext({
          jobId: data.jobId,
          tenantId: data.tenantId,
          queue: 'chain-license',
          payload: data.payload as JobPayload,
          attempt: attempt + 1,
          maxAttempts: data.maxAttempts ?? 3,
        });
        await ctx.fail(new NonRetriableError(message), true);
        throw new NonRetriableError(message);
      }
      const chainLicense = createChainLicenseProcessor({
        logger,
        rpcUrl: chainRpcUrl,
        chainId,
        contractAddress: process.env.CONTRACT_ADDRESS!,
        privateKey: process.env.PLATFORM_SIGNER_SEED!,
        producer: inngestProducer,
      });
      try {
        return await chainLicense({
          id: data.jobId,
          data: { ...data.payload, tenantId: data.tenantId } as never,
          opts: { attempts: data.maxAttempts ?? 3 },
          attemptsMade: attempt,
        } as never);
      } catch (error) {
        throw toInngestFailure(error);
      }
    },
  );

  const outboxReconcilerFn = learningInngest.createFunction(
    {
      id: 'harness-outbox-reconciler',
      triggers: [{ cron: '* * * * *' }],
    },
    async () => {
      const processed = await dispatchHarnessOutbox(inngestProducer);
      return { processed };
    },
  );

  return [
    createLearningRunFunction(options.textAi, options.stagingDir),
    assetStoreFn,
    aiEnrichmentFn,
    notifyFn,
    chainLicenseFn,
    outboxReconcilerFn,
  ];
}
