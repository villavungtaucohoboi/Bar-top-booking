// Nhập alt/chú thích viết tay cho ảnh quán vào content/data.json, gỡ ảnh sai quán, đưa ảnh toàn cảnh lên đầu.
//
//   node scripts/nhap-alt-anh.mjs [--thu] [--sao-luu <thư mục>] [--go <csv>] [--len-dau <csv>] [--sua <csv>] [--cham <alt.csv> <chấm.csv>]… [--giu <tên quán>]… <alt.csv> [<alt.csv> …]
//
//   alt.csv   cột so, src, alt, chu_thich, co_van_de. co_van_de chỉ là ghi chú; dòng alt trống thì bỏ qua.
//   --go      csv có cột src: bỏ ảnh khỏi images và imageSeo của quán (tệp ảnh vẫn nằm trong kho).
//   --len-dau csv có cột src: đưa ảnh đó lên vị trí 1 trong images và imageSeo.
//   --sua     csv cột src, alt, chu_thich đã qua chấm chéo: ghi đè cả alt mô tả đang có, chạy sau các tệp alt.csv.
//   --cham    tệp alt và tệp chấm của chính nó (cột so, dat), khớp theo so: dòng "khong" thì bỏ qua, trừ khi ảnh đó có trong --sua.
//   --giu     quán để nguyên, không nhận alt mới (dùng nhiều lần được).
//   --sao-luu chép data.json hiện tại vào thư mục này trước khi ghi (bắt buộc khi có thay đổi).
//   --thu     chỉ báo, không ghi.
//
// Khớp theo src. Chỉ sửa alt, title, caption; giữ credit, source và mọi trường khác. Alt cũ đã là mô tả thật thì giữ.
// Chạy lại nhiều lần cho cùng kết quả. Trang có đổi được ghi ngày vào src/seo/alt-doi.json để build đổi lastmod đúng trang đó.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'content/data.json'), DOI = path.join(ROOT, 'src/seo/alt-doi.json');
const opt = { alt: [], giu: [], cham: [] }, argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--thu') opt.thu = true;
  else if (argv[i] === '--giu') opt.giu.push(argv[++i]);
  else if (argv[i] === '--cham') opt.cham.push([argv[++i], argv[++i]]);
  else if (/^--(sao-luu|go|len-dau|sua)$/.test(argv[i])) opt[argv[i].slice(2)] = argv[++i];
  else opt.alt.push(argv[i]);
}
const die = m => { console.error('LỖI: ' + m); process.exit(1); };
const eol = s => s.replace(/\r\n/g, '\n');

function csv(file) {
  const s = eol(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')), rows = [[]];
  let v = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c !== '"') v += c; else if (s[i + 1] === '"') { v += c; i++; } else q = false; }
    else if (c === '"') q = true;
    else if (c === ',') { rows.at(-1).push(v); v = ''; }
    else if (c === '\n') { rows.at(-1).push(v); v = ''; rows.push([]); }
    else v += c;
  }
  if (v || rows.at(-1).length) rows.at(-1).push(v);
  const [head, ...body] = rows.filter(r => r.length > 1);
  return body.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] || '').trim()])));
}

const raw = eol(fs.readFileSync(FILE, 'utf8')), data = JSON.parse(raw);
if (JSON.stringify(data, null, 2) + '\n' !== raw) die('content/data.json không ở định dạng JSON thụt 2 dấu cách, dừng để khỏi đổi cả tệp.');
const ENT = [...data.bars.map(e => [e, 'bar']), ...data.ktv.map(e => [e, 'ktv'])];
const bySrc = new Map();
for (const [e, kind] of ENT) for (const src of e.images || []) { if (bySrc.has(src)) die(`ảnh nằm ở hai quán: ${src}`); bySrc.set(src, { e, kind }); }
for (const g of opt.giu) if (!ENT.some(([e]) => e.name === g)) die(`--giu: không có quán tên "${g}"`);
const touched = new Set(), n = { go: 0, dau: 0, alt: 0, sua: 0, giu: 0, boQua: 0, khongCo: 0, nhuCu: 0, quanGiu: 0 };
const NUM = /ảnh \d+\/\d+/;
const khop = e => (e.imageSeo || []).length === e.images.length && e.imageSeo.every((m, i) => m.src === e.images[i]);
// Sau khi gỡ/đổi thứ tự: chữ đánh số "ảnh 3/7" còn lại phải theo vị trí mới.
const danhSo = e => e.imageSeo.forEach((m, i) => { for (const k of ['alt', 'title', 'caption']) if (m[k]) m[k] = m[k].replace(NUM, `ảnh ${i + 1}/${e.images.length}`); });

