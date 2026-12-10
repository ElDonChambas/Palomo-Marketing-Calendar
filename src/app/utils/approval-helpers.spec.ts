import { describe, expect, it } from 'vitest';
import {
  deriveApprovalStatus,
  deriveDayApprovalIndicator,
  getDerivedStatusLabel,
  matchesSummaryApprovalFilter,
  normalizeApprovalFields,
} from './approval-helpers';

describe('approval-helpers', () => {
  it('defaults missing approval fields cleanly', () => {
    expect(normalizeApprovalFields(undefined)).toEqual({
      workflow_stage: 'not_started',
      brand_manager_status: 'pending',
      brand_owner_status: 'pending',
      revision_notes: '',
    });
  });

  it('derives independent Fabricio and REP sign-offs in any order', () => {
    expect(
      deriveApprovalStatus({
        workflow_stage: 'in_progress',
        brand_manager_status: 'pending',
        brand_owner_status: 'pending',
      }),
    ).toBe('in_progress');

    expect(
      deriveApprovalStatus({
        workflow_stage: 'pending_approval',
        brand_manager_status: 'approved',
        brand_owner_status: 'pending',
      }),
    ).toBe('approved_fabricio');

    expect(
      deriveApprovalStatus({
        workflow_stage: 'pending_approval',
        brand_manager_status: 'pending',
        brand_owner_status: 'approved',
      }),
    ).toBe('approved_rep');

    expect(
      deriveApprovalStatus({
        workflow_stage: 'pending_approval',
        brand_manager_status: 'approved',
        brand_owner_status: 'approved',
      }),
    ).toBe('fully_approved');

    // Rejection takes precedence even if the other approver approved
    expect(
      deriveApprovalStatus({
        workflow_stage: 'pending_approval',
        brand_manager_status: 'approved',
        brand_owner_status: 'rejected',
      }),
    ).toBe('needs_revisions');

    expect(getDerivedStatusLabel('needs_revisions')).toBe('Needs Revisions');
    expect(getDerivedStatusLabel('fully_approved')).toBe('Fully Approved');
  });

  it('includes partial approvals when filtering by Pending Approval in Summary Drawer', () => {
    const fabricioOnly = {
      workflow_stage: 'pending_approval' as const,
      brand_manager_status: 'approved' as const,
      brand_owner_status: 'pending' as const,
    };
    const bothApproved = {
      workflow_stage: 'pending_approval' as const,
      brand_manager_status: 'approved' as const,
      brand_owner_status: 'approved' as const,
    };
    const rejected = {
      workflow_stage: 'pending_approval' as const,
      brand_manager_status: 'rejected' as const,
      brand_owner_status: 'pending' as const,
    };

    expect(matchesSummaryApprovalFilter(fabricioOnly, 'pending_approval')).toBe(true);
    expect(matchesSummaryApprovalFilter(bothApproved, 'pending_approval')).toBe(false);
    expect(matchesSummaryApprovalFilter(bothApproved, 'fully_approved')).toBe(true);
    expect(matchesSummaryApprovalFilter(rejected, 'needs_revisions')).toBe(true);
  });

  it('derives day-level calendar alert indicator with rejected > approved > pending > none', () => {
    expect(deriveDayApprovalIndicator([])).toBe('none');
    expect(
      deriveDayApprovalIndicator([
        { workflow_stage: 'in_progress', brand_manager_status: 'pending', brand_owner_status: 'pending' },
      ]),
    ).toBe('none');
    expect(
      deriveDayApprovalIndicator([
        { workflow_stage: 'pending_approval', brand_manager_status: 'approved', brand_owner_status: 'approved' },
        { workflow_stage: 'pending_approval', brand_manager_status: 'pending', brand_owner_status: 'pending' },
      ]),
    ).toBe('pending');
    expect(
      deriveDayApprovalIndicator([
        { workflow_stage: 'pending_approval', brand_manager_status: 'approved', brand_owner_status: 'approved' },
        { workflow_stage: 'in_progress', brand_manager_status: 'approved', brand_owner_status: 'approved' },
      ]),
    ).toBe('approved');
    expect(
      deriveDayApprovalIndicator([
        { workflow_stage: 'pending_approval', brand_manager_status: 'approved', brand_owner_status: 'approved' },
        { workflow_stage: 'pending_approval', brand_manager_status: 'rejected', brand_owner_status: 'pending' },
      ]),
    ).toBe('rejected');
  });
});

