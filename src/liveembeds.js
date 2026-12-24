import {
  baseEmbed, emptyEmbed, bridgeErrorEmbed, brandFooter, Colors, Assets, Brand,
} from './embeds.js';
import {
  formatSeconds, formatDuration, discordTime, clean, codeText,
} from './util.js';
import { progressBar } from './visuals.js';
import { mcActionLabel } from './noticeembeds.js';

/**
 * Köprü verisinden embed üreten SAF modül — yalnız embeds/util'e bağımlıdır,
 * discord.js'e doğrudan dokunmaz; testler EmbedShim ile `.data` üzerinden
 * doğrular. Komut dosyaları (mac.js/mc.js) ve statusboard.js bunları kullanır.
 *
 * Ortak tasarım dili:
 *  - Başlık kısa ve durumu söyler; en fazla tek anlamlı emoji taşır.
 *  - Alan adları süssüzdür; emoji yalnız DURUM işareti olarak kullanılır
 *    (🟢 çevrimiçi / 💀 elenmiş gibi).
 *  - Bilgi önem sırasına göre dizilir: önce "ne oluyor", sonra ayrıntı.
 *  - Boş sonuçlar "yok" demez; bağlamı ve sıradaki adımı gösterir.
 */

/** Oyuncu adı listesini kod aralıklı, limite sığan tek satıra çevirir. */
export function nameList(names, { limit = 40, max = 1000 } = {}) {
  const list = (names ?? []).slice(0, limit).map((n) => `\`${codeText(n, 20)}\``).join(' ');
  const rest = (names?.length ?? 0) - limit;
  const suffix = rest > 0 ? ` +${rest}` : '';
  return `${list}${suffix}`.slice(0, max);
}

/** Satırları alan sınırına sığan parçalara böler; hiçbir satır yarım kesilmez. */
export function chunkLines(items, separator, max = 1000) {
  const chunks = [];
  for (const item of items) {
    const last = chunks.length - 1;
    const joined = last >= 0 ? `${chunks[last]}${separator}${item}` : null;
    if (joined != null && joined.length <= max) chunks[last] = joined;
    else chunks.push(item);
  }
  return chunks;
}

/** Alıntı satırına girecek metin tek satır kalır. */
const oneLine = (text) => String(text).replace(/\s+/g, ' ').trim();

/** Sağlık göstergesi noktası. */
const dot = (ok, warn = false) => (ok ? '🟢' : warn ? '🟡' : '🔴');

/** "▰▰▰▱▱ 9/16 hayatta" — canlı maç özet satırı. */
export function aliveLine(alive, total) {
  const a = Number(alive);
  const t = Number(total);
  if (!Number.isFinite(a) || !Number.isFinite(t) || t <= 0) return null;
  return `${progressBar(a, t)} **${a}** / ${t} oyuncu hayatta`;
}

/** `/maç canlı`: sunucu + aktif maç durumunun canlı skorboardu. */
export function liveMatchEmbed(status, current, { now = Date.now() } = {}) {
  if (!status?.ok) return bridgeErrorEmbed(status, { context: 'sunucu durumu' });

  const match = status.match ?? {};
  if (!match.active) {
    return emptyEmbed(
      'Aktif Maç Yok',
      `Şu anda devam eden bir UHC maçı bulunmuyor. Sunucuda **${status.count ?? 0}** oyuncu çevrimiçi.`,
      'Sonraki maç saatlerini `/maç program` ile görebilirsin.',
    );
  }

  const summary = [
    aliveLine(match.aliveCount, match.participantCount),
    `⏱️ Maç süresi **${formatSeconds(match.elapsedSecs ?? 0)}**`,
  ].filter(Boolean).join('\n');

  const e = baseEmbed(Colors.success)
    .setTitle('⚔️ Canlı Maç')
    .setDescription(summary)
    .setThumbnail(Assets.item.diamondSword)
    .addFields(
      { name: 'Aşama', value: clean(match.state ?? '—', 40), inline: true },
    );

  if (match.secondsUntilPvp > 0) {
    e.addFields({ name: "PvP'ye Kalan", value: discordTime(now + match.secondsUntilPvp * 1000, 'R'), inline: true });
  }
  if (match.secondsUntilHeal > 0) {
    e.addFields({ name: "Heal'e Kalan", value: discordTime(now + match.secondsUntilHeal * 1000, 'R'), inline: true });
  }
  if (match.borderSize != null) {
    e.addFields({ name: 'Border', value: `±${match.borderSize}`, inline: true });
  }
  if (match.teamSize != null) {
    e.addFields({ name: 'Mod', value: match.teamSize > 1 ? `To${match.teamSize}` : 'FFA (Solo)', inline: true });
  }
  if (match.scenarios?.length) {
    e.addFields({ name: 'Senaryolar', value: clean(match.scenarios.join(', '), 300), inline: false });
  }

  const alive = current?.ok ? current.alive : null;
  if (alive?.length) {
    e.addFields({ name: `Hayatta Kalanlar (${alive.length})`, value: nameList(alive) });
  }
  return e.setFooter(brandFooter('Yenile butonuyla güncel durumu al')).setTimestamp(new Date(now));
}

