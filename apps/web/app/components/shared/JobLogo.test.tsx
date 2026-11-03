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

  it('falls back to the initial on error', () => {
    const { container } = render(<JobLogo job={{ id: 'j1', title: 'landing page', logo_id: 'l1' }} />);
    fireEvent.error(container.querySelector('img')!);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('L');
  });

  it('renders the initial without logo_id', () => {
    const { container } = render(<JobLogo job={{ id: 'j1', title: '  ứng dụng', logo_id: null }} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('Ứ');
  });
});
