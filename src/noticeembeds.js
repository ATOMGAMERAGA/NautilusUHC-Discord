import {
  baseEmbed, okEmbed, brandFooter, Colors, Assets, Brand,
} from './embeds.js';
import {
  clean, codeText, discordTime, longDuration,
} from './util.js';
import { ranks } from './ranks.js';
import { rankProgressLine, tierTag } from './visuals.js';
import { DIVIDER, hostLabel } from './matchannouncements.js';
import { skinHead } from './statsembeds.js';

/**
 * Komut yanıtı olmayan mesajlar: paneller, DM'ler ve köprüden gelen bildirimler.
 * discord.js'e doğrudan bağımlı değildir; testler `.data` üzerinden doğrular.
 *
 * Yazım kuralları:
 *  - İlk satır ne olduğunu söyler, son satır kişinin ne yapabileceğini.
 *  - Önerilen adım o kişi için gerçekten mümkün olmalıdır (yasaklanan biri
 *    sunucuda komut kullanamaz).
 *  - Bilinmeyen veri "—" ile doldurulmaz, satır hiç yazılmaz.
 */

/** Kullanıcı metnini alıntı bloğuna çevirir; her satır ayrı alıntılanır. */
export function quote(text, max = 900) {
  return clean(String(text ?? '').trim(), max).split(/\r?\n/).map((l) => `> ${l}`).join('\n');
}

/* ------------------------------------------------------------------ */
/* Hesap bağlama                                                       */
/* ------------------------------------------------------------------ */

/** Bağlama adımları — panel, /link ve hoş geldin mesajı aynı metni kullanır. */
export function linkSteps(where = 'Aşağıdaki **Hesap Bağla** butonuna bas ve kodu gir.') {
  return `**1.** Minecraft'ta \`${Brand.domain}\` adresine gir.\n`
    + '**2.** Sohbete `/link` yaz ve çıkan kodu kopyala.\n'
    + `**3.** ${where}`;
}

/** /admin dclinkgönder paneli. */
export function linkPanelEmbed() {
  return baseEmbed(Colors.brand)
    .setTitle('🔗 Minecraft Hesabını Bağla')
    .setThumbnail(Assets.item.enderPearl)
    .setImage(Assets.wordmarkScene)
    .setDescription('Maçlara katılmak ve istatistiklerini biriktirmek için hesabını bir kez bağlaman yeterli.')
    .addFields(
      { name: 'Nasıl bağlanır?', value: linkSteps() },
      {
        name: 'Kod çalışmadı mı?',
        value: 'Oyunda yeniden `/link` yaz ve **en son** gelen kodu kullan. Her kod tek kullanımlıktır.',
      },
      {
        name: 'Zaten bağladın mı?',
        value: '`/link` hangi hesaba bağlı olduğunu gösterir. Yanlışlık varsa `/destek aç` yaz.',
      },
    );
}

/** Kod doğrulandıktan sonra oyuncuya özel yanıt. */
export function linkedEmbed(mc) {
  return okEmbed(`Discord hesabın artık **${clean(mc, 30)}** ile bağlı. Maçlara katılabilirsin!`, '🔗 Hesap Bağlandı')
    .setThumbnail(skinHead(mc))
    .addFields({
      name: 'Sırada ne var?',
      value: '`/maç program` — sıradaki maçın saati\n'
        + '`/maç-bildirim` — maç açılınca sana DM gelsin\n'
        + '`/profil` — ELO ve istatistiklerin',
    });
}

/* ------------------------------------------------------------------ */
/* Destek ve rol panelleri                                             */
/* ------------------------------------------------------------------ */

