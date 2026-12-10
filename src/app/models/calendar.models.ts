export type SupportedYear = 2026 | 2027 | 2028;
export type Season = 'Winter' | 'Spring' | 'Summer' | 'Fall';
export type DayCategory =
  | 'None'
  | 'Holiday'
  | 'Retail moment'
  | 'Campaign ideas'
  | 'Trade Show / Event';

export type GridVisualCategory =
  | DayCategory
  | 'Weekend'
  | 'Season Start';

export type FunnelStage = 'TOF' | 'TOM' | 'MOF' | 'BOF';
export type DetailSection = 'header' | 'meta_posts' | 'paid_ads' | 'newsletter' | 'notes';
export type MediaType = 'image' | 'video';
export type WorkflowStage = 'not_started' | 'in_progress' | 'pending_approval';
export type ApprovalDecision = 'pending' | 'approved' | 'rejected';
export type DerivedApprovalStatus =
  | 'not_started'
  | 'in_progress'
  | 'pending_approval'
  | 'approved_fabricio'
  | 'approved_rep'
  | 'fully_approved'
  | 'needs_revisions';
export type DayApprovalIndicator = 'none' | 'rejected' | 'pending' | 'approved';
export type MobileViewMode = 'month' | 'agenda';
export type FilterDisplayMode = 'highlight' | 'only_matching';
export type KeyEventFilter = 'all' | 'trade_shows' | 'major_retail';
export type DatePreset =
  | 'full_year'
  | 'today'
  | 'this_month'
  | 'this_week'
  | 'q1'
  | 'q2'
  | 'q3'
  | 'q4'
  | 'custom';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  initials: string;
  color: string;
}

export interface CalendarDay {
  id?: string;
  date: string; // YYYY-MM-DD
  title: string | null;
  subtitle: string | null;
  category: DayCategory;
  season: Season;
  is_season_start: boolean;
  is_key_event: boolean;
  updated_by?: string | null;
  updated_at?: string | null;
}

export interface MediaItem {
  id: string;
  storage_path: string;
  public_url: string;
  media_type: MediaType;
  file_name: string;
  compression_info?: string;
}

export interface ApprovalFields {
  workflow_stage: WorkflowStage;
  brand_manager_status: ApprovalDecision;
  brand_owner_status: ApprovalDecision;
  revision_notes: string;
}

export const DEFAULT_META_HASHTAGS =
  '#palomo1953 #palomofootwear #TimelessStyle #MensFashion #MadeToLast #ThisIsLegacy';

export const SUGGESTED_META_HASHTAGS: readonly string[] = [
  '#HandcraftedFootwear',
  '#Horween',
  '#Chromexcel',
  '#bootseason',
  '#boots',
  '#goodyearwelt',
  '#CFStead',
  '#RepelloSuede',
  '#Suede',
];

export interface MetaPost extends Partial<ApprovalFields> {
  id: string;
  day_date: string;
  sort_order: number;
  cloud_folder_url: string | null;
  caption: string;
  hashtags?: string;
  media_items: MediaItem[];
  updated_by?: string | null;
  updated_at?: string | null;
}

export interface AdCreativeItem {
  id: string;
  storage_path: string;
  public_url: string;
  media_type: MediaType;
  headline: string;
  description: string;
  file_name: string;
  compression_info?: string;
}

export interface AdCampaign extends Partial<ApprovalFields> {
  id: string;
  day_date: string;
  sort_order: number;
  campaign_name: string;
  funnel_stage: FunnelStage;
  main_caption: string;
  ad_notes: string;
  cloud_folder_url: string | null;
  creatives: AdCreativeItem[];
  updated_by?: string | null;
  updated_at?: string | null;
}

export interface Newsletter extends Partial<ApprovalFields> {
  id?: string;
  day_date: string;
  subject_line: string;
  preview_text: string;
  full_copy: string;
  preview_image_url: string | null;
  preview_storage_path: string | null;
  preview_compression_info?: string | null;
  cloud_folder_url: string | null;
  updated_by?: string | null;
  updated_at?: string | null;
}

export interface DayNote {
  id: string;
  day_date: string;
  sort_order: number;
  title: string;
  content: string;
  author_name: string;
  author_email: string;
  created_at: string;
  updated_at?: string | null;
}

export interface AuditLogEntry {
  id: string;
  user_name: string;
  user_email?: string | null;
  day_date: string;
  section: DetailSection;
  action_summary: string;
  created_at: string;
}

export interface PresenceEditor {
  email: string;
  name: string;
  initials: string;
  color: string;
  activeSection: DetailSection | null;
  updatedAt: string;
}

export interface CalendarFilters {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  preset: DatePreset;
  seasons: Season[]; // empty = all
  categories: (DayCategory | 'Weekend')[]; // empty = all
  keyEventFilter: KeyEventFilter;
}

export interface SaveResult<T> {
  ok: boolean;
  data?: T;
  conflict?: boolean;
  error?: string;
}

export interface CompressedImageResult {
  blob: Blob;
  file: File;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  summaryText: string; // e.g. "Compressed 18.4 MB -> 142 KB (.webp)"
}
