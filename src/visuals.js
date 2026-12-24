import { ranks } from './ranks.js';

/**
 * Embed'lerde kullanılan küçük, saf görsel yardımcılar: ilerleme çubukları,
 * kademe ilerlemesi ve yüzde biçimleri. discord.js'e bağımlı değildir;
 * testler doğrudan çağırır.
 */

/** Discord'da her temada okunan blok çubuk: ▰▰▰▱▱. */
export function progressBar(value, max, width = 10) {
  const size = Math.max(1, Math.floor(width));
  const ratio = Number.isFinite(value) && Number.isFinite(max) && max > 0
    ? Math.min(1, Math.max(0, value / max)) : 0;
  const filled = Math.round(ratio * size);
  return '▰'.repeat(filled) + '▱'.repeat(size - filled);
}

/** 0–100 arası tam sayı yüzde; payda 0 ise 0. */
export function percent(part, whole) {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return 0;
  return Math.round(Math.min(1, Math.max(0, part / whole)) * 100);
}

/**
 * Oyuncunun bulunduğu kademe, bir sonraki kademe ve aradaki ilerleme.
 * En üst kademede `next` null'dır.
 * @returns {{ current, next, toNext: number, ratio: number }}
 */
export function rankProgress(elo, ladder = ranks()) {
  const value = Number(elo) || 0;
  const asc = [...ladder].sort((a, b) => a.min - b.min);
  let index = 0;
  for (let i = 0; i < asc.length; i++) if (value >= asc[i].min) index = i;
  const current = asc[index];
  const next = asc[index + 1] ?? null;
  if (!next) return { current, next: null, toNext: 0, ratio: 1 };
  const span = next.min - current.min;
  const ratio = span > 0 ? Math.min(1, Math.max(0, (value - current.min) / span)) : 1;
  return { current, next, toNext: Math.max(0, next.min - value), ratio };
}

/** "💎 Elmas" gibi kademe etiketi. */
export function tierTag(tier) {
  return tier ? `${tier.emoji ?? ''} ${tier.name}`.trim() : '—';
}

/** Profil/karşılaştırma için tek satırlık kademe ilerlemesi. */
export function rankProgressLine(elo, ladder = ranks()) {
  const p = rankProgress(elo, ladder);
  if (!p.next) return `${progressBar(1, 1)} **En üst kademe** — ${tierTag(p.current)}`;
  return `${progressBar(p.ratio, 1)} **${p.toNext}** ELO kaldı → ${tierTag(p.next)}`;
}

/** Sıralama madalyası ya da hizalı sıra numarası. */
export function placeMark(index) {
  return ['🥇', '🥈', '🥉'][index] ?? `\`${String(index + 1).padStart(2, ' ')}.\``;
}

/** Hangisi önde: -1 ilk değer, 1 ikinci değer, 0 eşit/karşılaştırılamaz. */
export function leader(a, b, higherIsBetter = true) {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return 0;
  return (a > b) === higherIsBetter ? -1 : 1;
}
