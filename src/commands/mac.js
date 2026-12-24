import {
  SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  StringSelectMenuBuilder,
} from 'discord.js';
import { Tier, hasTier } from '../permissions.js';
import {
  baseEmbed, errEmbed, emptyEmbed, bridgeErrorEmbed, Colors, Assets,
} from '../embeds.js';
import { mcapi } from '../mcapi.js';
import {
  liveMatchEmbed, teamsEmbed, scenariosEmbed, queueEmbed,
} from '../liveembeds.js';
import {
  scheduleEmbed, historyEmbed, matchDetailEmbed, matchNotFoundEmbed, nextSlot, slotLine,
} from '../matchembeds.js';
import { suggest, suggestPlayers } from '../suggest.js';
import {
  formatSeconds, trDateTime, clean, codeText,
} from '../util.js';

/** "IRON_SWORD" -> "Iron Sword" */
function pretty(materialName) {
  return String(materialName ?? '?')
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function itemLine(item) {
  let line = `${item.amount > 1 ? `${item.amount}× ` : ''}${pretty(item.type)}`;
  if (item.name) line += ` "${clean(item.name, 40)}"`;
  if (item.enchants?.length) line += ` (${item.enchants.join(', ')})`;
  if (item.durability) line += ` [${item.durability}]`;
  return line;
}

/** Renders a slot-indexed item list into grouped, readable sections. */
function renderInventory(items) {
  const groups = { armor: [], offhand: [], hotbar: [], main: [] };
  for (const item of items ?? []) {
    if (item.slot >= 36 && item.slot <= 39) groups.armor.push(item);
    else if (item.slot === 40) groups.offhand.push(item);
    else if (item.slot >= 0 && item.slot <= 8) groups.hotbar.push(item);
    else groups.main.push(item);
  }
  const section = (list) => (list.length ? list.map((i) => `• ${itemLine(i)}`).join('\n') : '*boş*');
  return [
    { name: 'Zırh & Ek El', value: section([...groups.armor, ...groups.offhand]), inline: false },
    { name: 'Hotbar (1-9)', value: section(groups.hotbar), inline: false },
    { name: 'Envanter', value: section(groups.main), inline: false },
  ];
}

/** `/maç canlı` yenile butonu — components.js 'mac:yenile' handler'ı da kullanır. */
export function liveComponents() {
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('mac:yenile').setLabel('Yenile').setEmoji('🔄')
      .setStyle(ButtonStyle.Secondary),
  )];
}

/** Canlı maç embed'ini taze veriyle kurar (komut + yenile butonu ortak yolu). */
export async function buildLivePayload() {
  const status = await mcapi.status();
  const current = status.ok && status.match?.active ? await mcapi.currentMatch() : null;
  return { embeds: [liveMatchEmbed(status, current)], components: liveComponents() };
}

async function macCanli(interaction) {
  return interaction.editReply(await buildLivePayload());
}

async function macBilgi(interaction) {
  const res = await mcapi.currentMatch();
  if (!res.ok) return interaction.editReply({ embeds: [bridgeErrorEmbed(res, { context: 'aktif maç' })] });

  if (!res.active) {
    const sched = await mcapi.schedule();
    const slots = sched.ok ? sched.slots ?? [] : [];
    const embed = emptyEmbed('Aktif Maç Yok', 'Şu anda devam eden bir UHC maçı bulunmuyor.',
      slots.length ? null : 'Yeni maçlar maç kanalında duyurulur.');
    if (slots.length) {
      const next = nextSlot(slots);
      embed.addFields({
        name: next ? `Bugünkü program (sıradaki ${clean(next.time, 10)})` : 'Bugünkü program',
        value: slots.map(slotLine).join('\n'),
      });
    }
    return interaction.editReply({ embeds: [embed] });
  }
  // Aynı kart: /maç bilgi ve /maç canlı iki farklı görünüm üretmez.
  return interaction.editReply({
    embeds: [liveMatchEmbed({ ok: true, match: { ...res, active: true } }, res)],
    components: liveComponents(),
  });
}

async function macProgram(interaction) {
  const res = await mcapi.schedule();
  if (!res.ok) return interaction.editReply({ embeds: [bridgeErrorEmbed(res, { context: 'maç programı' })] });
  return interaction.editReply({ embeds: [scheduleEmbed(res)] });
}

/** Son maçlar için ayrıntı menüsü — components.js 'mac:detay' karşılar. */
export function historyComponents(matches) {
  if (!matches?.length) return [];
  return [new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('mac:detay').setPlaceholder('Ayrıntısını görmek için maç seç')
      .addOptions(matches.slice(0, 25).map((m) => ({
        label: `#${m.id} • ${codeText(m.winner ?? 'Kazanan yok', 60)}`,
        description: `${m.participantCount ?? '?'} oyuncu • ${formatSeconds(m.durationSecs ?? 0)}`,
        value: String(m.id),
      }))),
  )];
}

async function macGecmis(interaction) {
  const res = await mcapi.matches(10);
  if (!res.ok) return interaction.editReply({ embeds: [bridgeErrorEmbed(res, { context: 'maç geçmişi' })] });
  const matches = res.matches ?? [];
  return interaction.editReply({ embeds: [historyEmbed(matches)], components: historyComponents(matches) });
}

/** Maç detayı (komut + geçmiş menüsü ortak yolu). */
export async function matchDetailPayload(id) {
  const res = await mcapi.matchDetail(id);
  if (!res.ok) {
    // Plugin olmayan maçta 404 match_not_found döner; genel hata yerine
    // kullanıcıya hangi numarayı yazdığını ve nereye bakacağını söyleriz.
    return { embeds: [res.status === 404 ? matchNotFoundEmbed(id) : bridgeErrorEmbed(res, { context: 'maç detayı' })] };
  }
  return { embeds: [matchDetailEmbed(id, res)] };
}

