export function errorHandler(err, req, res, next) {
  console.error('[Mochi Error]', err.message);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error',
  });
}
