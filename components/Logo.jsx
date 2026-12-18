// BeePro logo (SVG asset, never redraw or recolor).

import Image from 'next/image';
import mark from './brand/beepro-logo.svg';

export default function Logo({ className = '', title = 'BeePro', priority }) {
  return <Image src={mark} alt={title} priority={priority} unoptimized className={className} />;
}
