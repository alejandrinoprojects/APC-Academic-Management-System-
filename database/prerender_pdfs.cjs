const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const BASE_URL = 'http://127.0.0.1:8080';
const CACHE_DIR = path.join(__dirname, 'pdf_cache');

async function main() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });

  const resp = await fetch(`${BASE_URL}/api/registrar.php`);
  if (!resp.ok) {
    throw new Error(`Failed to fetch registrar docs: HTTP ${resp.status}`);
  }
  const payload = await resp.json();
  if (!payload || !payload.ok || !payload.data || !payload.data.registrarDocs) {
    throw new Error('Unexpected payload from /api/registrar.php');
  }
  const docs = payload.data.registrarDocs;

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    for (let i = 1; i <= 7; i++) {
      const docHtml = docs[String(i)] || '';
      if (!docHtml.trim()) {
        throw new Error(`Sheet ${i} doc_html is empty`);
      }

      const isLandscape = i === 1;
      await page.setViewportSize(
        isLandscape ? { width: 1120, height: 900 } : { width: 880, height: 1100 }
      );

      const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <base href="${BASE_URL}/" />
  <link rel="stylesheet" href="css/tailwind.min.css" />
  <link rel="stylesheet" href="css/apc_styles.css" />
  <style>
    @page { size: letter ${isLandscape ? 'landscape' : 'portrait'}; margin: 0.2in 0.25in; }
    html, body { background: #ffffff !important; margin: 0 !important; padding: 0 !important; }
    .reg-doc-page { width: auto !important; max-width: none !important; min-height: 0 !important; padding: 0 !important; margin: 0 !important; box-shadow: none !important; }
  </style>
</head>
<body class="bg-white text-slate-900 m-0 p-0">
  <div id="regDocView_${i}" class="reg-doc-page ${isLandscape ? 'reg-doc-letter-landscape' : 'reg-doc-letter-portrait'} bg-white w-full text-slate-900 font-sans mx-auto print-page-wrapper" style="padding: 0 !important;">
    ${docHtml}
  </div>
</body>
</html>`;

      const t0 = Date.now();
      await page.setContent(html, { waitUntil: 'networkidle' });
      await page.emulateMedia({ media: 'screen' });
      await page.evaluate(async () => {
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
        const imgs = Array.from(document.querySelectorAll('img'));
        await Promise.all(
          imgs.map((img) =>
            img.complete
              ? Promise.resolve()
              : new Promise((resolve) => {
                  img.addEventListener('load', resolve, { once: true });
                  img.addEventListener('error', resolve, { once: true });
                })
          )
        );
      });

      const scrollWidth = await page.evaluate((idx) => {
        const el = document.getElementById(`regDocView_${idx}`);
        return el ? el.scrollWidth : 0;
      }, i);

      const printablePx = isLandscape ? 1008 : 768; // (11 - 0.5)*96 = 1008, (8.5 - 0.5)*96 = 768
      const rawScale = printablePx / Math.max(printablePx, scrollWidth || printablePx);
      const scale = Math.max(0.55, Math.min(1, Number(rawScale.toFixed(4))));

      const outPath = path.join(CACHE_DIR, `sheet_${i}.pdf`);
      await page.pdf({
        path: outPath,
        format: 'Letter',
        landscape: isLandscape,
        printBackground: true,
        scale,
        margin: { top: '0.2in', right: '0.25in', bottom: '0.2in', left: '0.25in' },
      });

      const stat = fs.statSync(outPath);
      const head = fs.readFileSync(outPath, { encoding: 'utf8', flag: 'r' }).slice(0, 5);
      if (head !== '%PDF-') {
        throw new Error(`Sheet ${i} output is not a valid PDF (header: ${JSON.stringify(head)})`);
      }
      const elapsed = Date.now() - t0;
      console.log(`Sheet ${i}: ${stat.size} bytes, scale=${scale} (scrollWidth=${scrollWidth}), ${elapsed}ms -> ${outPath}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