/** `/takımlar`: aktif maç takım kadroları. */
export function teamsEmbed(res) {
  if (!res?.ok) return bridgeErrorEmbed(res, { context: 'takım listesi' });

  const teams = res.teams ?? [];
  if (res.ffa || !teams.length) {
    return res.ffa
      ? emptyEmbed('Takım Yok', 'Bu maç **FFA (solo)** oynanıyor — takım kadrosu bulunmuyor.')
      : emptyEmbed('Takım Yok', 'Henüz kurulmuş bir takım yok.',
        'Oyun içinde `/team invite <oyuncu>` ile takım kurabilirsin.');
  }

  const e = baseEmbed(Colors.brand)
    .setTitle(`👥 Takımlar — To${res.teamSize ?? '?'}`)
    .setDescription(`${teams.length} takım sahada.`);
  for (const t of teams.slice(0, 24)) {
    const members = (t.members ?? []).map((m) => `${m.alive ? '🟢' : '💀'} ${clean(m.name, 20)}`
      + `${t.leaderName === m.name ? ' 👑' : ''}${m.online ? '' : ' (çevrimdışı)'}`).join('\n') || '*boş*';
    e.addFields({ name: `${clean(t.id, 20)}`, value: members, inline: true });
  }
  return e;
}

/** `/senaryolar`: kayıtlı tüm senaryolar (aktifler işaretli). */
export function scenariosEmbed(res) {
  if (!res?.ok) return bridgeErrorEmbed(res, { context: 'senaryo listesi' });

  const list = res.scenarios ?? [];
  if (!list.length) {
    return emptyEmbed('Senaryo Yok', 'Sunucuda tanımlı bir senaryo bulunmuyor.');
  }
  const active = list.filter((s) => s.active);
  const passive = list.filter((s) => !s.active);
  const described = (s) => `**${clean(s.name, 40)}**${s.lore ? ` — ${clean(s.lore, 120)}` : ''}`;
  const e = baseEmbed(active.length ? Colors.success : Colors.brand)
    .setTitle('🎲 Senaryolar')
    .setDescription(active.length
      ? `Şu anda **${active.length}** senaryo açık.`
      : 'Şu anda açık senaryo yok.')
    .setFooter(brandFooter(`${list.length} senaryo`));
  // Uzun liste birden çok alana yayılır; devam alanlarının başlığı boştur.
  const section = (name, lines, separator) => e.addFields(
    chunkLines(lines, separator).map((value, i) => ({ name: i ? '\u200b' : name, value })),
  );
  if (active.length) section(`✅ Açık (${active.length})`, active.map((s) => `• ${described(s)}`), '\n');
  if (passive.some((s) => s.lore)) {
    section(`▫️ Kapalı (${passive.length})`, passive.map((s) => `• ${described(s)}`), '\n');
  } else if (passive.length) {
    // Açıklama gelmiyorsa sıkışık etiket listesi daha okunur.
    section(`▫️ Kapalı (${passive.length})`, passive.map((s) => `\`${codeText(s.name, 40)}\``), ' ');
  }
  return e;
}

