const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function decodeRgbaPng(file) {
  const data = fs.readFileSync(path.join(root, file));
  assert.equal(data.toString('hex', 0, 8), '89504e470d0a1a0a');
  let width, height, bitDepth, colorType, interlace;
  const chunks = [];
  for (let offset = 8; offset < data.length;) {
    const length = data.readUInt32BE(offset);
    const type = data.toString('ascii', offset + 4, offset + 8);
    const body = data.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      bitDepth = body[8];
      colorType = body[9];
      interlace = body[12];
    } else if (type === 'IDAT') chunks.push(body);
    offset += 12 + length;
    if (type === 'IEND') break;
  }
  assert.equal(bitDepth, 8);
  assert.equal(colorType, 6, 'PNG deve ser RGBA com canal alpha');
  assert.equal(interlace, 0);
  const bpp = 4;
  const stride = width * bpp;
  const packed = zlib.inflateSync(Buffer.concat(chunks));
  const pixels = Buffer.alloc(height * stride);
  let inOffset = 0;
  for (let y = 0; y < height; y++) {
    const filter = packed[inOffset++];
    const rowOffset = y * stride;
    for (let i = 0; i < stride; i++) {
      const raw = packed[inOffset++];
      const left = i >= bpp ? pixels[rowOffset + i - bpp] : 0;
      const up = y > 0 ? pixels[rowOffset - stride + i] : 0;
      const upLeft = y > 0 && i >= bpp ? pixels[rowOffset - stride + i - bpp] : 0;
      let predictor = 0;
      if (filter === 1) predictor = left;
      else if (filter === 2) predictor = up;
      else if (filter === 3) predictor = Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upLeft;
        const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upLeft);
        predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
      } else assert.equal(filter, 0, 'filtro PNG suportado');
      pixels[rowOffset + i] = (raw + predictor) & 0xff;
    }
  }
  const pixel = (x, y) => {
    const i = y * stride + x * bpp;
    return [...pixels.subarray(i, i + bpp)];
  };
  return { width, height, pixel, pixels };
}

test('PNG complementar tem alpha real e remove o azul fora e dentro do medalhão', () => {
  const image = decodeRgbaPng('www/assets/icons/assistant-angel-gold.png');
  assert.deepEqual([image.width, image.height], [1024, 1024]);
  assert.equal(image.pixel(0, 0)[3], 0);
  assert.equal(image.pixel(512, 150)[3], 0);
  assert.equal(image.pixel(512, 512)[3], 255);
  const transparent = image.pixels.reduce((n, value, index) => n + (index % 4 === 3 && value === 0 ? 1 : 0), 0);
  assert.ok(transparent > 500000, `esperava ampla área transparente; obtido ${transparent}`);
});

test('arte dourada permanece nítida e sem pixels azuis dominantes', () => {
  const image = decodeRgbaPng('www/assets/icons/assistant-angel-gold.png');
  assert.deepEqual(image.pixel(512, 512), [223, 158, 56, 255]);
  let blueDominant = 0;
  for (let i = 0; i < image.pixels.length; i += 4) {
    const [r, g, b, a] = image.pixels.subarray(i, i + 4);
    if (a > 0 && b > r + 12 && b > g + 8) blueDominant++;
  }
  assert.equal(blueDominant, 0);
});

test('avatar da conversa troca para o PNG dourado apenas pelo seletor do tema claro', () => {
  const assistant = read('www/js/features/assistant/assistant.js');
  const icons = read('www/js/components/icons.js');
  const css = read('www/css/components.css');
  assert.match(assistant, /class="assistant-message-avatar" aria-hidden="true">\$\{icons\.angel\}/);
  assert.match(icons, /angel:\s*'<img src="assets\/icons\/assistant-angel\.jpg" alt="" class="assistant-angel-image">'/);
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-message-avatar \.assistant-angel-image\s*\{[^}]*content:\s*url\("\.\.\/assets\/icons\/assistant-angel-gold\.png"\)/s);
});

test('card do perfil troca para o PNG dourado apenas no tema claro e mantém o tamanho', () => {
  const profile = read('www/js/features/profile/profile.js');
  const css = read('www/css/components.css');
  assert.match(profile, /id="perfilUsoAssistente"[\s\S]*?\$\{icons\.angel\}/);
  assert.match(css, /\[data-theme="light"\] #perfilUsoAssistente \.streak-flame \.assistant-angel-image\s*\{[^}]*content:\s*url\("\.\.\/assets\/icons\/assistant-angel-gold\.png"\)/s);
  assert.match(css, /#perfilUsoAssistente \.streak-flame \.assistant-angel-image\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px/s);
});

test('tema claro usa contêiner transparente sem filtro, e o tema escuro conserva a imagem original', () => {
  const css = read('www/css/components.css');
  const theme = read('www/js/state/theme.js');
  assert.match(css, /\[data-theme="light"\] \.assistant-page \.assistant-message-avatar\s*\{[^}]*background:\s*transparent;[^}]*border:\s*0;[^}]*box-shadow:\s*none/s);
  assert.match(css, /\[data-theme="light"\] #perfilUsoAssistente \.streak-flame\s*\{[^}]*background:\s*transparent;[^}]*border:\s*0;[^}]*box-shadow:\s*none/s);
  assert.doesNotMatch(css, /\[data-theme="light"\][^{}]*assistant-angel-image\s*\{[^}]*filter:/s);
  assert.doesNotMatch(css, /\[data-theme="dark"\][^{}]*(assistant-message-avatar|perfilUsoAssistente)/);
  assert.match(theme, /setAttribute\('data-theme', theme === 'light' \? 'light' : ''\)/);
});
