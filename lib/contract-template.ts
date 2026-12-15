import { formatIST } from "@/lib/ist";
// No server-only imports here (no `db`) — this is shared between the
// Contracts server action, the onboarding action and the client-side
// "insert standard template" button in NewContractForm, so it must stay
// safe to bundle for the browser.
//
// The standard School Subscription Agreement (Nayan, 2026-12-15: "a real
// school contract template with all terms and conditions"). The text is
// saved on the contract and stays editable while the contract is a draft.
// Headings are lines like "1. DEFINITIONS" or "SCHEDULE A ..." — the PDF
// (lib/contract-pdf.tsx) prints those in bold.

const CYCLE_LABEL: Record<string, string> = { MONTHLY: "monthly", QUARTERLY: "quarterly", YEARLY: "yearly", NONE: "one-time" };
const BILLS_PER_YEAR: Record<string, number> = { MONTHLY: 12, QUARTERLY: 4, YEARLY: 1 };
const PERIOD_NOUN: Record<string, string> = { MONTHLY: "month", QUARTERLY: "quarter", YEARLY: "year" };

function displayDate(d: Date): string {
  return formatIST(d, { day: "2-digit", month: "long", year: "numeric" });
}

// Deliberately "Rs." rather than the ₹ glyph (lib/format.ts's formatINR) —
// this text is persisted to the database and printed with a PDF font that
// has no ₹ glyph, and a legal document should spell out the exact amount.
function displayAmount(n: number): string {
  return `Rs. ${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export type ContractTemplateParams = {
  schoolName: string;
  billingCycle: string;
  annualFee: number;
  startDate: Date;
  endDate: Date;
  /** Per-student pricing (onboarding form). When absent the fee reads as a flat yearly fee. */
  pricePerStudent?: number | null;
  studentCount?: number | null;
  /** Optional school details printed in the parties clause. */
  schoolAddress?: string | null;
  board?: string | null;
  affiliationNumber?: string | null;
  principalName?: string | null;
};

/** Standard School Subscription Agreement, filled in from the deal terms — the starting point for a contract's editable body text. */
export function buildContractTemplate(params: ContractTemplateParams): string {
  const { schoolName, billingCycle, annualFee, startDate, endDate } = params;
  const cycle = CYCLE_LABEL[billingCycle] ?? billingCycle.toLowerCase();
  const bills = BILLS_PER_YEAR[billingCycle] ?? 1;
  const perBill = Math.round((annualFee / bills) * 100) / 100;
  const noun = PERIOD_NOUN[billingCycle] ?? "period";
  const perStudent = params.pricePerStudent && params.studentCount ? { price: params.pricePerStudent, count: params.studentCount } : null;

  const schoolDetails = [
    params.schoolAddress ? `having its address at ${params.schoolAddress}` : null,
    params.board ? `affiliated to ${params.board}${params.affiliationNumber ? ` (affiliation no. ${params.affiliationNumber})` : ""}` : null,
    params.principalName ? `represented by its Principal, ${params.principalName}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  const feeClause = perStudent
    ? `4.1 The School shall pay a subscription fee of ${displayAmount(perStudent.price)} per student per year (the "Per-Student Fee") for ${perStudent.count.toLocaleString("en-IN")} students (the "Contracted Student Count"), being a total of ${displayAmount(annualFee)} per year (the "Annual Fee").`
    : `4.1 The School shall pay a subscription fee of ${displayAmount(annualFee)} per year (the "Annual Fee").`;

  const studentCountSection = perStudent
    ? `
5. STUDENT COUNT AND ADJUSTMENTS
5.1 The Annual Fee is based on the Contracted Student Count. The number of students is the number of students with an active record in the Platform.
5.2 If, at any time during the Term, the number of active students exceeds the Contracted Student Count, Vidya Yati may invoice the additional students at the Per-Student Fee, on a pro-rata basis for the remaining part of the current year of the Term, and the Contracted Student Count shall be increased accordingly.
5.3 A reduction in the number of students during the Term shall not reduce the Annual Fee for that year. The Parties may agree a revised Contracted Student Count in writing for any renewal.
5.4 Records of students who have left the School may be kept in the Platform for the School's records and do not count as active students.
`
    : `
5. STUDENT NUMBERS
5.1 The Annual Fee is fixed for the Term and does not depend on the number of students, unless the Parties agree otherwise in writing.
`;

  return `SCHOOL SUBSCRIPTION AGREEMENT

This School Subscription Agreement (the "Agreement") is made on the date it is signed by both Parties below,

BETWEEN

Vidya Yati, the provider of the Vidya Yati school management platform ("Vidya Yati", which expression includes its successors and permitted assigns), of the one part;

AND

${schoolName}${schoolDetails ? `, ${schoolDetails}` : ""} (the "School", which expression includes its management, trust or society, and their successors and permitted assigns), of the other part.

Vidya Yati and the School are each a "Party" and together the "Parties".

WHEREAS Vidya Yati provides an online school management platform, and the School wishes to use that platform to manage its academic, administrative and financial operations, the Parties agree as follows.

1. DEFINITIONS
1.1 "Platform" means the Vidya Yati school management software, accessed through the web and mobile browsers, including its updates and any modules enabled for the School.
1.2 "Authorised Users" means the School's administrators, teachers, non-teaching staff, students, parents and guardians to whom the School gives a login.
1.3 "School Data" means all information entered into or uploaded to the Platform by or for the School, including student, parent, staff, academic, attendance, examination and fee records.
1.4 "Personal Data" has the meaning given to it in the Digital Personal Data Protection Act, 2023, and includes the personal data of children.
1.5 "Term" means the period set out in Clause 3.
1.6 "Academic Year" means the School's academic year as set up in the Platform.

2. SCOPE OF SERVICES
2.1 Vidya Yati grants the School a non-exclusive, non-transferable right, during the Term, for its Authorised Users to access and use the Platform for the School's own educational and administrative purposes.
2.2 The services include, as enabled for the School's account: student information and admissions, attendance, timetable, academics and examinations, report cards and certificates, fee management and receipts, staff and payroll records, communication with parents, transport, library, hostel and inventory modules, and reports.
2.3 Vidya Yati shall host, operate and maintain the Platform, and may improve, update or change its features from time to time, provided that no change materially reduces the core functions the School has subscribed to during the Term.
2.4 Any customisation, data migration beyond the standard onboarding, on-site training or integration with third-party systems is outside this Agreement unless agreed in writing, and may be charged separately.

3. TERM AND RENEWAL
3.1 This Agreement takes effect on ${displayDate(startDate)} and continues until ${displayDate(endDate)} (the "Term"), unless terminated earlier under Clause 18.
3.2 The Parties may renew this Agreement for a further term by signing a renewal or a new agreement. Vidya Yati shall inform the School of any change to the fees for a renewal at least thirty (30) days before the end of the Term.
3.3 If the School continues to use the Platform after the end of the Term without a renewal, this Agreement continues on the same terms, billed ${cycle}, until either Party gives thirty (30) days' written notice.

4. SUBSCRIPTION FEES
${feeClause}
4.2 The Annual Fee is billed on a ${cycle} basis, in ${bills === 1 ? "one instalment" : `${bills} equal instalments`} of ${displayAmount(perBill)} per ${noun}.
4.3 All fees are exclusive of Goods and Services Tax (GST) and any other applicable taxes, which shall be charged additionally at the rates in force on the date of invoice.
4.4 The fees are fixed for the Term and shall not be increased during the Term, except as provided in Clause 5.
${studentCountSection}
6. INVOICING AND PAYMENT
6.1 Vidya Yati shall issue an invoice for each instalment. The School shall pay each invoice in full by the due date stated on it.
6.2 Payment may be made by bank transfer (NEFT, RTGS or IMPS), UPI or cheque, to the account given on the invoice. The School shall quote the invoice number with each payment.
6.3 If any amount remains unpaid fifteen (15) days after its due date, Vidya Yati may send the School a written reminder. If it remains unpaid thirty (30) days after the due date, Vidya Yati may suspend access under Clause 17 until the amount is paid.
6.4 Any dispute about an invoice must be raised in writing within fifteen (15) days of receiving it. The School shall pay the undisputed part by the due date.
6.5 Fees once paid are not refundable, except as set out in Clause 18.5.

7. ONBOARDING, TRAINING AND SUPPORT
7.1 Vidya Yati shall set up the School's account, create the School Administrator login, and assist the School with importing its existing student and staff data in the standard formats provided by Vidya Yati.
7.2 Vidya Yati shall provide online training for the School's administrators and staff at the start of the Term, and user guides for the Platform.
7.3 Vidya Yati shall provide support by email and phone on working days during normal business hours. Issues that stop the School from using the Platform shall be given the highest priority.

8. SERVICE AVAILABILITY, MAINTENANCE AND BACKUPS
8.1 Vidya Yati shall use reasonable efforts to keep the Platform available at all times, except for planned maintenance and events outside its reasonable control.
8.2 Planned maintenance shall, as far as possible, be carried out outside school hours, with advance notice to the School.
8.3 Vidya Yati shall take regular backups of School Data and maintain procedures to restore it in the event of a failure.

9. RESPONSIBILITIES OF THE SCHOOL
9.1 The School shall appoint at least one School Administrator who manages the School's Authorised Users and their access rights.
9.2 The School is responsible for the accuracy and lawfulness of the School Data it enters, and for obtaining all consents required by law, including verifiable consent of parents or lawful guardians for the processing of children's Personal Data.
9.3 The School shall ensure that its Authorised Users keep their login details confidential, and shall promptly inform Vidya Yati of any unauthorised use of an account.
9.4 The School shall not, and shall ensure its Authorised Users do not: (a) copy, resell or sub-license the Platform; (b) attempt to access other schools' data or the Platform's source code; (c) upload unlawful, harmful or infringing content; or (d) interfere with the security or operation of the Platform.

10. STUDENT DATA AND DATA PROTECTION
10.1 The School is the Data Fiduciary for the Personal Data in the School Data, and Vidya Yati processes that Personal Data only on behalf of the School as its Data Processor, within the meaning of the Digital Personal Data Protection Act, 2023.
10.2 Vidya Yati shall process Personal Data only to provide the services under this Agreement and on the School's documented instructions, and shall not sell, rent or use it for any other purpose.
10.3 Vidya Yati shall not carry out tracking, behavioural monitoring or targeted advertising directed at children, and shall not use children's Personal Data in any way likely to harm their well-being.
10.4 Vidya Yati shall maintain reasonable security safeguards, including access controls, encryption of data in transit, and role-based access, so that staff see only the data their role allows.
10.5 Vidya Yati may use reputable third-party hosting and infrastructure providers to operate the Platform, bound by confidentiality and security obligations no less protective than this Agreement.
10.6 Vidya Yati shall inform the School without undue delay after becoming aware of any personal data breach affecting the School Data, and shall co-operate with the School in meeting its obligations to notify the Data Protection Board of India and affected persons.
10.7 Vidya Yati shall assist the School, where reasonably possible, in responding to requests from parents, guardians, students or staff to access, correct or erase their Personal Data.

11. OWNERSHIP, EXPORT AND DELETION OF SCHOOL DATA
11.1 The School Data belongs to the School. Nothing in this Agreement transfers ownership of the School Data to Vidya Yati.
11.2 During the Term, the School may export its data using the reports and export functions of the Platform.
11.3 On expiry or termination, Vidya Yati shall, on the School's written request made within thirty (30) days, provide an export of the School Data in a commonly used format. After that period Vidya Yati shall delete the School Data from the Platform within a reasonable time, except where it must keep any data by law.

12. CONFIDENTIALITY
12.1 Each Party shall keep confidential all non-public information received from the other Party under this Agreement, and use it only for the purposes of this Agreement.
12.2 This Clause does not apply to information that is public, was lawfully known to the receiving Party before disclosure, or must be disclosed by law or by order of a court or authority.
12.3 These obligations continue for three (3) years after this Agreement ends, and without time limit for Personal Data.

13. INTELLECTUAL PROPERTY
13.1 Vidya Yati owns all rights in the Platform, its software, design, trademarks and documentation. The School receives only the right of use set out in Clause 2.
13.2 The School owns its name, logo and the School Data, and grants Vidya Yati a limited licence to use them only to provide the services.
13.3 Vidya Yati shall not use the School's name or logo in its marketing without the School's prior written consent.

14. WARRANTIES
14.1 Each Party warrants that it has full authority to enter into this Agreement.
14.2 Vidya Yati warrants that the services shall be provided with reasonable skill and care, and that the Platform shall perform materially as described in its documentation.
14.3 Except as expressly stated in this Agreement, the Platform is provided without any other warranty, express or implied, including fitness for a particular purpose.

15. LIMITATION OF LIABILITY
15.1 Neither Party shall be liable to the other for any indirect, incidental or consequential loss, or for loss of profit, revenue or goodwill.
15.2 The total liability of Vidya Yati under or in connection with this Agreement, in any year, shall not exceed the fees paid by the School under this Agreement in the twelve (12) months before the event giving rise to the claim.
15.3 Nothing in this Agreement limits liability for fraud, wilful misconduct, or breach of Clause 10 (Student Data and Data Protection) to the extent such limitation is not permitted by law.

16. INDEMNITY
16.1 Vidya Yati shall indemnify the School against third-party claims that the Platform, used in accordance with this Agreement, infringes that third party's intellectual property rights in India.
16.2 The School shall indemnify Vidya Yati against third-party claims arising from School Data entered without the required consents, or from use of the Platform by the School or its Authorised Users in breach of this Agreement or the law.

17. SUSPENSION
17.1 Vidya Yati may suspend the School's access, after giving at least seven (7) days' written notice, if any undisputed amount remains unpaid thirty (30) days after its due date, or immediately if suspension is needed to prevent a serious security threat or unlawful use.
17.2 Suspension does not delete the School Data. Access shall be restored promptly once the cause of the suspension is remedied.

18. TERMINATION
18.1 Either Party may terminate this Agreement by written notice if the other Party commits a material breach and does not remedy it within thirty (30) days of receiving written notice of the breach.
18.2 Either Party may terminate this Agreement immediately by written notice if the other Party becomes insolvent, enters liquidation, or ceases to carry on business.
18.3 The School may terminate this Agreement for convenience by giving ninety (90) days' written notice, effective at the end of an Academic Year.
18.4 On termination or expiry, the School's right to use the Platform ends, all amounts due up to the date of termination become payable, and Clause 11 applies to the School Data.
18.5 If the School terminates under Clause 18.1 or 18.2, Vidya Yati shall refund any fees paid in advance for the period after the termination date.
18.6 Clauses 10, 11, 12, 13, 15, 16, 20 and 21 survive termination or expiry.

19. FORCE MAJEURE
Neither Party is liable for delay or failure to perform its obligations (other than payment obligations) caused by events beyond its reasonable control, including natural disasters, epidemics, war, riots, government action, or failure of power, internet or hosting services not caused by that Party. The affected Party shall inform the other promptly and resume performance as soon as possible.

20. DISPUTE RESOLUTION
20.1 The Parties shall first try to resolve any dispute arising out of this Agreement amicably, through discussion between their authorised representatives, within thirty (30) days of either Party raising it in writing.
20.2 Any dispute not so resolved shall be referred to arbitration by a sole arbitrator appointed by mutual agreement, under the Arbitration and Conciliation Act, 1996. The seat of arbitration shall be the city of Vidya Yati's registered office, and the proceedings shall be in English.

21. GOVERNING LAW AND JURISDICTION
This Agreement is governed by the laws of India. Subject to Clause 20, the courts at the city of Vidya Yati's registered office have exclusive jurisdiction.

22. NOTICES
Notices under this Agreement shall be in writing and sent by email or by post to the addresses each Party has registered with the other. A notice by email is received on the day it is sent, if sent on a working day.

23. GENERAL
23.1 This Agreement, with its Schedule, is the entire agreement between the Parties about its subject matter and replaces any earlier proposals or understandings.
23.2 Any change to this Agreement must be in writing and signed by both Parties.
23.3 Neither Party may assign this Agreement without the other's written consent, except to a successor of its whole business.
23.4 If any provision is found invalid, the rest of the Agreement remains in force.
23.5 A failure or delay in exercising a right is not a waiver of that right.
23.6 The Parties are independent contractors. Nothing in this Agreement creates a partnership, agency or employment relationship.
23.7 This Agreement may be signed in counterparts and by electronic signature in accordance with the Information Technology Act, 2000.

SCHEDULE A — COMMERCIAL TERMS
School: ${schoolName}
Term: ${displayDate(startDate)} to ${displayDate(endDate)}
${perStudent ? `Per-Student Fee: ${displayAmount(perStudent.price)} per student per year\nContracted Student Count: ${perStudent.count.toLocaleString("en-IN")} students\n` : ""}Annual Fee: ${displayAmount(annualFee)} per year, plus applicable GST
Billing cycle: ${cycle[0].toUpperCase()}${cycle.slice(1)}, ${displayAmount(perBill)} per ${noun}
Payment terms: as stated on each invoice

IN WITNESS WHEREOF, the Parties have signed this Agreement through their authorised representatives on the dates written below.`;
}