if (opt.go) for (const r of csv(opt.go)) {
  const o = bySrc.get(r.src); if (!o) continue;
  if (!khop(o.e)) die(`${o.e.name}: images và imageSeo lệch nhau`);
  const i = o.e.images.indexOf(r.src);
  o.e.images.splice(i, 1); o.e.imageSeo.splice(i, 1); danhSo(o.e);
  bySrc.delete(r.src); touched.add(o.e); n.go++;
}
if (opt['len-dau']) for (const r of csv(opt['len-dau'])) {
  const o = bySrc.get(r.src); if (!o) die(`không thấy ảnh cần đưa lên đầu: ${r.src}`);
  if (!khop(o.e)) die(`${o.e.name}: images và imageSeo lệch nhau`);
  const i = o.e.images.indexOf(r.src); if (!i) continue;
  for (const k of ['images', 'imageSeo']) o.e[k].unshift(...o.e[k].splice(i, 1));
  danhSo(o.e); touched.add(o.e); n.dau++;
}
const daCo = new Map(), daSua = opt.sua ? csv(opt.sua) : [], srcSua = new Set(daSua.map(r => r.src));
const khongDat = new Set(opt.cham.flatMap(([alt, cham]) => {
  const kq = new Map(csv(cham).map(r => [r.so, r.dat]));
  return csv(alt).filter(r => /^kh[oô]ng$/i.test(kq.get(r.so) || '')).map(r => r.src);
}));
const dong = [...opt.alt.flatMap(csv).filter(r => !srcSua.has(r.src)), ...daSua];
for (const r of dong) {
  const sua = srcSua.has(r.src);
  if (!r.alt || (!sua && khongDat.has(r.src))) { n.boQua++; continue; }
  const o = bySrc.get(r.src); if (!o) { n.khongCo++; continue; }
  if (opt.giu.includes(o.e.name)) { n.quanGiu++; continue; }
  if (!r.chu_thich) die(`thiếu chú thích: ${r.src}`);
  if (daCo.has(r.alt)) die(`hai ảnh cùng alt: ${r.src} và ${daCo.get(r.alt)}`);
  if (/minh h[oọ]a/i.test(r.alt + r.chu_thich)) die(`chữ "minh hoạ" sẽ làm ảnh bị coi là ảnh kho: ${r.src}`);
  daCo.set(r.alt, r.src);
  const m = (o.e.imageSeo || []).find(x => x.src === r.src); if (!m) die(`${o.e.name}: ảnh chưa có imageSeo: ${r.src}`);
  // Alt cũ không đánh số, không phải mẫu "không gian quán": người trước đã nhìn ảnh mà viết, giữ.
  if (!sua && m.alt && m.alt !== r.alt && !NUM.test(m.alt) && !/: không gian quán$/i.test(m.alt)) { n.giu++; continue; }
  const moi = { alt: r.alt, title: String(m.title || o.e.name).replace(/\s*\|\s*TopChill\s*$/, '').replace(/\s*[–-]\s*ảnh \d+\/\d+\s*$/, ''),
    caption: (/^ảnh tham khảo/i.test(m.caption || '') ? 'Ảnh tham khảo: ' : '') + r.chu_thich };
  if (Object.keys(moi).every(k => m[k] === moi[k])) { n.nhuCu++; continue; }
  Object.assign(m, moi); touched.add(o.e); n[sua ? 'sua' : 'alt']++;
}

console.log(`Ảnh gỡ: ${n.go}. Ảnh đưa lên đầu: ${n.dau}. Alt đã thay: ${n.alt}. Sửa theo chấm chéo: ${n.sua}. Đã đúng từ trước: ${n.nhuCu}. Giữ alt mô tả cũ: ${n.giu}. Bỏ qua (alt trống hoặc chấm không đạt): ${n.boQua}. Thuộc quán để nguyên: ${n.quanGiu}. Ảnh không có trong data.json: ${n.khongCo}. Quán có đổi: ${touched.size}.`);
const out = JSON.stringify(data, null, 2) + '\n';
if (opt.thu || out === raw) { console.log(out === raw ? 'data.json không đổi.' : 'Chạy thử, không ghi.'); process.exit(0); }
if (!opt['sao-luu']) die('có thay đổi nhưng thiếu --sao-luu <thư mục>, chưa ghi gì.');
const now = new Date(Date.now() + 7 * 36e5).toISOString(), ngay = now.slice(0, 10);
fs.mkdirSync(opt['sao-luu'], { recursive: true });
const bak = path.join(opt['sao-luu'], `data-${now.slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}.json`);
fs.copyFileSync(FILE, bak, fs.constants.COPYFILE_EXCL);
fs.writeFileSync(FILE, out);
// Khoá "bar:<id>", "ktv:<id>" trùng LM_VKEY trong src/build.mjs.
let doi = {}; try { doi = JSON.parse(fs.readFileSync(DOI, 'utf8')); } catch { /* chưa có tệp */ }
for (const [e, kind] of ENT) if (touched.has(e)) doi[`${kind}:${e.id}`] = ngay;
fs.writeFileSync(DOI, '{\n' + Object.keys(doi).sort().map(k => `  ${JSON.stringify(k)}: ${JSON.stringify(doi[k])}`).join(',\n') + '\n}\n');
console.log(`Đã sao lưu ${bak} và ghi content/data.json, src/seo/alt-doi.json.`);
