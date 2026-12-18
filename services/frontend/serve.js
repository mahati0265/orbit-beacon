const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, fs.existsSync(path.join(__dirname, 'dist')) ? 'dist' : 'src');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

http
  .createServer((req, res) => {
    const reqPath = req.url === '/' ? 'index.html' : req.url.split('?')[0].replace(/^\/+/, '');
    const file = path.resolve(root, reqPath);

    if (!file.startsWith(root + path.sep) && file !== root) {
      res.writeHead(403);
      return res.end('forbidden');
    }

    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        return res.end('not found');
      }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'text/plain' });
      res.end(data);
    });
  })
  .listen(8080, () => console.log('frontend on http://localhost:8080'));