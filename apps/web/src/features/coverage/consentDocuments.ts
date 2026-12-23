import type { ConsentKind } from '@ehim/contracts'

export interface ConsentDocumentMeta {
  kind: ConsentKind
  version: string
  title: string
}

export interface ConsentDocumentSection {
  heading: string
  body: string
}

export const CONSENT_DOCUMENTS: ConsentDocumentMeta[] = [
  { kind: 'TERMS_OF_SERVICE', version: '1.0', title: 'Terms of Service' },
  { kind: 'PRIVACY_NOTICE', version: '2.1', title: 'Privacy Notice' },
  { kind: 'HEALTH_DATA_PROCESSING', version: '1.0', title: 'Health Data Processing Consent' },
]

export const CONSENT_DOCUMENT_CONTENT: Record<ConsentKind, ConsentDocumentSection[]> = {
  TERMS_OF_SERVICE: [
    {
      heading: '1. Acceptance of terms',
      body: 'By checking the consent box and enrolling in a health plan, you agree to these Terms of Service and the plan terms shown at quote time. If you do not agree, do not enroll.',
    },
    {
      heading: '2. Coverage and premiums',
      body: 'Coverage is subject to the plan rules, waiting periods, exclusions, and premium shown in your quote. Premiums are payable in INR and include applicable taxes as itemised on the quote.',
    },
    {
      heading: '3. Claims',
      body: 'Claims are subject to verification, policy conditions, and applicable regulations. Submission of a claim does not guarantee approval or settlement.',
    },
    {
      heading: '4. Cancellation and renewal',
      body: 'You may cancel coverage in accordance with the plan terms. Renewal is offered subject to eligibility, plan availability, and any underwriting decision.',
    },
    {
      heading: '5. Governing law',
      body: 'These terms are governed by the laws of India. Disputes are subject to the jurisdiction of the competent courts in India.',
    },
  ],
  PRIVACY_NOTICE: [
    {
      heading: '1. Data we collect',
      body: 'We collect your profile details, contact information, covered dependent details, quote and enrollment records, and claims data needed to operate the platform.',
    },
    {
      heading: '2. How we use data',
      body: 'Your data is used to generate quotes, administer coverage, process claims, prevent fraud, and meet regulatory obligations.',
    },
    {
      heading: '3. Sharing',
      body: 'Data is shared only with service providers and partners strictly as needed (for example, insurers, reinsurers, and regulators). We do not sell personal data.',
    },
    {
      heading: '4. Your rights',
      body: 'You may request access, correction, or deletion of your personal data where permitted by applicable law, by contacting support through your account.',
    },
    {
      heading: '5. Security and retention',
      body: 'We apply reasonable technical and organisational safeguards and retain data only as long as required for the purposes above or by law.',
    },
  ],
  HEALTH_DATA_PROCESSING: [
    {
      heading: '1. Purpose',
      body: 'You consent to the processing of your health-related data — including medical claims, diagnoses, treatment details, and related documents — for insurance purposes.',
    },
    {
      heading: '2. What is processed',
      body: 'This includes claims submissions, supporting medical documents, provider information, and health details used for eligibility checks, underwriting, claims assessment, and fraud prevention.',
    },
    {
      heading: '3. Legal basis',
      body: 'Processing is based on your explicit consent and on the legal obligations applicable to health insurance in India.',
    },
    {
      heading: '4. Sharing with third parties',
      body: 'Health data may be shared with insurers, reinsurers, Third-Party Administrators (TPAs), hospitals and providers involved in your care, and regulators, only as needed for claims and compliance.',
    },
    {
      heading: '5. Withdrawal of consent',
      body: 'You may withdraw this consent at any time. Withdrawal does not affect processing already carried out, and may limit our ability to administer your coverage and claims.',
    },
  ],
}
