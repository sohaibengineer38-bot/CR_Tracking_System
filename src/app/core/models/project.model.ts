export type CrStatus =
  | 'Not Started'
  | 'In Progress'
  | 'On Hold'
  | 'Completed'
  | 'Cancelled';

export type SdStatus =
  | 'Not Started'
  | 'In Preparation'
  | 'In Review'
  | 'Signed Off'
  | 'N/A';

export type DevelopmentStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Code Review'
  | 'Completed'
  | 'Blocked'
  | 'On Hold';

export type UatStatus =
  | 'Not Started'
  | 'Pending UAT'
  | 'In Progress'
  | 'Passed'
  | 'Failed / Rework'
  | 'Signed Off';

export type DocumentCategory =
  | 'brdDocument'
  | 'manDaysBreakdown'
  | 'purchaseOrder'
  | 'sdDocument'
  | 'testCases'
  | 'mopDocument'
  | 'remarksDocument';

export interface DocumentAttachmentMeta {
  id: string;
  category: DocumentCategory;
  fileName: string;
  mimeType: string;
  size: number;
  versionNumber?: number;
  uploadedAt: string;
  uploadedBy?: string | null;
}

export interface StoredDocumentRecord extends DocumentAttachmentMeta {
  crId: string;
  blob: Blob;
}

/** Parent bucket representing a Project (e.g., PTML, ONIC, JAZZ) */
export interface ProjectBucket {
  id: string;
  name: string;
  code: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

/** Child Change Request record belonging to a ProjectBucket */
export interface ChangeRequestRecord {
  id: string;
  projectId: string;
  code: string;
  name: string;
  crStatus: CrStatus;
  brdDocument: DocumentAttachmentMeta[];
  manDays: number | null;
  manDaysBreakdown: DocumentAttachmentMeta[];
  purchaseOrder: DocumentAttachmentMeta[];
  sdDocument: DocumentAttachmentMeta[];
  sdStatus: SdStatus;
  devKickOffDate: string | null; // YYYY-MM-DD
  developmentStatus: DevelopmentStatus;
  testCases: DocumentAttachmentMeta[];
  uatDate: string | null; // YYYY-MM-DD
  uatStatus: UatStatus;
  productionDate: string | null; // YYYY-MM-DD
  mopDocument: DocumentAttachmentMeta[];
  remarks: string;
  remarksDocument: DocumentAttachmentMeta[];
  createdAt: string;
  updatedAt: string;
}

export interface CrFormValue {
  projectId: string;
  code: string;
  name: string;
  crStatus: CrStatus;
  manDays: number | null;
  sdStatus: SdStatus;
  devKickOffDate: string | null;
  developmentStatus: DevelopmentStatus;
  uatDate: string | null;
  uatStatus: UatStatus;
  productionDate: string | null;
  remarks: string;
}

export interface DashboardStats {
  totalProjects: number;
  totalCrs: number;
  inProgress: number;
  completed: number;
  onHold: number;
  notStarted: number;
  cancelled: number;
  pendingSdSignOff: number;
  pendingUat: number;
  slippedTimeline: number;
  totalManDays: number;
  inProgressManDays: number;
  completedManDays: number;
  brdAttachedCount: number;
  manDaysDocAttachedCount: number;
  poAttachedCount: number;
  sdAttachedCount: number;
  testCasesAttachedCount: number;
  mopAttachedCount: number;
  remarksDocAttachedCount: number;
}

export interface ProjectSummaryRow {
  project: ProjectBucket;
  totalCrs: number;
  inProgress: number;
  completed: number;
  onHold: number;
  pendingSdSignOff: number;
  pendingUat: number;
  slippedTimeline: number;
  totalManDays: number;
}

export type TrackerTabId = string | 'ALL' | 'PROJECTS';

export interface TrackerFilterPreset {
  projectId?: TrackerTabId;
  search?: string;
  crStatus?: CrStatus | 'ALL';
  sdStatus?: SdStatus | 'ALL' | 'PENDING_SIGNOFF';
  uatStatus?: UatStatus | 'ALL' | 'PENDING_UAT';
  developmentStatus?: DevelopmentStatus | 'ALL';
  slippedOnly?: boolean;
}

export const ALL_DOCUMENT_CATEGORIES: readonly DocumentCategory[] = [
  'brdDocument',
  'manDaysBreakdown',
  'purchaseOrder',
  'sdDocument',
  'testCases',
  'mopDocument',
  'remarksDocument',
];

export const CR_STATUS_OPTIONS: readonly CrStatus[] = [
  'Not Started',
  'In Progress',
  'On Hold',
  'Completed',
  'Cancelled',
];

export const SD_STATUS_OPTIONS: readonly SdStatus[] = [
  'Not Started',
  'In Preparation',
  'In Review',
  'Signed Off',
  'N/A',
];

export const DEVELOPMENT_STATUS_OPTIONS: readonly DevelopmentStatus[] = [
  'Not Started',
  'In Progress',
  'Code Review',
  'Completed',
  'Blocked',
  'On Hold',
];

export const UAT_STATUS_OPTIONS: readonly UatStatus[] = [
  'Not Started',
  'Pending UAT',
  'In Progress',
  'Passed',
  'Failed / Rework',
  'Signed Off',
];

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  brdDocument: 'BRD Document',
  manDaysBreakdown: 'Effort Breakdown (Man-Days)',
  purchaseOrder: 'Purchase Order',
  sdDocument: 'SD Document',
  testCases: 'Test Cases',
  mopDocument: 'MOP Document',
  remarksDocument: 'Remarks Attachment',
};

