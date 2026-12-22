import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');

function extractInlineAppScript(html: string): string {
  const match = html.match(/<!-- Pure Logic & Interactive UI Script -->\s*<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'Could not locate inline app script inside index.html');
  return match[1];
}

function loadAppData() {
  const scriptBody = extractInlineAppScript(indexHtml);
  const splitIdx = scriptBody.indexOf('// App State');
  assert.ok(splitIdx > 0, 'Expected // App State marker in inline script');
  const pureCode = scriptBody
    .slice(scriptBody.indexOf('const USD_PER_STAR'), splitIdx)
    .trim();

  const ctx = vm.createContext({
    Number,
    Math,
    Set,
    Map,
    Array,
    String,
    Object,
    encodeURIComponent,
  });
  vm.runInContext(
    `${pureCode}
    globalThis.__exported = {
      TG_CDN,
      I18N,
      RARITY_META,
      GIFTS,
      BACKDROPS,
      CASES,
      GIFT_SKINS,
      SIM_USERNAMES,
      formatNumber,
      formatRarityPercent,
      computeGiftPrice,
      computeSkinMultiplier,
      computeSkinnedPrice,
      TG_SYMBOLS,
      computeBackdropRarityPermille,
      computeBackdropMultiplier,
      computeSymbolMultiplier,
      computeGiftTraitPrice,
      buildSymbolTileDataUri,
      isValid99Target,
      getEffectiveUpgradeChance,
      buildItemImageUrl,
      hexLuminance,
      liftHexColor,
      buildBackdropStyle,
      getCaseCrestSvg,
      pickRandomSkinForGift,
      buildFeaturedSkinEditions,
      updateOnlineCount,
      rollCaseDrop,
      rollCaseDropWithSkin,
      generateSimulatedLiveDrop,
      buildRouletteStrip,
      ROULETTE_PATTERNS,
      ROULETTE_NEEDLES,
      ROULETTE_CARD_STYLES,
      ROULETTE_SOUND_PROFILES,
      ROULETTE_MOTION_MODES,
      computeUpgradeChance,
      rollUpgradeOutcome,
      findNearestUpgradeTarget,
      findExtremeUpgradeTarget,
      computeInventoryValue,
      sanitizeBalanceInput,
      filterAndSortCases,
      filterAndSortGifts,
      sortModelsByRarity,
      buildGiftOriginalUrl,
      buildModelPngUrl,
      buildModelsJsonUrl,
      buildPatternsJsonUrl,
      buildPatternPngUrl,
      toggleFavorite,
      validateStarsAmount,
      validateUsername,
      MAX_PINNED_NFTS,
      DAILY_COOLDOWN_MS,
      VAULT_COOLDOWN_MS,
      DAILY_REWARDS,
      VAULT_CHEST_REWARDS,
      DOT_ROUND_SEC,
      DOT_COOLDOWN_MS,
      DOT_QUEST_MIN_HITS,
      EARN_QUESTS,
      getDotSize,
      computeDotPosition,
      computeDotRoundReward,
      canClaimDaily,
      getNextDailyStreak,
      formatCooldown,
      rollVaultReward,
      getQuestProgress,
      sanitizeUsername,
      togglePinnedNft,
      sanitizeProfile,
      TG_THEME_COLORS,
      extractTelegramUserProfile,
      shouldApplyTelegramProfile,
      buildTgCloudSnapshot,
      resolveInitialLayoutMode,
      DOG_ROAD_ENTRY_COST,
      DOG_ROAD_LANES,
      getDogLaneHitChance,
      resolveDogStep,
      pickDogRoadGift,
      computeDogLootValue,
      TG_CLOUD_META_KEY,
      TG_CLOUD_MAX_CHUNK,
      packCompactItem,
      unpackCompactItem,
      sanitizeDogState,
      splitIntoCloudChunks,
      shouldRestoreFromCloud,
      sanitizePersistedView
    };`,
    ctx
  );
  return ctx.__exported;
}

const app = loadAppData();

test('UA and EN translation dictionaries have identical keys and non-empty values', () => {
  const uaKeys = Object.keys(app.I18N.ua).sort();
  const enKeys = Object.keys(app.I18N.en).sort();
  assert.deepEqual(uaKeys, enKeys);
  for (const key of uaKeys) {
    assert.ok(app.I18N.ua[key].trim().length > 0, `Empty UA value for ${key}`);
    assert.ok(app.I18N.en[key].trim().length > 0, `Empty EN value for ${key}`);
  }
});

test('all data-i18n attributes in index.html exist in both dictionaries', () => {
  const attrRegex = /data-i18n(?:-(?:html|aria|placeholder))?="([^"]+)"/g;
  let m: RegExpExecArray | null;
  const usedKeys = new Set<string>();
  while ((m = attrRegex.exec(indexHtml)) !== null) {
    usedKeys.add(m[1]);
  }
  assert.ok(usedKeys.size > 40, `Expected substantial i18n coverage, got ${usedKeys.size}`);
  for (const key of usedKeys) {
    assert.ok(key in app.I18N.ua, `Missing UA key for attribute: ${key}`);
    assert.ok(key in app.I18N.en, `Missing EN key for attribute: ${key}`);
  }
});

