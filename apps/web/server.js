/** Production server: Next.js, with the forwarded client address made trustworthy. */
process.env.NODE_ENV = 'production';
const { createServer } = require('node:http');
const next = require('next');
const { clientAddress } = require('./client-address');

const port = Number(process.env.WEB_PORT || 3000);
const hops = Number(process.env.EDGE_PROXY_HOPS || 0);
const app = next({ dev: false, dir: __dirname });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  createServer((req, res) => {
    // Replace, never append: the API trusts exactly this one value.
    req.headers['x-forwarded-for'] = clientAddress(req.headers['x-forwarded-for'], req.socket.remoteAddress, hops);
    void handle(req, res);
  }).listen(port, () => console.log(`Web listening on ${port}`));
});
