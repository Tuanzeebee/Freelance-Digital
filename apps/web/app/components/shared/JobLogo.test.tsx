import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';

import { JobLogo } from './JobLogo';

afterEach(cleanup);

describe('JobLogo', () => {
  it('renders the logo image when logo_id is set', () => {
    const { container } = render(<JobLogo job={{ id: 'j1', title: 'Landing page', logo_id: 'l1' }} size={48} />);
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/api/v1/jobs/j1/logo?v=l1');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('width')).toBe('48');
  });

  it('falls back to the category icon on error', () => {
    const { container } = render(<JobLogo job={{ id: 'j1', title: 'landing page', logo_id: 'l1', category: 'design' }} />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg.lucide-palette')).not.toBeNull();
  });

  it('renders the category icon without logo_id, a briefcase without a category', () => {
    const { container } = render(<JobLogo job={{ id: 'j1', title: '  ứng dụng', logo_id: null, category: 'programming' }} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg.lucide-code-xml, svg.lucide-code2, svg.lucide-code-2')).not.toBeNull();
    cleanup();
    const bare = render(<JobLogo job={{ id: 'j2', title: 'x', logo_id: null }} />);
    expect(bare.container.querySelector('svg.lucide-briefcase')).not.toBeNull();
    expect(bare.container.textContent).toBe('');
  });
});