test('embeds all 125 official Telegram gifts with prices/rarity and 80 backdrops', () => {
  assert.equal(app.GIFTS.length, 125);
  assert.equal(app.BACKDROPS.length, 80);
  const validRarities = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']);
  const ids = new Set<string>();
  for (const g of app.GIFTS) {
    assert.ok(!ids.has(g.id), `Duplicate gift id: ${g.id}`);
    ids.add(g.id);
    assert.ok(g.price >= 50, `Expected valid price for ${g.name}, got ${g.price}`);
    assert.ok(validRarities.has(g.rarity), `Invalid rarity for ${g.name}: ${g.rarity}`);
  }
  const minGiftPrice = Math.min(...app.GIFTS.map((g: { price: number }) => g.price));
  assert.equal(minGiftPrice, 50);
  const pepe = app.GIFTS.find((g: { name: string }) => g.name === 'Plush Pepe');
  assert.equal(pepe.price, 42000);
  assert.equal(pepe.rarity, 'mythic');
});

test('contains exactly 50 unique cases across 5 balanced tiers with valid drop pools', () => {
  assert.equal(app.CASES.length, 50);
  const ids = new Set<string>();
  const namesUa = new Set<string>();
  const tierCounts: Record<string, number> = {};
  for (const c of app.CASES) {
    assert.ok(!ids.has(c.id), `Duplicate case id: ${c.id}`);
    assert.ok(!namesUa.has(c.name.ua), `Duplicate case UA name: ${c.name.ua}`);
    ids.add(c.id);
    namesUa.add(c.name.ua);
    tierCounts[c.tier] = (tierCounts[c.tier] || 0) + 1;
    assert.ok(c.price >= 100, `Invalid price on ${c.id}`);
    assert.ok(c.pool.length >= 6, `Case ${c.id} pool too small: ${c.pool.length}`);
    const chanceSum = c.pool.reduce((s: number, it: { chance: number }) => s + it.chance, 0);
    assert.ok(chanceSum > 95 && chanceSum < 105, `Case ${c.id} chance sum off: ${chanceSum}`);
  }
  assert.deepEqual(tierCounts, {
    starter: 10,
    classic: 10,
    themed: 10,
    rare: 10,
    legendary: 10,
  });

  // Verify Pepe All-In case contains Plush Pepe
  const pepeCase = app.CASES.find((c: { id: string }) => c.id === 'c49');
  assert.ok(pepeCase.pool.some((it: { name: string }) => it.name === 'Plush Pepe'));
});

test('roulette RNG, upgrade chance/angle math, balance sanitizer, and filters work', () => {
  const sampleCase = app.CASES[0];
  const lowDrop = app.rollCaseDrop(sampleCase, () => 0.001);
  assert.equal(lowDrop.giftId, sampleCase.pool[0].giftId);
  const highDrop = app.rollCaseDrop(sampleCase, () => 0.9999);
  assert.equal(highDrop.giftId, sampleCase.pool[sampleCase.pool.length - 1].giftId);

  const strip = app.buildRouletteStrip(sampleCase, highDrop, 46, 36, () => 0.25);
  assert.equal(strip.length, 46);
  assert.equal(strip[36].giftId, highDrop.giftId);

  // Upgrade chance math (2x -> 48%, clamps [1, 99], 0 when invalid)
  assert.equal(app.computeUpgradeChance(1000, 2000), 48);
  assert.equal(app.computeUpgradeChance(1000, 1000), 0);
  assert.equal(app.computeUpgradeChance(1000, 500), 0);
  assert.equal(app.computeUpgradeChance(100, 50000), 1);
  assert.equal(app.computeUpgradeChance(1000, 1050), 91);
  const ext99 = app.findExtremeUpgradeTarget(app.GIFTS, 1000, 99);
  const ext1 = app.findExtremeUpgradeTarget(app.GIFTS, 1000, 1);
  assert.ok(ext99 && ext1 && ext99.price < ext1.price);
  assert.equal(app.rollUpgradeOutcome(1, () => 0.005).won, true);
  assert.equal(app.rollUpgradeOutcome(1, () => 0.5).won, false);
  assert.equal(app.rollUpgradeOutcome(99, () => 0.5).won, true);
  assert.equal(app.rollUpgradeOutcome(99, () => 0.995).won, false);

  // Upgrade wheel outcome lands strictly inside WIN or LOSE sector
  const winOut = app.rollUpgradeOutcome(48, () => 0.2);
  assert.equal(winOut.won, true);
  assert.ok(winOut.sectorAngle >= 0 && winOut.sectorAngle < (48 / 100) * 360);
  const loseOut = app.rollUpgradeOutcome(48, () => 0.85);
  assert.equal(loseOut.won, false);
  assert.ok(loseOut.sectorAngle >= (48 / 100) * 360 && loseOut.sectorAngle < 360);

  // Target suggestion
  const target = app.findNearestUpgradeTarget(app.GIFTS, 1000, 2);
  assert.ok(target && target.price > 1050);

  // Inventory value & balance input validation
  assert.equal(app.computeInventoryValue([{ price: 300 }, { price: 1200 }]), 1500);
  assert.equal(app.sanitizeBalanceInput('50000'), 50000);
  assert.equal(app.sanitizeBalanceInput('0'), 0);
  assert.equal(app.sanitizeBalanceInput('-10'), null);
  assert.equal(app.sanitizeBalanceInput('999999999'), null);

  // Case filtering & sorting
  assert.equal(app.filterAndSortCases(app.CASES, { tier: 'legendary' }).length, 10);
  const pepeMatches = app.filterAndSortCases(app.CASES, { query: 'пепе' });
  assert.ok(pepeMatches.length >= 1);
  const sortedDesc = app.filterAndSortCases(app.CASES, { sort: 'price_desc' });
  assert.ok(sortedDesc[0].price >= sortedDesc[sortedDesc.length - 1].price);

  // Gift filter & CDN URLs
  const durov = app.filterAndSortGifts(app.GIFTS, { query: 'durov' });
  assert.equal(durov.length, 2);
  assert.equal(
    app.buildModelsJsonUrl("Durov's Cap"),
    "https://cdn.changes.tg/gifts/models/Durov's%20Cap/models.json"
  );
  assert.equal(app.formatRarityPercent(5), '0.5%');
});

