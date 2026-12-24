import { baseEmbed, brandFooter, Colors, Assets, Brand } from './embeds.js';
import { Tier, tierName } from './permissions.js';

/**
 * /yardım içeriği — SAF modül. Liste elle yazılmaz; index.js'in kaydettiği
 * komut tanımlarından üretilir. Böylece yeni komut kendiliğinden görünür ve
 * açıklama ile yetki kademesi gerçek komuttan sapamaz.
 */

/** Üye komutlarının konu başlıkları; yazılmayan üye komutu "genel"e düşer. */
const MEMBER_TOPICS = [
  { id: 'genel', emoji: '🌍', name: 'Genel', commands: [] },
  {
    id: 'minecraft', emoji: '⛏️', name: 'Minecraft & Profil',
    commands: ['link', 'profil', 'sıralama', 'karşılaştır', 'mcdurum', 'komutlar'],
  },
  {
    id: 'mac', emoji: '⚔️', name: 'Maçlar',
    commands: ['maç', 'takımlar', 'sıra', 'senaryolar', 'maç-bildirim'],
  },
  { id: 'destek', emoji: '🎫', name: 'Destek', commands: ['destek'] },
];

/** Üyelere açık bir komutun yalnız yetkililere açık alt komutları. */
const STAFF_SUBCOMMANDS = {
  maç: { envanter: Tier.REHBER },
  destek: {
    listele: Tier.REHBER, bilgi: Tier.REHBER, not: Tier.REHBER, ata: Tier.REHBER,
    öncelik: Tier.REHBER, ekle: Tier.REHBER, çıkar: Tier.REHBER, yenidenaç: Tier.REHBER,
    karaliste: Tier.BMOD,
  },
};

const STAFF_TOPICS = [
  { id: 'rehber', emoji: '🧭', tier: Tier.REHBER },
  { id: 'mod', emoji: '🛡️', tier: Tier.MOD },
  { id: 'bmod', emoji: '🔨', tier: Tier.BMOD },
  { id: 'admin', emoji: '👑', tier: Tier.ADMIN },
];

const SUBCOMMAND = 1;
const SUBCOMMAND_GROUP = 2;

let registry = [];

/** Açılışta bir kez: kayıtlı komut listesi ({ tier, data }). */
export function setHelpCommands(commands) {
  registry = commands.map((c) => ({ tier: c.tier, ...c.data.toJSON() }));
}

/** Komutu tek tek kullanılabilir satırlara açar. */
function entriesOf(command) {
  const subs = (command.options ?? []).filter((o) => o.type === SUBCOMMAND || o.type === SUBCOMMAND_GROUP);
  if (!subs.length) return [{ usage: `/${command.name}`, description: command.description, tier: command.tier }];
  return subs.map((o) => ({
    usage: `/${command.name} ${o.name}`,
    description: o.type === SUBCOMMAND_GROUP
      ? `${o.description} (${o.options.map((x) => x.name).join(', ')})` : o.description,
    tier: Math.max(command.tier, STAFF_SUBCOMMANDS[command.name]?.[o.name] ?? 0),
  }));
}

/** Verilen kademenin görebildiği konular ve satırları. */
export function helpTopics(tier) {
  const topics = [
    ...MEMBER_TOPICS.map((t) => ({ id: t.id, emoji: t.emoji, name: t.name, entries: [] })),
    ...STAFF_TOPICS.map((t) => ({ id: t.id, emoji: t.emoji, name: tierName(t.tier), tier: t.tier, entries: [] })),
  ];
  const byId = new Map(topics.map((t) => [t.id, t]));
  for (const command of registry) {
    const topic = MEMBER_TOPICS.find((t) => t.commands.includes(command.name))?.id ?? 'genel';
    for (const entry of entriesOf(command)) {
      if (entry.tier > tier) continue;
      const staff = STAFF_TOPICS.findLast((t) => entry.tier >= t.tier);
      byId.get(staff?.id ?? topic).entries.push(entry);
    }
  }
  return topics.filter((t) => t.entries.length);
}

/** Genel bakış (konu seçilmemiş) ya da tek konunun ayrıntısı. */
export function helpEmbed(tier, topicId = null) {
  const topics = helpTopics(tier);
  const topic = topics.find((t) => t.id === topicId);
  if (topic) {
    return baseEmbed(Colors.brand)
      .setTitle(`${topic.emoji} ${topic.name}`)
      .setDescription(topic.entries.map((e) => `\`${e.usage}\`\n└ ${e.description}`).join('\n'))
      .setFooter(brandFooter(`${topic.entries.length} komut`, `Yetki kademen: ${tierName(tier)}`));
  }
  return baseEmbed(Colors.brand)
    .setTitle(`📖 ${Brand.community} — Bot Komutları`)
    .setThumbnail(Assets.mark)
    .setDescription('Ne yaptıklarını görmek için aşağıdaki menüden bir konu seç.\n'
      + 'Oyun içi komutlar için `/komutlar` kullanabilirsin.')
    .addFields(topics.map((t) => ({
      name: `${t.emoji} ${t.name}`,
      value: [...new Set(t.entries.map((e) => `\`${e.usage.split(' ')[0]}\``))].join(' '),
    })))
    .setFooter(brandFooter(`Yetki kademen: ${tierName(tier)}`));
}
