import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readdirSync, rmSync } from 'node:fs';

process.env.DISCORD_TOKEN = 'test-token';
process.env.BRIDGE_SECRET = 'test-secret';
process.env.MC_API_URL = '';
const dbFile = join(tmpdir(), `nautilus-surfaces-test-${process.pid}.db`);
process.env.DB_PATH = dbFile;

const { setHelpCommands, helpTopics, helpEmbed } = await import('../src/help.js');
const { Tier } = await import('../src/permissions.js');
const { config } = await import('../src/config.js');
const { mcapi } = await import('../src/mcapi.js');
const { giveaways, polls } = await import('../src/db.js');
const { resolveComponent } = await import('../src/components.js');
const { createSuggester, nameChoices } = await import('../src/suggest.js');
const { nextSlot, slotTime, scheduleEmbed, matchDetailEmbed } = await import('../src/matchembeds.js');
const { welcomePayload } = await import('../src/welcome.js');
const { pollResultEmbed } = await import('../src/scheduler.js');

const commands = [];
for (const file of readdirSync(new URL('../src/commands/', import.meta.url))) {
  commands.push(...(await import(`../src/commands/${file}`)).default);
}
setHelpCommands(commands);
const command = (name) => commands.find((c) => c.data.name === name);

after(() => {
  for (const suffix of ['', '-wal', '-shm']) rmSync(`${dbFile}${suffix}`, { force: true });
});

/** Bileşenler dahil tüm mesaj Discord'un kabul edeceği JSON'a dönüşebilmeli (builder doğrulaması). */
const wire = (payload) => ({
  ...payload,
  embeds: payload.embeds.map((e) => e.toJSON?.() ?? e.data),
  components: (payload.components ?? []).map((c) => c.toJSON()),
});

/** Gerçek handler'ları süren sahte etkileşim; gönderilen her payload doğrulanır. */
function fakeInteraction(extra = {}) {
  const sent = [];
  const record = (kind) => async (payload) => { sent.push({ kind, ...wire(payload) }); };
  return {
    sent, user: { id: '111111111111111111' }, member: null,
    deferReply: async () => {}, deferUpdate: async () => {},
    reply: record('reply'), editReply: record('editReply'), update: record('update'),
    respond: async (choices) => { sent.push({ kind: 'respond', choices }); },
    message: { edit: record('messageEdit') },
    ...extra,
  };
}
const options = (values) => ({
  getString: (k) => values[k] ?? null, getUser: () => null, getInteger: (k) => values[k] ?? null,
  getSubcommand: () => values.sub, getFocused: () => values.focused ?? '',
});

async function withApi(stubs, run) {
  const saved = Object.fromEntries(Object.keys(stubs).map((k) => [k, mcapi[k]]));
  Object.assign(mcapi, stubs);
  try { return await run(); } finally { Object.assign(mcapi, saved); }
}

const P = { ok: true, found: true, name: 'Atom', elo: 1540, games: 20, wins: 8, kills: 45, deaths: 12, rank: 2 };

test('tüm slash komutları Discord şemasına uyar ve adları tekildir', () => {
  const names = commands.map((c) => c.data.toJSON().name);
  assert.equal(new Set(names).size, names.length);
  assert.ok(names.length <= 100, 'sunucu başına en fazla 100 komut');
});

test('otomatik tamamlama açık her seçeneğin komutunda işleyici var', () => {
  const flat = (opts) => (opts ?? []).flatMap((o) => [o, ...flat(o.options)]);
  for (const c of commands) {
    if (flat(c.data.toJSON().options).some((o) => o.autocomplete)) {
      assert.equal(typeof c.autocomplete, 'function', `/${c.data.name}`);
    }
  }
});

test('/yardım her komutu tek yerde gösterir ve kademe dışını sızdırmaz', () => {
  const all = helpTopics(Tier.KURUCU).flatMap((t) => t.entries.map((e) => e.usage));
  assert.equal(new Set(all).size, all.length);
  for (const c of commands) assert.ok(all.some((u) => u.split(' ')[0] === `/${c.data.name}`), c.data.name);

  const member = helpTopics(Tier.MEMBER).flatMap((t) => t.entries.map((e) => e.usage));
  assert.ok(member.includes('/karşılaştır') && member.includes('/destek aç'));
  for (const hidden of ['/ban', '/maç envanter', '/destek listele']) assert.ok(!member.includes(hidden), hidden);
  for (const t of helpTopics(Tier.KURUCU)) {
    const text = helpEmbed(Tier.KURUCU, t.id).data.description;
    assert.ok(text.length <= 4096 && !text.endsWith('…'), `${t.id} kırpılmamalı`);
  }
});

