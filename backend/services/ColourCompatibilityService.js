/**
 * ColourCompatibilityService
 * Implements colour-theory mathematics (HSL/RGB), neutral & contrast harmony,
 * warm/cool balance, and configurable multi-factor fashion compatibility scoring.
 */

const COLOUR_PALETTE = [
  { name: 'Navy Blue',   aliases: ['navy', 'navy blue', 'midnight blue', 'dark blue'], family: 'Blue',    hex: '#1B2A4A', temp: 'cool',    isNeutral: true },
  { name: 'Sky Blue',    aliases: ['sky blue', 'light blue', 'ice blue', 'powder blue'], family: 'Blue', hex: '#6CB4EE', temp: 'cool',   isNeutral: false },
  { name: 'Royal Blue',  aliases: ['royal blue', 'cobalt'], family: 'Blue', hex: '#2B50AA', temp: 'cool', isNeutral: false },
  { name: 'Blue',        aliases: ['blue', 'denim blue', 'indigo'], family: 'Blue', hex: '#2563EB', temp: 'cool', isNeutral: false },
  { name: 'Off White',   aliases: ['off white', 'off-white', 'ivory'], family: 'White', hex: '#FAF7F2', temp: 'neutral', isNeutral: true },
  { name: 'White',       aliases: ['white', 'pure white', 'snow'], family: 'White', hex: '#F4F4F0', temp: 'neutral', isNeutral: true },
  { name: 'Beige',       aliases: ['beige', 'sand', 'oatmeal', 'fawn'], family: 'Beige', hex: '#D8C7A8', temp: 'warm', isNeutral: true },
  { name: 'Cream',       aliases: ['cream', 'ecru'], family: 'Beige', hex: '#EFE4CE', temp: 'warm', isNeutral: true },
  { name: 'Khaki',       aliases: ['khaki', 'camel', 'taupe'], family: 'Brown', hex: '#B5A684', temp: 'warm', isNeutral: true },
  { name: 'Charcoal',    aliases: ['charcoal', 'dark grey', 'slate', 'graphite'], family: 'Grey', hex: '#374151', temp: 'neutral', isNeutral: true },
  { name: 'Grey',        aliases: ['grey', 'gray', 'ash', 'heather grey', 'silver'], family: 'Grey', hex: '#8B8E94', temp: 'neutral', isNeutral: true },
  { name: 'Black',       aliases: ['black', 'jet black', 'onyx', 'obsidian'], family: 'Black', hex: '#18181B', temp: 'neutral', isNeutral: true },
  { name: 'Olive Green', aliases: ['olive', 'olive green', 'sage', 'army green'], family: 'Green', hex: '#556B2F', temp: 'warm', isNeutral: false },
  { name: 'Forest Green',aliases: ['forest green', 'dark green', 'emerald', 'bottle green'], family: 'Green', hex: '#1E5631', temp: 'cool', isNeutral: false },
  { name: 'Green',       aliases: ['green', 'mint', 'teal green'], family: 'Green', hex: '#2E6F40', temp: 'cool', isNeutral: false },
  { name: 'Maroon',      aliases: ['maroon', 'wine', 'burgundy', 'oxblood'], family: 'Red', hex: '#6E1D27', temp: 'warm', isNeutral: false },
  { name: 'Red',         aliases: ['red', 'crimson', 'brick red'], family: 'Red', hex: '#B91C1C', temp: 'warm', isNeutral: false },
  { name: 'Mustard',     aliases: ['mustard', 'ochre', 'gold', 'amber'], family: 'Yellow', hex: '#C9972C', temp: 'warm', isNeutral: false },
  { name: 'Yellow',      aliases: ['yellow', 'lemon'], family: 'Yellow', hex: '#EAB308', temp: 'warm', isNeutral: false },
  { name: 'Tan',         aliases: ['tan', 'cognac', 'caramel'], family: 'Brown', hex: '#C68B59', temp: 'warm', isNeutral: false },
  { name: 'Brown',       aliases: ['brown', 'chocolate', 'coffee', 'espresso'], family: 'Brown', hex: '#5C3A21', temp: 'warm', isNeutral: true },
  { name: 'Pink',        aliases: ['pink', 'blush', 'rose', 'peach'], family: 'Pink', hex: '#E5989B', temp: 'warm', isNeutral: false },
  { name: 'Lavender',    aliases: ['lavender', 'lilac', 'mauve', 'purple'], family: 'Purple', hex: '#9F8FEF', temp: 'cool', isNeutral: false },
];

