function showHome(req, res) {
  const user = req.session.user;

  // Por compatibilidad con layout.ejs
  const empresas = user?.empresas || [];
  const empresaSeleccionada = null;

    res.render('layout', {
      titulo: 'Inicio',
      modulo: 'home',
      user: req.session.user || {}, // <- esto garantiza que user siempre exista
      empresas,
      empresaSeleccionada
    });

}

module.exports = { showHome };
