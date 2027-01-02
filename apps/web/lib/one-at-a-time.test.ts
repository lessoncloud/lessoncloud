import assert from 'node:assert/strict';
import { test } from 'node:test';
import { oneAtATime } from '../server/api/lib/one-at-a-time';

test('heavy work runs one piece at a time, in order, and a failure lets the next one through', async () => {
  const turn = oneAtATime();
  let running = 0;
  const order: number[] = [];
  const work = async (n: number) => {
    const end = await turn();
    try {
      assert.equal(++running, 1);
      await new Promise((resolve) => setTimeout(resolve, 2));
      order.push(n);
      if (n === 2) throw new Error('failed');
    } finally {
      running--;
      end();
    }
  };
  await Promise.allSettled([work(1), work(2), work(3)]);
  assert.deepEqual(order, [1, 2, 3]);
});
