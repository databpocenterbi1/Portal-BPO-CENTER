const express = require('express');
const router = express.Router();
const requireAuth = require('../auth/requireAuth');   // ← añade esto
const { showHome } = require('./home.controller');

// protege la vista principal de Home
router.get('/', requireAuth, showHome);

module.exports = router;
