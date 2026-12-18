import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('renders the brand name in Hebrew locale', () => {
    render(<App />);

    const heading = screen.getByRole('heading', { level: 1, name: 'Liga Gimel' });
    expect(heading).toBeInTheDocument();
    expect(heading.closest('main')).toHaveAttribute('lang', 'he');
  });
});
