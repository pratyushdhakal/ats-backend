export type CandidateConfirmEmailParams = {
    candidateName: string;
    jobTitle: string;
    organizationName: string;
    confirmUrl?: string;
};
export declare function getCandidateConfirmEmailHtml(params: CandidateConfirmEmailParams): string;
export declare function getCandidateConfirmEmailText(params: CandidateConfirmEmailParams): string;
