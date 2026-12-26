/* Phép thử IndexNow (npm test): lọc nội dung chính, giới hạn 1 lần/ngày, để dành, lỗi không ghi "đã gửi". */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ngayVN, noiDungChinh, doiNoiDung, chonUrl, ghiKetQua } from './indexnow-lib.mjs';

const trang = (menu, nd, ft = 'chân') => `<html><head><link rel="stylesheet" href="/a.css?v=abc"></head><body><header><nav>${menu}</nav></header><main><p>${nd}</p><img src="a.webp" srcset="a-400.webp 400w" sizes="50vw"></main><footer>${ft}</footer></body></html>`;

test('chỉ đổi menu hoặc chân trang: không đổi nội dung chính (0 URL)', () => {
  assert.equal(doiNoiDung('x/', null, null, trang('A', 'nd'), trang('B', 'nd', 'chân khác')), false);
});
test('đổi nội dung: đổi (1 URL)', () => {
  assert.equal(doiNoiDung('x/', null, null, trang('A', 'nd'), trang('A', 'nd mới')), true);
});
test('chỉ đổi thuộc tính ảnh và mã ?v=: không đổi', () => {
  const a = trang('A', 'nd'), b = a.replace('a-400.webp 400w', 'a-800.webp 800w').replace('50vw', '66vw').replace('?v=abc', '?v=xyz');
  assert.equal(doiNoiDung('x/', null, null, a, b), false);
});
test('có chữ ký lastmod: so chữ ký, không so HTML', () => {
  const A = { 'x/': ['2026-12-01', 'aaa'] }, B = { 'x/': ['2026-12-02', 'bbb'] };
  assert.equal(doiNoiDung('x/', A, B, 'p', 'p'), true);
  assert.equal(doiNoiDung('x/', A, { 'x/': ['2026-12-02', 'aaa'] }, 'p', 'q'), false);
});
test('đổi hai lần một ngày: gửi 1, hôm sau gửi phần để dành', () => {
  let st = { sent: {}, pending: [] };
  let r = chonUrl(['u1'], st, '2026-12-26'); assert.deepEqual(r, { gui: ['u1'], giu: [] });
  st = ghiKetQua(st, [...r.gui, ...r.giu], r.gui, '2026-12-26');
  r = chonUrl(['u1'], st, '2026-12-26'); assert.deepEqual(r, { gui: [], giu: ['u1'] });   // đổi tiếp trong ngày
  st = ghiKetQua(st, r.giu, [], '2026-12-26'); assert.deepEqual(st.pending, ['u1']);
  r = chonUrl([], st, '2026-12-27'); assert.deepEqual(r, { gui: ['u1'], giu: [] });        // hôm sau gửi phần để dành
});
test('lượt gửi lỗi: không ghi đã gửi, URL còn trong pending', () => {
  const st = ghiKetQua({ sent: {}, pending: [] }, ['u1', 'u2'], ['u1'], '2026-12-26');
  assert.deepEqual(st.sent, { u1: '2026-12-26' }); assert.deepEqual(st.pending, ['u2']);
  assert.deepEqual(chonUrl([], st, '2026-12-26').gui, ['u2']);   // lần chạy sau (cùng ngày) thử lại u2
});
test('mất cache: chạy như mới, không lỗi', () => {
  assert.deepEqual(chonUrl(['u1'], null, '2026-12-26'), { gui: ['u1'], giu: [] });
});
test('ngày theo giờ Việt Nam', () => {
  assert.equal(ngayVN(new Date('2026-12-26T17:30:00Z')), '2026-12-27');
  assert.equal(ngayVN(new Date('2026-12-26T16:30:00Z')), '2026-12-26');
});

