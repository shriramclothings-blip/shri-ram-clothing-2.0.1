'use strict';

const { pool } = require('../config/db');
const { sendMail } = require('../services/mailService');
const { adjustVariantStock } = require('../services/SizeManagementService');
const https = require('https');
const crypto = require('crypto');

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

// ── Generate a unique order ID (same format as orderController) ───────────────
const generateOrderId = () =>
  'SRC' +
  Date.now().toString(36).toUpperCase() +
  crypto.randomBytes(4).toString('hex').toUpperCase();

// Helper: call Groq AI (Llama 3.1 70B)
async function callGroq(prompt, temperature = 0.7, maxTokens = 1024) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey || apiKey.startsWith('REPLACE')) {
    throw new Error('Groq API key not configured. Get your free key at https://console.groq.com');
  }

  const body = JSON.stringify({
    model: 'openai/gpt-oss-120b', // Groq's flagship model - fast & powerful
    messages: [{ role: 'user', content: prompt }],
    temperature,
    max_tokens: maxTokens,
    top_p: 0.9,
    stream: false,
  });

  return new Promise((resolve, reject) => {
    const req = https.request(
      GROQ_URL,
      { 
        method: 'POST', 
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'Content-Length': Buffer.byteLength(body)
        } 
      },
      (res) => {
        let data = '';
        res.on('data', c => { data += c; });
        res.on('end', () => {
          try {
            const json = JSON.parse(data);
            if (res.statusCode !== 200) {
              const errMsg = json.error?.message || ('Groq API error: HTTP ' + res.statusCode);
              return reject(new Error(errMsg));
            }
            const text = json?.choices?.[0]?.message?.content;
            if (!text) return reject(new Error('Groq returned empty response'));
            resolve(text.trim());
          } catch (e) {
            reject(new Error('Failed to parse Groq response: ' + e.message));
          }
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(30000, () => { req.destroy(); reject(new Error('Groq API timeout')); });
    req.write(body);
    req.end();
  });
}

// Helper: Fetch product information with SMART SEARCH
async function fetchProductContext(query) {
  try {
    // Extract meaningful keywords from query (remove common words)
    const stopWords = ['show', 'me', 'find', 'get', 'want', 'need', 'looking', 'for', 'any', 'some', 'the', 'a', 'an', 'with', 'have', 'do', 'you', 'your', 'tell', 'about', 'what', 'which', 'how', 'when', 'where', 'are', 'is', 'in', 'on', 'at', 'to', 'from'];
    
    const keywords = query.toLowerCase()
      .replace(/[^\w\s]/g, ' ') // Remove special characters
      .split(/\s+/)
      .filter(word => word.length > 2 && !stopWords.includes(word));
    
    let result;
    
    // Strategy 1: Try exact phrase match first
    const searchQuery = `%${query}%`;
    result = await pool.query(
      `SELECT p.id, p.title, p.description, p.price, p.discount_percent, p.gender,
              c.name as category,
              (SELECT image_url FROM src_product_images 
               WHERE product_id = p.id AND is_primary = TRUE 
               LIMIT 1) as primary_image,
              (SELECT image_url FROM src_product_images 
               WHERE product_id = p.id 
               ORDER BY is_primary DESC, sort_order ASC 
               LIMIT 1) as first_image,
              (SELECT AVG(rating)::NUMERIC(3,1) FROM src_reviews 
               WHERE product_id = p.id AND is_hidden = FALSE) as avg_rating,
              (SELECT COUNT(*) FROM src_reviews 
               WHERE product_id = p.id AND is_hidden = FALSE) as review_count
       FROM src_products p
       LEFT JOIN src_categories c ON p.category_id = c.id
       WHERE p.deleted_at IS NULL 
         AND p.status = 'approved'
         AND (LOWER(p.title) LIKE LOWER($1) 
              OR LOWER(c.name) LIKE LOWER($1) 
              OR LOWER(p.description) LIKE LOWER($1)
              OR LOWER(p.gender) LIKE LOWER($1))
       ORDER BY 
         CASE 
           WHEN LOWER(p.title) LIKE LOWER($1) THEN 1
           WHEN LOWER(c.name) LIKE LOWER($1) THEN 2
           ELSE 3
         END,
         p.views DESC, 
         p.created_at DESC
       LIMIT 8`,
      [searchQuery]
    );
    
    // Strategy 2: If no results, try searching with individual keywords
    if (result.rows.length === 0 && keywords.length > 0) {
      const keywordConditions = keywords.map((_, idx) => 
        `(LOWER(p.title) LIKE LOWER($${idx + 1}) OR LOWER(c.name) LIKE LOWER($${idx + 1}) OR LOWER(p.description) LIKE LOWER($${idx + 1}) OR LOWER(p.gender) LIKE LOWER($${idx + 1}))`
      ).join(' OR ');
      
      const keywordParams = keywords.map(k => `%${k}%`);
      
      result = await pool.query(
        `SELECT p.id, p.title, p.description, p.price, p.discount_percent, p.gender,
                c.name as category,
                (SELECT image_url FROM src_product_images 
                 WHERE product_id = p.id AND is_primary = TRUE 
                 LIMIT 1) as primary_image,
                (SELECT image_url FROM src_product_images 
                 WHERE product_id = p.id 
                 ORDER BY is_primary DESC, sort_order ASC 
                 LIMIT 1) as first_image,
                (SELECT AVG(rating)::NUMERIC(3,1) FROM src_reviews 
                 WHERE product_id = p.id AND is_hidden = FALSE) as avg_rating,
                (SELECT COUNT(*) FROM src_reviews 
                 WHERE product_id = p.id AND is_hidden = FALSE) as review_count
         FROM src_products p
         LEFT JOIN src_categories c ON p.category_id = c.id
         WHERE p.deleted_at IS NULL 
           AND p.status = 'approved'
           AND (${keywordConditions})
         ORDER BY p.views DESC, p.created_at DESC
         LIMIT 8`,
        keywordParams
      );
    }
    
    // Strategy 3: If still no results, show popular/trending products
    if (result.rows.length === 0) {
      result = await pool.query(
        `SELECT p.id, p.title, p.description, p.price, p.discount_percent, p.gender,
                c.name as category,
                (SELECT image_url FROM src_product_images 
                 WHERE product_id = p.id AND is_primary = TRUE 
                 LIMIT 1) as primary_image,
                (SELECT image_url FROM src_product_images 
                 WHERE product_id = p.id 
                 ORDER BY is_primary DESC, sort_order ASC 
                 LIMIT 1) as first_image,
                (SELECT AVG(rating)::NUMERIC(3,1) FROM src_reviews 
                 WHERE product_id = p.id AND is_hidden = FALSE) as avg_rating,
                (SELECT COUNT(*) FROM src_reviews 
                 WHERE product_id = p.id AND is_hidden = FALSE) as review_count
         FROM src_products p
         LEFT JOIN src_categories c ON p.category_id = c.id
         WHERE p.deleted_at IS NULL 
           AND p.status = 'approved'
         ORDER BY p.views DESC, p.created_at DESC
         LIMIT 6`
      );
    }
    
    // Add product URLs and format for frontend
    return result.rows.map(p => ({
      id: p.id,
      name: p.title,
      title: p.title,
      description: p.description,
      price: p.price,
      discount_price: p.discount_percent > 0 ? Math.round(p.price * (1 - p.discount_percent / 100)) : null,
      category: p.category,
      gender: p.gender,
      rating: parseFloat(p.avg_rating) || 0,
      review_count: parseInt(p.review_count) || 0,
      image: p.primary_image || p.first_image || 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=400',
      url: `https://www.shriramclothings.in/product/${p.id}`,
      final_price: p.discount_percent > 0 ? Math.round(p.price * (1 - p.discount_percent / 100)) : p.price,
      has_discount: p.discount_percent > 0,
    }));
  } catch (err) {
    console.error('Product context fetch error:', err);
    return [];
  }
}

// Helper: Fetch order information by order ID with full details
async function fetchOrderDetails(orderId) {
  try {
    console.log(`🔍 Searching for order: ${orderId}`);
    
    // First try exact match, then partial match
    let result = await pool.query(
      `SELECT o.id, o.order_id, o.status, o.payment_status, o.total, o.subtotal, 
              o.delivery_charge, o.discount_amount, o.full_name, o.mobile, 
              o.address, o.city, o.state, o.pincode, o.created_at, o.updated_at,
              o.tracking_id, o.courier_name, o.estimated_delivery, o.notes
       FROM src_orders o
       WHERE UPPER(o.order_id) = UPPER($1)
       LIMIT 1`,
      [orderId]
    );
    
    console.log(`📊 Exact match results: ${result.rows.length}`);
    
    // If not found, try partial match (in case user didn't include full ID)
    if (result.rows.length === 0) {
      console.log(`🔄 Trying partial match for: ${orderId}`);
      result = await pool.query(
        `SELECT o.id, o.order_id, o.status, o.payment_status, o.total, o.subtotal, 
                o.delivery_charge, o.discount_amount, o.full_name, o.mobile, 
                o.address, o.city, o.state, o.pincode, o.created_at, o.updated_at,
                o.tracking_id, o.courier_name, o.estimated_delivery, o.notes
         FROM src_orders o
         WHERE UPPER(o.order_id) LIKE UPPER($1)
         ORDER BY o.created_at DESC
         LIMIT 1`,
        [`%${orderId}%`]
      );
      console.log(`📊 Partial match results: ${result.rows.length}`);
    }
    
    if (result.rows.length === 0) {
      console.log(`❌ No order found for: ${orderId}`);
      return null;
    }
    
    const order = result.rows[0];
    console.log(`✅ Found order: ${order.order_id} (${order.status})`);
    
    // Fetch order items with product images
    const itemsResult = await pool.query(
      `SELECT oi.title, oi.size, oi.quantity, oi.price, 
              (oi.price * oi.quantity) as line_total,
              oi.product_id, oi.image_url as image
       FROM src_order_items oi
       WHERE oi.order_id = $1`,
      [order.id] // Use order.id instead of order.order_id for the relationship
    );
    
    order.items = itemsResult.rows.map(item => ({
      ...item,
      color: 'N/A', // Default color since it's not stored
      image: item.image || 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=200'
    }));
    
    console.log(`📦 Order has ${order.items.length} items`);
    return order;
  } catch (err) {
    console.error('❌ Order fetch error:', err.message);
    return null;
  }
}

// Helper: Get general store information
async function getStoreInfo() {
  try {
    const [productsResult, categoriesResult] = await Promise.all([
      pool.query(`SELECT COUNT(*) as total FROM src_products WHERE deleted_at IS NULL AND status = 'approved'`),
      pool.query(`SELECT DISTINCT c.name as category FROM src_products p 
                  LEFT JOIN src_categories c ON p.category_id = c.id
                  WHERE p.deleted_at IS NULL AND p.status = 'approved' AND c.name IS NOT NULL 
                  ORDER BY c.name`),
    ]);
    
    return {
      total_products: parseInt(productsResult.rows[0]?.total || 0),
      categories: categoriesResult.rows.map(r => r.category),
    };
  } catch (err) {
    console.error('Store info fetch error:', err);
    return { total_products: 0, categories: [] };
  }
}

// Helper: Fetch specific product by ID or title
async function fetchSpecificProduct(query) {
  try {
    console.log(`🔍 Searching for specific product: ${query}`);
    
    // Try to extract product ID if present
    const productIdMatch = query.match(/\b(\d+)\b/);
    let result;
    
    if (productIdMatch) {
      // Search by ID first
      const productId = productIdMatch[1];
      result = await pool.query(
        `SELECT p.id, p.title, p.description, p.price, p.discount_percent, p.gender,
                c.name as category,
                (SELECT image_url FROM src_product_images 
                 WHERE product_id = p.id AND is_primary = TRUE 
                 LIMIT 1) as primary_image,
                (SELECT image_url FROM src_product_images 
                 WHERE product_id = p.id 
                 ORDER BY is_primary DESC, sort_order ASC 
                 LIMIT 1) as first_image,
                (SELECT AVG(rating)::NUMERIC(3,1) FROM src_reviews 
                 WHERE product_id = p.id AND is_hidden = FALSE) as avg_rating,
                (SELECT COUNT(*) FROM src_reviews 
                 WHERE product_id = p.id AND is_hidden = FALSE) as review_count
         FROM src_products p
         LEFT JOIN src_categories c ON p.category_id = c.id
         WHERE p.deleted_at IS NULL 
           AND p.status = 'approved'
           AND p.id = $1
         LIMIT 1`,
        [productId]
      );
    }
    
    // If no ID match or no results, search by title/description
    if (!result || result.rows.length === 0) {
      const searchQuery = `%${query}%`;
      result = await pool.query(
        `SELECT p.id, p.title, p.description, p.price, p.discount_percent, p.gender,
                c.name as category,
                (SELECT image_url FROM src_product_images 
                 WHERE product_id = p.id AND is_primary = TRUE 
                 LIMIT 1) as primary_image,
                (SELECT image_url FROM src_product_images 
                 WHERE product_id = p.id 
                 ORDER BY is_primary DESC, sort_order ASC 
                 LIMIT 1) as first_image,
                (SELECT AVG(rating)::NUMERIC(3,1) FROM src_reviews 
                 WHERE product_id = p.id AND is_hidden = FALSE) as avg_rating,
                (SELECT COUNT(*) FROM src_reviews 
                 WHERE product_id = p.id AND is_hidden = FALSE) as review_count
         FROM src_products p
         LEFT JOIN src_categories c ON p.category_id = c.id
         WHERE p.deleted_at IS NULL 
           AND p.status = 'approved'
           AND (LOWER(p.title) LIKE LOWER($1) 
                OR LOWER(p.description) LIKE LOWER($1))
         ORDER BY 
           CASE 
             WHEN LOWER(p.title) LIKE LOWER($1) THEN 1
             ELSE 2
           END,
           p.views DESC, 
           p.created_at DESC
         LIMIT 3`,
        [searchQuery]
      );
    }
    
    // Format products for frontend
    return result.rows.map(p => ({
      id: p.id,
      name: p.title,
      title: p.title,
      description: p.description,
      price: p.price,
      discount_price: p.discount_percent > 0 ? Math.round(p.price * (1 - p.discount_percent / 100)) : null,
      category: p.category,
      gender: p.gender,
      rating: parseFloat(p.avg_rating) || 0,
      review_count: parseInt(p.review_count) || 0,
      image: p.primary_image || p.first_image || 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=400',
      url: `https://www.shriramclothings.in/product/${p.id}`,
      final_price: p.discount_percent > 0 ? Math.round(p.price * (1 - p.discount_percent / 100)) : p.price,
      has_discount: p.discount_percent > 0,
    }));
  } catch (err) {
    console.error('Specific product fetch error:', err);
    return [];
  }
}

// Helper: Fetch all products for email catalog
async function fetchAllProductsForEmail() {
  try {
    const result = await pool.query(
      `SELECT p.id, p.title, p.description, p.price, p.discount_percent, p.gender,
              c.name as category,
              (SELECT image_url FROM src_product_images 
               WHERE product_id = p.id AND is_primary = TRUE 
               LIMIT 1) as primary_image,
              (SELECT image_url FROM src_product_images 
               WHERE product_id = p.id 
               ORDER BY is_primary DESC, sort_order ASC 
               LIMIT 1) as first_image,
              (SELECT AVG(rating)::NUMERIC(3,1) FROM src_reviews 
               WHERE product_id = p.id AND is_hidden = FALSE) as avg_rating,
              (SELECT COUNT(*) FROM src_reviews 
               WHERE product_id = p.id AND is_hidden = FALSE) as review_count
       FROM src_products p
       LEFT JOIN src_categories c ON p.category_id = c.id
       WHERE p.deleted_at IS NULL 
         AND p.status = 'approved'
       ORDER BY c.name, p.views DESC, p.created_at DESC
       LIMIT 50`
    );
    
    return result.rows.map(p => ({
      id: p.id,
      title: p.title,
      description: p.description,
      price: p.price,
      discount_price: p.discount_percent > 0 ? Math.round(p.price * (1 - p.discount_percent / 100)) : null,
      category: p.category,
      gender: p.gender,
      rating: parseFloat(p.avg_rating) || 0,
      review_count: parseInt(p.review_count) || 0,
      image: p.primary_image || p.first_image || 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=400',
      url: `https://www.shriramclothings.in/product/${p.id}`,
      final_price: p.discount_percent > 0 ? Math.round(p.price * (1 - p.discount_percent / 100)) : p.price,
      has_discount: p.discount_percent > 0,
    }));
  } catch (err) {
    console.error('All products fetch error:', err);
    return [];
  }
}

// Helper: Generate product catalog email HTML with Shri Ram Clothings branding
function generateProductCatalogHTML(products, customerEmail, customerName, isSpecificProduct = false) {
  const currentDate = new Date().toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  
  // Shri Ram Clothings Brand Colors
  const colors = {
    black: '#1a1a18',
    charcoal: '#2c2c29',
    graphite: '#3d3d39',
    beige: '#e8ddd0',
    sand: '#d4c4b0',
    stone: '#b8a898',
    cream: '#f5f0e8',
    gold: '#c9a96e',
    bronze: '#a8834a',
    champagne: '#e8d5a8',
    white: '#faf9f7',
    offWhite: '#f2ede6',
    lightGray: '#e6e0d8',
    midGray: '#9e9a94',
    darkGray: '#5a5750'
  };
  
  // Group products by category for catalog view
  const productsByCategory = {};
  if (!isSpecificProduct) {
    products.forEach(product => {
      const category = product.category || 'Uncategorized';
      if (!productsByCategory[category]) {
        productsByCategory[category] = [];
      }
      productsByCategory[category].push(product);
    });
  }

  const productSections = isSpecificProduct ? 
    // Single product detailed view
    products.map(product => `
      <div style="margin-bottom: 40px; background: ${colors.white}; border: 1px solid ${colors.lightGray}; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 16px rgba(26,26,24,0.08);">
        <div style="display: flex; flex-wrap: wrap; min-height: 400px;">
          <!-- Product Image -->
          <div style="flex: 1; min-width: 300px; background: ${colors.cream}; display: flex; align-items: center; justify-content: center; padding: 20px;">
            <img src="${product.image}" alt="${product.title}" style="width: 100%; max-width: 350px; height: auto; max-height: 400px; object-fit: cover; border-radius: 6px; box-shadow: 0 2px 12px rgba(0,0,0,0.1);">
          </div>
          
          <!-- Product Details -->
          <div style="flex: 1; min-width: 300px; padding: 40px;">
            <h2 style="color: ${colors.black}; font-family: 'Cormorant Garamond', serif; font-size: 28px; font-weight: 600; margin: 0 0 16px; letter-spacing: 0.5px;">${product.title}</h2>
            
            <div style="margin: 16px 0;">
              ${product.has_discount ? `
                <div style="display: flex; align-items: baseline; gap: 12px; margin-bottom: 8px;">
                  <span style="color: ${colors.black}; font-size: 24px; font-weight: 700;">₹${product.final_price}</span>
                  <span style="color: ${colors.midGray}; font-size: 18px; text-decoration: line-through;">₹${product.price}</span>
                </div>
                <span style="color: ${colors.gold}; font-size: 12px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; background: ${colors.champagne}; padding: 4px 8px; border-radius: 3px;">
                  ${Math.round(((product.price - product.final_price) / product.price) * 100)}% OFF
                </span>
              ` : `
                <span style="color: ${colors.black}; font-size: 24px; font-weight: 700;">₹${product.final_price}</span>
              `}
            </div>
            
            <div style="margin: 20px 0;">
              <p style="color: ${colors.darkGray}; font-size: 16px; line-height: 1.6; margin: 0;">
                ${product.description || 'Premium ethnic and contemporary fashion piece from Shri Ram Clothings. Crafted with attention to detail for style, comfort, and confidence.'}
              </p>
            </div>
            
            <div style="margin: 20px 0; padding: 16px; background: ${colors.cream}; border-radius: 6px;">
              <div style="display: flex; flex-wrap: wrap; gap: 20px; font-size: 14px; color: ${colors.darkGray};">
                ${product.category ? `<div><strong>Category:</strong> ${product.category}</div>` : ''}
                ${product.gender ? `<div><strong>For:</strong> ${product.gender}</div>` : ''}
                ${product.rating > 0 ? `
                  <div>
                    <strong>Rating:</strong> 
                    <span style="color: ${colors.gold};">⭐ ${product.rating.toFixed(1)}/5</span>
                    ${product.review_count > 0 ? `(${product.review_count} reviews)` : ''}
                  </div>
                ` : ''}
              </div>
            </div>
            
            <a href="${product.url}" style="display: inline-block; background: ${colors.black}; color: ${colors.white}; padding: 16px 32px; text-decoration: none; border-radius: 4px; margin-top: 16px; font-weight: 600; font-size: 13px; letter-spacing: 0.12em; text-transform: uppercase; transition: background 0.3s ease;">
              VIEW PRODUCT
            </a>
          </div>
        </div>
      </div>
    `).join('') :
    // Category-grouped catalog view
    Object.entries(productsByCategory).map(([category, categoryProducts]) => `
      <div style="margin-bottom: 50px;">
        <div style="text-align: center; margin-bottom: 30px;">
          <h2 style="color: ${colors.black}; font-family: 'Cormorant Garamond', serif; font-size: 28px; font-weight: 600; margin: 0 0 8px; letter-spacing: 1px;">${category}</h2>
          <div style="width: 48px; height: 1px; background: linear-gradient(90deg, transparent, ${colors.gold}, transparent); margin: 0 auto;"></div>
        </div>
        
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 24px;">
          ${categoryProducts.map(product => `
            <div style="border: 1px solid ${colors.lightGray}; border-radius: 8px; overflow: hidden; background: ${colors.white}; box-shadow: 0 2px 12px rgba(26,26,24,0.06); transition: transform 0.3s ease, box-shadow 0.3s ease;">
              <div style="position: relative; background: ${colors.cream};">
                <img src="${product.image}" alt="${product.title}" style="width: 100%; height: 240px; object-fit: cover;">
                ${product.has_discount ? `
                  <div style="position: absolute; top: 12px; right: 12px; background: ${colors.gold}; color: ${colors.white}; font-size: 10px; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase; padding: 4px 8px; border-radius: 3px;">
                    ${Math.round(((product.price - product.final_price) / product.price) * 100)}% OFF
                  </div>
                ` : ''}
              </div>
              
              <div style="padding: 20px;">
                <h3 style="color: ${colors.black}; font-size: 18px; font-weight: 600; margin: 0 0 8px; line-height: 1.3;">${product.title}</h3>
                <p style="color: ${colors.darkGray}; font-size: 14px; margin: 8px 0; line-height: 1.4;">
                  ${product.description ? product.description.substring(0, 100) + '...' : 'Premium fashion from Shri Ram Clothings'}
                </p>
                
                <div style="margin: 16px 0;">
                  ${product.has_discount ? `
                    <div style="display: flex; align-items: baseline; gap: 8px;">
                      <span style="color: ${colors.black}; font-size: 20px; font-weight: 700;">₹${product.final_price}</span>
                      <span style="color: ${colors.midGray}; font-size: 14px; text-decoration: line-through;">₹${product.price}</span>
                    </div>
                  ` : `
                    <span style="color: ${colors.black}; font-size: 20px; font-weight: 700;">₹${product.final_price}</span>
                  `}
                </div>
                
                ${product.rating > 0 ? `
                  <div style="margin: 12px 0; color: ${colors.darkGray}; font-size: 13px;">
                    <span style="color: ${colors.gold};">⭐ ${product.rating.toFixed(1)}/5</span>
                    ${product.review_count > 0 ? ` (${product.review_count})` : ''}
                  </div>
                ` : ''}
                
                <a href="${product.url}" style="display: inline-block; background: ${colors.black}; color: ${colors.white}; padding: 12px 24px; text-decoration: none; border-radius: 4px; margin-top: 12px; font-weight: 500; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; width: calc(100% - 48px); text-align: center;">
                  VIEW PRODUCT
                </a>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `).join('');

  const emailTitle = isSpecificProduct ? 
    (products.length === 1 ? `${products[0].title} - Product Details` : 'Selected Products') :
    `Complete Product Catalog - ${products.length} Products Available!`;

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Shri Ram Clothings — ${emailTitle}</title>
      <link rel="preconnect" href="https://fonts.googleapis.com">
      <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
      <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;0,600;0,700;1,300;1,400;1,600&family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet">
    </head>
    <body style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.6; margin: 0; padding: 0; background-color: ${colors.offWhite};">
      <div style="max-width: 900px; margin: 0 auto; background: ${colors.white}; box-shadow: 0 8px 32px rgba(26,26,24,0.12);">
        
        <!-- Header -->
        <div style="background: ${colors.black}; color: ${colors.white}; padding: 40px; text-align: center; position: relative;">
          <div style="position: absolute; top: 0; left: 0; right: 0; height: 4px; background: linear-gradient(90deg, ${colors.gold}, ${colors.champagne}, ${colors.gold});"></div>
          <h1 style="margin: 0; font-family: 'Cormorant Garamond', serif; font-size: 32px; font-weight: 700; letter-spacing: 0.2em; text-transform: uppercase;">Shri Ram Clothings</h1>
          <p style="margin: 12px 0 0; font-size: 13px; color: ${colors.stone}; letter-spacing: 0.18em; text-transform: uppercase;">Style | Comfort | Confidence</p>
          <div style="margin: 20px auto 0; width: 48px; height: 1px; background: linear-gradient(90deg, transparent, ${colors.gold}, transparent);"></div>
          <p style="margin: 16px 0 0; font-size: 16px; opacity: 0.9;">${isSpecificProduct ? 'Product Details' : 'Product Catalog'}</p>
        </div>
        
        <!-- Greeting -->
        <div style="padding: 40px; background: ${colors.cream}; border-bottom: 1px solid ${colors.lightGray};">
          <h2 style="color: ${colors.black}; margin: 0 0 16px; font-family: 'Cormorant Garamond', serif; font-size: 24px; font-weight: 600;">Hello ${customerName || 'Valued Customer'}! ✨</h2>
          <p style="color: ${colors.darkGray}; margin: 0; font-size: 16px; line-height: 1.6;">
            ${isSpecificProduct ? 
              'Thank you for your interest in this product! Here are the detailed information and photos you requested from our AI assistant.' :
              'Thank you for your interest in our collection! As requested by our AI assistant, here\'s our complete product catalog with detailed information, pricing, and photos.'
            }
          </p>
          <div style="background: ${colors.white}; padding: 20px; border-radius: 6px; margin-top: 20px; border: 1px solid ${colors.lightGray};">
            <p style="margin: 0; color: ${colors.darkGray}; font-size: 14px;">
              <strong style="color: ${colors.black};">📧 Email sent by:</strong> Shri Ram Clothings AI Assistant<br>
              <strong style="color: ${colors.black};">📅 Generated on:</strong> ${currentDate}<br>
              <strong style="color: ${colors.black};">📦 ${isSpecificProduct ? 'Product' : 'Total Products'}:</strong> ${products.length} ${products.length === 1 ? 'item' : 'items'}
            </p>
          </div>
        </div>
        
        <!-- Products -->
        <div style="padding: 40px;">
          ${productSections}
        </div>
        
        <!-- Footer -->
        <div style="background: ${colors.black}; color: ${colors.white}; padding: 40px; text-align: center;">
          <h3 style="margin: 0 0 16px; font-family: 'Cormorant Garamond', serif; font-size: 22px; font-weight: 600; letter-spacing: 0.5px;">Visit Our Store</h3>
          <p style="margin: 0 0 24px; color: ${colors.stone}; font-size: 16px;">Wear The Elegance at Shri Ram Clothings</p>
          <a href="https://www.shriramclothings.in" style="display: inline-block; background: ${colors.gold}; color: ${colors.white}; padding: 16px 32px; text-decoration: none; border-radius: 4px; font-weight: 600; font-size: 13px; letter-spacing: 0.12em; text-transform: uppercase; margin: 0 8px 16px; transition: background 0.3s ease;">
            SHOP NOW
          </a>
          <div style="margin-top: 24px; padding-top: 24px; border-top: 1px solid ${colors.charcoal}; font-size: 14px; color: ${colors.stone};">
            <p style="margin: 0 0 8px;">📧 support@shriramclothings.in | 🌐 www.shriramclothings.in</p>
            <p style="margin: 0; font-size: 12px; opacity: 0.8;">This email was generated automatically by Shri Ram Clothings AI Assistant</p>
          </div>
        </div>
        
      </div>
    </body>
    </html>
  `;
}

// ─────────────────────────────────────────────────────────────────────────────
// AI ORDER PLACEMENT — COD orders placed by the AI on behalf of a logged-in user
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Fetch the user's saved addresses from their profile + last order address.
 */
async function fetchUserAddresses(userId) {
  try {
    // Try user profile address fields first
    const profileRes = await pool.query(
      `SELECT address, city, state, pincode, phone, name FROM src_users WHERE id=$1`,
      [userId]
    );
    const profile = profileRes.rows[0];

    // Also get last used address from most recent order
    const lastOrderRes = await pool.query(
      `SELECT full_name, mobile, address, city, state, pincode, landmark
       FROM src_orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );
    const lastOrder = lastOrderRes.rows[0];

    return {
      profile: profile || null,
      lastOrder: lastOrder || null,
    };
  } catch (err) {
    console.error('fetchUserAddresses error:', err.message);
    return { profile: null, lastOrder: null };
  }
}

/**
 * Fetch all saved addresses for a user from src_addresses.
 * Falls back to last order address, then profile phone/name.
 * Returns { saved: [], defaultAddr, lastOrder, profile }
 */
async function fetchUserAddresses(userId) {
  try {
    // Saved address book (sorted: default first, then newest)
    const savedRes = await pool.query(
      `SELECT id, full_name, mobile, address, city, state, pincode, landmark, is_default
       FROM src_addresses
       WHERE user_id = $1
       ORDER BY is_default DESC, created_at DESC`,
      [userId]
    );

    // Last used address from orders (fallback)
    const lastOrderRes = await pool.query(
      `SELECT full_name, mobile, address, city, state, pincode, landmark
       FROM src_orders
       WHERE user_id = $1 AND address IS NOT NULL
       ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );

    // Basic profile info (name + phone)
    const profileRes = await pool.query(
      `SELECT name, phone, email FROM src_users WHERE id = $1`,
      [userId]
    );

    const saved = savedRes.rows;
    const defaultAddr = saved.find(a => a.is_default) || saved[0] || null;
    const lastOrder  = lastOrderRes.rows[0] || null;
    const profile    = profileRes.rows[0]   || null;

    return { saved, defaultAddr, lastOrder, profile };
  } catch (err) {
    console.error('fetchUserAddresses error:', err.message);
    return { saved: [], defaultAddr: null, lastOrder: null, profile: null };
  }
}

/**
 * Place a COD order on behalf of a logged-in user via AI.
 * productQuery : free-text product name the user wants to order
 * qty          : quantity (default 1)
 * addressId    : ID from src_addresses (user confirmed this one)
 * addressOverride : raw address object (manual entry fallback)
 * Returns { success, orderId, message, order }
 *      OR { needsAddressChoice, addresses, product }  — when we need the user to pick
 *      OR { needsAddress, product }                   — no addresses on file at all
 */
/**
 * Place a COD order on behalf of a logged-in user via AI.
 * Mirrors the production placeOrder() flow exactly.
 */
async function placeOrderByAI({ userId, userEmail, userName, userPhone, productQuery, qty = 1, size, addressId, addressOverride }) {
  if (!userId) {
    return { success: false, message: 'You need to be logged in to place an order. Please sign in first.' };
  }

  try {
    // ── 1. Always get fresh user data from DB (email, name, phone) ────────────
    const userRow = await pool.query(
      'SELECT id, name, email, phone FROM src_users WHERE id=$1',
      [userId]
    );
    if (!userRow.rows.length) {
      return { success: false, message: 'User account not found. Please log in again.' };
    }
    const freshUser = userRow.rows[0];
    const resolvedEmail = freshUser.email || userEmail;
    const resolvedName  = freshUser.name  || userName  || 'Customer';
    const resolvedPhone = freshUser.phone || userPhone || '';

    // ── 2. Find product ───────────────────────────────────────────────────────
    const products = await fetchSpecificProduct(productQuery);
    if (!products || products.length === 0) {
      return {
        success: false,
        message: `I couldn't find a product matching "${productQuery}". Please try a different product name or browse our shop.`,
      };
    }
    const product = products[0];
    console.log(`🛒 AI Order: found product "${product.name}" (id=${product.id}) for user ${userId}`);

    // ── 3. Pick variant / size ────────────────────────────────────────────────
    const variantRes = await pool.query(
      `SELECT id, size, stock, price FROM src_product_variants
       WHERE product_id=$1 AND stock>=$2
       ORDER BY stock DESC LIMIT 1`,
      [product.id, qty]
    );
    let chosenVariant = null;
    if (size) {
      const sizeRes = await pool.query(
        `SELECT id, size, stock, price FROM src_product_variants
         WHERE product_id=$1 AND LOWER(size)=LOWER($2) AND stock>=$3 LIMIT 1`,
        [product.id, size, qty]
      );
      chosenVariant = sizeRes.rows[0] || null;
    }
    if (!chosenVariant) chosenVariant = variantRes.rows[0] || null;

    // ── 4. Resolve delivery address ───────────────────────────────────────────
    const userAddr = await fetchUserAddresses(userId);
    let addr = null;

    if (addressOverride && addressOverride.address) {
      addr = addressOverride;
    } else if (addressId) {
      addr = userAddr.saved.find(a => String(a.id) === String(addressId)) || null;
      if (!addr) {
        return { success: false, message: 'That address was not found in your profile. Please choose again.' };
      }
    } else {
      if (userAddr.saved.length > 1) {
        return {
          success: false,
          needsAddressChoice: true,
          addresses: userAddr.saved,
          product,
          message: `I found **${product.name}** (₹${product.final_price})! 🎉\n\nYou have ${userAddr.saved.length} saved addresses. Which one should I deliver to?`,
        };
      } else if (userAddr.saved.length === 1) {
        addr = userAddr.saved[0];
      } else if (userAddr.defaultAddr) {
        addr = userAddr.defaultAddr;
      } else if (userAddr.lastOrder) {
        addr = userAddr.lastOrder;
      } else {
        return {
          success: false,
          needsAddress: true,
          product,
          message: `I found **${product.name}** (₹${product.final_price})! 🎉\n\nI couldn't find any saved address in your profile. Please add one at **My Profile → Addresses**, then come back and I'll place the order instantly!`,
        };
      }
    }

    // ── 5. Compute totals ─────────────────────────────────────────────────────
    const mobile       = addr.mobile || addr.phone || resolvedPhone || '';
    const full_name    = addr.full_name || resolvedName;
    const itemPrice    = Number(chosenVariant?.price || product.final_price || product.price);
    const subtotal     = itemPrice * qty;
    const total        = subtotal; // free delivery for AI orders
    const delivery_charge = 0;

    const items = [{
      product_id: product.id,
      variant_id: chosenVariant?.id || null,
      title:      product.name || product.title,
      size:       chosenVariant?.size || size || 'Free Size',
      price:      itemPrice,
      quantity:   qty,
      image_url:  product.image,
    }];

    console.log(`🛒 AI Order: placing for user=${userId} product="${items[0].title}" total=₹${total} addr=${addr.city}`);

    // ── 6. Run the transaction (mirrors placeOrder exactly) ───────────────────
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      let order;
      for (let attempt = 0; attempt < 5; attempt++) {
        const tryId = attempt === 0
          ? 'SRC' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(4).toString('hex').toUpperCase()
          : 'SRC' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(4).toString('hex').toUpperCase();
        try {
          const orderResult = await client.query(
            `INSERT INTO src_orders (
               order_id, user_id, subtotal, discount_amount, total, coupon_code,
               free_delivery_applied, delivery_charge,
               payment_method, payment_status,
               full_name, mobile, email,
               address, city, state, pincode, landmark, notes, status, placed_by_ai
             ) VALUES (
               $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21
             ) RETURNING *`,
            [
              tryId, userId, subtotal, 0, total, null,
              false, delivery_charge,
              'cod', 'pending',
              full_name, mobile, resolvedEmail,
              addr.address, addr.city, addr.state, addr.pincode,
              addr.landmark || null,
              'Placed via Shri Ram Clothings AI Assistant',
              'confirmed',
              true,  // ✅ Placed by AI flag
            ]
          );
          order = orderResult.rows[0];
          console.log(`✅ AI Order inserted: order_id=${order.order_id}  db_id=${order.id}`);
          break;
        } catch (insertErr) {
          if (insertErr.code === '23505' && attempt < 4) {
            console.warn(`⚠️  AI Order id collision attempt ${attempt + 1}, retrying...`);
            continue;
          }
          throw insertErr;
        }
      }

      if (!order) throw new Error('Order could not be created after 5 attempts');

      // Insert order items (using order.id — the integer PK — as FK, same as placeOrder)
      for (const item of items) {
        await client.query(
          `INSERT INTO src_order_items
             (order_id, product_id, variant_id, title, size, price, quantity, image_url)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [order.id, item.product_id, item.variant_id,
           item.title, item.size, item.price, item.quantity, item.image_url]
        );
        // Reduce variant stock
        if (item.variant_id) {
          await adjustVariantStock(client, {
            variantId: item.variant_id,
            delta: -Number(item.quantity),
            reason: 'ai_order_placed',
            referenceType: 'order',
            referenceId: order.order_id,
            actorId: userId,
          });
        }
      }

      // Notification
      await client.query(
        `INSERT INTO src_notifications (user_id, message, type)
         VALUES ($1,$2,'order') ON CONFLICT DO NOTHING`,
        [userId, `Order #${order.order_id} placed by Shri Ram Clothings AI! Total: ₹${total}`]
      );

      await client.query('COMMIT');
      console.log(`✅ AI Order committed: #${order.order_id} ₹${total} → ${resolvedEmail}`);

      // ── 7. Post-commit (all non-blocking, never affect order result) ──────
      // Confirmation email — use the same sendOrderEmail the real flow uses
      try {
        const { sendOrderEmail } = require('./authController');
        sendOrderEmail(resolvedEmail, resolvedName, order.order_id, total, items)
          .then(() => console.log(`📧 AI Order email sent to ${resolvedEmail}`))
          .catch(e => console.error(`📧 AI Order email error: ${e.message}`));
      } catch (emailImportErr) {
        // fallback
        sendAIOrderConfirmationEmail(resolvedEmail, resolvedName, order.order_id, total, items, {
          address: addr.address, city: addr.city, state: addr.state, pincode: addr.pincode,
        }).catch(() => {});
      }

      // Auto-generate invoice (same as real COD orders, 3s delay for DB trigger)
      setTimeout(async () => {
        try {
          const { generateAndSaveInvoice } = require('./invoiceController');
          const { sendInvoiceAutomatically } = require('../services/automaticInvoiceDelivery');
          const inv = await generateAndSaveInvoice(order.id);
          if (inv?.id) {
            await sendInvoiceAutomatically(inv.id);
            console.log(`🧾 AI Order invoice generated and sent for #${order.order_id}`);
          }
        } catch (_) {}
      }, 3000);

      // Monitor
      try {
        const mon = require('../monitor');
        mon.recordActivity({
          type:   'order',
          label:  'AI Order Placed',
          detail: `#${order.order_id} · ₹${total} · ${full_name} (via chatbot)`,
          level:  'success',
          meta:   { orderId: order.order_id, total, userId },
        });
      } catch (_) {}

      return {
        success:  true,
        orderId:  order.order_id,
        order: {
          order_id: order.order_id,
          status:   order.status,
          total,
          items: items.map(i => ({
            title:      i.title,
            size:       i.size,
            quantity:   i.quantity,
            price:      i.price,
            line_total: i.price * i.quantity,
            image:      i.image_url,
          })),
          address:  `${addr.address}, ${addr.city}, ${addr.state} – ${addr.pincode}`,
          payment:  'Cash on Delivery (COD)',
          customer: full_name,
        },
        message: `🎉 Order placed successfully!\n\nOrder ID: **${order.order_id}**\nProduct: ${items[0].title}\nTotal: ₹${total}\nPayment: Cash on Delivery\nDelivery to: ${addr.city}, ${addr.state} – ${addr.pincode}\n\nConfirmation email sent to ${resolvedEmail} ✉️`,
      };

    } catch (txErr) {
      await client.query('ROLLBACK');
      console.error(`❌ AI Order transaction failed: ${txErr.message}`);
      return { success: false, message: `Order failed: ${txErr.message}` };
    } finally {
      client.release();
    }

  } catch (err) {
    console.error(`❌ placeOrderByAI error: ${err.message}`);
    return { success: false, message: 'Something went wrong while placing your order. Please try again.' };
  }
}

// ── AI Order Confirmation Email ────────────────────────────────────────────────
async function sendAIOrderConfirmationEmail(to, name, orderId, total, items, address) {
  const SITE = process.env.FRONTEND_URL?.split(',')[0]?.trim() || 'https://www.shriramclothings.in';
  const year = new Date().getFullYear();
  const itemRows = items.map(i => `
    <tr>
      <td style="padding:12px 16px;border-bottom:1px solid #e6e0d8;font-size:13px;color:#2c2c29;vertical-align:middle;">
        ${i.image_url ? `<img src="${i.image_url}" style="width:48px;height:48px;object-fit:cover;border-radius:4px;float:left;margin-right:12px;" />` : ''}
        ${i.title} <span style="color:#9e9a94;font-size:11px;">(${i.size})</span>
      </td>
      <td style="padding:12px 16px;border-bottom:1px solid #e6e0d8;text-align:center;color:#5a5750;font-size:13px;">×${i.quantity}</td>
      <td style="padding:12px 16px;border-bottom:1px solid #e6e0d8;text-align:right;font-size:13px;color:#1a1a18;font-weight:600;">₹${(i.price * i.quantity).toLocaleString('en-IN')}</td>
    </tr>`).join('');

  const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Order Confirmed – Shri Ram Clothings</title></head>
<body style="margin:0;padding:0;background:#f5f0e8;font-family:'Inter',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f0e8;padding:40px 16px;">
<tr><td align="center">
<table width="100%" style="max-width:580px;" cellpadding="0" cellspacing="0">

  <!-- HEADER -->
  <tr><td style="background:#1e1b18;padding:36px 40px;text-align:center;">
    <div style="position:relative;">
      <div style="height:3px;background:linear-gradient(90deg,transparent,#c9a96e,transparent);margin-bottom:20px;"></div>
      <img src="https://res.cloudinary.com/dhrrfafxm/image/upload/v1797316793/shriram-clothings/branding/logo-light-official.png" alt="Shri Ram Clothings" style="height:54px;width:auto;max-width:220px;display:block;margin:0 auto 10px;" />
      <div style="font-size:9px;letter-spacing:0.28em;color:#c9a96e;text-transform:uppercase;">Style | Comfort | Confidence</div>
    </div>
  </td></tr>

  <!-- GOLD BAND -->
  <tr><td style="background:linear-gradient(90deg,#c9a96e,#e8d5a8,#c9a96e);padding:3px 0;"></td></tr>

  <!-- BODY -->
  <tr><td style="background:#faf9f7;padding:48px 48px 36px;border:1px solid #e6e0d8;border-top:none;">

    <p style="font-size:10px;font-weight:700;letter-spacing:0.22em;text-transform:uppercase;color:#c9a96e;margin:0 0 20px;">✓ Order Confirmed — Placed by AI</p>
    <h1 style="font-family:Georgia,serif;font-size:26px;font-weight:600;color:#1a1a18;margin:0 0 16px;">Hi ${name || 'Valued Customer'},</h1>
    <p style="font-size:15px;color:#5a5750;line-height:1.85;margin:0 0 24px;">
      Your order has been confirmed and placed by Shri Ram Clothings AI Assistant on your behalf. Here are your order details:
    </p>

    <!-- Order Reference -->
    <div style="background:#f5f0e8;border-left:3px solid #c9a96e;padding:16px 20px;margin-bottom:28px;">
      <p style="font-size:11px;text-transform:uppercase;letter-spacing:0.14em;color:#9e9a94;margin:0 0 6px;">Order Reference</p>
      <p style="font-family:Georgia,serif;font-size:20px;font-weight:700;color:#1a1a18;margin:0;letter-spacing:0.08em;">#${orderId}</p>
    </div>

    <!-- Items Table -->
    <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
      <thead>
        <tr style="background:#f5f0e8;">
          <th style="padding:10px 16px;text-align:left;font-size:10px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#5a5750;">Item</th>
          <th style="padding:10px 16px;text-align:center;font-size:10px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#5a5750;">Qty</th>
          <th style="padding:10px 16px;text-align:right;font-size:10px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#5a5750;">Price</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>

    <!-- Total -->
    <div style="background:#1a1a18;padding:16px 20px;margin-bottom:24px;display:flex;justify-content:space-between;align-items:center;">
      <span style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#9e9a94;">Total Amount</span>
      <span style="font-size:22px;font-weight:700;color:#c9a96e;font-family:Georgia,serif;">₹${Number(total).toLocaleString('en-IN')}</span>
    </div>

    <!-- Order Info -->
    <table style="width:100%;font-size:13px;border-collapse:collapse;margin-bottom:28px;background:#f5f0e8;padding:20px;">
      <tr style="background:#f5f0e8;"><td colspan="2" style="padding:16px 20px;">
        <table style="width:100%;">
          <tr>
            <td style="color:#9e9a94;padding:5px 0;width:40%;vertical-align:top;">Payment Method</td>
            <td style="color:#1a1a18;font-weight:600;padding:5px 0;">Cash on Delivery (COD)</td>
          </tr>
          <tr>
            <td style="color:#9e9a94;padding:5px 0;vertical-align:top;">Delivery Address</td>
            <td style="color:#1a1a18;font-weight:500;padding:5px 0;">${address ? `${address.address}, ${address.city}, ${address.state} – ${address.pincode}` : 'As per saved address'}</td>
          </tr>
          <tr>
            <td style="color:#9e9a94;padding:5px 0;vertical-align:top;">Placed By</td>
            <td style="color:#c9a96e;font-weight:600;padding:5px 0;">Shri Ram Clothings AI Assistant ✨</td>
          </tr>
        </table>
      </td></tr>
    </table>

    <!-- CTA -->
    <table cellpadding="0" cellspacing="0" style="margin-bottom:24px;">
      <tr>
        <td style="background:#1a1a18;padding:14px 36px;">
          <a href="${SITE}/orders" style="font-size:11px;font-weight:700;letter-spacing:0.2em;text-transform:uppercase;color:#faf9f7;text-decoration:none;">Track Your Order →</a>
        </td>
      </tr>
    </table>

    <p style="font-size:14px;color:#5a5750;line-height:1.85;margin:0;font-style:italic;">
      Thank you for shopping with Shri Ram Clothings. We're preparing your order with care. 🤍
    </p>

  </td></tr>

  <!-- FOOTER -->
  <tr><td style="background:#1e1b18;padding:28px 48px;text-align:center;">
    <p style="font-family:Georgia,serif;font-size:13px;color:#c9a96e;letter-spacing:0.18em;margin:0 0 12px;font-style:italic;">Wear The Elegance.</p>
    <p style="font-size:11px;color:#d6d0c8;letter-spacing:0.06em;margin:0 0 8px;">© ${year} Shri Ram Clothings. All Rights Reserved.</p>
    <p style="font-size:11px;color:#9e9a94;margin:0;">Questions? <a href="mailto:support@shriramclothings.in" style="color:#c9a96e;text-decoration:none;">support@shriramclothings.in</a></p>
  </td></tr>

</table>
</td></tr>
</table>
</body></html>`;

  return sendMail(to, `Order Confirmed #${orderId} – Shri Ram Clothings AI`, html);
}

// ─────────────────────────────────────────────────────────────────────────────
// PRODUCT CATALOG EMAIL
// ─────────────────────────────────────────────────────────────────────────────

// Helper: Send product catalog or specific product email
async function sendProductCatalogEmail(customerEmail, customerName, isSpecificProduct = false, productQuery = '') {
  try {
    console.log(`📧 Preparing ${isSpecificProduct ? 'specific product' : 'catalog'} email for: ${customerEmail}`);
    
    let products = [];
    
    if (isSpecificProduct && productQuery) {
      // Fetch specific product(s)
      products = await fetchSpecificProduct(productQuery);
      if (products.length === 0) {
        console.log('❌ No specific products found');
        return {
          success: false,
          message: `Sorry, I couldn't find any products matching "${productQuery}". Please try with a different product name or browse our full catalog.`
        };
      }
    } else {
      // Fetch all products for catalog
      products = await fetchAllProductsForEmail();
      if (products.length === 0) {
        console.log('❌ No products found for catalog');
        return {
          success: false,
          message: "Sorry, no products are currently available in our catalog."
        };
      }
    }
    
    // Generate HTML email with appropriate template
    const emailHTML = generateProductCatalogHTML(products, customerEmail, customerName, isSpecificProduct);
    
    const emailSubject = isSpecificProduct ? 
      (products.length === 1 ? 
        `Shri Ram Clothings Product Details - ${products[0].title}` :
        `Shri Ram Clothings Selected Products - ${products.length} Items Found`
      ) :
      `Shri Ram Clothings Complete Product Catalog - ${products.length} Products Available!`;
    
    // Send email
    const emailSent = await sendMail(customerEmail, emailSubject, emailHTML);
    
    if (emailSent) {
      console.log(`✅ ${isSpecificProduct ? 'Specific product' : 'Catalog'} email sent successfully to: ${customerEmail}`);
      
      // Log the email in the database for tracking
      try {
        await pool.query(
          `INSERT INTO src_email_sent (
            sender_email, sender_name, recipient_email, recipient_name,
            recipient_type, subject, body_html, email_type, status, metadata
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            process.env.EMAIL_FROM || 'support@shriramclothings.in',
            'Shri Ram Clothings AI Assistant',
            customerEmail,
            customerName || null,
            'customer',
            emailSubject,
            emailHTML,
            'transactional',
            'sent',
            JSON.stringify({
              product_count: products.length,
              is_specific_product: isSpecificProduct,
              product_query: productQuery || null,
              generated_by: 'ai_assistant',
              request_date: new Date().toISOString()
            })
          ]
        );
      } catch (dbErr) {
        console.error('Error logging email to database:', dbErr);
        // Don't fail the request if logging fails
      }
      
      return {
        success: true,
        message: isSpecificProduct ? 
          (products.length === 1 ?
            `Perfect! I've sent detailed information about "${products[0].title}" to ${customerEmail}. The email includes high-quality photos, pricing, specifications, and a direct link to purchase. Please check your inbox (and spam folder just in case)!` :
            `Perfect! I've sent details about ${products.length} products matching "${productQuery}" to ${customerEmail}. The email includes detailed photos, pricing, and direct links. Please check your inbox (and spam folder just in case)!`
          ) :
          `Perfect! I've sent a complete product catalog with ${products.length} products to ${customerEmail}. The email includes detailed photos, pricing, and direct links to each product. Please check your inbox (and spam folder just in case)!`,
        productCount: products.length,
        categories: [...new Set(products.map(p => p.category))].filter(Boolean),
        isSpecificProduct,
        products: isSpecificProduct ? products.map(p => ({ id: p.id, title: p.title, price: p.final_price })) : undefined
      };
    } else {
      console.log(`❌ Failed to send email to: ${customerEmail}`);
      return {
        success: false,
        message: "Sorry, there was an issue sending the email. Please check your email address or try again later. You can also contact our support at support@shriramclothings.in"
      };
    }
    
  } catch (err) {
    console.error('Error in sendProductCatalogEmail:', err);
    return {
      success: false,
      message: "Sorry, there was a technical issue preparing your email. Please try again later or contact support@shriramclothings.in"
    };
  }
}

// Main chatbot endpoint
const chat = async (req, res) => {
  const { message, conversation_history = [], user_context = {} } = req.body;
  
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ message: 'Message is required' });
  }

  try {
    const userMessage = message.trim();
    
    // Get general store info FIRST (needed for error messages)
    const storeInfo = await getStoreInfo();
    
    // Detect intent from message - IMPROVED SMART DETECTION
    const isOrderQuery = /order|track|status|delivery|shipped|delivered|order\s*id|#src/i.test(userMessage);

    // Detect PLACE ORDER intent — user wants to BUY/ORDER a specific product
    const isPlaceOrderIntent = /\b(place\s+order|buy\s+now|order\s+now|i\s+want\s+to\s+buy|purchase\s+now|add\s+to\s+cart.*order|order\s+for\s+me|place.*order.*for|buy\s+.*for\s+me|i\s+want\s+to\s+order|order\s+this|get\s+this\s+delivered|order.*product|purchase.*product)\b/i.test(userMessage);
    
    // Detect email request - ENHANCED FEATURE  
    // Auto-use user's login email if available, otherwise ask
    const isEmailRequest = /send\s+.*email|email\s+.*products|email\s+.*catalog|email\s+.*details|products\s+.*email|catalog\s+.*email|send.*all.*products|email.*all.*items|mail.*products|email.*about|email.*me.*about/i.test(userMessage);
    
    // Detect specific product email request
    const isSpecificProductEmailRequest = /email\s+.*about\s+.*|send.*details.*about.*|email.*me.*about.*|email.*information.*about.*|mail.*about.*|send.*email.*about.*/i.test(userMessage);
    
    // ONLY show products if user is CLEARLY asking about products
    const isProductQuery = /\b(product|show|find|search|looking for|want|need|buy|purchase|price|available|stock|dress|shirt|top|saree|kurti|jeans|clothes|clothing|fashion|wear|ethnic|western|kurta|lehenga|suit|outfit|collection)\b/i.test(userMessage);
    
    // Detect NON-product queries (shipping, returns, policies, help, etc.)
    const isGeneralQuery = /\b(ship|delivery|return|exchange|refund|policy|payment|cod|cancel|help|support|contact|email|phone|timing|hours|location|address|store|about|who|what is|how to|guide|size chart|measure)\b/i.test(userMessage);
    
    let contextData = '';
    let specificData = null;
    
    // Check if message contains an order ID (format: SRC followed by alphanumeric)
    const orderIdMatch = userMessage.match(/SRC[A-Z0-9]+/i);

    // ── HANDLE AI PLACE ORDER INTENT ─────────────────────────────────────────
    if (isPlaceOrderIntent && !isOrderQuery) {
      const userId = user_context.user_id || null;
      const userEmail = user_context.email || null;
      const userName = user_context.user_name || 'Customer';
      const userPhone = user_context.phone || '';

      if (!userId || !userEmail) {
        return res.json({
          response: `To place an order via AI, you need to be logged in first. Please sign in to your Shri Ram Clothings account and I'll place the order for you instantly! 🔐\n\nOnce logged in, just tell me: "Order [product name] for me" and I'll handle the rest.`,
          context: { type: 'login_required', data: { action: 'place_order' } },
          timestamp: new Date().toISOString(),
        });
      }

      // Extract product name from message
      const productPatterns = [
        /order\s+(?:for\s+me\s+)?(.+?)(?:\s+for\s+me)?$/i,
        /buy\s+(?:now\s+)?(.+?)(?:\s+now)?$/i,
        /purchase\s+(?:now\s+)?(.+?)(?:\s+now)?$/i,
        /place\s+order\s+(?:for\s+)?(.+?)$/i,
        /i\s+want\s+to\s+(?:buy|order)\s+(.+?)$/i,
        /order\s+this\s+(.+?)$/i,
        /get\s+this\s+delivered[:\s]+(.+?)$/i,
      ];

      let productQuery = '';
      for (const pattern of productPatterns) {
        const match = userMessage.match(pattern);
        if (match?.[1]) {
          productQuery = match[1].replace(/\s+/g, ' ').trim();
          break;
        }
      }

      // Extract size hint from message
      const sizeMatch = userMessage.match(/\b(size\s*)?([XxSsLlMm]{1,3}|[0-9]{1,3}(?:\s*cm)?)\b/);
      const sizeHint = sizeMatch?.[2] || null;

      if (!productQuery || productQuery.length < 2) {
        return res.json({
          response: `I'd be happy to place an order for you! 🛍️\n\nPlease tell me which product you want to order. For example:\n• "Order Blue Kurti for me"\n• "Place order for Silk Saree"\n• "Buy Cotton Shirt now"`,
          context: { type: 'order_intent', data: { awaiting_product: true } },
          timestamp: new Date().toISOString(),
        });
      }

      console.log(`🛒 AI placing order: "${productQuery}" for user ${userId} (${userEmail})`);

      const orderResult = await placeOrderByAI({
        userId,
        userEmail,
        userName,
        userPhone,
        productQuery,
        qty: 1,
        size: sizeHint,
        addressId: user_context.selected_address_id || null,
      });

      // Multiple addresses saved — ask user to pick one
      if (orderResult.needsAddressChoice) {
        return res.json({
          response: orderResult.message,
          context: {
            type: 'address_choice',
            data: {
              addresses: orderResult.addresses,
              product: orderResult.product,
              productQuery,
            },
          },
          timestamp: new Date().toISOString(),
        });
      }

      // No address on file at all — send to profile
      if (orderResult.needsAddress) {
        return res.json({
          response: orderResult.message,
          context: {
            type: 'address_required',
            data: {
              product: orderResult.product,
              productQuery,
              awaiting_address: true,
            },
          },
          timestamp: new Date().toISOString(),
        });
      }

      if (orderResult.success) {
        return res.json({
          response: orderResult.message,
          context: {
            type: 'order_placed',
            data: orderResult.order,
          },
          timestamp: new Date().toISOString(),
        });
      } else {
        return res.json({
          response: orderResult.message + '\n\nYou can also place the order directly at www.shriramclothings.in',
          context: { type: 'order_error', data: { productQuery } },
          timestamp: new Date().toISOString(),
        });
      }
    }
    
    // Handle email request - ENHANCED FEATURE
    if (isEmailRequest) {
      console.log('🔍 Email request detected:', userMessage);
      
      // Auto-use user's login email if available, otherwise extract from message
      const emailMatch = userMessage.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
      const autoEmail = user_context.email || null;  // From logged-in user
      const resolvedEmail = emailMatch ? emailMatch[0] : autoEmail;
      
      if (resolvedEmail) {
        const customerEmail = resolvedEmail;
        const customerName = user_context.user_name || 'Valued Customer';
        const autoUsedEmail = !emailMatch && autoEmail; // flag to tell AI we auto-detected the email
        if (isSpecificProductEmailRequest) {
          // Extract product name/query from message
          let productQuery = '';
          
          // Try different patterns to extract product info
          const patterns = [
            /email.*about\s+(.*?)(?:\s+to\s+|$)/i,
            /send.*details.*about\s+(.*?)(?:\s+to\s+|$)/i,
            /email.*me.*about\s+(.*?)(?:\s+to\s+|$)/i,
            /mail.*about\s+(.*?)(?:\s+to\s+|$)/i,
            /email.*information.*about\s+(.*?)(?:\s+to\s+|$)/i,
            /send.*email.*about\s+(.*?)(?:\s+to\s+|$)/i
          ];
          
          for (const pattern of patterns) {
            const match = userMessage.match(pattern);
            if (match && match[1]) {
              productQuery = match[1].trim();
              break;
            }
          }
          
          // If no specific product found, try to extract from general context
          if (!productQuery) {
            // Remove email-related words and extract remaining product terms
            const cleanedMessage = userMessage
              .replace(/email|send|mail|about|to|me|details|information/gi, '')
              .replace(emailMatch[0], '')
              .trim();
            
            if (cleanedMessage.length > 0) {
              productQuery = cleanedMessage;
            }
          }
          
          if (productQuery) {
            console.log(`📧 Sending specific product email about: "${productQuery}" to: ${customerEmail}`);
            const emailResult = await sendProductCatalogEmail(customerEmail, customerName, true, productQuery);
            
            if (emailResult.success) {
              return res.json({
                response: emailResult.message,
                context: {
                  type: 'specific_product_email_sent',
                  data: {
                    email: customerEmail,
                    productCount: emailResult.productCount,
                    productQuery: productQuery,
                    products: emailResult.products,
                    isSpecificProduct: true,
                    sent_by: 'Shri Ram Clothings AI Assistant'
                  }
                },
                timestamp: new Date().toISOString(),
              });
            } else {
              return res.json({
                response: emailResult.message,
                context: { type: 'email_error', data: { error: true, productQuery } },
                timestamp: new Date().toISOString(),
              });
            }
          }
        }
        
        // Default to catalog email if no specific product detected
        console.log(`📧 Sending product catalog to: ${customerEmail}`);
        const emailResult = await sendProductCatalogEmail(customerEmail, customerName, false);
        
        if (emailResult.success) {
          return res.json({
            response: emailResult.message,
            context: {
              type: 'email_sent',
              data: {
                email: customerEmail,
                productCount: emailResult.productCount,
                categories: emailResult.categories,
                sent_by: 'Shri Ram Clothings AI Assistant'
              }
            },
            timestamp: new Date().toISOString(),
          });
        } else {
          return res.json({
            response: emailResult.message,
            context: { type: 'email_error', data: { error: true } },
            timestamp: new Date().toISOString(),
          });
        }
      } else {
        // No email in message AND no login email — ask for it
        // Check if they mentioned a specific product but no email
        if (isSpecificProductEmailRequest) {
          return res.json({
            response: `I'd be happy to email you detailed information about that product! 📧\n\nPlease provide your email address and I'll send the details right away. For example: "Send details about [product name] to john@example.com"\n\nOr sign in to your Shri Ram Clothings account and I'll use your registered email automatically!`,
            context: { 
              type: 'specific_product_email_request', 
              data: { 
                awaiting_email: true,
                message_context: userMessage
              } 
            },
            timestamp: new Date().toISOString(),
          });
        }
        
        return res.json({
          response: `I'd be happy to email you our complete product catalog with ${storeInfo.total_products}+ items including detailed photos, pricing, and descriptions! 📧\n\nPlease provide your email address and I'll send it right away. For example, just say: "Send catalog to john@example.com"\n\nOr sign in to your Shri Ram Clothings account and I'll use your registered email automatically!`,
          context: { 
            type: 'email_request', 
            data: { 
              awaiting_email: true,
              total_products: storeInfo.total_products,
              categories: storeInfo.categories
            } 
          },
          timestamp: new Date().toISOString(),
        });
      }
    }
    
    if (isOrderQuery && orderIdMatch) {
      // Fetch order details
      const orderDetails = await fetchOrderDetails(orderIdMatch[0]);
      if (orderDetails) {
        specificData = { type: 'order', data: orderDetails };
        contextData = `\n\nORDER INFORMATION (Order ID: ${orderDetails.order_id}):\n` +
          `- Status: ${orderDetails.status}\n` +
          `- Payment Status: ${orderDetails.payment_status}\n` +
          `- Total Amount: ₹${orderDetails.total}\n` +
          `- Customer: ${orderDetails.full_name}\n` +
          `- Delivery Address: ${orderDetails.address}, ${orderDetails.city}, ${orderDetails.state} - ${orderDetails.pincode}\n` +
          `- Order Date: ${new Date(orderDetails.created_at).toLocaleDateString('en-IN')}\n` +
          (orderDetails.tracking_id ? `- Tracking ID: ${orderDetails.tracking_id}\n` : '') +
          (orderDetails.courier_name ? `- Courier: ${orderDetails.courier_name}\n` : '') +
          (orderDetails.estimated_delivery ? `- Estimated Delivery: ${new Date(orderDetails.estimated_delivery).toLocaleDateString('en-IN')}\n` : '') +
          `- Items Ordered:\n${orderDetails.items.map((item, i) => 
            `  ${i + 1}. ${item.title} (Size: ${item.size || 'N/A'}) - Qty: ${item.quantity} - ₹${item.line_total || (item.price * item.quantity)}`
          ).join('\n')}`;
      } else {
        // Enhanced order not found response with helpful suggestions
        const searchId = orderIdMatch[0];
        
        // Check if there are similar order IDs (fuzzy matching)
        let similarOrders = [];
        try {
          const similarResult = await pool.query(
            `SELECT order_id, status, created_at, full_name 
             FROM src_orders 
             WHERE order_id ILIKE $1 
             OR SUBSTRING(order_id FROM 4) ILIKE $2
             ORDER BY created_at DESC 
             LIMIT 3`,
            [`%${searchId.substring(3)}%`, `%${searchId.substring(3)}%`]
          );
          similarOrders = similarResult.rows;
        } catch (err) {
          console.error('Error finding similar orders:', err);
        }
        
        contextData = `\n\nORDER NOT FOUND: No order found with ID "${searchId}".\n\n` +
          `POSSIBLE REASONS:\n` +
          `1. Order ID might be typed incorrectly (please double-check)\n` +
          `2. Order might be from a different website/store\n` +
          `3. Order might be very old or not yet processed\n\n` +
          (similarOrders.length > 0 ? 
            `SIMILAR ORDER IDs FOUND:\n${similarOrders.map((order, i) => 
              `${i + 1}. ${order.order_id} (${order.status}) - Customer: ${order.full_name} - ${new Date(order.created_at).toLocaleDateString('en-IN')}`
            ).join('\n')}\n\n` : '') +
          `WHAT TO DO NEXT:\n` +
          `- Check your email for the correct order ID\n` +
          `- Contact support at support@shriramclothings.in with your phone/email\n` +
          `- Provide your order confirmation email or screenshot`;
      }
    } else if (isProductQuery && !isGeneralQuery) {
      // ONLY fetch products if user is asking about products AND not asking general questions
      const products = await fetchProductContext(userMessage);
      if (products.length > 0) {
        specificData = { type: 'products', data: products };
        const searchContext = products.length >= 6 ? 'exact matches' : 'relevant products';
        contextData = `\n\nFOUND ${products.length} ${searchContext.toUpperCase()} FROM DATABASE:\n` +
          products.map((p, i) => 
            `\nProduct ${i + 1}: ${p.title}\n` +
            `   - ID: ${p.id}\n` +
            `   - Category: ${p.category || 'Fashion'}${p.gender ? ` (${p.gender})` : ''}\n` +
            `   - Exact Price: ₹${p.final_price}${p.has_discount ? ` (${Math.round(((p.price - p.final_price) / p.price) * 100)}% OFF from ₹${p.price})` : ''}\n` +
            `   - Rating: ${p.rating > 0 ? p.rating.toFixed(1) + '/5 stars' : 'New'} ${p.review_count > 0 ? `(${p.review_count} reviews)` : ''}\n` +
            `   - Photo: Available below\n` +
            `   - Description: ${p.description?.substring(0, 150) || 'Premium Shri Ram Clothings fashion item'}${p.description?.length > 150 ? '...' : ''}`
          ).join('\n');
      }
    } else {
      // For general/policy questions, DO NOT show products
      // Just provide context about available categories if needed
      contextData = `\n\nSTORE CONTEXT:\n` +
        `- Total Products: ${storeInfo.total_products}\n` +
        `- Available Categories: ${storeInfo.categories.join(', ')}\n` +
        `- Support Email: support@shriramclothings.in\n` +
        `- Website: www.shriramclothings.in\n\n` +
        `NOTE: Customer is asking a general/policy question, NOT looking for products. Answer their question directly without showing product recommendations.`;
    }
    
    // Build conversation history (last 6 messages)
    const conversationContext = conversation_history.slice(-6).map(m =>
      `${m.role === 'user' ? 'Customer' : 'Shri Ram Clothings Assistant'}: ${m.content}`
    ).join('\n');
    
    // Build AI prompt - CONTEXT-AWARE MODE
    const isLoggedIn = !!(user_context.user_id && user_context.email);
    const systemPrompt = `You are Shri Ram Clothings' AI Customer Support Assistant — a highly capable, friendly and knowledgeable fashion assistant.

USER CONTEXT:
- Customer Name: ${user_context.user_name || 'Valued Customer'}
- Customer Email: ${user_context.email || 'Not logged in'}
- User ID: ${user_context.user_id || 'Guest'}
- Logged In: ${isLoggedIn ? 'YES ✓' : 'NO (Guest)'}
- Phone: ${user_context.phone || 'Not available'}

CRITICAL RULES:
1. ONLY use real database information provided below
2. If customer asks about PRODUCTS → Show product cards with photos
3. If customer asks about POLICIES/HELP (shipping, returns, payment, etc.) → Answer directly WITHOUT showing products
4. If customer asks for EMAIL CATALOG → Use their login email automatically if logged in, otherwise ask for email
5. Use EXACT prices from database (₹ symbol)
6. Address the customer by name when appropriate
7. Be helpful, warm, and context-aware
8. If ORDER NOT FOUND → Be empathetic, provide helpful next steps, and offer alternatives

EMAIL CAPABILITY (FULL ACCESS):
- Logged-in users: I automatically use their account email (${user_context.email || 'no email on file'}) — no need to ask
- Guest users: Ask them to provide email or sign in
- I can email: Full product catalog, specific product details, order confirmation
- Example response when logged in: "I've sent the complete catalog to your email ${user_context.email || '(login email)'}!"

AI ORDER PLACEMENT CAPABILITY:
- Logged-in users can say "Order [product] for me" / "Buy [product] now" / "Place order for [product]"
- I will place a COD (Cash on Delivery) order using their saved address
- I send confirmation email automatically to their account email
- I notify: "I've placed your order! Order ID: #XXXXX — Confirmation sent to ${user_context.email || 'your email'}"
- If no saved address: Ask user to provide delivery address

SPECIAL HANDLING FOR ORDER NOT FOUND:
- Acknowledge their frustration professionally
- Suggest they double-check the order ID
- Offer alternative ways to help (phone/email lookup)
- Provide support contact information
- If similar orders shown, mention they can verify if any match

STORE INFORMATION:
- Website: www.shriramclothings.in
- Total Products: ${storeInfo.total_products}
- Categories: ${storeInfo.categories.join(', ')}
- Support: support@shriramclothings.in | +91 79846 26447
- Returns: No Return / No Exchanges (as per policy)
- Delivery: Free shipping on orders above ₹999 | 3-7 business days (Pan India)
- Payment: COD, Online Payment (Paytm)

CUSTOMER QUESTION TYPE:
${isPlaceOrderIntent ? '🛒 PLACE ORDER REQUEST - Place COD order for logged-in user' :
  isEmailRequest ? '📧 EMAIL REQUEST - Use login email automatically if logged in' : 
  isProductQuery && !isGeneralQuery ? '🛍️ PRODUCT SEARCH - Show products with photos' : 
  '❓ GENERAL/POLICY QUESTION - Answer directly, NO products'}

${contextData}

${conversationContext ? `CONVERSATION HISTORY:\n${conversationContext}\n` : ''}

Customer asked: "${userMessage}"

YOUR RESPONSE GUIDELINES:
✅ If PRODUCT query: "I found X products for you! Check them below with photos."
✅ If GENERAL query: Answer their question directly about shipping/returns/policies
✅ If EMAIL request + logged in: "I've sent it to your email ${user_context.email || '(your account email)'}!"
✅ If EMAIL request + guest: "Please provide your email address or sign in."
✅ If ORDER intent + logged in: "I've placed your COD order! Check confirmation email."
✅ If ORDER intent + guest: "Please sign in to use AI order placement."
✅ Use conversational, warm tone. Address by name occasionally.
✅ Keep response to 2-4 sentences. Be helpful and guide them.

Your Response:`;


    // Call Groq AI (Llama 3.1)
    const aiResponse = await callGroq(systemPrompt, 0.8, 800);
    
    // Return response
    res.json({
      response: aiResponse,
      context: specificData,
      timestamp: new Date().toISOString(),
    });
    
  } catch (err) {
    console.error('Chatbot error:', err.message);
    res.status(500).json({ 
      message: 'Sorry, I encountered an error. Please try again or contact support@shriramclothings.in',
      error: err.message 
    });
  }
};