const PALETTE_BY_NAME = new Map(COLOUR_PALETTE.map(c => [c.name.toLowerCase(), c]));

function hexToRgb(hex = '#18181B') {
  const clean = String(hex || '').replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map(ch => ch + ch).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 24, g: 24, b: 27 };
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHsl({ r, g, b }) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn: h = (gn - bn) / d + (gn < bn ? 6 : 0); break;
      case gn: h = (bn - rn) / d + 2; break;
      default: h = (rn - gn) / d + 4; break;
    }
    h /= 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function normalizeColourEntry(nameOrHex, fallbackHex = null) {
  const raw = String(nameOrHex || '').trim();
  const byName = PALETTE_BY_NAME.get(raw.toLowerCase());
  if (byName) {
    const rgb = hexToRgb(byName.hex);
    const hsl = rgbToHsl(rgb);
    return { ...byName, rgb, hsl };
  }
  const hex = /^#?[0-9a-f]{3,6}$/i.test(raw)
    ? (raw.startsWith('#') ? raw : `#${raw}`)
    : (fallbackHex || '#374151');
  const rgb = hexToRgb(hex);
  const hsl = rgbToHsl(rgb);
  let family = 'Neutral';
  let temp = 'neutral';
  if (hsl.s >= 18 && hsl.l > 10 && hsl.l < 93) {
    if (hsl.h >= 330 || hsl.h < 20) { family = 'Red'; temp = 'warm'; }
    else if (hsl.h < 45) { family = 'Brown'; temp = 'warm'; }
    else if (hsl.h < 70) { family = 'Yellow'; temp = 'warm'; }
    else if (hsl.h < 165) { family = 'Green'; temp = 'cool'; }
    else if (hsl.h < 255) { family = 'Blue'; temp = 'cool'; }
    else if (hsl.h < 330) { family = 'Purple'; temp = 'cool'; }
  } else if (hsl.l <= 18) {
    family = 'Black';
  } else if (hsl.l >= 85) {
    family = 'White';
  } else {
    family = 'Grey';
  }
  return {
    name: raw || family,
    family,
    hex,
    rgb,
    hsl,
    temp,
    isNeutral: hsl.s < 20 || ['Black', 'White', 'Grey', 'Beige'].includes(family),
  };
}

function detectColourFromText(text = '', catSlug = '') {
  const lower = String(text || '').toLowerCase();
  const found = [];
  for (const c of COLOUR_PALETTE) {
    for (const alias of c.aliases) {
      const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (re.test(lower)) {
        found.push(c);
        break;
      }
    }
  }
  if (found.length) return { primary: found[0], secondary: found[1] || null };

  // Smart deterministic fallback by category/title when colour not explicitly written
  const slug = String(catSlug || '').toLowerCase();
  const isTee = slug.includes('t-shirt') || slug.includes('tee') || lower.includes('t-shirt') || lower.includes('t shirt');
  if (lower.includes('track') || lower.includes('jogger')) return { primary: PALETTE_BY_NAME.get('off white'), secondary: PALETTE_BY_NAME.get('black') };
  if (slug.includes('jeans')) return { primary: PALETTE_BY_NAME.get('sky blue'), secondary: PALETTE_BY_NAME.get('charcoal') };
  if (lower.includes('check') || lower.includes('cheque')) return { primary: PALETTE_BY_NAME.get('navy blue'), secondary: PALETTE_BY_NAME.get('white') };
  if (lower.includes('traditional') || slug.includes('kurta') || slug.includes('ethnic')) return { primary: PALETTE_BY_NAME.get('beige'), secondary: PALETTE_BY_NAME.get('maroon') };
  if (lower.includes('nirvana') || lower.includes('oversize')) return { primary: PALETTE_BY_NAME.get('charcoal'), secondary: PALETTE_BY_NAME.get('black') };
  if (lower.includes('bird') || lower.includes('silk')) return { primary: PALETTE_BY_NAME.get('grey'), secondary: PALETTE_BY_NAME.get('white') };
  if (isTee) return { primary: PALETTE_BY_NAME.get('white'), secondary: PALETTE_BY_NAME.get('black') };
  if (slug.includes('shirt') || lower.includes('shirt')) return { primary: PALETTE_BY_NAME.get('off white'), secondary: PALETTE_BY_NAME.get('navy blue') };
  return { primary: PALETTE_BY_NAME.get('black'), secondary: null };
}

