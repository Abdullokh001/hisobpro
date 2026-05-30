const errorHandler = (err, req, res, next) => {
  console.error('❌ Xato:', err.stack);

  if (err.code === '23505') {
    return res.status(400).json({ success: false, message: 'Bu ma\'lumot allaqachon mavjud' });
  }
  if (err.code === '23503') {
    return res.status(400).json({ success: false, message: 'Bog\'liq ma\'lumot topilmadi' });
  }

  res.status(err.statusCode || 500).json({
    success: false,
    message: err.message || 'Server xatosi',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
};

module.exports = errorHandler;