/** /admin ticketpanel. `maxOpen` ayardan gelir; panel yanlış sınır yazmaz. */
export function ticketPanelEmbed({ maxOpen = 1 } = {}) {
  return baseEmbed(Colors.brand)
    .setTitle('🎫 Yardıma mı İhtiyacın Var?')
    .setThumbnail(Assets.mark)
    .setDescription('Aşağıdaki menüden konunu seç ve kısa formu doldur. '
      + 'Sana özel bir kanal açılır, yetkililer orada seninle ilgilenir.')
    .addFields(
      {
        name: 'Daha hızlı çözüm için',
        value: '• Ne olduğunu ve ne zaman olduğunu yaz.\n'
          + '• Minecraft adını ve varsa maç numarasını ekle.\n'
          + '• Ekran görüntüsünü veya videoyu açılan kanala at.',
      },
      {
        name: 'Bilmen gerekenler',
        value: '• Talebini yalnız sen ve yetkililer görür.\n'
          + `• Aynı anda en fazla **${maxOpen}** açık talebin olabilir.\n`
          + '• Talep kapanınca konuşmanın kaydı sana DM ile gelir.',
      },
    );
}

/** /admin rolpanel. `roles` Discord rolleri ya da metne çevrilebilen etiketlerdir. */
export function rolePanelEmbed(title, roles) {
  return baseEmbed(Colors.brand)
    .setTitle(clean(title, 200))
    .setDescription('Butona bas, rolü al. Aynı butona tekrar basarsan rol geri alınır.\n\n'
      + roles.map((r) => `• ${r}`).join('\n'));
}

/** Kapanan talebin sahibine giden DM. */
export function ticketClosedDm(ticket, { reason, messageCount, closedAt = Date.now(), askRating = false } = {}) {
  const e = baseEmbed(Colors.brand)
    .setTitle('🎫 Destek Talebin Kapandı')
    .setDescription(`**#${ticket.id}** — ${clean(ticket.subject ?? 'Destek talebi', 150)}`)
    .addFields(
      { name: 'Kapanış sebebi', value: quote(reason, 300) },
      { name: 'Açıldı', value: discordTime(ticket.created_at, 'f'), inline: true },
      { name: 'Kapandı', value: discordTime(closedAt, 'f'), inline: true },
    );
  if (messageCount > 0) e.addFields({ name: 'Mesaj', value: String(messageCount), inline: true });
  e.addFields({
    name: 'Konuşma kaydı',
    value: 'Tüm konuşma ekteki dosyada. Sorun devam ederse sunucuda `/destek aç` ile yeni talep açabilirsin.',
  });
  if (askRating) {
    e.addFields({ name: 'Nasıldı?', value: 'Aldığın desteği aşağıdan 1 ile 5 yıldız arasında puanla.' });
  }
  return e.setFooter(brandFooter(`Talep #${ticket.id}`));
}

/* ------------------------------------------------------------------ */
/* Ceza DM'leri                                                        */
/* ------------------------------------------------------------------ */

const APPEAL = {
  ban: 'Kararın hatalı olduğunu düşünüyorsan yetkililerden birine özel mesaj atabilirsin.',
  kick: 'Kararın hatalı olduğunu düşünüyorsan sunucuya tekrar katılıp `/destek aç` ile itiraz edebilirsin.',
  mute: 'Kararın hatalı olduğunu düşünüyorsan susturman bitince sunucuda `/destek aç` ile itiraz edebilirsin.',
  warn: 'Kararın hatalı olduğunu düşünüyorsan sunucuda `/destek aç` ile itiraz edebilirsin.',
};

const NO_REASON = 'Sebep belirtilmedi';

/**
 * Cezalandırılan üyeye giden DM.
 * @param {'ban'|'kick'|'mute'|'warn'|'softban'} kind
 * @param {{reason?:string, until?:number, durationMs?:number, total?:number}} opts
 */