export const ACCEPTED_DOCUMENT_TYPES =
  '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.webp';

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isPendingSdSignOff(cr: ChangeRequestRecord): boolean {
  if (cr.crStatus === 'Completed' || cr.crStatus === 'Cancelled') {
    return false;
  }
  return (
    cr.sdStatus === 'Not Started' ||
    cr.sdStatus === 'In Preparation' ||
    cr.sdStatus === 'In Review'
  );
}

export function isPendingUat(cr: ChangeRequestRecord): boolean {
  if (cr.crStatus === 'Completed' || cr.crStatus === 'Cancelled') {
    return false;
  }
  return (
    cr.uatStatus === 'Pending UAT' ||
    cr.uatStatus === 'In Progress' ||
    cr.uatStatus === 'Failed / Rework'
  );
}

/**
 * A CR has slipped its timeline if it is active (not Completed/Cancelled) and:
 * - Target UAT Date is in the past while UAT is not yet Passed / Signed Off, OR
 * - Target Production Date is in the past while CR is not yet Completed.
 */
export function isTimelineSlipped(cr: ChangeRequestRecord, todayIso = getTodayIsoDate()): boolean {
  if (cr.crStatus === 'Completed' || cr.crStatus === 'Cancelled') {
    return false;
  }

  const uatDone = cr.uatStatus === 'Passed' || cr.uatStatus === 'Signed Off';
  const uatSlipped = Boolean(cr.uatDate && cr.uatDate < todayIso && !uatDone);
  const prodSlipped = Boolean(cr.productionDate && cr.productionDate < todayIso);

  return uatSlipped || prodSlipped;
}

export function getSlipReason(cr: ChangeRequestRecord, todayIso = getTodayIsoDate()): string {
  if (cr.crStatus === 'Completed' || cr.crStatus === 'Cancelled') return '';
  const reasons: string[] = [];
  const uatDone = cr.uatStatus === 'Passed' || cr.uatStatus === 'Signed Off';
  if (cr.uatDate && cr.uatDate < todayIso && !uatDone) {
    reasons.push(`UAT target (${cr.uatDate}) slipped`);
  }
  if (cr.productionDate && cr.productionDate < todayIso) {
    reasons.push(`Production target (${cr.productionDate}) slipped`);
  }
  return reasons.join(' · ');
}

export function computeCrStats(
  crs: ChangeRequestRecord[],
  totalProjects: number
): DashboardStats {
  const todayIso = getTodayIsoDate();
  let inProgress = 0;
  let completed = 0;
  let onHold = 0;
  let notStarted = 0;
  let cancelled = 0;
  let pendingSdSignOff = 0;
  let pendingUat = 0;
  let slippedTimeline = 0;
  let totalManDays = 0;
  let inProgressManDays = 0;
  let completedManDays = 0;
  let brdAttachedCount = 0;
  let manDaysDocAttachedCount = 0;
  let poAttachedCount = 0;
  let sdAttachedCount = 0;
  let testCasesAttachedCount = 0;
  let mopAttachedCount = 0;
  let remarksDocAttachedCount = 0;

  for (const cr of crs) {
    const md = cr.manDays ?? 0;
    totalManDays += md;

    switch (cr.crStatus) {
      case 'In Progress':
        inProgress++;
        inProgressManDays += md;
        break;
      case 'Completed':
        completed++;
        completedManDays += md;
        break;
      case 'On Hold':
        onHold++;
        break;
      case 'Not Started':
        notStarted++;
        break;
      case 'Cancelled':
        cancelled++;
        break;
    }

    if (isPendingSdSignOff(cr)) pendingSdSignOff++;
    if (isPendingUat(cr)) pendingUat++;
    if (isTimelineSlipped(cr, todayIso)) slippedTimeline++;
    if (cr.brdDocument.length > 0) brdAttachedCount++;
    if (cr.manDaysBreakdown.length > 0) manDaysDocAttachedCount++;
    if (cr.purchaseOrder.length > 0) poAttachedCount++;
    if (cr.sdDocument.length > 0) sdAttachedCount++;
    if (cr.testCases.length > 0) testCasesAttachedCount++;
    if (cr.mopDocument.length > 0) mopAttachedCount++;
    if (cr.remarksDocument.length > 0) remarksDocAttachedCount++;
  }

  return {
    totalProjects,
    totalCrs: crs.length,
    inProgress,
    completed,
    onHold,
    notStarted,
    cancelled,
    pendingSdSignOff,
    pendingUat,
    slippedTimeline,
    totalManDays,
    inProgressManDays,
    completedManDays,
    brdAttachedCount,
    manDaysDocAttachedCount,
    poAttachedCount,
    sdAttachedCount,
    testCasesAttachedCount,
    mopAttachedCount,
    remarksDocAttachedCount,
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
