import { baseEmbed, emptyEmbed, brandFooter, Colors, Assets } from './embeds.js';
import { rankFor, rankLabel } from './ranks.js';
import {
  progressBar, percent, rankProgressLine, placeMark, leader,
} from './visuals.js';
import { clean, codeText, discordTime } from './util.js';

/** Oynama süresi: "42 sa 10 dk". Veri yoksa null. */
function playtime(secs) {
  const total = Math.floor(Number(secs));
  if (!Number.isFinite(total) || total < 60) return null;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h ? `${h} sa ${m} dk` : `${m} dk`;
}

/**
 * /profil, /sıralama ve /karşılaştır kartları — SAF modül (yalnız embed).
 * Veri kaynağı plugin'in mevcut /api/stats/player ve /api/stats/top
 * uçlarıdır; yeni alan beklenmez, eksik alanlar güvenle 0/— sayılır.
 */

/** Skin görselleri ada göre (offline-mode adlar da çalışır; bilinmeyen → Steve). */
export const skinHead = (name) => `https://minotar.net/helm/${encodeURIComponent(name)}/128.png`;
export const skinBody = (name) => `https://mc-heads.net/body/${encodeURIComponent(name)}/right`;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function kd(kills, deaths) {
  const k = num(kills);
  const d = num(deaths);
  return d === 0 ? k.toFixed(2) : (k / d).toFixed(2);
}

/** Oyuncu yanıtını tek biçime getirir (eksik alan → 0). */
export function normalizeStats(res = {}) {
  const games = num(res.games);
  const wins = Math.min(num(res.wins), games || num(res.wins));
  return {
    name: String(res.name ?? '?'),
    elo: num(res.elo),
    peakElo: Math.max(num(res.peakElo), num(res.elo)),
    rank: res.rank ?? null,
    totalPlayers: res.totalPlayers ?? null,
    games,
    wins,
    losses: Math.max(0, games - wins),
    kills: num(res.kills),
    deaths: num(res.deaths),
    winStreak: num(res.winStreak),
    bestStreak: num(res.bestStreak),
    discordId: res.discordId ?? null,
  };
}

function penaltyLines(res) {
  const lines = [];
  for (const [key, icon, label] of [['ban', '🔨', 'Yasaklı'], ['mute', '🔇', 'Susturulmuş']]) {
    const p = res?.[key];
    if (!p) continue;
    lines.push(`${icon} **${label}** — ${clean(p.reason || 'sebep belirtilmemiş', 80)}`
      + (p.expiresAt > 0 ? ` (bitiş ${discordTime(p.expiresAt, 'R')})` : ' (kalıcı)'));
  }
  return lines;
}

/** /profil kartı. */
export function profileEmbed(res) {
  const s = normalizeStats(res);
  const tier = rankFor(s.elo);
  const winPct = percent(s.wins, s.games);
  const rankText = s.rank ? `Sıralama **#${s.rank}**${s.totalPlayers ? ` / ${s.totalPlayers}` : ''}` : 'Sıralama —';

  const embed = baseEmbed(tier.color ?? Colors.brand)
    .setAuthor({ name: `${codeText(s.name, 30)} • Oyuncu Profili`, iconURL: skinHead(s.name) })
    .setTitle(`${tier.emoji ?? '🏅'} ${s.elo} ELO — ${tier.name}`)
    .setDescription([
      rankText + (s.peakElo > s.elo ? ` • Zirve **${s.peakElo}**` : ''),
      rankProgressLine(s.elo),
    ].join('\n'))
    .setThumbnail(skinHead(s.name))
    .setImage(skinBody(s.name))
    .addFields(
      {
        name: '🏆 Maçlar',
        value: `Oynanan **${s.games}**\nGalibiyet **${s.wins}** · Mağlubiyet ${s.losses}\n`
          + `${progressBar(winPct, 100, 8)} %${winPct}`,
        inline: true,
      },
      {
        name: '🗡️ Dövüş',
        value: `Kill **${s.kills}** · Ölüm ${s.deaths}\nK/D **${kd(s.kills, s.deaths)}**\n`
          + `Maç başı kill **${s.games ? (s.kills / s.games).toFixed(1) : '0.0'}**`,
        inline: true,
      },
      {
        name: '🔥 Seri',
        value: `Güncel **${s.winStreak}**\nEn iyi **${s.bestStreak}**`,
        inline: true,
      },
    );

  const played = playtime(res?.playtimeSecs);
  if (played) embed.addFields({ name: '⏱️ Oynama Süresi', value: played, inline: true });
  if (s.discordId) embed.addFields({ name: '🔗 Discord', value: `<@${s.discordId}>`, inline: true });
  const flags = penaltyLines(res);
  if (flags.length) embed.addFields({ name: '⚠️ Aktif Cezalar', value: flags.join('\n'), inline: false });
  if (!s.games) embed.setFooter(brandFooter('İlk maçını oynayınca istatistikler dolmaya başlar'));
  return embed;
}

export const LEADERBOARD_TYPES = {
  elo: { title: '🏆 ELO Sıralaması', label: 'ELO', emoji: '🏆', thumb: Assets.item.goldenApple },
  wins: { title: '🥇 Galibiyet Sıralaması', label: 'Galibiyet', emoji: '🥇', thumb: Assets.item.goldenApple },
  kills: { title: '🗡️ Kill Sıralaması', label: 'Kill', emoji: '🗡️', thumb: Assets.item.diamondSword },
};