test('random Telegram skins, bonus multipliers, editions, online drift, and live drops work', () => {
  // Real skins map covers all 125 gifts
  const skinGiftIds = Object.keys(app.GIFT_SKINS);
  assert.equal(skinGiftIds.length, 125);
  const totalSkins = skinGiftIds.reduce((sum, id) => sum + app.GIFT_SKINS[id].length, 0);
  assert.ok(totalSkins >= 1200, `Expected 1200+ real skins, got ${totalSkins}`);

  // Bonus multiplier tiers
  assert.equal(app.computeSkinMultiplier(0), 1);
  assert.equal(app.computeSkinMultiplier(3), 1.5);
  assert.equal(app.computeSkinMultiplier(8), 1.3);
  assert.equal(app.computeSkinMultiplier(15), 1.15);
  assert.equal(app.computeSkinMultiplier(30), 1);
  assert.equal(app.computeSkinnedPrice(1000, 3), 1500);
  assert.equal(app.computeSkinnedPrice(1000, 10), 1300);

  // Random skin pick & enriched case drop
  const pepe = app.GIFTS.find((g: { name: string }) => g.name === 'Plush Pepe');
  const skin = app.pickRandomSkinForGift(pepe.id, () => 0.1);
  assert.ok(skin.model && skin.model !== 'Original');
  assert.ok(skin.backdropIdx >= 0 && skin.backdropIdx < 80);

  const skinnedDrop = app.rollCaseDropWithSkin(app.CASES[48], () => 0.25);
  assert.ok(skinnedDrop.model && skinnedDrop.model !== 'Original');
  assert.ok(skinnedDrop.price >= skinnedDrop.basePrice);
  assert.ok(
    app.buildItemImageUrl(skinnedDrop).includes('/models/' + encodeURIComponent(skinnedDrop.name) + '/png/')
  );
  assert.ok(
    app.buildItemImageUrl({ giftId: pepe.id, name: pepe.name, model: 'Original' }).includes('/originals/')
  );

  // Roulette strip preserves winner skin & gives random skins to neighbors
  const strip = app.buildRouletteStrip(app.CASES[0], skinnedDrop, 46, 36, () => 0.35);
  assert.equal(strip[36].model, skinnedDrop.model);
  assert.ok(strip[0].model && strip[0].model.length > 0);

  // Featured collectible skin editions for Market
  const editions = app.buildFeaturedSkinEditions(app.GIFTS, app.GIFT_SKINS);
  assert.ok(editions.length >= 240, `Expected 240+ collectible editions, got ${editions.length}`);

  // Online counter stays clamped inside realistic bounds
  assert.equal(app.updateOnlineCount(960, () => 0), 960);
  assert.equal(app.updateOnlineCount(1980, () => 0.999), 1980);
  const nextOnline = app.updateOnlineCount(1340, () => 0.75);
  assert.ok(nextOnline >= 960 && nextOnline <= 1980);

  // Simulated live drop generator
  const simDrop = app.generateSimulatedLiveDrop(app.CASES, () => 0.5);
  assert.equal(simDrop.isSelf, false);
  assert.ok(simDrop.user && simDrop.user.startsWith('@'));
  assert.ok(app.CASES.some((c: { id: string }) => c.id === simDrop.caseId));
  assert.ok(simDrop.model && simDrop.model !== 'Original');
});

