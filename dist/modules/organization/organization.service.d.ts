export declare function createOrganization(userId: string, name: string): Promise<{
    id: string;
    name: string;
}>;
export declare function getMembership(userId: string, organizationId: string): Promise<{
    createdAt: string;
    organization: {
        createdAt: string;
        id: string;
        name: string;
        ownerId: string;
        updatedAt: string;
    };
    role: "admin" | "user";
    updatedAt: string;
    userId: string;
} | undefined>;
export declare function getOrganizations(userId: string): Promise<{
    createdAt: string;
    organization: {
        createdAt: string;
        id: string;
        name: string;
        ownerId: string;
        updatedAt: string;
    };
    role: "admin" | "user";
    updatedAt: string;
}[]>;
export declare function updateOrganization(organizationId: string, name: string): Promise<{
    id: string;
    name: string;
}>;
export declare function getOrgPermissions(membership: {
    role: "admin" | "user";
    userId: string;
    organization: {
        ownerId: string;
    };
}): {
    canRemoveAdmins: boolean;
    canRemoveUsers: boolean;
    canPromoteUsers: boolean;
    canDemoteAdmins: boolean;
    canDeleteOrganization: boolean;
    canTransferOwnership: boolean;
    canLeave: boolean;
    canEditName: boolean;
    canInvite: boolean;
    canCreateJob: boolean;
    canEditJob: boolean;
    canDeleteJob: boolean;
    canCreateApplication: boolean;
    canShareJob: boolean;
};
export declare function deleteOrganization(organizationId: string): Promise<{
    id: string;
    name: string;
}>;
export type OrgPermissions = ReturnType<typeof getOrgPermissions>;