async function macDetay(interaction) {
  return interaction.editReply(await matchDetailPayload(interaction.options.getInteger('maç-no', true)));
}

async function macEnvanter(interaction) {
  if (!hasTier(interaction.member, Tier.REHBER)) {
    return interaction.editReply({
      embeds: [errEmbed('Envanter kayıtlarını yalnızca yetkililer görüntüleyebilir.', 'Yetki Gerekli')],
    });
  }
  const id = interaction.options.getInteger('maç-no', true);
  const player = interaction.options.getString('oyuncu', true).trim();
  const res = await mcapi.matchInventory(id, player);
  if (!res.ok) return interaction.editReply({ embeds: [bridgeErrorEmbed(res, { context: 'envanter kaydı' })] });

  if (!res.found) {
    return interaction.editReply({
      embeds: [errEmbed(`**#${id}** numaralı maçta **${clean(player, 30)}** için envanter kaydı yok.\n`
        + 'Oyuncu adını ve maç numarasını kontrol et.', 'Kayıt Bulunamadı')],
    });
  }
  const capture = res.reason === 'death' ? 'ölüm anında' : 'maç sonunda (hayatta)';
  const embed = baseEmbed(Colors.info)
    .setTitle(`🎒 Envanter — ${clean(res.name, 30)}`)
    .setThumbnail(Assets.item.diamondChestplate)
    .setDescription(`Maç **#${id}** • ${capture} • ${trDateTime(res.capturedAt)}`)
    .addFields(
      { name: 'Can', value: `${(res.health ?? 0).toFixed(1)} / 20`, inline: true },
      { name: 'Açlık', value: `${res.food ?? 0} / 20`, inline: true },
      { name: 'Seviye', value: `${res.level ?? 0} (${res.totalExperience ?? 0} XP)`, inline: true },
      ...renderInventory(res.items),
    );
  const ender = res.enderChest ?? [];
  if (ender.length) {
    embed.addFields({ name: 'Ender Sandığı', value: ender.map((i) => `• ${itemLine(i)}`).join('\n') });
  }
  return interaction.editReply({ embeds: [embed] });
}

export default [
  {
    tier: Tier.MEMBER,
    data: new SlashCommandBuilder()
      .setName('maç')
      .setDescription('Maç durumu, program ve geçmiş kayıtları')
      .addSubcommand((s) => s.setName('bilgi').setDescription('Aktif maçın durumunu gösterir'))
      .addSubcommand((s) => s.setName('canlı').setDescription('Canlı maç panosunu açar (yenilenebilir)'))
      .addSubcommand((s) => s.setName('program').setDescription('Bugünkü maç saatlerini gösterir'))
      .addSubcommand((s) => s.setName('geçmiş').setDescription('Son oynanan maçları listeler'))
      .addSubcommand((s) => s.setName('detay').setDescription('Bir maçın sonucunu ve sıralamasını gösterir')
        .addIntegerOption((o) => o.setName('maç-no').setDescription('Maç numarası').setRequired(true).setAutocomplete(true)))
      .addSubcommand((s) => s.setName('envanter').setDescription('Maç kaydından oyuncu envanterini gösterir (yetkili)')
        .addIntegerOption((o) => o.setName('maç-no').setDescription('Maç numarası').setRequired(true).setAutocomplete(true))
        .addStringOption((o) => o.setName('oyuncu').setDescription('Minecraft oyuncu adı').setRequired(true).setAutocomplete(true))),
    async autocomplete(interaction) {
      const focused = interaction.options.getFocused(true);
      if (focused.name === 'maç-no') return interaction.respond(await suggest.matches(focused.value));
      return suggestPlayers(interaction);
    },
    async execute(interaction) {
      await interaction.deferReply();
      switch (interaction.options.getSubcommand()) {
        case 'bilgi': return macBilgi(interaction);
        case 'canlı': return macCanli(interaction);
        case 'program': return macProgram(interaction);
        case 'geçmiş': return macGecmis(interaction);
        case 'detay': return macDetay(interaction);
        case 'envanter': return macEnvanter(interaction);
        default: return interaction.editReply({ embeds: [errEmbed('Bu alt komut tanınmıyor.', 'Bilinmeyen Komut')] });
      }
    },
  },

  {
    tier: Tier.MEMBER,
    data: new SlashCommandBuilder()
      .setName('takımlar')
      .setDescription('Aktif maçın takım kadrolarını gösterir'),
    async execute(interaction) {
      await interaction.deferReply();
      return interaction.editReply({ embeds: [teamsEmbed(await mcapi.teams())] });
    },
  },

  {
    tier: Tier.MEMBER,
    data: new SlashCommandBuilder()
      .setName('sıra')
      .setDescription('Maç katılım kuyruğunu gösterir'),
    async execute(interaction) {
      await interaction.deferReply();
      return interaction.editReply({ embeds: [queueEmbed(await mcapi.queue())] });
    },
  },

  {
    tier: Tier.MEMBER,
    data: new SlashCommandBuilder()
      .setName('senaryolar')
      .setDescription('UHC senaryolarını ve aktif olanları gösterir'),
    async execute(interaction) {
      await interaction.deferReply();
      return interaction.editReply({ embeds: [scenariosEmbed(await mcapi.scenarios())] });
    },
  },
];
