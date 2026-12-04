export type UploadTarget = "resume" | "avatar";
export type ResourceType = "raw" | "image";
export type DeliveryType = "authenticated" | "upload";
export declare function signParams(params: Record<string, string | number>): Promise<string>;
export declare function extensionFor(contentType: string): string;
export declare function isResumeKeyForOrganization(publicId: string, organizationId: string): boolean;
export declare function createUploadSignature(organizationId: string, target: UploadTarget, contentType: string): Promise<{
    cloudName: string;
    apiKey: string;
    timestamp: number;
    signature: string;
    publicId: string;
    resourceType: "image" | "raw";
    deliveryType: "authenticated" | "upload";
    uploadUrl: string;
    extension: string;
}>;
export declare function signedAssetUrl(publicId: string, resourceType?: ResourceType, deliveryType?: DeliveryType): Promise<string>;
export declare function destroyAsset(publicId: string, resourceType: ResourceType, deliveryType: DeliveryType): Promise<{
    result: string;
}>;