function inferProductAttributes(product = {}) {
  const text = `${product.title || ''} ${product.description || ''}`.toLowerCase();
  const cat = String(product.category_slug || product.cat_slug || product.category_name || '').toLowerCase();

  const detected = detectColourFromText(text, cat);
  const primary = product.primary_colour
    ? normalizeColourEntry(product.primary_colour, product.hex_colour)
    : normalizeColourEntry(detected.primary.name, detected.primary.hex);
  const secondary = product.secondary_colour
    ? normalizeColourEntry(product.secondary_colour)
    : (detected.secondary ? normalizeColourEntry(detected.secondary.name, detected.secondary.hex) : null);

  let pattern = product.pattern || 'Solid';
  if (!product.pattern) {
    if (/check|cheque|plaid|tartan/.test(text)) pattern = 'Checked';
    else if (/floral|botanical|flower|bird/.test(text)) pattern = 'Printed';
    else if (/zig\s*zag|textured|knit|waffle/.test(text)) pattern = 'Textured';
    else if (/stripe|striped/.test(text)) pattern = 'Striped';
    else if (/aesthetic|graphic|nirvana|traditional design/.test(text)) pattern = 'Graphic';
  }

  let fabric = product.fabric || 'Cotton Blend';
  if (!product.fabric) {
    if (/cotton silk/.test(text)) fabric = 'Cotton Silk';
    else if (/pure cotton|100% cotton/.test(text)) fabric = 'Pure Cotton';
    else if (/linen/.test(text)) fabric = 'Linen';
    else if (/jeans|denim/.test(text) || cat.includes('jean')) fabric = 'Denim';
    else if (/track|jogger|active/.test(text) || cat.includes('active')) fabric = 'Performance Knit';
    else if (/fleece|hoodie/.test(text)) fabric = 'Cotton Fleece';
  }

  let style = product.style || 'Casual';
  const isTeeProd = cat.includes('t-shirt') || cat.includes('tee') || /t-shirt|t shirt/.test(text);
  if (!product.style) {
    if (/formal|blazer|suit|tuxedo/.test(text) || cat.includes('formal') || cat.includes('blazer') || cat.includes('suit')) style = 'Formal';
    else if (/kurta|sherwani|pathani|nehru|ethnic/.test(text) || cat.includes('kurta') || cat.includes('ethnic') || cat.includes('sherwani')) style = 'Traditional';
    else if (/oversize|down shoulder|cargo|track|jogger/.test(text)) style = 'Streetwear';
    else if (!isTeeProd && (/double pocket|korean|cotton silk|floral|check|cheque/.test(text) || cat.includes('shirt') || cat.includes('chino'))) style = 'Smart Casual';
  }

  let occasion = product.occasion || 'Everyday';
  if (!product.occasion) {
    if (style === 'Formal') occasion = 'Work & Office';
    else if (style === 'Traditional') occasion = 'Festive & Traditional';
    else if (style === 'Smart Casual') occasion = 'Smart Everyday & Evening';
    else if (/track|jogger|active/.test(text)) occasion = 'Athleisure & Travel';
    else occasion = 'Weekend & Casual';
  }

  const availColours = Array.isArray(product.available_colours) && product.available_colours.length
    ? product.available_colours
    : [
        { name: primary.name, hex: primary.hex },
        ...(secondary ? [{ name: secondary.name, hex: secondary.hex }] : []),
      ];

  return {
    primary_colour: primary.name,
    secondary_colour: secondary?.name || null,
    colour_family: product.colour_family || primary.family,
    hex_colour: product.hex_colour || primary.hex,
    rgb_value: product.rgb_value || primary.rgb,
    hsl_value: product.hsl_value || primary.hsl,
    colour_temperature: product.colour_temperature || primary.temp,
    pattern,
    fabric,
    style,
    occasion,
    available_colours: availColours,
    _meta: { primary, secondary },
  };
}

