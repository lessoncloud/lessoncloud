import { loadRootEnv } from '@/lib/db/env';
import { serve } from 'inngest/next';

export const runtime = 'nodejs';
export const maxDuration = 300;

type InngestHandler = ReturnType<typeof serve>;
let handlerPromise: Promise<InngestHandler> | undefined;

async function getHandler(): Promise<InngestHandler> {
  if (!handlerPromise) {
    handlerPromise = (async () => {
      loadRootEnv();
      const [{ textAiEnvSchema }, durable, inngestRegistry] = await Promise.all([
        import('@/lib/ai/text'),
        import('@/server/jobs/learning/durable'),
        import('@/server/jobs/inngest'),
      ]);
      const functions = inngestRegistry.createPlatformInngestFunctions({
        textAi: textAiEnvSchema.parse(process.env),
        stagingDir: process.env.STAGING_DIR ?? '.staging',
      });
      return serve({ client: durable.learningInngest, functions });
    })().catch((error) => {
      handlerPromise = undefined;
      throw error;
    });
  }
  return handlerPromise;
}

export async function GET(request: Request) {
  return (await getHandler()).GET(request as never, undefined);
}

export async function POST(request: Request) {
  return (await getHandler()).POST(request as never, undefined);
}

export async function PUT(request: Request) {
  return (await getHandler()).PUT(request as never, undefined);
}
