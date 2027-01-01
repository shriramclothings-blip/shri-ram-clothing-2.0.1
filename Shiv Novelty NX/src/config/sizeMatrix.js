/**
 * Shiv Novelty NX — Universal Multi-Category Size Matrix & Attribute Definitions
 * ZERO clothing-specific sizes (NO S/M/L/XL, NO garment waist/chest defaults).
 * Matches backend/config/tenantSizeMatrices.js cleanly.
 */

export const SIZE_MODES = [
  { key: 'no_size', label: 'No Size', short: 'No Size', desc: 'Direct Add to Cart — no selector shown (hair clips, earrings, cosmetics, gadgets).' },
  { key: 'free_size', label: 'Free Size', short: 'FREE SIZE', desc: 'Adjustable or flexible fit. Shows "Size: FREE SIZE" badge.' },
  { key: 'standard_size', label: 'Standard Size', short: 'STANDARD SIZE', desc: 'Single predefined standard size. Shows "Size: STANDARD SIZE" badge.' },
  { key: 'multiple_sizes', label: 'Multiple Sizes', short: 'Multi-Size', desc: 'Category-specific selectable sizes (bangles 2.2–2.10, rings, belts 28"–40", watches).' },
  { key: 'custom_size', label: 'Custom Size', short: 'Custom', desc: 'Define custom size labels and values for specialized products.' },
];

