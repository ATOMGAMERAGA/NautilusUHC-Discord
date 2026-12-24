import {
  SlashCommandBuilder, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  MessageFlags,
} from 'discord.js';
import { Tier } from '../permissions.js';
import {
  baseEmbed, emptyEmbed, bridgeErrorEmbed, brandFooter, Colors,
} from '../embeds.js';
import { mcapi } from '../mcapi.js';
import { casesOfPage, caseCount } from '../db.js';
import {
  profileEmbed, leaderboardEmbed, compareEmbed, LEADERBOARD_TYPES,
} from '../statsembeds.js';
import { suggestPlayers } from '../suggest.js';
import { clean, codeText, discordTime } from '../util.js';

const ACTION_LABELS = {
  ban: 'Ban', unban: 'Ban kaldırma', kick: 'Kick', mute: 'Susturma', unmute: 'Susturma kaldırma',
  warn: 'Uyarı', warn_delete: 'Uyarı silme', warn_clear: 'Uyarı temizleme',
  purge: 'Mesaj silme', mc_ban: 'MC ban', mc_unban: 'MC ban kaldırma', mc_mute: 'MC susturma',
  mc_unmute: 'MC susturma kaldırma', mc_kick: 'MC kick', mc_warn: 'MC uyarı',
  link_create: 'Hesap bağlama', link_delete: 'Bağlantı silme',
  softban: 'Softban', nick: 'Takma ad', note_add: 'Not', note_delete: 'Not silme',
  lockdown: 'Lockdown', lockdown_end: 'Lockdown bitişi',
  warn_auto_timeout: 'Otomatik susturma (uyarı eşiği)', warn_auto_ban: 'Otomatik ban (uyarı eşiği)',
  elorank_sync: 'Tier rol senkronu',
  ticket_open: 'Talep açıldı', ticket_close: 'Talep kapatıldı', ticket_reopen: 'Talep yeniden açıldı',
  ticket_claim: 'Talep üstlenildi', ticket_unclaim: 'Talep bırakıldı', ticket_assign: 'Talep atandı',
  ticket_priority: 'Talep önceliği', ticket_status: 'Talep durumu', ticket_note: 'Talep notu',
  ticket_rate: 'Talep değerlendirmesi',
};

/** Komut seçeneklerinden profil sorgusu kurar. */
function profileQuery({ mcName, user, self }) {
  if (mcName) return `name=${encodeURIComponent(mcName)}`;
  return `discord=${(user ?? self).id}`;
}

/** Bulunamayan profil için bağlama göre boş durum kartı. */
function notFoundEmbed({ mcName, user }) {
  if (mcName) {
    return emptyEmbed('Oyuncu Bulunamadı',
      `**${clean(mcName, 30)}** adına kayıtlı bir istatistik yok.`,
      'Adı doğru yazdığından emin ol; oyuncunun en az bir maç oynamış olması gerekir.');
  }
  if (user) return emptyEmbed('Hesap Bağlı Değil', `${user} henüz bir Minecraft hesabı bağlamamış.`);
  return emptyEmbed('Hesabın Bağlı Değil',
    'Profil oluşturmak için önce Minecraft hesabını bağlaman gerekiyor.',
    'Minecraft sunucusunda `/link` yaz, sonra Discord\'daki `/link` komutundaki adımları izle.');
}

async function profil(interaction) {
  const mcName = interaction.options.getString('oyuncu')?.trim();
  const user = interaction.options.getUser('kullanıcı');
  const res = await mcapi.statsPlayer(profileQuery({ mcName, user, self: interaction.user }));
  if (!res.ok) return interaction.editReply({ embeds: [bridgeErrorEmbed(res, { context: 'oyuncu profili' })] });
  if (!res.found) return interaction.editReply({ embeds: [notFoundEmbed({ mcName, user })] });
  return interaction.editReply({ embeds: [profileEmbed(res)] });
}

/** Sıralama türü butonları — yalnız komutu kullanan kişi değiştirebilir. */
export function leaderboardComponents(active, ownerId) {
  return [new ActionRowBuilder().addComponents(
    Object.entries(LEADERBOARD_TYPES).map(([key, t]) => new ButtonBuilder()
      .setCustomId(`siralama:${key}:${ownerId}`)
      .setLabel(t.label)
      .setEmoji(t.emoji)
      .setStyle(key === active ? ButtonStyle.Primary : ButtonStyle.Secondary)
      .setDisabled(key === active)),
  )];
}

/** Sıralama mesajını kurar (komut + buton ortak yolu). */
export async function leaderboardPayload(type, userId) {
  const by = LEADERBOARD_TYPES[type] ? type : 'elo';
  const [res, me] = await Promise.all([
    mcapi.statsTop(by, 10),
    mcapi.statsPlayer(`discord=${userId}`).catch(() => null),
  ]);
  if (!res.ok) {
    // Butonlar etkin kalır: köprü geri gelince aynı mesajdan tekrar denenir.
    return {
      embeds: [bridgeErrorEmbed(res, { context: 'liderlik tablosu' })],
      components: leaderboardComponents(null, userId),
    };
  }
  const mine = me?.ok && me.found ? me : null;
  return { embeds: [leaderboardEmbed(res, by, mine)], components: leaderboardComponents(by, userId) };
}

async function siralama(interaction) {
  const by = interaction.options.getString('tür') ?? 'elo';
  return interaction.editReply(await leaderboardPayload(by, interaction.user.id));
}

