// Báo cho Bing, Yandex và các công cụ dùng IndexNow biết trang nào mới hoặc vừa đổi.
// Dùng: node src/indexnow.mjs all            → gửi toàn bộ trang trong sitemap
//       node src/indexnow.mjs --git A B      → gửi mọi trang đổi nội dung giữa 2 commit (CI dùng HEAD~1 HEAD)
//       node src/indexnow.mjs file1 ...      → gửi các file html đã đổi (đường dẫn trong repo)
//       thêm --thu                           → chỉ in danh sách URL, không gửi
// Không cắt bớt: gửi đủ mọi URL, chia lô tối đa 10.000 URL mỗi lần (giới hạn của IndexNow).
// Từ 27/12/2026: --git chỉ báo trang đổi NỘI DUNG CHÍNH (so chữ ký trong src/seo/lastmod.json, trang không có chữ ký thì so HTML đã bỏ menu,
// chân trang, khối liên quan, thuộc tính ảnh). Mỗi URL tối đa 1 lần/ngày theo giờ VN; URL đổi tiếp trong ngày được để dành sang ngày sau.
// Trạng thái "đã gửi" ở tệp INDEXNOW_STATE (mặc định .indexnow-state/state.json, workflow lưu bằng cache của GitHub Actions, không commit).
// Mất tệp này thì chạy như chưa gửi gì: vẫn an toàn, chỉ có thể gửi lặp một lần.
// (cũ) --git bỏ qua trang chỉ đổi mã ?v= (build nào cũng đổi mã này ở mọi trang) và trang noindex cả trước lẫn sau khi đổi.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ngayVN, doiNoiDung, chonUrl, ghiKetQua } from './indexnow-lib.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/config.json'), 'utf8'));
const SITE = CFG.siteUrl.replace(/\/$/, '');
const LO = 10000;
const keyFile = fs.readdirSync(path.join(ROOT, 'public')).find(f => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) { console.log('Chưa có file khoá IndexNow, bỏ qua.'); process.exit(0); }
const key = keyFile.replace('.txt', '');
const THU = process.argv.includes('--thu');
const args = process.argv.slice(2).filter(a => a !== '--thu');
// File html không phải trang web: trang 404, khu quản trị/viết bài, file nguồn.
const BO = /^(404\.html|quan-ly|viet-bai|mau-bia|huy-hieu\/x|src\/|content\/|scripts\/|public\/|node_modules\/|\.github\/)/;
const toUrl = f => `${SITE}/${f.replace(/^\.\//, '').replace(/index\.html$/, '')}`;
const NOINDEX = /<meta name="robots" content="[^"]*noindex/i;

function git(...a) {
  const r = spawnSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`git ${a.join(' ')}: ${r.stderr}`);
  return r.stdout;
}
// Đọc nhiều file ở các commit trong một lần gọi git.
function readBlobs(specs) {
  const r = spawnSync('git', ['cat-file', '--batch'], { cwd: ROOT, input: specs.join('\n') + '\n', maxBuffer: 1 << 30 });
  const buf = r.stdout, out = [];
  let i = 0;
  for (let k = 0; k < specs.length; k++) {
    const nl = buf.indexOf(10, i), head = buf.toString('utf8', i, nl).split(' ');
    if (head[1] === 'missing') { out.push(null); i = nl + 1; continue; }
    const n = +head[2];
    out.push(buf.toString('utf8', nl + 1, nl + 1 + n));
    i = nl + 1 + n + 1;
  }
  return out;
}

