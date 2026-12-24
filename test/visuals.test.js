import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rmSync } from 'node:fs';

process.env.DISCORD_TOKEN = 'test-token';
process.env.BRIDGE_SECRET = 'test-secret';
const dbFile = join(tmpdir(), `nautilus-visuals-test-${process.pid}.db`);
process.env.DB_PATH = dbFile;

const {
  progressBar, percent, rankProgress, rankProgressLine, placeMark, leader,
} = await import('../src/visuals.js');
const { DEFAULT_RANKS } = await import('../src/ranks.js');

after(() => {
  try { rmSync(dbFile); rmSync(`${dbFile}-wal`, { force: true }); rmSync(`${dbFile}-shm`, { force: true }); } catch {}
});

test('progressBar sabit genişlikte ve sınırlarda güvenli', () => {
  assert.equal(progressBar(5, 10), '▰▰▰▰▰▱▱▱▱▱');
  assert.equal(progressBar(0, 10), '▱'.repeat(10));
  assert.equal(progressBar(15, 10), '▰'.repeat(10));
  assert.equal(progressBar(3, 0), '▱'.repeat(10), 'payda 0 boş çubuk');
  assert.equal(progressBar(NaN, 10, 4), '▱▱▱▱');
});

test('percent 0–100 arasında kalır', () => {
  assert.equal(percent(1, 4), 25);
  assert.equal(percent(5, 0), 0);
  assert.equal(percent(9, 3), 100);
});

test('rankProgress sonraki kademeyi ve kalan ELO\'yu verir', () => {
  const p = rankProgress(1500, DEFAULT_RANKS);
  assert.equal(p.current.name, 'Altın');
  assert.equal(p.next.name, 'Zümrüt');
  assert.equal(p.toNext, 100);
  assert.equal(p.ratio, 0.5);
  const top = rankProgress(2400, DEFAULT_RANKS);
  assert.equal(top.current.name, 'Netherite');
  assert.equal(top.next, null);
  assert.equal(rankProgress(-50, DEFAULT_RANKS).current.name, 'Bakır');
});

test('rankProgressLine üst kademede ve arada okunur', () => {
  assert.match(rankProgressLine(1500, DEFAULT_RANKS), /\*\*100\*\* ELO kaldı → 🟢 Zümrüt/);
  assert.match(rankProgressLine(2100, DEFAULT_RANKS), /En üst kademe/);
});

test('placeMark ilk üçte madalya, sonra hizalı numara', () => {
  assert.equal(placeMark(0), '🥇');
  assert.equal(placeMark(3), '` 4.`');
  assert.equal(placeMark(9), '`10.`');
});

test('leader yönü ve eşitliği doğru gösterir', () => {
  assert.equal(leader(5, 3), -1);
  assert.equal(leader(5, 3, false), 1);
  assert.equal(leader(2, 2), 0);
  assert.equal(leader(NaN, 2), 0);
});
