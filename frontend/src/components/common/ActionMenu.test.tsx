import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ActionMenu } from '@/components/common/ActionMenu';
import type { ActionMenuItem } from '@/components/common/ActionMenu';

function makeItems(overrides: Partial<ActionMenuItem>[] = []) {
  const handlers = {
    loan: vi.fn(),
    payment: vi.fn(),
    archive: vi.fn(),
    leave: vi.fn(),
  };
  const defaults: ActionMenuItem[] = [
    { id: 'loan', label: 'Loan', onSelect: handlers.loan },
    { id: 'payment', label: 'Record payment', onSelect: handlers.payment },
    {
      id: 'archive',
      label: 'Archive trip',
      variant: 'danger',
      onSelect: handlers.archive,
    },
    {
      id: 'leave',
      label: 'Leave trip',
      variant: 'danger',
      onSelect: handlers.leave,
    },
  ];
  const items = defaults.map((item, index) => ({
    ...item,
    ...overrides[index],
  }));
  return { items, handlers };
}

function renderMenu(items: ActionMenuItem[]) {
  return render(
    <div>
      <button type="button">Outside action</button>
      <ActionMenu items={items} />
    </div>,
  );
}

describe('ActionMenu', () => {
  it('renders nothing when there are no items', () => {
    const { container } = render(<ActionMenu items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('wires trigger semantics, opens on click and focuses the first item', async () => {
    const user = userEvent.setup();
    const { items } = makeItems();
    renderMenu(items);

    const trigger = screen.getByRole('button', { name: 'More actions' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(trigger);

    const menu = screen.getByRole('menu', { name: 'More actions' });
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-controls', menu.id);
    expect(menu).toHaveAttribute('aria-labelledby', trigger.id);
    const menuItems = within(menu).getAllByRole('menuitem');
    expect(menuItems.map((item) => item.textContent)).toEqual([
      'Loan',
      'Record payment',
      'Archive trip',
      'Leave trip',
    ]);
    expect(menuItems[0]).toHaveFocus();

    await user.click(trigger);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('groups danger actions at the bottom behind a separator', async () => {
    const user = userEvent.setup();
    const { items } = makeItems();
    renderMenu(items);

    await user.click(screen.getByRole('button', { name: 'More actions' }));
    const menu = screen.getByRole('menu', { name: 'More actions' });
    const children = [...menu.children].map((child) =>
      child.getAttribute('role') === 'separator'
        ? 'separator'
        : child.textContent,
    );
    expect(children).toEqual([
      'Loan',
      'Record payment',
      'separator',
      'Archive trip',
      'Leave trip',
    ]);
    expect(within(menu).getByRole('separator')).toHaveClass(
      'action-menu-divider',
    );
    for (const name of ['Archive trip', 'Leave trip']) {
      expect(within(menu).getByRole('menuitem', { name })).toHaveClass(
        'action-menu-item--danger',
      );
    }
    expect(within(menu).getByRole('menuitem', { name: 'Loan' })).not.toHaveClass(
      'action-menu-item--danger',
    );
  });

  it('omits the separator when there are no danger items', async () => {
    const user = userEvent.setup();
    const { items } = makeItems();
    renderMenu(items.filter((item) => item.variant !== 'danger'));

    await user.click(screen.getByRole('button', { name: 'More actions' }));
    const menu = screen.getByRole('menu', { name: 'More actions' });
    expect(within(menu).queryByRole('separator')).not.toBeInTheDocument();
  });

  it('opens from the keyboard with ArrowDown, ArrowUp, Enter and Space', async () => {
    const user = userEvent.setup();
    const { items } = makeItems();
    renderMenu(items);
    const trigger = screen.getByRole('button', { name: 'More actions' });

    trigger.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getAllByRole('menuitem')[0]).toHaveFocus();
    await user.keyboard('{Escape}');

    await user.keyboard('{ArrowUp}');
    expect(screen.getAllByRole('menuitem')[3]).toHaveFocus();
    await user.keyboard('{Escape}');

    await user.keyboard('{Enter}');
    expect(screen.getAllByRole('menuitem')[0]).toHaveFocus();
    await user.keyboard('{Escape}');

    await user.keyboard(' ');
    expect(screen.getAllByRole('menuitem')[0]).toHaveFocus();
  });

  it('moves focus with ArrowDown, ArrowUp, Home and End with wrapping', async () => {
    const user = userEvent.setup();
    const { items } = makeItems();
    renderMenu(items);
    const trigger = screen.getByRole('button', { name: 'More actions' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');

    const menuItems = () => screen.getAllByRole('menuitem');
    expect(menuItems()[0]).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(menuItems()[1]).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(menuItems()[2]).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(menuItems()[3]).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(menuItems()[0]).toHaveFocus();

    await user.keyboard('{ArrowUp}');
    expect(menuItems()[3]).toHaveFocus();

    await user.keyboard('{Home}');
    expect(menuItems()[0]).toHaveFocus();

    await user.keyboard('{End}');
    expect(menuItems()[3]).toHaveFocus();
  });

  it('skips disabled items during keyboard navigation', async () => {
    const user = userEvent.setup();
    const { items } = makeItems([
      {},
      { disabled: true },
      { variant: 'default' },
    ]);
    renderMenu(items);
    const trigger = screen.getByRole('button', { name: 'More actions' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');

    const menu = screen.getByRole('menu', { name: 'More actions' });
    const menuItems = within(menu).getAllByRole('menuitem');
    expect(menuItems[1]).toBeDisabled();
    expect(menuItems[1]).toHaveAttribute('aria-disabled', 'true');
    expect(menuItems[0]).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(menuItems[2]).toHaveFocus();

    await user.keyboard('{ArrowUp}');
    expect(menuItems[0]).toHaveFocus();
  });

  it('activates an item with Enter, calls onSelect, closes and restores focus', async () => {
    const user = userEvent.setup();
    const { items, handlers } = makeItems();
    renderMenu(items);
    const trigger = screen.getByRole('button', { name: 'More actions' });
    trigger.focus();
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitem', { name: 'Record payment' })).toHaveFocus();

    await user.keyboard('{Enter}');

    expect(handlers.payment).toHaveBeenCalledOnce();
    expect(handlers.loan).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  it('activates an item with Space and on click, restoring focus to the trigger', async () => {
    const user = userEvent.setup();
    const { items, handlers } = makeItems();
    renderMenu(items);
    const trigger = screen.getByRole('button', { name: 'More actions' });

    trigger.focus();
    await user.keyboard('{ArrowDown}');
    await user.keyboard(' ');

    expect(handlers.loan).toHaveBeenCalledOnce();
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    await user.click(screen.getByRole('menuitem', { name: 'Archive trip' }));

    expect(handlers.archive).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes on Escape and Tab, returning focus to the trigger', async () => {
    const user = userEvent.setup();
    const { items } = makeItems();
    renderMenu(items);
    const trigger = screen.getByRole('button', { name: 'More actions' });

    await user.click(trigger);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);
    expect(screen.getByRole('menuitem', { name: 'Loan' })).toHaveFocus();
    await user.tab();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes when clicking outside the menu', async () => {
    const user = userEvent.setup();
    const { items } = makeItems();
    renderMenu(items);
    const trigger = screen.getByRole('button', { name: 'More actions' });

    await user.click(trigger);
    expect(screen.getByRole('menu')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Outside action' }));

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: 'Outside action' })).toHaveFocus();
  });
});
