// Mock API theo bản nháp hợp đồng (spec mục 6), viết bằng MSW handlers.
// Dùng ở 2 nơi (xem mocks/server-fetch.js):
//   - Server component gọi thẳng qua getResponse() (không cần mạng).
//   - Trình duyệt gọi /api/mock/v1/... (route handler chuyển tiếp vào đây).
// Không còn dữ liệu công ty mẫu (xoá 14/12/2026): danh sách, tìm kiếm trả rỗng.
import { http, HttpResponse } from 'msw';
import companiesData from './data/companies.json' with { type: 'json' };
import provincesData from './data/provinces.json' with { type: 'json' };
import industriesData from './data/industries.json' with { type: 'json' };
import { buildIndex, countByField, FIELD_GROUPS, search } from './search.js';

const PAGE_SIZE = 20;

const byMst = new Map(companiesData.map((c) => [c.mst, c]));

const store = (globalThis.__mockRequestStore ||= { requestSeq: 1200 });

// Bộ tìm mẫu (mocks/search.js): xếp hạng, matched. Không có dữ liệu SĐT.
const searchIndex = buildIndex(companiesData, {});

// Người đại diện: gộp theo tên (chữ hoa, gọn khoảng trắng). Không có mã định danh cá nhân công khai nên «cùng tên»
// không chắc là cùng một người — giao diện phải ghi rõ điều này.
const repKey = (name) =>
  String(name || '')
    .normalize('NFC')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
const repCount = new Map();
for (const c of companiesData)
  repCount.set(repKey(c.representative), (repCount.get(repKey(c.representative)) || 0) + 1);

/** Gộp các kết quả khớp người đại diện theo tên → [{ name, count, companies }], nhiều DN xếp trước. */
function groupPeople(results) {
  const groups = new Map();
  for (const r of results) {
    if (r.matched !== 'representative') continue;
    const k = repKey(r.c.representative);
    if (!groups.has(k)) groups.set(k, { name: r.c.representative, companies: [] });
    groups.get(k).companies.push(r.c);
  }
  return [...groups.values()];
}

function error(status, code, message, extra = {}) {
  return HttpResponse.json({ error: { code, message }, ...extra }, { status });
}

function paginate(items, pageParam) {
  const page = Math.max(1, Number.parseInt(pageParam, 10) || 1);
  const start = (page - 1) * PAGE_SIZE;
  return {
    items: items.slice(start, start + PAGE_SIZE),
    page,
    page_size: PAGE_SIZE,
    total: items.length,
  };
}

/** Bản ghi gửi ra ngoài: KHÔNG BAO GIỜ có trường phone. */
function publicCompany(c) {
  return c;
}

function summary(c) {
  return {
    mst: c.mst,
    slug: c.slug,
    name: c.name,
    address: c.address,
    province: c.province,
    representative: c.representative,
    founded_date: c.founded_date,
    status: c.status,
  };
}

// province, industry: một mã hoặc nhiều mã cách nhau dấu phẩy (đề xuất mở rộng, README).
// founded_from=YYYY-MM-DD: chỉ DN thành lập từ ngày đó.
const csv = (v) => (v ? v.split(',').filter(Boolean) : []);

function applyFilters(items, url) {
  const provinces = csv(url.searchParams.get('province'));
  const status = url.searchParams.get('status');
  const industries = csv(url.searchParams.get('industry'));
  const from = url.searchParams.get('founded_from');
  return items.filter(
    (c) =>
      (!provinces.length || provinces.includes(c.province.code)) &&
      (!status || c.status.code === status) &&
      (!industries.length || c.industries.some((i) => industries.includes(i.code))) &&
      (!from || (c.founded_date || '') >= from),
  );
}