/* ---- Khối liên quan: đoạn HTML lấy từ bản dựng thật (src/build.mjs), rút gọn nội dung thẻ, giữ nguyên thẻ và tiêu đề ---- */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const card = t => `<div class="cards"><a class="card" href="/x/"><div class="card-b"><h3>${t}</h3></div></a></div>`;
const sec = (h2, t, attr = '') => `<section class="sec"${attr}><div class="wrap"><h2>${h2}</h2>${card(t)}</div></section>`;
const page = (...s) => `<html><body><header>menu</header><main>${s.join('')}</main><footer>f</footer></body></html>`;
// trang quán (bar/1900-le-theatre): phần chính + 3 khối liên quan
const GT = '<section class="sec"><div class="wrap grid2"> <div> <h2>Giới thiệu 1900 Le Théâtre</h2> <div class="prose"><p>Club lớn ở Hoàn Kiếm.</p></div> </div></div></section>';
// trang thành phố (bar-ha-noi): danh sách quán chính + khối điều hướng
const DS = '<section class="sec"><div class="wrap"><h2>12 bar Hà Nội nổi bật</h2><div class="cards"><a class="card" href="/bar/a/"><h3>Quán A</h3></a></div></div></section>';
const LK = '<section class="sec"><div class="wrap"><h2>Tìm bar Hà Nội theo loại hình</h2><div class="citylinks"><a href="/club-ha-noi/">Club Hà Nội <small>30</small></a></div></div></section>';
const doi = (a, b) => doiNoiDung('x/', null, null, a, b);

test('trang quán: đổi "Bar khác ở", "Cẩm nang đi bar", "Quán đang mở ở" không phải đổi nội dung', () => {
  const mk = (n) => page(GT, sec('Cẩm nang đi bar', 'Bài ' + n), sec('Bar khác ở Hà Nội', 'Quán ' + n), sec('Quán đang mở ở Bãi Cháy, Hạ Long', 'Q ' + n, ' id="quan-gan-do"'));
  assert.equal(doi(mk(1), mk(2)), false);
  assert.equal(doi(mk(1), mk(1).replace('Club lớn', 'Club rất lớn')), true);   // đổi phần giới thiệu: tính
});
test('trang thành phố/loại hình: lọc khối chéo, không lọc danh sách quán chính', () => {
  const mk = (n, ds = DS) => page(ds, LK, sec('Cẩm nang liên quan', 'B' + n), sec('Bar ở thành phố khác', 'C' + n),
    sec('Khu vực và loại hình khác ở Hà Nội', 'K' + n), sec('Loại hình khác ở Hà Nội', 'L' + n), sec('Nhu cầu khác ở Hà Nội', 'N' + n));
  assert.equal(doi(mk(1), mk(2)), false);
  assert.equal(doi(mk(1), mk(1, DS.replace('Quán A', 'Quán B'))), true);        // danh sách quán chính đổi: tính
  assert.equal(doi(mk(1), mk(1).replace('Club Hà Nội <small>30', 'Club Hà Nội <small>31')), true);   // "Tìm bar … theo loại hình" không bị lọc
});
test('bài viết: đổi "Bar được nhắc trong bài" và "Bài viết liên quan" không tính, đổi thân bài thì tính', () => {
  const mk = (n, than = 'Thân bài') => page(`<article><h1>Tiêu đề</h1><p>${than}</p></article>`, sec('Bar được nhắc trong bài', 'Q' + n), sec('Bài viết liên quan', 'B' + n));
  assert.equal(doi(mk(1), mk(2)), false);
  assert.equal(doi(mk(1), mk(1, 'Thân bài đã sửa')), true);
});
test('trang karaoke: khối "Karaoke gần đây" không tính', () => {
  const mk = n => page('<section class="sec"><div class="wrap"><h2>Giới thiệu K</h2><p>nd</p></div></section>', sec('Karaoke gần đây', 'K' + n));
  assert.equal(doi(mk(1), mk(2)), false);
});

/* ---- URL để dành từ hôm qua, hôm nay 0 trang đổi: phải gửi đúng URL đó (chạy script thật, chế độ --thu, không gửi gì) ---- */
test('script: để dành từ hôm qua + 0 trang đổi → vẫn gửi URL để dành', { skip: spawnSync('git', ['rev-parse', 'HEAD']).status !== 0 }, () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'indexnow-')), f = path.join(dir, 'state.json');
  const url = 'https://topchill.vn/bar/de-danh/';
  fs.writeFileSync(f, JSON.stringify({ sent: { [url]: '2000-01-01' }, pending: [url] }));
  try {
    const r = spawnSync(process.execPath, ['src/indexnow.mjs', '--git', 'HEAD', 'HEAD', '--thu'], { cwd: root, encoding: 'utf8', env: { ...process.env, INDEXNOW_STATE: f } });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /còn 0 trang đổi nội dung/);
    assert.ok(r.stdout.split('\n').includes(url), r.stdout);
    assert.match(r.stdout, /1 URL sẽ gửi, 0 để dành/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