test('all 50 cases have unique hero artwork, unique backdrops, lifted dark gradients, and StarVault branding', () => {
  const heroIds = new Set<string>();
  const heroUrls = new Set<string>();
  const bdIdxs = new Set<number>();
  for (const c of app.CASES) {
    assert.ok(c.artwork, `Missing artwork on case ${c.id}`);
    assert.ok(!heroIds.has(c.artwork.heroGiftId), `Duplicate hero gift ${c.artwork.heroGiftId} on ${c.id}`);
    assert.ok(!heroUrls.has(c.artwork.heroUrl), `Duplicate hero URL ${c.artwork.heroUrl} on ${c.id}`);
    assert.ok(!bdIdxs.has(c.artwork.backdropIdx), `Duplicate backdrop ${c.artwork.backdropIdx} on ${c.id}`);
    heroIds.add(c.artwork.heroGiftId);
    heroUrls.add(c.artwork.heroUrl);
    bdIdxs.add(c.artwork.backdropIdx);
    assert.ok(c.artwork.heroUrl.includes('/models/') || c.artwork.heroUrl.includes('/originals/'));
    assert.ok(c.artwork.leftUrl && c.artwork.rightUrl);
  }
  assert.equal(heroIds.size, 50);
  assert.equal(heroUrls.size, 50);
  assert.equal(bdIdxs.size, 50);

  // Dark backdrop (Black, idx 0) is lifted to remain clearly luminous
  const darkHex = app.BACKDROPS[0].center;
  const liftedHex = app.liftHexColor(darkHex, 0.34, '#38bdf8');
  assert.ok(app.hexLuminance(liftedHex) > app.hexLuminance(darkHex));
  for (const v of ['case', 'card', 'chip', 'studio', 'roulette', 'swatch']) {
    const css = app.buildBackdropStyle(0, v);
    assert.ok(css.startsWith('radial-gradient('), `Unexpected gradient for ${v}: ${css}`);
  }
  for (let i = 0; i < 6; i++) {
    assert.ok(app.getCaseCrestSvg(i, '#fff').includes('<svg'));
  }

  // StarVault naming replaces "50 кейсів" / "50 Cases" labels
  for (const lang of ['ua', 'en'] as const) {
    assert.ok(app.I18N[lang]['meta.title'].includes('StarVault'));
    assert.ok(app.I18N[lang]['hero.title'].includes('StarVault'));
    assert.ok(!/50\s+(кейсів|cases)/i.test(app.I18N[lang]['meta.title']));
    assert.ok(!/50\s+(кейсів|cases)/i.test(app.I18N[lang]['hero.title']));
    assert.ok(!/50\s+(кейсів|cases)/i.test(app.I18N[lang]['cases.heading']));
    assert.ok(!/\(50\)/.test(app.I18N[lang]['tier.all']));
  }
});

test('all 50 cases have unique roulette skins, 5 3D scene labels exist, and hero balance CTA is renamed', () => {
  const skinIds = new Set<string>();
  const skinNamesUa = new Set<string>();
  const skinNamesEn = new Set<string>();
  const skinBgs = new Set<string>();
  const validPatterns = new Set(app.ROULETTE_PATTERNS);
  const validNeedles = new Set(app.ROULETTE_NEEDLES);
  const validCards = new Set(app.ROULETTE_CARD_STYLES);
  const validSounds = new Set(app.ROULETTE_SOUND_PROFILES);
  const validMotions = new Set(app.ROULETTE_MOTION_MODES.map((m: { key: string }) => m.key));

  for (const c of app.CASES) {
    const rs = c.rouletteSkin;
    assert.ok(rs, `Missing rouletteSkin on case ${c.id}`);
    assert.ok(!skinIds.has(rs.id), `Duplicate rouletteSkin.id ${rs.id}`);
    assert.ok(!skinNamesUa.has(rs.name.ua), `Duplicate rouletteSkin UA name ${rs.name.ua}`);
    assert.ok(!skinNamesEn.has(rs.name.en), `Duplicate rouletteSkin EN name ${rs.name.en}`);
    assert.ok(!skinBgs.has(rs.bgCss), `Duplicate rouletteSkin bgCss on ${c.id}`);
    skinIds.add(rs.id);
    skinNamesUa.add(rs.name.ua);
    skinNamesEn.add(rs.name.en);
    skinBgs.add(rs.bgCss);
    assert.ok(validPatterns.has(rs.pattern), `Invalid pattern ${rs.pattern}`);
    assert.ok(validNeedles.has(rs.needle), `Invalid needle ${rs.needle}`);
    assert.ok(validCards.has(rs.cardStyle), `Invalid cardStyle ${rs.cardStyle}`);
    assert.ok(validSounds.has(rs.sound), `Invalid sound ${rs.sound}`);
    assert.ok(validMotions.has(rs.motion), `Invalid motion ${rs.motion}`);
  }
  assert.equal(skinIds.size, 50);
  assert.equal(skinNamesUa.size, 50);
  assert.equal(skinNamesEn.size, 50);
  assert.equal(skinBgs.size, 50);

  // 5 3D background scene translations
  for (let i = 0; i < 5; i++) {
    assert.ok(app.I18N.ua[`scene.${i}`], `Missing UA scene.${i}`);
    assert.ok(app.I18N.en[`scene.${i}`], `Missing EN scene.${i}`);
  }

  // Hero balance button renamed to Top Up Balance / Поповнити баланс
  assert.equal(app.I18N.ua['hero.ctaBalance'], 'Поповнити баланс');
  assert.equal(app.I18N.en['hero.ctaBalance'], 'Top Up Balance');
  assert.ok(!indexHtml.includes('Налаштувати баланс'));
  assert.ok(indexHtml.includes('data-testid="upg-btn-99"'));
  assert.ok(indexHtml.includes('data-testid="upg-btn-1"'));
  assert.ok(indexHtml.includes('data-testid="bg-scene-switcher"'));
});