// Get popular products for chatbot suggestions
const getSuggestions = async (req, res) => {
  try {
    const [popularProducts, categories] = await Promise.all([
      pool.query(
        `SELECT p.id, p.title, p.price, p.discount_percent,
                c.name as category,
                (SELECT image_url FROM src_product_images 
                 WHERE product_id = p.id AND is_primary = TRUE 
                 LIMIT 1) as primary_image,
                (SELECT image_url FROM src_product_images 
                 WHERE product_id = p.id 
                 ORDER BY is_primary DESC, sort_order ASC 
                 LIMIT 1) as first_image,
                (SELECT AVG(rating)::NUMERIC(3,1) FROM src_reviews 
                 WHERE product_id = p.id AND is_hidden = FALSE) as avg_rating,
                (SELECT COUNT(*) FROM src_reviews 
                 WHERE product_id = p.id AND is_hidden = FALSE) as review_count
         FROM src_products p
         LEFT JOIN src_categories c ON p.category_id = c.id
         WHERE p.deleted_at IS NULL AND p.status = 'approved'
         ORDER BY p.views DESC, p.created_at DESC
         LIMIT 6`
      ),
      pool.query(
        `SELECT c.name as category, COUNT(*) as product_count
         FROM src_products p
         LEFT JOIN src_categories c ON p.category_id = c.id
         WHERE p.deleted_at IS NULL AND p.status = 'approved' AND c.name IS NOT NULL
         GROUP BY c.name
         ORDER BY product_count DESC
         LIMIT 8`
      ),
    ]);
    
    res.json({
      popular_products: popularProducts.rows.map(p => ({
        id: p.id,
        name: p.title,
        title: p.title,
        category: p.category,
        price: p.price,
        discount_price: p.discount_percent > 0 ? Math.round(p.price * (1 - p.discount_percent / 100)) : null,
        discount_percent: p.discount_percent,
        final_price: p.discount_percent > 0 ? Math.round(p.price * (1 - p.discount_percent / 100)) : p.price,
        has_discount: p.discount_percent > 0,
        rating: parseFloat(p.avg_rating) || 0,
        review_count: parseInt(p.review_count) || 0,
        image: p.primary_image || p.first_image || 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=400',
        url: `https://www.shriramclothings.in/product/${p.id}`,
      })),
      categories: categories.rows,
      quick_questions: [
        "What are your best-selling products?",
        "Do you have any ongoing sales or discounts?",
        "Email me all product details",
        "Send product catalog to my email",
        "Order a product for me",
        "What is your return policy?",
        "How long does delivery usually take?",
        "Track my order"
      ]
    });
  } catch (err) {
    console.error('Suggestions fetch error:', err);
    res.status(500).json({ message: 'Failed to fetch suggestions' });
  }
};

