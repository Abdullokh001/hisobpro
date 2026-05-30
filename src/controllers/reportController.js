const db = require('../config/db');
const { sendSuccess, sendError } = require('../utils/response');

// GET /api/reports/dashboard
const getDashboard = async (req, res) => {
  try {
    const ownerId = req.user.id;
    const today = new Date().toISOString().split('T')[0];
    const monthStart = today.substring(0, 7) + '-01';

    const [todaySales, monthSales, totalDebt, lowStock, recentInvoices, topProducts] = await Promise.all([
      // Bugungi sotuv
      db.query(
        `SELECT COALESCE(SUM(total),0) as amount, COUNT(*) as count
         FROM invoices WHERE owner_id=$1 AND issue_date=$2 AND status NOT IN ('cancelled','draft')`,
        [ownerId, today]
      ),
      // Oylik sotuv
      db.query(
        `SELECT COALESCE(SUM(total),0) as amount, COUNT(*) as count
         FROM invoices WHERE owner_id=$1 AND issue_date >= $2 AND status NOT IN ('cancelled','draft')`,
        [ownerId, monthStart]
      ),
      // Umumiy qarz
      db.query(
        `SELECT COALESCE(SUM(debt_amount),0) as total FROM clients WHERE owner_id=$1`,
        [ownerId]
      ),
      // Kam qolgan mahsulotlar
      db.query(
        `SELECT id, name, quantity, min_quantity, unit FROM products
         WHERE owner_id=$1 AND is_active=true AND quantity <= min_quantity ORDER BY quantity LIMIT 5`,
        [ownerId]
      ),
      // Oxirgi 5 ta faktura
      db.query(
        `SELECT i.id, i.invoice_number, i.status, i.total, i.issue_date, c.full_name as client_name
         FROM invoices i LEFT JOIN clients c ON c.id=i.client_id
         WHERE i.owner_id=$1 ORDER BY i.created_at DESC LIMIT 5`,
        [ownerId]
      ),
      // Eng ko'p sotilgan 5 ta mahsulot (bu oy)
      db.query(
        `SELECT ii.product_name, SUM(ii.quantity) as total_qty, SUM(ii.total) as total_amount
         FROM invoice_items ii
         JOIN invoices inv ON inv.id=ii.invoice_id
         WHERE inv.owner_id=$1 AND inv.issue_date >= $2 AND inv.status NOT IN ('cancelled','draft')
         GROUP BY ii.product_name ORDER BY total_qty DESC LIMIT 5`,
        [ownerId, monthStart]
      ),
    ]);

    // Oylik grafik (oxirgi 6 oy)
    const monthlySales = await db.query(
      `SELECT TO_CHAR(issue_date,'YYYY-MM') as month,
              COALESCE(SUM(total),0) as revenue,
              COALESCE(SUM(total - (SELECT COALESCE(SUM(ii.buy_price*ii.quantity),0) FROM invoice_items ii WHERE ii.invoice_id=i.id)),0) as profit
       FROM invoices i
       WHERE owner_id=$1 AND status NOT IN ('cancelled','draft')
         AND issue_date >= NOW() - INTERVAL '6 months'
       GROUP BY month ORDER BY month`,
      [ownerId]
    );

    sendSuccess(res, {
      today: { amount: todaySales.rows[0].amount, count: todaySales.rows[0].count },
      month: { amount: monthSales.rows[0].amount, count: monthSales.rows[0].count },
      total_debt: totalDebt.rows[0].total,
      low_stock: lowStock.rows,
      recent_invoices: recentInvoices.rows,
      top_products: topProducts.rows,
      monthly_chart: monthlySales.rows,
    });
  } catch (err) {
    console.error(err);
    sendError(res, 'Server xatosi', 500);
  }
};

