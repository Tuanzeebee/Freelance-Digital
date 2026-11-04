import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Slot } from 'radix-ui';

import { Button } from './button';

// Guards the React 18 forwardRef patch: `shadcn add button --overwrite` drops it.
describe('ui/button', () => {
  afterEach(cleanup);

  it('forwards a ref to the button element', () => {
    const ref = React.createRef<HTMLButtonElement>();
    render(<Button ref={ref}>Lưu</Button>);
    expect(ref.current).toBe(screen.getByRole('button', { name: 'Lưu' }));
  });

  it('keeps the ref a Slot passes in, as Radix triggers with asChild do', () => {
    const ref = React.createRef<HTMLButtonElement>();
    render(
      <Slot.Root ref={ref}>
        <Button variant="outline">Mở</Button>
      </Slot.Root>,
    );
    expect(ref.current).toBe(screen.getByRole('button', { name: 'Mở' }));
  });
});
