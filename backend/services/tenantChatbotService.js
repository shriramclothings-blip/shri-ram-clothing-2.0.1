'use strict';

const https = require('https');
const { pool } = require('../config/db');
const { getEffectiveBusinessId } = require('../middleware/tenant');

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

async function callGroq(messages, temperature = 0.6, maxTokens = 800) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey || apiKey.startsWith('REPLACE')) {
    return null;
  }

  const body = JSON.stringify({
    model: 'llama-3.3-70b-versatile',
    messages,
    temperature,
    max_tokens: maxTokens,
    stream: false,
  });

  return new Promise((resolve, reject) => {
    const req = https.request(
      GROQ_URL,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            const json = JSON.parse(data);
            if (res.statusCode !== 200) {
              return reject(new Error(json.error?.message || `Groq HTTP ${res.statusCode}`));
            }
            resolve(json?.choices?.[0]?.message?.content?.trim() || null);
          } catch (e) {
            reject(e);
          }
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(25000, () => { req.destroy(); reject(new Error('AI timeout')); });
    req.write(body);
    req.end();
  });
}

async function fetchTenantBusiness(businessId) {
  const res = await pool.query(
    `SELECT id, name, slug, tenant_key, phone, email, address, branding, policies, chatbot_config
     FROM src_businesses WHERE id = $1 AND is_active = TRUE LIMIT 1`,
    [businessId]
  );
  return res.rows[0] || {
    id: businessId,
    name: 'Shiv Novelty NX',
    tenant_key: 'shiv_novelty_nx',
    branding: { supportEmail: 'support@shivnoveltynx.in', freeShippingThreshold: 1599 },
    policies: {
      returnDays: 0,
      shippingSummary: 'Free shipping on orders above ₹1599. Dispatched within 24–48 hours.',
      refundSummary: 'All orders are carefully quality-checked before dispatch. For order support, contact our team.',
    },
    chatbot_config: { assistantName: 'Shivra' },
  };
}

async function searchTenantProducts(businessId, query) {
  const stopWords = new Set(['show', 'me', 'find', 'get', 'want', 'need', 'looking', 'for', 'any', 'some', 'the', 'a', 'an', 'with', 'have', 'do', 'you', 'your', 'tell', 'about', 'what', 'which', 'best', 'products', 'price', 'under', 'rs']);
  const tokens = String(query || '')
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w))
    .slice(0, 6);

  if (tokens.length === 0) {
    const res = await pool.query(
      `SELECT p.id, p.title, p.price, p.discount_percent, p.description, c.name AS category,
              (SELECT image_url FROM src_product_images WHERE product_id = p.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1) AS image
       FROM src_products p
       LEFT JOIN src_categories c ON c.id = p.category_id
       WHERE p.business_id = $1 AND p.deleted_at IS NULL AND p.status = 'approved'
       ORDER BY p.is_trending DESC, p.views DESC, p.created_at DESC
       LIMIT 6`,
      [businessId]
    );
    return res.rows;
  }

  const conds = tokens.map((_, i) => `(LOWER(p.title) LIKE $${i + 2} OR LOWER(COALESCE(p.description,'')) LIKE $${i + 2} OR LOWER(COALESCE(c.name,'')) LIKE $${i + 2})`);
  const params = [businessId, ...tokens.map((t) => `%${t}%`)];
  const res = await pool.query(
    `SELECT p.id, p.title, p.price, p.discount_percent, p.description, c.name AS category,
            (SELECT image_url FROM src_product_images WHERE product_id = p.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1) AS image
     FROM src_products p
     LEFT JOIN src_categories c ON c.id = p.category_id
     WHERE p.business_id = $1 AND p.deleted_at IS NULL AND p.status = 'approved'
       AND (${conds.join(' OR ')})
     ORDER BY p.is_featured DESC, p.views DESC, p.created_at DESC
     LIMIT 6`,
    params
  );
  return res.rows;
}

async function fetchTenantCategories(businessId) {
  const res = await pool.query(
    `SELECT c.name, c.slug, COUNT(p.id)::int AS product_count
     FROM src_categories c
     LEFT JOIN src_products p ON p.category_id = c.id AND p.business_id = $1 AND p.deleted_at IS NULL AND p.status = 'approved'
     WHERE c.business_id = $1 AND c.is_active = TRUE AND c.parent_id IS NULL
     GROUP BY c.id
     ORDER BY c.sort_order ASC, c.id ASC
     LIMIT 12`,
    [businessId]
  );
  return res.rows;
}

