import { describe, expect, it } from 'vitest';

import type { BundleEntry } from './bundleHash';
import { defaultPick, detectPreviewRows } from './previewDetect';

const MiB = 1 << 20;
const e = (path: string, size = 10): BundleEntry => ({ path, size });

// Trees and expected paths recorded from the server's InspectZip + DetectOptions (ledger 05/12/2026).
const DECK = [e('prova-smoke-deck/README.md'), e('prova-smoke-deck/prova-smoke-deck.pptx', 92080)];
const REACT = ['README.md', 'dist/app.js', 'dist/index.html', 'dist/style.css', 'dist/vendor/react-dom.production.min.js',
  'dist/vendor/react.production.min.js', 'src/App.jsx'].map((p) => e(`react-todo-demo/${p}`));
const TRICKY = [
  e('kit/tài-liệu/bài giảng.pptx'), e('kit/./docs//guide.pdf'), e('kit\\win\\flow.json'), e('kit/a​b.png'),
  e('kit/.cfg/x.json'), e('kit/index.html'), e('kit/site/index.html'),
];

describe('detectPreviewRows', () => {
  it('detectPreviewRows_SmokeDeck_OfficeOnly', () => {
    expect(detectPreviewRows(DECK)).toEqual([{ strategy: 'office', paths: ['prova-smoke-deck/prova-smoke-deck.pptx'] }]);
  });

  it('detectPreviewRows_ReactSite_RootUnderTopFolder', () => {
    expect(detectPreviewRows(REACT)).toEqual([{ strategy: 'site', paths: ['react-todo-demo/dist/'] }]);
  });

  it('detectPreviewRows_NormalisesLikeTheServer_InFixedOrder', () => {
    expect(detectPreviewRows([...TRICKY].reverse())).toEqual([
      { strategy: 'office', paths: ['kit/tài-liệu/bài giảng.pptx'] },
      { strategy: 'pdf', paths: ['kit/docs/guide.pdf'] },
      { strategy: 'site', paths: ['kit/', 'kit/site/'] },
      { strategy: 'workflow', paths: ['kit/.cfg/x.json', 'kit/win/flow.json'] },
      { strategy: 'images', paths: ['kit/ab.png'] },
    ]);
  });

  it('detectPreviewRows_TopLevelIndex_RootIsSlash', () => {
    expect(detectPreviewRows([e('index.html'), e('a/b/index.html'), e('a/index.html')])).toEqual([
      { strategy: 'site', paths: ['/', 'a/', 'a/b/'] },
    ]);
  });

  it('detectPreviewRows_ExtensionsAnyCase_LimitsEmptyAndCollisions', () => {
    const rows = detectPreviewRows([
      e('x/A.PPTX'), e('x/big.docx', 20 * MiB + 1), e('x/ok.docx', 20 * MiB),
      e('x/B.Pdf'), e('x/b.pdf'), e('x/huge.pdf', 10 * MiB + 1),
      e('x/w.JSON'), e('x/wbig.json', 2 * MiB + 1),
      e('x/p.WEBP'), e('x/pbig.jpg', 5 * MiB + 1), e('x/empty.png', 0),
      e('x/notes.txt'), e('/abs.pdf'), e('x/../up.pdf'),
    ]);
    expect(rows).toEqual([
      { strategy: 'office', paths: ['x/A.PPTX', 'x/ok.docx'] },
      { strategy: 'pdf', paths: ['x/B.Pdf'] },
      { strategy: 'workflow', paths: ['x/w.JSON'] },
      { strategy: 'images', paths: ['x/p.WEBP'] },
    ]);
  });

  it('detectPreviewRows_AtMost48Paths', () => {
    const many = Array.from({ length: 50 }, (_, i) => e(`img/${String(i).padStart(2, '0')}.png`));
    expect(detectPreviewRows(many)[0].paths).toHaveLength(48);
  });

  it('detectPreviewRows_Nothing_EmptyList', () => {
    expect(detectPreviewRows([e('README.md'), e('src/main.go')])).toEqual([]);
    expect(detectPreviewRows([])).toEqual([]);
  });
});

describe('defaultPick', () => {
  it('defaultPick_FirstRowThatIsNotSite', () => {
    expect(defaultPick(detectPreviewRows(DECK))).toBe('office');
    expect(defaultPick(detectPreviewRows([e('a/index.html'), e('a/flow.json')]))).toBe('workflow');
  });

  it('defaultPick_SiteOnlyOrNothing_Undefined', () => {
    expect(defaultPick(detectPreviewRows(REACT))).toBeUndefined();
    expect(defaultPick([])).toBeUndefined();
  });
});