export function punishmentDm(kind, { reason, until, durationMs, total } = {}) {
  const place = `**${Brand.community}** sunucusu`;
  const texts = {
    ban: ['🔨 Sunucudan Yasaklandın', until
      ? `${place}ndan **${longDuration(durationMs)}** süreyle yasaklandın.\n`
        + `Yasağın ${discordTime(until, 'R')} bitiyor. Sonra davet linkiyle tekrar katılabilirsin.`
      : `${place}ndan **kalıcı olarak** yasaklandın.`],
    kick: ['👢 Sunucudan Atıldın', `${place}ndan atıldın. Davet linkiyle tekrar katılabilirsin.`],
    softban: ['👢 Sunucudan Çıkarıldın',
      `${place}ndan çıkarıldın ve son mesajların silindi. Yasaklı değilsin, davet linkiyle tekrar katılabilirsin.`],
    mute: ['🔇 Susturuldun', `${place}nda **${longDuration(durationMs)}** süreyle susturuldun.\n`
      + `Susturman ${discordTime(until, 'R')} bitiyor.`],
    warn: ['⚠️ Uyarı Aldın', `${place}nda bir uyarı aldın. Toplam uyarın: **${total}**.`],
  };
  const [title, description] = texts[kind];
  const e = baseEmbed(kind === 'ban' ? Colors.danger : Colors.warn)
    .setTitle(title).setDescription(description).setTimestamp();
  if (reason && reason !== NO_REASON) e.addFields({ name: 'Sebep', value: quote(reason, 500) });
  return e.addFields({ name: 'İtiraz', value: APPEAL[kind === 'softban' ? 'kick' : kind] });
}

/** Yetkilinin kanalda gördüğü ceza onayı: cümle + etiketli satırlar. */
export function actionEmbed(title, sentence, { reason, until, total, note, caseId } = {}) {
  const lines = [];
  if (reason && reason !== NO_REASON) lines.push(`**Sebep:** ${clean(reason, 300)}`);
  if (until) lines.push(`**Bitiş:** ${discordTime(until, 'f')} (${discordTime(until, 'R')})`);
  if (total != null) lines.push(`**Toplam uyarı:** ${total}`);
  return okEmbed([sentence, lines.join('\n'), note].filter(Boolean).join('\n\n'), title)
    .setFooter(brandFooter(caseId && `Kayıt #${caseId}`));
}

/* ------------------------------------------------------------------ */
/* Oyundan gelen bildirimler                                           */
/* ------------------------------------------------------------------ */

/** /host mesaj — maç duyurularıyla aynı ayraçlı düzen. */
export function hostMessageEmbed(data = {}) {
  return baseEmbed(Colors.brand).setFooter(null)
    .setDescription('<:NautilusUHC:1546552489975873640> **Host Duyurusu**\n\n'
      + `${DIVIDER}\n\n${clean(data.message || '—', 3600)}\n\n${DIVIDER}\n\nHosted by ${hostLabel(data)}`)
    .setTimestamp();
}

/** Kademe adını ayarlı merdivendeki emojisiyle yazar. */
function namedTier(name) {
  const tier = ranks().find((r) => r.name === name);
  return tier ? tierTag(tier) : clean(name ?? '?', 20);
}

/** ELO kademesi değişti. */
export function tierChangeEmbed(data = {}) {
  const up = data.direction !== 'demote';
  const player = clean(data.player ?? '?', 30);
  const e = baseEmbed(up ? Colors.success : Colors.warn)
    .setTitle(up ? '📈 Küme Atladı' : '📉 Küme Düştü')
    .setDescription(`**${player}** ${up ? 'yeni kümesine yükseldi!' : 'bir alt kümeye indi.'}\n\n`
      + `${namedTier(data.oldTier)} → **${namedTier(data.newTier)}**`)
    .setTimestamp();
  if (data.player) e.setThumbnail(skinHead(data.player));
  if (Number.isFinite(data.elo)) {
    e.addFields(
      { name: 'ELO', value: `**${data.elo}**`, inline: true },
      { name: 'Sonraki küme', value: rankProgressLine(data.elo), inline: true },
    );
  }
  return e;
}

