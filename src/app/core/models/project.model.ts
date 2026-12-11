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
  | 'testCases';

export interface DocumentAttachmentMeta {
  id: string;
  category: DocumentCategory;
  fileName: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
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
  uatStatus: UatStatus;
  remarks: string;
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
  uatStatus: UatStatus;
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
  totalManDays: number;
  inProgressManDays: number;
  completedManDays: number;
  brdAttachedCount: number;
  manDaysDocAttachedCount: number;
  poAttachedCount: number;
  sdAttachedCount: number;
  testCasesAttachedCount: number;
}

export interface ProjectSummaryRow {
  project: ProjectBucket;
  totalCrs: number;
  inProgress: number;
  completed: number;
  onHold: number;
  pendingSdSignOff: number;
  pendingUat: number;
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
}

export const ALL_DOCUMENT_CATEGORIES: readonly DocumentCategory[] = [
  'brdDocument',
  'manDaysBreakdown',
  'purchaseOrder',
  'sdDocument',
  'testCases',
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
};

export const ACCEPTED_DOCUMENT_TYPES =
  '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.png,.jpg,.jpeg,.webp';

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

export function computeCrStats(
  crs: ChangeRequestRecord[],
  totalProjects: number
): DashboardStats {
  let inProgress = 0;
  let completed = 0;
  let onHold = 0;
  let notStarted = 0;
  let cancelled = 0;
  let pendingSdSignOff = 0;
  let pendingUat = 0;
  let totalManDays = 0;
  let inProgressManDays = 0;
  let completedManDays = 0;
  let brdAttachedCount = 0;
  let manDaysDocAttachedCount = 0;
  let poAttachedCount = 0;
  let sdAttachedCount = 0;
  let testCasesAttachedCount = 0;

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
    if (cr.brdDocument.length > 0) brdAttachedCount++;
    if (cr.manDaysBreakdown.length > 0) manDaysDocAttachedCount++;
    if (cr.purchaseOrder.length > 0) poAttachedCount++;
    if (cr.sdDocument.length > 0) sdAttachedCount++;
    if (cr.testCases.length > 0) testCasesAttachedCount++;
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
    totalManDays,
    inProgressManDays,
    completedManDays,
    brdAttachedCount,
    manDaysDocAttachedCount,
    poAttachedCount,
    sdAttachedCount,
    testCasesAttachedCount,
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
