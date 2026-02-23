const express = require('express');
const router = express.Router();
const requireAuth = require('../auth/requireAuth');
const { showTableros, getIframeActualizado, mostrarVisorSeguro, visorEmbedHTML, getAadTokenApi } = require('./tableros.controller');

router.get('/',               requireAuth, showTableros);
router.get('/iframe',         requireAuth, getIframeActualizado);
router.get('/visor',          requireAuth, mostrarVisorSeguro);
router.get('/html-seguro',    requireAuth, visorEmbedHTML);
router.get('/api/aad/token',  requireAuth, getAadTokenApi);

module.exports = router;
