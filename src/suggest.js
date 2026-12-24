import { mcapi } from './mcapi.js';
import { Tier, hasTier } from './permissions.js';

/**
 * Slash komutlarında oyuncu adı ve maç numarası önerileri.
 *
 * Discord otomatik tamamlamaya 3 saniye tanır, köprü ise 8 saniyeye kadar
 * bekleyebilir. Bu yüzden veri kısa süreli önbellekten verilir; taze veri
 * WAIT_MS içinde gelmezse eldeki (gerekirse boş) liste döner. Öneri yalnız
 * kolaylıktır: kullanıcı listede olmayan bir adı da yazabilir.
 */
const TTL_MS = 60_000;
const WAIT_MS = 1_500;
const MAX_CHOICES = 25;

export function createSuggester(api, { ttlMs = TTL_MS, waitMs = WAIT_MS, now = Date.now } = {}) {
  const cache = new Map();

  function cached(key, load) {
    const entry = cache.get(key) ?? { value: [], at: -Infinity, pending: null };
    cache.set(key, entry);
    if (now() - entry.at < ttlMs) return Promise.resolve(entry.value);
    entry.pending ??= Promise.resolve().then(load)
      .then((value) => { if (value) entry.value = value; })
      .catch(() => null)
      // Hata da TTL kadar saklanır: kapalı köprü her tuşta yeniden yoklanmaz.
      .finally(() => { entry.at = now(); entry.pending = null; });
    let timer;
    const timeout = new Promise((resolve) => { timer = setTimeout(resolve, waitMs); });
    return Promise.race([entry.pending, timeout]).then(() => { clearTimeout(timer); return entry.value; });
  }

  const ranked = () => cached('ranked', async () => {
    const res = await api.statsTop('elo', 25);
    return res.ok ? (res.players ?? []).map((p) => p.name) : null;
  });
  const online = () => cached('online', async () => {
    const res = await api.status();
    return res.ok ? (res.online ?? []) : null;
  });
  const punished = (type) => cached(`punished:${type}`, async () => {
    const res = await api.modList(type);
    return res.ok ? (res.entries ?? []).map((e) => e.player) : null;
  });
  const recent = () => cached('matches', async () => {
    const res = await api.matches(25);
    return res.ok ? (res.matches ?? []) : null;
  });

  return {
    /**
     * Çevrimiçi listesi /mconline ile aynı kademeye (Rehber+) tabidir; üyelere
     * yalnız herkese açık sıralamadaki adlar önerilir.
     */
    async players(typed, { staff = false } = {}) {
      const lists = await Promise.all(staff ? [online(), ranked()] : [ranked()]);
      return nameChoices(lists.flat(), typed);
    },
    async punished(type, typed) {
      return nameChoices(await punished(type), typed);
    },
    async matches(typed) {
      const q = String(typed ?? '').trim().toLowerCase();
      return (await recent())
        .filter((m) => !q || String(m.id).startsWith(q) || String(m.winner ?? '').toLowerCase().includes(q))
        .slice(0, MAX_CHOICES)
        .map((m) => ({ name: `#${m.id} • ${m.winner ?? 'Kazanan yok'} • ${m.participantCount ?? '?'} oyuncu`.slice(0, 100), value: m.id }));
    },
  };
}

/** Yazılana göre süzer: önce başlayan, sonra içeren adlar; tekrar yok. */
export function nameChoices(names, typed) {
  const q = String(typed ?? '').trim().toLowerCase();
  const seen = new Map();
  for (const raw of names) {
    const name = String(raw ?? '').trim();
    if (name && name.length <= 100 && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  }
  const hits = [...seen].filter(([key]) => key.includes(q));
  return [...hits.filter(([key]) => key.startsWith(q)), ...hits.filter(([key]) => !key.startsWith(q))]
    .slice(0, MAX_CHOICES).map(([, name]) => ({ name, value: name }));
}

export const suggest = createSuggester(mcapi);

/** Oyuncu adı alan komutların ortak autocomplete işleyicisi. */
export async function suggestPlayers(interaction) {
  const staff = hasTier(interaction.member, Tier.REHBER);
  return interaction.respond(await suggest.players(interaction.options.getFocused(), { staff }));
}