test('symbols, backdrop+symbol+skin trait pricing, gift animations, and strict 99% upgrade guard work', () => {
  // 32 official-style symbols with valid SVG paths & rarity
  assert.ok(app.TG_SYMBOLS.length >= 30);
  for (const s of app.TG_SYMBOLS) {
    assert.ok(s.name && s.ua && s.svg && s.rarityPermille > 0);
  }
  const tile = app.buildSymbolTileDataUri(0, 0);
  assert.ok(tile.startsWith("url('data:image/svg+xml,"));
  assert.ok(!tile.includes('"'), 'symbol tile URI must not contain double quotes that break style="" attributes');

  // Price strictly depends on skin + backdrop + symbol
  const base = 1000;
  const rareBdIdx = app.BACKDROPS.findIndex((b: { name: string }) => b.name === 'Black');
  const commonBdIdx = app.BACKDROPS.findIndex((b: { name: string }) => b.name === 'Ivory White');
  assert.ok(app.computeBackdropMultiplier(rareBdIdx) > app.computeBackdropMultiplier(commonBdIdx));
  assert.ok(app.computeSymbolMultiplier(3) > app.computeSymbolMultiplier(28));

  const commonCombo = app.computeGiftTraitPrice(base, 30, commonBdIdx, 28);
  const betterSkin = app.computeGiftTraitPrice(base, 3, commonBdIdx, 28);
  const betterBackdrop = app.computeGiftTraitPrice(base, 30, rareBdIdx, 28);
  const betterSymbol = app.computeGiftTraitPrice(base, 30, commonBdIdx, 3);
  const godRoll = app.computeGiftTraitPrice(base, 3, rareBdIdx, 3);
  assert.equal(commonCombo.price, 1000);
  assert.ok(betterSkin.price > commonCombo.price);
  assert.ok(betterBackdrop.price > commonCombo.price);
  assert.ok(betterSymbol.price > commonCombo.price);
  assert.ok(godRoll.price > betterSkin.price);
  assert.ok(godRoll.totalMult > 2.4);

  // Drops & market editions carry symbol + backdrop + trait multipliers
  const drop = app.rollCaseDropWithSkin(app.CASES[0], () => 0.15);
  assert.ok(drop.symbol && drop.symbolRarity > 0 && drop.backdropMult >= 1 && drop.symbolMult >= 1 && drop.totalMult >= 1);
  const editions = app.buildFeaturedSkinEditions(app.GIFTS, app.GIFT_SKINS);
  assert.ok(editions[0].symbol && editions[0].backdropMult >= 1 && editions[0].totalMult >= 1);
  const live = app.generateSimulatedLiveDrop(app.CASES, () => 0.42);
  assert.ok(live.symbol && Number.isFinite(live.symbolIdx));

  // Strict 99% upgrade guard: NEVER applies 99% to a 2x+ jump!
  assert.equal(app.isValid99Target(1000, 1130), true);
  assert.equal(app.isValid99Target(1000, 1250), true);
  assert.equal(app.isValid99Target(1000, 2000), false);
  assert.equal(app.getEffectiveUpgradeChance(1000, 1130, 99), 99);
  assert.equal(app.getEffectiveUpgradeChance(1000, 2000, 99), 48);
  assert.equal(app.getEffectiveUpgradeChance(1000, 2000, 1), 1);
  // Durov's Cap (24,000) -> next gift is Plush Pepe (42,000, 1.75x) -> MUST return null for 99%!
  assert.equal(app.findExtremeUpgradeTarget(app.GIFTS, 24000, 99), null);

  // Living gift animation CSS & symbol watermark classes exist
  for (const token of ['@keyframes giftBob', '@keyframes giftFloat', '@keyframes giftLegendFloat', '@keyframes giftMythicFloat', '@keyframes symDrift', '.sym-watermark', 'prefers-reduced-motion']) {
    assert.ok(indexHtml.includes(token), `Missing CSS animation token: ${token}`);
  }
});