// Send product catalog or specific product via email - ENHANCED FEATURE
const sendProductEmail = async (req, res) => {
  const { email, customerName, productQuery, isSpecificProduct } = req.body;
  
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ 
      success: false,
      message: 'Valid email address is required' 
    });
  }
  
  // Validate email format
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ 
      success: false,
      message: 'Please provide a valid email address' 
    });
  }
  
  try {
    console.log(`📧 API: Sending ${isSpecificProduct ? 'specific product' : 'catalog'} email to: ${email}`);
    
    const result = await sendProductCatalogEmail(
      email, 
      customerName, 
      isSpecificProduct || false, 
      productQuery || ''
    );
    
    if (result.success) {
      res.json({
        success: true,
        message: result.message,
        data: {
          email: email,
          productCount: result.productCount,
          categories: result.categories,
          isSpecificProduct: result.isSpecificProduct,
          products: result.products,
          sent_by: 'Shri Ram Clothings AI Assistant'
        }
      });
    } else {
      res.status(500).json({
        success: false,
        message: result.message
      });
    }
    
  } catch (err) {
    console.error('Send product email error:', err);
    res.status(500).json({ 
      success: false,
      message: 'Sorry, there was an error sending the email. Please try again later.' 
    });
  }
};

// ── AI Order Placement API endpoint ──────────────────────────────────────────
// Called directly from the chatbot for order confirmation flow
// Requires JWT authentication (user must be logged in)
const placeAIOrder = async (req, res) => {
  const { productQuery, qty = 1, size, addressId, addressOverride } = req.body;

  if (!productQuery || typeof productQuery !== 'string') {
    return res.status(400).json({ success: false, message: 'Product name or query is required.' });
  }

  try {
    const userId    = req.user?.id;
    const userEmail = req.user?.email;
    const userName  = req.user?.name || 'Customer';
    const userPhone = req.user?.phone || '';

    if (!userId) {
      return res.status(401).json({ success: false, message: 'Please log in to place an order.' });
    }

    const result = await placeOrderByAI({
      userId, userEmail, userName, userPhone,
      productQuery,
      qty: parseInt(qty) || 1,
      size,
      addressId: addressId || null,
      addressOverride,
    });

    if (result.success) {
      return res.status(201).json({
        success: true,
        message: result.message,
        order: result.order,
        orderId: result.orderId,
      });
    } else if (result.needsAddressChoice) {
      return res.status(200).json({
        success: false,
        needsAddressChoice: true,
        message: result.message,
        addresses: result.addresses,
        product: result.product,
      });
    } else if (result.needsAddress) {
      return res.status(200).json({
        success: false,
        needsAddress: true,
        message: result.message,
        product: result.product,
      });
    } else {
      return res.status(400).json({ success: false, message: result.message });
    }
  } catch (err) {
    console.error('placeAIOrder endpoint error:', err.message);
    return res.status(500).json({ success: false, message: 'Failed to place order. Please try again.' });
  }
};

// ── Return current user's saved addresses for the in-chat address picker ─────
const getMyAddresses = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, full_name, mobile, address, city, state, pincode, landmark, is_default
       FROM src_addresses
       WHERE user_id = $1
       ORDER BY is_default DESC, created_at DESC`,
      [req.user.id]
    );
    res.json({ addresses: result.rows });
  } catch (err) {
    console.error('getMyAddresses error:', err.message);
    res.status(500).json({ message: 'Could not fetch addresses.' });
  }
};

module.exports = { chat, getSuggestions, sendProductEmail, placeAIOrder, getMyAddresses };
