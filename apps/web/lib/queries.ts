'use client';

import { useQuery } from '@tanstack/react-query';
import type { Assignment } from '@votewatch/shared';
import { api } from './api';

export function useAssignments() {
  return useQuery({ queryKey: ['assignments'], queryFn: () => api<Assignment[]>('/me/assignments') });
}