async function karsilastir(interaction) {
  const first = interaction.options.getString('oyuncu1', true).trim();
  const secondName = interaction.options.getString('oyuncu2')?.trim();
  if (secondName && secondName.toLowerCase() === first.toLowerCase()) {
    return interaction.editReply({
      embeds: [emptyEmbed('Aynı Oyuncu', 'Karşılaştırma için iki farklı oyuncu seç.')],
    });
  }
  const [a, b] = await Promise.all([
    mcapi.statsPlayer(`name=${encodeURIComponent(first)}`),
    mcapi.statsPlayer(secondName ? `name=${encodeURIComponent(secondName)}` : `discord=${interaction.user.id}`),
  ]);
  for (const res of [a, b]) {
    if (!res.ok) return interaction.editReply({ embeds: [bridgeErrorEmbed(res, { context: 'oyuncu karşılaştırma' })] });
  }
  if (!a.found) return interaction.editReply({ embeds: [notFoundEmbed({ mcName: first })] });
  if (!b.found) {
    return interaction.editReply({
      embeds: [notFoundEmbed(secondName ? { mcName: secondName } : {})],
    });
  }
  if (String(a.name).toLowerCase() === String(b.name).toLowerCase()) {
    return interaction.editReply({
      embeds: [emptyEmbed('Aynı Oyuncu', 'Kendini kendinle karşılaştıramazsın; `oyuncu2` seçeneğine başka bir ad yaz.')],
    });
  }
  return interaction.editReply({ embeds: [compareEmbed(a, b)] });
}

export default [
  {
    tier: Tier.MEMBER,
    data: new SlashCommandBuilder()
      .setName('profil')
      .setDescription('Bir oyuncunun ELO, rank ve maç istatistiklerini gösterir')
      .addStringOption((o) => o.setName('oyuncu').setDescription('Minecraft oyuncu adı').setAutocomplete(true))
      .addUserOption((o) => o.setName('kullanıcı').setDescription('Discord kullanıcısı (bağlı hesabı gösterilir)')),
    autocomplete: suggestPlayers,
    async execute(interaction) {
      await interaction.deferReply();
      return profil(interaction);
    },
  },

  {
    tier: Tier.MEMBER,
    data: new SlashCommandBuilder()
      .setName('sıralama')
      .setDescription('Liderlik tablosunu gösterir (ELO, galibiyet veya kill)')
      .addStringOption((o) => o.setName('tür').setDescription('Sıralama ölçütü')
        .addChoices(
          { name: 'ELO', value: 'elo' },
          { name: 'Galibiyet', value: 'wins' },
          { name: 'Kill', value: 'kills' },
        )),
    async execute(interaction) {
      await interaction.deferReply();
      return siralama(interaction);
    },
  },

  {
    tier: Tier.MEMBER,
    data: new SlashCommandBuilder()
      .setName('karşılaştır')
      .setDescription('İki oyuncunun istatistiklerini yan yana karşılaştırır')
      .addStringOption((o) => o.setName('oyuncu1').setDescription('Minecraft oyuncu adı').setRequired(true).setAutocomplete(true))
      .addStringOption((o) => o.setName('oyuncu2').setDescription('İkinci oyuncu (boş = senin bağlı hesabın)').setAutocomplete(true)),
    autocomplete: suggestPlayers,
    async execute(interaction) {
      await interaction.deferReply();
      return karsilastir(interaction);
    },
  },

  {
    tier: Tier.REHBER,
    data: new SlashCommandBuilder()
      .setName('sicil')
      .setDescription('Bir kullanıcının moderasyon geçmişini gösterir')
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
      .addUserOption((o) => o.setName('kullanıcı').setDescription('Kullanıcı').setRequired(true)),
    async execute(interaction) {
      const user = interaction.options.getUser('kullanıcı', true);
      const payload = sicilPayload(user.id, user.tag, 0);
      return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
    },
  },
];

/* ------------------------------------------------------------------ */
/* /sicil sayfalaması — components.js 'sicil' handler'ı da kullanır    */
/* ------------------------------------------------------------------ */

const SICIL_PAGE_SIZE = 10;

/** Sayfalı sicil embed'i + gezinme butonları. page 0 tabanlıdır. */
export function sicilPayload(userId, userTag, page) {
  const total = caseCount(userId);
  if (!total) {
    return {
      embeds: [emptyEmbed('Sicil Temiz', `<@${userId}> için kayıtlı bir moderasyon işlemi yok.`)],
      components: [],
    };
  }
  const pages = Math.max(1, Math.ceil(total / SICIL_PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), pages - 1);
  const cases = casesOfPage(userId, SICIL_PAGE_SIZE, safePage * SICIL_PAGE_SIZE);
  const lines = cases.map((c) => {
    const label = ACTION_LABELS[c.action] ?? c.action;
    const extra = [c.reason, c.detail].filter(Boolean).map((t) => clean(t, 60)).join(' • ');
    return `**#${c.id}** ${label} — ${discordTime(c.created_at, 'd')}${c.mod_id ? ` — <@${c.mod_id}>` : ''}`
      + (extra ? `\n└ ${extra}` : '');
  });
  const embed = baseEmbed(Colors.warn)
    .setTitle(`📋 Sicil — ${codeText(userTag ?? userId, 40)}`)
    .setDescription(lines.join('\n'))
    .setFooter(brandFooter(`Sayfa ${safePage + 1}/${pages}`, `${total} kayıt`));
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`sicil:${userId}:${safePage - 1}`).setLabel('Önceki')
      .setStyle(ButtonStyle.Secondary).setDisabled(safePage === 0),
    new ButtonBuilder().setCustomId(`sicil:${userId}:${safePage + 1}`).setLabel('Sonraki')
      .setStyle(ButtonStyle.Secondary).setDisabled(safePage >= pages - 1),
  );
  return { embeds: [embed], components: pages > 1 ? [row] : [] };
}
