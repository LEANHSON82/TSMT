// Logo BeePro (trang là một sản phẩm của BeePro). SVG chuyển thẳng từ file vector gốc logoBeePro.ai trong bộ nhận diện
// (lục giác cam có con ong + chữ BEEPRO; spec 7.2: ảnh/icon dùng SVG) — KHÔNG vẽ lại, không đổi màu, không kéo méo.
// Sinh lại: python3 .design/beepro/scripts/svg/make.py (bỏ slogan ở bản ngang, cắt khung sát hình).
// Logo chỉ đặt trên nền trắng / kem (con ong là
// phần khoét trắng): không đặt thẳng lên nền vàng hay nền than.
//   variant="mark"   : icon + chữ BEEPRO (header) — không kèm slogan vì ở cỡ header chữ slogan quá nhỏ.
//   variant="slogan" : bản dọc đủ icon + BEEPRO + «Đồng hành tận tâm!» (chân trang).
import Image from 'next/image';
import mark from './brand/beepro-logo.svg';
import slogan from './brand/beepro-logo-slogan.svg';

export default function Logo({ variant = 'mark', className = '', title = 'BeePro', priority }) {
  const src = variant === 'slogan' ? slogan : mark;
  return (
    <Image
      src={src}
      alt={title}
      priority={priority}
      // SVG: trình duyệt vẽ trực tiếp, nét ở mọi cỡ — không qua bộ tối ưu ảnh của Next.
      unoptimized
      className={className}
    />
  );
}