function getHueDifference(h1, h2) {
  const diff = Math.abs((Number(h1) || 0) - (Number(h2) || 0)) % 360;
  return diff > 180 ? 360 - diff : diff;
}

/**
 * Compute fashion colour compatibility score (0..100) using colour theory.
 */
function scoreColourHarmony(sourceAttrs, targetAttrs) {
  const s = sourceAttrs._meta?.primary || normalizeColourEntry(sourceAttrs.primary_colour, sourceAttrs.hex_colour);
  const t = targetAttrs._meta?.primary || normalizeColourEntry(targetAttrs.primary_colour, targetAttrs.hex_colour);

  const sHsl = sourceAttrs.hsl_value || s.hsl;
  const tHsl = targetAttrs.hsl_value || t.hsl;
  const lightnessDiff = Math.abs(sHsl.l - tHsl.l);
  const hDiff = getHueDifference(sHsl.h, tHsl.h);

  // Neutral-to-anything pairings form the backbone of wearable menswear/womenswear outfits
  if (s.isNeutral || t.isNeutral) {
    if (s.name === t.name) {
      if (['Black', 'White', 'Navy Blue', 'Charcoal'].includes(s.name)) {
        return { score: 85, harmonyType: 'Monochromatic Neutral', reason: `Tonal ${s.name} pairing with clean silhouette contrast` };
      }
      return { score: 78, harmonyType: 'Monochromatic Neutral', reason: `Coordinated ${s.name} tonal balance` };
    }
    const highContrast = lightnessDiff >= 28;
    const score = highContrast ? 96 : (lightnessDiff >= 14 ? 89 : 82);
    return {
      score,
      harmonyType: highContrast ? 'High-Contrast Neutral' : 'Neutral Harmony',
      reason: `${s.name} pairs cleanly with neutral ${t.name} for balanced visual contrast`,
    };
  }

  // Chromatic colour theory rules
  if (hDiff >= 150 && hDiff <= 210) {
    const balanced = lightnessDiff >= 15 ? 93 : 86;
    return {
      score: balanced,
      harmonyType: 'Complementary',
      reason: `${s.name} & ${t.name} sit opposite on the colour wheel (${hDiff}° contrast)`,
    };
  }
  if (hDiff >= 18 && hDiff <= 50) {
    return {
      score: 86,
      harmonyType: 'Analogous',
      reason: `Analogous ${s.name} & ${t.name} create smooth tonal flow`,
    };
  }
  if (hDiff < 18) {
    if (lightnessDiff >= 18) {
      return {
        score: 85,
        harmonyType: 'Monochromatic',
        reason: `Monochromatic ${s.family} shades with strong light-dark separation`,
      };
    }
    return { score: 66, harmonyType: 'Same Tone', reason: `Similar ${s.family} hue; add contrast piece for definition` };
  }
  if (hDiff >= 105 && hDiff <= 135) {
    return {
      score: 80,
      harmonyType: 'Triadic',
      reason: `Triadic ${s.name} & ${t.name} accent pairing`,
    };
  }

  // Warm / cool temperature contrast
  const tempBonus = s.temp !== t.temp ? 78 : 72;
  return {
    score: tempBonus,
    harmonyType: s.temp !== t.temp ? 'Warm-Cool Balance' : 'Temperature Match',
    reason: `${s.temp} ${s.name} balanced with ${t.temp} ${t.name}`,
  };
}

function scorePatternHarmony(p1 = 'Solid', p2 = 'Solid') {
  const a = String(p1 || 'Solid').toLowerCase();
  const b = String(p2 || 'Solid').toLowerCase();
  if (a === 'solid' && b === 'solid') return 92;
  if (a === 'solid' || b === 'solid') return 96; // Solid anchors checked/printed/floral
  if ((a === 'textured' && b !== 'printed') || (b === 'textured' && a !== 'printed')) return 84;
  if (a === b && a !== 'solid') return 42; // Pattern clash (checked + checked, floral + floral)
  return 58;
}

