import {
  ChangeRequestRecord,
  DocumentAttachmentMeta,
  DocumentCategory,
  ProjectBucket,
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

function createSampleTestCasesCsv(crCode: string, crName: string): Blob {
  const rows = [
    'Test Case ID,CR Code,Scenario,Expected Result,Priority,Status',
    `TC-001,${crCode},Validate user access and role authorization,Authorized user accesses feature without errors,High,Passed`,
    `TC-002,${crCode},Verify primary workflow for ${crName},Transaction completes and audit log entry is recorded,Critical,Passed`,
    `TC-003,${crCode},Validate boundary inputs and mandatory field checks,System displays clear validation feedback,Medium,Passed`,
    `TC-004,${crCode},Verify integration error handling and retry logic,Graceful fallback message displayed and alert logged,High,Pending`,
    `TC-005,${crCode},Confirm regression on existing modules,No impact on legacy functionality,High,Passed`,
  ];
  return new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
}

function createEffortBreakdownCsv(crCode: string, totalMd: number): Blob {
  const analysis = Math.max(1, Math.round(totalMd * 0.15));
  const backend = Math.max(1, Math.round(totalMd * 0.4));
  const frontend = Math.max(1, Math.round(totalMd * 0.25));
  const qa = Math.max(1, Math.round(totalMd * 0.15));
  const deploy = Math.max(1, totalMd - analysis - backend - frontend - qa);

  const rows = [
    'Phase,CR Code,Resource Role,Estimated Man-Days,Notes',
    `Analysis & BRD,${crCode},Business Analyst,${analysis},Requirements workshop and impact assessment`,
    `Backend / API,${crCode},Senior Backend Engineer,${backend},Core services database schema and integration`,
    `Frontend / UI,${crCode},Frontend Engineer,${frontend},Screens validations and state integration`,
    `QA & UAT Support,${crCode},QA Engineer,${qa},Test pack authoring SIT and UAT defect triage`,
    `Deployment & Hypercare,${crCode},DevOps / Release,${deploy},Staging cutover and production release checklist`,
    `TOTAL,${crCode},All Streams,${analysis + backend + frontend + qa + deploy},Approved effort estimate`,
  ];
  return new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
}

export interface SampleSeedBundle {
  projectBuckets: ProjectBucket[];
  crs: ChangeRequestRecord[];
  documents: StoredDocumentRecord[];
}

export function buildSampleSeedData(): SampleSeedBundle {
  const documents: StoredDocumentRecord[] = [];
  let seq = 1;

  const projectBuckets: ProjectBucket[] = [
    {
      id: 'bucket-ptml',
      name: 'PTML',
      code: 'PTML',
      description: 'PTML GSM Flows, BVS & Core Telco Change Requests',
      createdAt: '2026-07-01T08:00:00Z',
      updatedAt: '2026-12-06T10:00:00Z',
    },
    {
      id: 'bucket-onic',
      name: 'ONIC',
      code: 'ONIC',
      description: 'ONIC Digital Telco Onboarding, Portal & Billing CRs',
      createdAt: '2026-07-15T08:00:00Z',
      updatedAt: '2026-12-05T15:00:00Z',
    },
    {
      id: 'bucket-jazz',
      name: 'JAZZ',
      code: 'JAZZ',
      description: 'JAZZ Retailer MDM, KYC & Settlement Enhancements',
      createdAt: '2026-08-01T08:00:00Z',
      updatedAt: '2026-12-04T09:50:00Z',
    },
    {
      id: 'bucket-erp',
      name: 'Enterprise Core',
      code: 'ERP',
      description: 'Internal ERP, HRMS, Audit & Data Warehouse CRs',
      createdAt: '2026-08-15T08:00:00Z',
      updatedAt: '2026-12-06T12:10:00Z',
    },
  ];

  const attach = (
    crId: string,
    projectName: string,
    crCode: string,
    crName: string,
    category: DocumentCategory,
    fileName: string,
    uploadedAt: string,
    totalMd = 20
  ): DocumentAttachmentMeta => {
    const id = `doc-${crId}-${category}-${seq++}`;
    let blob: Blob;
    let mimeType: string;

    if (category === 'manDaysBreakdown' && fileName.endsWith('.csv')) {
      blob = createEffortBreakdownCsv(crCode, totalMd);
      mimeType = 'text/csv';
    } else if (fileName.endsWith('.csv')) {
      blob = createSampleTestCasesCsv(crCode, crName);
      mimeType = 'text/csv';
    } else {
      const labelMap: Record<DocumentCategory, string> = {
        brdDocument: 'Business Requirements Document (BRD)',
        manDaysBreakdown: 'Effort Estimation Breakdown',
        purchaseOrder: 'Purchase Order Reference',
        sdDocument: 'Solution Design (SD) Specification',
        testCases: 'UAT Test Cases Pack',
      };
      blob = createSamplePdfBlob(`${labelMap[category]} - ${crCode}`, [
        `Project: ${projectName}`,
        `Change Request: ${crName} (${crCode})`,
        `Document File: ${fileName}`,
        `Uploaded Date: ${uploadedAt.slice(0, 10)}`,
        '----------------------------------------------------------------------',
        'Sample prototype document persisted locally in browser IndexedDB.',
        'Multiple versions can be attached, previewed, downloaded, or removed',
        'directly from the CR Tracker, Form, or CR Details screens.',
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

    documents.push({ ...meta, crId, blob });
    return meta;
  };

  const crs: ChangeRequestRecord[] = [
    // === PTML (4 CRs) ===
    {
      id: 'cr-ptml-004',
      projectId: 'bucket-ptml',
      code: 'PTML-CR-004',
      name: 'BVS Biometric SIM Issuance UI Revamp',
      crStatus: 'Not Started',
      brdDocument: [
        attach(
          'cr-ptml-004',
          'PTML',
          'PTML-CR-004',
          'BVS Biometric SIM Issuance UI Revamp',
          'brdDocument',
          'BRD_PTML_BVS_UI_v1.1.pdf',
          '2026-12-06T10:15:00Z'
        ),
        attach(
          'cr-ptml-004',
          'PTML',
          'PTML-CR-004',
          'BVS Biometric SIM Issuance UI Revamp',
          'brdDocument',
          'BRD_PTML_BVS_UI_v1.0.pdf',
          '2026-12-03T09:00:00Z'
        ),
      ],
      manDays: 22,
      manDaysBreakdown: [
        attach(
          'cr-ptml-004',
          'PTML',
          'PTML-CR-004',
          'BVS Biometric SIM Issuance UI Revamp',
          'manDaysBreakdown',
          'Effort_PTML_BVS_22MD.csv',
          '2026-12-06T11:30:00Z',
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
      remarks: 'Commercial effort (22 MD) approved by PTML Business. Awaiting Procurement PO.',
      createdAt: '2026-12-06T09:20:00Z',
      updatedAt: '2026-12-06T12:10:00Z',
    },
    {
      id: 'cr-ptml-003',
      projectId: 'bucket-ptml',
      code: 'PTML-CR-003',
      name: 'GSM Geo-Fencing Validation for Retailer Sales',
      crStatus: 'In Progress',
      brdDocument: [
        attach(
          'cr-ptml-003',
          'PTML',
          'PTML-CR-003',
          'GSM Geo-Fencing Validation for Retailer Sales',
          'brdDocument',
          'BRD_PTML_GeoFencing_v1.2.pdf',
          '2026-11-18T10:00:00Z'
        ),
      ],
      manDays: 34,
      manDaysBreakdown: [
        attach(
          'cr-ptml-003',
          'PTML',
          'PTML-CR-003',
          'GSM Geo-Fencing Validation for Retailer Sales',
          'manDaysBreakdown',
          'Effort_PTML_GeoFencing_34MD.csv',
          '2026-11-19T14:20:00Z',
          34
        ),
      ],
      purchaseOrder: [
        attach(
          'cr-ptml-003',
          'PTML',
          'PTML-CR-003',
          'GSM Geo-Fencing Validation for Retailer Sales',
          'purchaseOrder',
          'PO-PTML-9081_GeoFence.pdf',
          '2026-11-21T11:30:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'cr-ptml-003',
          'PTML',
          'PTML-CR-003',
          'GSM Geo-Fencing Validation for Retailer Sales',
          'sdDocument',
          'SD_PTML_GeoFence_v1.1_Revised.pdf',
          '2026-12-02T16:00:00Z'
        ),
        attach(
          'cr-ptml-003',
          'PTML',
          'PTML-CR-003',
          'GSM Geo-Fencing Validation for Retailer Sales',
          'sdDocument',
          'SD_PTML_GeoFence_v1.0_Draft.pdf',
          '2026-11-27T13:15:00Z'
        ),
      ],
      sdStatus: 'In Review',
      devKickOffDate: null,
      developmentStatus: 'Not Started',
      testCases: [],
      uatStatus: 'Not Started',
      remarks: 'SD v1.1 shared with PTML Solutions & Security team; minor GPS tolerance query open.',
      createdAt: '2026-11-18T09:00:00Z',
      updatedAt: '2026-12-05T17:00:00Z',
    },
    {
      id: 'cr-ptml-002',
      projectId: 'bucket-ptml',
      code: 'PTML-CR-002',
      name: 'Handler Creation & Approval Workflow Automation',
      crStatus: 'In Progress',
      brdDocument: [
        attach(
          'cr-ptml-002',
          'PTML',
          'PTML-CR-002',
          'Handler Creation & Approval Workflow Automation',
          'brdDocument',
          'BRD_PTML_Handler_Workflow_v1.0.pdf',
          '2026-10-12T10:15:00Z'
        ),
      ],
      manDays: 28,
      manDaysBreakdown: [
        attach(
          'cr-ptml-002',
          'PTML',
          'PTML-CR-002',
          'Handler Creation & Approval Workflow Automation',
          'manDaysBreakdown',
          'Effort_PTML_Handler_28MD.csv',
          '2026-10-14T11:00:00Z',
          28
        ),
      ],
      purchaseOrder: [
        attach(
          'cr-ptml-002',
          'PTML',
          'PTML-CR-002',
          'Handler Creation & Approval Workflow Automation',
          'purchaseOrder',
          'PO-PTML-8955_Handler.pdf',
          '2026-10-18T08:40:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'cr-ptml-002',
          'PTML',
          'PTML-CR-002',
          'Handler Creation & Approval Workflow Automation',
          'sdDocument',
          'SD_PTML_Handler_v1.3_Signed.pdf',
          '2026-11-01T12:00:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-11-09',
      developmentStatus: 'Completed',
      testCases: [
        attach(
          'cr-ptml-002',
          'PTML',
          'PTML-CR-002',
          'Handler Creation & Approval Workflow Automation',
          'testCases',
          'TC_PTML_Handler_UAT_v2.csv',
          '2026-12-03T16:15:00Z'
        ),
        attach(
          'cr-ptml-002',
          'PTML',
          'PTML-CR-002',
          'Handler Creation & Approval Workflow Automation',
          'testCases',
          'TC_PTML_Handler_UAT_v1.csv',
          '2026-11-28T10:00:00Z'
        ),
      ],
      uatStatus: 'Pending UAT',
      remarks: 'SIT signed off. Staging credentials shared with PTML Operations for UAT execution.',
      createdAt: '2026-10-10T09:15:00Z',
      updatedAt: '2026-12-06T10:30:00Z',
    },
    {
      id: 'cr-ptml-001',
      projectId: 'bucket-ptml',
      code: 'PTML-CR-001',
      name: 'Core GSM Provisioning API Gateway Upgrade',
      crStatus: 'Completed',
      brdDocument: [
        attach(
          'cr-ptml-001',
          'PTML',
          'PTML-CR-001',
          'Core GSM Provisioning API Gateway Upgrade',
          'brdDocument',
          'BRD_PTML_GSM_Gateway_v2.0.pdf',
          '2026-07-15T10:00:00Z'
        ),
      ],
      manDays: 45,
      manDaysBreakdown: [
        attach(
          'cr-ptml-001',
          'PTML',
          'PTML-CR-001',
          'Core GSM Provisioning API Gateway Upgrade',
          'manDaysBreakdown',
          'Effort_PTML_Gateway_45MD.csv',
          '2026-07-16T14:15:00Z',
          45
        ),
      ],
      purchaseOrder: [
        attach(
          'cr-ptml-001',
          'PTML',
          'PTML-CR-001',
          'Core GSM Provisioning API Gateway Upgrade',
          'purchaseOrder',
          'PO-PTML-8841_Gateway.pdf',
          '2026-07-18T09:15:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'cr-ptml-001',
          'PTML',
          'PTML-CR-001',
          'Core GSM Provisioning API Gateway Upgrade',
          'sdDocument',
          'SD_PTML_Gateway_v2.1.pdf',
          '2026-07-29T14:30:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-08-10',
      developmentStatus: 'Completed',
      testCases: [
        attach(
          'cr-ptml-001',
          'PTML',
          'PTML-CR-001',
          'Core GSM Provisioning API Gateway Upgrade',
          'testCases',
          'TC_PTML_Gateway_Signoff.csv',
          '2026-09-22T11:00:00Z'
        ),
      ],
      uatStatus: 'Signed Off',
      remarks: 'Deployed to production on 08 Oct. Post-release hypercare completed with zero P1 defects.',
      createdAt: '2026-07-10T08:00:00Z',
      updatedAt: '2026-10-12T16:40:00Z',
    },

    // === ONIC (3 CRs) ===
    {
      id: 'cr-onic-003',
      projectId: 'bucket-onic',
      code: 'ONIC-CR-003',
      name: 'eSIM Instant Activation & QR Provisioning',
      crStatus: 'In Progress',
      brdDocument: [
        attach(
          'cr-onic-003',
          'ONIC',
          'ONIC-CR-003',
          'eSIM Instant Activation & QR Provisioning',
          'brdDocument',
          'BRD_ONIC_eSIM_v1.0.pdf',
          '2026-11-22T11:20:00Z'
        ),
      ],
      manDays: 40,
      manDaysBreakdown: [
        attach(
          'cr-onic-003',
          'ONIC',
          'ONIC-CR-003',
          'eSIM Instant Activation & QR Provisioning',
          'manDaysBreakdown',
          'Effort_ONIC_eSIM_40MD.csv',
          '2026-11-23T09:00:00Z',
          40
        ),
      ],
      purchaseOrder: [
        attach(
          'cr-onic-003',
          'ONIC',
          'ONIC-CR-003',
          'eSIM Instant Activation & QR Provisioning',
          'purchaseOrder',
          'PO-ONIC-9072_eSIM.pdf',
          '2026-11-25T09:30:00Z'
        ),
      ],
      sdDocument: [],
      sdStatus: 'In Preparation',
      devKickOffDate: null,
      developmentStatus: 'Not Started',
      testCases: [],
      uatStatus: 'Not Started',
      remarks: 'PO received. Solution Architect drafting SM-DP+ callback & QR generation sequence.',
      createdAt: '2026-11-22T08:45:00Z',
      updatedAt: '2026-12-05T15:15:00Z',
    },
    {
      id: 'cr-onic-002',
      projectId: 'bucket-onic',
      code: 'ONIC-CR-002',
      name: 'Customer Portal SSO & MFA Rollout',
      crStatus: 'In Progress',
      brdDocument: [
        attach(
          'cr-onic-002',
          'ONIC',
          'ONIC-CR-002',
          'Customer Portal SSO & MFA Rollout',
          'brdDocument',
          'BRD_ONIC_Portal_SSO_v1.3.pdf',
          '2026-09-20T10:00:00Z'
        ),
      ],
      manDays: 32,
      manDaysBreakdown: [
        attach(
          'cr-onic-002',
          'ONIC',
          'ONIC-CR-002',
          'Customer Portal SSO & MFA Rollout',
          'manDaysBreakdown',
          'Effort_ONIC_SSO_32MD.csv',
          '2026-09-22T12:15:00Z',
          32
        ),
      ],
      purchaseOrder: [
        attach(
          'cr-onic-002',
          'ONIC',
          'ONIC-CR-002',
          'Customer Portal SSO & MFA Rollout',
          'purchaseOrder',
          'PO-ONIC-8904_SSO.pdf',
          '2026-09-24T10:20:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'cr-onic-002',
          'ONIC',
          'ONIC-CR-002',
          'Customer Portal SSO & MFA Rollout',
          'sdDocument',
          'SD_ONIC_SSO_MFA_v1.4.pdf',
          '2026-10-08T13:45:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-10-19',
      developmentStatus: 'Code Review',
      testCases: [
        attach(
          'cr-onic-002',
          'ONIC',
          'ONIC-CR-002',
          'Customer Portal SSO & MFA Rollout',
          'testCases',
          'TC_ONIC_SSO_MFA.csv',
          '2026-12-01T15:30:00Z'
        ),
      ],
      uatStatus: 'Pending UAT',
      remarks: 'Code review closing this week; InfoSec & ONIC Digital UAT scheduled for Monday.',
      createdAt: '2026-09-18T09:00:00Z',
      updatedAt: '2026-12-04T11:20:00Z',
    },
    {
      id: 'cr-onic-001',
      projectId: 'bucket-onic',
      code: 'ONIC-CR-001',
      name: 'Tiered Data Bundle Promo Engine',
      crStatus: 'On Hold',
      brdDocument: [
        attach(
          'cr-onic-001',
          'ONIC',
          'ONIC-CR-001',
          'Tiered Data Bundle Promo Engine',
          'brdDocument',
          'BRD_ONIC_Promo_v1.0.pdf',
          '2026-09-04T11:30:00Z'
        ),
      ],
      manDays: 26,
      manDaysBreakdown: [
        attach(
          'cr-onic-001',
          'ONIC',
          'ONIC-CR-001',
          'Tiered Data Bundle Promo Engine',
          'manDaysBreakdown',
          'Effort_ONIC_Promo_26MD.csv',
          '2026-09-08T10:00:00Z',
          26
        ),
      ],
      purchaseOrder: [
        attach(
          'cr-onic-001',
          'ONIC',
          'ONIC-CR-001',
          'Tiered Data Bundle Promo Engine',
          'purchaseOrder',
          'PO-ONIC-8890_Promo.pdf',
          '2026-09-10T10:15:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'cr-onic-001',
          'ONIC',
          'ONIC-CR-001',
          'Tiered Data Bundle Promo Engine',
          'sdDocument',
          'SD_ONIC_Promo_v1.1.pdf',
          '2026-10-03T14:00:00Z'
        ),
      ],
      sdStatus: 'In Review',
      devKickOffDate: null,
      developmentStatus: 'On Hold',
      testCases: [],
      uatStatus: 'Not Started',
      remarks: 'Paused pending Q1 pricing policy revision from Commercial team.',
      createdAt: '2026-09-02T09:00:00Z',
      updatedAt: '2026-11-20T16:30:00Z',
    },

    // === JAZZ (3 CRs) ===
    {
      id: 'cr-jazz-003',
      projectId: 'bucket-jazz',
      code: 'JAZZ-CR-003',
      name: 'Cash-In / Cash-Out Fraud Velocity Limits',
      crStatus: 'In Progress',
      brdDocument: [
        attach(
          'cr-jazz-003',
          'JAZZ',
          'JAZZ-CR-003',
          'Cash-In / Cash-Out Fraud Velocity Limits',
          'brdDocument',
          'BRD_JAZZ_CICO_Limits_v1.0.pdf',
          '2026-11-12T10:00:00Z'
        ),
      ],
      manDays: 24,
      manDaysBreakdown: [
        attach(
          'cr-jazz-003',
          'JAZZ',
          'JAZZ-CR-003',
          'Cash-In / Cash-Out Fraud Velocity Limits',
          'manDaysBreakdown',
          'Effort_JAZZ_CICO_24MD.csv',
          '2026-11-13T14:20:00Z',
          24
        ),
      ],
      purchaseOrder: [
        attach(
          'cr-jazz-003',
          'JAZZ',
          'JAZZ-CR-003',
          'Cash-In / Cash-Out Fraud Velocity Limits',
          'purchaseOrder',
          'PO-JAZZ-9088_CICO.pdf',
          '2026-11-15T11:30:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'cr-jazz-003',
          'JAZZ',
          'JAZZ-CR-003',
          'Cash-In / Cash-Out Fraud Velocity Limits',
          'sdDocument',
          'SD_JAZZ_CICO_Signed_v1.0.pdf',
          '2026-11-29T16:00:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-12-08',
      developmentStatus: 'Not Started',
      testCases: [],
      uatStatus: 'Not Started',
      remarks: 'SD formally signed off by Risk & Compliance. Backend squad starting Sprint 1.',
      createdAt: '2026-11-10T14:00:00Z',
      updatedAt: '2026-12-06T17:00:00Z',
    },
    {
      id: 'cr-jazz-002',
      projectId: 'bucket-jazz',
      code: 'JAZZ-CR-002',
      name: 'Retailer MDM Device Telemetry Sync',
      crStatus: 'In Progress',
      brdDocument: [
        attach(
          'cr-jazz-002',
          'JAZZ',
          'JAZZ-CR-002',
          'Retailer MDM Device Telemetry Sync',
          'brdDocument',
          'BRD_JAZZ_MDM_Telemetry_v1.0.pdf',
          '2026-10-05T09:40:00Z'
        ),
      ],
      manDays: 30,
      manDaysBreakdown: [
        attach(
          'cr-jazz-002',
          'JAZZ',
          'JAZZ-CR-002',
          'Retailer MDM Device Telemetry Sync',
          'manDaysBreakdown',
          'Effort_JAZZ_MDM_30MD.csv',
          '2026-10-07T14:00:00Z',
          30
        ),
      ],
      purchaseOrder: [
        attach(
          'cr-jazz-002',
          'JAZZ',
          'JAZZ-CR-002',
          'Retailer MDM Device Telemetry Sync',
          'purchaseOrder',
          'PO-JAZZ-8960_MDM.pdf',
          '2026-10-09T11:05:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'cr-jazz-002',
          'JAZZ',
          'JAZZ-CR-002',
          'Retailer MDM Device Telemetry Sync',
          'sdDocument',
          'SD_JAZZ_MDM_v1.2.pdf',
          '2026-10-22T15:10:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-11-02',
      developmentStatus: 'In Progress',
      testCases: [],
      uatStatus: 'Not Started',
      remarks: 'Sprint 2 underway (65% complete). QA drafting device offline-queue test suite.',
      createdAt: '2026-10-03T10:30:00Z',
      updatedAt: '2026-12-05T14:00:00Z',
    },
    {
      id: 'cr-jazz-001',
      projectId: 'bucket-jazz',
      code: 'JAZZ-CR-001',
      name: 'Agent Commission Settlement Reconciliation',
      crStatus: 'In Progress',
      brdDocument: [
        attach(
          'cr-jazz-001',
          'JAZZ',
          'JAZZ-CR-001',
          'Agent Commission Settlement Reconciliation',
          'brdDocument',
          'BRD_JAZZ_Settlement_v1.0.pdf',
          '2026-10-22T09:30:00Z'
        ),
      ],
      manDays: 16,
      manDaysBreakdown: [
        attach(
          'cr-jazz-001',
          'JAZZ',
          'JAZZ-CR-001',
          'Agent Commission Settlement Reconciliation',
          'manDaysBreakdown',
          'Effort_JAZZ_Settlement_16MD.csv',
          '2026-10-23T15:00:00Z',
          16
        ),
      ],
      purchaseOrder: [
        attach(
          'cr-jazz-001',
          'JAZZ',
          'JAZZ-CR-001',
          'Agent Commission Settlement Reconciliation',
          'purchaseOrder',
          'PO-JAZZ-9031_Settlement.pdf',
          '2026-10-24T09:45:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'cr-jazz-001',
          'JAZZ',
          'JAZZ-CR-001',
          'Agent Commission Settlement Reconciliation',
          'sdDocument',
          'SD_JAZZ_Settlement_v1.0.pdf',
          '2026-11-04T10:30:00Z'
        ),
      ],
      sdStatus: 'Signed Off',
      devKickOffDate: '2026-11-10',
      developmentStatus: 'Completed',
      testCases: [
        attach(
          'cr-jazz-001',
          'JAZZ',
          'JAZZ-CR-001',
          'Agent Commission Settlement Reconciliation',
          'testCases',
          'TC_JAZZ_Settlement_UAT.csv',
          '2026-11-28T13:20:00Z'
        ),
      ],
      uatStatus: 'In Progress',
      remarks: 'Finance team validating 14 of 18 settlement edge cases. Target sign-off this Friday.',
      createdAt: '2026-09-25T08:00:00Z',
      updatedAt: '2026-12-07T09:15:00Z',
    },

    // === Enterprise Core (2 CRs) ===
    {
      id: 'cr-erp-002',
      projectId: 'bucket-erp',
      code: 'ERP-CR-002',
      name: 'Data Warehouse Daily ETL Partitioning',
      crStatus: 'Not Started',
      brdDocument: [
        attach(
          'cr-erp-002',
          'Enterprise Core',
          'ERP-CR-002',
          'Data Warehouse Daily ETL Partitioning',
          'brdDocument',
          'BRD_DW_ETL_Partitioning_v1.0.pdf',
          '2026-12-05T10:15:00Z'
        ),
      ],
      manDays: 15,
      manDaysBreakdown: [
        attach(
          'cr-erp-002',
          'Enterprise Core',
          'ERP-CR-002',
          'Data Warehouse Daily ETL Partitioning',
          'manDaysBreakdown',
          'Effort_DW_ETL_15MD.csv',
          '2026-12-05T11:40:00Z',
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
      createdAt: '2026-12-05T09:20:00Z',
      updatedAt: '2026-12-06T12:10:00Z',
    },
    {
      id: 'cr-erp-001',
      projectId: 'bucket-erp',
      code: 'ERP-CR-001',
      name: 'Legacy SSRS Reporting Server Decommission',
      crStatus: 'Completed',
      brdDocument: [
        attach(
          'cr-erp-001',
          'Enterprise Core',
          'ERP-CR-001',
          'Legacy SSRS Reporting Server Decommission',
          'brdDocument',
          'BRD_Reporting_Decomm_v1.0.pdf',
          '2026-08-03T09:20:00Z'
        ),
      ],
      manDays: 20,
      manDaysBreakdown: [
        attach(
          'cr-erp-001',
          'Enterprise Core',
          'ERP-CR-001',
          'Legacy SSRS Reporting Server Decommission',
          'manDaysBreakdown',
          'Effort_Report_Decomm_20MD.csv',
          '2026-08-04T15:00:00Z',
          20
        ),
      ],
      purchaseOrder: [
        attach(
          'cr-erp-001',
          'Enterprise Core',
          'ERP-CR-001',
          'Legacy SSRS Reporting Server Decommission',
          'purchaseOrder',
          'PO-ERP-8812_Report_Decomm.pdf',
          '2026-08-05T11:00:00Z'
        ),
      ],
      sdDocument: [
        attach(
          'cr-erp-001',
          'Enterprise Core',
          'ERP-CR-001',
          'Legacy SSRS Reporting Server Decommission',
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
          'cr-erp-001',
          'Enterprise Core',
          'ERP-CR-001',
          'Legacy SSRS Reporting Server Decommission',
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
  ];

  return { projectBuckets, crs, documents };
}
