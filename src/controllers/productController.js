const db = require('../config/db');
const { sendSuccess, sendError, sendPaginated } = require('../utils/response');

// GET /api/products
const getProducts = async (req, res) => {
  try {
    const { page = 1, limit = 20, search = '', category_id, low_stock } = req.query;
    const offset = (page - 1) * limit;

    let conditions = ['p.owner_id = $1'];
    let params = [req.user.id];
    let idx = 2;

    if (search) {
      conditions.push(`(p.name ILIKE $${idx} OR p.barcode ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }
    if (category_id) {
      conditions.push(`p.category_id = $${idx}`);
      params.push(category_id);
      idx++;
    }
    if (low_stock === 'true') {
      conditions.push(`p.quantity <= p.min_quantity`);
    }

    const where = conditions.join(' AND ');

    const countResult = await db.query(`SELECT COUNT(*) FROM products p WHERE ${where}`, params);
    const total = parseInt(countResult.rows[0].count);

    const result = await db.query(
      `SELECT p.*, c.name as category_name, c.color as category_color
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE ${where}
       ORDER BY p.created_at DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );

    sendPaginated(res, result.rows, total, page, limit);
  } catch (err) {
    console.error(err);
    sendError(res, 'Server xatosi', 500);
  }
};

// GET /api/products/:id
const getProduct = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT p.*, c.name as category_name
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = $1 AND p.owner_id = $2`,
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) return sendError(res, 'Mahsulot topilmadi', 404);
    sendSuccess(res, result.rows[0]);
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

// POST /api/products
const createProduct = async (req, res) => {
  try {
    const { name, description, barcode, unit, buy_price, sell_price, quantity, min_quantity, category_id } = req.body;
    if (!name || !sell_price) return sendError(res, 'Mahsulot nomi va sotuv narxi majburiy', 400);

    const result = await db.query(
      `INSERT INTO products (owner_id, name, description, barcode, unit, buy_price, sell_price, quantity, min_quantity, category_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [req.user.id, name, description || null, barcode || null, unit || 'dona',
       buy_price || 0, sell_price, quantity || 0, min_quantity || 5, category_id || null]
    );

    // Ombor harakati yozish
    if (quantity > 0) {
      await db.query(
        `INSERT INTO stock_movements (owner_id, product_id, type, quantity, price, reason)
         VALUES ($1, $2, 'in', $3, $4, 'Dastlabki kirim')`,
        [req.user.id, result.rows[0].id, quantity, buy_price || 0]
      );
    }

    sendSuccess(res, result.rows[0], 'Mahsulot qo\'shildi', 201);
  } catch (err) {
    console.error(err);
    sendError(res, 'Server xatosi', 500);
  }
};

// PUT /api/products/:id
const updateProduct = async (req, res) => {
  try {
    const { name, description, barcode, unit, buy_price, sell_price, quantity, min_quantity, category_id, is_active } = req.body;

    const current = await db.query(
      'SELECT quantity FROM products WHERE id = $1 AND owner_id = $2',
      [req.params.id, req.user.id]
    );
    if (current.rows.length === 0) return sendError(res, 'Mahsulot topilmadi', 404);

    const result = await db.query(
      `UPDATE products SET name=$1, description=$2, barcode=$3, unit=$4, buy_price=$5,
       sell_price=$6, quantity=$7, min_quantity=$8, category_id=$9, is_active=$10
       WHERE id=$11 AND owner_id=$12 RETURNING *`,
      [name, description, barcode, unit || 'dona', buy_price || 0, sell_price,
       quantity, min_quantity || 5, category_id || null, is_active !== false,
       req.params.id, req.user.id]
    );

    // Miqdor o'zgarsa harakat yozish
    const diff = parseFloat(quantity) - parseFloat(current.rows[0].quantity);
    if (diff !== 0) {
      await db.query(
        `INSERT INTO stock_movements (owner_id, product_id, type, quantity, price, reason)
         VALUES ($1, $2, 'adjust', $3, $4, 'Qo\'lda tahrirlash')`,
        [req.user.id, req.params.id, Math.abs(diff), buy_price || 0]
      );
    }

    sendSuccess(res, result.rows[0], 'Mahsulot yangilandi');
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

// DELETE /api/products/:id
const deleteProduct = async (req, res) => {
  try {
    const result = await db.query(
      'UPDATE products SET is_active = false WHERE id = $1 AND owner_id = $2 RETURNING id',
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) return sendError(res, 'Mahsulot topilmadi', 404);
    sendSuccess(res, null, 'Mahsulot o\'chirildi');
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

// GET /api/products/categories
const getCategories = async (req, res) => {
  try {
    const result = await db.query(
      'SELECT * FROM categories WHERE owner_id = $1 ORDER BY name',
      [req.user.id]
    );
    sendSuccess(res, result.rows);
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

// POST /api/products/categories
const createCategory = async (req, res) => {
  try {
    const { name, description, color } = req.body;
    if (!name) return sendError(res, 'Kategoriya nomi majburiy', 400);
    const result = await db.query(
      `INSERT INTO categories (owner_id, name, description, color) VALUES ($1,$2,$3,$4) RETURNING *`,
      [req.user.id, name, description || null, color || '#3B82F6']
    );
    sendSuccess(res, result.rows[0], 'Kategoriya qo\'shildi', 201);
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

// GET /api/products/:id/movements
const getStockMovements = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT sm.*, i.invoice_number FROM stock_movements sm
       LEFT JOIN invoices i ON i.id = sm.invoice_id
       WHERE sm.product_id = $1 AND sm.owner_id = $2
       ORDER BY sm.created_at DESC LIMIT 50`,
      [req.params.id, req.user.id]
    );
    sendSuccess(res, result.rows);
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

module.exports = { getProducts, getProduct, createProduct, updateProduct, deleteProduct, getCategories, createCategory, getStockMovements };
