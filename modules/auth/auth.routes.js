const express = require('express');
const router = express.Router();
const { showLogin, doLogin, logout } = require('./auth.controller');

router.get('/login', showLogin);
router.post('/login', doLogin);
router.get('/logout', logout);

module.exports = router;
