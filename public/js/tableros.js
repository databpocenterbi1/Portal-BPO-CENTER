function abrirTablero(iframeHtml, nombre) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(iframeHtml, 'text/html');
  const iframe = doc.querySelector('iframe');
  if (iframe) {
    iframe.setAttribute('width', '100%');
    iframe.setAttribute('height', '100%');
  }

  const win = window.open();
  win.document.open();
  win.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>${nombre}</title>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <style>
          html, body {
            margin: 0;
            padding: 0;
            width: 100vw;
            height: 100vh;
            background-color: #080710;
            display: flex;
            justify-content: center;
            align-items: center;
          }
          iframe {
            width: 100%;
            height: 100%;
            border: none;
          }
        </style>
        <link rel="icon" href="/images/logo-bpo.png" type="image/png" />
      </head>
      <body>
        ${doc.body.innerHTML}
      </body>
    </html>
  `);
  win.document.close();
}