// GET /api/reports/sales?date_from=&date_to=&group_by=day|week|month
const getSalesReport = async (req, res) => {
  try {
    const { date_from, date_to, group_by = 'day' } = req.query;
    const ownerId = req.user.id;

    let groupFormat = 'YYYY-MM-DD';
    if (group_by === 'month') groupFormat = 'YYYY-MM';
    if (group_by === 'week') groupFormat = 'IYYY-IW';

    let conditions = [`owner_id=$1`, `status NOT IN ('cancelled','draft')`];
    let params = [ownerId];
    let idx = 2;

    if (date_from) { conditions.push(`issue_date >= $${idx}`); params.push(date_from); idx++; }
    if (date_to) { conditions.push(`issue_date <= $${idx}`); params.push(date_to); idx++; }

    const where = conditions.join(' AND ');

    const [summary, byPeriod, byPaymentMethod, byStatus] = await Promise.all([
      db.query(`SELECT COALESCE(SUM(total),0) as revenue,
                COALESCE(SUM(paid_amount),0) as paid,
                COALESCE(SUM(total-paid_amount),0) as debt,
                COUNT(*) as invoice_count
                FROM invoices WHERE ${where}`, params),
      db.query(
        `SELECT TO_CHAR(issue_date,'${groupFormat}') as period,
                SUM(total) as revenue, COUNT(*) as count
         FROM invoices WHERE ${where} GROUP BY period ORDER BY period`,
        params
      ),
      (() => {
        const pParams = [ownerId];
        let pConds = 'i.owner_id=$1';
        if (date_from) { pConds += ` AND i.issue_date >= $${pParams.length + 1}`; pParams.push(date_from); }
        if (date_to)   { pConds += ` AND i.issue_date <= $${pParams.length + 1}`; pParams.push(date_to); }
        return db.query(
          `SELECT p.payment_method, SUM(p.amount) as amount, COUNT(*) as count
           FROM payments p JOIN invoices i ON i.id=p.invoice_id
           WHERE ${pConds} GROUP BY p.payment_method`,
          pParams
        );
      })(),
      db.query(`SELECT status, COUNT(*) as count, SUM(total) as amount FROM invoices WHERE ${where} GROUP BY status`, params),
    ]);

    sendSuccess(res, {
      summary: summary.rows[0],
      by_period: byPeriod.rows,
      by_payment_method: byPaymentMethod.rows,
      by_status: byStatus.rows,
    });
  } catch (err) {
    console.error(err);
    sendError(res, 'Server xatosi', 500);
  }
};

// GET /api/reports/stock
const getStockReport = async (req, res) => {
  try {
    const ownerId = req.user.id;
    const [products, movements, value] = await Promise.all([
      db.query(
        `SELECT p.*, c.name as category_name,
                (p.quantity * p.buy_price) as stock_value,
                (p.quantity * p.sell_price) as potential_revenue
         FROM products p LEFT JOIN categories c ON c.id=p.category_id
         WHERE p.owner_id=$1 AND p.is_active=true ORDER BY p.name`,
        [ownerId]
      ),
      db.query(
        `SELECT sm.type, SUM(sm.quantity) as total_qty, SUM(sm.quantity*sm.price) as total_amount
         FROM stock_movements sm WHERE sm.owner_id=$1
         AND sm.created_at >= NOW() - INTERVAL '30 days' GROUP BY sm.type`,
        [ownerId]
      ),
      db.query(
        `SELECT COALESCE(SUM(quantity*buy_price),0) as total_buy_value,
                COALESCE(SUM(quantity*sell_price),0) as total_sell_value,
                COUNT(*) as product_count
         FROM products WHERE owner_id=$1 AND is_active=true`,
        [ownerId]
      ),
    ]);

    sendSuccess(res, {
      products: products.rows,
      movements_30d: movements.rows,
      summary: value.rows[0],
    });
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

// GET /api/reports/clients
const getClientsReport = async (req, res) => {
  try {
    const ownerId = req.user.id;
    const [debtors, topClients] = await Promise.all([
      db.query(
        `SELECT c.*, i.invoice_number, i.due_date, (i.total-i.paid_amount) as remaining
         FROM clients c
         JOIN invoices i ON i.client_id=c.id
         WHERE c.owner_id=$1 AND c.debt_amount > 0 AND i.status IN ('partial','overdue')
         ORDER BY c.debt_amount DESC`,
        [ownerId]
      ),
      db.query(
        `SELECT c.id, c.full_name, c.phone, c.total_purchases, c.debt_amount,
                COUNT(i.id) as invoice_count
         FROM clients c LEFT JOIN invoices i ON i.client_id=c.id
         WHERE c.owner_id=$1 GROUP BY c.id ORDER BY c.total_purchases DESC LIMIT 10`,
        [ownerId]
      ),
    ]);

    sendSuccess(res, { debtors: debtors.rows, top_clients: topClients.rows });
  } catch (err) {
    sendError(res, 'Server xatosi', 500);
  }
};

module.exports = { getDashboard, getSalesReport, getStockReport, getClientsReport };
