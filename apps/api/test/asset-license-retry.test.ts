import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { withPlatform, withTenant } from '@void-space/db';
import type { Job } from 'bullmq';
import pino from 'pino';
import { createChainLicenseProcessor } from '../../worker/src/processors/chain-license';
import type { ChainClient, OnChainLicense } from '../../worker/src/lib/chain';
import { createTestApp, type TestApp } from './helpers';

let ctx: TestApp,
  tenant = '',
  owner = '',
  assetId = '',
  versionId = '',
  jobId = '';
const contractAddress = `0x${'1'.repeat(40)}` as const;
const txHash = `0x${'2'.repeat(64)}` as const;
const cid = 'a'.repeat(64),
  termsHash = `0x${'b'.repeat(64)}`;
let token: OnChainLicense | null = null,
  metadataFails = true;
const minted = vi.fn(
  async (params: { assetId: string; ipfsCid: string; licenseTermsHash: string }) => {
    token = {
      assetId: params.assetId,
      ipfsCid: params.ipfsCid,
      licenseTermsHash: params.licenseTermsHash as `0x${string}`,
      metadataCid: '',
      metadataSet: false,
      mintedAt: 1_700_000_000n,
      revoked: false,
      revokedReason: '',
    };
    return { tokenId: 7n, txHash, blockNumber: 10n, gasUsed: 100n, recipient: contractAddress };
  },
);
const chain: ChainClient = {
  contractAddress,
  publisher: contractAddress,
  mint: minted,
  revoke: async () => ({ txHash, blockNumber: 11n, gasUsed: 50n }),
  setMetadataCid: async (_id, uri) => {
    if (metadataFails) {
      metadataFails = false;
      throw new Error('metadata transaction failed');
    }
    token = { ...token!, metadataSet: true, metadataCid: uri };
    return { txHash };
  },
  getLicense: async () => token,
  totalMinted: async () => (token ? 7n : 0n),
  findTokenForAsset: async (id) => (token?.assetId === id ? 7n : null),
};
const documents: { tokenId: string }[] = [];
beforeAll(async () => {
  ctx = await createTestApp();
  const registered = await ctx.app.inject({
    method: 'POST',
    url: '/api/v1/auth/individuals',
    payload: {
      fullName: 'Licence Worker QA',
      email: `license-retry-${randomUUID()}@example.test`,
      password: 'LicenseRetry2026!',
      ageBand: '18+',
      persona: 'teacher',
    },
  });
  expect(registered.statusCode, registered.body).toBe(201);
  tenant = registered.json().user.activeTenantId;
  owner = registered.json().user.id;
  assetId = randomUUID();
  versionId = randomUUID();
  jobId = randomUUID();
  await withTenant(tenant, async (db) => {
    await db.asset.create({
      data: {
        id: assetId,
        tenantId: tenant,
        creatorId: owner,
        name: 'Original QA model',
        category: 'Education',
        status: 'approved',
      },
    });
    await db.assetVersion.create({
      data: {
        id: versionId,
        tenantId: tenant,
        assetId,
        versionNumber: 1,
        format: 'glb',
        sizeBytes: 100n,
        ipfsCid: cid,
        pinStatus: 'pinned',
        sourceTool: 'Blender',
        sourceLicense: 'CC0',
        sourceAttribution: 'Original QA fixture',
      },
    });
    await db.asset.update({ where: { id: assetId }, data: { currentVersionId: versionId } });
    await db.job.create({
      data: {
        id: jobId,
        tenantId: tenant,
        queue: 'chain_license',
        status: 'queued',
        entityType: 'asset',
        entityId: assetId,
        payload: { assetId, tenantId: tenant },
        maxAttempts: 2,
      },
    });
  });
});
afterAll(async () => {
  await ctx?.close();
  if (tenant) await withPlatform((db) => db.tenant.deleteMany({ where: { id: tenant } }));
});
it('does not publish before metadata confirmation and recovers one mint on retry', async () => {
  const process = createChainLicenseProcessor({
    logger: pino({ level: 'silent' }),
    rpcUrl: 'http://fixture.test',
    contractAddress,
    privateKey: 'fixture',
    chain,
    content: {
      add: async ({ filePath }) => {
        documents.push(JSON.parse(await readFile(filePath, 'utf8')) as { tokenId: string });
        return { cid, sizeBytes: 100 };
      },
      has: async () => true,
      unpin: async () => undefined,
    },
    producer: { enqueue: async () => ({ enqueued: true }), close: async () => undefined },
  });
  const payload = {
    tenantId: tenant,
    assetId,
    assetVersionId: versionId,
    ipfsCid: cid,
    licenseType: 'CC-BY',
    licenseTermsHash: termsHash,
    publishToXr: false,
  };
  const job = (attemptsMade: number) =>
    ({ id: jobId, data: payload, attemptsMade, opts: { attempts: 2 } }) as Job;
  await expect(process(job(0))).rejects.toThrow('metadata transaction failed');
  expect(
    (await withTenant(tenant, (db) => db.asset.findUniqueOrThrow({ where: { id: assetId } })))
      .status,
  ).toBe('approved');
  expect(await withTenant(tenant, (db) => db.license.count({ where: { assetId } }))).toBe(0);
  expect(
    (await withTenant(tenant, (db) => db.job.findUniqueOrThrow({ where: { id: jobId } }))).status,
  ).toBe('delayed');
  const result = await process(job(1));
  expect(result.tokenId).toBe('7');
  expect(minted).toHaveBeenCalledTimes(1);
  expect(documents.every((document) => document.tokenId === '7')).toBe(true);
  expect(documents[0]).toMatchObject({
    source: { license: 'CC0', attribution: 'Original QA fixture' },
  });
  expect(
    (await withTenant(tenant, (db) => db.asset.findUniqueOrThrow({ where: { id: assetId } })))
      .status,
  ).toBe('published');
  expect(
    (await withTenant(tenant, (db) => db.license.findFirstOrThrow({ where: { assetId } })))
      .ipfsMetadataCid,
  ).toBe(cid);
  expect(
    (await withTenant(tenant, (db) => db.job.findUniqueOrThrow({ where: { id: jobId } }))).status,
  ).toBe('completed');
});
