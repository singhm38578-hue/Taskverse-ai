import React from 'react';
import { Download, Image as ImageIcon, Layers, Palette } from 'lucide-react';
import { PageHeader, cardClass, secondaryButtonClass } from '../components/ui';
import {
  TaskverseLogo,
  TaskverseLogoMark,
  buildTaskverseLogoSvg,
  type LogoVariant,
} from '../components/TaskverseLogo';

const BRAND_COLORS = [
  { name: 'Deep Midnight Navy', hex: '#070B16', role: 'Primary dark canvas & app icon ground' },
  { name: 'Electric Blue', hex: '#2563EB', role: 'Core intelligence & network accent' },
  { name: 'Cyan Accent', hex: '#22D3EE', role: 'AI wordmark & flow highlight' },
  { name: 'Violet Highlight', hex: '#7C3AED', role: 'Multi-agent node harmony accent' },
  { name: 'Pure White', hex: '#FFFFFF', role: 'Primary light canvas & typography' },
];

const VECTOR_VARIANTS: {
  id: LogoVariant;
  title: string;
  subtitle: string;
  surfaceClass: string;
  pngWidth: number;
  pngHeight: number;
}[] = [
  {
    id: 'primary',
    title: 'Primary Horizontal Logo',
    subtitle: 'Flagship lockup on deep midnight navy',
    surfaceClass: 'bg-[#070B16] border-[#1E2942]',
    pngWidth: 1920,
    pngHeight: 505,
  },
  {
    id: 'icon',
    title: 'Icon-Only Symbol',
    subtitle: 'Favicons, avatars, and compact headers',
    surfaceClass: 'bg-[#070B16] border-[#1E2942]',
    pngWidth: 1024,
    pngHeight: 1024,
  },
  {
    id: 'app-icon',
    title: 'Square App Icon',
    subtitle: 'Rounded tile for iOS, Android, and PWA',
    surfaceClass: 'bg-slate-100 dark:bg-[#0B1120] border-slate-200 dark:border-[#1E2942]',
    pngWidth: 1024,
    pngHeight: 1024,
  },
  {
    id: 'dark',
    title: 'Dark Background Version',
    subtitle: 'High-contrast obsidian presentation lockup',
    surfaceClass: 'bg-[#050811] border-[#1E2942]',
    pngWidth: 1920,
    pngHeight: 505,
  },
  {
    id: 'white',
    title: 'White Background Version',
    subtitle: 'Documents, invoices, and light UI headers',
    surfaceClass: 'bg-white border-slate-200',
    pngWidth: 1920,
    pngHeight: 505,
  },
  {
    id: 'mono',
    title: 'Monochrome Print Version',
    subtitle: 'Pure jet-black vector for print & engraving',
    surfaceClass: 'bg-white border-slate-200',
    pngWidth: 1920,
    pngHeight: 505,
  },
];

const GENERATED_CONCEPTS: {
  id: string;
  title: string;
  note: string;
  src: string;
  aspect: string;
}[] = [
  {
    id: 'primary',
    title: 'Primary Horizontal Concept',
    note: 'Deep midnight navy lockup with T-node-infinity emblem',
    src: '/src/assets/images/taskverse_logo_primary_1798295718175.jpg',
    aspect: 'aspect-video',
  },
  {
    id: 'dark',
    title: 'Dark Background Concept',
    note: 'Obsidian navy presentation with violet & cyan accents',
    src: '/src/assets/images/taskverse_logo_dark_1798295721705.jpg',
    aspect: 'aspect-video',
  },
  {
    id: 'white',
    title: 'White Background Concept',
    note: 'Corporate light-mode lockup with navy wordmark',
    src: '/src/assets/images/taskverse_logo_white_1798295721206.jpg',
    aspect: 'aspect-video',
  },
  {
    id: 'mono',
    title: 'Monochrome Concept',
    note: 'Single-color jet-black print-ready identity',
    src: '/src/assets/images/taskverse_logo_mono_1798295722475.jpg',
    aspect: 'aspect-video',
  },
  {
    id: 'icon',
    title: 'Standalone Icon Concept',
    note: 'Symmetrical icon mark without typography',
    src: '/src/assets/images/taskverse_logo_icon_1798295718863.jpg',
    aspect: 'aspect-square max-w-[320px] mx-auto',
  },
  {
    id: 'app-icon',
    title: 'Square App Icon Concept',
    note: 'Enterprise squircle tile for mobile & desktop',
    src: '/src/assets/images/taskverse_app_icon_1798295720240.jpg',
    aspect: 'aspect-square max-w-[320px] mx-auto',
  },
];

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function downloadSvg(variant: LogoVariant) {
  const svg = buildTaskverseLogoSvg(variant);
  downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `taskverse-ai-${variant}.svg`);
}

