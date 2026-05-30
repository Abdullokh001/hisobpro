const db = require('../config/db');
const { sendSuccess, sendError, sendPaginated } = require('../utils/response');

const getClients = async (req, res) => {
  try {
    const { page = 1, limit = 20, search = '', has_debt } = req.query;
    const offset = (page - 1) * limit;

    let conditions = ['owner_id = $1', 'is_active = true'];
    let params = [req.user.id];
    let idx = 2;

    if (search) {
      conditions.push(`(full_name ILIKE $${idx} OR phone ILIKE $${idx} OR company_name ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }
    if (has_debt === 'true') {
      conditions.push('debt_amount > 0');
    }

    const where = conditions.join(' AND ');
    const countResult = await db.query(`SELECT COUNT(*) FROM clients WHERE ${where}`, params);
    const total = parseInt(countResult.rows[0].count);

    const result = await db.query(
      `SELECT * FROM clients WHERE ${where} ORDER BY full_name LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );

    sendPaginated(res, result.rows, total, page, limit);
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

const getClient = async (req, res) => {
  try {
    const client = await db.query(
      'SELECT * FROM clients WHERE id = $1 AND owner_id = $2',
      [req.params.id, req.user.id]
    );
    if (client.rows.length === 0) return sendError(res, 'Mijoz topilmadi', 404);

    // Oxirgi 10 ta invoice
    const invoices = await db.query(
      `SELECT id, invoice_number, status, total, paid_amount, issue_date
       FROM invoices WHERE client_id = $1 ORDER BY created_at DESC LIMIT 10`,
      [req.params.id]
    );

    sendSuccess(res, { ...client.rows[0], recent_invoices: invoices.rows });
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

const createClient = async (req, res) => {
  try {
    const { full_name, company_name, phone, email, address, inn, notes } = req.body;
    if (!full_name) return sendError(res, 'Mijoz ismi majburiy', 400);

    const result = await db.query(
      `INSERT INTO clients (owner_id, full_name, company_name, phone, email, address, inn, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [req.user.id, full_name, company_name || null, phone || null, email || null, address || null, inn || null, notes || null]
    );
    sendSuccess(res, result.rows[0], 'Mijoz qo\'shildi', 201);
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

const updateClient = async (req, res) => {
  try {
    const { full_name, company_name, phone, email, address, inn, notes } = req.body;
    const result = await db.query(
      `UPDATE clients SET full_name=$1, company_name=$2, phone=$3, email=$4,
       address=$5, inn=$6, notes=$7 WHERE id=$8 AND owner_id=$9 RETURNING *`,
      [full_name, company_name || null, phone || null, email || null,
       address || null, inn || null, notes || null, req.params.id, req.user.id]
    );
    if (result.rows.length === 0) return sendError(res, 'Mijoz topilmadi', 404);
    sendSuccess(res, result.rows[0], 'Mijoz yangilandi');
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

const deleteClient = async (req, res) => {
  try {
    const result = await db.query(
      'UPDATE clients SET is_active = false WHERE id = $1 AND owner_id = $2 RETURNING id',
      [req.params.id, req.user.id]
    );
    if (result.rows.length === 0) return sendError(res, 'Mijoz topilmadi', 404);
    sendSuccess(res, null, 'Mijoz o\'chirildi');
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

module.exports = { getClients, getClient, createClient, updateClient, deleteClient };
