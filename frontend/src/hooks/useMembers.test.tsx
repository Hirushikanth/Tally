import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { createTestQueryClient } from '@/test/testUtils';

vi.mock('@/api/members', () => ({
  membersApi: {
    addMember: vi.fn(),
    getMembers: vi.fn(),
    leaveTrip: vi.fn(),
  },
}));

import { membersApi } from '@/api/members';
import { useAddMember, useLeaveTrip } from '@/hooks/useMembers';

const mockedAddMember = vi.mocked(membersApi.addMember);
const mockedLeaveTrip = vi.mocked(membersApi.leaveTrip);

function setup() {
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe('member mutations', () => {
  it('useAddMember invalidates the member list and trip prefix, including summary', async () => {
    mockedAddMember.mockResolvedValue({ id: 'm2' } as never);
    const { queryClient, wrapper } = setup();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useAddMember('t1'), { wrapper });
    await result.current.mutateAsync({ email: 'bob@example.com' });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ['trips', 't1', 'members'],
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['trips', 't1'] });
  });

  it('useLeaveTrip invalidates the trips prefix, including summary', async () => {
    mockedLeaveTrip.mockResolvedValue(undefined);
    const { queryClient, wrapper } = setup();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useLeaveTrip('t1'), { wrapper });
    await result.current.mutateAsync();

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['trips'] });
  });
});