test('timed Dot Rush earn hub, contracts, telegram profile NFT pinning, static symbols/gifts except inventory preview, and perf work', () => {
  // Dot Rush constants, shrinking dot sizes, safe jump positioning, and exact 1:1 reward
  assert.equal(app.DOT_ROUND_SEC, 15);
  assert.equal(app.DOT_COOLDOWN_MS, 60 * 1000);
  assert.equal(app.DOT_QUEST_MIN_HITS, 10);
  assert.equal(app.getDotSize(0), 44);
  assert.equal(app.getDotSize(6), 38);
  assert.equal(app.getDotSize(12), 34);
  assert.equal(app.getDotSize(18), 30);
  assert.equal(app.getDotSize(25), 26);

  const p1 = app.computeDotPosition(undefined, undefined, () => 0.5);
  assert.ok(p1.x >= 12 && p1.x <= 88 && p1.y >= 16 && p1.y <= 84);
  // Same RNG should still jump away from previous spot
  const p2 = app.computeDotPosition(p1.x, p1.y, () => 0.5);
  assert.ok(Math.hypot(p2.x - p1.x, p2.y - p1.y) >= 20);
  assert.ok(p2.x >= 12 && p2.x <= 88 && p2.y >= 16 && p2.y <= 84);

  // Exact 1 tapped dot = 1 Star
  assert.equal(app.computeDotRoundReward(0), 0);
  assert.equal(app.computeDotRoundReward(14), 14);
  assert.equal(app.computeDotRoundReward(-3), 0);

  // Daily streak & 60-minute harsh 5-chest vault rewards (3 empty chests!)
  assert.equal(app.DAILY_COOLDOWN_MS, 24 * 60 * 60 * 1000);
  assert.equal(app.VAULT_COOLDOWN_MS, 60 * 60 * 1000);
  assert.deepEqual(Array.from(app.DAILY_REWARDS), [2, 3, 5, 8, 12, 18, 30]);
  assert.deepEqual(Array.from(app.VAULT_CHEST_REWARDS), [0, 0, 0, 2, 5]);
  assert.equal(app.canClaimDaily(0, 10000), true);
  assert.equal(app.canClaimDaily(10000, 15000), false);
  assert.equal(app.canClaimDaily(0, 25 * 3600 * 1000), true);
  assert.equal(app.getNextDailyStreak(0, 0, 1000), 1);
  assert.equal(app.getNextDailyStreak(2, 1000, 25 * 3600 * 1000), 3);
  assert.equal(app.getNextDailyStreak(7, 1000, 25 * 3600 * 1000), 1);
  assert.equal(app.formatCooldown(95000), '1m 35s');
  assert.equal(app.rollVaultReward(() => 0.0), 0);
  assert.equal(app.rollVaultReward(() => 0.5), 0);
  assert.equal(app.rollVaultReward(() => 0.99), 5);

  // 10-contract quests list including Dot Rush contract
  assert.equal(app.EARN_QUESTS.length, 10);
  assert.equal(app.EARN_QUESTS[0].id, 'open25');
  assert.equal(app.EARN_QUESTS[4].id, 'dots3');
  assert.equal(app.EARN_QUESTS[4].metric, 'dotRoundsWon');
  assert.equal(app.EARN_QUESTS[9].id, 'streak7');
  const qp = app.getQuestProgress(app.EARN_QUESTS[0], { opened: 30, claimedQuests: [] });
  assert.equal(qp.cur, 25);
  assert.equal(qp.done, true);
  assert.equal(qp.claimed, false);
  assert.equal(qp.pct, 100);

  // Telegram profile sanitization & NFT pinning (max 6)
  assert.equal(app.sanitizeUsername('@@My Cool_Tag!'), 'MyCool_Tag');
  const inv = [1, 2, 3, 4, 5, 6, 7].map((i) => ({ uid: `u${i}` }));
  let pins: string[] = [];
  for (let i = 1; i <= 6; i++) {
    const r = app.togglePinnedNft(pins, `u${i}`, app.MAX_PINNED_NFTS);
    assert.equal(r.status, 'pinned');
    pins = r.list;
  }
  assert.equal(app.togglePinnedNft(pins, 'u7', app.MAX_PINNED_NFTS).status, 'limit');
  const unpin = app.togglePinnedNft(pins, 'u3', app.MAX_PINNED_NFTS);
  assert.equal(unpin.status, 'unpinned');
  assert.equal(unpin.list.includes('u3'), false);

  const prof = app.sanitizeProfile({ name: 'Dima', username: '@dima_tg', pinnedUids: ['u1', 'ghost', 'u1'], avatarGiftUid: 'ghost', statusGiftUid: 'u2' }, inv);
  assert.deepEqual(prof.pinnedUids, ['u1']);
  assert.equal(prof.avatarGiftUid, null);
  assert.equal(prof.statusGiftUid, 'u2');

  // UI & perf contracts: Dot Rush default tab, NO math trial, NO cookie tapper, static symbols/gifts except inventory preview modal
  assert.equal(indexHtml.includes('id="balance-form"'), false);
  assert.equal(indexHtml.includes('id="inv-metric-sold"'), false);
  assert.equal(indexHtml.includes('tap-star-btn'), false);
  assert.equal(indexHtml.includes('data-earn-tab="tap"'), false);
  assert.equal(indexHtml.includes('data-earn-tab="trial"'), false);
  assert.ok(indexHtml.includes('id="inv-metric-pinned"'));
  assert.ok(indexHtml.includes('id="view-profile"'));
  assert.ok(indexHtml.includes('id="header-profile-btn"'));
  assert.ok(indexHtml.includes('data-earn-tab="dots"'));
  assert.ok(indexHtml.includes('data-earn-tab="quests"'));
  assert.ok(indexHtml.includes('data-earn-tab="bonus"'));
  assert.ok(indexHtml.includes('data-testid="dots-start-btn"'));
  assert.ok(indexHtml.includes('data-testid="dot-target"'));
  assert.ok(indexHtml.includes('.roulette-card .sym-watermark'));
  assert.ok(indexHtml.includes('#gift-modal.is-inventory-preview .modal-art-frame.tier-mythic .studio-main-img'));
  assert.ok(indexHtml.includes('{ fromInventory: true }'));
  assert.ok(indexHtml.includes('content-visibility: auto;'));
  assert.ok(indexHtml.includes('_symbolTileCache'));
  assert.ok(indexHtml.includes('document.hidden'));
  assert.equal(app.buildSymbolTileDataUri(3, 5), app.buildSymbolTileDataUri(3, 5));
});