test('/yardım menüsü konu değiştirir', async () => {
  const i = fakeInteraction({ customId: 'yardim', values: ['mac'] });
  await resolveComponent('yardim')(i);
  assert.equal(i.sent[0].kind, 'update');
  assert.match(i.sent[0].embeds[0].title, /Maçlar/);
  assert.equal(i.sent[0].components[0].components[0].options.find((o) => o.default).value, 'mac');
});

test('/sıralama butonla tür değiştirir; başkası değiştiremez; köprü hatasında buton kalır', async () => {
  const asked = [];
  await withApi({
    statsTop: async (by) => { asked.push(by); return { ok: true, players: [P], totalPlayers: 9 }; },
    statsPlayer: async () => P,
  }, async () => {
    const i = fakeInteraction({ options: options({}) });
    await command('sıralama').execute(i);
    const ids = i.sent[0].components[0].components.map((b) => b.custom_id);
    assert.equal(ids.length, 3);
    const mine = fakeInteraction({ customId: ids[2] });
    await resolveComponent(ids[2])(mine);
    assert.deepEqual(asked, ['elo', 'kills']);
    assert.match(mine.sent[0].embeds[0].title, /Kill/);
    const other = fakeInteraction({ customId: ids[2], user: { id: '222222222222222222' } });
    await resolveComponent(ids[2])(other);
    assert.equal(other.sent[0].kind, 'reply');
    assert.equal(asked.length, 2);
  });
  await withApi({ statsTop: async () => ({ ok: false, status: 0 }), statsPlayer: async () => ({ ok: false }) }, async () => {
    const i = fakeInteraction({ options: options({}) });
    await command('sıralama').execute(i);
    assert.ok(i.sent[0].components[0].components.every((b) => !b.disabled));
  });
});

test('/karşılaştır ikinci ad boşsa bağlı hesabı kullanır, aynı oyuncuyu reddeder', async () => {
  const run = async (values, replies) => withApi({ statsPlayer: async (q) => replies(q) }, async () => {
    const i = fakeInteraction({ options: options(values) });
    await command('karşılaştır').execute(i);
    return i.sent[0].embeds[0].title;
  });
  const reply = (q) => (q.startsWith('discord=') ? P : { ...P, name: 'Rakip', elo: 1200 });
  assert.equal(await run({ oyuncu1: 'Rakip' }, reply), '⚔️ Rakip vs Atom');
  assert.equal(await run({ oyuncu1: 'Atom' }, () => P), 'Aynı Oyuncu');
  assert.equal(await run({ oyuncu1: 'Rakip' }, (q) => (q.startsWith('discord=') ? { ok: true, found: false } : P)), 'Hesabın Bağlı Değil');
});

