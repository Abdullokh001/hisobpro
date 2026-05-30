const db = require('../config/db');
const { sendSuccess, sendError, sendPaginated } = require('../utils/response');
const PDFDocument = require('pdfkit');

// ════════════════════════════════════════════════════════════
// GET /api/invoices
// ════════════════════════════════════════════════════════════
const getInvoices = async (req, res) => {
  try {
    const { page = 1, limit = 20, search = '', status, client_id, date_from, date_to } = req.query;
    const offset = (page - 1) * limit;

    let conditions = ['i.owner_id = $1'];
    let params = [req.user.id];
    let idx = 2;

    if (status)    { conditions.push(`i.status = $${idx}`); params.push(status); idx++; }
    if (client_id) { conditions.push(`i.client_id = $${idx}`); params.push(client_id); idx++; }
    if (search)    { conditions.push(`(i.invoice_number ILIKE $${idx} OR c.full_name ILIKE $${idx})`); params.push(`%${search}%`); idx++; }
    if (date_from) { conditions.push(`i.issue_date >= $${idx}`); params.push(date_from); idx++; }
    if (date_to)   { conditions.push(`i.issue_date <= $${idx}`); params.push(date_to); idx++; }

    const where = conditions.join(' AND ');
    const countResult = await db.query(
      `SELECT COUNT(*) FROM invoices i LEFT JOIN clients c ON c.id = i.client_id WHERE ${where}`, params
    );
    const total = parseInt(countResult.rows[0].count);

    const result = await db.query(
      `SELECT i.*, c.full_name as client_name, c.phone as client_phone, c.company_name
       FROM invoices i LEFT JOIN clients c ON c.id = i.client_id
       WHERE ${where} ORDER BY i.created_at DESC LIMIT $${idx} OFFSET $${idx+1}`,
      [...params, limit, offset]
    );

    sendPaginated(res, result.rows, total, page, limit);
  } catch (err) {
    console.error('getInvoices xatosi:', err.message);
    sendError(res, 'Server xatosi', 500);
  }
};

// ════════════════════════════════════════════════════════════
// GET /api/invoices/:id
// ════════════════════════════════════════════════════════════
const getInvoice = async (req, res) => {
  try {
    const invoice = await db.query(
      `SELECT i.*, c.full_name as client_name, c.phone as client_phone,
              c.address as client_address, c.company_name, c.inn as client_inn
       FROM invoices i LEFT JOIN clients c ON c.id = i.client_id
       WHERE i.id = $1 AND i.owner_id = $2`,
      [req.params.id, req.user.id]
    );
    if (invoice.rows.length === 0) return sendError(res, 'Faktura topilmadi', 404);

    const items = await db.query(
      'SELECT * FROM invoice_items WHERE invoice_id = $1 ORDER BY created_at',
      [req.params.id]
    );
    const payments = await db.query(
      'SELECT * FROM payments WHERE invoice_id = $1 ORDER BY paid_at DESC',
      [req.params.id]
    );

    sendSuccess(res, { ...invoice.rows[0], items: items.rows, payments: payments.rows });
  } catch (err) {
    console.error('getInvoice xatosi:', err.message);
    sendError(res, 'Server xatosi', 500);
  }
};

