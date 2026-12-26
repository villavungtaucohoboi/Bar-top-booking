// Phần thuần của IndexNow (không đọc ổ đĩa, không gọi mạng) để kiểm tự động được. Dùng trong src/indexnow.mjs.

/* Ngày theo giờ Việt Nam (UTC+7), dạng YYYY-MM-DD. */
export const ngayVN = (d = new Date()) => new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/* Tiêu đề (H2) của khối "liên quan / điều hướng chéo" trong <section class="sec">, lấy từ HTML dựng thật (src/build.mjs):
   trang quán: "Bar khác ở X", "Quán đang mở ở X" (id quan-gan-do), "Cẩm nang đi bar"; bài viết: "Bar được nhắc trong bài", "Bài viết liên quan";
   trang thành phố/khu vực/loại hình: "Cẩm nang liên quan", "Cẩm nang đi bar", "Bar ở thành phố khác", "Khu vực và loại hình khác ở X",
   "Loại hình khác ở X", "Nhu cầu khác ở X"; trang karaoke: "Karaoke gần đây".
   KHÔNG lọc danh sách quán chính của trang (vd "N bar X nổi bật", "So sánh nhanh…", "Tìm bar X theo loại hình"). */
export const KHOI_LIEN_QUAN = /^\s*(Bar khác ở|Quán đang mở ở|Cẩm nang đi bar|Cẩm nang liên quan|Bar ở thành phố khác|Khu vực và loại hình khác ở|Loại hình khác ở|Nhu cầu khác ở|Karaoke gần đây|Bar được nhắc trong bài|Bài viết liên quan)(\s|$)/;

/* Chuẩn hoá HTML để so "nội dung chính": bỏ mã ?v=, menu, chân trang, khối liên quan, thuộc tính ảnh, khoảng trắng.
   Chỉ dùng cho trang không có chữ ký trong src/seo/lastmod.json (bài viết...). */
export function noiDungChinh(h) {
  return String(h || '')
    .replace(/\?v=[0-9a-z]+/g, '?v=')
    .replace(/<(header|footer|nav)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<section class="sec"[^>]*>(?:(?!<\/section>)[\s\S])*<\/section>/g, s => KHOI_LIEN_QUAN.test((s.match(/<h2[^>]*>([\s\S]*?)<\/h2>/) || [])[1] || '') ? '' : s)
    .replace(/\s(srcset|sizes|loading|decoding|fetchpriority|width|height)="[^"]*"/gi, '')
    .replace(/<link\b[^>]*>/gi, '')
    .replace(/\s+/g, ' ').trim();
}

/* Trang có đổi nội dung chính không? lmA, lmB: nội dung src/seo/lastmod.json ở hai commit; key: "bar/x/" ("" là trang chủ).
   Có chữ ký ở cả hai bên thì so chữ ký; không thì so HTML đã chuẩn hoá. */
export function doiNoiDung(key, lmA, lmB, htmlA, htmlB) {
  const x = lmA && lmA[key], y = lmB && lmB[key];
  if (x && y) return x[1] !== y[1];
  return noiDungChinh(htmlA) !== noiDungChinh(htmlB);
}

/* Giới hạn mỗi URL 1 lần/ngày theo giờ VN.
   state = { sent: { url: 'YYYY-MM-DD' }, pending: [url] }; cands = URL cần báo lần này. Trả { gui, giu } và không sửa state.
   URL đã gửi hôm nay mà đổi tiếp → vào `giu` (để dành, không mất). URL để dành từ trước cũng được xét lại. */
export function chonUrl(cands, state, homNay) {
  const sent = (state && state.sent) || {}, pend = (state && state.pending) || [];
  const tat = [...new Set([...pend, ...cands])];
  const gui = [], giu = [];
  for (const u of tat) (sent[u] === homNay ? giu : gui).push(u);
  return { gui, giu };
}

/* Ghi kết quả: chỉ URL của lô trả 200/202 mới được ghi "đã gửi". Mọi URL còn lại (lô lỗi, hoặc để dành) nằm trong pending. */
export function ghiKetQua(state, tatCa, loOk, homNay) {
  const sent = { ...((state && state.sent) || {}) };
  for (const u of loOk) sent[u] = homNay;
  const ok = new Set(loOk);
  // dọn ngày cũ: chỉ cần nhớ hôm nay
  for (const u of Object.keys(sent)) if (sent[u] !== homNay) delete sent[u];
  return { sent, pending: tatCa.filter(u => !ok.has(u)) };
}