let urls = [];
if (args[0] === 'all') {
  // sitemap.xml là mục lục; địa chỉ trang nằm trong các tệp sitemap-*.xml
  const sm = fs.readdirSync(ROOT).filter(f => /^sitemap-[a-z-]+\.xml$/.test(f)).map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  urls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
} else if (args[0] === '--git') {
  const [a, b] = [args[1] || 'HEAD~1', args[2] || 'HEAD'];
  const files = git('-c', 'core.quotepath=off', 'diff', '--name-status', '--no-renames', a, b, '--', '*.html')
    .split('\n').filter(Boolean).map(l => l.split('\t')).filter(([, f]) => !BO.test(f));
  const sua = files.filter(([s]) => s === 'M').map(([, f]) => f);
  const cu = readBlobs(sua.map(f => `${a}:${f}`)), moi = readBlobs(sua.map(f => `${b}:${f}`));
  const lm = c => { try { return JSON.parse(git('show', `${c}:src/seo/lastmod.json`)); } catch { return null; } };
  const lmA = lm(a), lmB = lm(b);
  let chiMa = 0, noindex = 0;
  const doi = new Map(sua.map((f, k) => [f, [cu[k], moi[k]]]));
  for (const [s, f] of files) {
    if (s === 'M') {
      const [x, y] = doi.get(f);
      if (!doiNoiDung(f.replace(/index\.html$/, ''), lmA, lmB, x, y)) { chiMa++; continue; }
      if (NOINDEX.test(x) && NOINDEX.test(y)) { noindex++; continue; }
    } else if (s === 'A' && NOINDEX.test(readBlobs([`${b}:${f}`])[0] || '')) { noindex++; continue; }
    urls.push(toUrl(f));   // trang xoá (D) vẫn gửi để công cụ tìm kiếm biết trang đã bỏ
  }
  console.log(`IndexNow ${a}..${b}: ${files.length} file html đổi, ${chiMa} không đổi nội dung chính, ${noindex} trang noindex, còn ${urls.length} trang đổi nội dung.`);
} else {
  for (const f of args) {
    if (!/\.html$/.test(f) || BO.test(f.replace(/^\.\//, ''))) continue;
    urls.push(toUrl(f));
  }
}
urls = [...new Set(urls)].filter(u => !/\/(quan-ly|viet-bai|mau-bia)\//.test(u));
// Không thoát sớm khi urls rỗng: URL để dành từ ngày trước (state.pending) vẫn phải được xét và gửi.

// Giới hạn 1 lần/ngày/URL + để dành. State đọc ở đây; --thu không ghi gì.
const STATE_FILE = process.env.INDEXNOW_STATE || path.join(ROOT, '.indexnow-state/state.json');
let state = { sent: {}, pending: [] };
try { state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { /* chưa có hoặc mất cache: chạy như mới */ }
const homNay = ngayVN();
const { gui, giu } = chonUrl(urls, state, homNay);
if (THU) { console.log(gui.join('\n')); console.log(`(--thu) ${gui.length} URL sẽ gửi, ${giu.length} để dành sang ngày sau, chưa gửi.`); process.exit(0); }
if (!gui.length && !giu.length) { console.log('Không có URL cần gửi.'); process.exit(0); }
if (!gui.length) { console.log(`IndexNow: ${giu.length} URL đã gửi hôm nay, để dành sang ngày sau.`);
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true }); fs.writeFileSync(STATE_FILE, JSON.stringify(ghiKetQua(state, giu, [], homNay))); process.exit(0); }
urls = gui;

const host = new URL(SITE).host;
let loi = 0; const daGui = [];
for (let i = 0; i < urls.length; i += LO) {
  const lo = urls.slice(i, i + LO);
  let st = 0;
  for (let lan = 0; lan < 3; lan++) {
    if (lan) await new Promise(r => setTimeout(r, 30000 * lan));
    try {
      const r = await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host, key, keyLocation: `${SITE}/${keyFile}`, urlList: lo }),
      });
      st = r.status;
    } catch (e) { st = 0; console.log(`IndexNow: lỗi mạng ${e.message}`); }
    if (st !== 429 && st < 500 && st !== 0) break;
  }
  console.log(`IndexNow: lô ${i / LO + 1}: gửi ${lo.length} URL → HTTP ${st}`);
  if (st !== 200 && st !== 202) loi++; else daGui.push(...lo);
}
fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
fs.writeFileSync(STATE_FILE, JSON.stringify(ghiKetQua(state, [...urls, ...giu], daGui, homNay)));
console.log(`IndexNow: để dành ${giu.length} URL đã gửi hôm nay.`);
console.log(`IndexNow: tổng ${urls.length} URL, ${loi ? loi + ' lô lỗi' : 'không lô nào lỗi'}.`);
process.exit(loi ? 1 : 0);
