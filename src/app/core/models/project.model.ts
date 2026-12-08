export type ProjectStatus =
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
  projectId: string;
  blob: Blob;
}

export interface ProjectRecord {
  id: string;
  code: string;
  name: string;
  projectStatus: ProjectStatus;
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

export interface ProjectFormValue {
  code: string;
  name: string;
  projectStatus: ProjectStatus;
  manDays: number | null;
  sdStatus: SdStatus;
  devKickOffDate: string | null;
  developmentStatus: DevelopmentStatus;
  uatStatus: UatStatus;
  remarks: string;
}

export interface DashboardStats {
  totalProjects: number;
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

export interface TrackerFilterPreset {
  search?: string;
  projectStatus?: ProjectStatus | 'ALL';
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

export const PROJECT_STATUS_OPTIONS: readonly ProjectStatus[] = [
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

export function isPendingSdSignOff(project: ProjectRecord): boolean {
  if (project.projectStatus === 'Completed' || project.projectStatus === 'Cancelled') {
    return false;
  }
  return (
    project.sdStatus === 'Not Started' ||
    project.sdStatus === 'In Preparation' ||
    project.sdStatus === 'In Review'
  );
}

export function isPendingUat(project: ProjectRecord): boolean {
  if (project.projectStatus === 'Completed' || project.projectStatus === 'Cancelled') {
    return false;
  }
  return (
    project.uatStatus === 'Pending UAT' ||
    project.uatStatus === 'In Progress' ||
    project.uatStatus === 'Failed / Rework'
  );
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