export const handlers = [
  http.get('*/v1/provinces', () => HttpResponse.json({ items: provincesData })),

  http.get('*/v1/industries', () =>
    HttpResponse.json({
      items: [...industriesData].sort((a, b) => a.code.localeCompare(b.code)),
    }),
  ),

  http.get('*/v1/industries/:code', ({ params }) => {
    const ind = industriesData.find((i) => i.code === params.code);
    return ind ? HttpResponse.json(ind) : error(404, 'not_found', 'Không có ngành này');
  }),

  // Đề xuất mở rộng hợp đồng (README): mỗi gợi ý kèm representative + matched để giao diện ghi rõ khớp ở đâu.
  http.get('*/v1/suggest', ({ request }) => {
    const q = new URL(request.url).searchParams.get('q') || '';
    if (q.trim().length < 2) return HttpResponse.json({ items: [] });
    const found = search(searchIndex, q, { mode: 'suggest' });
    const items = found.slice(0, 8).map(({ c, matched }) => ({
      mst: c.mst,
      name: c.name,
      slug: c.slug,
      province: c.province.name,
      representative: c.representative,
      // Đề xuất mở rộng (README): tình trạng để ô gợi ý ghi «Đã đóng MST» / «Ngừng hoạt động».
      status: c.status,
      matched,
    }));
    // Đề xuất mở rộng (README): người đại diện khớp từ khoá, gộp theo tên; company_count = tổng số DN có người
    // đại diện trùng tên này; company = DN tiêu biểu (dùng khi chỉ có 1 DN).
    const people = groupPeople(found)
      .slice(0, 6)
      .map((g) => ({
        name: g.name,
        company_count: repCount.get(repKey(g.name)) || g.companies.length,
        company: { mst: g.companies[0].mst, name: g.companies[0].name, slug: g.companies[0].slug },
      }));
    return HttpResponse.json({ items, people });
  }),

  // Đề xuất mở rộng: field=name|representative|number, sort=relevance|founded_desc|founded_asc,
  // industry=; trả thêm matched từng DN và counts (số kết quả theo từng nhóm «Tìm theo»).
  http.get('*/v1/search', ({ request }) => {
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').trim();
    // Không từ khoá: duyệt toàn bộ DN theo bộ lọc (không lọc gì = tất cả), mới thành lập trước.
    const found = q
      ? search(searchIndex, q).filter((r) => applyFilters([r.c], url).length)
      : applyFilters(companiesData, url).map((c) => ({ c, matched: null }));
    const counts = q ? countByField(found) : undefined;
    // Người đại diện khớp từ khoá trong kết quả (sau bộ lọc), gộp theo tên: [{ name, count }].
    const people = q
      ? groupPeople(found)
          .map((g) => ({ name: g.name, count: g.companies.length }))
          .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'vi'))
          .slice(0, 12)
      : undefined;
    const field = url.searchParams.get('field');
    let list = FIELD_GROUPS[field]
      ? found.filter((r) => FIELD_GROUPS[field].includes(r.matched))
      : found;
    const sort = url.searchParams.get('sort');
    if (sort === 'founded_desc' || sort === 'founded_asc') {
      const dir = sort === 'founded_desc' ? -1 : 1;
      list = [...list].sort((a, b) => (a.c.founded_date < b.c.founded_date ? -dir : dir));
    }
    const page = paginate(list, url.searchParams.get('page'));
    return HttpResponse.json({
      ...page,
      counts,
      people,
      items: page.items.map((r) => ({ ...summary(r.c), matched: r.matched })),
    });
  }),

  http.get('*/v1/companies', ({ request }) => {
    const url = new URL(request.url);
    const items = applyFilters(companiesData, url); // dữ liệu đã sắp founded_desc
    const page = paginate(items, url.searchParams.get('page'));
    return HttpResponse.json({ ...page, items: page.items.map(summary) });
  }),

  http.get('*/v1/companies/:mst/related', ({ params, request }) => {
    const c = byMst.get(params.mst);
    if (!c) return error(404, 'not_found', 'Không tìm thấy doanh nghiệp');
    const limit = Math.min(20, Number(new URL(request.url).searchParams.get('limit')) || 10);
    const main = (c.industries.find((i) => i.is_main) || c.industries[0])?.code;
    // Đúng tiêu đề khối «DN cùng ngành tại [tỉnh]»: chỉ lấy DN cùng ngành chính VÀ cùng tỉnh.
    // Không đủ thì trả ít hơn `limit`, không lấy DN tỉnh khác bù vào.
    const items = companiesData
      .filter(
        (x) =>
          x.mst !== c.mst &&
          x.province.code === c.province.code &&
          x.industries.some((i) => i.code === main),
      )
      .slice(0, limit)
      .map(summary);
    return HttpResponse.json({ items });
  }),

  http.get('*/v1/companies/:mst', ({ params }) => {
    const c = byMst.get(params.mst);
    // representative_company_count (đề xuất mở rộng): số DN có người đại diện trùng tên, kể cả DN này.
    return c
      ? HttpResponse.json({
          ...publicCompany(c),
          representative_company_count: repCount.get(repKey(c.representative)) || 1,
        })
      : error(404, 'not_found', 'Không tìm thấy doanh nghiệp');
  }),

  http.post('*/v1/update-requests', async ({ request }) => {
    const form = await request.formData().catch(() => null);
    if (!form) return error(400, 'bad_request', 'Dữ liệu không hợp lệ');
    const mst = String(form.get('mst') || '');
    if (!/^\d{10}(-\d{3})?$/.test(mst)) return error(422, 'invalid_mst', 'Mã số thuế không hợp lệ');
    if (!form.get('email') || !form.get('request_type'))
      return error(422, 'invalid', 'Thiếu thông tin bắt buộc');
    const code = `YC-2026-${String(++store.requestSeq).padStart(6, '0')}`;
    return HttpResponse.json({ request_code: code }, { status: 201 });
  }),
];
