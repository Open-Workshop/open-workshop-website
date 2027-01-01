import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  workMeter,
  workStage,
  batchProgress,
  transferMeter,
  type UploadState,
} from '#lib/api/upload-progress.ts';

test('speed uses a recent window and resets after a pause or upload retry', () => {
  const meter = transferMeter();
  const total = 100000;
  assert.equal(meter(0, total, 0).rate, undefined);
  assert.equal(meter(2000, total, 500).rate, undefined);
  assert.equal(meter(3000, total, 1000).rate, 3000);
  assert.deepEqual(meter(8000, total, 6000), { bytes: 8000, total, rate: 1000 });
  assert.equal(meter(8500, total, 12000).rate, undefined);
  assert.equal(meter(10000, total, 13000).rate, 1500);
  assert.equal(meter(0, total, 13100).rate, undefined);
  assert.equal(meter(1000, total, 14100).rate, 1000);
  assert.equal(meter(500, total, 14200).rate, undefined);
});

test('one slot per pending file across versions, replacements and partial retries', () => {
  const first = { id: undefined as number | undefined };
  const last = { id: undefined };
  const files = [first, { id: 8 }, last];
  const seen: UploadState[] = [];
  const track = batchProgress(files, (state) => seen.push(state));
  const report = track(first);
  report({ stage: 'uploading', name: 'same.jar' });
  report({ stage: 'processing', name: 'same.jar' });
  first.id = 42;
  track(last)({ stage: 'uploading', name: 'same.jar' });
  const retry = batchProgress(files, (state) => seen.push(state));
  retry(last)({ stage: 'uploading', name: 'same.jar' });
  assert.deepEqual(
    seen.map(({ current, count }) => [current, count]),
    [
      [1, 2],
      [1, 2],
      [2, 2],
      [1, 1],
    ],
  );
});

test('server progress compares only source passes with the uploaded size', () => {
  const values = { attempt: 2, elapsed_seconds: 24, processed_bytes: 90 };
  for (const phase of ['checking', 'restoring'] as const) {
    assert.equal(workMeter({ ...values, phase }, 120)?.percent, 75);
    assert.equal(workMeter({ ...values, phase }, null), undefined);
  }
  for (const phase of [
    'unpacking',
    'checking_jar',
    'storing',
    'retrying',
    'waiting',
    'preparing',
    'publishing',
  ] as const) {
    assert.equal(workMeter({ ...values, phase }, 10), undefined);
  }
  assert.equal(
    workStage({ ...values, phase: 'retrying' }, (key) => key),
    'Ожидание повторной обработки',
  );
});

test('write progress counts confirmed compressed data, independently of transfer size', () => {
  const work = { phase: 'storing' as const, attempt: 1, elapsed_seconds: 18, verified_bytes: 0 };
  assert.equal(workMeter(work, 80), undefined);
  const started = { ...work, write_bytes: 150 };
  assert.deepEqual(workMeter(started, 80), { bytes: 0, total: 150, percent: 0 });
  assert.deepEqual(workMeter({ ...started, verified_bytes: 90 }, 80), {
    bytes: 90,
    total: 150,
    percent: 60,
  });
  assert.equal(workMeter({ ...started, verified_bytes: 150 })?.percent, 100);
  assert.equal(workMeter({ ...started, verified_bytes: 151 }), undefined);
  assert.equal(workMeter({ ...started, write_bytes: 0 }, 80), undefined);
});