function downloadPng(variant: LogoVariant, width: number, height: number) {
  const svg = buildTaskverseLogoSvg(variant);
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob((pngBlob) => {
        if (pngBlob) downloadBlob(pngBlob, `taskverse-ai-${variant}-${width}x${height}.png`);
      }, 'image/png');
    }
    URL.revokeObjectURL(url);
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}

export function BrandKitPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="TASKVERSE AI Brand Identity & Logo Kit"
        description="Build Your Team. Automate Your Work. Grow Together. Download production-ready scalable vector SVGs, high-resolution PNGs, and brand concept renders."
      />

      {/* Vector SVG Logo Suite */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Layers className="h-5 w-5 text-violet-600 dark:text-violet-400" />
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Production Vector Logo Suite (SVG + High-Res PNG)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {VECTOR_VARIANTS.map((item) => (
            <div key={item.id} className={`${cardClass()} overflow-hidden flex flex-col`}>
              <div
                className={`h-44 border-b flex items-center justify-center p-6 ${item.surfaceClass}`}
              >
                {item.id === 'icon' && <TaskverseLogoMark size={84} tone="color-dark" />}
                {item.id === 'app-icon' && (
                  <div className="h-24 w-24 rounded-3xl bg-[#070B16] border border-[#1E2942] flex items-center justify-center">
                    <TaskverseLogoMark size={64} tone="color-dark" />
                  </div>
                )}
                {item.id === 'primary' && (
                  <TaskverseLogo size={38} variant="dark" className="text-xl" />
                )}
                {item.id === 'dark' && (
                  <TaskverseLogo size={38} variant="dark" className="text-xl" />
                )}
                {item.id === 'white' && (
                  <TaskverseLogo size={38} variant="light" className="text-xl" />
                )}
                {item.id === 'mono' && (
                  <TaskverseLogo size={38} variant="mono-light" className="text-xl" />
                )}
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {item.subtitle}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => downloadSvg(item.id)}
                    className={`${secondaryButtonClass()} text-xs px-3 min-h-[38px]`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    SVG
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadPng(item.id, item.pngWidth, item.pngHeight)}
                    className={`${secondaryButtonClass()} text-xs px-3 min-h-[38px]`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    PNG ({item.pngWidth}px)
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* High-Resolution Concept Showcase */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <ImageIcon className="h-5 w-5 text-cyan-600 dark:text-cyan-400" />
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            High-Resolution Brand Concept Renders
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {GENERATED_CONCEPTS.map((concept) => (
            <div key={concept.id} className={`${cardClass()} overflow-hidden flex flex-col`}>
              <div className="bg-[#070B16]/5 dark:bg-[#050811] p-3 flex items-center justify-center">
                <img
                  src={concept.src}
                  alt={`TASKVERSE AI ${concept.title}`}
                  referrerPolicy="no-referrer"
                  className={`w-full rounded-lg object-cover ${concept.aspect}`}
                />
              </div>
              <div className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {concept.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{concept.note}</p>
                </div>
                <a
                  href={concept.src}
                  download={`taskverse-ai-concept-${concept.id}.jpg`}
                  className={`${secondaryButtonClass()} text-xs px-3 min-h-[38px] shrink-0`}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Color Palette & Typography */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Palette className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Color System & Typography
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {BRAND_COLORS.map((color) => (
            <div key={color.hex} className={`${cardClass()} overflow-hidden`}>
              <div
                className="h-20 border-b border-slate-200 dark:border-[#1E2942]"
                style={{ backgroundColor: color.hex }}
              />
              <div className="p-3.5 space-y-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {color.name}
                </div>
                <div className="text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                  {color.hex}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{color.role}</div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