export const RETAIL_SIZE_SYSTEMS = {
  no_size: { key: 'no_size', label: 'No Size Required', mode: 'no_size', selectorLabel: '', unit: null, suggested: [], all: [] },
  free_size: { key: 'free_size', label: 'Free Size / Adjustable', mode: 'free_size', selectorLabel: 'Size', unit: null, suggested: ['FREE SIZE'], all: ['FREE SIZE'] },
  standard_size: { key: 'standard_size', label: 'Standard Size', mode: 'standard_size', selectorLabel: 'Size', unit: null, suggested: ['STANDARD SIZE'], all: ['STANDARD SIZE'] },
  bangle_size: { key: 'bangle_size', label: 'Bangle Size (Indian)', mode: 'multiple_sizes', selectorLabel: 'Bangle Size', unit: 'in', suggested: ['2.2', '2.4', '2.6', '2.8', '2.10'], all: ['2.2', '2.4', '2.6', '2.8', '2.10', '2.12'] },
  ring_size: { key: 'ring_size', label: 'Ring Size (Indian)', mode: 'multiple_sizes', selectorLabel: 'Ring Size', unit: 'in', suggested: ['6', '8', '10', '12', '14', '16', '18'], all: ['6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '20', '22'] },
  bracelet_size: { key: 'bracelet_size', label: 'Bracelet Size', mode: 'multiple_sizes', selectorLabel: 'Bracelet Size', unit: 'in', suggested: ['6.0"', '6.5"', '7.0"', '7.5"', 'Adjustable'], all: ['5.5"', '6.0"', '6.5"', '7.0"', '7.5"', '8.0"', 'Adjustable'] },
  necklace_length: { key: 'necklace_length', label: 'Necklace Length', mode: 'multiple_sizes', selectorLabel: 'Necklace Length', unit: 'in', suggested: ['16" (Choker)', '18" (Princess)', '20" (Matinee)', 'Adjustable'], all: ['14" (Collar)', '16" (Choker)', '18" (Princess)', '20" (Matinee)', '24" (Opera)', '30" (Long)', 'Adjustable'] },
  belt_size: { key: 'belt_size', label: 'Belt Length (Inches)', mode: 'multiple_sizes', selectorLabel: 'Belt Length', unit: 'in', suggested: ['28"', '30"', '32"', '34"', '36"', '38"', '40"'], all: ['28"', '30"', '32"', '34"', '36"', '38"', '40"', '42"', '44"', 'Free Size'] },
  watch_size: { key: 'watch_size', label: 'Watch Case Diameter', mode: 'multiple_sizes', selectorLabel: 'Case Diameter', unit: 'mm', suggested: ['32mm', '36mm', '40mm', '42mm'], all: ['26mm', '28mm', '30mm', '32mm', '34mm', '36mm', '38mm', '40mm', '42mm', '44mm', '46mm', 'Standard'] },
  custom: { key: 'custom', label: 'Custom Size', mode: 'custom_size', selectorLabel: 'Select Option', unit: null, suggested: [], all: [] },
};

export const ATTRIBUTE_LIBRARY = {
  colour: { key: 'colour', label: 'Colour', type: 'text', placeholder: 'Gold, Rose Gold, Black, Multicolour' },
  material: { key: 'material', label: 'Material', type: 'select', options: ['Alloy', 'Brass', 'Gold Plated', 'Silver Plated', 'Stainless Steel', 'Oxidised Metal', 'Acrylic', 'Plastic', 'Fabric / Satin', 'Velvet', 'Leather', 'PU Leather', 'Silicone', 'Pearl', 'Kundan', 'Stone', 'Wood', 'Glass', 'Cotton'] },
  design: { key: 'design', label: 'Design', type: 'text', placeholder: 'Floral, Pearl, Minimal, Kundan, Butterfly' },
  pack_quantity: { key: 'pack_quantity', label: 'Pack Quantity', type: 'select', options: ['Single (1 Pc)', 'Pack of 2', 'Pack of 3', 'Pack of 4', 'Pack of 6', 'Pack of 12', 'Combo Set'] },
  set_quantity: { key: 'set_quantity', label: 'Set Quantity', type: 'select', options: ['1 Piece', 'Pair (2 Pcs)', 'Set of 3', 'Set of 4', 'Set of 6', 'Set of 12', 'Bridal Set'] },
  volume: { key: 'volume', label: 'Volume (ml)', type: 'select', options: ['10 ml', '15 ml', '20 ml', '30 ml', '50 ml', '75 ml', '100 ml', '120 ml', '150 ml', '200 ml', '250 ml', '300 ml', '500 ml'] },
  weight: { key: 'weight', label: 'Weight (g)', type: 'select', options: ['10 g', '20 g', '25 g', '50 g', '75 g', '100 g', '150 g', '200 g', '250 g', '500 g', '1 kg'] },
  brand: { key: 'brand', label: 'Brand', type: 'text', placeholder: 'Brand name' },
  product_type: { key: 'product_type', label: 'Product Type', type: 'text', placeholder: 'Claw Clip, Stud, Serum, Analog Watch' },
  variant_shade: { key: 'variant_shade', label: 'Shade / Variant', type: 'text', placeholder: 'Rose Matte, SPF 50+, Vitamin C' },
  bundle_quantity: { key: 'bundle_quantity', label: 'Bundle Quantity', type: 'text', placeholder: 'Combo of 3, Gift Box' },
  buckle_type: { key: 'buckle_type', label: 'Buckle Type', type: 'select', options: ['Pin Buckle', 'Auto-Lock', 'Reversible', 'Plate Buckle', 'D-Ring', 'Snap'] },
  belt_length: { key: 'belt_length', label: 'Belt Length', type: 'select', options: ['28"', '30"', '32"', '34"', '36"', '38"', '40"', '42"', '44"', 'Adjustable / Free Size'] },
  dial_colour: { key: 'dial_colour', label: 'Dial Colour', type: 'text', placeholder: 'Black, White, Blue, Champagne' },
  dial_type: { key: 'dial_type', label: 'Dial Type', type: 'select', options: ['Analog', 'Digital', 'Chronograph', 'Analog-Digital', 'Smart'] },
  strap_material: { key: 'strap_material', label: 'Strap Material', type: 'select', options: ['Leather', 'PU Leather', 'Stainless Steel', 'Mesh Metal', 'Silicone', 'Nylon', 'Resin'] },
  strap_colour: { key: 'strap_colour', label: 'Strap Colour', type: 'text', placeholder: 'Brown, Black, Silver, Rose Gold' },
  strap_width: { key: 'strap_width', label: 'Strap Width', type: 'select', options: ['14mm', '16mm', '18mm', '20mm', '22mm', '24mm'] },
  strap_length: { key: 'strap_length', label: 'Strap Length', type: 'select', options: ['Standard', 'Adjustable', 'Short', 'Long'] },
  case_diameter: { key: 'case_diameter', label: 'Case Diameter', type: 'select', options: ['26mm', '28mm', '30mm', '32mm', '34mm', '36mm', '38mm', '40mm', '42mm', '44mm', '46mm'] },
  watch_features: { key: 'watch_features', label: 'Features', type: 'text', placeholder: 'Water Resistant, Date Display' },
  model: { key: 'model', label: 'Model', type: 'text', placeholder: 'Model number / code' },
  capacity: { key: 'capacity', label: 'Capacity', type: 'text', placeholder: '10000mAh, 64GB, 500ml' },
  connectivity: { key: 'connectivity', label: 'Connectivity', type: 'select', options: ['USB-C', 'Lightning', 'Micro-USB', 'USB-A', 'Bluetooth 5.3', 'Wired 3.5mm', 'Wireless', 'Not Applicable'] },
  dimensions: { key: 'dimensions', label: 'Dimensions', type: 'text', placeholder: '12 × 6 × 3 cm' },
  specs: { key: 'specs', label: 'Specifications', type: 'text', placeholder: 'Key technical specifications' },
  finish: { key: 'finish', label: 'Finish', type: 'select', options: ['Matte', 'Glossy', 'Antique', 'Oxidised', 'Brushed Metal', 'Chrome', 'Natural'] },
  piece_count: { key: 'piece_count', label: 'Piece Count', type: 'text', placeholder: '12-Piece Kit' },
};

export const COLOUR_SWATCHES = [
  { name: 'Gold', hex: '#D4AF37' },
  { name: 'Rose Gold', hex: '#E0A899' },
  { name: 'Silver', hex: '#C0C0C0' },
  { name: 'Black', hex: '#111827' },
  { name: 'White', hex: '#F8FAFC' },
  { name: 'Pink', hex: '#EC4899' },
  { name: 'Red', hex: '#DC2626' },
  { name: 'Maroon', hex: '#7F1D1D' },
  { name: 'Pearl White', hex: '#F3EFE6' },
  { name: 'Lavender', hex: '#A78BFA' },
  { name: 'Mint Green', hex: '#6EE7B7' },
  { name: 'Navy Blue', hex: '#1E3A5F' },
  { name: 'Brown', hex: '#78350F' },
  { name: 'Multicolour', hex: '#8B5CF6' },
];

export const CATEGORY_PRESETS = [
  { match: /(bangle|kada|chooda)/, label: 'Bangles', mode: 'multiple_sizes', system: 'bangle_size', attrs: ['colour', 'material', 'design', 'set_quantity'], guideSlug: 'bangles', filterKeys: ['material', 'colour', 'design', 'price', 'in_stock'] },
  { match: /(\brings?\b|finger-ring|band-ring)/, label: 'Rings', mode: 'multiple_sizes', system: 'ring_size', attrs: ['colour', 'material', 'design', 'set_quantity'], guideSlug: 'rings', filterKeys: ['material', 'colour', 'design', 'price', 'in_stock'] },
  { match: /(bracelet|anklet|payal)/, label: 'Bracelets & Anklets', mode: 'free_size', system: 'free_size', attrs: ['colour', 'material', 'design', 'set_quantity'], guideSlug: null, filterKeys: ['material', 'colour', 'design', 'price', 'in_stock'] },
  { match: /(necklace|pendant|mangalsutra|choker|jewellery-set|chain)/, label: 'Necklaces & Sets', mode: 'standard_size', system: 'standard_size', attrs: ['colour', 'material', 'design', 'set_quantity'], guideSlug: null, filterKeys: ['material', 'colour', 'design', 'price', 'in_stock'] },
  { match: /(earring|jhumka|stud|hoop|drop-earring|bali)/, label: 'Earrings', mode: 'standard_size', system: 'standard_size', attrs: ['design', 'colour', 'material', 'pack_quantity'], guideSlug: null, filterKeys: ['material', 'colour', 'design', 'price', 'in_stock'] },
  { match: /(jewellery|jewelry|imitation)/, label: 'Jewellery', mode: 'no_size', system: 'no_size', attrs: ['material', 'colour', 'design', 'set_quantity'], guideSlug: null, filterKeys: ['material', 'colour', 'design', 'price', 'in_stock'] },
  { match: /(\bbelts?\b)/, label: 'Belts', mode: 'multiple_sizes', system: 'belt_size', attrs: ['colour', 'material', 'buckle_type', 'belt_length'], guideSlug: 'belts-watches', filterKeys: ['material', 'belt_length', 'colour', 'buckle_type', 'price', 'in_stock'] },
  { match: /(watch|strap|timepiece)/, label: 'Watches', mode: 'standard_size', system: 'watch_size', attrs: ['dial_colour', 'dial_type', 'strap_material', 'strap_colour', 'case_diameter', 'strap_width', 'strap_length', 'watch_features'], guideSlug: 'wrist-watches', filterKeys: ['dial_type', 'strap_material', 'case_diameter', 'colour', 'price', 'in_stock'] },
  { match: /(hair-clip|claw-clip|hair-pin|rubber-band|scrunchie|hair-band|hair-comb|hair-accessor|clutch)/, label: 'Hair Accessories', mode: 'no_size', system: 'no_size', attrs: ['colour', 'design', 'pack_quantity', 'material'], guideSlug: null, filterKeys: ['product_type', 'colour', 'material', 'pack_quantity', 'price', 'in_stock'] },
  { match: /(skincare|face-wash|moisturiz|sunscreen|serum|cream|cleanser|toner|lip-care|body-care)/, label: 'Skincare', mode: 'no_size', system: 'no_size', attrs: ['brand', 'product_type', 'volume', 'weight', 'pack_quantity', 'variant_shade'], guideSlug: null, filterKeys: ['brand', 'product_type', 'volume', 'weight', 'price', 'in_stock'] },
  { match: /(beauty|makeup|cosmetic|grooming|personal-care)/, label: 'Beauty & Personal Care', mode: 'no_size', system: 'no_size', attrs: ['brand', 'product_type', 'volume', 'weight', 'variant_shade', 'pack_quantity'], guideSlug: null, filterKeys: ['brand', 'product_type', 'volume', 'colour', 'price', 'in_stock'] },
  { match: /(electronic|gadget|mobile-accessor|charg|led|cable|earphone|powerbank)/, label: 'Electronics & Gadgets', mode: 'no_size', system: 'no_size', attrs: ['model', 'connectivity', 'capacity', 'dimensions', 'colour', 'specs'], guideSlug: null, filterKeys: ['brand', 'connectivity', 'colour', 'price', 'in_stock'] },
  { match: /(tool|repair|multipurpose|equipment|hardware)/, label: 'General Purpose Tools', mode: 'no_size', system: 'no_size', attrs: ['material', 'dimensions', 'piece_count', 'finish', 'specs'], guideSlug: null, filterKeys: ['material', 'price', 'in_stock'] },
  { match: /(bag|wallet|pouch|keychain|handbag)/, label: 'Bags & Accessories', mode: 'standard_size', system: 'standard_size', attrs: ['colour', 'material', 'design', 'dimensions'], guideSlug: null, filterKeys: ['material', 'colour', 'price', 'in_stock'] },
  { match: /(daily-essential|household|storage|cleaning|utility)/, label: 'Daily Essentials', mode: 'no_size', system: 'no_size', attrs: ['material', 'pack_quantity', 'colour', 'capacity', 'dimensions'], guideSlug: null, filterKeys: ['material', 'pack_quantity', 'colour', 'price', 'in_stock'] },
];

export const DEFAULT_PRESET = {
  label: 'General Retail',
  mode: 'no_size',
  system: 'no_size',
  attrs: ['colour', 'material', 'design', 'pack_quantity'],
  guideSlug: null,
  filterKeys: ['material', 'colour', 'brand', 'price', 'in_stock'],
};

export function detectPresetForCategory(categorySlug = '', categoryName = '', title = '') {
  const haystack = `${categorySlug} ${categoryName} ${title}`.toLowerCase();
  return CATEGORY_PRESETS.find((p) => p.match.test(haystack)) || DEFAULT_PRESET;
}

export function getSizeModeBadge(mode = 'no_size') {
  if (mode === 'free_size') return 'FREE SIZE';
  if (mode === 'standard_size') return 'STANDARD SIZE';
  if (mode === 'no_size') return 'No Size';
  if (mode === 'custom_size') return 'Custom Size';
  return 'Multi-Size';
}

export function getSelectorLabel(sizeSystem = '', categorySlug = '', categoryName = '') {
  const sys = RETAIL_SIZE_SYSTEMS[sizeSystem];
  if (sys?.selectorLabel) return sys.selectorLabel;
  const preset = detectPresetForCategory(categorySlug, categoryName, '');
  return RETAIL_SIZE_SYSTEMS[preset.system]?.selectorLabel || 'Select Size';
}

export const FILTER_META = {
  material: { key: 'material', label: 'Material', options: ATTRIBUTE_LIBRARY.material.options },
  colour: { key: 'colour', label: 'Colour', options: COLOUR_SWATCHES.map((c) => c.name) },
  design: { key: 'design', label: 'Design', type: 'text', placeholder: 'e.g. Floral, Pearl, Kundan' },
  brand: { key: 'brand', label: 'Brand', type: 'text', placeholder: 'e.g. Lakme, Minimalist' },
  product_type: { key: 'product_type', label: 'Product Type', type: 'text', placeholder: 'e.g. Claw Clip, Serum' },
  pack_quantity: { key: 'pack_quantity', label: 'Pack Quantity', options: ATTRIBUTE_LIBRARY.pack_quantity.options },
  volume: { key: 'volume', label: 'Volume (ml)', options: ATTRIBUTE_LIBRARY.volume.options },
  weight: { key: 'weight', label: 'Weight (g)', options: ATTRIBUTE_LIBRARY.weight.options },
  belt_length: { key: 'belt_length', label: 'Belt Length', options: ATTRIBUTE_LIBRARY.belt_length.options },
  buckle_type: { key: 'buckle_type', label: 'Buckle Type', options: ATTRIBUTE_LIBRARY.buckle_type.options },
  dial_type: { key: 'dial_type', label: 'Dial Type', options: ATTRIBUTE_LIBRARY.dial_type.options },
  strap_material: { key: 'strap_material', label: 'Strap Material', options: ATTRIBUTE_LIBRARY.strap_material.options },
  case_diameter: { key: 'case_diameter', label: 'Case Diameter', options: ATTRIBUTE_LIBRARY.case_diameter.options },
  connectivity: { key: 'connectivity', label: 'Connectivity', options: ATTRIBUTE_LIBRARY.connectivity.options },
};

export function getShopFiltersForCategory(categorySlug = '', categoryName = '') {
  const preset = detectPresetForCategory(categorySlug, categoryName, '');
  return preset.filterKeys
    .filter((k) => k !== 'price' && k !== 'in_stock')
    .map((k) => FILTER_META[k])
    .filter(Boolean);
}
