export type ApplicantAddedEmailParams = {
    candidateName: string;
    jobTitle: string;
    organizationName: string;
    editUrl: string;
};
export declare function getApplicantAddedEmailHtml(params: ApplicantAddedEmailParams): string;
export declare function getApplicantAddedEmailText(params: ApplicantAddedEmailParams): string;
