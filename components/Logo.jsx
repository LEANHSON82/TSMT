// Logo BeePro (trang là một sản phẩm của BeePro). Ảnh cắt từ file logo gốc trong bộ nhận diện (lục giác cam có con
// ong + chữ BEEPRO) — KHÔNG vẽ lại, không đổi màu, không kéo méo. Logo chỉ đặt trên nền trắng / kem (con ong là
// phần khoét trắng): không đặt thẳng lên nền vàng hay nền than.
//   variant="mark"   : icon + chữ BEEPRO (header) — không kèm slogan vì ở cỡ header chữ slogan quá nhỏ.
//   variant="slogan" : bản dọc đủ icon + BEEPRO + «Đồng hành tận tâm!» (chân trang).
import Image from 'next/image';
import mark from './brand/beepro-logo.png';
import slogan from './brand/beepro-logo-slogan.png';

export default function Logo({ variant = 'mark', className = '', title = 'BeePro', priority }) {
  const src = variant === 'slogan' ? slogan : mark;
  return (
    <Image
      src={src}
      alt={title}
      priority={priority}
      // Hiển thị cao 38–120px: ảnh gốc gấp ≥ 3 lần, đủ nét trên màn hình mật độ cao.
      sizes={variant === 'slogan' ? '160px' : '170px'}
      className={className}
    />
  );
}
