import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rmSync } from 'node:fs';

process.env.DISCORD_TOKEN = 'test-token';
process.env.BRIDGE_SECRET = 'test-secret';
const dbFile = join(tmpdir(), `nautilus-statsembeds-test-${process.pid}.db`);
process.env.DB_PATH = dbFile;

const {
  profileEmbed, leaderboardEmbed, compareEmbed, normalizeStats, kd,
} = await import('../src/statsembeds.js');

after(() => {
  try { rmSync(dbFile); rmSync(`${dbFile}-wal`, { force: true }); rmSync(`${dbFile}-shm`, { force: true }); } catch {}
});

// Plugin /api/stats/player yanıtının bugünkü biçimi.
const PLAYER = {
  ok: true, found: true, name: 'AtomGamer', elo: 1540, peakElo: 1620, rank: 3, totalPlayers: 87,
  games: 20, wins: 8, kills: 45, deaths: 12, winStreak: 2, bestStreak: 5, discordId: '123456789012345678',
};

test('profil: kademe, sonraki kademeye ilerleme ve maç çubuğu', () => {
  const e = profileEmbed(PLAYER).data;
  assert.equal(e.title, '🥇 1540 ELO — Altın');
  assert.match(e.description, /Sıralama \*\*#3\*\* \/ 87/);
  assert.match(e.description, /Zirve \*\*1620\*\*/);
  assert.match(e.description, /\*\*60\*\* ELO kaldı → 🟢 Zümrüt/);
  const matches = e.fields.find((f) => f.name.includes('Maçlar')).value;
  assert.match(matches, /%40/);
  assert.match(e.fields.find((f) => f.name.includes('Dövüş')).value, /K\/D \*\*3\.75\*\*/);
  assert.ok(e.fields.some((f) => f.value === `<@${PLAYER.discordId}>`));
  assert.equal(e.author.name, 'AtomGamer • Oyuncu Profili');
});

test('profil: eksik alanlar çökertmez, ceza satırı görünür', () => {
  const e = profileEmbed({ name: 'Yeni', ban: { reason: 'xray', expiresAt: 0 } }).data;
  assert.equal(e.title, '🟤 0 ELO — Bakır');
  assert.ok(e.fields.some((f) => /Yasaklı.*kalıcı/.test(f.value)));
  assert.match(e.footer.text, /İlk maçını/);
});

test('normalizeStats ve kd sınır durumları', () => {
  assert.equal(normalizeStats({ games: 4, wins: 9 }).losses, 0);
  assert.equal(kd(5, 0), '5.00');
  assert.equal(kd(undefined, undefined), '0.00');
});

test('sıralama: madalyalar, kendi satırı ve listede değilse alt satır', () => {
  const res = { ok: true, totalPlayers: 50, players: [
    { name: 'A', elo: 2100, wins: 9, kills: 30 },
    { name: 'AtomGamer', elo: 1540, wins: 8, kills: 45 },
  ] };
  const listed = leaderboardEmbed(res, 'elo', PLAYER).data;
  assert.match(listed.description, /🥇 \*\*A\*\* — \*\*2100\*\* ELO · ⬛ Netherite/);
  assert.match(listed.description, /AtomGamer\*\* ← sen/);
  assert.doesNotMatch(listed.description, /Sen:/);
  assert.match(listed.footer.text, /İlk 2 \/ 50 oyuncu/);

  const other = leaderboardEmbed(res, 'kills', { ...PLAYER, name: 'Baska', kills: 7 }).data;
  assert.equal(other.title, '🗡️ Kill Sıralaması');
  assert.match(other.description, /👤 \*\*Sen:\*\* Baska — 7 kill/);
  assert.equal(leaderboardEmbed({ players: [] }, 'elo').data.title, 'Tablo Henüz Boş');
});

test('profil: plugin gönderiyorsa oynama süresi görünür', () => {
  const played = (secs) => profileEmbed({ ...PLAYER, playtimeSecs: secs }).data.fields.find((f) => f.name.includes('Oynama'));
  assert.equal(played(151_800).value, '42 sa 10 dk');
  assert.equal(played(undefined), undefined);
});

test('karşılaştırma: tek tablo, önde olan işaretli, maç sayısı puan vermez', () => {
  const e = compareEmbed(PLAYER, { ...PLAYER, name: 'Rakip', elo: 1300, games: 90, kills: 10, deaths: 20, wins: 2 }).data;
  assert.equal(e.title, '⚔️ AtomGamer vs Rakip');
  assert.equal(e.fields, undefined, 'mobilde dağılan yan yana alan kullanılmamalı');
  const table = e.description.split('```')[1].split('\n').filter(Boolean);
  assert.equal(table.length, 10);
  assert.match(table.find((l) => l.startsWith('ELO')), /1540 ◀\s+1300$/);
  assert.doesNotMatch(table.find((l) => l.startsWith('Maç')), /◀/);
  assert.ok(table.every((l) => l.length <= 36), 'telefon genişliğine sığmalı');
  assert.match(e.description, /👑 \*\*AtomGamer\*\* önde/);
  assert.match(compareEmbed(PLAYER, { ...PLAYER, name: 'Ikiz' }).data.description, /Başa baş/);
});