function leaderValue(p, by) {
  if (by === 'wins') return `**${num(p.wins)}** galibiyet`;
  if (by === 'kills') return `**${num(p.kills)}** kill`;
  return `**${num(p.elo)}** ELO · ${rankLabel(num(p.elo))}`;
}

/**
 * /sıralama kartı. `me` (isteğe bağlı) komutu kullananın bağlı profilidir;
 * varsa kendi yerini en altta görür.
 */
export function leaderboardEmbed(res, by = 'elo', me = null) {
  const type = LEADERBOARD_TYPES[by] ?? LEADERBOARD_TYPES.elo;
  const players = res?.players ?? [];
  if (!players.length) {
    return emptyEmbed('Tablo Henüz Boş', 'Sıralama için yeterli maç oynanmamış.',
      'İlk maçlar tamamlandığında tablo dolmaya başlar.');
  }
  const myName = me?.name ? String(me.name).toLowerCase() : null;
  const lines = players.map((p, i) => {
    const mine = myName && String(p.name).toLowerCase() === myName;
    const name = `**${clean(p.name, 20)}**${mine ? ' ← sen' : ''}`;
    return `${placeMark(i)} ${name} — ${leaderValue(p, by)}`;
  });
  const listed = myName && players.some((p) => String(p.name).toLowerCase() === myName);
  if (me && !listed) {
    const s = normalizeStats(me);
    const value = by === 'wins' ? `${s.wins} galibiyet` : by === 'kills' ? `${s.kills} kill` : `${s.elo} ELO`;
    lines.push('', `👤 **Sen:** ${clean(s.name, 20)} — ${value}`
      + (by === 'elo' && s.rank ? ` · ELO sırası **#${s.rank}**` : ''));
  }
  return baseEmbed(Colors.brand)
    .setTitle(type.title)
    .setThumbnail(type.thumb)
    .setDescription(lines.join('\n'))
    .setFooter(brandFooter(`İlk ${players.length}${res.totalPlayers ? ` / ${res.totalPlayers} oyuncu` : ''}`));
}

/** Kod bloğundaki sütun için sabit genişlik (sağa yaslı). */
const cell = (value, width) => codeText(value, width - 1).padStart(width);

/**
 * /karşılaştır kartı. Tablo tek kod bloğudur: yan yana embed alanları
 * telefonda alt alta düştüğü için satırlar birbirinden kopuyordu.
 * "Maç" satırı bilgi içindir; çok oynamış olmak üstünlük sayılmaz.
 */
export function compareEmbed(aRes, bRes) {
  const a = normalizeStats(aRes);
  const b = normalizeStats(bRes);
  const pct = (v) => `%${v}`;
  const rows = [
    { label: 'ELO', a: a.elo, b: b.elo },
    { label: 'Zirve ELO', a: a.peakElo, b: b.peakElo },
    { label: 'Maç', a: a.games, b: b.games, scored: false },
    { label: 'Galibiyet', a: a.wins, b: b.wins },
    { label: 'Kazanma', a: percent(a.wins, a.games), b: percent(b.wins, b.games), fmt: pct },
    { label: 'Kill', a: a.kills, b: b.kills },
    { label: 'Ölüm', a: a.deaths, b: b.deaths, lowerWins: true },
    { label: 'K/D', a: Number(kd(a.kills, a.deaths)), b: Number(kd(b.kills, b.deaths)), fmt: (v) => v.toFixed(2) },
    { label: 'En iyi seri', a: a.bestStreak, b: b.bestStreak },
  ];
  let aScore = 0;
  let bScore = 0;
  const lines = rows.map((row) => {
    const lead = row.scored === false ? 0 : leader(row.a, row.b, !row.lowerWins);
    if (lead < 0) aScore++;
    if (lead > 0) bScore++;
    const fmt = row.fmt ?? String;
    return `${row.label.padEnd(11)}${cell(fmt(row.a), 9)}${lead < 0 ? ' ◀' : '  '}`
      + `${cell(fmt(row.b), 9)}${lead > 0 ? ' ◀' : ''}`.trimEnd();
  });
  const header = `${''.padEnd(11)}${cell(a.name, 9)}  ${cell(b.name, 9)}`;
  const verdict = aScore === bScore
    ? `🤝 Başa baş: ikisi de **${aScore}** alanda önde.`
    : `👑 **${clean(aScore > bScore ? a.name : b.name, 30)}** önde: `
      + `**${Math.max(aScore, bScore)}** alana karşı **${Math.min(aScore, bScore)}**.`;
  return baseEmbed(Colors.brand)
    .setTitle(`⚔️ ${codeText(a.name, 20)} vs ${codeText(b.name, 20)}`)
    .setDescription(`**${clean(a.name, 30)}** ${rankLabel(a.elo)}\n**${clean(b.name, 30)}** ${rankLabel(b.elo)}\n\n`
      + `\`\`\`\n${[header, ...lines].join('\n')}\n\`\`\`\n${verdict}`)
    .setThumbnail(skinHead(aScore >= bScore ? a.name : b.name))
    .setFooter(brandFooter('◀ o alanda önde olanı gösterir'));
}