test('Telegram Mini App SDK integration, safe profile sync, CloudStorage snapshot, and bot launcher are valid', () => {
  assert.ok(indexHtml.includes('https://telegram.org/js/telegram-web-app.js'));
  assert.ok(indexHtml.includes('viewport-fit=cover'));
  assert.ok(indexHtml.includes('initTelegramMiniApp();'));
  assert.equal(app.TG_THEME_COLORS.headerColor, '#070b14');

  // Safe extraction from Telegram initDataUnsafe
  assert.equal(app.extractTelegramUserProfile(null), null);
  assert.equal(app.extractTelegramUserProfile({ user: {} }), null);
  const tgUser = app.extractTelegramUserProfile({
    user: { id: 987654321, first_name: 'Taras', last_name: 'K', username: 'taras_nft', is_premium: true, language_code: 'uk', photo_url: 'https://t.me/i/userpic/taras.jpg' },
  });
  assert.equal(tgUser.name, 'Taras K');
  assert.equal(tgUser.username, 'taras_nft');
  assert.equal(tgUser.verified, true);
  assert.equal(tgUser.lang, 'ua');
  assert.equal(tgUser.photoUrl, 'https://t.me/i/userpic/taras.jpg');

  // Reject unsafe non-HTTPS avatar URLs
  const unsafe = app.extractTelegramUserProfile({ user: { id: 123456, first_name: 'A', photo_url: 'javascript:alert(1)' } });
  assert.equal(unsafe.photoUrl, '');
  assert.equal(unsafe.username, 'tg_123456');

  // Apply only if user hasn't customized their handle yet
  assert.equal(app.shouldApplyTelegramProfile({ username: 'star_collector', customizedHandle: false }, tgUser), true);
  assert.equal(app.shouldApplyTelegramProfile({ username: 'custom_tag', customizedHandle: true }, tgUser), false);
  assert.equal(app.shouldApplyTelegramProfile({ username: 'star_collector', customizedHandle: false }, null), false);

  // CloudStorage compact snapshot fits well under Telegram's 4KB limit
  const snap = app.buildTgCloudSnapshot({ balance: 5006, stats: { opened: 12, upgradeWins: 3, upgradeLosses: 4 }, earn: { earnedStars: 25, bestDots: 14 } });
  assert.ok(snap.length > 0 && snap.length <= 3800);
  assert.deepEqual(JSON.parse(snap), { b: 5006, o: 12, w: 3, l: 4, e: 25, d: 14 });

  // Bot launcher exists and contains zero hardcoded tokens
  const botSrc = fs.readFileSync(path.resolve(process.cwd(), 'bot.mjs'), 'utf8');
  assert.ok(botSrc.includes('TELEGRAM_BOT_TOKEN'));
  assert.ok(botSrc.includes('setChatMenuButton'));
  assert.ok(botSrc.includes('web_app'));
  assert.equal(/симулятор/i.test(botSrc), false);
});

test('fresh start uses 0 balance and empty inventory, footer says Protected without simulator, and phone layout mode works', () => {
  // Fresh state starts empty with bumped storage key
  assert.ok(indexHtml.includes('const STARTING_BALANCE = 0;'));
  assert.ok(indexHtml.includes("const STORAGE_STATE_KEY = 'tggifts_casehub_state_v2';"));
  assert.match(indexHtml, /function createStarterInventory\(\)\s*\{\s*return \[\];\s*\}/);
  assert.ok(indexHtml.includes('data-testid="header-balance-val">0</span>'));

  // Footer removes simulator wording in both UA and EN and displays Protected
  assert.equal(app.I18N.ua['footer.disclaimer'], 'Захищено.');
  assert.equal(app.I18N.en['footer.disclaimer'], 'Protected.');
  for (const lang of ['ua', 'en'] as const) {
    for (const key of ['footer.copy', 'footer.copyright', 'footer.disclaimer']) {
      assert.equal(/симулятор|simulator/i.test(app.I18N[lang][key]), false, `Unexpected simulator text in ${lang}.${key}`);
    }
  }

  // Phone layout mode markup, CSS, and pure resolver logic
  assert.ok(indexHtml.includes('id="layout-mode-btn"'));
  assert.ok(indexHtml.includes('id="mobile-bottom-nav"'));
  assert.ok(indexHtml.includes('id="mob-bottom-inv-badge"'));
  assert.ok(indexHtml.includes('html.is-mobile-layout'));
  assert.equal(app.resolveInitialLayoutMode('mobile', 1440, false), 'mobile');
  assert.equal(app.resolveInitialLayoutMode('desktop', 390, true), 'desktop');
  assert.equal(app.resolveInitialLayoutMode(null, 1440, false), 'desktop');
  assert.equal(app.resolveInitialLayoutMode(null, 640, false), 'mobile');
  assert.equal(app.resolveInitialLayoutMode(null, 1440, true), 'mobile');
});