async function chatTenant(req, res) {
  const { message, conversation_history = [] } = req.body || {};
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ message: 'Message is required' });
  }

  try {
    const businessId = getEffectiveBusinessId(req);
    const biz = await fetchTenantBusiness(businessId);
    const assistantName = biz.chatbot_config?.assistantName || 'Assistant';
    const userMessage = message.trim();

    // Strict guard against cross-tenant probing
    const asksOtherBusiness = /\b(shri\s*ram|shriram|sr\s*clothings|other\s*store|other\s*tenant|other\s*business)\b/i.test(userMessage);
    if (asksOtherBusiness) {
      return res.json({
        response: `I am ${assistantName}, the shopping assistant exclusively for **${biz.name}**. I only have access to ${biz.name}'s products, orders, and store policies. How can I help you explore our categories or find something today?`,
        products: [],
        context: { type: 'tenant_boundary', tenant: biz.tenant_key },
        timestamp: new Date().toISOString(),
      });
    }

    // Order tracking lookup (strictly tenant- & user-scoped)
    const orderMatch = userMessage.match(/\b(SRC[A-Z0-9]{6,}|SNNX[A-Z0-9]{4,})\b/i);
    let orderContext = '';
    if (orderMatch && req.user?.id) {
      const oRes = await pool.query(
        `SELECT order_id, status, payment_status, total, created_at
         FROM src_orders
         WHERE business_id = $1 AND user_id = $2 AND UPPER(order_id) = UPPER($3)
         LIMIT 1`,
        [businessId, req.user.id, orderMatch[1]]
      );
      if (oRes.rows.length) {
        const o = oRes.rows[0];
        orderContext = `\nMatching customer order in ${biz.name}: #${o.order_id}, Status: ${o.status}, Payment: ${o.payment_status}, Total: ₹${o.total}.`;
      } else {
        orderContext = `\nNo order matching ${orderMatch[1]} was found in this customer's ${biz.name} account.`;
      }
    }

    const [products, categories] = await Promise.all([
      searchTenantProducts(businessId, userMessage),
      fetchTenantCategories(businessId),
    ]);

    const formatPrice = (p) => {
      const price = Number(p.price || 0);
      const disc = Number(p.discount_percent || 0);
      return disc > 0 ? Math.round(price * (1 - disc / 100)) : price;
    };

    const productCards = products.map((p) => ({
      id: p.id,
      title: p.title,
      category: p.category,
      price: Number(p.price),
      final_price: formatPrice(p),
      discount_percent: Number(p.discount_percent || 0),
      image: p.image || null,
    }));

    const sysPrompt = [
      `You are ${assistantName}, the official AI shopping assistant for ${biz.name}.`,
      `Brand overview: ${biz.chatbot_config?.brandDescription || biz.name}`,
      `STRICT ISOLATION RULE: You ONLY serve ${biz.name}. Never mention, reference, compare with, or disclose products, policies, or data from any other store or business.`,
      `Support email: ${biz.branding?.supportEmail || biz.email || 'support@shivnoveltynx.in'}`,
      `Shipping policy: ${biz.policies?.shippingSummary || 'Free shipping above ₹1599.'}`,
      `Quality policy: All orders are carefully quality-checked before dispatch. NEVER promise or mention 7-day returns, easy returns, or exchanges.`,
      `Available categories at ${biz.name}: ${categories.map((c) => c.name).join(', ') || 'Beauty & Personal Care, Jewellery & Imitation Jewellery, Hair Accessories, Daily Essentials, General Accessories, Electronics & Gadgets, General Purpose Tools'}.`,
      productCards.length
        ? `Relevant in-stock products from ${biz.name}:\n${productCards.map((p) => `- ${p.title} (${p.category || 'General'}) — ₹${p.final_price}${p.discount_percent > 0 ? ` (${p.discount_percent}% off)` : ''}`).join('\n')}`
        : `No live product records matched yet in ${biz.name}'s database for this query.`,
      orderContext,
      `Respond concisely, warmly, and helpfully in plain English.`,
    ].join('\n');

    const historyMsgs = (Array.isArray(conversation_history) ? conversation_history : [])
      .slice(-6)
      .filter((m) => m && m.role && m.content)
      .map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content).slice(0, 600),
      }));

    let aiReply = null;
    try {
      aiReply = await callGroq([
        { role: 'system', content: sysPrompt },
        ...historyMsgs,
        { role: 'user', content: userMessage },
      ]);
    } catch (e) {
      console.warn('Tenant AI fallback:', e.message);
    }

    if (!aiReply) {
      if (productCards.length > 0) {
        aiReply = `Here are some popular items from **${biz.name}**:\n` +
          productCards.slice(0, 4).map((p) => `• **${p.title}** — ₹${p.final_price}`).join('\n') +
          `\n\nAsk me about shipping, delivery, or any category!`;
      } else {
        aiReply = `Hi! I'm **${assistantName}** from **${biz.name}**. We offer ${categories.slice(0, 5).map((c) => c.name).join(', ')} and more. ${biz.policies?.shippingSummary || 'Free shipping on orders above ₹1599.'} How can I help you today?`;
      }
    }

    res.json({
      response: aiReply,
      products: productCards,
      assistant_name: assistantName,
      business_name: biz.name,
      context: { type: 'tenant_chat', tenant: biz.tenant_key },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

async function getTenantSuggestions(req, res) {
  try {
    const businessId = getEffectiveBusinessId(req);
    const biz = await fetchTenantBusiness(businessId);
    const [products, categories] = await Promise.all([
      searchTenantProducts(businessId, ''),
      fetchTenantCategories(businessId),
    ]);

    res.json({
      assistant_name: biz.chatbot_config?.assistantName || 'Assistant',
      business_name: biz.name,
      greeting: biz.chatbot_config?.greeting || `Welcome to ${biz.name}! How can I help you shop today?`,
      popular_products: products.map((p) => ({
        id: p.id,
        title: p.title,
        category: p.category,
        price: Number(p.price),
        discount_percent: Number(p.discount_percent || 0),
        final_price: Number(p.discount_percent || 0) > 0
          ? Math.round(Number(p.price) * (1 - Number(p.discount_percent) / 100))
          : Number(p.price),
        image: p.image || null,
      })),
      categories: categories.map((c) => ({ category: c.name, slug: c.slug, product_count: c.product_count })),
      quick_questions: [
        'Show trending hair clips & scrunchies',
        'Best imitation jewellery under ₹499',
        'What skincare & beauty products do you have?',
        'Mobile accessories & LED gadgets',
        'What is your shipping & delivery info?',
        'Track my order',
      ],
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
}

module.exports = { chatTenant, getTenantSuggestions };