/** `/sıra`: maç katılım kuyruğu. */
export function queueEmbed(res) {
  if (!res?.ok) return bridgeErrorEmbed(res, { context: 'maç kuyruğu' });

  const players = res.players ?? [];
  const e = baseEmbed(players.length ? Colors.info : Colors.neutral)
    .setTitle(`📋 Maç Kuyruğu — ${res.size ?? players.length} oyuncu`)
    .setDescription(players.length
      ? nameList(players, { limit: 100, max: 3800 })
      : 'Kuyruk boş. Oyun içinde `/maç katıl` yazarak sıraya girebilirsin.');
  // Yalnız oyuncunun uyması gereken şartlar yazılır.
  const rules = [
    res.requireLink && { name: 'Hesap bağlama', value: 'Zorunlu', inline: true },
    res.requireJoin && { name: 'Kayıt şartı', value: 'Zorunlu (`/maç katıl`)', inline: true },
  ].filter(Boolean);
  return rules.length ? e.addFields(rules) : e;
}

/** `/sunucuperf`: TPS/MSPT/bellek/uptime. */
export function perfEmbed(res) {
  if (!res?.ok) return bridgeErrorEmbed(res, { context: 'sunucu performansı' });

  const tps = res.tps ?? {};
  const m1 = tps.m1 ?? 0;
  const mem = res.memory ?? {};
  return baseEmbed(m1 >= 19.5 ? Colors.success : m1 >= 17 ? Colors.warn : Colors.danger)
    .setTitle('📈 Sunucu Performansı')
    .addFields(
      {
        name: 'TPS (1dk / 5dk / 15dk)',
        value: `${dot(m1 >= 19.5, m1 >= 17)} ${tps.m1 ?? '?'} / ${tps.m5 ?? '?'} / ${tps.m15 ?? '?'}`,
        inline: false,
      },
      { name: 'MSPT', value: `${res.mspt ?? '?'} ms`, inline: true },
      { name: 'Bellek', value: `${mem.usedMb ?? '?'} / ${mem.maxMb ?? '?'} MB`, inline: true },
      { name: 'Uptime', value: formatSeconds(res.uptimeSecs ?? 0), inline: true },
      { name: 'Çevrimiçi', value: String(res.onlineCount ?? '?'), inline: true },
    )
    .setTimestamp();
}

/** `/mcsicil`: oyuncunun kalıcı MC ceza geçmişi. */
export function modHistoryEmbed(player, res) {
  if (!res?.ok) return bridgeErrorEmbed(res, { context: 'MC ceza geçmişi' });

  const entries = res.entries ?? [];
  if (!entries.length) {
    return emptyEmbed(`Sicil Temiz — ${clean(player, 30)}`,
      'Bu oyuncunun Minecraft tarafında kayıtlı bir cezası bulunmuyor.');
  }
  return baseEmbed(Colors.warn)
    .setTitle(`📜 MC Sicil — ${clean(player, 30)}`)
    .setDescription(entries.slice(0, 20).map((r) => {
      const dur = r.durationMs > 0 ? ` (${formatDuration(r.durationMs)})` : '';
      const { emoji, label } = mcActionLabel(r.action);
      return `${emoji} **${label}**${dur} • ${discordTime(r.createdAt, 'd')} • ${clean(r.staff ?? '?', 25)}`
        + (r.reason ? `\n> ${clean(oneLine(r.reason), 90)}` : '');
    }).join('\n'))
    .setFooter({
      text: entries.length > 20
        ? `İlk 20 kayıt • toplam ${entries.length} • ${Brand.community}`
        : `${entries.length} kayıt • ${Brand.community}`,
      iconURL: Assets.mark,
    });
}

