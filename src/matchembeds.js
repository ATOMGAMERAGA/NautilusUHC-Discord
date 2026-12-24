import { baseEmbed, emptyEmbed, errEmbed, brandFooter, Colors, Assets } from './embeds.js';
import { formatSeconds, discordTime, clean, codeText } from './util.js';

/**
 * Maç programı, geçmişi ve detayı kartları — SAF modül. Yalnız plugin'in
 * /api/schedule, /api/matches ve /api/match/<id> yanıtlarını kullanır.
 */

/** "21:00" etiketinin bugünkü (Türkiye, sabit UTC+3) zamanı; geçersizse null. */
export function slotTime(label, now = Date.now()) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(label ?? '').trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  const day = new Date(now + 3 * 3_600_000).toISOString().slice(0, 10);
  return Date.parse(`${day}T${m[1].padStart(2, '0')}:${m[2]}:00+03:00`);
}

/** Sıradaki planlı maç; yoksa null. */
export function nextSlot(slots, now = Date.now()) {
  return (slots ?? [])
    .filter((s) => s.reserved && !s.played)
    .map((s) => ({ ...s, at: slotTime(s.time, now) }))
    .filter((s) => s.at != null && s.at > now)
    .sort((a, b) => a.at - b.at)[0] ?? null;
}

/** Program satırı: saat + durum, tek biçimde. */
export function slotLine(s) {
  const host = s.host ? ` • host **${clean(s.host, 30)}**` : '';
  const state = s.played ? `✅ başladı${host}` : s.reserved ? `📌 planlandı${host}` : '🟢 boş';
  return `**${clean(s.time ?? '?', 10)}** — ${state}`;
}

/** `/maç program` */
export function scheduleEmbed(res, now = Date.now()) {
  const slots = res?.slots ?? [];
  if (!slots.length) {
    return emptyEmbed('Bugün Planlı Maç Yok', 'Bugün için henüz bir maç planlanmadı.',
      'Yeni maçlar maç kanalında duyurulur. `/maç-bildirim` ile maç başlarken DM alabilirsin.');
  }
  const next = nextSlot(slots, now);
  return baseEmbed(Colors.info)
    .setTitle('📅 Bugünkü Maç Programı')
    .setDescription([
      next ? `⏳ Sıradaki maç ${discordTime(next.at, 'R')} (${discordTime(next.at, 't')})\n` : null,
      ...slots.map(slotLine),
    ].filter(Boolean).join('\n'))
    .setFooter(brandFooter('Listedeki saatler Türkiye saatidir'));
}

/** `/maç geçmiş` */
export function historyEmbed(matches) {
  if (!matches?.length) {
    return emptyEmbed('Henüz Maç Oynanmadı', 'Kayıtlı bir UHC maçı bulunmuyor.',
      'İlk maç oynandığında burada listelenecek.');
  }
  return baseEmbed(Colors.brand)
    .setTitle('📜 Son Maçlar')
    .setThumbnail(Assets.item.goldenApple)
    .setDescription(matches.map((m) =>
      `**#${m.id}** 🏆 **${clean(m.winner ?? '—', 60)}**\n`
      + `└ ${m.participantCount ?? '?'} oyuncu • ${formatSeconds(m.durationSecs ?? 0)} • ${discordTime(m.endedAt, 'R')}`)
      .join('\n'))
    .setFooter(brandFooter('Ayrıntı için aşağıdan bir maç seç'));
}

/** Var olmayan maç numarası. */
export function matchNotFoundEmbed(id) {
  return errEmbed(`**#${id}** numaralı bir maç kaydı yok.\nOynanan maçları \`/maç geçmiş\` ile listeleyebilirsin.`,
    'Maç Bulunamadı');
}

const MAX_PARTICIPANTS = 20;

/** `/maç detay` */
export function matchDetailEmbed(id, res) {
  const m = res?.match;
  if (!m) return matchNotFoundEmbed(id);
  const parts = res.participants ?? [];
  const embed = baseEmbed(Colors.brand)
    .setTitle(`🏆 Maç #${id} — ${codeText(m.winner ?? 'Kazanan yok', 60)}`)
    .setThumbnail(Assets.item.goldenApple);

  if (parts.length) {
    const place = (p) => (p.placement > 0 ? p.placement : Number.MAX_SAFE_INTEGER);
    const lines = [...parts].sort((a, b) => place(a) - place(b)).slice(0, MAX_PARTICIPANTS).map((p) => {
      const mark = ['🥇', '🥈', '🥉'][p.placement - 1] ?? (p.placement > 0 ? `\`${p.placement}.\`` : '`–`');
      const elo = p.eloDelta != null ? ` • ${p.eloDelta >= 0 ? '+' : ''}${p.eloDelta} ELO` : '';
      return `${mark} **${clean(p.name, 20)}**${p.team ? ` [${clean(p.team, 12)}]` : ''} — ${p.kills ?? 0} kill${elo}`;
    });
    if (parts.length > MAX_PARTICIPANTS) lines.push(`…ve ${parts.length - MAX_PARTICIPANTS} oyuncu daha`);
    embed.setDescription(lines.join('\n'));
  }

  embed.addFields(
    { name: 'Süre', value: formatSeconds(m.durationSecs ?? 0), inline: true },
    { name: 'Katılımcı', value: String(m.participantCount ?? '?'), inline: true },
    { name: 'Bitiş', value: discordTime(m.endedAt, 'f'), inline: true },
  );
  const best = Math.max(0, ...parts.map((p) => Number(p.kills) || 0));
  if (best > 0) {
    const names = parts.filter((p) => p.kills === best).slice(0, 3).map((p) => `**${clean(p.name, 20)}**`);
    embed.addFields({ name: 'En çok kill', value: `${names.join(', ')} (${best})`, inline: true });
  }
  embed.addFields(
    { name: 'Senaryolar', value: clean(m.scenarios || '—', 300), inline: false },
    { name: 'Seed', value: `\`${codeText(m.seed ?? '?', 24)}\``, inline: false },
  );
  return embed;
}
