// Render the developer-guide diagrams: node scripts/docs/diagrams/render.js  → documentation/img/<name>.png
const path = require('path');
const { chromium } = require('playwright');
const HERE = __dirname; const IMG = path.resolve(HERE, '../../../documentation/img');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1228, height: 800 }, deviceScaleFactor: 2 })).newPage();
  for (const n of ['architecture', 'data_flow']) {
    await p.goto('file://' + path.join(HERE, n + '.html'));
    await (await p.$('.wrap')).screenshot({ path: path.join(IMG, n + '.png') });
  }
  await b.close();
})();
