export declare function findUserByEmail(email: string): Promise<{
    id: string;
} | undefined>;
export declare function deleteMagicLinkTokens(email: string, currentToken: string): Promise<void>;