// ════════════════════════════════════════════════════════════
// POST /api/invoices — yangi faktura
// ════════════════════════════════════════════════════════════
const createInvoice = async (req, res) => {
  const client_db = await db.pool.connect();
  try {
    await client_db.query('BEGIN');

    const {
      client_id, issue_date, due_date, items,
      discount_type, discount_value,
      paid_amount,    // ✅ Naqd to'lov (oldindan to'langan)
      notes
    } = req.body;

    // 🔍 VALIDATION
    if (!client_id) {
      await client_db.query('ROLLBACK');
      return sendError(res, 'Iltimos, mijozni tanlang', 400);
    }
    if (!items || items.length === 0) {
      await client_db.query('ROLLBACK');
      return sendError(res, 'Iltimos, kamida bitta mahsulot qo\'shing', 400);
    }
    // Har bir mahsulotni tekshirish
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.product_name || it.product_name.trim() === '') {
        await client_db.query('ROLLBACK');
        return sendError(res, `${i+1}-mahsulot nomi kiritilmagan`, 400);
      }
      if (!it.quantity || parseFloat(it.quantity) <= 0) {
        await client_db.query('ROLLBACK');
        return sendError(res, `${it.product_name} — miqdorni kiriting`, 400);
      }
      if (!it.sell_price || parseFloat(it.sell_price) <= 0) {
        await client_db.query('ROLLBACK');
        return sendError(res, `${it.product_name} — sotuv narxini kiriting`, 400);
      }
    }

    // Invoice raqami — atomik ravishda counter oshiriladi (race condition yo'q)
    const settingsResult = await client_db.query(
      `UPDATE company_settings
       SET invoice_counter = invoice_counter + 1
       WHERE owner_id = $1
       RETURNING (invoice_counter - 1) AS counter_val, invoice_prefix`,
      [req.user.id]
    );
    let invoice_prefix = 'INV';
    let counter_val = 1;
    if (settingsResult.rows.length > 0) {
      invoice_prefix = settingsResult.rows[0].invoice_prefix || 'INV';
      counter_val = parseInt(settingsResult.rows[0].counter_val) || 1;
    } else {
      // company_settings yo'q bo'lsa yaratamiz
      await client_db.query(
        `INSERT INTO company_settings (owner_id, company_name, invoice_counter)
         VALUES ($1, 'Kompaniya', 2)`,
        [req.user.id]
      );
    }
    const invoice_number = `${invoice_prefix}-${String(counter_val).padStart(4, '0')}`;

    // Subtotal
    let subtotal = 0;
    for (const it of items) {
      subtotal += parseFloat(it.sell_price) * parseFloat(it.quantity) - parseFloat(it.discount || 0);
    }

    // Chegirma
    const disc_val = parseFloat(discount_value || 0);
    const discount_amount = discount_type === 'percent' ? (subtotal * disc_val / 100) : disc_val;
    const total = subtotal - discount_amount;

    // Naqd to'lov
    const paid = parseFloat(paid_amount || 0);
    if (paid > total) {
      await client_db.query('ROLLBACK');
      return sendError(res, `Naqd to'lov (${paid.toLocaleString()}) jami summadan (${total.toLocaleString()}) ko'p bo'la olmaydi`, 400);
    }

    // Status aniqlash
    let status = 'draft';
    if (paid >= total) status = 'paid';
    else if (paid > 0) status = 'partial';
    else status = 'sent';

    // Invoice yaratish (soliqsiz!)
    const invoiceResult = await client_db.query(
      `INSERT INTO invoices (owner_id, client_id, invoice_number, status, issue_date, due_date,
       subtotal, discount_type, discount_value, discount_amount, tax_rate, tax_amount, total, paid_amount, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0,0,$11,$12,$13) RETURNING *`,
      [req.user.id, client_id, invoice_number, status,
       issue_date || new Date().toISOString().split('T')[0], due_date || null,
       subtotal, discount_type || 'amount', disc_val, discount_amount,
       total, paid, notes || null]
    );
    const invoice = invoiceResult.rows[0];

    // Items + ombor harakati
    for (const item of items) {
      const itemTotal = parseFloat(item.sell_price) * parseFloat(item.quantity) - parseFloat(item.discount || 0);
      await client_db.query(
        `INSERT INTO invoice_items (invoice_id, product_id, product_name, unit, quantity, buy_price, sell_price, discount, total)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [invoice.id, item.product_id || null, item.product_name, item.unit || 'dona',
         item.quantity, item.buy_price || 0, item.sell_price, item.discount || 0, itemTotal]
      );

      if (item.product_id) {
        await client_db.query(
          'UPDATE products SET quantity = quantity - $1 WHERE id = $2 AND owner_id = $3',
          [item.quantity, item.product_id, req.user.id]
        );
        await client_db.query(
          `INSERT INTO stock_movements (owner_id, product_id, invoice_id, type, quantity, price, reason)
           VALUES ($1,$2,$3,'out',$4,$5,'Faktura bo''yicha sotuv')`,
          [req.user.id, item.product_id, invoice.id, item.quantity, item.sell_price]
        );
      }
    }

    // Naqd to'lov yozish
    if (paid > 0) {
      await client_db.query(
        `INSERT INTO payments (owner_id, invoice_id, client_id, amount, payment_method, notes)
         VALUES ($1,$2,$3,$4,'cash','Faktura yaratilganda to''langan')`,
        [req.user.id, invoice.id, client_id, paid]
      );
    }

    // Mijoz: jami xaridlar + qarz
    const debt = total - paid;
    await client_db.query(
      `UPDATE clients SET
        total_purchases = total_purchases + $1,
        debt_amount = debt_amount + $2
       WHERE id = $3`,
      [total, debt, client_id]
    );

    await client_db.query('COMMIT');
    sendSuccess(res, invoice, 'Faktura muvaffaqiyatli yaratildi!', 201);

  } catch (err) {
    await client_db.query('ROLLBACK');
    console.error('createInvoice xatosi:', err.message);
    console.error(err.stack);
    sendError(res, `Xato: ${err.message}`, 500);
  } finally {
    client_db.release();
  }
};

// ════════════════════════════════════════════════════════════
// PUT /api/invoices/:id/status
// ════════════════════════════════════════════════════════════
const updateStatus = async (req, res) => {
  try {
    const { status } = req.body;
    const valid = ['draft', 'sent', 'paid', 'partial', 'overdue', 'cancelled'];
    if (!valid.includes(status)) return sendError(res, 'Noto\'g\'ri status', 400);

    const result = await db.query(
      'UPDATE invoices SET status=$1 WHERE id=$2 AND owner_id=$3 RETURNING *',
      [status, req.params.id, req.user.id]
    );
    if (result.rows.length === 0) return sendError(res, 'Faktura topilmadi', 404);
    sendSuccess(res, result.rows[0], 'Status yangilandi');
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

// ════════════════════════════════════════════════════════════
// POST /api/invoices/:id/payment
// ════════════════════════════════════════════════════════════
const addPayment = async (req, res) => {
  const client_db = await db.pool.connect();
  try {
    await client_db.query('BEGIN');
    const { amount, payment_method, notes } = req.body;
    if (!amount || amount <= 0) return sendError(res, 'To\'lov miqdori noto\'g\'ri', 400);

    const invResult = await client_db.query(
      'SELECT * FROM invoices WHERE id = $1 AND owner_id = $2',
      [req.params.id, req.user.id]
    );
    if (invResult.rows.length === 0) {
      await client_db.query('ROLLBACK');
      return sendError(res, 'Faktura topilmadi', 404);
    }
    const inv = invResult.rows[0];

    await client_db.query(
      `INSERT INTO payments (owner_id, invoice_id, client_id, amount, payment_method, notes)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [req.user.id, inv.id, inv.client_id, amount, payment_method || 'cash', notes || null]
    );

    const new_paid = parseFloat(inv.paid_amount) + parseFloat(amount);
    const new_status = new_paid >= parseFloat(inv.total) ? 'paid' : 'partial';

    await client_db.query(
      'UPDATE invoices SET paid_amount=$1, status=$2 WHERE id=$3',
      [new_paid, new_status, inv.id]
    );

    if (inv.client_id) {
      await client_db.query(
        'UPDATE clients SET debt_amount = GREATEST(0, debt_amount - $1) WHERE id = $2',
        [amount, inv.client_id]
      );
    }

    await client_db.query('COMMIT');
    sendSuccess(res, { paid_amount: new_paid, status: new_status }, 'To\'lov qo\'shildi');
  } catch (err) {
    await client_db.query('ROLLBACK');
    console.error('addPayment xatosi:', err.message);
    sendError(res, 'Server xatosi', 500);
  } finally {
    client_db.release();
  }
};

