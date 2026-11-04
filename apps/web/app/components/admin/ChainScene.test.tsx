import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

import ChainScene from './ChainScene';

afterEach(cleanup);

describe('ChainScene', () => {
  it('TestChainScene_NoWebGL_FallsBackToTheFlatChain', () => {
    // jsdom has no WebGL: the flat chain, its amber head capped at 16 blocks.
    render(<ChainScene pending={40} dark={false} label="Chuỗi khối" />);
    expect(screen.getByRole('img', { name: 'Chuỗi khối' }).querySelectorAll('rect.fill-amber-500')).toHaveLength(16);
    cleanup();
    render(<ChainScene pending={3} dark label="Chuỗi khối" />);
    expect(screen.getByRole('img', { name: 'Chuỗi khối' }).querySelectorAll('rect.fill-amber-500')).toHaveLength(3);
  });
});
