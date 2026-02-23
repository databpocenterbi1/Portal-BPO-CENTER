// app.js
const express = require('express');
const session = require('express-session');
const path = require('path');
const helmet = require('helmet');

const app = express();

// Helmet "suave" (no rompe iframes ni imágenes externas)
app.use(helmet({
  contentSecurityPolicy: false,       // no imponemos CSP (Power BI/iframes)
  crossOriginEmbedderPolicy: false,   // evitar exigir CORP/CORS en recursos incrustados
  crossOriginOpenerPolicy: false,     // evitar aislamientos que bloqueen ventanas/pestañas
  crossOriginResourcePolicy: { policy: 'cross-origin' }, // permitir imágenes externas
  referrerPolicy: { policy: 'no-referrer' },
}));

// Configuración
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'claveSuperSecreta',
  resave: false,
  saveUninitialized: false,   // ← importante
}));

app.use(express.static(path.join(__dirname, 'public')));

// No almacenar en cache si el usuario está logueado (evita “ver” Home al refrescar)
app.use((req, res, next) => {
  if (req.session && req.session.user) {
    res.set('Cache-Control', 'no-store');
    res.set('Pragma', 'no-cache');
  }
  next();
});


// View engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// menu inicial
const homeRoutes = require('./modules/home/home.routes');
app.use('/home', homeRoutes);

// Rutas
const authRoutes = require('./modules/auth/auth.routes');
app.use('/auth', authRoutes);

const tablerosRoutes = require('./modules/tableros/tableros.routes');
app.use('/tableros', tablerosRoutes);

const herramientasRoutes = require('./modules/herramientas/herramientas.routes');
app.use('/herramientas', herramientasRoutes);

// Ruta por defecto
app.get('/', (req, res) => res.redirect('/auth/login'));

module.exports = app;