// ════════════════════════════════════════════════════════════
// GET /api/invoices/:id/pdf
// ════════════════════════════════════════════════════════════
const generatePDF = async (req, res) => {
  try {
    const invoiceResult = await db.query(
      `SELECT i.*, c.full_name as client_name, c.phone as client_phone,
              c.address as client_address, c.company_name
       FROM invoices i LEFT JOIN clients c ON c.id = i.client_id
       WHERE i.id = $1 AND i.owner_id = $2`,
      [req.params.id, req.user.id]
    );
    if (invoiceResult.rows.length === 0) return sendError(res, 'Faktura topilmadi', 404);

    const invoice = invoiceResult.rows[0];
    const itemsResult = await db.query('SELECT * FROM invoice_items WHERE invoice_id = $1', [req.params.id]);
    const items = itemsResult.rows;
    const companyResult = await db.query('SELECT * FROM company_settings WHERE owner_id = $1', [req.user.id]);
    const company = companyResult.rows[0] || {};

    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="invoice-${invoice.invoice_number}.pdf"`);
    doc.pipe(res);

    doc.fontSize(24).font('Helvetica-Bold').text('HISOB-FAKTURA', { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(12).font('Helvetica').text(`№ ${invoice.invoice_number}`, { align: 'center' });
    doc.moveDown();
    doc.fontSize(11).font('Helvetica-Bold').text(company.company_name || 'Kompaniya');
    if (company.phone)   doc.font('Helvetica').text(`Tel: ${company.phone}`);
    if (company.address) doc.text(`Manzil: ${company.address}`);
    if (company.stir)    doc.text(`STIR: ${company.stir}`);
    doc.moveDown();
    if (invoice.client_name) {
      doc.font('Helvetica-Bold').text('Mijoz:');
      doc.font('Helvetica').text(invoice.client_name);
      if (invoice.client_phone)   doc.text(`Tel: ${invoice.client_phone}`);
      if (invoice.client_address) doc.text(`Manzil: ${invoice.client_address}`);
    }
    doc.moveDown();
    doc.text(`Sana: ${new Date(invoice.issue_date).toLocaleDateString('uz-UZ')}`);
    if (invoice.due_date) doc.text(`To'lov muddati: ${new Date(invoice.due_date).toLocaleDateString('uz-UZ')}`);
    doc.moveDown();

    const tableTop = doc.y;
    const col = [50, 250, 310, 370, 450, 530];
    doc.font('Helvetica-Bold').fontSize(10);
    doc.text('#', col[0], tableTop);
    doc.text('Mahsulot', col[1], tableTop);
    doc.text('Birlik', col[2], tableTop);
    doc.text('Miqdor', col[3], tableTop);
    doc.text('Narx', col[4], tableTop);
    doc.text('Jami', col[5], tableTop);
    doc.moveDown(0.5);
    doc.moveTo(50, doc.y).lineTo(560, doc.y).stroke();
    doc.moveDown(0.5);
    doc.font('Helvetica').fontSize(10);
    items.forEach((item, i) => {
      const y = doc.y;
      doc.text(String(i + 1), col[0], y);
      doc.text(item.product_name, col[1], y, { width: 90 });
      doc.text(item.unit, col[2], y);
      doc.text(String(item.quantity), col[3], y);
      doc.text(Number(item.sell_price).toLocaleString(), col[4], y);
      doc.text(Number(item.total).toLocaleString(), col[5], y);
      doc.moveDown(1.2);
    });
    doc.moveTo(50, doc.y).lineTo(560, doc.y).stroke();
    doc.moveDown();

    const totalX = 400;
    doc.font('Helvetica').text(`Jami:`, totalX); doc.text(`${Number(invoice.subtotal).toLocaleString()} so'm`, { align: 'right' });
    if (invoice.discount_amount > 0) {
      doc.text(`Chegirma:`, totalX); doc.text(`-${Number(invoice.discount_amount).toLocaleString()} so'm`, { align: 'right' });
    }
    doc.font('Helvetica-Bold').fontSize(13);
    doc.text(`TO'LOV MIQDORI:`, totalX);
    doc.text(`${Number(invoice.total).toLocaleString()} so'm`, { align: 'right' });
    if (invoice.paid_amount > 0) {
      doc.font('Helvetica').fontSize(11);
      doc.text(`To'langan:`, totalX); doc.text(`${Number(invoice.paid_amount).toLocaleString()} so'm`, { align: 'right' });
      const remaining = parseFloat(invoice.total) - parseFloat(invoice.paid_amount);
      if (remaining > 0) {
        doc.font('Helvetica-Bold');
        doc.text(`Qoldiq:`, totalX); doc.text(`${Number(remaining).toLocaleString()} so'm`, { align: 'right' });
      }
    }
    if (invoice.notes) {
      doc.moveDown().font('Helvetica').fontSize(10).text(`Izoh: ${invoice.notes}`);
    }
    doc.end();
  } catch (err) {
    console.error('generatePDF xatosi:', err.message);
    sendError(res, 'PDF yaratishda xato', 500);
  }
};

module.exports = { getInvoices, getInvoice, createInvoice, updateStatus, addPayment, generatePDF };
