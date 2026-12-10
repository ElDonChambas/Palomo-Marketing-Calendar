import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import {
  ApprovalFields,
  AuthUser,
  DEFAULT_META_HASHTAGS,
} from '../../../models/calendar.models';
import { AUTH_SERVICE, IAuthService } from '../../../services/auth.service';
import { CalendarService } from '../../../services/calendar.service';
import { ImageCompressionService } from '../../../services/image-compression.service';
import { SupabaseService } from '../../../services/supabase.service';
import { SummaryDrawerComponent } from '../../summary-drawer/summary-drawer.component';
import { ApprovalStatusBarComponent } from './approval-status-bar.component';
import { MetaPostsSectionComponent } from './meta-posts-section.component';

function createEmptySupabaseMock() {
  const chain: Record<string, unknown> = {
    select: () => chain,
    gte: () => chain,
    lte: () => chain,
    order: () => chain,
    then: (cb: (res: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(cb),
  };
  return {
    bucket: 'marketing-previews',
    connectionStatus: signal<'connected' | 'offline'>('connected'),
    lastError: signal<string | null>(null),
    client: { from: () => chain },
  };
}

describe('Approval Workflow UI & Meta Posts Drag Fix', () => {
  it('renders independent Fabricio & REP controls and reveals Revision Notes when rejected', async () => {
    await TestBed.configureTestingModule({
      imports: [ApprovalStatusBarComponent],
    }).compileComponents();

    const fixture: ComponentFixture<ApprovalStatusBarComponent> = TestBed.createComponent(
      ApprovalStatusBarComponent,
    );
    fixture.componentRef.setInput('controlId', 'test-item');
    fixture.componentRef.setInput('value', {
      workflow_stage: 'pending_approval',
      brand_manager_status: 'approved',
      brand_owner_status: 'pending',
      revision_notes: '',
    });
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[data-testid="derived-approval-badge"]')?.textContent?.trim(),
    ).toBe('Approved by Fabricio');
    expect(fixture.nativeElement.querySelector('[data-testid="revision-notes-textarea"]')).toBeNull();

    const emitted: ApprovalFields[] = [];
    fixture.componentInstance.valueChange.subscribe((v) => emitted.push(v));

    const repRejectBtn = fixture.nativeElement.querySelector(
      '[data-testid="rep-rejected"]',
    ) as HTMLButtonElement;
    repRejectBtn.click();
    expect(emitted.length).toBe(1);
    expect(emitted[0].brand_owner_status).toBe('rejected');

    // Feed emitted value back into component input
    fixture.componentRef.setInput('value', emitted[0]);
    fixture.detectChanges();

    expect(
      fixture.nativeElement.querySelector('[data-testid="derived-approval-badge"]')?.textContent?.trim(),
    ).toBe('Needs Revisions');
    expect(
      fixture.nativeElement.querySelector('[data-testid="revision-notes-textarea"]'),
    ).not.toBeNull();
  });

  it('displays approval badges, revision notes, and status filter chips in SummaryDrawerComponent', async () => {
    const userSig = signal<AuthUser | null>(null);
    const authStub: IAuthService = {
      currentUser: userSig.asReadonly(),
      isAuthenticated: computed(() => userSig() !== null),
      login: async () => ({ ok: true }),
      logout: async () => undefined,
    };

    await TestBed.configureTestingModule({
      imports: [SummaryDrawerComponent],
      providers: [
        { provide: SupabaseService, useValue: createEmptySupabaseMock() },
        { provide: AUTH_SERVICE, useValue: authStub },
        { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
      ],
    }).compileComponents();

    const calendarService = TestBed.inject(CalendarService);
    await calendarService.loadYearData(2027);

    calendarService.metaPostsByDate.set({
      '2027-01-21': [
        {
          id: 'mp-rejected',
          day_date: '2027-01-21',
          sort_order: 0,
          cloud_folder_url: 'L:\\DesignDuramas\\Jan',
          caption: 'Paris Teaser',
          media_items: [],
          workflow_stage: 'pending_approval',
          brand_manager_status: 'rejected',
          brand_owner_status: 'pending',
          revision_notes: 'Swap photo #2 for dark brown loafer',
        },
        {
          id: 'mp-approved',
          day_date: '2027-01-21',
          sort_order: 1,
          cloud_folder_url: 'L:\\DesignDuramas\\Jan',
          caption: 'Heritage Boots Launch',
          media_items: [],
          workflow_stage: 'pending_approval',
          brand_manager_status: 'approved',
          brand_owner_status: 'approved',
          revision_notes: '',
        },
      ],
    });

    const fixture = TestBed.createComponent(SummaryDrawerComponent);
    fixture.detectChanges();

    // Collapsed bar attention chips
    expect(
      fixture.nativeElement.querySelector('[data-testid="summary-revisions-count"]')?.textContent,
    ).toContain('1 Needs Revisions');
    expect(
      fixture.nativeElement.querySelector('[data-testid="summary-approved-count"]')?.textContent,
    ).toContain('1 Approved');

    // Expand drawer
    fixture.componentInstance.toggleExpanded();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Needs Revisions');
    expect(fixture.nativeElement.textContent).toContain('Fully Approved');
    expect(
      fixture.nativeElement.querySelector('[data-testid="summary-card-revision-notes"]')?.textContent,
    ).toContain('Swap photo #2 for dark brown loafer');

    // Filter to Needs Revisions only
    const revFilterBtn = fixture.nativeElement.querySelector(
      '[data-testid="summary-filter-needs_revisions"]',
    ) as HTMLButtonElement;
    revFilterBtn.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Paris Teaser');
    expect(fixture.nativeElement.textContent).not.toContain('Heritage Boots Launch');
  });

  it('omits conflicting CSS transition on MetaPosts cdkDrag items and marks dirty on approval change', async () => {
    const userSig = signal<AuthUser | null>({
      id: 'u1',
      email: 'rodrigo@palomo1953.com',
      name: 'Rodrigo Ávila',
      role: 'Marketing',
      initials: 'RA',
      color: '#2A3B45',
    });
    const authStub: IAuthService = {
      currentUser: userSig.asReadonly(),
      isAuthenticated: computed(() => userSig() !== null),
      login: async () => ({ ok: true }),
      logout: async () => undefined,
    };

    await TestBed.configureTestingModule({
      imports: [MetaPostsSectionComponent],
      providers: [
        { provide: SupabaseService, useValue: createEmptySupabaseMock() },
        { provide: AUTH_SERVICE, useValue: authStub },
        { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(MetaPostsSectionComponent);
    fixture.componentRef.setInput('dateStr', '2027-01-03');
    fixture.componentRef.setInput('canEdit', true);
    fixture.componentRef.setInput('posts', [
      {
        id: 'post-1',
        day_date: '2027-01-03',
        sort_order: 0,
        cloud_folder_url: 'L:\\DesignDuramas\\Post1',
        caption: 'Post 1',
        media_items: [],
      },
      {
        id: 'post-2',
        day_date: '2027-01-03',
        sort_order: 1,
        cloud_folder_url: 'L:\\DesignDuramas\\Post2',
        caption: 'Post 2',
        media_items: [],
      },
    ]);
    fixture.detectChanges();

    const draggableCards = Array.from(
      fixture.nativeElement.querySelectorAll('.cdk-drag') as NodeListOf<HTMLElement>,
    );
    expect(draggableCards.length).toBe(2);
    for (const card of draggableCards) {
      expect(card.classList.contains('transition')).toBe(false);
    }

    expect(fixture.componentInstance.isDirty()).toBe(false);
    const fabricioApproveBtn = fixture.nativeElement.querySelector(
      '[data-testid="fabricio-approved"]',
    ) as HTMLButtonElement;
    fabricioApproveBtn.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.isDirty()).toBe(true);
  });

  it('pre-populates default Meta hashtags without false dirty state and appends/toggles suggested chips at the end', async () => {
    const userSig = signal<AuthUser | null>({
      id: 'u1',
      email: 'rodrigo@palomo1953.com',
      name: 'Rodrigo Ávila',
      role: 'Marketing',
      initials: 'RA',
      color: '#2A3B45',
    });
    const authStub: IAuthService = {
      currentUser: userSig.asReadonly(),
      isAuthenticated: computed(() => userSig() !== null),
      login: async () => ({ ok: true }),
      logout: async () => undefined,
    };

    await TestBed.configureTestingModule({
      imports: [MetaPostsSectionComponent],
      providers: [
        { provide: SupabaseService, useValue: createEmptySupabaseMock() },
        { provide: AUTH_SERVICE, useValue: authStub },
        { provide: ImageCompressionService, useValue: { deleteMedia: vi.fn() } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(MetaPostsSectionComponent);
    fixture.componentRef.setInput('dateStr', '2027-01-04');
    fixture.componentRef.setInput('canEdit', true);
    fixture.componentRef.setInput('posts', []);
    fixture.detectChanges();

    // Default placeholder post starts with default hashtags and clean (not dirty) state
    expect(fixture.componentInstance.isDirty()).toBe(false);
    expect(fixture.componentInstance.draftPosts()[0].hashtags).toBe(DEFAULT_META_HASHTAGS);

    // Clicking a suggested hashtag appends it to the end
    const horweenBtn = fixture.nativeElement.querySelector(
      '[data-testid="suggested-tag-Horween"]',
    ) as HTMLButtonElement;
    horweenBtn.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.isDirty()).toBe(true);
    expect(fixture.componentInstance.draftPosts()[0].hashtags).toBe(
      `${DEFAULT_META_HASHTAGS} #Horween`,
    );

    const suedeBtn = fixture.nativeElement.querySelector(
      '[data-testid="suggested-tag-Suede"]',
    ) as HTMLButtonElement;
    suedeBtn.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.draftPosts()[0].hashtags).toBe(
      `${DEFAULT_META_HASHTAGS} #Horween #Suede`,
    );

    // Clicking an already added suggestion removes it cleanly
    horweenBtn.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.draftPosts()[0].hashtags).toBe(
      `${DEFAULT_META_HASHTAGS} #Suede`,
    );
  });
});

