export declare function streamResume({ applicantName, fileName, resumeKey, download, }: {
    applicantName: string;
    fileName?: string | null;
    resumeKey: string;
    download: boolean;
}): Promise<Response>;
