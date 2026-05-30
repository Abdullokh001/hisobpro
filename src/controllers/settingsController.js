const db = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

const getSettings = async (req, res) => {
  try {
    const result = await db.query(
      'SELECT * FROM company_settings WHERE owner_id = $1', [req.user.id]
    );
    sendSuccess(res, result.rows[0] || {});
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

const updateSettings = async (req, res) => {
  try {
    const {
      company_name, phone, email, address, inn, stir, website,
      currency, language, invoice_prefix, tax_rate
    } = req.body;

    const exists = await db.query(
      'SELECT id FROM company_settings WHERE owner_id=$1', [req.user.id]
    );

    let result;
    if (exists.rows.length === 0) {
      result = await db.query(
        `INSERT INTO company_settings (owner_id, company_name, phone, email, address, inn, stir, website, currency, language, invoice_prefix, tax_rate)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
        [req.user.id, company_name, phone, email, address, inn, stir, website,
         currency || 'UZS', language || 'uz', invoice_prefix || 'INV', tax_rate || 12]
      );
    } else {
      result = await db.query(
        `UPDATE company_settings SET company_name=$1, phone=$2, email=$3, address=$4,
         inn=$5, stir=$6, website=$7, currency=$8, language=$9, invoice_prefix=$10, tax_rate=$11
         WHERE owner_id=$12 RETURNING *`,
        [company_name, phone, email, address, inn, stir, website,
         currency || 'UZS', language || 'uz', invoice_prefix || 'INV',
         tax_rate || 12, req.user.id]
      );
    }

    sendSuccess(res, result.rows[0], 'Sozlamalar saqlandi');
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

const updateProfile = async (req, res) => {
  try {
    const { full_name, phone } = req.body;
    const result = await db.query(
      'UPDATE users SET full_name=$1, phone=$2 WHERE id=$3 RETURNING id, full_name, email, phone, role',
      [full_name, phone, req.user.id]
    );
    sendSuccess(res, result.rows[0], 'Profil yangilandi');
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

module.exports = { getSettings, updateSettings, updateProfile };