test('50-star minimum gift floor in boxes, Dog Road 400-star NFT game logic, and PC-style phone upgrader work', () => {
  // Minimum floor = 50 stars across base, skinned, trait pricing, and starter boxes
  assert.equal(app.computeSkinnedPrice(50, 30), 50);
  assert.equal(app.computeGiftTraitPrice(50, 30, 41, 28).price, 50);
  const starterBox = app.CASES.find((c: { id: string }) => c.id === 'c01');
  assert.ok(starterBox.pool.some((it: { price: number }) => it.price === 50), 'Starter box c01 should include a 50-star gift');

  // Dog Road constants and step resolution
  assert.equal(app.DOG_ROAD_ENTRY_COST, 400);
  assert.equal(app.DOG_ROAD_LANES, 8);
  assert.ok(app.getDogLaneHitChance(0) > 0 && app.getDogLaneHitChance(7) > app.getDogLaneHitChance(0));
  assert.equal(app.resolveDogStep(0, () => 0.05).safe, false);
  assert.equal(app.resolveDogStep(0, () => 0.95).safe, true);

  const lowDogGift = app.pickDogRoadGift(0, app.GIFTS, () => 0);
  assert.ok(lowDogGift && lowDogGift.price >= 50);
  const highDogGift = app.pickDogRoadGift(6, app.GIFTS, () => 0.5);
  assert.ok(highDogGift && highDogGift.price >= 500);
  assert.equal(app.computeDogLootValue([{ price: 50 }, { price: 350 }]), 400);
  assert.equal(app.computeDogLootValue([]), 0);

  // UI contracts for Dog Road & PC-style dual-slot upgrader in Phone Mode
  assert.ok(indexHtml.includes('id="view-dog"'));
  assert.ok(indexHtml.includes('data-testid="dog-road-board"'));
  assert.ok(indexHtml.includes('data-testid="mob-nav-dog"'));
  assert.ok(indexHtml.includes('"source target"'));
  assert.ok(indexHtml.includes('"wheel wheel"'));
  assert.equal(indexHtml.includes('escapeHtml('), false);
  assert.equal(indexHtml.includes('burstConfetti('), false);
});

test('full persistence helpers preserve inventory traits, active Dog Road run, preferences, and chunked Telegram cloud backup', () => {
  const sampleGift = app.GIFTS[0];
  const giftMap = new Map(app.GIFTS.map((g: { id: string }) => [g.id, g]));

  // Compact item round-trip preserves gift, backdrop, symbol, model, pattern, edition, and recomputed price
  const packed = app.packCompactItem({
    uid: 'it-test-1',
    giftId: sampleGift.id,
    basePrice: sampleGift.price,
    backdropIdx: 12,
    symbolIdx: 5,
    model: 'Gold',
    modelRarity: 15,
    symbolRarity: 20,
    pattern: 'Star',
    patternRarity: 12,
    edition: 42,
    createdAt: 1700000000000,
  });
  const unpacked = app.unpackCompactItem(packed, giftMap);
  assert.ok(unpacked);
  assert.equal(unpacked.uid, 'it-test-1');
  assert.equal(unpacked.giftId, sampleGift.id);
  assert.equal(unpacked.backdropIdx, 12);
  assert.equal(unpacked.symbolIdx, 5);
  assert.equal(unpacked.model, 'Gold');
  assert.equal(unpacked.edition, 42);
  assert.ok(unpacked.price >= 50);
  assert.equal(app.unpackCompactItem({ g: 'missing-id' }, giftMap), null);

  // Active Dog Road run with pending NFTs survives reload
  const restoredDog = app.sanitizeDogState({
    status: 'running',
    lane: 3,
    pendingLoot: [packed],
    crashedLane: -1,
    lastWin: null,
  }, giftMap);
  assert.equal(restoredDog.status, 'running');
  assert.equal(restoredDog.lane, 3);
  assert.equal(restoredDog.pendingLoot.length, 1);
  assert.equal(restoredDog.pendingLoot[0].giftId, sampleGift.id);

  const crashedDog = app.sanitizeDogState({
    status: 'crashed',
    lane: 2,
    pendingLoot: [packed],
    crashedLane: 3,
  }, giftMap);
  assert.equal(crashedDog.status, 'crashed');
  assert.equal(crashedDog.pendingLoot.length, 0);
  assert.equal(crashedDog.crashedLane, 3);

  // Cloud chunking respects Telegram CloudStorage per-key size limit
  const bigStr = 'x'.repeat(8000);
  const chunks = app.splitIntoCloudChunks(bigStr, app.TG_CLOUD_MAX_CHUNK);
  assert.equal(chunks.length, 3);
  assert.equal(chunks.join(''), bigStr);
  assert.ok(chunks.every((c: string) => c.length <= app.TG_CLOUD_MAX_CHUNK));

  // Merge timestamp logic never overwrites newer local state
  assert.equal(app.shouldRestoreFromCloud(0, 1000, false), true);
  assert.equal(app.shouldRestoreFromCloud(1000, 2000, true), true);
  assert.equal(app.shouldRestoreFromCloud(3000, 2000, true), false);

  // View sanitizer validates allowed routes
  assert.equal(app.sanitizePersistedView('dog'), 'dog');
  assert.equal(app.sanitizePersistedView('profile'), 'profile');
  assert.equal(app.sanitizePersistedView('invalid'), 'cases');

  // Exit lifecycle flushes and scene persistence exist in index.html
  assert.ok(indexHtml.includes("addEventListener('pagehide', flushStateOnExit)"));
  assert.ok(indexHtml.includes("addEventListener('beforeunload', flushStateOnExit)"));
  assert.ok(indexHtml.includes("addEventListener('visibilitychange'"));
  assert.ok(indexHtml.includes('starvault_scene_v1'));
  assert.ok(indexHtml.includes(app.TG_CLOUD_META_KEY));
});

