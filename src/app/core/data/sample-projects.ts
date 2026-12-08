import {
  DocumentAttachmentMeta,
  DocumentCategory,
  ProjectRecord,
  StoredDocumentRecord,
} from '../models/project.model';

function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function createSamplePdfBlob(title: string, lines: string[]): Blob {
  const textCommands: string[] = [
    'BT',
    '/F1 15 Tf',
    '48 760 Td',
    `(${escapePdfText(title)}) Tj`,
    '/F1 10 Tf',
    '0 -26 Td',
  ];

  for (const line of lines) {
    textCommands.push(`(${escapePdfText(line)}) Tj`);
    textCommands.push('0 -16 Td');
  }
  textCommands.push('ET');

  const streamContent = textCommands.join('\n');
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${offsets[i].toString().padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

function createSampleTestCasesCsv(projectCode: string, projectName: string): Blob {
  const rows = [
    'Test Case ID,Module,Scenario,Expected Result,Priority,Status',
    `TC-001,${projectCode},Validate user access and role authorization,Authorized user accesses feature without errors,High,Passed`,
    `TC-002,${projectCode},Verify primary workflow for ${projectName},Transaction completes and audit log entry is recorded,Critical,Passed`,
    `TC-003,${projectCode},Validate boundary inputs and mandatory field checks,System displays clear validation feedback,Medium,Passed`,
    `TC-004,${projectCode},Verify integration error handling and retry logic,Graceful fallback message displayed and alert logged,High,Pending`,
    `TC-005,${projectCode},Confirm regression on existing modules,No impact on legacy functionality,High,Passed`,
  ];
  return new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
}

function createEffortBreakdownCsv(projectCode: string, totalMd: number): Blob {
  const analysis = Math.max(1, Math.round(totalMd * 0.15));
  const backend = Math.max(1, Math.round(totalMd * 0.4));
  const frontend = Math.max(1, Math.round(totalMd * 0.25));
  const qa = Math.max(1, Math.round(totalMd * 0.15));
  const deploy = Math.max(1, totalMd - analysis - backend - frontend - qa);

  const rows = [
    'Phase,Workstream,Resource Role,Estimated Man-Days,Notes',
    `Analysis & BRD,${projectCode},Business Analyst,${analysis},Requirements workshop and impact assessment`,
    `Backend / API,${projectCode},Senior Backend Engineer,${backend},Core services database schema and integration`,
    `Frontend / UI,${projectCode},Frontend Engineer,${frontend},Screens validations and state integration`,
    `QA & UAT Support,${projectCode},QA Engineer,${qa},Test pack authoring SIT and UAT defect triage`,
    `Deployment & Hypercare,${projectCode},DevOps / Release,${deploy},Staging cutover and production release checklist`,
    `TOTAL,${projectCode},All Streams,${analysis + backend + frontend + qa + deploy},Approved effort estimate`,
  ];
  return new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
}

export interface SampleSeedBundle {
  projects: ProjectRecord[];
  documents: StoredDocumentRecord[];
}

export function buildSampleSeedData(): SampleSeedBundle {
  const documents: StoredDocumentRecord[] = [];
  let seq = 1;

  const attach = (
    projectId: string,
    projectCode: string,
    projectName: string,
    category: DocumentCategory,
    fileName: string,
    uploadedAt: string,
    totalMd = 20
  ): DocumentAttachmentMeta => {
    const id = `doc-${projectId}-${category}-${seq++}`;
    let blob: Blob;
    let mimeType: string;

    if (category === 'manDaysBreakdown' && fileName.endsWith('.csv')) {
      blob = createEffortBreakdownCsv(projectCode, totalMd);
      mimeType = 'text/csv';
    } else if (fileName.endsWith('.csv')) {
      blob = createSampleTestCasesCsv(projectCode, projectName);
      mimeType = 'text/csv';
    } else {
      const labelMap: Record<DocumentCategory, string> = {
        brdDocument: 'Business Requirements Document (BRD)',
        manDaysBreakdown: 'Effort Estimation Breakdown',
        purchaseOrder: 'Purchase Order Reference',
        sdDocument: 'Solution Design (SD) Specification',
        testCases: 'UAT Test Cases Pack',
      };
      blob = createSamplePdfBlob(`${labelMap[category]} - ${projectCode}`, [
        `Project / CR: ${projectName}`,
        `Reference Code: ${projectCode}`,
        `Document Version File: ${fileName}`,
        `Uploaded Date: ${uploadedAt.slice(0, 10)}`,
        '----------------------------------------------------------------------',
        'Sample prototype document persisted locally in browser IndexedDB.',
        'Multiple versions can be attached, previewed, downloaded, or removed',
        'directly from the Project Tracker, Form, or Project Details screens.',
      ]);
      mimeType = 'application/pdf';
    }

    const meta: DocumentAttachmentMeta = {
      id,
      category,
      fileName,
      mimeType,
      size: blob.size,
      uploadedAt,
    };

    documents.push({ ...meta, projectId, blob });
    return meta;
  };

  // Ordered chronologically; store displays newest (latest createdAt) on top by default
  const projects: ProjectRecord[] = [
    {
      id: 'proj-012',
      code: 'CR-2026-012',
      name: 'Data Warehouse Daily ETL Partitioning',
      projectStatus: 'Not Started',
      brdDocument: [
        attach(
          'proj-012',
          'CR-2026-012',
          'Data Warehouse Daily ETL Partitioning',
          'brdDocument',
          'BRD_DW_ETL_Partitioning_v1.0.pdf',
          '2026-12-06T10:15:00Z'
        ),
      ],
      manDays: 15,
      manDaysBreakdown: [
        attach(
          'proj-012',
          'CR-2026-012',
          'Data Warehouse Daily ETL Partitioning',
          'manDaysBreakdown',
          'Effort_Breakdown_CR-2026-012.csv',
          '2026-12-06T11:40:00Z',
          15
        ),
      ],
      purchaseOrder: [],
      sdDocument: [],
      sdStatus: 'Not Started',
      devKickOffDate: null,
      developmentStatus: 'Not Started',
      testCases: [],
      uatStatus: 'Not Started',
      remarks: 'Newly initiated CR from BI Operations to cut overnight ETL batch window by 40%.',
      createdAt: '2026-12-06T09:20:00Z',
      updatedAt: '2026-12-06T12:10:00Z',
    },
    {
      id: 'proj-011',
      code: 'CR-2026-011',
      name: 'Billing Engine Tiered Discount Module',
      projectStatus: 'Not Started',
      brdDocument: [
        attach(
          'proj-011',
          'CR-2026-011',
          'Billing Engine Tiered Discount Module',
          'brdDocument',
          'BRD_Billing_Tiered_Discount_v1.1.pdf',
          '2026-12-01T14:00:00Z'
        ),
        attach(
          'proj-011',
          'CR-2026-011',
          'Billing Engine Tiered Discount Module',
          'brdDocument',
          'BRD_Billing_Tiered_Discount_v1.0.pdf',
          '2026-11-24T13:30:00Z'
        ),
      ],
      manDays: 22,
      manDaysBreakdown: [
        attach(
          'proj-011',
          'CR-2026-011',
          'Billing Engine Tiered Discount Module',
          'manDaysBreakdown',
          'Effort_Estimate_Billing_22MD.csv',
          '2026-11-26T16:10:00Z',
          22
        ),
      ],
      purchaseOrder: [],
      sdDocument: [],
      sdStatus: 'Not Started',
      devKickOffDate: null,
      developmentStatus: 'Not Started',
      testCases: [],
      uatStatus: 'Not Started',
      remarks: 'Commercial proposal & 22 MD effort breakdown approved. Awaiting Procurement PO issuance.',
      createdAt: '2026-11-24T13:10:00Z',
      updatedAt: '2026-12-02T10:00:00Z',
    },
    {
      id: 'proj-010',
      code: 'CR-2026-010',
      name: 'Payment Settlement ISO-20022 Upgrade',
      projectStatus: 'In Progress',
      brdDocument: [
        attach(
          'proj-010',
          'CR-2026-010',
          'Payment Settlement ISO-20022 Upgrade',
          'brdDocument',
          'BRD_ISO20022_Payments_v2.0.pdf',
          '2026-11-14T11:20:00Z'
        ),
      ],
      manDays: 55,
      manDaysBreakdown: [
        attach(
          'proj-010',
          'CR-2026-010',
          'Payment Settlement ISO-20022 Upgrade',
          'manDaysBreakdown',
          'ISO20022_Effort_Breakdown_55MD.csv',
          '2026-11-15T09:00:00Z',
          55
        ),
      ],
      purchaseOrder: [
        attach(
          'proj-010',
          'CR-2026-010',
          'Payment Settlement ISO-20022 Upgrade',
          'purchaseOrder',
          'PO-2026-9072_ISO20022.pdf',
          '2026-11-15T09:30:00Z'
        ),
      ],
      sdDocument: [],
      sdStatus: 'In Preparation',
      devKickOffDate: null,
      developmentStatus: 'Not Started',
      testCases: [],
      uatStatus: 'Not Started',
      remarks: 'PO received. Solution Architect drafting XML message mapping and clearing house flows.',
      createdAt: '2026-11-10T08:45:00Z',
      updatedAt: '2026-12-05T15:15:00Z',
    },
    {
      id: 'proj-009',
      code: 'CR-2026-009',
      name: 'Compliance Audit Trail & Export Service',
      projectStatus: 'In Progress',
      brdDocument: [
        attach(
          'proj-009',
          'CR-2026-009',
          'Compliance Audit Trail & Export Service',
          'brdDocument',
          'BRD_Compliance_Audit_v1.0.pdf',
          '2026-11-08T10:00:00Z'
        ),
      ],
      manDays: 24,
      manDaysBreakdown: [
        attach(
          'proj-009',
          'CR-2026-009',
          'Compliance Audit Trail & Export Service',
          'manDaysBreakdown',
          'Effort_Audit_Trail_24MD.csv',
          '2026-11-10T14:20:00Z',
          24
        ),
      ],
      purchaseOrder: [
        attach(
          'proj-009',
          'CR-2026-009',
          'Compliance Audit Trail & Export Service',
          'purchaseOrder',
          'PO-2026-9088_Audit_Trail.pdf',
          '2026-11-12T11:30:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'proj-009',
          'CR-2026-009',
          'Compliance Audit Trail & Export Service',
          'sdDocument',
          'SD_Audit_Trail_Signed_v1.0.pdf',
          '2026-11-29T16:00:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-12-08',
      developmentStatus: 'Not Started',
      testCases: [],
      uatStatus: 'Not Started',
      remarks: 'SD formally signed off by Risk & IT Audit. Backend squad kicking off Sprint 1.',
      createdAt: '2026-11-05T14:00:00Z',
      updatedAt: '2026-12-06T17:00:00Z',
    },
    {
      id: 'proj-008',
      code: 'CR-2026-008',
      name: 'Mobile App Biometric KYC Enhancement',
      projectStatus: 'In Progress',
      brdDocument: [
        attach(
          'proj-008',
          'CR-2026-008',
          'Mobile App Biometric KYC Enhancement',
          'brdDocument',
          'BRD_Biometric_KYC_v1.2.pdf',
          '2026-10-30T11:15:00Z'
        ),
      ],
      manDays: 40,
      manDaysBreakdown: [
        attach(
          'proj-008',
          'CR-2026-008',
          'Mobile App Biometric KYC Enhancement',
          'manDaysBreakdown',
          'Effort_Biometric_KYC_40MD.csv',
          '2026-10-31T09:00:00Z',
          40
        ),
      ],
      purchaseOrder: [
        attach(
          'proj-008',
          'CR-2026-008',
          'Mobile App Biometric KYC Enhancement',
          'purchaseOrder',
          'PO-2026-9045_Biometric_KYC.pdf',
          '2026-11-01T10:00:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'proj-008',
          'CR-2026-008',
          'Mobile App Biometric KYC Enhancement',
          'sdDocument',
          'SD_Biometric_KYC_v0.9_Revised.pdf',
          '2026-12-02T11:30:00Z'
        ),
        attach(
          'proj-008',
          'CR-2026-008',
          'Mobile App Biometric KYC Enhancement',
          'sdDocument',
          'SD_Biometric_KYC_v0.8_Draft.pdf',
          '2026-11-28T17:20:00Z'
        ),
      ],
      sdStatus: 'In Review',
      devKickOffDate: null,
      developmentStatus: 'Not Started',
      testCases: [],
      uatStatus: 'Not Started',
      remarks: 'SD v0.9 circulated to Architecture & Compliance. Minor feedback on token retention.',
      createdAt: '2026-10-28T11:00:00Z',
      updatedAt: '2026-12-04T09:50:00Z',
    },
    {
      id: 'proj-007',
      code: 'CR-2026-007',
      name: 'HRMS Payroll Tax Slab Configuration CR',
      projectStatus: 'In Progress',
      brdDocument: [
        attach(
          'proj-007',
          'CR-2026-007',
          'HRMS Payroll Tax Slab Configuration CR',
          'brdDocument',
          'BRD_HRMS_Tax_Slabs_FY27.pdf',
          '2026-10-22T09:30:00Z'
        ),
      ],
      manDays: 12,
      manDaysBreakdown: [
        attach(
          'proj-007',
          'CR-2026-007',
          'HRMS Payroll Tax Slab Configuration CR',
          'manDaysBreakdown',
          'Effort_HRMS_Tax_12MD.csv',
          '2026-10-23T15:00:00Z',
          12
        ),
      ],
      purchaseOrder: [
        attach(
          'proj-007',
          'CR-2026-007',
          'HRMS Payroll Tax Slab Configuration CR',
          'purchaseOrder',
          'PO-2026-9031_HRMS_Tax.pdf',
          '2026-10-24T09:45:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'proj-007',
          'CR-2026-007',
          'HRMS Payroll Tax Slab Configuration CR',
          'sdDocument',
          'SD_HRMS_Tax_Slab_v1.0.pdf',
          '2026-11-04T10:30:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-11-10',
      developmentStatus: 'Completed',
      testCases: [
        attach(
          'proj-007',
          'CR-2026-007',
          'HRMS Payroll Tax Slab Configuration CR',
          'testCases',
          'TC_HRMS_Tax_Slabs_FY27.csv',
          '2026-11-28T13:20:00Z'
        ),
      ],
      uatStatus: 'In Progress',
      remarks: 'Finance team validating 14 of 18 payroll edge cases. Target sign-off before mid-month run.',
      createdAt: '2026-10-20T08:00:00Z',
      updatedAt: '2026-12-07T09:15:00Z',
    },
    {
      id: 'proj-006',
      code: 'CR-2026-006',
      name: 'CRM Lead Routing & SLA Escalation CR',
      projectStatus: 'In Progress',
      brdDocument: [
        attach(
          'proj-006',
          'CR-2026-006',
          'CRM Lead Routing & SLA Escalation CR',
          'brdDocument',
          'BRD_CRM_Lead_Routing_v1.0.pdf',
          '2026-10-14T10:15:00Z'
        ),
      ],
      manDays: 18,
      manDaysBreakdown: [
        attach(
          'proj-006',
          'CR-2026-006',
          'CRM Lead Routing & SLA Escalation CR',
          'manDaysBreakdown',
          'Effort_CRM_Routing_18MD.csv',
          '2026-10-16T11:00:00Z',
          18
        ),
      ],
      purchaseOrder: [
        attach(
          'proj-006',
          'CR-2026-006',
          'CRM Lead Routing & SLA Escalation CR',
          'purchaseOrder',
          'PO-2026-9011_CRM_Routing.pdf',
          '2026-10-18T08:40:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'proj-006',
          'CR-2026-006',
          'CRM Lead Routing & SLA Escalation CR',
          'sdDocument',
          'SD_CRM_Lead_Routing_v1.0.pdf',
          '2026-11-05T12:00:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-11-18',
      developmentStatus: 'Code Review',
      testCases: [
        attach(
          'proj-006',
          'CR-2026-006',
          'CRM Lead Routing & SLA Escalation CR',
          'testCases',
          'TC_CRM_SLA_Escalation.csv',
          '2026-12-02T16:15:00Z'
        ),
      ],
      uatStatus: 'Pending UAT',
      remarks: 'PR peer review finishing this week; UAT kick-off scheduled with Sales Ops on Monday.',
      createdAt: '2026-10-11T09:15:00Z',
      updatedAt: '2026-12-06T10:30:00Z',
    },
    {
      id: 'proj-005',
      code: 'CR-2026-005',
      name: 'ERP Invoice Reconciliation Automation',
      projectStatus: 'In Progress',
      brdDocument: [
        attach(
          'proj-005',
          'CR-2026-005',
          'ERP Invoice Reconciliation Automation',
          'brdDocument',
          'BRD_ERP_Invoice_Recon_v1.0.pdf',
          '2026-09-28T09:40:00Z'
        ),
      ],
      manDays: 28,
      manDaysBreakdown: [
        attach(
          'proj-005',
          'CR-2026-005',
          'ERP Invoice Reconciliation Automation',
          'manDaysBreakdown',
          'Effort_ERP_Recon_28MD.csv',
          '2026-09-30T14:00:00Z',
          28
        ),
      ],
      purchaseOrder: [
        attach(
          'proj-005',
          'CR-2026-005',
          'ERP Invoice Reconciliation Automation',
          'purchaseOrder',
          'PO-2026-8952_ERP_Recon.pdf',
          '2026-10-02T11:05:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'proj-005',
          'CR-2026-005',
          'ERP Invoice Reconciliation Automation',
          'sdDocument',
          'SD_ERP_Invoice_Recon_v1.2.pdf',
          '2026-10-20T15:10:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-11-02',
      developmentStatus: 'In Progress',
      testCases: [],
      uatStatus: 'Not Started',
      remarks: 'Sprint 2 underway (65% complete). QA drafting reconciliation edge-case test suite.',
      createdAt: '2026-09-25T10:30:00Z',
      updatedAt: '2026-12-05T14:00:00Z',
    },
    {
      id: 'proj-004',
      code: 'CR-2026-004',
      name: 'Customer Portal SSO & MFA Rollout',
      projectStatus: 'In Progress',
      brdDocument: [
        attach(
          'proj-004',
          'CR-2026-004',
          'Customer Portal SSO & MFA Rollout',
          'brdDocument',
          'BRD_Portal_SSO_MFA_v1.3.pdf',
          '2026-09-10T10:00:00Z'
        ),
      ],
      manDays: 32,
      manDaysBreakdown: [
        attach(
          'proj-004',
          'CR-2026-004',
          'Customer Portal SSO & MFA Rollout',
          'manDaysBreakdown',
          'Effort_Portal_SSO_32MD.csv',
          '2026-09-12T12:15:00Z',
          32
        ),
      ],
      purchaseOrder: [
        attach(
          'proj-004',
          'CR-2026-004',
          'Customer Portal SSO & MFA Rollout',
          'purchaseOrder',
          'PO-2026-8904_Portal_SSO.pdf',
          '2026-09-14T10:20:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'proj-004',
          'CR-2026-004',
          'Customer Portal SSO & MFA Rollout',
          'sdDocument',
          'SD_Portal_SSO_MFA_v1.4.pdf',
          '2026-09-28T13:45:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-10-12',
      developmentStatus: 'Completed',
      testCases: [
        attach(
          'proj-004',
          'CR-2026-004',
          'Customer Portal SSO & MFA Rollout',
          'testCases',
          'TC_SSO_MFA_UAT_v2.csv',
          '2026-12-01T15:30:00Z'
        ),
        attach(
          'proj-004',
          'CR-2026-004',
          'Customer Portal SSO & MFA Rollout',
          'testCases',
          'TC_SSO_MFA_UAT_v1.csv',
          '2026-11-26T09:10:00Z'
        ),
      ],
      uatStatus: 'Pending UAT',
      remarks: 'SIT passed. Staging environment handed over to InfoSec & business UAT testers.',
      createdAt: '2026-09-05T09:00:00Z',
      updatedAt: '2026-12-03T11:20:00Z',
    },
    {
      id: 'proj-003',
      code: 'CR-2026-003',
      name: 'Vendor Self-Service Onboarding Portal',
      projectStatus: 'On Hold',
      brdDocument: [
        attach(
          'proj-003',
          'CR-2026-003',
          'Vendor Self-Service Onboarding Portal',
          'brdDocument',
          'BRD_Vendor_Portal_v1.0.pdf',
          '2026-09-04T11:30:00Z'
        ),
      ],
      manDays: 36,
      manDaysBreakdown: [
        attach(
          'proj-003',
          'CR-2026-003',
          'Vendor Self-Service Onboarding Portal',
          'manDaysBreakdown',
          'Effort_Vendor_Portal_36MD.csv',
          '2026-09-08T10:00:00Z',
          36
        ),
      ],
      purchaseOrder: [
        attach(
          'proj-003',
          'CR-2026-003',
          'Vendor Self-Service Onboarding Portal',
          'purchaseOrder',
          'PO-2026-8890_Vendor_Portal.pdf',
          '2026-09-10T10:15:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'proj-003',
          'CR-2026-003',
          'Vendor Self-Service Onboarding Portal',
          'sdDocument',
          'SD_Vendor_Portal_v1.1.pdf',
          '2026-10-03T14:00:00Z'
        ),
      ],
      sdStatus: 'In Review',
      devKickOffDate: null,
      developmentStatus: 'On Hold',
      testCases: [],
      uatStatus: 'Not Started',
      remarks: 'Paused pending Q1 procurement policy revision and ERP vendor master schema freeze.',
      createdAt: '2026-09-02T09:00:00Z',
      updatedAt: '2026-11-20T16:30:00Z',
    },
    {
      id: 'proj-002',
      code: 'CR-2026-002',
      name: 'Legacy Reporting Server Decommission',
      projectStatus: 'Completed',
      brdDocument: [
        attach(
          'proj-002',
          'CR-2026-002',
          'Legacy Reporting Server Decommission',
          'brdDocument',
          'BRD_Reporting_Decomm_v1.0.pdf',
          '2026-08-03T09:20:00Z'
        ),
      ],
      manDays: 20,
      manDaysBreakdown: [
        attach(
          'proj-002',
          'CR-2026-002',
          'Legacy Reporting Server Decommission',
          'manDaysBreakdown',
          'Effort_Report_Decomm_20MD.csv',
          '2026-08-04T15:00:00Z',
          20
        ),
      ],
      purchaseOrder: [
        attach(
          'proj-002',
          'CR-2026-002',
          'Legacy Reporting Server Decommission',
          'purchaseOrder',
          'PO-2026-8812_Report_Decomm.pdf',
          '2026-08-05T11:00:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'proj-002',
          'CR-2026-002',
          'Legacy Reporting Server Decommission',
          'sdDocument',
          'SD_Report_Decommission_v1.3.pdf',
          '2026-08-21T15:30:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-09-01',
      developmentStatus: 'Completed',
      testCases: [
        attach(
          'proj-002',
          'CR-2026-002',
          'Legacy Reporting Server Decommission',
          'testCases',
          'TC_Report_Migration_Signoff.csv',
          '2026-10-14T10:00:00Z'
        ),
      ],
      uatStatus: 'Signed Off',
      remarks: 'All 42 scheduled SSRS reports migrated to Power BI cluster; legacy VM archived.',
      createdAt: '2026-08-01T09:30:00Z',
      updatedAt: '2026-11-03T14:25:00Z',
    },
    {
      id: 'proj-001',
      code: 'CR-2026-001',
      name: 'Core Banking API Gateway Migration',
      projectStatus: 'Completed',
      brdDocument: [
        attach(
          'proj-001',
          'CR-2026-001',
          'Core Banking API Gateway Migration',
          'brdDocument',
          'BRD_API_Gateway_v2.0_Final.pdf',
          '2026-07-15T10:00:00Z'
        ),
        attach(
          'proj-001',
          'CR-2026-001',
          'Core Banking API Gateway Migration',
          'brdDocument',
          'BRD_API_Gateway_v1.0.pdf',
          '2026-07-11T09:00:00Z'
        ),
      ],
      manDays: 45,
      manDaysBreakdown: [
        attach(
          'proj-001',
          'CR-2026-001',
          'Core Banking API Gateway Migration',
          'manDaysBreakdown',
          'Effort_API_Gateway_45MD_Final.csv',
          '2026-07-16T14:15:00Z',
          45
        ),
      ],
      purchaseOrder: [
        attach(
          'proj-001',
          'CR-2026-001',
          'Core Banking API Gateway Migration',
          'purchaseOrder',
          'PO-2026-8841_API_Gateway.pdf',
          '2026-07-18T09:15:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'proj-001',
          'CR-2026-001',
          'Core Banking API Gateway Migration',
          'sdDocument',
          'SD_CR-2026-001_Gateway_v2.1.pdf',
          '2026-07-29T14:30:00Z'
        ),
        attach(
          'proj-001',
          'CR-2026-001',
          'Core Banking API Gateway Migration',
          'sdDocument',
          'SD_CR-2026-001_Gateway_v1.0.pdf',
          '2026-07-22T11:20:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-08-10',
      developmentStatus: 'Completed',
      testCases: [
        attach(
          'proj-001',
          'CR-2026-001',
          'Core Banking API Gateway Migration',
          'testCases',
          'UAT_TestCases_API_Gateway.csv',
          '2026-09-22T11:00:00Z'
        ),
      ],
      uatStatus: 'Signed Off',
      remarks: 'Deployed to production on 08 Oct. Post-release hypercare completed with zero P1 defects.',
      createdAt: '2026-07-10T08:00:00Z',
      updatedAt: '2026-10-12T16:40:00Z',
    },
  ];

  return { projects, documents };
}
