# Portal BI – BPO CENTER

Portal en Node.js/Express que:
- Valida credenciales contra Google Sheets.
- Lista empresas y tableros por usuario.
- Abre tableros públicos y con AAD (Power BI) en pestaña nueva, fullscreen.
- Registra eventos en Google Sheets.
- Seguridad: token AAD vía fetch protegido, sin HTML/storage, no-store.

## Requisitos
- Node.js >= 18
- Service Account de Google con acceso al Sheet
- Credenciales AAD (ROPC) para Power BI

## Setup
1) npm install
2) Crear .env con tus claves (ver .env.example)
3) Colocar shared/credentials.json
4) npm start  → http://localhost:3000
