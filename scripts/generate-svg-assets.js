import fs from 'fs';
import path from 'path';

const outDir = path.resolve(process.cwd(), 'public/images/products');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

function makeStudioSvg(bg1, bg2, accent, accentSoft, title, sub, artworkSvg) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" width="800" height="600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg1}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
    <radialGradient id="pedestalShadow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#0F172A" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#0F172A" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="800" height="600" fill="url(#bg)"/>
  <ellipse cx="400" cy="396" rx="180" ry="24" fill="url(#pedestalShadow)"/>
  <rect x="170" y="388" width="460" height="14" rx="7" fill="#FFFFFF" fill-opacity="0.75"/>
  <g transform="translate(260, 110)">
    ${artworkSvg(accent, accentSoft)}
  </g>
  <text x="400" y="482" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="600" fill="#1E293B">${title}</text>
  <text x="400" y="514" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="600" fill="#64748B" letter-spacing="2">${sub}</text>
</svg>`;
}

const assets = {
  'default-product.svg': makeStudioSvg(
    '#F1F5F9', '#E2E8F0', '#4F46E5', '#C7D2FE',
    'ShopEase Essential', 'CURATED COLLECTION',
    (a, s) => `
      <polygon points="140,40 245,92 140,144 35,92" fill="${s}" stroke="${a}" stroke-width="4" stroke-linejoin="round"/>
      <polygon points="35,92 140,144 140,256 35,204" fill="#FFFFFF" stroke="${a}" stroke-width="4" stroke-linejoin="round"/>
      <polygon points="245,92 140,144 140,256 245,204" fill="#EEF2FF" stroke="${a}" stroke-width="4" stroke-linejoin="round"/>
      <line x1="90" y1="65" x2="195" y2="117" stroke="${a}" stroke-width="4" stroke-linecap="round"/>
    `
  ),
  'merino-knit.svg': makeStudioSvg(
    '#F8FAFC', '#E2E8F0', '#312E81', '#C7D2FE',
    'Merino Ribbed Crewneck', 'NORDIC LOOM · FASHION',
    (a, s) => `
      <path d="M95,28 Q140,56 185,28 L255,78 L230,132 L202,115 L202,260 L78,260 L78,115 L50,132 L25,78 Z" fill="${s}" stroke="${a}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M104,32 Q140,66 176,32" fill="none" stroke="${a}" stroke-width="6" stroke-linecap="round"/>
      <line x1="84" y1="242" x2="196" y2="242" stroke="${a}" stroke-width="4"/>
      <line x1="110" y1="78" x2="110" y2="232" stroke="${a}" stroke-opacity="0.25" stroke-width="3"/>
      <line x1="140" y1="84" x2="140" y2="232" stroke="${a}" stroke-opacity="0.25" stroke-width="3"/>
      <line x1="170" y1="78" x2="170" y2="232" stroke="${a}" stroke-opacity="0.25" stroke-width="3"/>
    `
  ),
  'chino-trousers.svg': makeStudioSvg(
    '#F1F5F9', '#E2E8F0', '#334155', '#CBD5E1',
    'Pleated Twill Chinos', 'SAVILE &amp; CO · MENSWEAR',
    (a, s) => `
      <path d="M84,26 L196,26 L216,264 L162,264 L140,124 L118,264 L64,264 Z" fill="${s}" stroke="${a}" stroke-width="4" stroke-linejoin="round"/>
      <rect x="84" y="26" width="112" height="22" fill="#FFFFFF" fill-opacity="0.7" stroke="${a}" stroke-width="3"/>
      <circle cx="140" cy="37" r="4" fill="${a}"/>
      <line x1="112" y1="52" x2="108" y2="105" stroke="${a}" stroke-opacity="0.45" stroke-width="3" stroke-linecap="round"/>
      <line x1="168" y1="52" x2="172" y2="105" stroke="${a}" stroke-opacity="0.45" stroke-width="3" stroke-linecap="round"/>
    `
  ),
  'wrap-blouse.svg': makeStudioSvg(
    '#FDF4FF', '#EDE9FE', '#5B21B6', '#DDD6FE',
    'Silk-Modal Wrap Blouse', 'MAISON CLARA · WOMENSWEAR',
    (a, s) => `
      <path d="M98,28 L140,68 L182,28 L246,74 L224,132 L196,114 L196,256 L84,256 L84,114 L56,132 L34,74 Z" fill="${s}" stroke="${a}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M98,28 L186,160 L84,160" fill="none" stroke="${a}" stroke-width="4" stroke-linejoin="round"/>
      <path d="M182,28 L138,88" fill="none" stroke="${a}" stroke-width="4" stroke-linecap="round"/>
      <line x1="84" y1="168" x2="196" y2="168" stroke="${a}" stroke-width="6" stroke-linecap="round"/>
    `
  ),
  'mineral-spf.svg': makeStudioSvg(
    '#EEF2FF', '#E0F2FE', '#4338CA', '#FFFFFF',
    'Mineral Sheer SPF 50', 'VERDANT · BEAUTY',
    (a, s) => `
      <rect x="92" y="76" width="96" height="184" rx="22" fill="${s}" stroke="${a}" stroke-width="4"/>
      <rect x="112" y="34" width="56" height="42" rx="8" fill="#E0E7FF" stroke="${a}" stroke-width="4"/>
      <rect x="104" y="120" width="72" height="92" rx="8" fill="#EEF2FF" stroke="${a}" stroke-opacity="0.35" stroke-width="2"/>
      <text x="140" y="162" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="${a}">SPF 50</text>
      <text x="140" y="186" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" font-weight="600" fill="#64748B">MINERAL</text>
    `
  ),
};

for (const [name, svg] of Object.entries(assets)) {
  fs.writeFileSync(path.join(outDir, name), svg, 'utf8');
}
console.log(`Updated ${Object.keys(assets).length} studio SVG assets.`);