/** `/mcbanlist` & `/mcmutelist`: aktif ceza listesi. */
export function modListEmbed(res) {
  if (!res?.ok) return bridgeErrorEmbed(res, { context: 'MC ceza listesi' });

  const entries = res.entries ?? [];
  const isBan = res.type !== 'mute';
  if (!entries.length) {
    return emptyEmbed(isBan ? 'Aktif Ban Yok' : 'Aktif Susturma Yok',
      isBan
        ? 'Minecraft sunucusunda şu anda yasaklı oyuncu bulunmuyor.'
        : 'Minecraft sunucusunda şu anda susturulmuş oyuncu bulunmuyor.');
  }
  const e = baseEmbed(isBan ? Colors.danger : Colors.warn)
    .setTitle(`${isBan ? '🔨 Aktif Banlar' : '🔇 Aktif Susturmalar'} — ${entries.length}`)
    .setDescription(entries.slice(0, 20).map((r) => {
      const expiry = r.expiresAt > 0 ? `${discordTime(r.expiresAt, 'R')} bitiyor` : 'kalıcı';
      return `**${clean(r.player, 25)}** • ${expiry} • ${clean(r.staff ?? '?', 20)}`
        + (r.reason ? `\n> ${clean(oneLine(r.reason), 90)}` : '');
    }).join('\n'));
  if (entries.length > 20) {
    e.setFooter({ text: `İlk 20 gösteriliyor • toplam ${entries.length} • ${Brand.community}`, iconURL: Assets.mark });
  }
  return e;
}

/**
 * Durum panosu (60 sn'de bir düzenlenen sabit mesaj).
 *
 * Dashboard mantığı: bir bakışta sunucu ayakta mı, kaç kişi var, maç var mı.
 * Teknik tanı ekranı DEĞİLDİR — ayrıntılı sağlık için /sağlık kullanılır.
 * Zaman damgası "son güncelleme" anlamı taşıdığı için burada bilerek vardır
 * (statusboard.js hash'inde hariç tutulur, boşuna edit üretmez).
 */
export function statusBoardEmbed(status, perf) {
  if (!status?.ok) {
    return baseEmbed(Colors.danger)
      .setTitle('🔌 Sunucuya Ulaşılamıyor')
      .setDescription('Minecraft sunucusuyla bağlantı kurulamadı. '
        + 'Bağlantı geri geldiğinde bu pano kendini günceller.')
      .setTimestamp();
  }

  const match = status.match ?? {};
  const e = baseEmbed(match.active ? Colors.success : Colors.brand)
    .setTitle(`🌊 ${Brand.community} — Canlı Durum`)
    .addFields(
      { name: 'Sunucu', value: '🟢 Çevrimiçi', inline: true },
      { name: 'Oyuncular', value: String(status.count ?? 0), inline: true },
      { name: 'Maç', value: match.active ? `⚔️ ${clean(match.state ?? 'devam ediyor', 30)}` : '💤 Aktif maç yok', inline: true },
    );
  if (!match.active) {
    e.setDescription('Sıradaki maçın saati için `/maç program` yaz. Maç açılınca DM almak için `/maç-bildirim` kullan.');
  }
  if (match.active) {
    const bar = aliveLine(match.aliveCount, match.participantCount);
    if (bar) e.setDescription(bar);
    e.addFields(
      { name: 'Geçen Süre', value: formatSeconds(match.elapsedSecs ?? 0), inline: true },
      { name: 'Border', value: match.borderSize != null ? `±${match.borderSize}` : '—', inline: true },
    );
  }
  if (perf?.ok) {
    const m1 = perf.tps?.m1 ?? 0;
    e.addFields({
      name: 'Performans',
      value: `${dot(m1 >= 19.5, m1 >= 17)} TPS ${perf.tps?.m1 ?? '?'} • ${perf.mspt ?? '?'} ms • `
        + `${perf.memory?.usedMb ?? '?'}/${perf.memory?.maxMb ?? '?'} MB`,
      inline: false,
    });
  }
  e.addFields({ name: 'Sunucu adresi', value: `\`${Brand.domain}\``, inline: false })
    .setFooter({ text: `Otomatik güncellenir • ${Brand.community}`, iconURL: Assets.mark })
    .setTimestamp();
  return e;
}
