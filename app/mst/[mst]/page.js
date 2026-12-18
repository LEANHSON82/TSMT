// Company detail page backed by the latest check result in this tab.

import MstDetail from '@/components/MstDetail';
import { M } from '@/lib/messages';

export const metadata = {
  title: M.checker.detail.metaTitle,
  robots: { index: false, follow: false },
};

export default async function MstDetailPage({ params }) {
  const { mst } = await params;
  return <MstDetail mst={mst} />;
}