function scoreStyleCompatibility(s1 = 'Casual', s2 = 'Casual') {
  const matrix = {
    Casual:       { Casual: 98, 'Smart Casual': 88, Streetwear: 86, Formal: 42, Traditional: 38 },
    'Smart Casual': { 'Smart Casual': 98, Casual: 88, Formal: 78, Streetwear: 68, Traditional: 48 },
    Streetwear:   { Streetwear: 98, Casual: 88, 'Smart Casual': 65, Formal: 28, Traditional: 25 },
    Formal:       { Formal: 98, 'Smart Casual': 78, Traditional: 55, Casual: 38, Streetwear: 22 },
    Traditional:  { Traditional: 98, Formal: 62, 'Smart Casual': 52, Casual: 35, Streetwear: 20 },
  };
  return matrix[s1]?.[s2] ?? 65;
}

function scoreOccasionCompatibility(o1 = '', o2 = '') {
  if (!o1 || !o2) return 75;
  if (o1 === o2) return 98;
  const a = o1.toLowerCase();
  const b = o2.toLowerCase();
  if ((a.includes('casual') || a.includes('everyday')) && (b.includes('casual') || b.includes('everyday'))) return 88;
  if (a.includes('work') && b.includes('smart')) return 82;
  if (b.includes('work') && a.includes('smart')) return 82;
  if (a.includes('festive') && b.includes('evening')) return 70;
  return 55;
}

/**
 * Compute full weighted score (0..100) between source and target products.
 */
function scorePair(srcProduct, tgtProduct, { categoryScore = 75, weights = {}, customerPrefs = null } = {}) {
  const srcAttrs = inferProductAttributes(srcProduct);
  const tgtAttrs = inferProductAttributes(tgtProduct);

  const colourRes = scoreColourHarmony(srcAttrs, tgtAttrs);
  const patternScore = scorePatternHarmony(srcAttrs.pattern, tgtAttrs.pattern);
  const styleScore = scoreStyleCompatibility(srcAttrs.style, tgtAttrs.style);
  const occasionScore = scoreOccasionCompatibility(srcAttrs.occasion, tgtAttrs.occasion);

  // Customer preference affinity (0..100)
  let prefScore = 72;
  if (customerPrefs) {
    let bonus = 60;
    const tgtCat = Number(tgtProduct.category_id);
    if (customerPrefs.preferredCategoryIds?.includes(tgtCat)) bonus += 18;
    if (customerPrefs.preferredColours?.includes(tgtAttrs.colour_family)) bonus += 14;
    if (customerPrefs.avgPrice > 0) {
      const pPrice = Number(tgtProduct.discount_percent > 0 ? tgtProduct.price * (1 - tgtProduct.discount_percent / 100) : tgtProduct.price);
      const diffRatio = Math.abs(pPrice - customerPrefs.avgPrice) / Math.max(1, customerPrefs.avgPrice);
      if (diffRatio <= 0.35) bonus += 8;
    }
    prefScore = Math.min(100, bonus);
  }

  const wCol = Number(weights.weight_colour ?? 35);
  const wCat = Number(weights.weight_category ?? 25);
  const wSty = Number(weights.weight_style ?? 15);
  const wOcc = Number(weights.weight_occasion ?? 10);
  const wPat = Number(weights.weight_pattern ?? 5);
  const wPrf = Number(weights.weight_preference ?? 10);
  const wSum = Math.max(1, wCol + wCat + wSty + wOcc + wPat + wPrf);

  const weighted =
    (colourRes.score * wCol +
      categoryScore * wCat +
      styleScore * wSty +
      occasionScore * wOcc +
      patternScore * wPat +
      prefScore * wPrf) / wSum;

  const finalScore = Math.max(0, Math.min(100, Math.round(weighted)));

  return {
    score: finalScore,
    colour_score: colourRes.score,
    category_score: Math.round(categoryScore),
    style_score: styleScore,
    occasion_score: occasionScore,
    pattern_score: patternScore,
    preference_score: prefScore,
    harmony_type: colourRes.harmonyType,
    colour_pair: `${srcAttrs.primary_colour} + ${tgtAttrs.primary_colour}`,
    reason: colourRes.reason,
    source_attrs: srcAttrs,
    target_attrs: tgtAttrs,
  };
}

module.exports = {
  COLOUR_PALETTE,
  hexToRgb,
  rgbToHsl,
  normalizeColourEntry,
  detectColourFromText,
  inferProductAttributes,
  scoreColourHarmony,
  scorePatternHarmony,
  scoreStyleCompatibility,
  scoreOccasionCompatibility,
  scorePair,
};
