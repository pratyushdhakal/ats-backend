import { applicationTable, candidateTable } from "../../db/schema.js";
import type { CreateCandidateInput, GetCandidatesQuery, UpdateCandidateInput } from "./candidate.schema.js";
export declare function createCandidate(organizationId: string, input: CreateCandidateInput): Promise<{
    createdAt: string;
    email: string;
    hasConfirmedApplication: boolean;
    id: string;
    name: string;
    organizationId: string;
    phone: string;
    source: "admin" | "application" | "import";
    updatedAt: string;
}>;
type PairConfirmationStatus = (typeof applicationTable.confirmationStatus.enumValues)[number];
export type CandidatesPageItem = Pick<typeof candidateTable.$inferSelect, "id" | "name" | "email" | "phone" | "source" | "hasConfirmedApplication" | "createdAt">;
export type CandidateWithPairStatus = Pick<typeof candidateTable.$inferSelect, "id" | "name" | "email"> & {
    linkedConfirmationStatus: PairConfirmationStatus | null;
};
export declare function getCandidates(organizationId: string, filter?: GetCandidatesQuery): Promise<CandidatesPageItem[] | CandidateWithPairStatus[]>;
export declare function updateCandidate(organizationId: string, candidateId: string, input: UpdateCandidateInput): Promise<{
    id: string;
    organizationId: string;
    name: string;
    email: string;
    phone: string;
    source: "admin" | "application" | "import";
    hasConfirmedApplication: boolean;
    createdAt: string;
    updatedAt: string;
}>;
export declare function deleteCandidate(organizationId: string, candidateId: string): Promise<{
    createdAt: string;
    email: string;
    hasConfirmedApplication: boolean;
    id: string;
    name: string;
    organizationId: string;
    phone: string;
    source: "admin" | "application" | "import";
    updatedAt: string;
}>;
export {};
