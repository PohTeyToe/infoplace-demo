// node tools/set-address.js https://example.org/draw-day/  ->  link previews need the picture's full address.
const fs = require('fs'), path = require('path'), file = path.join(__dirname, '../index.html');
const base = new URL(process.argv[2]).href.replace(/\/?$/, '/');
let html = fs.readFileSync(file, 'utf8').replace(/(property="og:image" content=")[^"]*"/, '$1' + base + 'preview.png"').replace(/\n<meta property="og:url"[^>]*>/, '');
html = html.replace(/(\n<meta property="og:image" )/, '\n<meta property="og:url" content="' + base + '">$1');
fs.writeFileSync(file, html); console.log('Preview address set to ' + base + 'preview.png');
