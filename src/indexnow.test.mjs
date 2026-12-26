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
