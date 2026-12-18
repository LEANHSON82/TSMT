import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { mockFetch } = await import('@/mocks/server-fetch');

const get = async (path, headers) => {
  const res = await mockFetch(path, { headers });
  return { status: res.status, body: await res.json() };
};
describe('mock API sau khi xoá dữ liệu công ty mẫu', () => {
  it('danh sách, tìm kiếm, gợi ý trả rỗng đúng định dạng', async () => {
    for (const path of ['/v1/companies?province=79&page=1', '/v1/search?q=cong%20ty']) {
      const { status, body } = await get(path);
      expect(status, path).toBe(200);
      expect(body, path).toMatchObject({ items: [], page: 1, page_size: 20, total: 0 });
    }
    expect((await get('/v1/suggest?q=cong%20ty')).body).toEqual({ items: [], people: [] });
  });

  it('vẫn có danh mục tỉnh và ngành, không tỉnh nào ghi số công ty', async () => {
    const { body } = await get('/v1/provinces');
    expect(body.items).toHaveLength(34);
    expect(body.items.every((p) => p.company_count === 0)).toBe(true);
    expect((await get('/v1/industries/4330')).status).toBe(200);
  });

  it('không có DN → 404 đúng định dạng', async () => {
    const { status, body } = await get('/v1/companies/0000000000');
    expect(status).toBe(404);
    expect(body.error.code).toBe('not_found');
  });
});