test('/maç geçmiş menüsü detayı yalnız seçene açar; olmayan maç açıkça söylenir', async () => {
  const matches = [{ id: 42, winner: 'Atom', participantCount: 24, durationSecs: 4362, endedAt: 1784229165000 }];
  await withApi({
    matches: async () => ({ ok: true, matches }),
    matchDetail: async (id) => (Number(id) === 42
      ? { ok: true, match: matches[0], participants: [{ name: 'Atom', kills: 6, placement: 1, eloDelta: 25 }, { name: 'X', kills: 2 }] }
      : { ok: false, status: 404, error: 'match_not_found' }),
  }, async () => {
    const list = fakeInteraction({ options: options({ sub: 'geçmiş' }) });
    await command('maç').execute(list);
    const menu = list.sent[0].components[0].components[0];
    let flags;
    const pick = fakeInteraction({ customId: menu.custom_id, values: [menu.options[0].value], deferReply: async (o) => { flags = o.flags; } });
    await resolveComponent(menu.custom_id)(pick);
    assert.equal(flags, 64);
    assert.match(pick.sent[0].embeds[0].description, /🥇 \*\*Atom\*\* — 6 kill • \+25 ELO/);
    assert.doesNotMatch(pick.sent[0].embeds[0].description, /undefined/);
    const missing = fakeInteraction({ options: options({ sub: 'detay', 'maç-no': 999 }) });
    await command('maç').execute(missing);
    assert.equal(missing.sent[0].embeds[0].title, 'Maç Bulunamadı');
    assert.match(missing.sent[0].embeds[0].description, /#999/);
  });
});

test('maç detayı kalabalık maçta satır ortasından kırpılmaz', () => {
  const participants = Array.from({ length: 60 }, (_, i) => ({ name: `Oyuncu_${i}_uzunad`, team: 'takim-uzun', kills: 1, placement: i + 1, eloDelta: -12 }));
  const text = matchDetailEmbed(1, { match: { endedAt: 1 }, participants }).data.description;
  assert.match(text, /…ve 40 oyuncu daha$/);
});

test('program: sıradaki maç Türkiye saatine göre bulunur, gece yarısı kaymaz', () => {
  const now = Date.parse('2026-12-24T22:30:00Z'); // TR: 25 Aralık 01:30
  assert.equal(slotTime('21:00', now), Date.parse('2026-12-25T18:00:00Z'));
  assert.equal(slotTime('25:00', now), null);
  const slots = [{ time: '00:30', reserved: true, played: true }, { time: '21:00', reserved: true, host: 'Atom' }, { time: '16:00', reserved: true }];
  assert.equal(nextSlot(slots, now).time, '16:00');
  assert.equal(nextSlot([slots[0]], now), null);
  const e = scheduleEmbed({ slots }, now).data;
  assert.match(e.description, /Sıradaki maç <t:\d+:R>/);
  assert.doesNotMatch(e.footer.text, /boş slot/);
});

test('çekiliş kartı katılımda sayıyı günceller, tekrar tıklamada güncellemez', async () => {
  const id = giveaways.create('1', 'VIP', 1, Date.now() + 60_000, '5');
  const customId = `gw:join:${id}`;
  const first = fakeInteraction({ customId });
  await resolveComponent(customId)(first);
  const edit = first.sent.find((s) => s.kind === 'messageEdit');
  assert.equal(edit.embeds[0].fields.find((f) => f.name === 'Katılımcı').value, '1');
  const again = fakeInteraction({ customId });
  await resolveComponent(customId)(again);
  assert.ok(!again.sent.some((s) => s.kind === 'messageEdit'));
});

test('anket: 10 seçenek iki satıra bölünür, butonda metin yazar, kazanan işaretlenir', async () => {
  const names = Array.from({ length: 10 }, (_, i) => `Seçenek ${i + 1}`);
  let message;
  const i = fakeInteraction({
    options: options({ sub: 'başlat', soru: 'Hangisi?', seçenekler: names.join(';'), süre: '1sa' }),
    channel: { id: '1', send: async (p) => { message = wire(p); return { id: '9' }; } },
  });
  await command('anket').execute(i);
  assert.deepEqual(message.components.map((r) => r.components.length), [5, 5]);
  assert.equal(message.components[0].components[0].label, '1. Seçenek 1');
  const voteId = message.components[1].components[4].custom_id;
  const vote = fakeInteraction({ customId: voteId });
  await resolveComponent(voteId)(vote);
  assert.match(vote.sent.find((s) => s.kind === 'messageEdit').embeds[0].description, /1 oy \(%100\)[\s\S]*kapanıyor/);
  const final = pollResultEmbed(polls.get(Number(voteId.split(':')[2])), { final: true }).data.description;
  assert.match(final, /🏆 \*\*Seçenek 10\*\*/);
  assert.equal(final.match(/🏆/g).length, 1);
});

test('hoş geldin mesajı bağlantı butonlarıyla geçerli', () => {
  const user = { toString: () => '<@5>', displayAvatarURL: () => 'https://cdn.discordapp.com/a.png' };
  const p = wire(welcomePayload({ id: '5', user, guild: { id: config.guildId, memberCount: 10 } }));
  assert.deepEqual(p.components[0].components.map((b) => b.url),
    [`https://discord.com/channels/${config.guildId}/${config.linkChannelId}`, config.siteUrl]);
  assert.deepEqual(p.allowedMentions, { parse: [], users: ['5'] });
});

test('öneriler: önce başlayan adlar, tekrar yok, en çok 25', () => {
  assert.deepEqual(nameChoices(['xAtom', 'Atom', 'atom', 'Reis'], 'at').map((c) => c.value), ['Atom', 'xAtom']);
  assert.equal(nameChoices(Array.from({ length: 60 }, (_, i) => `p${i}`), '').length, 25);
});

test('öneriler: çevrimiçi listesi üyeye sızmaz, önbellek köprüyü yormaz', async () => {
  const calls = { top: 0, status: 0 };
  const s = createSuggester({
    statsTop: async () => { calls.top++; return { ok: true, players: [{ name: 'Lider' }] }; },
    status: async () => { calls.status++; return { ok: true, online: ['Gizli'] }; },
  });
  assert.deepEqual((await s.players('')).map((c) => c.value), ['Lider']);
  assert.equal(calls.status, 0);
  assert.deepEqual((await s.players('', { staff: true })).map((c) => c.value), ['Gizli', 'Lider']);
  await s.players('li');
  assert.equal(calls.top, 1);
});

test('öneriler: yavaş ya da hatalı köprü Discord süresini aşırmaz', async () => {
  const slow = createSuggester({ statsTop: () => new Promise(() => {}) }, { waitMs: 20 });
  assert.deepEqual(await slow.players(''), []);
  let calls = 0;
  const broken = createSuggester({ statsTop: async () => { calls++; throw new Error('x'); } });
  await broken.players('');
  assert.deepEqual(await broken.players(''), []);
  assert.equal(calls, 1, 'kapalı köprü her tuşta yoklanmamalı');
});
