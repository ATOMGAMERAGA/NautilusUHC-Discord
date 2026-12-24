import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rmSync } from 'node:fs';

process.env.DISCORD_TOKEN = 'test-token';
process.env.BRIDGE_SECRET = 'test-secret';
const dbFile = join(tmpdir(), `nautilus-notice-test-${process.pid}.db`);
process.env.DB_PATH = dbFile;

const n = await import('../src/noticeembeds.js');
const { Colors, Limits } = await import('../src/embeds.js');
const { scenariosEmbed, queueEmbed, statusBoardEmbed, chunkLines } = await import('../src/liveembeds.js');
const { longDuration } = await import('../src/util.js');
const { buildAnnouncement } = await import('../src/httpserver.js');
const { buildTicketEmbed } = await import('../src/tickets.js');

after(() => {
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${dbFile}${suffix}`, { force: true });
});

const text = (e) => [e.data.title, e.data.description, ...(e.data.fields ?? []).flatMap((f) => [f.name, f.value])].join('\n');
const field = (e, name) => e.data.fields?.find((f) => f.name === name)?.value;

test('yasaklanan kişiye kullanamayacağı /destek komutu önerilmez', () => {
  const until = Date.now() + 86_400_000;
  for (const opts of [{ reason: 'küfür' }, { reason: 'küfür', until, durationMs: 86_400_000 }]) {
    assert.doesNotMatch(text(n.punishmentDm('ban', opts)), /\/destek/);
  }
  assert.match(n.punishmentDm('ban', {}).data.description, /kalıcı olarak/);
  assert.match(n.punishmentDm('ban', { until, durationMs: 86_400_000 }).data.description, /\*\*1 gün\*\* süreyle[\s\S]*<t:\d+:R>/);
});

test('ceza DM\'leri sunucu adını doğru ekle yazar ve türüne göre itiraz yolu verir', () => {
  const until = Date.now() + 60_000;
  assert.match(n.punishmentDm('mute', { until, durationMs: 60_000 }).data.description, /\*\*Nautilus PvP\*\* sunucusunda \*\*1 dakika\*\*/);
  assert.match(field(n.punishmentDm('mute', { until, durationMs: 60_000 }), 'İtiraz'), /susturman bitince/);
  assert.match(field(n.punishmentDm('kick', {}), 'İtiraz'), /tekrar katılıp/);
  assert.match(n.punishmentDm('warn', { total: 2 }).data.description, /Toplam uyarın: \*\*2\*\*/);
  assert.match(n.punishmentDm('softban', {}).data.description, /sunucusundan çıkarıldın/);
  assert.equal(field(n.punishmentDm('kick', { reason: 'Sebep belirtilmedi' }), 'Sebep'), undefined);
});

test('longDuration cümle içinde okunur biçim üretir', () => {
  assert.equal(longDuration(93_600_000), '1 gün 2 saat');
  assert.equal(longDuration(5_400_000), '1 saat 30 dakika');
  assert.equal(longDuration(30_000), '30 saniye');
  assert.equal(longDuration(null), 'kalıcı');
});

test('yetkili onayı yalnız bilinen satırları yazar', () => {
  const e = n.actionEmbed('🔨 Başlık', 'Cümle.', { reason: 'Sebep belirtilmedi', caseId: 7 });
  assert.equal(e.data.description, 'Cümle.');
  assert.match(e.data.footer.text, /^Kayıt #7/);
  const full = n.actionEmbed('x', 'Cümle.', { reason: 'spam', total: 3, note: '**Otomatik yaptırım:** x' });
  assert.equal(full.data.description, 'Cümle.\n\n**Sebep:** spam\n**Toplam uyarı:** 3\n\n**Otomatik yaptırım:** x');
});

test('MC cezası süreyi okunur yazar, kaldırma işlemi olumlu renktedir', () => {
  const ban = n.mcPunishmentEmbed({ action: 'ban', player: 'X', staff: 'Y', durationMs: 86_400_000 });
  assert.equal(field(ban, 'Süre'), '1 gün', '24:00:00 değil');
  assert.equal(field(ban, 'Sebep'), undefined);
  assert.equal(field(n.mcPunishmentEmbed({ action: 'ban', durationMs: null }), 'Süre'), 'Kalıcı');
  assert.equal(n.mcPunishmentEmbed({ action: 'unban', player: 'X' }).data.color, Colors.success);
});

test('küme değişimi merdiven emojisi ve sonraki küme ilerlemesi gösterir', () => {
  const e = n.tierChangeEmbed({ player: 'Atom', oldTier: 'Altın', newTier: 'Zümrüt', elo: 1612, direction: 'promote' });
  assert.match(e.data.description, /🥇 Altın → \*\*🟢 Zümrüt\*\*/);
  assert.match(field(e, 'Sonraki küme'), /188.*Elmas/);
  assert.match(n.tierChangeEmbed({ direction: 'demote' }).data.title, /Düştü/, 'eksik veri kartı kırmaz');
});

test('host mesajı uzun metinde de host satırını korur ve etiketlemez', () => {
  const payload = buildAnnouncement('host_message', { host: 'Atom', message: '@everyone '.repeat(800) });
  const { description } = payload.embeds[0].data;
  assert.ok(description.length <= Limits.description);
  assert.match(description, /Hosted by Atom$/);
  assert.deepEqual(payload.allowedMentions, { parse: [] });
});

test('rapor kartı çok satırlı sebebi bütünüyle alıntılar', () => {
  const e = n.reportEmbed({ reporter: 'A', reported: 'B', reason: 'xray\nduvardan bakıyor' });
  assert.equal(field(e, 'Sebep'), '> xray\n> duvardan bakıyor');
  assert.match(field(e, 'Geçmiş cezaları'), /mcsicil oyuncu:B/);
});

test('çekiliş sonucu kazananı ve ödülün nasıl alınacağını söyler', () => {
  const gw = { id: 4, prize: 'VIP', created_by: '9' };
  const won = n.giveawayResultEmbed(gw, ['1', '2'], 12);
  assert.equal(field(won, 'Kazananlar'), '🏆 <@1>\n🏆 <@2>');
  assert.match(field(won, 'Ödülünü almak için'), /<@9>/);
  const none = n.giveawayResultEmbed(gw, [], 0);
  assert.equal(none.data.fields, undefined);
  assert.match(none.data.description, /kazanan çıkmadı/);
});

test('hatırlatma: eski görevlerde kurulma zamanı yoksa satır yazılmaz', () => {
  assert.equal(n.reminderEmbed({ message: 'x' }).data.fields, undefined);
  assert.match(field(n.reminderEmbed({ message: 'x', createdAt: 1000 }), 'Kurduğun zaman'), /<t:1:R>/);
});

test('destek paneli ayarlı talep sınırını yazar', () => {
  assert.match(field(n.ticketPanelEmbed({ maxOpen: 3 }), 'Bilmen gerekenler'), /en fazla \*\*3\*\*/);
});

test('talep kartı yalnız sahipsiz açık talepte bekleme notu gösterir', () => {
  const t = { id: 1, type: 'genel', status: 'open', priority: 'normal', user_id: '1', created_at: 1000, subject: 's', description: 'd' };
  assert.ok(field(buildTicketEmbed(t), 'Yetkili beklerken'));
  assert.equal(field(buildTicketEmbed({ ...t, assignee_id: '2' }), 'Yetkili beklerken'), undefined);
  assert.equal(field(buildTicketEmbed({ ...t, status: 'closed' }), 'Yetkili beklerken'), undefined);
});

test('kapanış DM\'i puanlama satırını yalnız istenince ekler', () => {
  const t = { id: 5, subject: 'Konu', created_at: 1000 };
  assert.ok(field(n.ticketClosedDm(t, { reason: 'çözüldü', messageCount: 4, askRating: true }), 'Nasıldı?'));
  assert.equal(field(n.ticketClosedDm(t, { reason: 'çözüldü' }), 'Nasıldı?'), undefined);
});

test('senaryolar: açıklama gelmeyince "—" dolu liste üretmez, hiçbir senaryo kaybolmaz', () => {
  const bare = scenariosEmbed({ ok: true, scenarios: Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, name: `Senaryo ${i}`, lore: '', active: i === 0 })) });
  assert.doesNotMatch(text(bare), /—/);
  const long = scenariosEmbed({ ok: true, scenarios: Array.from({ length: 30 }, (_, i) => ({ name: `Senaryo ${i}`, lore: 'a'.repeat(100), active: false })) });
  for (const e of [bare, long]) for (const f of e.data.fields) assert.ok(f.value.length <= Limits.fieldValue);
  assert.match(text(bare), /Senaryo 59/);
  assert.match(text(long), /Senaryo 29/);
  assert.deepEqual(chunkLines(['aa', 'bb', 'cc'], ' ', 5), ['aa bb', 'cc']);
});

test('kuyruk ve durum panosu gereksiz satır tekrarlamaz', () => {
  assert.equal(queueEmbed({ ok: true, players: ['A'], requireLink: false, requireJoin: false }).data.fields, undefined);
  const live = statusBoardEmbed({ ok: true, count: 5, match: { active: true, state: 'PvP', aliveCount: 4, participantCount: 8 } }, null);
  assert.match(live.data.description, /\*\*4\*\* \/ 8/);
  assert.equal(field(live, 'Hayatta'), undefined);
  assert.match(statusBoardEmbed({ ok: true, count: 0, match: {} }, null).data.description, /\/maç program/);
});