/** Oyun içi /report — yetkili kanalı. */
export function reportEmbed(data = {}) {
  const e = baseEmbed(Colors.danger)
    .setTitle('🚨 Oyuncu Raporu')
    .setDescription(`**${clean(data.reporter ?? '?', 30)}**, **${clean(data.reported ?? '?', 30)}** adlı oyuncuyu raporladı.`)
    .setTimestamp();
  if (data.reported) e.setThumbnail(skinHead(data.reported));
  if (data.reason) e.addFields({ name: 'Sebep', value: quote(data.reason, 500) });
  if (data.reported) {
    e.addFields({ name: 'Geçmiş cezaları', value: `\`/mcsicil oyuncu:${codeText(data.reported, 30)}\`` });
  }
  return e;
}

const MC_ACTIONS = {
  ban: ['🔨', 'Ban', Colors.danger],
  unban: ['🔓', 'Ban Kaldırıldı', Colors.success],
  mute: ['🔇', 'Susturma', Colors.warn],
  unmute: ['🔊', 'Susturma Kaldırıldı', Colors.success],
  kick: ['👢', 'Sunucudan Atıldı', Colors.warn],
  warn: ['⚠️', 'Uyarı', Colors.warn],
};

/** MC ceza türünün emojisi ve Türkçe adı (sicil listesi de kullanır). */
export function mcActionLabel(action) {
  const [emoji, label] = MC_ACTIONS[action] ?? ['•', clean(String(action ?? '?'), 20)];
  return { emoji, label };
}

/** Oyun içinde verilen ceza — yetkili kanalı. */
export function mcPunishmentEmbed(data = {}) {
  const { emoji, label } = mcActionLabel(data.action);
  const e = baseEmbed(MC_ACTIONS[data.action]?.[2] ?? Colors.warn)
    .setTitle(`${emoji} MC Ceza — ${label}`)
    .addFields(
      { name: 'Oyuncu', value: clean(data.player ?? '?', 30), inline: true },
      { name: 'Yetkili', value: clean(data.staff ?? '?', 30), inline: true },
    )
    .setTimestamp();
  if (data.player) e.setThumbnail(skinHead(data.player));
  if (data.action === 'ban' || data.action === 'mute') {
    e.addFields({ name: 'Süre', value: data.durationMs > 0 ? longDuration(data.durationMs) : 'Kalıcı', inline: true });
  }
  if (data.reason) e.addFields({ name: 'Sebep', value: quote(data.reason, 500) });
  return e;
}

/* ------------------------------------------------------------------ */
/* Hatırlatma ve çekiliş sonucu                                        */
/* ------------------------------------------------------------------ */

export function reminderEmbed({ message, createdAt } = {}) {
  const e = baseEmbed(Colors.info).setTitle('⏰ Hatırlatma').setDescription(quote(message, 1000));
  if (createdAt) e.addFields({ name: 'Kurduğun zaman', value: discordTime(createdAt, 'R') });
  return e;
}

export function giveawayResultEmbed(gw, winners, entryCount) {
  const e = baseEmbed(winners.length ? Colors.success : Colors.neutral)
    .setTitle('🎉 Çekiliş Sonuçlandı')
    .setDescription(winners.length
      ? `**${clean(gw.prize, 100)}** sahibini buldu!`
      : `**${clean(gw.prize, 100)}** çekilişine katılan olmadığı için kazanan çıkmadı.`)
    .setFooter(brandFooter(`Çekiliş #${gw.id}`, `${entryCount} katılımcı`))
    .setTimestamp();
  if (winners.length) {
    e.addFields(
      { name: winners.length > 1 ? 'Kazananlar' : 'Kazanan', value: winners.map((w) => `🏆 <@${w}>`).join('\n') },
      { name: 'Ödülünü almak için', value: `<@${gw.created_by}> ile iletişime geç.` },
    );
  }
  return e;
}
