// modules/herramientas/herramientas.routes.js
const express = require('express');
const router = express.Router();
const { showHerramientas } = require('./herramientas.controller');

router.get('/', showHerramientas);

module.exports = router;
